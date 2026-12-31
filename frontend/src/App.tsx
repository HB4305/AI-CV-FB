import { useEffect, useState } from "react";
import type { ApiError, Language } from "./api/types";
import { ChatScreen } from "./components/ChatScreen";
import { ErrorNotice } from "./components/ErrorNotice";
import { JobDescriptionInput } from "./components/JobDescriptionInput";
import { LanguageMenu } from "./components/LanguageMenu";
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
  const { state, accepts, upload, reviewAnyway, retryReview, reset, translation } =
    useSession(language);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [jobDescription, setJobDescription] = useState("");
  // Chosen and not sent yet: the job description can still be added.
  const [file, setFile] = useState<File>();
  const text = TEXT[language];

  // For screen readers and the browser's own tools.
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  function changeLanguage(next: Language) {
    saveLanguage(next);
    setLanguage(next);
  }

  function chooseFile(next: File) {
    if (accepts(next)) setFile(next);
  }

  // Deletes the CV on the server and forgets the chosen file. False: it is still there.
  async function remove() {
    setDeleteFailed(false);
    try {
      await reset();
      setFile(undefined);
      return true;
    } catch {
      setDeleteFailed(true);
      return false;
    }
  }

  async function startOver() {
    // Deleted on the server, so it goes from the page too.
    if (await remove()) setJobDescription("");
  }

  const hasCv = ["reviewing", "reviewFailed", "ready"].includes(state.phase);

  return (
    <LanguageContext value={language}>
      {/* As tall as the screen: the header stays, and only the part below it scrolls. */}
      <main className="safe-area mx-auto flex h-dvh max-w-3xl flex-col">
        <header className="flex min-h-11 flex-wrap items-center gap-2 border-b border-slate-300 px-4 py-3 short:py-1.5">
          <h1 className="mr-auto text-xl font-semibold sm:text-2xl">{text.title}</h1>
          {/* Deletes the session. The privacy notice names this button. */}
          {hasCv && (
            <button type="button" className="button px-3 text-sm sm:px-4 sm:text-base" onClick={startOver}>
              {text.startOver}
            </button>
          )}
          <LanguageMenu onChange={changeLanguage} />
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
                <UploadArea
                  onFile={chooseFile}
                  chosen={file}
                  reading={state.phase === "reading" ? state : undefined}
                />
                {state.phase === "upload" && (
                  <JobDescriptionInput value={jobDescription} onChange={setJobDescription} />
                )}
                {state.phase === "upload" && file && (
                  <button
                    type="button"
                    className="button w-full bg-white"
                    onClick={() => upload(file, jobDescription)}
                  >
                    {text.reviewMyCv}
                  </button>
                )}
                <PrivacyNotice />
              </>
            )}

            {/* The job description stays: only the file was wrong. */}
            {state.phase === "notCv" && (
              <div role="alert" className="space-y-3 rounded-xl bg-amber-100 p-4 text-amber-950">
                <p>{text.notCv}</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="button bg-white" onClick={remove}>
                    {text.chooseAnother}
                  </button>
                  <button type="button" className="button" onClick={reviewAnyway}>
                    {text.reviewAnyway}
                  </button>
                </div>
              </div>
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
