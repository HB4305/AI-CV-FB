import { extractText as readPages, getDocumentProxy } from "unpdf";
import { AppError } from "../errors.js";
import { readLinks, type CvLink } from "./links.js";

const HEADER_SEARCH_BYTES = 1_024;
const MAX_PAGES = 10;
const MIN_TEXT_LENGTH = 200;
const MAX_TEXT_LENGTH = 12_000;

type CvText = { text: string; truncated: boolean };
type Cv = CvText & { links: CvLink[] };

export async function extractText(file: Uint8Array): Promise<Cv> {
  if (!hasPdfHeader(file)) throw new AppError("NOT_PDF");

  const { raw, links } = await readPdf(file);
  const cv = cleanText(raw);
  if (cv.text.length < MIN_TEXT_LENGTH) throw new AppError("PDF_NO_TEXT");
  return { ...cv, links };
}

// Checks the content, because a file name can end in .pdf without being a PDF.
function hasPdfHeader(file: Uint8Array): boolean {
  const start = Buffer.from(file.subarray(0, HEADER_SEARCH_BYTES)).toString("latin1");
  return start.includes("%PDF-");
}

async function readPdf(file: Uint8Array): Promise<{ raw: string; links: CvLink[] }> {
  try {
    // unpdf empties the array it receives, so give it a copy.
    // verbosity 0 stops the library from writing its own warnings to the logs.
    const pdf = await getDocumentProxy(new Uint8Array(file), { verbosity: 0 });
    try {
      if (pdf.numPages > MAX_PAGES) throw new AppError("TOO_MANY_PAGES");
      const { text } = await readPages(pdf, { mergePages: true });
      // A PDF with strange links is still a CV that can be read.
      return { raw: text, links: await readLinks(pdf).catch(() => []) };
    } finally {
      await pdf.loadingTask.destroy();
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    const needsPassword = error instanceof Error && error.name === "PasswordException";
    throw new AppError(needsPassword ? "PDF_PASSWORD" : "PDF_CORRUPT", { cause: error });
  }
}

export function cleanText(raw: string): CvText {
  const text = raw
    .normalize("NFC") // join letters and accents: "e" + "^" becomes "ê"
    .replace(/\r\n?/g, "\n") // use one kind of line break
    .replace(/[^\P{Cc}\n\t]/gu, "") // remove control characters except \n and \t
    .replace(/[^\S\n]+/g, " ") // turn tabs and repeated spaces into one space
    .replace(/ ?\n ?/g, "\n") // remove spaces around line breaks
    .replace(/\n{3,}/g, "\n\n") // keep at most one empty line
    .trim();

  return { text: text.slice(0, MAX_TEXT_LENGTH), truncated: text.length > MAX_TEXT_LENGTH };
}
