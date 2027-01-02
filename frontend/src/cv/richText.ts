// The marks inside a line of the CV: **bold**, *italic* and [words](https://…).
export type Span = { text: string; bold?: true; italic?: true; url?: string };

const MARKS = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|\[[^\][]+\]\((?:https?:\/\/|mailto:|tel:)[^)\s]+\))/;

export function toSpans(text: string): Span[] {
  return text
    .replace(/ \| /g, "  |  ") // wider, as in the template
    .split(MARKS)
    .filter(Boolean)
    .map((part) => {
      const link = /^\[([^\][]+)\]\(([^)\s]+)\)$/.exec(part);
      if (link && MARKS.test(part)) return { text: link[1]!, url: link[2]! };
      if (/^\*\*[^*]+\*\*$/.test(part)) return { text: part.slice(2, -2), bold: true };
      if (/^\*[^*]+\*$/.test(part)) return { text: part.slice(1, -1), italic: true };
      return { text: part };
    });
}

// A number that the user still has to fill in: [X], [X%] or [X ms]. Not [XML], and not a link.
const GAP = /\[\s*[xX](?:[^\p{L}\][][^\][]*)?\](?!\()/u;

export const hasGap = (text: string) => GAP.test(text);
export const splitGaps = (text: string) => text.split(new RegExp(`(${GAP.source})`, "u"));
export function firstGap(text: string): [start: number, end: number] | undefined {
  const found = GAP.exec(text);
  return found ? [found.index, found.index + found[0].length] : undefined;
}
