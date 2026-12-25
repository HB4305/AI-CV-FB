import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { MessageBox } from "./MessageBox";

function setup(busy = false) {
  const onSend = vi.fn();
  const onStop = vi.fn();
  render(<MessageBox busy={busy} onSend={onSend} onStop={onStop} />);
  const input = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Ask about your CV" });
  const type = (value: string) => fireEvent.change(input, { target: { value } });
  return { input, type, onSend, onStop };
}

const TOO_LONG = "Please keep your question under 2,000 characters.";

test("Enter sends the question and empties the box", () => {
  const { input, type, onSend } = setup();
  type("  How?  ");

  const notPrevented = fireEvent.keyDown(input, { key: "Enter" });

  expect(onSend).toHaveBeenCalledExactlyOnceWith("How?");
  expect(input).toHaveValue("");
  expect(notPrevented).toBe(false); // or Enter would also add a new line
});

test.each([
  ["Shift+Enter", { shiftKey: true }],
  ["Enter while a letter is being composed", { isComposing: true }],
  ["the Enter that Safari sends right after composing", { keyCode: 229 }],
])("%s does not send", (_name, keys) => {
  const { input, type, onSend } = setup();
  type("How?");

  const notPrevented = fireEvent.keyDown(input, { key: "Enter", ...keys });

  expect(onSend).not.toHaveBeenCalled();
  expect(notPrevented).toBe(true);
});

test("the Send button sends", () => {
  const { type, onSend } = setup();
  type("How?");

  fireEvent.click(screen.getByRole("button", { name: "Send" }));

  expect(onSend).toHaveBeenCalledExactlyOnceWith("How?");
});

test("does not send a blank question", () => {
  const { input, type, onSend } = setup();
  type("   ");

  fireEvent.keyDown(input, { key: "Enter" });

  expect(onSend).not.toHaveBeenCalled();
});

test("accepts 2,000 characters", () => {
  const { input, type, onSend } = setup();
  type("a".repeat(2000));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();

  fireEvent.keyDown(input, { key: "Enter" });

  expect(onSend).toHaveBeenCalledTimes(1);
});

test("says when a question is too long, and keeps the text", () => {
  const { input, type, onSend } = setup();
  type("a".repeat(2001));

  fireEvent.keyDown(input, { key: "Enter" });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));

  expect(screen.getByRole("alert")).toHaveTextContent(TOO_LONG);
  expect(input).toHaveAccessibleDescription(TOO_LONG);
  expect(onSend).not.toHaveBeenCalled();
  expect(input.value).toHaveLength(2001);
});

test("while answering, the button stops and Enter keeps the next question", () => {
  const { input, type, onSend, onStop } = setup(true);
  type("Next?");

  fireEvent.keyDown(input, { key: "Enter" });
  expect(onSend).not.toHaveBeenCalled();
  expect(input).toHaveValue("Next?");

  expect(screen.queryByRole("button", { name: "Send" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Stop" }));
  expect(onStop).toHaveBeenCalledTimes(1);
});
