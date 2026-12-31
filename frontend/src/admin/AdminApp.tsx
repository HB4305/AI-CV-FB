// The page of the site owner: the prompt, the chat history, the usage numbers and the password. Vietnamese until
// another language is chosen.
import { useCallback, useEffect, useState } from "react";
import { toApiError } from "../api/client";
import type { ApiError, Language } from "../api/types";
import { ErrorNotice } from "../components/ErrorNotice";
import { LanguageMenu } from "../components/LanguageMenu";
import { initialLanguage, LanguageContext, saveLanguage } from "../i18n";
import { fetchMe, logout } from "./api";
import { HistoryList } from "./HistoryList";
import { LoginForm } from "./LoginForm";
import { PasswordForm } from "./PasswordForm";
import { PromptEditor } from "./PromptEditor";
import { ADMIN_TEXT } from "./text";
import { UsageView } from "./UsageView";

const TABS = ["prompt", "history", "usage", "password"] as const;
type Tab = (typeof TABS)[number];

export function AdminApp() {
  const [language, setLanguage] = useState<Language>(() => initialLanguage("vi"));
  const text = ADMIN_TEXT[language];
  // undefined: not asked yet. null: nobody is logged in.
  const [username, setUsername] = useState<string | null>();
  // The login ended while the page was open. What is on the screen is kept for after the next one.
  const [expired, setExpired] = useState(false);
  const [logins, setLogins] = useState(0);
  const [tab, setTab] = useState<Tab>("prompt");
  const [problem, setProblem] = useState<ApiError>();

  useEffect(() => {
    fetchMe().then(
      (me) => setUsername(me.username),
      (error: unknown) => {
        const apiError = toApiError(error);
        if (apiError.code !== "ADMIN_LOGIN_REQUIRED") setProblem(apiError);
        setUsername(null);
      },
    );
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
    document.title = text.pageTitle;
  }, [language, text]);

  function changeLanguage(next: Language) {
    saveLanguage(next);
    setLanguage(next);
  }

  const onExpired = useCallback(() => setExpired(true), []);

  function loggedIn(name: string) {
    setProblem(undefined);
    setUsername(name);
    setExpired(false);
    setLogins((n) => n + 1);
  }

  async function logOut() {
    setProblem(undefined);
    try {
      await logout();
      setUsername(null);
      setExpired(false);
      setTab("prompt");
    } catch (error) {
      setProblem(toApiError(error));
    }
  }

  return (
    <LanguageContext value={language}>
      <main className="safe-area mx-auto max-w-3xl">
        <header className="flex flex-wrap items-center gap-2 border-b border-slate-300 px-4 py-3">
          <h1 className="mr-auto text-xl font-semibold sm:text-2xl">{text.title}</h1>
          {username && !expired && (
            <>
              <span className="text-sm text-slate-600 wrap-anywhere">{username}</span>
              <button type="button" className="button px-3 text-sm" onClick={logOut}>
                {text.logOut}
              </button>
            </>
          )}
          <LanguageMenu onChange={changeLanguage} />
        </header>

        <div className="space-y-4 p-4">
          {problem && <ErrorNotice error={problem} />}
          {username === undefined && <p role="status">{text.loading}</p>}
          {username === null && <LoginForm onLoggedIn={loggedIn} />}

          {username && expired && (
            <>
              <p role="status" className="rounded-xl bg-amber-100 p-4 text-amber-950">
                {text.expired}
              </p>
              <LoginForm onLoggedIn={loggedIn} />
            </>
          )}

          {username && (
            <div hidden={expired} className="space-y-4">
              <nav className="flex flex-wrap gap-2 border-b border-slate-300 pb-3">
                {TABS.map((name) => (
                  <button
                    key={name}
                    type="button"
                    className="button px-3 aria-[current=page]:bg-slate-900 aria-[current=page]:text-white"
                    aria-current={tab === name ? "page" : undefined}
                    onClick={() => setTab(name)}
                  >
                    {text.tabs[name]}
                  </button>
                ))}
              </nav>
              {/* The prompt and the password stay when another tab is open. The history and the numbers are read again. */}
              <div hidden={tab !== "prompt"}>
                <PromptEditor loggedIn={!expired} onExpired={onExpired} />
              </div>
              {tab === "history" && <HistoryList key={logins} onExpired={onExpired} />}
              {tab === "usage" && <UsageView key={logins} onExpired={onExpired} />}
              <div hidden={tab !== "password"}>
                <PasswordForm onExpired={onExpired} />
              </div>
            </div>
          )}
        </div>
      </main>
    </LanguageContext>
  );
}
