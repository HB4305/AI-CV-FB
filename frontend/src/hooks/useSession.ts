// Which screen the app is on, and the actions that move between screens.
import { useCallback, useEffect, useRef, useState } from "react";
import { deleteSession, fetchReview, fetchSession, toApiError, uploadCv } from "../api/client";
import type { ApiError, Language, Reviews, Turn } from "../api/types";

// One phase at a time, and each carries only what its screen needs.
export type SessionState =
  | { phase: "loading" }
  | { phase: "upload"; error?: ApiError }
  | { phase: "reading"; file: { name: string; size: number }; percent: number }
  | { phase: "notCv"; truncated: boolean } // waits for the user to decide
  | { phase: "reviewing"; truncated: boolean }
  | { phase: "reviewFailed"; error: ApiError; truncated: boolean }
  | { phase: "ready"; reviews: Reviews; turns: Turn[]; truncated: boolean };

const MAX_FILE_BYTES = 4 * 1024 * 1024;

// The server checks again. This only saves an upload that would be refused.
function checkFile(file: File): ApiError | null {
  // Some systems give a PDF no type, so the name counts too.
  if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
    const message = "This file is not a PDF. Please choose a PDF file.";
    return { code: "NOT_PDF", message, retryable: false };
  }
  if (file.size > MAX_FILE_BYTES) {
    const message = "This file is larger than 4 MB. Please upload a smaller PDF.";
    return { code: "FILE_TOO_LARGE", message, retryable: false };
  }
  return null;
}

export function useSession(language: Language) {
  const [state, setState] = useState<SessionState>({ phase: "loading" });
  // Why the review could not be written in a second language.
  const [failure, setFailure] = useState<{ language: Language; error: ApiError }>();
  // For a review asked for right after loading, without loading again when the language changes.
  const firstLanguage = useRef(language);
  // Cancels the upload or review that is running, so a late result changes nothing.
  const running = useRef<AbortController | null>(null);

  const start = useCallback(() => {
    running.current?.abort();
    running.current = new AbortController();
    return running.current.signal;
  }, []);

  // Called from events, never from a render, so each review is asked for once.
  const runReview = useCallback(
    async (language: Language, truncated: boolean, signal: AbortSignal) => {
      setState({ phase: "reviewing", truncated });
      try {
        const review = await fetchReview(language, signal);
        if (!signal.aborted) {
          setState({ phase: "ready", reviews: { [language]: review }, turns: [], truncated });
        }
      } catch (error) {
        if (!signal.aborted) {
          setState({ phase: "reviewFailed", error: toApiError(error), truncated });
        }
      }
    },
    [],
  );

  // After a reload, shows the saved review and chat again.
  useEffect(() => {
    // Strict mode runs this twice in development. Only the second run may act.
    let left = false;
    fetchSession().then(
      (session) => {
        if (left) return;
        if (!session) setState({ phase: "upload" });
        else if (session.looksLikeCv === false) setState({ phase: "notCv", truncated: false });
        else if (Object.keys(session.reviews).length === 0) {
          void runReview(firstLanguage.current, false, start());
        } else {
          const { reviews, turns } = session;
          // The server does not keep "truncated", so that note is gone after a reload.
          setState({ phase: "ready", reviews, turns, truncated: false });
        }
      },
      (error: unknown) => {
        if (!left) setState({ phase: "upload", error: toApiError(error) });
      },
    );
    return () => {
      left = true;
      running.current?.abort();
    };
  }, [runReview, start]);

  // The page changed to a language there is no review in yet: ask for it.
  const missing = state.phase === "ready" && !state.reviews[language];
  const failed = missing && failure?.language === language ? failure.error : undefined;

  useEffect(() => {
    if (!missing || failed) return;
    const controller = new AbortController();
    fetchReview(language, controller.signal).then(
      (review) => {
        if (controller.signal.aborted) return;
        setState((now) =>
          now.phase === "ready" ? { ...now, reviews: { ...now.reviews, [language]: review } } : now,
        );
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setFailure({ language, error: toApiError(error) });
      },
    );
    return () => controller.abort();
  }, [missing, failed, language]);

  async function send(file: File, jobDescription: string, signal: AbortSignal) {
    const reading = { phase: "reading", file: { name: file.name, size: file.size } } as const;
    setState({ ...reading, percent: 0 });
    try {
      const onProgress = (percent: number) => setState({ ...reading, percent });
      const uploaded = await uploadCv(file, jobDescription, onProgress, signal);
      const { truncated, looksLikeCv } = uploaded;
      if (signal.aborted) return;
      if (looksLikeCv === false) setState({ phase: "notCv", truncated });
      else await runReview(language, truncated, signal);
    } catch (error) {
      if (!signal.aborted) setState({ phase: "upload", error: toApiError(error) });
    }
  }

  // Looks at a chosen file before it is kept, and says at once why it would be refused.
  function accepts(file: File): boolean {
    const problem = checkFile(file);
    setState({ phase: "upload", error: problem ?? undefined });
    return !problem;
  }

  function upload(file: File, jobDescription = "") {
    const problem = checkFile(file);
    if (problem) setState({ phase: "upload", error: problem });
    else void send(file, jobDescription, start());
  }

  function retryReview() {
    if (state.phase === "reviewFailed") void runReview(language, state.truncated, start());
  }

  function reviewAnyway() {
    if (state.phase === "notCv") void runReview(language, state.truncated, start());
  }

  // Deletes first and clears the screen after. If deleting fails, this throws and
  // nothing changes, because the CV is still on the server.
  async function reset() {
    await deleteSession();
    running.current?.abort();
    setFailure(undefined);
    setState({ phase: "upload" });
  }

  const translation = {
    pending: missing && !failed,
    error: failed,
    retry: () => setFailure(undefined),
  };

  return { state, accepts, upload, reviewAnyway, retryReview, reset, translation };
}
