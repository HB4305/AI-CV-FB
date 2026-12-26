import type { Review } from "../ai/reviewSchema.js";
import type { Language } from "../language.js";

export type Turn = { id: string; question: string; answer: string; stopped: boolean };

// One review for each language the user has read it in.
export type Reviews = Partial<Record<Language, Review>>;

export type Session = { cvText: string; jobDescription?: string; reviews: Reviews; turns: Turn[] };

// A session is deleted after this many seconds without activity.
export const SESSION_TTL_SECONDS = 1_800;

export interface SessionStore {
  // Saves a new session and returns its random id.
  create(cvText: string, jobDescription?: string): Promise<string>;
  // Returns null if the session is gone. Reading restarts the 30-minute timer.
  get(id: string): Promise<Session | null>;
  // Returns false if the session is gone. It must never create the session again.
  update(id: string, change: (session: Session) => Session): Promise<boolean>;
  // Succeeds even if the session is already gone.
  delete(id: string): Promise<void>;
}
