import { expect, test } from "vitest";
import { DRAFT } from "../test/draft";
import { applyEdits, fieldsOf, fileNameOf, gapsOf } from "./edits";

test("every line has its own place", () => {
  const paths = fieldsOf(DRAFT).map(({ path }) => path);
  expect(new Set(paths).size).toBe(paths.length);
  expect(paths).toContain("s1.e0.b1");
});

test("finds the lines without their number, in the order of the page", () => {
  expect(gapsOf(DRAFT, {})).toEqual(["s1.e0.b0", "s1.e0.b1"]);
  expect(gapsOf(DRAFT, { "s1.e0.b0": "Built a shop for 20 users." })).toEqual(["s1.e0.b1"]);
  expect(gapsOf(DRAFT, { "s1.e0.b0": "", "s1.e0.b1": "", name: "[X] B" })).toEqual(["name"]);
});

test("puts the changes in and leaves out what was emptied", () => {
  const cv = applyEdits(DRAFT, {
    name: " Alex B ",
    contact: "Hue |  | 0900",
    "s0.l0": "",
    "s1.e0.b0": "",
    "s1.e0.b1": "Made it 20% faster.",
  });
  expect(cv.name).toBe("Alex B");
  expect(cv.contact).toEqual(["Hue", "0900"]);
  // The section of the skills had one line, so its title goes too.
  expect(cv.sections.map(({ title }) => title)).toEqual(["PROJECTS"]);
  expect(cv.sections[0]!.entries[0]!.bullets).toEqual([{ text: "Made it 20% faster." }]);
  expect(DRAFT.name).toBe("ALEX EXAMPLE");
});

test("leaves out an entry of which every line was emptied", () => {
  const cv = applyEdits(DRAFT, {
    "s1.e0.name": "",
    "s1.e0.date": "",
    "s1.e0.meta": "",
    "s1.e0.b0": "",
    "s1.e0.b1": " ",
  });
  expect(cv.sections.map(({ title }) => title)).toEqual(["SKILLS"]);
});

test.each([
  ["NGUYỄN VĂN A", "CV - NGUYỄN VĂN A.pdf"],
  ["a/b: c?", "CV - a b c.pdf"],
  ["", "CV.pdf"],
])("names the file after %j", (name, file) => {
  expect(fileNameOf(name)).toBe(file);
});
