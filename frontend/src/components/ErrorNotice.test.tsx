import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { ApiError } from "../api/types";
import { ErrorNotice } from "./ErrorNotice";

afterEach(() => vi.useRealTimers());

const busy = (retryAfterSeconds: number): ApiError => ({
  code: "AI_RATE_LIMITED",
  message: "Busy.",
  retryable: true,
  retryAfterSeconds,
});

const tick = (seconds: number) => act(() => vi.advanceTimersByTime(seconds * 1000));

test("counts down before Retry can be pressed", () => {
  vi.useFakeTimers();
  const onClick = vi.fn();
  render(<ErrorNotice error={busy(3)} action={{ label: "Retry", onClick }} />);

  const button = screen.getByRole("button", { name: "Retry in 3 s" });
  expect(button).toBeDisabled();
  expect(screen.queryByText(/You can try again/)).not.toBeInTheDocument(); // the button says it
  fireEvent.click(button);
  tick(2);
  expect(button).toHaveTextContent("Retry in 1 s");
  expect(onClick).not.toHaveBeenCalled();

  tick(1);
  expect(button).toHaveTextContent(/^Retry$/);
  fireEvent.click(button);
  expect(onClick).toHaveBeenCalledTimes(1);
});

test("counts a long wait in minutes", () => {
  vi.useFakeTimers();
  render(<ErrorNotice error={busy(1500)} action={{ label: "Retry", onClick: vi.fn() }} />);

  expect(screen.getByRole("button")).toHaveTextContent("Retry in 25 min");
});

test("does not count down without a waiting time", () => {
  const error: ApiError = { code: "AI_UNAVAILABLE", message: "Down.", retryable: true };
  render(<ErrorNotice error={error} action={{ label: "Retry", onClick: vi.fn() }} />);

  expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
});

test("without a button, says how long the wait is until it is over", () => {
  vi.useFakeTimers();
  render(<ErrorNotice error={busy(61)} />);

  expect(screen.getByText("You can try again in 2 min.")).toBeInTheDocument();
  tick(2);
  expect(screen.getByText("You can try again in 59 s.")).toBeInTheDocument();
  tick(59);
  expect(screen.queryByText(/You can try again/)).not.toBeInTheDocument();
  expect(screen.getByText("Busy.")).toBeInTheDocument();
});

test("counts a wait of more than an hour in hours", () => {
  vi.useFakeTimers();
  render(<ErrorNotice error={busy(23 * 3600)} action={{ label: "Retry", onClick: vi.fn() }} />);

  expect(screen.getByRole("button")).toHaveTextContent("Retry in 23 h");
});
