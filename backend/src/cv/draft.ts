// The improved CV. A model writes it as lines of text, because a small model breaks nested JSON.
// What it says is not trusted: addresses come from the PDF, a number that the CV does not have
// becomes a gap to fill in, and the code itself finds out which lines were changed.
import type { CvLink } from "./links.js";

// `text` may hold **bold**, *italic* and [words](https://…).
// `changed`: not in the CV like this. `original`: what the CV says there, if it was found.
export type Line = { text: string; changed?: true; original?: string };
export type Entry = { name: string; date: string; meta: Line; bullets: Line[] };
export type Section = { title: string; education?: true; lines: Line[]; entries: Entry[] };
export type CvDraft = {
  name: string;
  headline: Line;
  contact: string[];
  sections: Section[];
  missing: string[]; // lines of the CV that seem to be gone, for the user to check
  tokens?: number;
};

const EDUCATION = /educat|academic|học vấn|đào tạo|học tập/i;
const EMAIL = /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/;
// The most lines of a PDF that one bullet can take.
const MAX_WRAP = 6;
const MAX_MISSING = 20;
// How much two texts must share to be the same sentence in other words. 1 is everything.
const ALIKE = 0.4;
// "Shop Nov 2025 – Jan 2026" and "Shop 2021 - now": the fallback model forgets the "||".
const MONTH = "(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\\p{L}*\\.? |\\d{1,2}/)?";
const DATES_AT_END = new RegExp(
  `^([^|]*?[^|\\s])\\s+(${MONTH}\\d{4}\\s*[–—-]\\s*(?:${MONTH}\\d{4}|\\p{L}+(?: \\p{L}+)?))$`,
  "iu",
);
const BULLET = /^\s*[•●▪◦‣*-]\s/;

// Throws if the answer is not a CV.
export function parseDraft(answer: string, cv: { cvText: string; links: CvLink[] }): CvDraft {
  const check = checker(cv.cvText, cv.links);
  const draft: CvDraft = { name: "", headline: { text: "" }, contact: [], sections: [], missing: [] };
  let section: Section | undefined;
  let entry: Entry | undefined;

  for (const raw of answer.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("```") || /^-{3,}$/.test(line)) continue;

    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      const text = heading[2]!;
      if (heading[1] === "#") draft.name ||= capitals(check.clean(text));
      else if (heading[1] === "##") {
        const title = capitals(check.clean(text));
        section = { title, lines: [], entries: [] };
        if (EDUCATION.test(title)) section.education = true;
        draft.sections.push(section);
        entry = undefined;
      } else if (section) {
        const [name = "", date = ""] = text.replace(DATES_AT_END, "$1 || $2").split("||").map((part) => plain(check.clean(part)));
        entry = { name, date, meta: { text: "" }, bullets: [] };
        section.entries.push(entry);
      }
      continue;
    }

    if (!section) {
      const field = /^(title|contact):\s*(.*)$/i.exec(line);
      if (field?.[1]!.toLowerCase() === "contact") {
        draft.contact = splitContact(field[2]!).map(check.contact);
      } else if (!field && !draft.name) {
        draft.name = capitals(check.clean(line)); // the fallback model forgets the "#"
      } else {
        const headline = check.short(field ? field[2]! : line);
        draft.headline = { ...headline, text: capitals(headline.text) };
      }
      continue;
    }

    const bullet = /^[-*•]\s+(.+)$/.exec(line);
    const text = bullet?.[1] ?? line;
    if (!entry) section.lines.push(check.sentence(text));
    else if (!bullet && !entry.meta.text && !entry.bullets.length) entry.meta = check.short(text);
    else entry.bullets.push(check.sentence(text));
  }

  draft.sections = draft.sections.filter(({ lines, entries }) => lines.length || entries.length);
  if (!draft.name || !draft.sections.length) throw new Error("not a CV");
  draft.missing = missingLines(cv.cvText, draft).slice(0, MAX_MISSING);
  return draft;
}

const splitContact = (text: string) =>
  text.split("|").map((part) => part.trim()).filter(Boolean);

// The words without the marks for bold, italic and links.
const plain = (text: string) =>
  text
    .replace(/\[([^\][]+)\]\([^)\s]+\)/g, "$1")
    .replace(/\*+/g, "")
    .trim();

// As in the template. Vietnamese letters have capitals too.
const capitals = (text: string) => plain(text).toLocaleUpperCase("vi");

// Only letters and digits. A PDF breaks lines and words where it likes.
const bare = (text: string) => plain(text).toLowerCase().replace(/[^\p{L}\p{N}+#%]/gu, "");
const wordsOf = (text: string) => plain(text).toLowerCase().match(/[\p{L}\p{N}+#]+/gu) ?? [];

// "1,000" and "1.000" are the same number, and so are "3,5" and "3.5".
const normalNumber = (text: string) =>
  /^\d{1,3}([.,]\d{3})+$/.test(text) ? text.replace(/[.,]/g, "") : text.replace(",", ".");

function checker(cvText: string, links: CvLink[]) {
  const numbers = new Set((cvText.match(/\d+(?:[.,]\d+)*/g) ?? []).map(normalNumber));
  const digits = cvText.replace(/\D/g, "");
  const cvBare = bare(cvText);
  const cvWords = new Set(wordsOf(cvText));
  const findOriginal = originalFinder(cvText);

  // Puts the real addresses in. A link that the PDF does not have becomes plain words.
  const link = (words: string, target: string) => {
    const number = /^link:(\d+)$/.exec(target)?.[1];
    const url = number ? links[Number(number) - 1]?.url : links.find((l) => l.url === target)?.url;
    return url ? `[${words}](${url.replace(/\(/g, "%28").replace(/\)/g, "%29")})` : words;
  };

  const gaps = (text: string) =>
    text
      // A gap that the model named itself, like [number]. What the CV has in brackets stays.
      .replace(/\[([^\][]*)\]/g, (gap, inside: string) =>
        /^\s*x\b/i.test(inside) || cvText.includes(gap) ? gap : "[X]",
      )
      // A number the CV does not have. Not "ES6": a digit after a letter is part of a name.
      .replace(/(?<![\p{L}\d.,])\d+(?:[.,]\d+)*(\s?%)?/gu, (found, percent?: string) => {
        const number = percent ? found.slice(0, -percent.length) : found;
        return numbers.has(normalNumber(number)) ? found : `[X${percent ? "%" : ""}]`;
      });

  const clean = (text: string) =>
    text
      .split(/(\[[^\][]+\]\([^)\s]+\))/)
      .map((part) => {
        const found = /^\[([^\][]+)\]\(([^)\s]+)\)$/.exec(part);
        return found ? link(gaps(found[1]!), found[2]!) : gaps(part);
      })
      .join("")
      .trim();

  return {
    clean,

    // A sentence: changed when the CV does not have it word for word.
    sentence(raw: string): Line {
      const text = clean(raw);
      if (cvBare.includes(bare(text))) return { text };
      return { text, changed: true, original: findOriginal(text) };
    },

    // A title or a line of facts, which is often put in another order: changed when it has a word
    // that is nowhere in the CV.
    short(raw: string): Line {
      const text = clean(raw);
      if (wordsOf(text).every((word) => word.length < 3 || cvWords.has(word))) return { text };
      return { text, changed: true };
    },

    contact(raw: string): string {
      // A phone number may be written with other spaces.
      const same = digits.includes(raw.replace(/\D/g, "")) && !raw.includes("](");
      const text = same ? raw.trim() : clean(raw);
      return EMAIL.test(text) ? `[${text}](mailto:${text})` : text;
    },
  };
}

// Finds what the CV says for a rewritten sentence: the lines next to each other that share the
// most words with it.
function originalFinder(cvText: string) {
  return (text: string): string | undefined => {
    const spoken = plain(text).toLowerCase();
    const lines = cvText
      // A word broken at the end of a line. The hyphen stays if the new sentence has it too.
      .replace(/(\p{L}+)-\n(\p{L}+)/gu, (_, start: string, end: string) =>
        spoken.includes(`${start}-${end}`.toLowerCase()) ? `${start}-${end}` : start + end,
      )
      .split("\n")
      .filter((line) => line.trim());
    const words = lines.map(wordsOf);

    const wanted = new Set(wordsOf(text));
    let best = { score: ALIKE, from: 0, to: 0 };
    for (let from = 0; from < lines.length; from++) {
      const found = new Set<string>();
      for (let to = from + 1; to <= Math.min(from + MAX_WRAP, lines.length); to++) {
        // A new bullet starts here, so the sentence before it is over.
        if (to > from + 1 && BULLET.test(lines[to - 1]!)) break;
        for (const word of words[to - 1]!) found.add(word);
        const shared = [...wanted].filter((word) => found.has(word)).length;
        const score = (2 * shared) / (wanted.size + found.size);
        if (score > best.score) best = { score, from, to };
      }
    }
    if (!best.to) return undefined;
    // The end of the sentence, when the new one left it out.
    while (
      !/[.!?:]\s*$/.test(lines[best.to - 1]!) &&
      best.to < Math.min(best.from + MAX_WRAP, lines.length) &&
      /^\s*[\p{Ll}\d(]/u.test(lines[best.to]!)
    ) {
      best.to++;
    }
    return lines.slice(best.from, best.to).join(" ").replace(BULLET, "").trim();
  };
}

// Lines of the CV of which most words, or two in a row, are nowhere in the draft: not in its text
// and not in an original.
function missingLines(cvText: string, draft: CvDraft): string[] {
  const all = JSON.stringify({ ...draft, missing: [] }); // that list itself keeps nothing
  const kept = new Set(wordsOf(all));
  const digits = all.replace(/\D/g, ""); // a phone number may have other spaces now
  return cvText
    .split("\n")
    .map((line) => line.replace(BULLET, "").trim())
    .filter((line) => {
      const words = wordsOf(line).filter((word) => word.length > 1);
      const gone = words.map(
        (word) => !kept.has(word) && !(/^\+?\d+$/.test(word) && digits.includes(word.replace("+", ""))),
      );
      const share = gone.filter(Boolean).length / words.length;
      const inARow = gone.some((isGone, index) => isGone && gone[index + 1]);
      // A word or two of filler in a long sentence are no loss.
      return words.length >= 3 && (share > 0.5 || (inARow && share > 0.2));
    });
}

// How much of the CV is in lines that seem to be gone, from 0 to 1. It is high when a model left
// sentences out, and also when it wrote them in another language.
export const lostShare = (cvText: string, draft: CvDraft): number =>
  wordsOf(missingLines(cvText, draft).join("\n")).length / wordsOf(cvText).length;
