import { useEffect, useState } from "react";
import { ErrorNotice } from "../components/ErrorNotice";
import { fetchPrompt, resetPrompt, savePrompt, type AdminPrompt } from "./api";
import { dateText, FIELD, useProblem } from "./shared";

const MAX_CHARS = 8_000;
const count = (n: number) => n.toLocaleString("vi-VN");

type Props = { loggedIn: boolean; onExpired: () => void };

export function PromptEditor({ loggedIn, onExpired }: Props) {
  const [saved, setSaved] = useState<AdminPrompt>();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const { problem, setProblem, report } = useProblem(onExpired);
  const loaded = saved !== undefined;

  // Loads once. It tries again after a new login if the old one had ended before.
  useEffect(() => {
    if (!loggedIn || loaded) return;
    fetchPrompt().then((next) => {
      setSaved(next);
      setDraft(next.prompt);
    }, report);
  }, [loggedIn, loaded, report]);

  // Sends a change, then reads what is in use now.
  async function change(send: () => Promise<void>, message: string) {
    setBusy(true);
    setDone("");
    setProblem(undefined);
    try {
      await send();
      const next = await fetchPrompt();
      setSaved(next);
      setDraft(next.prompt);
      setDone(message);
    } catch (error) {
      report(error); // the text in the box stays
    } finally {
      setBusy(false);
    }
  }

  if (!saved) {
    return problem ? <ErrorNotice error={problem} /> : <p role="status">Đang tải…</p>;
  }

  const text = draft.trim();
  const tooLong = text.length > MAX_CHARS;

  function save() {
    const risky =
      !text.includes("cv_") &&
      !window.confirm(
        "Bản này không còn nhắc thẻ cv_. AI có thể nghe theo lệnh giấu trong CV của người dùng. Vẫn lưu?",
      );
    if (risky) return;
    void change(() => savePrompt(text), "Đã lưu. Nhận xét và câu hỏi kế tiếp sẽ dùng bản này.");
  }

  function reset() {
    if (!window.confirm("Dùng lại prompt mặc định trong code? Bản đang dùng vẫn còn trong danh sách."))
      return;
    void change(resetPrompt, "Đã dùng lại prompt mặc định.");
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <label htmlFor="prompt" className="block text-sm font-medium text-slate-700">
          Prompt của AI
        </label>
        <p id="prompt-note" className="text-sm text-slate-600">
          Đang dùng: {saved.isDefault ? "bản mặc định trong code" : "bản bạn đã lưu"}. Ngày hôm nay và
          ngôn ngữ trả lời được thêm tự động phía sau.
        </p>
        <textarea
          id="prompt"
          aria-describedby="prompt-note"
          className={`${FIELD} font-mono text-sm`}
          rows={18}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setDone("");
          }}
        />
        <p className={tooLong ? "text-sm text-red-800" : "text-sm text-slate-600"}>
          {count(text.length)} / {count(MAX_CHARS)} ký tự
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="button bg-white"
          disabled={busy || !text || tooLong || text === saved.prompt.trim()}
          onClick={save}
        >
          Lưu
        </button>
        <button
          type="button"
          className="button"
          disabled={busy || (saved.isDefault && draft === saved.prompt)}
          onClick={reset}
        >
          Khôi phục mặc định
        </button>
      </div>
      {done && (
        <p role="status" className="rounded-xl bg-green-100 p-3 text-green-950">
          {done}
        </p>
      )}
      {problem && <ErrorNotice error={problem} />}

      {saved.versions.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Các bản đã lưu</h2>
          <ul className="divide-y divide-slate-200 rounded-xl border border-slate-300 bg-white">
            {saved.versions.map((version) => (
              <li key={version.id} className="space-y-2 p-3 wrap-anywhere">
                <p className="text-sm text-slate-600">
                  Bản {version.id} · {dateText(version.createdAt)} · {version.createdBy}
                </p>
                {version.body === null ? (
                  <p>Dùng lại bản mặc định</p>
                ) : (
                  <p className="line-clamp-2">{version.body}</p>
                )}
                <button
                  type="button"
                  className="button text-sm"
                  onClick={() => {
                    setDraft(version.body ?? saved.defaultPrompt);
                    setDone("");
                  }}
                >
                  Dùng lại bản {version.id}
                </button>
              </li>
            ))}
          </ul>
          <p className="text-sm text-slate-600">
            “Dùng lại” chỉ đưa chữ vào ô ở trên. Bấm Lưu để áp dụng.
          </p>
        </section>
      )}
    </div>
  );
}
