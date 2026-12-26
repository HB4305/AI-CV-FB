// Asks a question and reads the answer as it is written. EventSource can only GET, so the
// Server-Sent Events are read from a fetch response here.
import { readAnswer, unreachable } from "./client";
import type { ApiError, ChatEvent, Language } from "./types";

const INTERRUPTED: ApiError = {
  code: "AI_INTERRUPTED",
  message: "The answer was interrupted. Please try again.",
  retryable: true,
};

type Question = { turnId: string; question: string; language: Language };

// Returns once the answer starts. A refused question throws a RequestError.
async function ask(input: Question, signal: AbortSignal): Promise<Response> {
  let response: Response;
  let refusal = "";
  try {
    response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal,
    });
    if (!response.ok) refusal = await response.text();
  } catch (error) {
    if (signal.aborted) throw error;
    throw unreachable();
  }
  if (!response.ok) readAnswer(response.status, refusal); // always throws here
  return response;
}

async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent> {
  // Not "for await" over the body: not every browser can do that.
  const reader = body.getReader();
  // With `stream: true` it keeps the first bytes of a letter until the rest arrives.
  const decoder = new TextDecoder();
  let pending = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      pending += decoder.decode(value, { stream: true });
      const lines = pending.split("\n");
      pending = lines.pop() ?? ""; // the last piece has not ended yet
      for (const line of lines) {
        if (line.startsWith("data: ")) yield JSON.parse(line.slice("data: ".length)) as ChatEvent;
      }
    }
  } finally {
    // Closes the connection if the caller stops early. A broken body refuses, which is fine.
    reader.cancel().catch(() => {});
  }
}

// Ends with "done" or "error", unless the user aborts, which throws.
export async function* streamChat(
  input: Question,
  signal: AbortSignal,
): AsyncGenerator<ChatEvent> {
  const response = await ask(input, signal);
  try {
    if (response.body) {
      for await (const event of readEvents(response.body)) {
        yield event;
        if (event.type !== "delta") return;
      }
    }
  } catch (error) {
    if (signal.aborted) throw error;
    // Otherwise the connection broke, which is an interruption too.
  }
  yield { type: "error", error: INTERRUPTED };
}
