import { useState, type FormEvent } from "react";
import { ErrorNotice } from "../components/ErrorNotice";
import { changePassword } from "./api";
import { FIELD, useProblem } from "./shared";
import { useAdminText } from "./text";

const MIN_CHARS = 12;
const EMPTY = { current: "", next: "", again: "" };

export function PasswordForm({ onExpired }: { onExpired: () => void }) {
  const text = useAdminText();
  const labels = {
    current: text.currentPassword,
    next: text.newPassword,
    again: text.newPasswordAgain,
  };
  const [fields, setFields] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  // Found before anything is sent. Kept as a name, so it follows the language.
  const [mistake, setMistake] = useState<"" | "tooShort" | "notTheSame">("");
  const { problem, setProblem, report } = useProblem(onExpired);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setDone(false);
    setProblem(undefined);
    let found: typeof mistake = "";
    if (fields.next.length < MIN_CHARS) found = "tooShort";
    else if (fields.next !== fields.again) found = "notTheSame";
    setMistake(found);
    if (found) return;

    setBusy(true);
    try {
      await changePassword(fields.current, fields.next);
      setFields(EMPTY);
      setDone(true);
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="max-w-sm space-y-3" onSubmit={submit} noValidate>
      {(Object.keys(labels) as (keyof typeof labels)[]).map((name) => (
        <label key={name} className="block">
          <span className="text-sm font-medium text-slate-700">{labels[name]}</span>
          <input
            className={FIELD}
            type="password"
            autoComplete={name === "current" ? "current-password" : "new-password"}
            maxLength={200}
            value={fields[name]}
            onChange={(e) => setFields({ ...fields, [name]: e.target.value })}
          />
        </label>
      ))}
      {mistake && (
        <p role="alert" className="rounded-xl border border-red-700 bg-red-50 p-4 text-red-900">
          {text[mistake]}
        </p>
      )}
      {problem &&
        (problem.code === "ADMIN_LOGIN_FAILED" ? (
          <p role="alert" className="rounded-xl border border-red-700 bg-red-50 p-4 text-red-900">
            {text.wrongCurrent}
          </p>
        ) : (
          <ErrorNotice error={problem} />
        ))}
      {done && (
        <p role="status" className="rounded-xl bg-green-100 p-3 text-green-950">
          {text.passwordChanged}
        </p>
      )}
      <button
        type="submit"
        className="button bg-white"
        disabled={busy || !fields.current || !fields.next || !fields.again}
      >
        {text.changePassword}
      </button>
    </form>
  );
}
