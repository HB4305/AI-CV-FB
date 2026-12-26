// Where the user writes a question. The button is Send, or Stop while an answer is coming.
import { useState, type KeyboardEvent } from "react";
import { useText } from "../i18n";

const MAX_QUESTION_CHARS = 2_000;

type Props = { busy: boolean; onSend: (question: string) => void; onStop: () => void };

export function MessageBox({ busy, onSend, onStop }: Props) {
  const [text, setText] = useState("");
  const words = useText();
  const question = text.trim();
  // No maxLength on the box: it would cut a pasted text without saying so.
  const tooLong = question.length > MAX_QUESTION_CHARS;

  function send() {
    if (busy || tooLong || !question) return;
    onSend(question);
    setText("");
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Enter" || event.shiftKey) return;
    // While a Vietnamese input method is building a letter, Enter belongs to it.
    // Safari reports that Enter after the letter is done, and only keyCode 229 tells.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    send();
  }

  return (
    <div>
      {tooLong && (
        <p id="question-problem" role="alert" className="mb-2 text-sm text-red-800">
          {words.questionTooLong}
        </p>
      )}
      <div className="flex items-end gap-2">
        <textarea
          className="field-sizing-content max-h-40 min-h-11 flex-1 resize-none rounded-lg border border-slate-500 bg-white px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          rows={1}
          aria-label={words.askAboutCv}
          aria-invalid={tooLong}
          aria-describedby={tooLong ? "question-problem" : undefined}
          placeholder={words.askAboutCv}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
        />
        {/* One button for both, so it keeps the keyboard focus when it changes. */}
        <button type="button" className="button bg-white" onClick={busy ? onStop : send}>
          {busy ? words.stop : words.send}
        </button>
      </div>
    </div>
  );
}
