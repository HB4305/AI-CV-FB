import { PDFDocument, PDFString } from "@cantoo/pdf-lib";
import { describe, expect, it } from "vitest";
import { extractText } from "../../src/cv/extractText.js";
import { findLinks } from "../../src/cv/links.js";
import { LONG_CV } from "../helpers/testApp.js";

const item = (str: string, x: number, y = 100) => ({ str, x, y, width: str.length * 5, height: 10 });

describe("findLinks", () => {
  it("finds the word under a link that covers part of a line", () => {
    const line = "React, Node.js | GitHub | Live Demo";
    // "GitHub" is letters 17 to 23, each 5 wide.
    const areas = [{ url: "https://github.com/x/shop", rect: [85, 97, 115, 110] }];
    expect(findLinks([item(line, 0), item("GitHub elsewhere", 80, 300)], areas)).toEqual([
      { text: "GitHub", line, url: "https://github.com/x/shop" },
    ]);
  });

  it("joins the pieces of one line", () => {
    const pieces = [item("Demo", 40), item("Live", 15)];
    const areas = [{ url: "https://example.com", rect: [10, 97, 70, 110] }];
    expect(findLinks(pieces, areas)[0]?.text).toBe("Live Demo");
  });

  it("drops addresses that are not for the web, mail or phone, and links over nothing", () => {
    const rect = [0, 97, 100, 110];
    const areas = [
      { url: "javascript:alert(1)", rect },
      { url: "file:///etc/passwd", rect },
      { url: "https://example.com", rect: [0, 500, 10, 510] },
    ];
    expect(findLinks([item("GitHub", 0)], areas)).toEqual([]);
  });
});

it("extractText returns the links of a real PDF", async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage();
  page.drawText(LONG_CV, { x: 40, y: 780, size: 10, lineHeight: 14, maxWidth: 500 });
  page.drawText("Portfolio", { x: 40, y: 600, size: 10 });
  const annotation = doc.context.obj({
    Type: "Annot",
    Subtype: "Link",
    Rect: [38, 597, 90, 611],
    A: { Type: "Action", S: "URI", URI: PDFString.of("https://example.com/me") },
  });
  page.node.addAnnot(doc.context.register(annotation));

  expect((await extractText(await doc.save())).links).toEqual([
    { text: "Portfolio", line: "Portfolio", url: "https://example.com/me" },
  ]);
});
