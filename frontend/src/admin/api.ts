// The admin API. The shapes are written again here, like those in ../api/types.ts.
import { request } from "../api/client";
import type { Reviews, Turn } from "../api/types";

export type PromptVersion = {
  id: number;
  body: string | null; // null: the prompt in the code
  createdBy: string;
  createdAt: string;
};
export type AdminPrompt = {
  prompt: string;
  isDefault: boolean;
  defaultPrompt: string;
  versions: PromptVersion[];
};
export type ConversationSummary = {
  id: string;
  updatedAt: string;
  questionCount: number;
  firstQuestion: string;
};
// The conversations of one browser. `visitor` is null when the browser is not known.
export type ConversationGroup = {
  visitor: string | null;
  updatedAt: string;
  conversations: ConversationSummary[];
};
export type Conversation = { id: string; updatedAt: string; reviews: Reviews; turns: Turn[] };

export type DayUsage = {
  date: string; // UTC
  upload: number;
  review: number;
  translation: number;
  question: number;
  asked: number; // uploads that got at least one question
  helpful: number;
  notHelpful: number;
  serverErrors: number;
};

export const fetchMe = () => request<{ username: string }>("GET", "/api/admin/me");
export const login = (username: string, password: string) =>
  request<{ username: string }>("POST", "/api/admin/login", undefined, { username, password });
export const logout = () => request<void>("POST", "/api/admin/logout");
export const changePassword = (current: string, next: string) =>
  request<void>("PUT", "/api/admin/password", undefined, { current, next });

export const fetchPrompt = () => request<AdminPrompt>("GET", "/api/admin/prompt");
export const savePrompt = (prompt: string) =>
  request<void>("PUT", "/api/admin/prompt", undefined, { prompt });
export const resetPrompt = () => request<void>("DELETE", "/api/admin/prompt");

export const fetchUsage = () => request<{ days: DayUsage[] }>("GET", "/api/admin/stats");

export const fetchConversations = (page: number) =>
  request<{ groups: ConversationGroup[]; hasMore: boolean }>(
    "GET",
    `/api/admin/conversations?page=${page}`,
  );
export const fetchConversation = (id: string) =>
  request<Conversation>("GET", `/api/admin/conversations/${id}`);
export const deleteConversation = (id: string) =>
  request<void>("DELETE", `/api/admin/conversations/${id}`);
