import { act, renderHook, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  apiError,
  FakeXhr,
  json,
  noContent,
  pdf,
  REVIEW,
  stubFetch,
  stubXhr,
} from "../test/fakeServer";
import { useSession } from "./useSession";

beforeEach(stubXhr);
afterEach(() => vi.unstubAllGlobals());

const TURNS = [{ id: "1", question: "Why?", answer: "Because.", stopped: false }];

// Strict mode runs effects twice, as in development, so a doubled request would show.
const render = () => renderHook(() => useSession("en"), { wrapper: StrictMode });

async function renderOnUploadScreen() {
  const view = render();
  await waitFor(() => expect(view.result.current.state.phase).toBe("upload"));
  return view;
}

function answerUpload(truncated = false) {
  act(() => FakeXhr.sent[0]?.respond(201, { fileName: "cv.pdf", truncated }));
}

// A request that is answered only when the test says so.
function later() {
  let resolve: (response: Response) => void = () => {};
  const promise = new Promise<Response>((done) => (resolve = done));
  return { route: () => promise, resolve };
}

describe("upload", () => {
  test("starts loading, then asks for a file when there is no session", async () => {
    stubFetch({ "GET /api/session": noContent });

    const { result } = render();

    expect(result.current.state).toEqual({ phase: "loading" });
    await waitFor(() => expect(result.current.state).toEqual({ phase: "upload" }));
  });

  test("goes from the file to the review, asking for the review once", async () => {
    const review = later();
    const { count } = stubFetch({
      "GET /api/session": noContent,
      "POST /api/review": review.route,
    });
    const { result } = await renderOnUploadScreen();

    act(() => result.current.upload(pdf("cv.pdf", 2_000)));
    expect(result.current.state).toEqual({
      phase: "reading",
      file: { name: "cv.pdf", size: 2_000 },
      percent: 0,
    });

    act(() => FakeXhr.sent[0]?.progress(45, 100));
    expect(result.current.state).toMatchObject({ phase: "reading", percent: 45 });

    answerUpload(true);
    await waitFor(() =>
      expect(result.current.state).toEqual({ phase: "reviewing", truncated: true }),
    );

    await act(async () => review.resolve(json(REVIEW)));
    expect(result.current.state).toEqual({
      phase: "ready",
      reviews: { en: REVIEW },
      turns: [],
      truncated: true,
    });
    expect(count("POST /api/review")).toBe(1);
  });

  test("asks before it reviews a file that does not look like a CV", async () => {
    const { count } = stubFetch({
      "GET /api/session": noContent,
      "POST /api/review": () => json(REVIEW),
    });
    const { result } = await renderOnUploadScreen();
    act(() => result.current.upload(pdf()));

    act(() =>
      FakeXhr.sent[0]?.respond(201, { fileName: "cv.pdf", truncated: true, looksLikeCv: false }),
    );
    await waitFor(() =>
      expect(result.current.state).toEqual({ phase: "notCv", truncated: true }),
    );
    expect(count("POST /api/review")).toBe(0);

    await act(async () => result.current.reviewAnyway());
    expect(result.current.state).toMatchObject({ phase: "ready", truncated: true });
    expect(count("POST /api/review")).toBe(1);
  });

  test("shows that warning again after a reload, without asking for a review", async () => {
    const { count } = stubFetch({
      "GET /api/session": () => json({ reviews: {}, turns: [], looksLikeCv: false }),
    });

    const { result } = render();

    await waitFor(() =>
      expect(result.current.state).toEqual({ phase: "notCv", truncated: false }),
    );
    expect(count("POST /api/review")).toBe(0);
  });

  test.each([
    ["over 4 MB", pdf("cv.pdf", 4 * 1024 * 1024 + 1), "FILE_TOO_LARGE"],
    ["not a PDF", new File(["x"], "cv.docx", { type: "application/msword" }), "NOT_PDF"],
  ])("refuses a file that is %s without sending it", async (_name, file, code) => {
    stubFetch({ "GET /api/session": noContent });
    const { result } = await renderOnUploadScreen();

    act(() => result.current.upload(file));

    expect(result.current.state).toMatchObject({ phase: "upload", error: { code } });
    expect(FakeXhr.sent).toHaveLength(0);
  });

  test.each([
    ["exactly 4 MB", pdf("cv.pdf", 4 * 1024 * 1024)],
    ["without a type", new File(["x"], "CV.PDF")],
    ["named without .pdf", new File(["x"], "my-cv", { type: "application/pdf" })],
  ])("sends a PDF that is %s", async (_name, file) => {
    stubFetch({ "GET /api/session": noContent });
    const { result } = await renderOnUploadScreen();

    act(() => result.current.upload(file));

    expect(result.current.state.phase).toBe("reading");
    expect(FakeXhr.sent).toHaveLength(1);
  });

  test("goes back to the upload screen with the server's error", async () => {
    stubFetch({ "GET /api/session": noContent });
    const { result } = await renderOnUploadScreen();

    act(() => result.current.upload(pdf()));
    await act(async () =>
      FakeXhr.sent[0]?.respond(422, { code: "PDF_CORRUPT", message: "broken", retryable: false }),
    );

    expect(result.current.state).toEqual({
      phase: "upload",
      error: { code: "PDF_CORRUPT", message: "broken", retryable: false },
    });
  });

  test("keeps the CV when the review fails, and can ask again", async () => {
    const answers = [apiError("AI_UNAVAILABLE", 503, true), json(REVIEW)];
    const { count } = stubFetch({
      "GET /api/session": noContent,
      "POST /api/review": () => answers.shift() as Response,
    });
    const { result } = await renderOnUploadScreen();

    act(() => result.current.upload(pdf()));
    answerUpload(true);
    await waitFor(() => expect(result.current.state.phase).toBe("reviewFailed"));
    expect(result.current.state).toMatchObject({ error: { code: "AI_UNAVAILABLE" } });

    act(() => result.current.retryReview());

    await waitFor(() => expect(result.current.state.phase).toBe("ready"));
    expect(result.current.state).toMatchObject({ truncated: true });
    expect(count("POST /api/review")).toBe(2);
    expect(FakeXhr.sent).toHaveLength(1);
  });
});

describe("reload", () => {
  test("shows the saved review and chat again without a new review", async () => {
    const { count } = stubFetch({
      "GET /api/session": () => json({ reviews: { en: REVIEW }, turns: TURNS }),
    });

    const { result } = render();

    await waitFor(() =>
      expect(result.current.state).toEqual({
        phase: "ready",
        reviews: { en: REVIEW },
        turns: TURNS,
        truncated: false,
      }),
    );
    expect(count("POST /api/review")).toBe(0);
  });

  test("asks for the review once when the session has none", async () => {
    const { count } = stubFetch({
      "GET /api/session": () => json({ reviews: {}, turns: [] }),
      "POST /api/review": () => json(REVIEW),
    });

    const { result } = render();

    await waitFor(() => expect(result.current.state.phase).toBe("ready"));
    expect(count("POST /api/review")).toBe(1);
  });

  test("asks for a file, with the error, when the session cannot be read", async () => {
    stubFetch({ "GET /api/session": () => apiError("STORAGE_UNAVAILABLE", 503, true) });

    const { result } = render();

    await waitFor(() =>
      expect(result.current.state).toMatchObject({
        phase: "upload",
        error: { code: "STORAGE_UNAVAILABLE" },
      }),
    );
  });
});

describe("reset", () => {
  test("deletes the session and drops a review that arrives late", async () => {
    const review = later();
    const { count } = stubFetch({
      "GET /api/session": () => json({ reviews: {}, turns: [] }),
      "POST /api/review": review.route,
      "DELETE /api/session": noContent,
    });
    const { result } = render();
    await waitFor(() => expect(result.current.state.phase).toBe("reviewing"));

    await act(() => result.current.reset());
    expect(result.current.state).toEqual({ phase: "upload" });

    await act(async () => review.resolve(json(REVIEW)));

    expect(result.current.state).toEqual({ phase: "upload" });
    expect(count("DELETE /api/session")).toBe(1);
  });

  test("does not pretend: when deleting fails, it says so and changes nothing", async () => {
    stubFetch({
      "GET /api/session": () => json({ reviews: { en: REVIEW }, turns: [] }),
      "DELETE /api/session": () => apiError("STORAGE_UNAVAILABLE", 503, true),
    });
    const { result } = render();
    await waitFor(() => expect(result.current.state.phase).toBe("ready"));

    await act(async () => {
      await expect(result.current.reset()).rejects.toMatchObject({
        error: { code: "STORAGE_UNAVAILABLE" },
      });
    });

    expect(result.current.state.phase).toBe("ready");
  });

  test("keeps waiting for the review when deleting fails", async () => {
    const review = later();
    stubFetch({
      "GET /api/session": () => json({ reviews: {}, turns: [] }),
      "POST /api/review": review.route,
      "DELETE /api/session": () => apiError("STORAGE_UNAVAILABLE", 503, true),
    });
    const { result } = render();
    await waitFor(() => expect(result.current.state.phase).toBe("reviewing"));

    await act(async () => {
      await expect(result.current.reset()).rejects.toThrow();
    });
    await act(async () => review.resolve(json(REVIEW)));

    expect(result.current.state.phase).toBe("ready");
  });
});
