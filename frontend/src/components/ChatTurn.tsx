// One question and its answer, in whatever state the answer is.
import type { ChatTurnView } from "../hooks/useChat";
import { ErrorNotice } from "./ErrorNotice";
import { Markdown } from "./Markdown";

// Without onRetry, a failed turn only says what went wrong.
export function ChatTurn({ turn, onRetry }: { turn: ChatTurnView; onRetry?: () => void }) {
  return (
    <li className="space-y-2 wrap-anywhere">
      <p className="ml-8 rounded-xl bg-blue-100 p-3 whitespace-pre-wrap">
        <span className="sr-only">You: </span>
        {turn.question}
      </p>
      <div className="space-y-2">
        {turn.answer && (
          <div className="rounded-xl border border-slate-300 bg-white p-3">
            <span className="sr-only">Answer: </span>
            <Markdown text={turn.answer} />
          </div>
        )}
        {turn.status === "waiting" && (
          <p role="status" className="animate-pulse text-slate-600">
            Thinking…
          </p>
        )}
        {turn.status === "stopped" && <p className="text-sm text-slate-600">Stopped.</p>}
        {turn.error && (
          <ErrorNotice
            error={turn.error}
            action={
              turn.error.retryable && onRetry ? { label: "Retry", onClick: onRetry } : undefined
            }
          />
        )}
      </div>
    </li>
  );
}
