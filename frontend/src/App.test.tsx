import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./App";
import { apiError, FakeXhr, json, noContent, pdf, REVIEW, stubFetch, stubXhr } from "./test/fakeServer";

beforeEach(stubXhr);
afterEach(() => vi.unstubAllGlobals());

const NOTICE =
  "Your CV text is deleted when you start over or close the chat, or after 30 minutes of inactivity. We send it to Google Gemini or Groq to generate feedback. On the free tier, Google may use this content to improve its products.";

const session = (review: unknown) => () => json({ review, turns: [] });
const button = (name: string) => screen.findByRole("button", { name });
const uploadInput = () => screen.findByLabelText(/choose a pdf/i);

test("shows the heading, the upload area and the privacy notice", async () => {
  stubFetch({ "GET /api/session": noContent });

  render(<App />);

  expect(screen.getByRole("heading", { name: "CV Feedback" })).toBeInTheDocument();
  expect(await uploadInput()).toBeInTheDocument();
  expect(screen.getByText(NOTICE)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Start over" })).not.toBeInTheDocument();
});

test("uploads the chosen file and shows why it was refused", async () => {
  stubFetch({ "GET /api/session": noContent });
  render(<App />);

  fireEvent.change(await uploadInput(), { target: { files: [pdf()] } });
  expect(screen.getByText("cv.pdf · 1 KB")).toBeInTheDocument();

  FakeXhr.sent[0]?.respond(422, { code: "PDF_NO_TEXT", message: "No text.", retryable: false });

  expect(await screen.findByRole("alert")).toHaveTextContent("No text.");
  expect(await uploadInput()).toBeInTheDocument();
});

test("shows the review with the privacy notice", async () => {
  stubFetch({ "GET /api/session": session(REVIEW) });

  render(<App />);

  expect(await screen.findByRole("heading", { name: "Verdict" })).toBeInTheDocument();
  expect(screen.getByText(NOTICE)).toBeInTheDocument();
});

test("starts over", async () => {
  const { count } = stubFetch({
    "GET /api/session": session(REVIEW),
    "DELETE /api/session": noContent,
  });
  render(<App />);

  fireEvent.click(await button("Start over"));

  expect(await uploadInput()).toBeInTheDocument();
  expect(count("DELETE /api/session")).toBe(1);
});

test("says the CV is not deleted when deleting fails, and lets the user try again", async () => {
  const answers = [apiError("STORAGE_UNAVAILABLE", 503, true), noContent()];
  stubFetch({
    "GET /api/session": session(REVIEW),
    "DELETE /api/session": () => answers.shift() as Response,
  });
  render(<App />);

  fireEvent.click(await button("Start over"));

  expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't delete your CV/);
  expect(screen.getByRole("heading", { name: "Verdict" })).toBeInTheDocument();

  fireEvent.click(await button("Try deleting again"));

  expect(await uploadInput()).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("offers to retry a review that failed", async () => {
  const answers = [apiError("AI_UNAVAILABLE", 503, true), json(REVIEW)];
  stubFetch({
    "GET /api/session": session(null),
    "POST /api/review": () => answers.shift() as Response,
  });
  render(<App />);

  expect(await screen.findByRole("alert")).toHaveTextContent("message for AI_UNAVAILABLE");
  fireEvent.click(await button("Retry"));

  expect(await screen.findByRole("heading", { name: "Verdict" })).toBeInTheDocument();
});

test("asks for a new upload when retrying cannot help", async () => {
  stubFetch({
    "GET /api/session": session(null),
    "POST /api/review": () => apiError("SESSION_EXPIRED", 410),
    "DELETE /api/session": noContent,
  });
  render(<App />);

  fireEvent.click(await button("Upload again"));

  expect(await uploadInput()).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
});
