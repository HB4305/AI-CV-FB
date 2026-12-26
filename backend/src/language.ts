import { z } from "zod";

// The languages of the page. Answers are written in the one the user has chosen.
export const LANGUAGE_NAMES = { en: "English", vi: "Vietnamese" } as const;

export type Language = keyof typeof LANGUAGE_NAMES;

// English when a request does not say.
export const languageSchema = z.enum(["en", "vi"]).default("en");
