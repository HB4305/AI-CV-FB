import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { CopyButton } from "./CopyButton";

afterEach(() => vi.unstubAllGlobals());

function clickCopy() {
  render(<CopyButton text="Built the website." />);
  fireEvent.click(screen.getByRole("button", { name: "Copy" }));
}

test("writes the text to the clipboard and says so", async () => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal("navigator", { clipboard: { writeText } });

  clickCopy();

  expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
  expect(writeText).toHaveBeenCalledExactlyOnceWith("Built the website.");
});

test.each([
  ["refuses", { clipboard: { writeText: () => Promise.reject(new Error("denied")) } }],
  ["has no clipboard", {}],
])("says the copy failed when the browser %s", async (_name, navigator) => {
  vi.stubGlobal("navigator", navigator);

  clickCopy();

  expect(await screen.findByRole("button", { name: "Copy failed" })).toBeInTheDocument();
});
