import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { LanguageMenu } from "./LanguageMenu";

const trigger = () => screen.getByRole("button", { name: "Language: English" });
const option = (name: string) => screen.queryByRole("button", { name });
const area = () => trigger().parentElement!;

function open(onChange = vi.fn()) {
  render(<LanguageMenu onChange={onChange} />);
  return onChange;
}

test("shows only the flag until it is asked", () => {
  open();
  expect(trigger()).toHaveAttribute("aria-expanded", "false");
  expect(option("Tiếng Việt")).not.toBeInTheDocument();
});

test("opens under the mouse and closes when the mouse leaves", () => {
  open();

  fireEvent.pointerEnter(area(), { pointerType: "mouse" });
  expect(option("Tiếng Việt")).toBeInTheDocument();
  // A click on the flag must not shut what the hover has just opened.
  fireEvent.click(trigger());
  expect(option("Tiếng Việt")).toBeInTheDocument();

  fireEvent.pointerLeave(area(), { pointerType: "mouse" });
  expect(option("Tiếng Việt")).not.toBeInTheDocument();
});

test("opens and closes with a tap, which also sends pointer events", () => {
  open();

  fireEvent.pointerEnter(area(), { pointerType: "touch" });
  fireEvent.click(trigger());
  expect(option("Tiếng Việt")).toBeInTheDocument();
  fireEvent.pointerLeave(area(), { pointerType: "touch" }); // the finger lifts
  expect(option("Tiếng Việt")).toBeInTheDocument();

  fireEvent.click(trigger());
  expect(option("Tiếng Việt")).not.toBeInTheDocument();
});

test("chooses a language and closes, with the current one marked", () => {
  const onChange = open();
  fireEvent.click(trigger());
  expect(option("English")).toHaveAttribute("aria-current", "true");
  expect(option("Tiếng Việt")).toHaveAttribute("lang", "vi");

  fireEvent.click(option("Tiếng Việt")!);

  expect(onChange).toHaveBeenCalledWith("vi");
  expect(option("Tiếng Việt")).not.toBeInTheDocument();
  expect(trigger()).toHaveFocus();
});

test("closes on Escape and keeps the focus on the flag", () => {
  open();
  fireEvent.click(trigger());

  fireEvent.keyDown(option("English")!, { key: "Escape" });

  expect(option("English")).not.toBeInTheDocument();
  expect(trigger()).toHaveFocus();
});

test("closes on a press outside, but not on one inside", () => {
  open();
  fireEvent.click(trigger());

  fireEvent.pointerDown(option("English")!);
  expect(option("English")).toBeInTheDocument();

  fireEvent.pointerDown(document.body);
  expect(option("English")).not.toBeInTheDocument();
});
