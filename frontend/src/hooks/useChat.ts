// The conversation: the turns on screen, and sending, stopping and retrying a question.
import { useEffect, useRef, useState } from "react";
import { streamChat } from "../api/chatStream";
import { toApiError } from "../api/client";
import type { ApiError, Language, Turn } from "../api/types";

export type ChatTurnView = {
  id: string;
  question: string;
  answer: string;
  status: "waiting" | "streaming" | "done" | "stopped" | "failed";
  tokens?: number;
  error?: ApiError;
};

function fromSaved({ id, question, answer, stopped, tokens }: Turn): ChatTurnView {
  return { id, question, answer, tokens, status: stopped ? "stopped" : "done" };
}

// A question is answered in the language of the page when it is asked, or asked again.
export function useChat(initialTurns: Turn[], language: Language) {
  const [turns, setTurns] = useState<ChatTurnView[]>(() => initialTurns.map(fromSaved));
  // The request that is running. A ref, because two clicks can come before the next render,
  // and the server must get one question at a time.
  const running = useRef<{ id: string; controller: AbortController } | null>(null);

  useEffect(() => () => running.current?.controller.abort(), []);

  function change(id: string, next: (turn: ChatTurnView) => Partial<ChatTurnView>) {
    setTurns((all) => all.map((turn) => (turn.id === id ? { ...turn, ...next(turn) } : turn)));
  }

  async function answer(id: string, question: string) {
    const controller = new AbortController();
    const request = { id, controller };
    running.current = request;
    try {
      for await (const event of streamChat({ turnId: id, question, language }, controller.signal)) {
        if (controller.signal.aborted) return;
        if (event.type === "delta") {
          change(id, (turn) => ({ answer: turn.answer + event.text, status: "streaming" }));
        } else if (event.type === "done") {
          change(id, () => ({ status: "done", tokens: event.tokens }));
        } else {
          change(id, () => ({ status: "failed", error: event.error }));
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        change(id, () => ({ status: "failed", error: toApiError(error) }));
      }
    } finally {
      // After a stop, a newer request may be here already.
      if (running.current === request) running.current = null;
    }
  }

  function send(text: string) {
    const question = text.trim();
    if (!question || running.current) return;
    // The browser names the turn, so that a retry is the same turn for the server too.
    const id = crypto.randomUUID();
    setTurns((all) => [...all, { id, question, answer: "", status: "waiting" }]);
    void answer(id, question);
  }

  function retry(turnId: string) {
    const turn = turns.find((other) => other.id === turnId);
    if (!turn || running.current) return;
    change(turnId, () => ({ answer: "", status: "waiting", error: undefined }));
    void answer(turnId, turn.question);
  }

  // Keeps what has arrived. The server saves the same part when the connection closes.
  function stop() {
    const request = running.current;
    if (!request) return;
    running.current = null;
    request.controller.abort();
    change(request.id, () => ({ status: "stopped" }));
  }

  const busy = turns.some((turn) => turn.status === "waiting" || turn.status === "streaming");

  return { turns, busy, send, stop, retry };
}
