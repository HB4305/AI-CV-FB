// "Was this helpful?" under a review or an answer.
import { useEffect, useId, useRef, useState } from "react";
import { sendFeedback } from "../api/client";
import { useText } from "../i18n";

export function Feedback({ target }: { target: "review" | "answer" }) {
  const [sent, setSent] = useState(false);
  const thanks = useRef<HTMLParagraphElement>(null);
  const question = useId();
  const text = useText();

  // The buttons go away, so the focus needs a place.
  useEffect(() => {
    if (sent) thanks.current?.focus();
  }, [sent]);

  function vote(helpful: boolean) {
    setSent(true);
    // A vote is a favour. A failure is not the user's problem.
    sendFeedback(target, helpful).catch(() => {});
  }

  if (sent) {
    return (
      <p
        ref={thanks}
        tabIndex={-1}
        className="text-right text-sm text-slate-600 focus-visible:outline-2 focus-visible:outline-blue-700"
      >
        {text.feedbackThanks}
      </p>
    );
  }
  return (
    <div role="group" aria-labelledby={question} className="flex flex-wrap items-center justify-end gap-2">
      <span id={question} className="text-sm text-slate-600">
        {text.helpfulQuestion}
      </span>
      {/* Together, so that a narrow screen never splits them. */}
      <span className="flex gap-2">
        <button type="button" className="button" onClick={() => vote(true)}>
          {text.yes}
        </button>
        <button type="button" className="button" onClick={() => vote(false)}>
          {text.no}
        </button>
      </span>
    </div>
  );
}
