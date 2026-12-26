// Fixed questions, so showing them costs no AI call. On a phone they are one row that scrolls
// sideways, to leave room for the conversation. A wider screen shows all four.
import { useText } from "../i18n";

type Props = { disabled: boolean; onPick: (question: string) => void };

export function SuggestionChips({ disabled, onPick }: Props) {
  const { suggestions } = useText();
  return (
    // p-1 leaves room for the focus outline, which a scrolling box would cut off.
    <ul className="flex gap-2 overflow-x-auto p-1 sm:flex-wrap">
      {suggestions.map((suggestion) => (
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
