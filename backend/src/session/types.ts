import type { Review } from "../ai/reviewSchema.js";
import type { CvDraft } from "../cv/draft.js";
import type { CvLink } from "../cv/links.js";
import type { Language } from "../language.js";

export type Turn = {
  id: string;
  question: string;
  answer: string;
  stopped: boolean;
  tokens?: number; // what the answer cost, when it was finished and the provider said
};

// `tokens`: as for a turn. The model never sends it, parseReview drops unknown fields.
export type SavedReview = Review & { tokens?: number };

// One review for each language the user has read it in.
export type Reviews = Partial<Record<Language, SavedReview>>;

export type Session = {
  cvText: string;
  jobDescription?: string;
  reviews: Reviews;
  turns: Turn[];
  // The page showed the notice about the history before this CV was sent.
  keepHistory?: boolean;
  // Stands for the browser in the history. Set only when the page said that it will be.
  visitor?: string;
  // The file did not look like a CV. The page warns until the user has it reviewed.
  notCv?: boolean;
  // Only the start of a long CV was read.
  truncated?: boolean;
  links?: CvLink[];
  // The improved CV, once the user has asked for it.
  draft?: CvDraft;
};

export type SessionExtra = Pick<Session, "visitor" | "notCv" | "truncated" | "links">;

// A session is deleted after this many seconds without activity.
export const SESSION_TTL_SECONDS = 1_800;

export interface SessionStore {
  // Saves a new session and returns its random id.
  create(
    cvText: string,
    jobDescription?: string,
    keepHistory?: boolean,
    extra?: SessionExtra,
  ): Promise<string>;
  // Returns null if the session is gone. Reading restarts the 30-minute timer.
  get(id: string): Promise<Session | null>;
  // Returns false if the session is gone. It must never create the session again.
  update(id: string, change: (session: Session) => Session): Promise<boolean>;
  // Succeeds even if the session is already gone.
  delete(id: string): Promise<void>;
}
