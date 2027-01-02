// The shapes the API sends. The frontend does not import backend code, so they are written
// twice. Keep them the same as in backend/src: errors.ts, ai/reviewSchema.ts,
// cv/draft.ts, session/types.ts, language.ts and routes/chat.ts.

export type Language = "en" | "vi";

export type ErrorCode =
  | "NO_FILE"
  | "NOT_PDF"
  | "FILE_TOO_LARGE"
  | "TOO_MANY_PAGES"
  | "PDF_PASSWORD"
  | "PDF_CORRUPT"
  | "PDF_NO_TEXT"
  | "CV_TOO_LONG"
  | "SESSION_EXPIRED"
  | "INVALID_REQUEST"
  | "QUESTION_TOO_LONG"
  | "TOO_MANY_REQUESTS"
  | "DAILY_LIMIT_REACHED"
  | "DAILY_IP_LIMIT"
  | "AI_RATE_LIMITED"
  | "AI_UNAVAILABLE"
  | "AI_INTERRUPTED"
  | "STORAGE_UNAVAILABLE"
  | "ADMIN_LOGIN_FAILED"
  | "ADMIN_LOGIN_REQUIRED"
  | "NOT_FOUND"
  | "INTERNAL"
  // The two below are made here and never sent by the server.
  | "UNREACHABLE"
  | "DELETE_FAILED";

export type ApiError = {
  code: ErrorCode;
  message: string;
  retryable: boolean;
  retryAfterSeconds?: number;
};

type Point = { title: string; detail: string };

export type Review = {
  verdict: string;
  strengths: Point[];
  fixes: Point[];
  rewrittenBullets: { original: string; rewritten: string; reason: string }[];
  tokens?: number; // what writing it cost
};

// One review for each language the user has read it in.
export type Reviews = Partial<Record<Language, Review>>;

export type Turn = {
  id: string;
  question: string;
  answer: string;
  stopped: boolean;
  tokens?: number; // what the answer cost
};

// A line of the improved CV. `changed`: the AI worded it in another way than `original`.
export type Line = { text: string; changed?: true; original?: string };
export type Entry = { name: string; date: string; meta: Line; bullets: Line[] };
export type CvDraft = {
  name: string;
  headline: Line;
  contact: string[];
  sections: { title: string; education?: true; lines: Line[]; entries: Entry[] }[];
  missing: string[]; // lines of the uploaded CV that seem to be gone
  tokens?: number;
};

export type ChatEvent =
  | { type: "delta"; text: string }
  | { type: "done"; tokens?: number }
  | { type: "error"; error: ApiError };
