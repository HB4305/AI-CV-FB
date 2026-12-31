import { useEffect, useState } from "react";
import { ErrorNotice } from "../components/ErrorNotice";
import { fetchPrompt, resetPrompt, savePrompt, type AdminPrompt } from "./api";
import { FIELD, useProblem } from "./shared";
import { useAdminText, useFormats } from "./text";

const MAX_CHARS = 8_000;

type Props = { loggedIn: boolean; onExpired: () => void };

export function PromptEditor({ loggedIn, onExpired }: Props) {
  const text = useAdminText();
  const { dateText, numberText } = useFormats();
  const [saved, setSaved] = useState<AdminPrompt>();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<"" | "saved" | "defaultRestored">("");
  const { problem, setProblem, report } = useProblem(onExpired);
  const loaded = saved !== undefined;

  // Loads once. It tries again after a new login if the old one had ended before.
  useEffect(() => {
    if (!loggedIn || loaded) return;
    fetchPrompt().then((next) => {
      setSaved(next);
      setDraft(next.prompt);
    }, report);
  }, [loggedIn, loaded, report]);

  // Sends a change, then reads what is in use now.
  async function change(send: () => Promise<void>, message: "saved" | "defaultRestored") {
    setBusy(true);
    setDone("");
    setProblem(undefined);
    try {
      await send();
      const next = await fetchPrompt();
      setSaved(next);
      setDraft(next.prompt);
      setDone(message);
    } catch (error) {
      report(error); // the text in the box stays
    } finally {
      setBusy(false);
    }
  }

  if (!saved) {
    return problem ? <ErrorNotice error={problem} /> : <p role="status">{text.loading}</p>;
  }

  const trimmed = draft.trim();
  const tooLong = trimmed.length > MAX_CHARS;

  function save() {
    const risky = !trimmed.includes("cv_") && !window.confirm(text.confirmRisky);
    if (risky) return;
    void change(() => savePrompt(trimmed), "saved");
  }

  function reset() {
    if (!window.confirm(text.confirmDefault)) return;
    void change(resetPrompt, "defaultRestored");
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <label htmlFor="prompt" className="block text-sm font-medium text-slate-700">
          {text.promptLabel}
        </label>
        <p id="prompt-note" className="text-sm text-slate-600">
          {saved.isDefault ? text.inUseDefault : text.inUseSaved} {text.addedAutomatically}
        </p>
        <textarea
          id="prompt"
          aria-describedby="prompt-note"
          className={`${FIELD} font-mono text-sm`}
          rows={18}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setDone("");
          }}
        />
        <p className={tooLong ? "text-sm text-red-800" : "text-sm text-slate-600"}>
          {text.characters(numberText(trimmed.length), numberText(MAX_CHARS))}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="button bg-white"
          disabled={busy || !trimmed || tooLong || trimmed === saved.prompt.trim()}
          onClick={save}
        >
          {text.save}
        </button>
        <button
          type="button"
          className="button"
          disabled={busy || (saved.isDefault && draft === saved.prompt)}
          onClick={reset}
        >
          {text.restoreDefault}
        </button>
      </div>
      {done && (
        <p role="status" className="rounded-xl bg-green-100 p-3 text-green-950">
          {text[done]}
        </p>
      )}
      {problem && <ErrorNotice error={problem} />}

      {saved.versions.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">{text.versions}</h2>
          <ul className="divide-y divide-slate-200 rounded-xl border border-slate-300 bg-white">
            {saved.versions.map((version) => (
              <li key={version.id} className="space-y-2 p-3 wrap-anywhere">
                <p className="text-sm text-slate-600">
                  {text.version(version.id)} · {dateText(version.createdAt)} · {version.createdBy}
                </p>
                {version.body === null ? (
                  <p>{text.backToDefault}</p>
                ) : (
                  <p className="line-clamp-2">{version.body}</p>
                )}
                <button
                  type="button"
                  className="button text-sm"
                  onClick={() => {
                    setDraft(version.body ?? saved.defaultPrompt);
                    setDone("");
                  }}
                >
                  {text.useVersion(version.id)}
                </button>
              </li>
            ))}
          </ul>
          <p className="text-sm text-slate-600">
            {text.versionNote}
          </p>
        </section>
      )}
    </div>
  );
}
