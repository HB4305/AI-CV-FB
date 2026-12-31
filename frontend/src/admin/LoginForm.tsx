import { useState, type FormEvent } from "react";
import { toApiError } from "../api/client";
import type { ApiError } from "../api/types";
import { ErrorNotice } from "../components/ErrorNotice";
import { login } from "./api";
import { FIELD } from "./shared";
import { useAdminText } from "./text";

export function LoginForm({ onLoggedIn }: { onLoggedIn: (username: string) => void }) {
  const text = useAdminText();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  // `attempt` makes a new notice for each refusal, so its waiting time starts again.
  const [refused, setRefused] = useState<{ error: ApiError; attempt: number }>();

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      onLoggedIn((await login(username, password)).username);
    } catch (error) {
      setRefused({ error: toApiError(error), attempt: (refused?.attempt ?? 0) + 1 });
      setBusy(false);
    }
  }

  return (
    <form className="mx-auto max-w-sm space-y-3" onSubmit={submit}>
      <label className="block">
        <span className="text-sm font-medium text-slate-700">{text.username}</span>
        <input
          className={FIELD}
          autoComplete="username"
          autoCapitalize="none"
          required
          maxLength={100}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
      </label>
      <label className="block">
        <span className="text-sm font-medium text-slate-700">{text.password}</span>
        <input
          className={FIELD}
          type="password"
          autoComplete="current-password"
          required
          maxLength={200}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      {refused && <ErrorNotice key={refused.attempt} error={refused.error} />}
      <button type="submit" className="button w-full bg-white" disabled={busy}>
        {text.logIn}
      </button>
    </form>
  );
}
