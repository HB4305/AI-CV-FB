import { useState } from "react";

export function CopyButton({ text }: { text: string }) {
  const [label, setLabel] = useState("Copy");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setLabel("Copied");
    } catch {
      setLabel("Copy failed"); // refused, or no clipboard at all
    }
  }

  return (
    // aria-live makes a screen reader say the new label.
    <button type="button" className="button" aria-live="polite" onClick={copy}>
      {label}
    </button>
  );
}
