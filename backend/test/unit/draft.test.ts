import { describe, expect, it } from "vitest";
import { parseDraft } from "../../src/cv/draft.js";

// An invented CV, with lines broken as a PDF breaks them.
const cvText = `Alex Example
+84 900 000 000 | alex@example.com | GitHub
EDUCATION
Example University 2021 - 2025
PROJECTS
Shop Website Nov 2025 - Jan 2026
Developer | React, Node.js | GitHub
• Did the website for a shop that sells books, with a page
for the cart and the pay-
ment.
• Made the pages load 30% faster for 1,000 users.`;
const links = [
  { text: "GitHub", line: "+84 900 000 000 | alex@example.com | GitHub", url: "https://github.com/alex" },
  { text: "GitHub", line: "Developer | React, Node.js | GitHub", url: "https://github.com/alex/shop" },
];

const answer = `\`\`\`
# Alex Example
Title: Web Developer
Contact: +84900000000 | alex@example.com | [GitHub](link:1)

## EDUCATION
### Example University || 2021 - 2025

## PROJECTS
### Shop Website || Nov 2025 - Jan 2026
*Developer* | React, Node.js | [GitHub](link:2)
- Built the **website** of a shop that sells books, with a page for the cart and the payment.
- Made the pages load **30%** faster for 1000 users.

## SKILLS
- **Frontend:** React
\`\`\``;

const parse = (text: string) => parseDraft(text, { cvText, links });
const bullet = (text: string) =>
  parse(`# A\n## PROJECTS\n### Shop\nDeveloper\n- ${text}`).sections[0]!.entries[0]!.bullets[0]!;

describe("parseDraft", () => {
  it("reads every part of the CV", () => {
    const draft = parse(answer);
    expect(draft.name).toBe("ALEX EXAMPLE");
    expect(draft.missing).toEqual([]);
    expect(draft.contact).toEqual([
      "+84900000000",
      "[alex@example.com](mailto:alex@example.com)",
      "[GitHub](https://github.com/alex)",
    ]);
    expect(draft.sections.map(({ title, education }) => [title, education])).toEqual([
      ["EDUCATION", true],
      ["PROJECTS", undefined],
      ["SKILLS", undefined],
    ]);
    const shop = draft.sections[1]!.entries[0]!;
    expect(shop).toMatchObject({ name: "Shop Website", date: "Nov 2025 - Jan 2026" });
    expect(shop.meta).toEqual({
      text: "*Developer* | React, Node.js | [GitHub](https://github.com/alex/shop)",
    });
    expect(draft.sections[2]!.lines[0]!.text).toBe("**Frontend:** React");
  });

  it("marks a reworded sentence and finds what the CV said, over broken lines", () => {
    const [first, second] = parse(answer).sections[1]!.entries[0]!.bullets;
    expect(first).toMatchObject({
      changed: true,
      original: "Did the website for a shop that sells books, with a page for the cart and the payment.",
    });
    // The same words, only with bold and another thousands separator.
    expect(second).toEqual({ text: "Made the pages load **30%** faster for 1000 users." });
  });

  it("marks a title with a word that the CV does not have", () => {
    expect(parse(answer).headline).toEqual({ text: "WEB DEVELOPER", changed: true });
  });

  it.each([
    ["Shop Nov 2025 – Jan 2026", "Shop", "Nov 2025 – Jan 2026"],
    ["Example University 2021 - nay", "Example University", "2021 - nay"],
    ["Shop Website 01/2025 - 2026", "Shop Website", "01/2025 - 2026"],
    ["Shop 2025", "Shop 2025", ""],
    ["Shop || 2025", "Shop", "2025"],
  ])("finds the dates of %j", (heading, name, date) => {
    const draft = parseDraft(`# A\n## X\n### ${heading}`, { cvText: heading, links });
    expect(draft.sections[0]!.entries[0]).toMatchObject({ name, date });
  });

  it("reads a name and a title without their marks", () => {
    const draft = parse("Trần Ví Dụ\nDeveloper\nContact: Da Nang\n## SKILLS\nReact");
    expect(draft).toMatchObject({ name: "TRẦN VÍ DỤ", headline: { text: "DEVELOPER" } });
  });

  it("gives the whole old sentence when the new one leaves out its end", () => {
    expect(bullet("Built the website of a shop that sells books, with a page").original).toBe(
      "Did the website for a shop that sells books, with a page for the cart and the payment.",
    );
  });

  it("lists the lines of the CV that are gone", () => {
    expect(parse("# Alex Example\n## EDUCATION\n### Example University || 2021 - 2025").missing).toEqual([
      "+84 900 000 000 | alex@example.com | GitHub",
      "Shop Website Nov 2025 - Jan 2026",
      "Developer | React, Node.js | GitHub",
      "Did the website for a shop that sells books, with a page",
      "for the cart and the pay-",
      "Made the pages load 30% faster for 1,000 users.",
    ]);
  });

  it("lists a line that lost a part", () => {
    const shorter = answer.replace("### Shop Website ||", "### Shop ||");
    const lost = parseDraft(shorter, { cvText: cvText.replace("Shop Website", "Shop – Easy Payments"), links });
    expect(lost.missing).toEqual(["Shop – Easy Payments Nov 2025 - Jan 2026"]);
  });

  it("does not give an original for a sentence that is not in the CV at all", () => {
    expect(bullet("Organised charity concerts.")).toEqual({
      text: "Organised charity concerts.",
      changed: true,
      original: undefined,
    });
  });

  it.each([
    ["Made pages load 45% faster", "Made pages load [X%] faster"],
    ["Helped 250 people", "Helped [X] people"],
    ["Made pages load 30% faster", "Made pages load 30% faster"],
    ["Helped [number] people", "Helped [X] people"],
    ["Cut costs by [X%]", "Cut costs by [X%]"],
    ["Wrote ES6 and HTML5", "Wrote ES6 and HTML5"],
  ])("numbers that the CV does not have become gaps: %s", (written, shown) => {
    expect(bullet(written).text).toBe(shown);
  });

  it("keeps the words of a link that the PDF does not have, without the address", () => {
    expect(bullet("See [demo](https://evil.example) and [code](link:9)").text).toBe(
      "See demo and code",
    );
  });

  it.each(["", "I can't help with that.", "# Alex", "## PROJECTS\n- x"])(
    "rejects an answer that is not a CV: %j",
    (text) => {
      expect(() => parse(text)).toThrow();
    },
  );
});

describe("the new lines of the review", () => {
  const original = "Made the pages load 30% faster for 1,000 users.";
  const rewritten = "Cut the load time of the pages by 30% for 1,000 users, measured over [X] weeks.";
  const withRewrite = (text: string, rewrites = [{ original, rewritten }]) =>
    parseDraft(`# A\n## PROJECTS\n### Shop\nDeveloper\n- Built the website.\n- ${text}`, { cvText, links, rewrites })
      .sections[0]!.entries[0]!.bullets;

  it.each([
    ["in its own words", "Made all pages load 30% faster for the users."],
    ["almost the same", rewritten.replace("weeks", "days")],
    ["not at all", original],
  ])("go into the CV when the model used one %s", (_, text) => {
    const bullets = withRewrite(text);
    expect(bullets).toHaveLength(2);
    expect(bullets[1]).toMatchObject({ text: rewritten, changed: true });
  });

  it("keep the bold words of the model", () => {
    const text = rewritten.replace("load time", "**load time**");
    expect(withRewrite(text)[1]).toMatchObject({ text, changed: true });
  });

  it("do not bring in a number that the CV does not have", () => {
    expect(withRewrite(original, [{ original, rewritten: "Cut the load time by 45%." }])[1]!.text).toBe(
      "Cut the load time by [X%].",
    );
  });

  it("do not replace a sentence of which the review saw only a part", () => {
    const text = "Did the website for a shop that sells books, with a page for the cart and the payment.";
    const part = { original: "Did the website for a shop", rewritten: "Built a shop website." };
    expect(withRewrite(text, [part])[1]!.text).toBe(text);
  });

  it("are left out in English when the CV is in Vietnamese", () => {
    const vietnamese = "Làm giao diện cho trang web bán sách.";
    const draft = parseDraft(`# A\n## DỰ ÁN\n### Shop\nDev\n- ${vietnamese}`, {
      cvText: `A\nDỰ ÁN\nShop\n• ${vietnamese}`,
      links: [],
      rewrites: [{ original: vietnamese, rewritten: "Built the interface of a book shop." }],
    });
    expect(draft.sections[0]!.entries[0]!.bullets).toEqual([{ text: vietnamese }]);
  });
});

it("knows the old introduction when the new one shares no words with it", () => {
  const old = "I am a hard-working person who\nloves to learn new things.";
  const draft = parseDraft("# A\n## ABOUT ME\nWeb developer with React.\n## SKILLS\nReact", {
    cvText: `A\nAbout me\n${old}\nSKILLS\nReact`,
    links: [],
  });
  expect(draft.sections[0]!.lines[0]).toMatchObject({ changed: true, original: old.replace("\n", " ") });
  expect(draft.missing).toEqual([]);
});

it.each(["**Shop** || 2021 - 2025", "Shop || 2021 - 2025", "**Shop 2021 - 2025**", "Shop 2021 - 2025"])(
  "reads %s as the start of an entry",
  (line) => {
    const { entries, lines } = parse(`# A\n## PROJECTS\n${line}\nDeveloper\n- Did the website.`).sections[0]!;
    expect(lines).toEqual([]);
    expect(entries).toMatchObject([{ name: "Shop", date: "2021 - 2025", meta: { text: "Developer" } }]);
  },
);

it("does not take the role under a name for a new entry", () => {
  const { entries } = parse("# A\n## PROJECTS\n### Shop\nDeveloper 2021 - 2025\n- Did the website.").sections[0]!;
  expect(entries).toMatchObject([{ name: "Shop", meta: { text: "Developer 2021 - 2025" } }]);
});
