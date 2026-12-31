// The flag in the header. Its menu opens under the mouse, or on a tap or a key press.
import { useEffect, useRef, useState, type FocusEvent, type PointerEvent } from "react";
import type { Language } from "../api/types";
import { TEXT, useLanguage, useText } from "../i18n";
import { Flag } from "./Flag";

const LANGUAGES: Language[] = ["en", "vi"];

export function LanguageMenu({ onChange }: { onChange: (language: Language) => void }) {
  const current = useLanguage();
  const text = useText();
  const [open, setOpen] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const flag = useRef<HTMLButtonElement>(null);
  // A mouse click comes when the hover has opened the menu already, and must not close it.
  const hovering = useRef(false);

  // A press anywhere else closes it. A tap does not always move the focus, so blur is not enough.
  useEffect(() => {
    if (!open) return;
    function closeOutside(event: Event) {
      if (!area.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  // Only a mouse hovers. A finger also enters and leaves, around each tap.
  function hover(event: PointerEvent, over: boolean) {
    if (event.pointerType !== "mouse") return;
    hovering.current = over;
    setOpen(over);
  }

  function close() {
    hovering.current = false;
    setOpen(false);
    flag.current?.focus();
  }

  // Tab has gone past the menu.
  function onBlur(event: FocusEvent) {
    if (event.relatedTarget && !area.current?.contains(event.relatedTarget)) setOpen(false);
  }

  return (
    <div
      ref={area}
      className="relative"
      onPointerEnter={(event) => hover(event, true)}
      onPointerLeave={(event) => hover(event, false)}
      onBlur={onBlur}
      onKeyDown={(event) => event.key === "Escape" && close()}
    >
      <button
        ref={flag}
        type="button"
        className="button flex items-center justify-center px-2"
        aria-label={`${text.language}: ${text.name}`}
        aria-expanded={open}
        onClick={() => setOpen(hovering.current || !open)}
      >
        <Flag language={current} />
      </button>
      {open && (
        // Padding and not margin: the mouse must not leave the area on its way down.
        <div className="absolute top-full right-0 z-20 pt-2">
          <ul className="w-48 rounded-2xl border border-slate-200 bg-white p-2 shadow-lg">
            {LANGUAGES.map((language) => (
              <li key={language}>
                <button
                  type="button"
                  lang={language}
                  aria-current={language === current}
                  className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-3 font-bold hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-700 aria-[current=true]:bg-blue-50"
                  onClick={() => {
                    close();
                    onChange(language);
                  }}
                >
                  <Flag language={language} />
                  {TEXT[language].name}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
