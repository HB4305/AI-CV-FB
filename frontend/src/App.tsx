import { useState } from "react";
import type { ApiError } from "./api/types";
import { ChatScreen } from "./components/ChatScreen";
import { ErrorNotice } from "./components/ErrorNotice";
import { PrivacyNotice } from "./components/PrivacyNotice";
import { UploadArea } from "./components/UploadArea";
import { useSession } from "./hooks/useSession";

const DELETE_FAILED: ApiError = {
  code: "STORAGE_UNAVAILABLE",
  message: "We couldn't delete your CV from the server. Please try again.",
  retryable: true,
};

export function App() {
  const { state, upload, retryReview, reset } = useSession();
  const [deleteFailed, setDeleteFailed] = useState(false);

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
    // As tall as the screen: the header stays, and only the part below it scrolls.
    <main className="safe-area mx-auto flex h-dvh max-w-3xl flex-col">
      <header className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-slate-300 px-4 py-3">
        <h1 className="text-2xl font-semibold">CV Feedback</h1>
        {hasCv && (
          <div className="flex gap-2">
            <button type="button" className="button" onClick={startOver}>
              Start over
            </button>
            {/* Both delete the session. The privacy notice speaks of closing the chat. */}
            {state.phase === "ready" && (
              <button type="button" className="button" onClick={startOver}>
                Close chat
              </button>
            )}
          </div>
        )}
      </header>

      {deleteFailed && (
        <div className="px-4 pt-4">
          <ErrorNotice
            error={DELETE_FAILED}
            action={{ label: "Try deleting again", onClick: startOver }}
          />
        </div>
      )}

      {state.phase === "ready" ? (
        <ChatScreen
          review={state.review}
          savedTurns={state.turns}
          truncated={state.truncated}
          onUploadAgain={startOver}
        />
      ) : (
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {state.phase === "loading" && <p role="status">Loading…</p>}

          {(state.phase === "upload" || state.phase === "reading") && (
            <>
              {state.phase === "upload" && state.error && <ErrorNotice error={state.error} />}
              <UploadArea onFile={upload} reading={state.phase === "reading" ? state : undefined} />
              <PrivacyNotice />
            </>
          )}

          {state.phase === "reviewing" && <p role="status">Writing your review…</p>}

          {state.phase === "reviewFailed" && (
            <ErrorNotice
              error={state.error}
              action={
                state.error.retryable
                  ? { label: "Retry", onClick: retryReview }
                  : { label: "Upload again", onClick: startOver }
              }
            />
          )}
        </div>
      )}
    </main>
  );
}
