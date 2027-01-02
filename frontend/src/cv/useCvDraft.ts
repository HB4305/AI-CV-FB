// The improved CV: asked for once, then changed by the user in this tab only.
import { useEffect, useState } from "react";
import { fetchDraft, toApiError } from "../api/client";
import type { ApiError, CvDraft, Language } from "../api/types";
import type { Edits } from "./edits";

export function useCvDraft(language: Language) {
  const [draft, setDraft] = useState<CvDraft>();
  const [edits, setEdits] = useState<Edits>({});
  const [open, setOpen] = useState(false);
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<ApiError>();

  // Changes are not sent to the server, so a reload would lose them.
  const changed = Object.keys(edits).length > 0;
  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);

  async function show() {
    if (draft) {
      setOpen(true);
      return;
    }
    setError(undefined);
    setWriting(true);
    try {
      setDraft(await fetchDraft(language));
      setOpen(true);
    } catch (caught) {
      setError(toApiError(caught));
    } finally {
      setWriting(false);
    }
  }

  return {
    draft: open ? draft : undefined,
    edits,
    writing,
    error,
    show,
    close: () => setOpen(false),
    edit: (path: string, text: string) => setEdits((now) => ({ ...now, [path]: text })),
  };
}
