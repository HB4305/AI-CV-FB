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
  type ConversationGroup,
} from "./api";
import { useProblem } from "./shared";
import { useAdminText, useFormats } from "./text";

const shown = ({ stopped, ...turn }: Turn) => ({
  ...turn,
  status: stopped ? ("stopped" as const) : ("done" as const),
});

export function HistoryList({ onExpired }: { onExpired: () => void }) {
  const text = useAdminText();
  const { dateText } = useFormats();
  const [page, setPage] = useState(0);
  const [list, setList] = useState<{ groups: ConversationGroup[]; hasMore: boolean }>();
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
    if (!window.confirm(text.confirmDelete)) return;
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
            {text.backToList}
          </button>
          <button type="button" className="button text-red-800" onClick={() => remove(open.id)}>
            {text.deleteOne}
          </button>
        </div>
        {notice}
        <p className="text-sm text-slate-600">{dateText(open.updatedAt)}</p>
        {Object.entries(open.reviews).map(([language, review]) => (
          <section key={language} className="space-y-2">
            <h2 className="text-lg font-semibold">{text.reviewIn[language as Language]}</h2>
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

  if (!list) return notice || <p role="status">{text.loading}</p>;

  return (
    <div className="space-y-3">
      {notice}
      <p className="text-sm text-slate-600">{text.historyNote}</p>
      {list.groups.length === 0 && <p>{text.noChats}</p>}
      {list.groups.map(({ visitor, conversations }) => {
        const id = `group-${visitor ?? conversations[0]!.id}`;
        // Six characters are enough to tell browsers apart by eye.
        const who = visitor ? text.browser(visitor.slice(0, 6).toUpperCase()) : text.unknownBrowser;
        return (
          <section key={id} aria-labelledby={id} className="space-y-2 rounded-xl border border-slate-300 p-3">
            <h2 id={id} className="text-sm font-semibold">
              {who} · {text.chats(conversations.length)}
            </h2>
            <ul className="space-y-2">
              {conversations.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="button w-full bg-white py-2 text-left wrap-anywhere"
                    onClick={() => show(item.id)}
                  >
                    <span className="block text-sm font-normal text-slate-600">
                      {dateText(item.updatedAt)} · {text.questions(item.questionCount)}
                    </span>
                    <span className="block">{item.firstQuestion || text.reviewOnly}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {(page > 0 || list.hasMore) && (
        <div className="flex justify-between gap-2">
          <button type="button" className="button" disabled={page === 0} onClick={() => setPage(page - 1)}>
            {text.previous}
          </button>
          <button type="button" className="button" disabled={!list.hasMore} onClick={() => setPage(page + 1)}>
            {text.next}
          </button>
        </div>
      )}
    </div>
  );
}
