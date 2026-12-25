// The review and the conversation under it. Only this part scrolls; the box stays at the bottom.
import { useEffect } from "react";
import type { Review, Turn } from "../api/types";
import { useAutoScroll } from "../hooks/useAutoScroll";
import { useChat } from "../hooks/useChat";
import { ChatTurn } from "./ChatTurn";
import { MessageBox } from "./MessageBox";
import { PrivacyNotice } from "./PrivacyNotice";
import { ReviewCards } from "./ReviewCards";
import { SuggestionChips } from "./SuggestionChips";

type Props = {
  review: Review;
  savedTurns: Turn[];
  truncated: boolean;
  onUploadAgain: () => void;
};

export function ChatScreen({ review, savedTurns, truncated, onUploadAgain }: Props) {
  const { turns, busy, send, stop, retry } = useChat(savedTurns);
  const { containerRef, atBottom, jumpToLatest } = useAutoScroll(turns);
  // The CV is gone from the server, so no more questions. The chat stays readable.
  const expired = turns.some((turn) => turn.error?.code === "SESSION_EXPIRED");
  const answered = turns.at(-1)?.status === "done";

  // After a reload, opens at the newest answer and not at the top of the review.
  useEffect(() => {
    if (savedTurns.length > 0) jumpToLatest();
  }, [savedTurns, jumpToLatest]);

  function ask(question: string) {
    jumpToLatest(); // a new question is always brought into view
    send(question);
  }

  function showLatest() {
    jumpToLatest();
    containerRef.current?.focus(); // the button goes away, so the focus needs a place
  }

  return (
    <>
      <div className="relative min-h-0 flex-1">
        <div
          ref={containerRef}
          role="region"
          aria-label="Conversation"
          tabIndex={0} // so that the keyboard can scroll it
          // relative: the hidden "You:" labels are positioned, and without it they would
          // escape this box and make the whole page scroll.
          className="relative h-full space-y-4 overflow-y-auto p-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-700"
        >
          <ReviewCards review={review} truncated={truncated} />
          <PrivacyNotice />
          <ul className="space-y-4">
            {turns.map((turn) => (
              <ChatTurn
                key={turn.id}
                turn={turn}
                onRetry={expired ? undefined : () => retry(turn.id)}
              />
            ))}
          </ul>
        </div>
        {!atBottom && turns.length > 0 && (
          <button
            type="button"
            className="button absolute bottom-2 left-1/2 -translate-x-1/2 bg-white shadow"
            onClick={showLatest}
          >
            Jump to latest
          </button>
        )}
        {/* Tells a screen reader that the answer is complete. Reading it word by word as it
            streams would be too much. */}
        <p role="status" className="sr-only">
          {answered && "Answer ready."}
        </p>
      </div>

      <div className="space-y-2 border-t border-slate-300 p-3">
        {expired ? (
          <button type="button" className="button w-full bg-white" onClick={onUploadAgain}>
            Upload again
          </button>
        ) : (
          <>
            <SuggestionChips disabled={busy} onPick={ask} />
            <MessageBox busy={busy} onSend={ask} onStop={stop} />
          </>
        )}
      </div>
    </>
  );
}
