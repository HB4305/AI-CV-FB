// One question and its answer, in whatever state the answer is.
import { useRef } from "react";
import type { ChatTurnView } from "../hooks/useChat";
import { useText } from "../i18n";
import { ErrorNotice } from "./ErrorNotice";
import { Feedback } from "./Feedback";
import { Markdown } from "./Markdown";

type Props = {
  turn: ChatTurnView;
  onRetry?: () => void; // without it, a failed turn only says what went wrong
  readOnly?: boolean; // for the admin, who reads it: there is nothing to vote on
};

export function ChatTurn({ turn, onRetry, readOnly }: Props) {
  const item = useRef<HTMLLIElement>(null);
  const text = useText();

  // The Retry button goes away once pressed. The focus stays on this turn, or the keyboard
  // would start again from the top of the page.
  function retry() {
    item.current?.focus();
    onRetry?.();
  }

  return (
    <li
      ref={item}
      tabIndex={-1}
      className="space-y-2 wrap-anywhere focus-visible:outline-2 focus-visible:outline-blue-700"
    >
      <p className="ml-8 rounded-xl bg-blue-100 p-3 whitespace-pre-wrap">
        <span className="sr-only">{text.you}</span>
        {turn.question}
      </p>
      <div className="space-y-2">
        {turn.answer && (
          <div className="rounded-xl border border-slate-300 bg-white p-3">
            <span className="sr-only">{text.answer}</span>
            <Markdown text={turn.answer} />
          </div>
        )}
        {turn.tokens && <p className="text-sm text-slate-600">{text.tokensUsed(turn.tokens)}</p>}
        {turn.status === "done" && !readOnly && <Feedback target="answer" />}
        {turn.status === "waiting" && (
          <p role="status" className="animate-pulse text-slate-600">
            {text.thinking}
          </p>
        )}
        {turn.status === "stopped" && <p className="text-sm text-slate-600">{text.stopped}</p>}
        {turn.error && (
          <ErrorNotice
            error={turn.error}
            action={
              turn.error.retryable && onRetry ? { label: text.retry, onClick: retry } : undefined
            }
          />
        )}
      </div>
    </li>
  );
}
