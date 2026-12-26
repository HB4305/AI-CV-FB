import { useEffect, useState } from "react";
import type { ApiError } from "./api/types";
import { ChatScreen } from "./components/ChatScreen";
import { ErrorNotice } from "./components/ErrorNotice";
import { PrivacyNotice } from "./components/PrivacyNotice";
import { UploadArea } from "./components/UploadArea";
import { useSession } from "./hooks/useSession";
import { initialLanguage, LanguageContext, saveLanguage, TEXT } from "./i18n";

const DELETE_FAILED: ApiError = {
  code: "DELETE_FAILED",
  message: "We couldn't delete your CV from the server. Please try again.",
  retryable: true,
};

export function App() {
  const [language, setLanguage] = useState(initialLanguage);
  const { state, upload, retryReview, reset, translation } = useSession(language);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const text = TEXT[language];
  const other = language === "en" ? "vi" : "en";

  // For screen readers and the browser's own tools.
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  function switchLanguage() {
    saveLanguage(other);
    setLanguage(other);
  }

  async function startOver() {
    setDeleteFailed(false);
    try {
      await reset();
    } catch {
      setDeleteFailed(true);
    }
  }

  const hasCv = ["reviewing", "reviewFailed", "ready"].includes(state.phase);

  return (
    <LanguageContext value={language}>
      {/* As tall as the screen: the header stays, and only the part below it scrolls. */}
      <main className="safe-area mx-auto flex h-dvh max-w-3xl flex-col">
        <header className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-slate-300 px-4 py-3">
          <h1 className="text-2xl font-semibold">{text.title}</h1>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="button" lang={other} onClick={switchLanguage}>
              {text.otherLanguage}
            </button>
            {hasCv && (
              <button type="button" className="button" onClick={startOver}>
                {text.startOver}
              </button>
            )}
            {/* Both delete the session. The privacy notice speaks of closing the chat. */}
            {state.phase === "ready" && (
              <button type="button" className="button" onClick={startOver}>
                {text.closeChat}
              </button>
            )}
          </div>
        </header>

        {deleteFailed && (
          <div className="px-4 pt-4">
            <ErrorNotice
              error={DELETE_FAILED}
              action={{ label: text.tryDeletingAgain, onClick: startOver }}
            />
          </div>
        )}

        {state.phase === "ready" ? (
          <ChatScreen
            // While the review in the new language is being written, the old one stays.
            review={state.reviews[language] ?? Object.values(state.reviews)[0]!}
            translation={translation}
            savedTurns={state.turns}
            truncated={state.truncated}
            onUploadAgain={startOver}
          />
        ) : (
          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            {state.phase === "loading" && <p role="status">{text.loading}</p>}

            {(state.phase === "upload" || state.phase === "reading") && (
              <>
                {state.phase === "upload" && state.error && <ErrorNotice error={state.error} />}
                <UploadArea onFile={upload} reading={state.phase === "reading" ? state : undefined} />
                <PrivacyNotice />
              </>
            )}

            {state.phase === "reviewing" && <p role="status">{text.writingReview}</p>}

            {state.phase === "reviewFailed" && (
              <ErrorNotice
                error={state.error}
                action={
                  state.error.retryable
                    ? { label: text.retry, onClick: retryReview }
                    : { label: text.uploadAgain, onClick: startOver }
                }
              />
            )}
          </div>
        )}
      </main>
    </LanguageContext>
  );
}
