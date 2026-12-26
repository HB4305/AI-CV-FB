import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "./App";
import {
  apiError,
  fakeStream,
  FakeXhr,
  json,
  noContent,
  pdf,
  REVIEW,
  stubFetch,
  stubXhr,
} from "./test/fakeServer";

beforeEach(stubXhr);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const NOTICE =
  "Your CV text is deleted when you start over or close the chat, or after 30 minutes of inactivity. We send it to Google Gemini or Cloudflare to generate feedback. On the free tier, Google may use this content to improve its products.";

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

const saved = (answer: string) => () =>
  json({ review: REVIEW, turns: [{ id: "a", question: "Before?", answer, stopped: false }] });
const CHIP = "Which bullets need numbers?";
const question = () => screen.getByRole("textbox", { name: "Ask about your CV" });

// The chat screen with a restored turn and one stream for the next answer.
async function openChat() {
  const stream = fakeStream();
  const server = stubFetch({
    "GET /api/session": saved("Because **numbers** help."),
    "POST /api/chat": (init) => stream.open(init),
    "DELETE /api/session": noContent,
  });
  render(<App />);
  await button("Close chat");
  // The button is on screen before React has run the effects that scroll and listen for
  // scrolling. React queues them with setImmediate, so one queued now runs after them.
  await new Promise((resolve) => setImmediate(resolve));
  return { stream, ...server };
}

test("shows the saved chat, with its Markdown", async () => {
  await openChat();

  expect(screen.getByText("Before?")).toBeInTheDocument();
  expect(screen.getByText("numbers").tagName).toBe("STRONG");
});

test("sends a suggestion, shows that it is thinking, then the answer", async () => {
  const { stream } = await openChat();

  fireEvent.click(screen.getByRole("button", { name: CHIP }));

  expect(screen.getByText("Thinking…")).toHaveAttribute("role", "status");
  expect(screen.getByRole("button", { name: CHIP })).toHaveAttribute("aria-disabled", "true");
  stream.send({ type: "delta", text: "The first one." }, { type: "done" });

  expect(await screen.findByText("The first one.")).toBeInTheDocument();
  expect(await button("Send")).toBeInTheDocument();
  expect(screen.queryByText("Thinking…")).not.toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("Answer ready.");
  expect(screen.getByRole("button", { name: CHIP })).toHaveAttribute("aria-disabled", "false");
});

test("offers the four suggestions", async () => {
  await openChat();

  for (const name of [
    "How do I fix the most important issue?",
    "Which skills should I highlight more?",
    "How can I make my summary stronger?",
    CHIP,
  ]) {
    expect(screen.getByRole("button", { name })).toBeInTheDocument();
  }
});

test("stops an answer", async () => {
  const { stream } = await openChat();
  fireEvent.change(question(), { target: { value: "How?" } });
  fireEvent.keyDown(question(), { key: "Enter" });
  stream.send({ type: "delta", text: "Half" });
  await screen.findByText("Half");

  fireEvent.click(screen.getByRole("button", { name: "Stop" }));

  expect(screen.getByText("Stopped.")).toBeInTheDocument();
  expect(screen.getByText("Half")).toBeInTheDocument();
  expect(stream.signal?.aborted).toBe(true);
});

test("retries an answer that failed", async () => {
  const answers = [apiError("AI_UNAVAILABLE", 503, true), fakeStream()] as const;
  let calls = 0;
  stubFetch({
    "GET /api/session": saved("Yes."),
    "POST /api/chat": (init) => (calls++ === 0 ? answers[0] : answers[1].open(init)),
  });
  render(<App />);
  fireEvent.click(await button(CHIP));
  expect(await screen.findByRole("alert")).toHaveTextContent("message for AI_UNAVAILABLE");

  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  answers[1].send({ type: "delta", text: "Now it works." }, { type: "done" });

  expect(await screen.findByText("Now it works.")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getAllByText(CHIP)).toHaveLength(2); // the chip and one turn
});

test("keeps the chat of an expired session and asks for a new upload", async () => {
  stubFetch({
    "GET /api/session": saved("Yes."),
    "POST /api/chat": () => apiError("SESSION_EXPIRED", 410),
    "DELETE /api/session": noContent,
  });
  render(<App />);

  fireEvent.click(await button(CHIP));

  expect(await screen.findByRole("alert")).toHaveTextContent("message for SESSION_EXPIRED");
  expect(screen.getByText("Before?")).toBeInTheDocument();
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Upload again" }));

  expect(await uploadInput()).toBeInTheDocument();
});

test.each(["Start over", "Close chat"])(
  "%s deletes the session and cancels a running answer",
  async (name) => {
    const { stream, count } = await openChat();
    fireEvent.click(screen.getByRole("button", { name: CHIP }));

    fireEvent.click(screen.getByRole("button", { name }));

    expect(await uploadInput()).toBeInTheDocument();
    expect(count("DELETE /api/session")).toBe(1);
    expect(stream.signal?.aborted).toBe(true);
  },
);

// jsdom has no layout, so the test gives the conversation its sizes.
function scrolledUp() {
  const area = screen.getByRole("region", { name: "Conversation" });
  Object.defineProperties(area, {
    scrollHeight: { get: () => 1000 },
    clientHeight: { get: () => 400 },
    scrollTop: { value: 0, writable: true },
  });
  fireEvent.scroll(area);
  return area;
}

test("opens a restored chat at its newest message", async () => {
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(1000);
  const scrolled = vi.spyOn(Element.prototype, "scrollTop", "set");

  await openChat();

  expect(scrolled).toHaveBeenLastCalledWith(1000);
});

test("offers to jump to the latest message after the user scrolls up", async () => {
  await openChat();
  expect(screen.queryByRole("button", { name: "Jump to latest" })).not.toBeInTheDocument();

  const area = scrolledUp();
  fireEvent.click(screen.getByRole("button", { name: "Jump to latest" }));

  expect(area.scrollTop).toBe(1000);
  expect(screen.queryByRole("button", { name: "Jump to latest" })).not.toBeInTheDocument();
});

test("brings a new question into view even after the user scrolled up", async () => {
  await openChat();
  const area = scrolledUp();

  fireEvent.click(screen.getByRole("button", { name: CHIP }));

  expect(area.scrollTop).toBe(1000);
});

test("offers no retry at all once the session has expired", async () => {
  const answers = [apiError("AI_UNAVAILABLE", 503, true), apiError("SESSION_EXPIRED", 410)];
  stubFetch({
    "GET /api/session": saved("Yes."),
    "POST /api/chat": () => answers.shift() as Response,
  });
  render(<App />);
  fireEvent.click(await button(CHIP));
  expect(await button("Retry")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: CHIP }));

  expect(await button("Upload again")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
});

test("offers no retry for an error that retrying cannot fix", async () => {
  stubFetch({
    "GET /api/session": saved("Yes."),
    "POST /api/chat": () => apiError("INVALID_REQUEST", 400),
  });
  render(<App />);

  fireEvent.click(await button(CHIP));

  expect(await screen.findByRole("alert")).toHaveTextContent("message for INVALID_REQUEST");
  expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
});
