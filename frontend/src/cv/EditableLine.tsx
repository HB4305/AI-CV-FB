// One line of the CV preview. A click turns it into a box to type in.
import { useEffect, useRef } from "react";
import type { Line } from "../api/types";
import { useText } from "../i18n";
import { firstGap, hasGap, splitGaps, toSpans } from "./richText";

type Props = {
  line: Line;
  value: string; // what the line says now
  editing: boolean;
  onOpen: () => void;
  onChange: (text: string) => void;
  onClose: () => void;
};

// Links are only underlined here: a click opens the line, not the page.
function Rich({ text }: { text: string }) {
  return toSpans(text).map((span, index) => (
    <span
      key={index}
      className={`${span.bold ? "font-bold" : ""} ${span.italic ? "italic" : ""} ${span.url ? "underline" : ""}`}
    >
      {splitGaps(span.text).map((part, i) =>
        hasGap(part) ? (
          <mark key={i} className="rounded-sm bg-amber-300 px-0.5 text-black">
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </span>
  ));
}

export function EditableLine({ line, value, editing, onOpen, onChange, onClose }: Props) {
  const text = useText();
  const button = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);

  // After editing, the keyboard goes on from the same line.
  useEffect(() => {
    if (wasEditing.current && !editing) button.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  if (editing) {
    return <LineEditor line={line} value={value} onChange={onChange} onClose={onClose} />;
  }
  if (!value && !line.text) return null; // the CV has nothing here
  const changed = line.changed && value === line.text;
  return (
    <button
      ref={button}
      type="button"
      className="cv-line"
      data-changed={changed || undefined}
      onClick={onOpen}
    >
      <span className="sr-only">{text.editLine}</span>
      {value ? <Rich text={value} /> : <i className="text-slate-600">{text.deletedLine}</i>}
      {changed && <span className="sr-only"> ({text.cvLegendChanged})</span>}
    </button>
  );
}

function LineEditor({ line, value, onChange, onClose }: Omit<Props, "editing" | "onOpen">) {
  const text = useText();
  const box = useRef<HTMLTextAreaElement>(null);

  // A missing number is selected, so that typing replaces it.
  useEffect(() => {
    const field = box.current!;
    const [start, end] = firstGap(field.value) ?? [field.value.length, field.value.length];
    field.focus();
    field.setSelectionRange(start, end);
  }, []);

  function replace(next: string) {
    onChange(next);
    box.current?.focus();
  }

  const small = "button bg-white px-3 text-sm";
  return (
    <div className="my-1 space-y-2 rounded-lg border border-slate-400 bg-slate-50 p-3 text-left font-sans text-base leading-normal font-normal text-slate-900">
      <textarea
        ref={box}
        aria-label={text.lineText}
        className="field-sizing-content block min-h-11 w-full resize-none rounded-lg border border-slate-500 bg-white px-3 py-2 focus-visible:outline-2 focus-visible:outline-blue-700"
        rows={Math.ceil(value.length / 50) || 1}
        value={value}
        // A line of the CV is one line.
        onChange={(event) => onChange(event.target.value.replace(/\n/g, " "))}
        onKeyDown={(event) => {
          // Enter also picks a word while Vietnamese is being typed. That one is not the end.
          const done = event.key === "Enter" && !event.nativeEvent.isComposing;
          if (!done && event.key !== "Escape") return;
          event.preventDefault();
          onClose();
        }}
      />
      <p className="text-sm text-slate-600">{text.boldHint}</p>
      {line.original && (
        <p className="text-sm text-slate-700">
          <span className="font-medium">{text.lineBefore}</span>
          {line.original}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={small} onClick={onClose}>
          {text.doneEditing}
        </button>
        {line.original && value !== line.original && (
          <button type="button" className={small} onClick={() => replace(line.original!)}>
            {text.useOriginal}
          </button>
        )}
        {value !== line.text && (
          <button type="button" className={small} onClick={() => replace(line.text)}>
            {line.changed ? text.useAi : text.undoEdit}
          </button>
        )}
        {value && (
          <button
            type="button"
            className={small}
            onClick={() => {
              onChange("");
              onClose();
            }}
          >
            {text.deleteLine}
          </button>
        )}
      </div>
    </div>
  );
}
