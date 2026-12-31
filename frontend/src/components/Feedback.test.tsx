import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { LanguageContext } from "../i18n";
import { noContent, apiError, stubFetch } from "../test/fakeServer";
import { Feedback } from "./Feedback";

afterEach(() => vi.unstubAllGlobals());

test.each([
  ["Yes", true],
  ["No", false],
])("sends %s once, then says thanks", async (name, helpful) => {
  const { fetchStub } = stubFetch({ "POST /api/feedback": noContent });
  render(<Feedback target="answer" />);
  expect(screen.getByRole("group", { name: "Was this helpful?" })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name }));

  expect(screen.getByText("Thanks for your feedback.")).toHaveFocus();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
  expect(fetchStub).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(fetchStub.mock.calls[0]![1]!.body))).toEqual({
    target: "answer",
    helpful,
  });
});

// A vote is a favour. A failure is not the user's problem, and shows no error.
test("says thanks in the page's language even when the vote cannot be saved", async () => {
  stubFetch({ "POST /api/feedback": () => apiError("STORAGE_UNAVAILABLE", 503) });
  render(
    <LanguageContext value="vi">
      <Feedback target="review" />
    </LanguageContext>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Có" }));

  expect(await screen.findByText("Cảm ơn bạn đã góp ý.")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});
