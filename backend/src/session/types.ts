// The real shape of a review is defined together with its Zod schema in a later task.
export type Review = unknown;

export type Turn = { id: string; question: string; answer: string; stopped: boolean };

export type Session = { cvText: string; review: Review | null; turns: Turn[] };

// A session is deleted after this many seconds without activity.
export const SESSION_TTL_SECONDS = 1_800;

export interface SessionStore {
  // Saves a new session and returns its random id.
  create(cvText: string): Promise<string>;
  // Returns null if the session is gone. Reading restarts the 30-minute timer.
  get(id: string): Promise<Session | null>;
  // Returns false if the session is gone. It must never create the session again.
  update(id: string, change: (session: Session) => Session): Promise<boolean>;
  // Succeeds even if the session is already gone.
  delete(id: string): Promise<void>;
}
