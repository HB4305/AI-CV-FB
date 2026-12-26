import { afterEach, expect, test, vi } from "vitest";
import { apiError, fakeStream, stubFetch } from "../test/fakeServer";
import { streamChat } from "./chatStream";
import { RequestError } from "./client";
import type { ChatEvent } from "./types";

afterEach(() => vi.unstubAllGlobals());

const INPUT = { turnId: "11111111-1111-4111-8111-111111111111", question: "How?", language: "en" as const };
const delta = (text: string): ChatEvent => ({ type: "delta", text });
const INTERRUPTED = {
  type: "error",
  error: {
    code: "AI_INTERRUPTED",
    message: "The answer was interrupted. Please try again.",
    retryable: true,
  },
};

function serve() {
  const stream = fakeStream();
  const { fetchStub } = stubFetch({ "POST /api/chat": (init) => stream.open(init) });
  return { stream, fetchStub };
}

async function collect(signal = new AbortController().signal) {
  const events: ChatEvent[] = [];
  for await (const event of streamChat(INPUT, signal)) events.push(event);
  return events;
}

test("sends the question as JSON and yields the events up to done", async () => {
  const { stream, fetchStub } = serve();
  stream.send(delta("Add "), delta("numbers."), { type: "done" });

  expect(await collect()).toEqual([delta("Add "), delta("numbers."), { type: "done" }]);

  const init = fetchStub.mock.calls[0]?.[1];
  expect(init?.headers).toEqual({ "Content-Type": "application/json" });
  expect(JSON.parse(init?.body as string)).toEqual(INPUT);
});

test("keeps a Vietnamese letter whole when it is split between two pieces", async () => {
  const { stream } = serve();
  const bytes = new TextEncoder().encode(
    'data: {"type":"delta","text":"Kỹ năng"}\n\ndata: {"type":"done"}\n\n',
  );
  const insideLetter = bytes.indexOf(0xe1) + 1; // "ỹ" is three bytes and starts with 0xe1
  stream.bytes(bytes.slice(0, insideLetter));
  stream.bytes(bytes.slice(insideLetter));

  expect(await collect()).toEqual([delta("Kỹ năng"), { type: "done" }]);
});

test("reports an interruption when the stream ends without done or error", async () => {
  const { stream } = serve();
  stream.send(delta("Add "));
  stream.close();

  expect(await collect()).toEqual([delta("Add "), INTERRUPTED]);
});

test("reports an interruption when the connection breaks during the answer", async () => {
  const { stream } = serve();
  const events: ChatEvent[] = [];
  stream.send(delta("Add "));

  for await (const event of streamChat(INPUT, new AbortController().signal)) {
    events.push(event);
    if (event.type === "delta") stream.breakConnection();
  }

  expect(events).toEqual([delta("Add "), INTERRUPTED]);
});

test("reports an interruption when a line cannot be read", async () => {
  const { stream } = serve();
  stream.bytes(new TextEncoder().encode("data: <html>\n\n"));

  expect(await collect()).toEqual([INTERRUPTED]);
});

test("stops reading at an error event", async () => {
  const { stream } = serve();
  const error = { code: "AI_INTERRUPTED", message: "Cut.", retryable: true } as const;
  stream.send({ type: "error", error }, delta("late"));

  expect(await collect()).toEqual([{ type: "error", error }]);
});

test("throws the server's error when the request is refused", async () => {
  stubFetch({ "POST /api/chat": () => apiError("TOO_MANY_REQUESTS", 429, true) });

  await expect(collect()).rejects.toEqual(
    new RequestError({
      code: "TOO_MANY_REQUESTS",
      message: "message for TOO_MANY_REQUESTS",
      retryable: true,
    }),
  );
});

test("throws an error that can be shown when the server cannot be reached", async () => {
  stubFetch({ "POST /api/chat": () => Promise.reject(new TypeError("offline")) });

  await expect(collect()).rejects.toThrow("We couldn't reach the server.");
});

test("is not an interruption when the user aborts", async () => {
  const { stream } = serve();
  const stop = new AbortController();
  const events: ChatEvent[] = [];
  stream.send(delta("Add "));

  const reading = (async () => {
    for await (const event of streamChat(INPUT, stop.signal)) {
      events.push(event);
      stop.abort();
    }
  })();

  await expect(reading).rejects.toThrow("Aborted");
  expect(events).toEqual([delta("Add ")]);
});
