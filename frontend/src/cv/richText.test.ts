import { expect, test } from "vitest";
import { firstGap, hasGap, toSpans } from "./richText";

test("reads bold, italic and links, and leaves other signs alone", () => {
  expect(toSpans("*Dev* at **Shop** [Code](https://a.b/c) 2 * 3, C# [1]")).toEqual([
    { text: "Dev", italic: true },
    { text: " at " },
    { text: "Shop", bold: true },
    { text: " " },
    { text: "Code", url: "https://a.b/c" },
    { text: " 2 * 3, C# [1]" },
  ]);
});

test("does not make a link of an unsafe address", () => {
  expect(toSpans("[x](javascript:alert(1))").some((span) => span.url)).toBe(false);
});

test.each(["[X]", "[X%]", "[x %]", "about [X] users", "[X ms]"])("%j has a gap", (text) => {
  expect(hasGap(text)).toBe(true);
});

test.each(["[XML]", "[X](https://a.b)", "[1]", "X users", ""])("%j has none", (text) => {
  expect(hasGap(text)).toBe(false);
});

test("says where the first gap is", () => {
  expect(firstGap("for [X%] of [X]")).toEqual([4, 8]);
});
