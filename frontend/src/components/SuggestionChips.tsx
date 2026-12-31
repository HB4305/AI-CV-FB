// Fixed questions, so showing them costs no AI call. On a phone they are two in a row, with the
// text on two lines: one below the other, they would take the room of the conversation.
import { useText } from "../i18n";

type Props = { disabled: boolean; onPick: (question: string) => void };

export function SuggestionChips({ disabled, onPick }: Props) {
  const { suggestions } = useText();
  return (
    <ul className="grid grid-cols-2 gap-2 p-1 sm:flex sm:flex-wrap sm:short:grid sm:short:grid-cols-4">
      {suggestions.map((suggestion) => (
        <li key={suggestion}>
          {/* aria-disabled, not disabled: a disabled button loses the keyboard focus. */}
          <button
            type="button"
            className="button h-full w-full bg-sheet px-2 text-sm leading-tight sm:px-4 sm:short:px-2"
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
