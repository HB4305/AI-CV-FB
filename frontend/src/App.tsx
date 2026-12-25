import { useState } from "react";
import type { ApiError } from "./api/types";
import { ErrorNotice } from "./components/ErrorNotice";
import { PrivacyNotice } from "./components/PrivacyNotice";
import { ReviewCards } from "./components/ReviewCards";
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
    <main className="mx-auto max-w-3xl p-4">
      <header className="flex min-h-11 items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">CV Feedback</h1>
        {hasCv && (
          <button type="button" className="button" onClick={startOver}>
            Start over
          </button>
        )}
      </header>

      <div className="mt-4 space-y-4">
        {deleteFailed && (
          <ErrorNotice
            error={DELETE_FAILED}
            action={{ label: "Try deleting again", onClick: startOver }}
          />
        )}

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

        {state.phase === "ready" && (
          <>
            <ReviewCards review={state.review} truncated={state.truncated} />
            <PrivacyNotice />
          </>
        )}
      </div>
    </main>
  );
}
