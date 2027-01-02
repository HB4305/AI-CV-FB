// Every request to the API. A request that fails throws a RequestError with a message
// that can be shown to the user as it is.
import type { ApiError, CvDraft, Language, Review, Reviews, Turn } from "./types";

export class RequestError extends Error {
  constructor(readonly error: ApiError) {
    super(error.message);
    this.name = "RequestError";
  }
}

const UNREACHABLE = "We couldn't reach the server. Check your connection and try again.";
const UNEXPECTED = "Something went wrong. Please try again.";
const TOO_LARGE: ApiError = {
  code: "FILE_TOO_LARGE",
  message: "This file is larger than 4 MB. Please upload a smaller PDF.",
  retryable: false,
};

function failed(message: string): RequestError {
  return new RequestError({ code: "INTERNAL", message, retryable: true });
}

export function unreachable(): RequestError {
  return new RequestError({ code: "UNREACHABLE", message: UNREACHABLE, retryable: true });
}

// Anything that was caught, as an error that can be shown.
export function toApiError(error: unknown): ApiError {
  return error instanceof RequestError ? error.error : failed(UNEXPECTED).error;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

// Turns a status and a body into the data, or throws. Used by fetch, the upload and the chat.
export function readAnswer<T>(status: number, text: string): T {
  // Vercel refuses a very large request itself, so this answer is not our JSON.
  if (status === 413) throw new RequestError(TOO_LARGE);
  if (status === 204) return undefined as T;

  const body = parseJson(text);
  if (status >= 200 && status < 300) {
    if (body === undefined) throw failed(UNEXPECTED);
    return body as T;
  }
  const error = body as Partial<ApiError> | null | undefined;
  if (error?.code && error.message) throw new RequestError(error as ApiError);
  throw failed(UNEXPECTED);
}

export async function request<T>(
  method: string,
  path: string,
  signal?: AbortSignal,
  body?: object,
): Promise<T> {
  let status: number;
  let text: string;
  try {
    const response = await fetch(path, {
      method,
      signal,
      ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    status = response.status;
    text = await response.text();
  } catch (error) {
    if (signal?.aborted) throw error;
    throw unreachable();
  }
  return readAnswer<T>(status, text);
}

// `looksLikeCv`: false when the usual parts of a CV are missing.
type Uploaded = { fileName: string; truncated: boolean; looksLikeCv?: boolean };

// XMLHttpRequest and not fetch, because fetch cannot report how much has been sent.
export function uploadCv(
  file: File,
  jobDescription: string,
  onProgress: (percent: number) => void,
  signal: AbortSignal,
): Promise<Uploaded> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const xhr = new XMLHttpRequest();
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => {
      try {
        resolve(readAnswer<Uploaded>(xhr.status, xhr.responseText));
      } catch (error) {
        reject(error);
      }
    };
    xhr.onerror = () => reject(unreachable());
    xhr.onabort = () => reject(signal.reason);
    signal.addEventListener("abort", () => xhr.abort(), { once: true });

    const form = new FormData();
    form.append("cv", file);
    if (jobDescription.trim()) form.append("jobDescription", jobDescription.trim());
    xhr.open("POST", "/api/cv");
    // This page shows that reviews and chats are kept. The server keeps none without this.
    xhr.setRequestHeader("X-Privacy-Notice", "history-visitor");
    xhr.send(form);
  });
}

export function fetchReview(language: Language, signal: AbortSignal): Promise<Review> {
  return request<Review>("POST", "/api/review", signal, { language });
}

// The improved CV. The server keeps it, so asking again does not cost another AI call.
// It follows the review in this language, the one the user is looking at.
export function fetchDraft(language: Language): Promise<CvDraft> {
  return request<CvDraft>("POST", "/api/cv-draft", undefined, { language });
}

type SavedSession = {
  reviews: Reviews;
  turns: Turn[];
  looksLikeCv?: boolean;
  truncated?: boolean;
};

export async function fetchSession(): Promise<SavedSession | null> {
  return (await request<SavedSession | undefined>("GET", "/api/session")) ?? null;
}

export function sendFeedback(target: "review" | "answer", helpful: boolean): Promise<void> {
  return request<void>("POST", "/api/feedback", undefined, { target, helpful });
}

export function deleteSession(): Promise<void> {
  return request<void>("DELETE", "/api/session");
}
