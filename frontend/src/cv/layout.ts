// The measures of the template, shared by the preview and the PDF so that they look the same.
// In points. They were compared with what LaTeX makes of the original template, line by line.
export const PAGE_WIDTH = 595.28; // A4
export const MARGIN = { side: 48.2, top: 39.2, bottom: 39.6 };

// Size of the letters and distance between two lines.
export const SIZE = {
  name: [19.9, 22.9],
  headline: [10.66, 11.96],
  contact: [8.52, 10.46],
  title: [10.26, 11.96],
  body: [9.96, 12.55],
  entry: [10.06, 11.96],
  date: [8.77, 11.96],
  meta: [8.77, 11.06],
} as const;

// Empty space above or below a part.
export const GAP = {
  headline: 0.3,
  contact: 6.7,
  header: 10.6, // below the whole header
  section: 8.7,
  rule: 0.4, // between a title and its line
  ruleHeight: 0.35,
  afterRule: 3.6,
  entry: 6,
  detail: 2, // between a school and its degree
  meta: 3.6,
  bullets: 3.4,
  line: 2.5, // below a bullet and between lines
  indent: 11,
};
