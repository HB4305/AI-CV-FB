// What the user changed in the improved CV. The draft itself never changes, so every line can go
// back to what the AI wrote. A line with an empty text is left out of the PDF.
import type { CvDraft, Entry, Line } from "../api/types";
import { hasGap } from "./richText";

// Keyed by the place of a line, such as "s1.e0.b2": section 1, entry 0, bullet 2.
export type Edits = Record<string, string>;
export type Field = { path: string; line: Line };

const SEPARATOR = " | ";

// Every line that can be edited, from the top of the page to the bottom.
export function fieldsOf(draft: CvDraft): Field[] {
  const plain = (path: string, text: string): Field => ({ path, line: { text } });
  return [
    plain("name", draft.name),
    { path: "headline", line: draft.headline },
    plain("contact", draft.contact.join(SEPARATOR)),
    ...draft.sections.flatMap(({ title, lines, entries }, s) => [
      plain(`s${s}.title`, title),
      ...lines.map((line, l) => ({ path: `s${s}.l${l}`, line })),
      ...entries.flatMap(({ name, date, meta, bullets }, e) => [
        plain(`s${s}.e${e}.name`, name),
        plain(`s${s}.e${e}.date`, date),
        { path: `s${s}.e${e}.meta`, line: meta },
        ...bullets.map((line, b) => ({ path: `s${s}.e${e}.b${b}`, line })),
      ]),
    ]),
  ];
}

// The lines in which a number is still missing.
export const gapsOf = (draft: CvDraft, edits: Edits): string[] =>
  fieldsOf(draft)
    .filter(({ path, line }) => hasGap(edits[path] ?? line.text))
    .map(({ path }) => path);

// The CV as it goes into the PDF, without the parts that were emptied.
export function applyEdits(draft: CvDraft, edits: Edits): CvDraft {
  const text = (path: string, now: string) => (edits[path] ?? now).trim();
  const lines = (list: Line[], path: string) =>
    list.map((line, i) => ({ text: text(path + i, line.text) })).filter((line) => line.text);
  const isFilled = ({ name, date, meta, bullets }: Entry) =>
    Boolean(name || date || meta.text || bullets.length);

  return {
    name: text("name", draft.name),
    headline: { text: text("headline", draft.headline.text) },
    contact: text("contact", draft.contact.join(SEPARATOR))
      .split("|")
      .map((part) => part.trim())
      .filter(Boolean),
    sections: draft.sections
      .map((section, s) => ({
        ...section,
        title: text(`s${s}.title`, section.title),
        lines: lines(section.lines, `s${s}.l`),
        entries: section.entries
          .map((entry, e) => ({
            name: text(`s${s}.e${e}.name`, entry.name),
            date: text(`s${s}.e${e}.date`, entry.date),
            meta: { text: text(`s${s}.e${e}.meta`, entry.meta.text) },
            bullets: lines(entry.bullets, `s${s}.e${e}.b`),
          }))
          .filter(isFilled),
      }))
      .filter(({ lines, entries }) => lines.length || entries.length),
    missing: [],
  };
}

// "CV - ALEX EXAMPLE.pdf", without the characters that a file name cannot have.
export function fileNameOf(name: string): string {
  const safe = name.replace(/[\\/:*?"<>|\p{Cc}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return safe ? `CV - ${safe}.pdf` : "CV.pdf";
}
