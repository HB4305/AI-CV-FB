import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { PrivacyPage } from "./PrivacyPage";
import { PRIVACY } from "./text";

afterEach(() => localStorage.clear());

test("says who runs the app and how to reach them", () => {
  render(<PrivacyPage />);

  expect(screen.getByRole("heading", { level: 1, name: "Privacy and terms" })).toBeInTheDocument();
  expect(screen.getByText(/Lê Mai Hoài Bảo/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "hoaichaobai@gmail.com" })).toHaveAttribute(
    "href",
    "mailto:hoaichaobai@gmail.com",
  );
  expect(screen.getByRole("link", { name: "Back to CV Feedback" })).toHaveAttribute("href", "/");
});

test("follows the language of the app, and changes it for the app too", () => {
  localStorage.setItem("language", "vi");
  render(<PrivacyPage />);
  expect(screen.getByRole("heading", { name: "Riêng tư và điều khoản" })).toBeInTheDocument();
  expect(document.title).toBe("Riêng tư và điều khoản - Nhận xét CV");
  expect(document.documentElement.lang).toBe("vi");

  fireEvent.click(screen.getByRole("button", { name: "Ngôn ngữ: Tiếng Việt" }));
  fireEvent.click(screen.getByRole("button", { name: "English" }));

  expect(screen.getByRole("heading", { name: "Privacy and terms" })).toBeInTheDocument();
  expect(localStorage.getItem("language")).toBe("en");
});

// The promises are only worth something if both languages make the same ones.
test("has the same sections and points in both languages", () => {
  const shape = (language: "en" | "vi") =>
    [PRIVACY[language].privacy, PRIVACY[language].terms].map((part) =>
      part.sections.map(({ points }) => points.length),
    );
  expect(shape("vi")).toEqual(shape("en"));
});

// Start over does not delete the history, so the page must not say that it deletes everything.
test("says that reviews and chats are kept for 30 days, in both languages", () => {
  const points = (language: "en" | "vi") =>
    PRIVACY[language].privacy.sections.flatMap((section) => section.points).join(" ");

  expect(points("en")).toContain("are kept for 30 days and then deleted. Start over does not delete them.");
  expect(points("vi")).toContain("được giữ 30 ngày rồi xóa. Nút Làm lại không xóa chúng.");
  expect(points("en")).not.toContain("delete everything");
  expect(points("vi")).not.toContain("xóa mọi thứ");
});

const allPoints = (language: "en" | "vi") =>
  PRIVACY[language].privacy.sections.flatMap((section) => section.points).join(" ");

test("names both cookies, in both languages", () => {
  expect(allPoints("en")).toContain("Two cookies");
  expect(allPoints("en")).toContain("a random number for 30 days");
  expect(allPoints("vi")).toContain("Hai cookie");
  expect(allPoints("vi")).toContain("một số ngẫu nhiên trong 30 ngày");
});

// The limit for an address is counted over a day, so its hash stays that long.
test("says that the IP address is kept for a day at most, in both languages", () => {
  expect(allPoints("en")).toContain("deleted from our database after a day at most");
  expect(allPoints("vi")).toContain("được xóa khỏi cơ sở dữ liệu của chúng tôi sau tối đa một ngày");
});
