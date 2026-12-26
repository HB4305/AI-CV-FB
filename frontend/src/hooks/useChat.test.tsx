import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Turn } from "../api/types";
import { apiError, fakeStream, stubFetch } from "../test/fakeServer";
import { useChat } from "./useChat";

afterEach(() => vi.unstubAllGlobals());

const OLD: Turn[] = [
  { id: "a", question: "First?", answer: "Yes.", stopped: false },
  { id: "b", question: "Second?", answer: "Well", stopped: true },
];

// Every request gets the next stream.
function serve(count = 1) {
  const streams = Array.from({ length: count }, fakeStream);
  let next = 0;
  const { fetchStub } = stubFetch({
    "POST /api/chat": (init) => streams[next++]!.open(init),
  });
  const sent = (index: number) =>
    JSON.parse(fetchStub.mock.calls[index]?.[1]?.body as string) as {
      turnId: string;
      question: string;
      language: string;
    };
  return { streams, fetchStub, sent };
}

test("starts with the saved turns", () => {
  const { result } = renderHook(() => useChat(OLD, "en"));

  expect(result.current.turns).toEqual([
    { id: "a", question: "First?", answer: "Yes.", status: "done" },
    { id: "b", question: "Second?", answer: "Well", status: "stopped" },
  ]);
  expect(result.current.busy).toBe(false);
});

test("waits, then streams the answer, then is done", async () => {
  const { streams, sent } = serve();
  const { result } = renderHook(() => useChat([], "en"));

  act(() => result.current.send("  How?  "));

  expect(result.current.busy).toBe(true);
  expect(result.current.turns[0]).toMatchObject({ question: "How?", answer: "", status: "waiting" });
  expect(sent(0)).toEqual({ turnId: result.current.turns[0]?.id, question: "How?", language: "en" });

  streams[0]?.send({ type: "delta", text: "Add " });
  await waitFor(() => expect(result.current.turns[0]?.status).toBe("streaming"));
  expect(result.current.turns[0]?.answer).toBe("Add ");

  streams[0]?.send({ type: "delta", text: "numbers." }, { type: "done" });
  await waitFor(() => expect(result.current.turns[0]?.status).toBe("done"));
  expect(result.current.turns[0]?.answer).toBe("Add numbers.");
  expect(result.current.busy).toBe(false);
});

test("does not send a blank question, or a second one while answering", () => {
  const { fetchStub } = serve(2);
  const { result } = renderHook(() => useChat([], "en"));

  act(() => result.current.send("   "));
  expect(result.current.turns).toEqual([]);

  // Both in one go, as a fast double click would.
  act(() => {
    result.current.send("One?");
    result.current.send("Two?");
  });
  act(() => result.current.send("Three?"));

  expect(result.current.turns.map((turn) => turn.question)).toEqual(["One?"]);
  expect(fetchStub).toHaveBeenCalledTimes(1);
});

test("stop keeps what has arrived and allows the next question", async () => {
  const { streams } = serve(2);
  const { result } = renderHook(() => useChat([], "en"));
  act(() => result.current.send("How?"));
  streams[0]?.send({ type: "delta", text: "Add " });
  await waitFor(() => expect(result.current.turns[0]?.answer).toBe("Add "));

  act(() => result.current.stop());

  expect(streams[0]?.signal?.aborted).toBe(true);
  expect(result.current.turns[0]).toMatchObject({ answer: "Add ", status: "stopped" });
  expect(result.current.busy).toBe(false);

  act(() => result.current.send("Next?"));
  streams[1]?.send({ type: "done" });
  await waitFor(() => expect(result.current.turns[1]?.status).toBe("done"));
  // The first request ending late must not turn the stopped turn into a failed one.
  expect(result.current.turns[0]?.status).toBe("stopped");
});

test("stop with nothing running changes nothing", () => {
  const { result } = renderHook(() => useChat(OLD, "en"));

  act(() => result.current.stop());

  expect(result.current.turns.map((turn) => turn.status)).toEqual(["done", "stopped"]);
});

test("a failed turn keeps its text, and retry asks again with the same turnId", async () => {
  const { streams, sent } = serve(2);
  const { result } = renderHook(() => useChat([], "en"));
  act(() => result.current.send("How?"));
  streams[0]?.send({ type: "delta", text: "Add " });
  streams[0]?.close();

  await waitFor(() => expect(result.current.turns[0]?.status).toBe("failed"));
  expect(result.current.turns[0]).toMatchObject({ question: "How?", answer: "Add " });
  expect(result.current.turns[0]?.error?.code).toBe("AI_INTERRUPTED");

  act(() => result.current.retry(result.current.turns[0]!.id));

  expect(result.current.turns).toHaveLength(1);
  expect(result.current.turns[0]).toMatchObject({ answer: "", status: "waiting" });
  expect(result.current.turns[0]?.error).toBeUndefined();
  expect(sent(1)).toEqual(sent(0));

  streams[1]?.send({ type: "delta", text: "Again." }, { type: "done" });
  await waitFor(() => expect(result.current.turns[0]?.status).toBe("done"));
  expect(result.current.turns[0]?.answer).toBe("Again.");
});

test("shows the server's error when the question is refused, and keeps the older turns", async () => {
  stubFetch({ "POST /api/chat": () => apiError("SESSION_EXPIRED", 410) });
  const { result } = renderHook(() => useChat(OLD, "en"));

  act(() => result.current.send("How?"));

  await waitFor(() => expect(result.current.turns[2]?.status).toBe("failed"));
  expect(result.current.turns[2]?.error?.code).toBe("SESSION_EXPIRED");
  expect(result.current.turns.slice(0, 2).map((turn) => turn.answer)).toEqual(["Yes.", "Well"]);
});

test("cancels the request when the chat leaves the screen", () => {
  const { streams } = serve();
  const { result, unmount } = renderHook(() => useChat([], "en"));
  act(() => result.current.send("How?"));

  unmount();

  expect(streams[0]?.signal?.aborted).toBe(true);
});

test("keeps the token count of a saved answer and of a new one", async () => {
  const { streams } = serve();
  const saved = [{ id: "a", question: "First?", answer: "Yes.", stopped: false, tokens: 450 }];
  const { result } = renderHook(() => useChat(saved, "en"));
  expect(result.current.turns[0]?.tokens).toBe(450);

  act(() => result.current.send("How?"));
  streams[0]?.send({ type: "delta", text: "So." }, { type: "done", tokens: 612 });

  await waitFor(() => expect(result.current.turns[1]?.tokens).toBe(612));
});
