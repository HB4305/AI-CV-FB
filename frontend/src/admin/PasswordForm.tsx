import { useState, type FormEvent } from "react";
import { ErrorNotice } from "../components/ErrorNotice";
import { changePassword } from "./api";
import { FIELD, useProblem } from "./shared";

const MIN_CHARS = 12;
const EMPTY = { current: "", next: "", again: "" };

const LABELS = {
  current: "Mật khẩu hiện tại",
  next: "Mật khẩu mới (ít nhất 12 ký tự)",
  again: "Nhập lại mật khẩu mới",
};

export function PasswordForm({ onExpired }: { onExpired: () => void }) {
  const [fields, setFields] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  // Found before anything is sent.
  const [mistake, setMistake] = useState("");
  const { problem, setProblem, report } = useProblem(onExpired);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setDone(false);
    setProblem(undefined);
    let found = "";
    if (fields.next.length < MIN_CHARS) found = "Mật khẩu mới cần ít nhất 12 ký tự.";
    else if (fields.next !== fields.again) found = "Hai mật khẩu mới không giống nhau.";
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
      {(Object.keys(LABELS) as (keyof typeof LABELS)[]).map((name) => (
        <label key={name} className="block">
          <span className="text-sm font-medium text-slate-700">{LABELS[name]}</span>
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
          {mistake}
        </p>
      )}
      {problem &&
        (problem.code === "ADMIN_LOGIN_FAILED" ? (
          <p role="alert" className="rounded-xl border border-red-700 bg-red-50 p-4 text-red-900">
            Mật khẩu hiện tại không đúng.
          </p>
        ) : (
          <ErrorNotice error={problem} />
        ))}
      {done && (
        <p role="status" className="rounded-xl bg-green-100 p-3 text-green-950">
          Đã đổi mật khẩu. Các trình duyệt khác đã bị đăng xuất.
        </p>
      )}
      <button
        type="submit"
        className="button bg-white"
        disabled={busy || !fields.current || !fields.next || !fields.again}
      >
        Đổi mật khẩu
      </button>
    </form>
  );
}
