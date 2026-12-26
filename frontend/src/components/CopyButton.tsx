import { useState } from "react";
import { useText } from "../i18n";

export function CopyButton({ text: copied }: { text: string }) {
  const [result, setResult] = useState<"copy" | "copied" | "copyFailed">("copy");
  const text = useText();

  async function copy() {
    try {
      await navigator.clipboard.writeText(copied);
      setResult("copied");
    } catch {
      setResult("copyFailed"); // refused, or no clipboard at all
    }
  }

  return (
    // aria-live makes a screen reader say the new label.
    <button type="button" className="button" aria-live="polite" onClick={copy}>
      {text[result]}
    </button>
  );
}
