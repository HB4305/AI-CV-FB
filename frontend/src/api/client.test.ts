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
import { deleteSession, fetchReview, fetchSession, RequestError, uploadCv } from "./client";

afterEach(() => vi.unstubAllGlobals());

const signal = () => new AbortController().signal;

// The error a request failed with.
async function failure(work: Promise<unknown>) {
  const error = await work.then(
    () => expect.fail("the request should fail"),
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(RequestError);
  return (error as RequestError).error;
}

describe("requests with fetch", () => {
  test("asks for the review with POST, in the language of the page", async () => {
    const { count, fetchStub } = stubFetch({ "POST /api/review": () => json(REVIEW) });

    await expect(fetchReview("en", signal())).resolves.toEqual(REVIEW);
    expect(count("POST /api/review")).toBe(1);
    expect(JSON.parse(fetchStub.mock.calls[0]?.[1]?.body as string)).toEqual({ language: "en" });
  });

  test("reads a saved session", async () => {
    stubFetch({ "GET /api/session": () => json({ reviews: {}, turns: [] }) });

    await expect(fetchSession()).resolves.toEqual({ reviews: {}, turns: [] });
  });

  test("answers null when there is no session", async () => {
    stubFetch({ "GET /api/session": noContent });

    await expect(fetchSession()).resolves.toBeNull();
  });

  test("deletes the session", async () => {
    const { count } = stubFetch({ "DELETE /api/session": noContent });

    await expect(deleteSession()).resolves.toBeUndefined();
    expect(count("DELETE /api/session")).toBe(1);
  });

  test("passes on the error the server sent", async () => {
    stubFetch({ "DELETE /api/session": () => apiError("STORAGE_UNAVAILABLE", 503, true) });

    expect(await failure(deleteSession())).toEqual({
      code: "STORAGE_UNAVAILABLE",
      message: "message for STORAGE_UNAVAILABLE",
      retryable: true,
    });
  });

  test.each([
    ["an error page", () => new Response("<html>oops</html>", { status: 500 })],
    ["JSON of another shape", () => json({ error: "oops" }, 502)],
    ["a page instead of data", () => new Response("<html></html>", { status: 200 })],
  ])("turns %s into an error that can be retried", async (_name, route) => {
    stubFetch({ "POST /api/review": route });

    expect(await failure(fetchReview("en", signal()))).toMatchObject({
      code: "INTERNAL",
      retryable: true,
    });
  });

  test("turns a lost connection into an error that can be retried", async () => {
    stubFetch({
      "POST /api/review": () => Promise.reject(new TypeError("Failed to fetch")),
    });

    const error = await failure(fetchReview("en", signal()));

    expect(error.retryable).toBe(true);
    expect(error.message).toMatch(/connection/i);
    expect(error.code).toBe("UNREACHABLE"); // its own code, so that it can be translated
  });

  test("leaves a cancelled request as a cancellation", async () => {
    const controller = new AbortController();
    controller.abort();
    stubFetch({
      "POST /api/review": () => Promise.reject(controller.signal.reason),
    });

    await expect(fetchReview("en", controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  });

  test("always reads 413 as a file that is too large", async () => {
    // Vercel refuses a very large body itself, with a page that is not our JSON.
    stubFetch({ "POST /api/review": () => new Response("Payload Too Large", { status: 413 }) });

    expect(await failure(fetchReview("en", signal()))).toMatchObject({
      code: "FILE_TOO_LARGE",
      retryable: false,
    });
  });
});

describe("uploadCv", () => {
  beforeEach(stubXhr);

  const sent = () => {
    const xhr = FakeXhr.sent[0];
    if (!xhr) throw new Error("nothing was sent");
    return xhr;
  };

  test("sends the file, reports the progress and returns the answer", async () => {
    const onProgress = vi.fn();
    const file = pdf();

    const work = uploadCv(file, "", onProgress, signal());
    sent().progress(45, 100);
    sent().respond(201, { fileName: "cv.pdf", truncated: false });

    await expect(work).resolves.toEqual({ fileName: "cv.pdf", truncated: false });
    expect(sent().method).toBe("POST");
    expect(sent().url).toBe("/api/cv");
    // Without it the server keeps no history of this CV.
    expect(sent().headers).toEqual({ "X-Privacy-Notice": "history-visitor" });
    expect(sent().body?.get("cv")).toBeInstanceOf(File);
    expect((sent().body?.get("cv") as File).name).toBe("cv.pdf");
    expect(onProgress).toHaveBeenCalledWith(45);
  });

  test("appends jobDescription to the form when provided", async () => {
    const work = uploadCv(pdf(), "Software Engineer role", () => {}, signal());
    sent().respond(201, { fileName: "cv.pdf", truncated: false });
    await work;
    expect(sent().body?.get("jobDescription")).toBe("Software Engineer role");
  });

  test("omits jobDescription from the form when empty", async () => {
    const work = uploadCv(pdf(), "", () => {}, signal());
    sent().respond(201, { fileName: "cv.pdf", truncated: false });
    await work;
    expect(sent().body?.get("jobDescription")).toBeNull();
  });

  test("passes on the error the server sent", async () => {
    const work = uploadCv(pdf(), "", () => {}, signal());
    sent().respond(422, { code: "PDF_NO_TEXT", message: "no text", retryable: false });

    expect(await failure(work)).toEqual({
      code: "PDF_NO_TEXT",
      message: "no text",
      retryable: false,
    });
  });

  test("always reads 413 as a file that is too large", async () => {
    const work = uploadCv(pdf(), "", () => {}, signal());
    sent().respond(413, "Request Entity Too Large");

    expect(await failure(work)).toMatchObject({ code: "FILE_TOO_LARGE" });
  });

  test("turns a lost connection into an error that can be retried", async () => {
    const work = uploadCv(pdf(), "", () => {}, signal());
    sent().onerror?.();

    const error = await failure(work);
    expect(error.retryable).toBe(true);
    expect(error.message).toMatch(/connection/i);
    expect(error.code).toBe("UNREACHABLE"); // its own code, so that it can be translated
  });

  test("turns an answer that is not JSON into an error that can be retried", async () => {
    const work = uploadCv(pdf(), "", () => {}, signal());
    sent().respond(201, "<html></html>");

    expect(await failure(work)).toMatchObject({ code: "INTERNAL", retryable: true });
  });

  test("stops the upload when it is cancelled", async () => {
    const controller = new AbortController();

    const work = uploadCv(pdf(), "", () => {}, controller.signal);
    controller.abort();

    await expect(work).rejects.toMatchObject({ name: "AbortError" });
    expect(sent().aborted).toBe(true);
  });

  test("does not send anything when already cancelled", async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(uploadCv(pdf(), "", () => {}, controller.signal)).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(FakeXhr.sent).toHaveLength(0);
  });
});
