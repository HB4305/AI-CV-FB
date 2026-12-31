import { describe, expect, it } from "vitest";
import { looksLikeCv } from "../../src/cv/looksLikeCv.js";

// Every text here is invented.
const lines = (...all: string[]) => all.join("\n");

describe("looksLikeCv", () => {
  it.each([
    ["English headings", lines("Alex Example", "About me", "I build web tools.", "Experience", "Example Company", "Projects", "A shop")],
    ["Vietnamese headings", lines("Nguyễn Văn A", "MỤC TIÊU NGHỀ NGHIỆP", "Trở thành lập trình viên.", "Học vấn", "Đại học Ví Dụ", "Kỹ năng", "React")],
    ["no accents", lines("Nguyen Van A", "Kinh nghiem lam viec", "Cong ty Vi Du", "Hoc van", "Dai hoc Vi Du")],
    ["a colon after the heading", lines("Alex Example", "Experience: built internal tools.", "Education: Example University.")],
    ["numbered and bulleted headings", lines("Alex Example", "1. Work Experience", "Example Company", "• Technical Skills", "Go")],
    ["capitals inside a merged line, as two columns give", "ALEX EXAMPLE SKILLS React, Go EXPERIENCE Example Company 2024"],
    ["spaced letters", lines("Alex Example", "E D U C A T I O N", "Example University", "S K I L L S", "Go")],
  ])("takes a CV with %s", (_name, text) => {
    expect(looksLikeCv(text)).toBe(true);
  });

  it("takes a Vietnamese CV that describes its work under each job", () => {
    const text = lines("Kinh nghiệm", "Công ty Ví Dụ", "Mô tả công việc: viết API.", "Học vấn", "Đại học Ví Dụ");

    expect(looksLikeCv(text)).toBe(true);
  });

  it.each([
    ["a labour contract", lines("CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", "HỢP ĐỒNG LAO ĐỘNG", "Bên A: Công ty Ví Dụ", "Bên B: Ông Nguyễn Văn A", "Điều 1: Thời hạn hợp đồng", "Điều 2: Chế độ làm việc, kinh nghiệm và kỹ năng cần có")],
    ["a job advert", lines("Tuyển lập trình viên", "Mô tả công việc", "Viết API.", "Yêu cầu ứng viên", "Kinh nghiệm", "2 năm", "Kỹ năng", "React", "Quyền lợi", "Lương cao")],
    ["an English job advert", lines("We are looking for a developer", "Experience", "2 years", "Skills", "React", "What we offer", "A good team", "How to apply", "Send your CV")],
    ["a story", lines("Once upon a time there was a small village by the river.", "Its people were kind and quiet, and they worked the fields all year.")],
    ["one heading only", lines("Invoice", "Skills", "Item one", "Total 100")],
    ["words of a CV inside sentences", "The report says experience matters, education helps and skills can be learned by anyone."],
  ])("does not take %s", (_name, text) => {
    expect(looksLikeCv(text)).toBe(false);
  });
});
