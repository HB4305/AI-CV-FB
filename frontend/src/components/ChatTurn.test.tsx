import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { LanguageContext } from "../i18n";
import { ChatTurn } from "./ChatTurn";

const TURN = { id: "a", question: "How?", answer: "So.", status: "done" as const, tokens: 1450 };

test("shows how many tokens the answer used", () => {
  render(<ChatTurn turn={TURN} />);

  expect(screen.getByText("1,450 tokens used")).toBeInTheDocument();
});

test("writes the count the Vietnamese way", () => {
  render(
    <LanguageContext value="vi">
      <ChatTurn turn={TURN} />
    </LanguageContext>,
  );

  expect(screen.getByText("Đã dùng 1.450 token")).toBeInTheDocument();
});

test("asks about a finished answer only", () => {
  const { rerender } = render(<ChatTurn turn={TURN} />);
  expect(screen.getByRole("button", { name: "Yes" })).toBeInTheDocument();

  for (const status of ["streaming", "stopped", "failed"] as const) {
    rerender(<ChatTurn turn={{ ...TURN, status }} />);
    expect(screen.queryByRole("button", { name: "Yes" })).not.toBeInTheDocument();
  }
});
