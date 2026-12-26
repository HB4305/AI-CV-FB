import { afterEach, expect, test, vi } from "vitest";
import { initialLanguage } from "./i18n";

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

const browser = (language: string) =>
  vi.spyOn(navigator, "language", "get").mockReturnValue(language);

test.each([
  ["vi-VN", "vi"],
  ["en-US", "en"],
  ["fr-FR", "en"],
])("starts from the browser's %s as %s", (locale, language) => {
  browser(locale);
  expect(initialLanguage()).toBe(language);
});

test("prefers what the user chose before", () => {
  browser("vi-VN");
  localStorage.setItem("language", "en");
  expect(initialLanguage()).toBe("en");
});

test("works when the browser refuses its storage", () => {
  browser("vi-VN");
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new DOMException("denied", "SecurityError");
  });
  expect(initialLanguage()).toBe("vi");
});
