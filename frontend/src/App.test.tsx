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
import { DRAFT } from "./test/draft";

beforeEach(stubXhr);
afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const NOTICE =
  "Your CV is not used to train AI. We send your CV, your job description and your questions to Cloudflare, whose AI writes the answers. When Cloudflare cannot answer, we send them through Vercel to the AI of Parasail. All three say that they do not keep them or train on them. Our server deletes your CV text and job description when you start over, or after 30 minutes of inactivity. The review and the chat, which can quote your CV, are kept for 30 days so that the site owner can read them, grouped by browser, and improve the answers.";

const session = (review: unknown) => () =>
  json({ reviews: review ? { en: review } : {}, turns: [] });
const button = (name: string | RegExp) => screen.findByRole("button", { name });
// The chooser, before and after a file is chosen.
const uploadInput = () => screen.findByLabelText(/choose (a pdf|another file)/i);
const reviewButton = () => screen.queryByRole("button", { name: "Review my CV" });

async function pick(file: File = pdf()) {
  fireEvent.change(await uploadInput(), { target: { files: [file] } });
}

// Chooses a file and asks for the review.
async function send() {
  await pick();
  fireEvent.click(await button("Review my CV"));
}

// Opens the flag menu in the header and picks a language.
async function choose(name: string) {
  fireEvent.click(await screen.findByRole("button", { name: /^(Language|Ngôn ngữ):/ }));
  fireEvent.click(screen.getByRole("button", { name }));
}

test("shows the heading, the upload area and the privacy notice", async () => {
  stubFetch({ "GET /api/session": noContent });

  render(<App />);

  expect(screen.getByRole("heading", { name: "CV Feedback" })).toBeInTheDocument();
  expect(await uploadInput()).toBeInTheDocument();
  expect(screen.getByText(NOTICE)).toBeInTheDocument();
  // In a new tab, so that a pasted job description is not lost.
  const link = screen.getByRole("link", { name: "Privacy and terms (opens in a new tab)" });
  expect(link).toHaveAttribute("href", "/privacy/");
  expect(link).toHaveAttribute("target", "_blank");
  expect(screen.queryByRole("button", { name: "Start over" })).not.toBeInTheDocument();
});

test("sends nothing until the user asks, so the job description can be added after the file", async () => {
  stubFetch({ "GET /api/session": noContent });
  render(<App />);
  expect(await uploadInput()).toBeInTheDocument();
  expect(reviewButton()).not.toBeInTheDocument(); // there is no file yet

  await pick();
  expect(screen.getByText("cv.pdf · 1 KB")).toBeInTheDocument();
  expect(FakeXhr.sent).toHaveLength(0);

  fireEvent.change(await jobBox(), { target: { value: "Backend developer" } });
  fireEvent.click(await button("Review my CV"));

  expect(FakeXhr.sent).toHaveLength(1);
  expect(FakeXhr.sent[0]?.body?.get("jobDescription")).toBe("Backend developer");
});

test("another file takes the place of the chosen one", async () => {
  stubFetch({ "GET /api/session": noContent });
  render(<App />);
  await pick();

  await pick(new File(["%PDF"], "new.pdf", { type: "application/pdf" }));
  fireEvent.click(await button("Review my CV"));

  expect((FakeXhr.sent[0]?.body?.get("cv") as File).name).toBe("new.pdf");
});

test("uploads the chosen file and shows why it was refused", async () => {
  stubFetch({ "GET /api/session": noContent });
  render(<App />);

  await send();
  expect(screen.getByText("cv.pdf · 1 KB")).toBeInTheDocument(); // now with its progress

  FakeXhr.sent[0]?.respond(422, { code: "PDF_NO_TEXT", message: "No text.", retryable: false });

  expect(await screen.findByRole("alert")).toHaveTextContent("No text.");
  expect(await uploadInput()).toBeInTheDocument();
});

test("says how long to wait when the uploads of this hour are used up", async () => {
  stubFetch({ "GET /api/session": noContent });
  render(<App />);
  await send();

  FakeXhr.sent[0]?.respond(429, {
    code: "TOO_MANY_REQUESTS",
    message: "Hourly limit.",
    retryable: true,
    retryAfterSeconds: 1500,
  });
  expect(await screen.findByRole("alert")).toHaveTextContent("You can try again in 25 min.");

  // Another problem, found before anything is sent, has no waiting time.
  await pick(new File(["x"], "cv.docx"));
  expect(screen.getByRole("alert")).toHaveTextContent(/^This file is not a PDF/);
  expect(screen.getByRole("alert")).not.toHaveTextContent("You can try again");
});

test("warns about a file that does not look like a CV, and reviews it only when asked", async () => {
  const { count } = stubFetch({
    "GET /api/session": noContent,
    "POST /api/review": () => json(REVIEW),
  });
  render(<App />);
  await send();

  FakeXhr.sent[0]?.respond(201, { fileName: "cv.pdf", truncated: false, looksLikeCv: false });

  expect(await screen.findByRole("alert")).toHaveTextContent("This file does not look like a CV");
  expect(count("POST /api/review")).toBe(0);
  // One button for one thing: "Choose another file" is the way back.
  expect(screen.queryByRole("button", { name: "Start over" })).not.toBeInTheDocument();

  fireEvent.click(await button("Review it anyway"));
  expect(await screen.findByRole("heading", { name: "Verdict" })).toBeInTheDocument();
});

test("goes back from the warning to the upload, deleting the file and keeping the job", async () => {
  const { count } = stubFetch({ "GET /api/session": noContent, "DELETE /api/session": noContent });
  render(<App />);
  fireEvent.change(await jobBox(), { target: { value: "Backend developer" } });
  await send();
  FakeXhr.sent[0]?.respond(201, { fileName: "cv.pdf", truncated: false, looksLikeCv: false });

  fireEvent.click(await button("Choose another file"));

  expect(await jobBox()).toHaveValue("Backend developer");
  expect(count("DELETE /api/session")).toBe(1);
  expect(reviewButton()).not.toBeInTheDocument(); // the file is forgotten
});

const jobBox = () => screen.findByLabelText<HTMLTextAreaElement>(/job description/i);

test("sends the job description, keeps it after a refused file and forgets it on Start over", async () => {
  stubFetch({
    "GET /api/session": noContent,
    "POST /api/review": () => json(REVIEW),
    "DELETE /api/session": noContent,
  });
  render(<App />);
  fireEvent.change(await jobBox(), { target: { value: "Backend developer" } });

  await send();
  expect(FakeXhr.sent[0]?.body?.get("jobDescription")).toBe("Backend developer");
  // Too late to change it for this upload.
  expect(screen.queryByLabelText(/job description/i)).not.toBeInTheDocument();
  FakeXhr.sent[0]?.respond(422, { code: "PDF_NO_TEXT", message: "No text.", retryable: false });
  expect(await jobBox()).toHaveValue("Backend developer");

  // The file is still chosen: one press sends it again.
  fireEvent.click(await button("Review my CV"));
  FakeXhr.sent[1]?.respond(201, { fileName: "cv.pdf", truncated: false });
  fireEvent.click(await button("Start over"));
  expect(await jobBox()).toHaveValue("");
  expect(reviewButton()).not.toBeInTheDocument(); // the file is forgotten too
});

test("shows the review with the privacy notice", async () => {
  stubFetch({ "GET /api/session": session(REVIEW) });

  render(<App />);

  expect(await screen.findByRole("heading", { name: "Verdict" })).toBeInTheDocument();
  expect(screen.getByText(NOTICE)).toBeInTheDocument();
});

test("frees the memory of the Markdown file after the download", async () => {
  stubFetch({ "GET /api/session": session(REVIEW) });
  // jsdom has neither files in memory nor downloads.
  const revoke = vi.fn();
  class FakeURL extends URL {
    static createObjectURL = () => "blob:review";
    static revokeObjectURL = revoke;
  }
  vi.stubGlobal("URL", FakeURL);
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  render(<App />);

  fireEvent.click(await button("Download the review"));

  expect(click).toHaveBeenCalledOnce();
  expect(revoke).toHaveBeenCalledExactlyOnceWith("blob:review");
});

test("says why the improved CV could not be written, and can try again", async () => {
  const answers = [apiError("AI_UNAVAILABLE", 503, true), json(DRAFT)];
  stubFetch({
    "GET /api/session": session(REVIEW),
    "POST /api/cv-draft": () => answers.shift() as Response,
  });
  render(<App />);

  fireEvent.click(await button("Export CV"));
  fireEvent.click(await button("Retry"));

  expect(await button(/ALEX EXAMPLE/)).toBeInTheDocument();
});

test("does not offer to export a CV of which only the start was read", async () => {
  stubFetch({
    "GET /api/session": () => json({ reviews: { en: REVIEW }, turns: [], truncated: true }),
  });
  render(<App />);

  expect(await screen.findByText(/too long to export/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Export CV" })).not.toBeInTheDocument();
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
  json({
    reviews: { en: REVIEW },
    turns: [{ id: "a", question: "Before?", answer, stopped: false }],
  });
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
  await screen.findByRole("region", { name: "Conversation" });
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

test("Start over deletes the session and cancels a running answer", async () => {
  const { stream, count } = await openChat();
  // One button for this. Close chat did the same thing.
  expect(screen.queryByRole("button", { name: "Close chat" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: CHIP }));

  fireEvent.click(screen.getByRole("button", { name: "Start over" }));

  expect(await uploadInput()).toBeInTheDocument();
  expect(count("DELETE /api/session")).toBe(1);
  expect(stream.signal?.aborted).toBe(true);
});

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

const REVIEW_VI = { ...REVIEW, verdict: "CV rõ ràng nhưng cần thêm số liệu." };
const bodyOf = (init?: RequestInit) => JSON.parse(init?.body as string) as unknown;

test("switches the page to Vietnamese and back, and remembers the choice", async () => {
  stubFetch({ "GET /api/session": noContent });
  render(<App />);
  await uploadInput();

  await choose("Tiếng Việt");

  expect(screen.getByRole("heading", { name: "Nhận xét CV" })).toBeInTheDocument();
  expect(screen.getByLabelText(/chọn file pdf/i)).toBeInTheDocument();
  expect(screen.getByText(/không được dùng để huấn luyện AI/)).toBeInTheDocument();
  expect(document.documentElement.lang).toBe("vi");
  expect(localStorage.getItem("language")).toBe("vi");

  await choose("English");

  expect(await uploadInput()).toBeInTheDocument();
  expect(document.documentElement.lang).toBe("en");
});

test("starts in Vietnamese when that was chosen before", async () => {
  localStorage.setItem("language", "vi");
  stubFetch({ "GET /api/session": noContent });

  render(<App />);

  expect(await screen.findByLabelText(/chọn file pdf/i)).toBeInTheDocument();
});

test("gets the review in the other language once, and keeps both", async () => {
  const asked: unknown[] = [];
  const { count } = stubFetch({
    "GET /api/session": session(REVIEW),
    "POST /api/review": (init) => {
      asked.push(bodyOf(init));
      return json(REVIEW_VI);
    },
  });
  render(<App />);
  await screen.findByRole("region", { name: "Conversation" });

  await choose("Tiếng Việt");

  expect(await screen.findByText(REVIEW_VI.verdict)).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Đánh giá chung" })).toBeInTheDocument();
  expect(asked).toEqual([{ language: "vi" }]);

  await choose("English");
  expect(screen.getByText(REVIEW.verdict)).toBeInTheDocument();
  await choose("Tiếng Việt");
  expect(screen.getByText(REVIEW_VI.verdict)).toBeInTheDocument();
  expect(count("POST /api/review")).toBe(1);
});

test("keeps the old review and offers a retry when the other language fails", async () => {
  const answers = [apiError("AI_UNAVAILABLE", 503, true), json(REVIEW_VI)];
  stubFetch({
    "GET /api/session": session(REVIEW),
    "POST /api/review": () => answers.shift() as Response,
  });
  render(<App />);
  await screen.findByRole("region", { name: "Conversation" });

  await choose("Tiếng Việt");

  expect(await screen.findByRole("alert")).toHaveTextContent("Dịch vụ AI không phản hồi");
  expect(screen.getByText(REVIEW.verdict)).toBeInTheDocument();
  fireEvent.click(await button("Thử lại"));
  expect(await screen.findByText(REVIEW_VI.verdict)).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("asks questions in the language of the page", async () => {
  localStorage.setItem("language", "vi");
  const asked: unknown[] = [];
  const stream = fakeStream();
  stubFetch({
    "GET /api/session": () => json({ reviews: { vi: REVIEW_VI }, turns: [] }),
    "POST /api/chat": (init) => {
      asked.push(bodyOf(init));
      return stream.open(init);
    },
  });
  render(<App />);

  fireEvent.click(await button("Mục nào cần thêm số liệu?"));

  expect(screen.getByText("Đang suy nghĩ…")).toBeInTheDocument();
  expect(asked).toMatchObject([{ question: "Mục nào cần thêm số liệu?", language: "vi" }]);
  stream.send({ type: "delta", text: "Mục đầu." }, { type: "done" });
  expect(await screen.findByText("Mục đầu.")).toBeInTheDocument();
});
