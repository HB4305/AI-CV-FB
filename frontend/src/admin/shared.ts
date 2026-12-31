import { useCallback, useState } from "react";
import { toApiError } from "../api/client";
import type { ApiError } from "../api/types";

export const FIELD =
  "w-full rounded-lg border border-slate-500 bg-white px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";

export const dateText = (iso: string) => new Date(iso).toLocaleString("vi-VN");

// The error of the last request, to show. A login that has ended goes to `onExpired` instead,
// which keeps what is on the screen and asks to log in again.
export function useProblem(onExpired: () => void) {
  const [problem, setProblem] = useState<ApiError>();
  const report = useCallback(
    (error: unknown) => {
      const apiError = toApiError(error);
      if (apiError.code === "ADMIN_LOGIN_REQUIRED") onExpired();
      else setProblem(apiError);
    },
    [onExpired],
  );
  return { problem, setProblem, report };
}
