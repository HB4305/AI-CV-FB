// Fixed questions, so showing them costs no AI call. On a phone they are one row that scrolls
// sideways, to leave room for the conversation. A wider screen shows all four.
const SUGGESTIONS = [
  "How do I fix the most important issue?",
  "Which skills should I highlight more?",
  "How can I make my summary stronger?",
  "Which bullets need numbers?",
];

type Props = { disabled: boolean; onPick: (question: string) => void };

export function SuggestionChips({ disabled, onPick }: Props) {
  return (
    // p-1 leaves room for the focus outline, which a scrolling box would cut off.
    <ul className="flex gap-2 overflow-x-auto p-1 sm:flex-wrap">
      {SUGGESTIONS.map((suggestion) => (
        <li key={suggestion} className="shrink-0">
          {/* aria-disabled, not disabled: a disabled button loses the keyboard focus. */}
          <button
            type="button"
            className="button bg-white text-sm"
            aria-disabled={disabled}
            onClick={() => !disabled && onPick(suggestion)}
          >
            {suggestion}
          </button>
        </li>
      ))}
    </ul>
  );
}
