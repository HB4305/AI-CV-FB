// Guesses from its headings whether a text is a CV. No AI: it costs nothing and gives the same
// answer every time. A wrong guess blocks nobody, the page only warns.

// The headings of the usual parts of a CV, without accents. Each line is one kind of part.
const SECTIONS = [
  ["about me", "summary", "professional summary", "profile", "objective", "career objective",
    "gioi thieu", "gioi thieu ban than", "muc tieu", "muc tieu nghe nghiep", "tong quan"],
  ["experience", "work experience", "professional experience", "employment history",
    "work history", "internship", "kinh nghiem", "kinh nghiem lam viec", "qua trinh lam viec"],
  ["education", "hoc van", "trinh do hoc van", "qua trinh hoc tap"],
  ["skills", "technical skills", "ky nang", "ki nang"],
  ["projects", "personal projects", "du an", "du an ca nhan", "du an tieu bieu"],
  ["certificates", "certifications", "awards", "activities", "languages", "interests",
    "references", "chung chi", "giai thuong", "hoat dong", "so thich", "ngoai ngu"],
];

// What a contract or a job advert says and a CV does not.
const OTHER_DOCUMENT = [
  /\bhop dong lao dong\b/,
  /\bben a\b/,
  /\bben b\b/,
  /\bcong hoa xa hoi chu nghia\b/,
  /\byeu cau ung vien\b/,
  /\bquyen loi\b/,
  /\bcach thuc ung tuyen\b/,
  /\bwe are looking for\b/,
  /\bwhat we offer\b/,
  /\bhow to apply\b/,
];

const ENOUGH = 2;

const plain = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D");

// "E D U C A T I O N" as one word.
const joinSpacedLetters = (line: string) =>
  /^(?:\p{L} ){3,}\p{L}$/u.test(line) ? line.replaceAll(" ", "") : line;

export function looksLikeCv(text: string): boolean {
  const unaccented = plain(text);
  const lower = unaccented.toLowerCase();
  if (OTHER_DOCUMENT.filter((mark) => mark.test(lower)).length >= ENOUGH) return false;

  // A heading stands alone on its line, or has a colon after it. Numbers and bullets go first.
  const starts = unaccented
    .split("\n")
    .map((line) => joinSpacedLetters(line.replace(/^[^\p{L}]+/u, "").trim()))
    .map((line) => line.split(":")[0]!.trim().toLowerCase());

  const found = SECTIONS.filter((headings) =>
    headings.some(
      (heading) =>
        starts.includes(heading) ||
        // In two columns a heading can share its line with other text. It is still in capitals.
        new RegExp(`\\b${heading.toUpperCase()}\\b`).test(unaccented),
    ),
  );
  return found.length >= ENOUGH;
}
