// The review and the conversation under it. Only this part scrolls; the box stays at the bottom.
import { useEffect, useRef } from "react";
import type { ApiError, Review, Turn } from "../api/types";
import { CvEditor } from "../cv/CvEditor";
import { useCvDraft } from "../cv/useCvDraft";
import { useAutoScroll } from "../hooks/useAutoScroll";
import { useChat } from "../hooks/useChat";
import { useLanguage, useText } from "../i18n";
import { buildMarkdown } from "../utils/buildMarkdown";
import { saveFile } from "../utils/saveFile";
import { ChatTurn } from "./ChatTurn";
import { ErrorNotice } from "./ErrorNotice";
import { Feedback } from "./Feedback";
import { MessageBox } from "./MessageBox";
import { PrivacyNotice } from "./PrivacyNotice";
import { ReviewCards } from "./ReviewCards";
import { SuggestionChips } from "./SuggestionChips";

type Props = {
  review: Review;
  // The review being written again after a change of language.
  translation: { pending: boolean; error?: ApiError; retry: () => void };
  savedTurns: Turn[];
  truncated: boolean;
  onUploadAgain: () => void;
};

export function ChatScreen({ review, translation, savedTurns, truncated, onUploadAgain }: Props) {
  const text = useText();
  const language = useLanguage();
  const { turns, busy, send, stop, retry } = useChat(savedTurns, language);
  const { containerRef, atBottom, jumpToLatest } = useAutoScroll(turns);
  const cv = useCvDraft(language);
  const exportButton = useRef<HTMLButtonElement>(null);

  // Back from the CV, to the button that opened it.
  const showsCv = Boolean(cv.draft);
  const showedCv = useRef(false);
  useEffect(() => {
    if (showedCv.current && !showsCv) exportButton.current?.focus();
    showedCv.current = showsCv;
  }, [showsCv]);

  function downloadMarkdown() {
    const blob = new Blob([buildMarkdown(review, text)], { type: "text/markdown" });
    saveFile(blob, "cv-review.md");
  }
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
      {cv.draft && (
        <CvEditor draft={cv.draft} fixes={review.fixes} edits={cv.edits} onEdit={cv.edit} onBack={cv.close} />
      )}
      {/* Only hidden, so that an answer goes on while the CV is open. */}
      <div className={showsCv ? "hidden" : "contents"}>
        <div className="relative min-h-0 flex-1">
          <div
            ref={containerRef}
            role="region"
            aria-label={text.conversation}
            tabIndex={0} // so that the keyboard can scroll it
            // relative: the hidden "You:" labels are positioned, and without it they would
            // escape this box and make the whole page scroll.
            className="relative h-full space-y-4 overflow-y-auto p-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-700"
          >
            {translation.pending && <p role="status">{text.rewritingReview}</p>}
            {translation.error && (
              <ErrorNotice
                error={translation.error}
                action={
                  translation.error.retryable
                    ? { label: text.retry, onClick: translation.retry }
                    : { label: text.uploadAgain, onClick: onUploadAgain }
                }
              />
            )}
            <ReviewCards review={review} truncated={truncated} />
            {/* The key: a review in another language is asked about again. */}
            <Feedback key={review.verdict} target="review" />
            <div className="flex flex-wrap gap-2">
              {!truncated && (
                <button
                  type="button"
                  className="button bg-white"
                  ref={exportButton}
                  disabled={cv.writing}
                  onClick={() => void cv.show()}
                >
                  {text.exportCv}
                </button>
              )}
              <button type="button" className="button bg-white" onClick={downloadMarkdown}>
                {text.downloadMarkdown}
              </button>
            </div>
            {truncated && <p>{text.exportCvTooLong}</p>}
            {cv.writing && <p role="status">{text.writingCv}</p>}
            {cv.error && (
              <ErrorNotice
                error={cv.error}
                action={
                  cv.error.retryable
                    ? { label: text.retry, onClick: () => void cv.show() }
                    : { label: text.uploadAgain, onClick: onUploadAgain }
                }
              />
            )}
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
              {text.jumpToLatest}
            </button>
          )}
          {/* Tells a screen reader that the answer is complete. Reading it word by word as it
              streams would be too much. */}
          <p role="status" className="sr-only">
            {answered && text.answerReady}
          </p>
        </div>

        <div className="space-y-2 border-t border-slate-300 p-3 short:space-y-1 short:p-2">
          {expired ? (
            <button type="button" className="button w-full bg-white" onClick={onUploadAgain}>
              {text.uploadAgain}
            </button>
          ) : (
            <>
              <SuggestionChips disabled={busy} onPick={ask} />
              <MessageBox busy={busy} onSend={ask} onStop={stop} />
            </>
          )}
        </div>
      </div>
    </>
  );
}
