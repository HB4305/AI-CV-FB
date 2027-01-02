// The links of a PDF. Its text says "GitHub", but the address is only in an annotation that lies
// over that word, so the two are matched by their position on the page.
import type { getDocumentProxy } from "unpdf";

// `line` is the text around the link, because a CV can say "GitHub" five times.
export type CvLink = { text: string; line: string; url: string };

type Pdf = Awaited<ReturnType<typeof getDocumentProxy>>;
// A piece of text: where it starts on its baseline, and its size.
export type TextItem = { str: string; x: number; y: number; width: number; height: number };
export type LinkArea = { url: string; rect: number[] }; // left, bottom, right, top

const MAX_LINKS = 40;
const MAX_TEXT = 120;
const SAFE_URL = /^(https?:\/\/|mailto:|tel:)\S{1,500}$/i;

export async function readLinks(pdf: Pdf): Promise<CvLink[]> {
  const links: CvLink[] = [];
  for (let number = 1; number <= pdf.numPages && links.length < MAX_LINKS; number++) {
    const page = await pdf.getPage(number);
    const annotations = (await page.getAnnotations()) as { url?: string; rect: number[] }[];
    const areas = annotations.flatMap(({ url, rect }) => (url ? [{ url, rect }] : []));
    if (!areas.length) continue;

    const { items } = await page.getTextContent();
    const texts = items.flatMap((item) =>
      "str" in item && item.str.trim()
        ? [{ str: item.str, x: item.transform[4], y: item.transform[5], width: item.width, height: item.height }]
        : [],
    );
    links.push(...findLinks(texts, areas));
  }
  return links.slice(0, MAX_LINKS);
}

export function findLinks(items: TextItem[], areas: LinkArea[]): CvLink[] {
  return areas.flatMap(({ url, rect }) => {
    if (!SAFE_URL.test(url)) return [];
    const [left = 0, bottom = 0, right = 0, top = 0] = rect;
    const onLine = items
      // The middle of the letters is inside the area.
      .filter(({ y, height }) => y + height / 3 > bottom && y + height / 3 < top)
      .sort((a, b) => a.x - b.x);
    const text = tidy(onLine.map((item) => partInside(item, left, right)).join(" "));
    return text ? [{ text, line: tidy(onLine.map(({ str }) => str).join(" ")), url }] : [];
  });
}

const tidy = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);

// A whole line can be one item with the link over one word of it. The words whose middle is inside
// the area are taken, as if all letters were equally wide.
function partInside({ str, x, width }: TextItem, left: number, right: number): string {
  const letter = width / str.length;
  return [...str.matchAll(/\S+/g)]
    .filter(({ 0: word, index }) => {
      const middle = x + (index + word.length / 2) * letter;
      return middle > left && middle < right;
    })
    .map(([word]) => word)
    .join(" ")
    .replace(/^[|,;()·•]+|[|,;()·•]+$/g, "");
}
