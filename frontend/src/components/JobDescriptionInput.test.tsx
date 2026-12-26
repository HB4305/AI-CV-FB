import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { JobDescriptionInput } from "./JobDescriptionInput";

const show = (length: number) =>
  render(<JobDescriptionInput value={"x".repeat(length)} onChange={() => {}} />);

// The server cuts a longer text without a word, so the page must not let one through.
test("takes at most 3,000 characters and says so when they are used up", () => {
  show(3_000);

  expect(screen.getByRole("textbox")).toHaveAttribute("maxlength", "3000");
  expect(screen.getByRole("status")).toHaveTextContent("3,000 characters");
});

test("says nothing about the length of a shorter text", () => {
  show(2_999);

  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});
