import { useEffect, useState } from "react";
import type { Language, Turn } from "../api/types";
import { ChatTurn } from "../components/ChatTurn";
import { ErrorNotice } from "../components/ErrorNotice";
import { ReviewCards } from "../components/ReviewCards";
import {
  deleteConversation,
  fetchConversation,
  fetchConversations,
  type Conversation,
  type ConversationSummary,
} from "./api";
import { dateText, useProblem } from "./shared";

const LANGUAGE_LABELS: Record<Language, string> = { vi: "tiếng Việt", en: "tiếng Anh" };

const shown = ({ stopped, ...turn }: Turn) => ({
  ...turn,
  status: stopped ? ("stopped" as const) : ("done" as const),
});

export function HistoryList({ onExpired }: { onExpired: () => void }) {
  const [page, setPage] = useState(0);
  const [list, setList] = useState<{ items: ConversationSummary[]; hasMore: boolean }>();
  const [open, setOpen] = useState<Conversation>();
  const [reload, setReload] = useState(0);
  const { problem, setProblem, report } = useProblem(onExpired);

  useEffect(() => {
    // An answer for a page that was left is dropped.
    let wanted = true;
    fetchConversations(page).then((next) => wanted && setList(next), report);
    return () => {
      wanted = false;
    };
  }, [page, reload, report]);

  async function show(id: string) {
    setProblem(undefined);
    try {
      setOpen(await fetchConversation(id));
    } catch (error) {
      report(error);
    }
  }

  async function remove(id: string) {
    if (!window.confirm("Xóa cuộc chat này? Không lấy lại được.")) return;
    setProblem(undefined);
    try {
      await deleteConversation(id);
      setOpen(undefined);
      setList(undefined);
      setReload((n) => n + 1);
    } catch (error) {
      report(error);
    }
  }

  const notice = problem && <ErrorNotice error={problem} />;

  if (open) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="button mr-auto" onClick={() => setOpen(undefined)}>
            ← Danh sách
          </button>
          <button type="button" className="button text-red-800" onClick={() => remove(open.id)}>
            Xóa cuộc này
          </button>
        </div>
        {notice}
        <p className="text-sm text-slate-600">{dateText(open.updatedAt)}</p>
        {Object.entries(open.reviews).map(([language, review]) => (
          <section key={language} className="space-y-2">
            <h2 className="text-lg font-semibold">
              Nhận xét ({LANGUAGE_LABELS[language as Language]})
            </h2>
            <ReviewCards review={review} truncated={false} />
          </section>
        ))}
        {open.turns.length > 0 && (
          <ul className="space-y-4">
            {open.turns.map((turn) => (
              <ChatTurn key={turn.id} turn={shown(turn)} readOnly />
            ))}
          </ul>
        )}
      </div>
    );
  }

  if (!list) return notice || <p role="status">Đang tải…</p>;

  return (
    <div className="space-y-3">
      {notice}
      <p className="text-sm text-slate-600">Các cuộc chat trong 30 ngày qua, mới nhất ở trên.</p>
      {list.items.length === 0 && <p>Chưa có cuộc chat nào.</p>}
      <ul className="space-y-2">
        {list.items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className="button w-full bg-white py-2 text-left wrap-anywhere"
              onClick={() => show(item.id)}
            >
              <span className="block text-sm font-normal text-slate-600">
                {dateText(item.updatedAt)} · {item.questionCount} câu hỏi
              </span>
              <span className="block">{item.firstQuestion || "Chỉ có nhận xét"}</span>
            </button>
          </li>
        ))}
      </ul>
      {(page > 0 || list.hasMore) && (
        <div className="flex justify-between gap-2">
          <button type="button" className="button" disabled={page === 0} onClick={() => setPage(page - 1)}>
            Trang trước
          </button>
          <button type="button" className="button" disabled={!list.hasMore} onClick={() => setPage(page + 1)}>
            Trang sau
          </button>
        </div>
      )}
    </div>
  );
}
