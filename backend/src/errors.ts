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
  | "INTERNAL";

type ErrorInfo = { status: number; retryable: boolean; message: string };

// The messages are shown to users exactly as written here.
const ERRORS: Record<ErrorCode, ErrorInfo> = {
  NO_FILE: { status: 400, retryable: false, message: "Please choose a PDF file." },
  NOT_PDF: {
    status: 415,
    retryable: false,
    message: "This file is not a PDF. Please choose a PDF file.",
  },
  FILE_TOO_LARGE: {
    status: 413,
    retryable: false,
    message: "This file is larger than 4 MB. Please upload a smaller PDF.",
  },
  TOO_MANY_PAGES: {
    status: 422,
    retryable: false,
    message: "This PDF has more than 10 pages. Please upload a shorter CV.",
  },
  PDF_PASSWORD: {
    status: 422,
    retryable: false,
    message: "This PDF is password-protected. Remove the password and try again.",
  },
  PDF_CORRUPT: {
    status: 422,
    retryable: false,
    message: "We couldn't open this PDF. Export it again and retry.",
  },
  PDF_NO_TEXT: {
    status: 422,
    retryable: false,
    message:
      "We couldn't find readable text. Your CV may be a scanned image; export it as a text PDF.",
  },
  CV_TOO_LONG: {
    status: 422,
    retryable: false,
    message:
      "Your CV is too long to export: we only read its first 12,000 characters, so the end would be missing.",
  },
  SESSION_EXPIRED: {
    status: 410,
    retryable: false,
    message: "Your session has expired and your CV was deleted. Upload it again to continue.",
  },
  INVALID_REQUEST: {
    status: 400,
    retryable: false,
    message: "Something is wrong with this request.",
  },
  QUESTION_TOO_LONG: {
    status: 400,
    retryable: false,
    message: "Please keep your question under 2,000 characters.",
  },
  TOO_MANY_REQUESTS: {
    status: 429,
    retryable: true,
    message: "You've reached the hourly limit. Please try again later.",
  },
  DAILY_LIMIT_REACHED: {
    status: 429,
    retryable: true,
    message: "Today's free AI quota is used up. Please try again tomorrow.",
  },
  DAILY_IP_LIMIT: {
    status: 429,
    retryable: true,
    message: "Your network has used its AI requests for today. Please try again later.",
  },
  AI_RATE_LIMITED: {
    status: 429,
    retryable: true,
    message: "The free AI service is busy. Please try again shortly.",
  },
  AI_UNAVAILABLE: {
    status: 503,
    retryable: true,
    message: "The AI service isn't responding. Please try again.",
  },
  AI_INTERRUPTED: {
    status: 502,
    retryable: true,
    message: "The answer was interrupted. Please try again.",
  },
  STORAGE_UNAVAILABLE: {
    status: 503,
    retryable: true,
    message: "We couldn't reach our storage. Please try again.",
  },
  ADMIN_LOGIN_FAILED: {
    status: 401,
    retryable: false,
    message: "Wrong username or password.",
  },
  ADMIN_LOGIN_REQUIRED: { status: 401, retryable: false, message: "Please log in again." },
  NOT_FOUND: { status: 404, retryable: false, message: "There is nothing here." },
  INTERNAL: {
    status: 500,
    retryable: true,
    message: "Something went wrong. Please try again.",
  },
};

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly retryable: boolean;
  readonly retryAfterSeconds?: number;

  constructor(code: ErrorCode, options: { retryAfterSeconds?: number; cause?: unknown } = {}) {
    const { status, retryable, message } = ERRORS[code];
    super(message, { cause: options.cause });
    this.name = "AppError";
    this.code = code;
    this.status = status;
    this.retryable = retryable;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

export type ApiError = {
  code: ErrorCode;
  message: string;
  retryable: boolean;
  retryAfterSeconds?: number;
};

// Unknown errors become INTERNAL, so their details never reach the user.
export function toApiError(error: unknown): { status: number; body: ApiError } {
  const appError = error instanceof AppError ? error : new AppError("INTERNAL", { cause: error });
  const { code, message, retryable, retryAfterSeconds, status } = appError;
  return {
    status,
    body: {
      code,
      message,
      retryable,
      ...(retryAfterSeconds !== undefined && { retryAfterSeconds }),
    },
  };
}
