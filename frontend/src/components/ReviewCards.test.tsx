import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { REVIEW } from "../test/fakeServer";
import { ReviewCards } from "./ReviewCards";

afterEach(() => vi.unstubAllGlobals());

const TRUNCATED = "Your CV is long, so we only read the first 12,000 characters.";

test("has a heading for each part of the review", () => {
  render(<ReviewCards review={REVIEW} truncated={false} />);

  for (const name of ["Verdict", "Strengths", "Fixes", "Rewritten bullets"]) {
    expect(screen.getByRole("heading", { name })).toBeInTheDocument();
  }
});

test("shows everything in the review", () => {
  render(<ReviewCards review={REVIEW} truncated={false} />);

  const points = [...REVIEW.strengths, ...REVIEW.fixes].flatMap((p) => [p.title, p.detail]);
  const bullets = REVIEW.rewrittenBullets.flatMap((b) => [b.original, b.rewritten, b.reason]);
  for (const text of [REVIEW.verdict, ...points, ...bullets]) {
    expect(screen.getByText(text)).toBeInTheDocument();
  }
});

test("copies the rewritten bullet next to the button", async () => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  render(<ReviewCards review={REVIEW} truncated={false} />);

  const buttons = screen.getAllByRole("button", { name: "Copy" });
  expect(buttons).toHaveLength(2);
  fireEvent.click(buttons[1] as HTMLElement);

  expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
  expect(writeText).toHaveBeenCalledExactlyOnceWith("Fixed [X] bugs.");
});

test("says when only the start of the CV was read", () => {
  render(<ReviewCards review={REVIEW} truncated />);

  expect(screen.getByText(TRUNCATED)).toBeInTheDocument();
});

test("says nothing about length for a short CV", () => {
  render(<ReviewCards review={REVIEW} truncated={false} />);

  expect(screen.queryByText(TRUNCATED)).not.toBeInTheDocument();
});

test("shows how many tokens the review used", () => {
  render(<ReviewCards review={{ ...REVIEW, tokens: 3210 }} truncated={false} />);

  expect(screen.getByText("3,210 tokens used")).toBeInTheDocument();
});

test("says nothing about tokens when the count is not known", () => {
  render(<ReviewCards review={REVIEW} truncated={false} />);

  expect(screen.queryByText(/tokens/)).not.toBeInTheDocument();
});
