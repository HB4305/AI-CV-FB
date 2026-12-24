import { PDFDocument } from "@cantoo/pdf-lib";

type MakePdfOptions = { text?: string; pages?: number; password?: string };

// Builds a small PDF in memory, so tests never need a real CV.
// The default font only supports Latin characters without Vietnamese accents.
export async function makePdf({
  text = "",
  pages = 1,
  password,
}: MakePdfOptions): Promise<Uint8Array> {
  const doc = await PDFDocument.create();

  for (let i = 0; i < pages; i++) {
    const page = doc.addPage();
    if (text) {
      page.drawText(text, { x: 40, y: 780, size: 10, lineHeight: 14, maxWidth: 500 });
    }
  }

  if (password !== undefined) {
    // The user password is the one a reader must type to open the file.
    doc.encrypt({ userPassword: password, ownerPassword: password });
  }

  return doc.save();
}
