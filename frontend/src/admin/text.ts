// Every word of the admin page, in the two languages. TypeScript checks that neither lacks one.
import type { Language } from "../api/types";
import { useLanguage } from "../i18n";

const vi = {
  title: "Quản trị",
  pageTitle: "Quản trị - Nhận xét CV",
  logOut: "Đăng xuất",
  tabs: { prompt: "Prompt", history: "Lịch sử", usage: "Số liệu", password: "Mật khẩu" },
  loading: "Đang tải…",
  expired: "Phiên đăng nhập đã hết. Đăng nhập lại để tiếp tục, chữ bạn đang sửa vẫn còn.",

  username: "Tên đăng nhập",
  password: "Mật khẩu",
  logIn: "Đăng nhập",

  promptLabel: "Prompt của AI",
  inUseDefault: "Đang dùng: bản mặc định trong code.",
  inUseSaved: "Đang dùng: bản bạn đã lưu.",
  addedAutomatically: "Ngày hôm nay và ngôn ngữ trả lời được thêm tự động phía sau.",
  characters: (used: string, most: string) => `${used} / ${most} ký tự`,
  save: "Lưu",
  restoreDefault: "Khôi phục mặc định",
  confirmRisky:
    "Bản này không còn nhắc thẻ cv_. AI có thể nghe theo lệnh giấu trong CV của người dùng. Vẫn lưu?",
  saved: "Đã lưu. Nhận xét và câu hỏi kế tiếp sẽ dùng bản này.",
  confirmDefault: "Dùng lại prompt mặc định trong code? Bản đang dùng vẫn còn trong danh sách.",
  defaultRestored: "Đã dùng lại prompt mặc định.",
  versions: "Các bản đã lưu",
  version: (id: number) => `Bản ${id}`,
  backToDefault: "Dùng lại bản mặc định",
  useVersion: (id: number) => `Dùng lại bản ${id}`,
  versionNote: "“Dùng lại” chỉ đưa chữ vào ô ở trên. Bấm Lưu để áp dụng.",

  historyNote: "Các cuộc chat trong 30 ngày qua, gom theo trình duyệt. Mới hoạt động ở trên.",
  noChats: "Chưa có cuộc chat nào.",
  browser: (code: string) => `Trình duyệt ${code}`,
  unknownBrowser: "Chưa rõ trình duyệt",
  chats: (count: number) => `${count} cuộc chat`,
  questions: (count: number) => `${count} câu hỏi`,
  reviewOnly: "Chỉ có nhận xét",
  backToList: "← Danh sách",
  deleteOne: "Xóa cuộc này",
  confirmDelete: "Xóa cuộc chat này? Không lấy lại được.",
  reviewIn: { vi: "Nhận xét (tiếng Việt)", en: "Nhận xét (tiếng Anh)" } as Record<Language, string>,
  previous: "Trang trước",
  next: "Trang sau",

  usageNote:
    "Đếm số lần dùng chức năng, chưa đếm số người vào trang. Gồm cả lượt bạn tự thử. Ngày mới bắt đầu lúc 7:00 sáng giờ Việt Nam.",
  totals: "Tổng cộng",
  byDay: "Từng ngày",
  today: "Hôm nay",
  lastDays: (count: number) => `${count} ngày`,
  noUse: (count: number) => `Chưa có lượt dùng nào trong ${count} ngày này.`,
  metrics: {
    upload: "Tải CV",
    review: "Chấm CV",
    translation: "Dịch bài chấm",
    asked: "CV có hỏi thêm",
    question: "Câu hỏi",
    helpful: "Đánh giá hữu ích",
    notHelpful: "Đánh giá không hữu ích",
    serverErrors: "Lỗi do app hoặc AI",
  },

  currentPassword: "Mật khẩu hiện tại",
  newPassword: "Mật khẩu mới (ít nhất 12 ký tự)",
  newPasswordAgain: "Nhập lại mật khẩu mới",
  tooShort: "Mật khẩu mới cần ít nhất 12 ký tự.",
  notTheSame: "Hai mật khẩu mới không giống nhau.",
  wrongCurrent: "Mật khẩu hiện tại không đúng.",
  passwordChanged: "Đã đổi mật khẩu. Các trình duyệt khác đã bị đăng xuất.",
  changePassword: "Đổi mật khẩu",
};

const en: typeof vi = {
  title: "Admin",
  pageTitle: "Admin - CV Feedback",
  logOut: "Log out",
  tabs: { prompt: "Prompt", history: "History", usage: "Usage", password: "Password" },
  loading: "Loading…",
  expired: "Your login has ended. Log in again to go on, the text you are editing is still there.",

  username: "Username",
  password: "Password",
  logIn: "Log in",

  promptLabel: "AI prompt",
  inUseDefault: "In use: the default prompt in the code.",
  inUseSaved: "In use: the prompt you saved.",
  addedAutomatically: "Today's date and the answer's language are added after it.",
  characters: (used, most) => `${used} / ${most} characters`,
  save: "Save",
  restoreDefault: "Restore default",
  confirmRisky:
    "This prompt no longer mentions the cv_ tags. The AI could follow orders hidden in a user's CV. Save anyway?",
  saved: "Saved. The next reviews and questions use this prompt.",
  confirmDefault: "Go back to the default prompt in the code? The one in use stays in the list.",
  defaultRestored: "The default prompt is in use again.",
  versions: "Saved versions",
  version: (id) => `Version ${id}`,
  backToDefault: "Went back to the default",
  useVersion: (id) => `Use version ${id}`,
  versionNote: "“Use” only puts the text in the box above. Press Save to apply it.",

  historyNote: "Chats of the last 30 days, grouped by browser. The latest activity is on top.",
  noChats: "No chats yet.",
  browser: (code) => `Browser ${code}`,
  unknownBrowser: "Unknown browser",
  chats: (count) => `${count} ${count === 1 ? "chat" : "chats"}`,
  questions: (count) => `${count} ${count === 1 ? "question" : "questions"}`,
  reviewOnly: "Review only",
  backToList: "← List",
  deleteOne: "Delete this chat",
  confirmDelete: "Delete this chat? This cannot be undone.",
  reviewIn: { vi: "Review (Vietnamese)", en: "Review (English)" },
  previous: "Previous page",
  next: "Next page",

  usageNote:
    "Counts how often the features are used, not how many people visit. Your own tries are included. A new day starts at 00:00 UTC.",
  totals: "Totals",
  byDay: "Day by day",
  today: "Today",
  lastDays: (count) => `${count} ${count === 1 ? "day" : "days"}`,
  noUse: (count) => `Nothing was used in these ${count} days.`,
  metrics: {
    upload: "CVs uploaded",
    review: "CVs reviewed",
    translation: "Reviews translated",
    asked: "CVs with follow-up",
    question: "Questions",
    helpful: "Marked helpful",
    notHelpful: "Marked not helpful",
    serverErrors: "App or AI errors",
  },

  currentPassword: "Current password",
  newPassword: "New password (at least 12 characters)",
  newPasswordAgain: "New password again",
  tooShort: "The new password needs at least 12 characters.",
  notTheSame: "The two new passwords are not the same.",
  wrongCurrent: "The current password is wrong.",
  passwordChanged: "Password changed. Other browsers have been logged out.",
  changePassword: "Change password",
};

export const ADMIN_TEXT: Record<Language, typeof vi> = { vi, en };
export const useAdminText = () => ADMIN_TEXT[useLanguage()];

const LOCALES: Record<Language, string> = { vi: "vi-VN", en: "en-GB" };

// Dates and numbers as the chosen language writes them.
export function useFormats() {
  const locale = LOCALES[useLanguage()];
  return {
    dateText: (iso: string) => new Date(iso).toLocaleString(locale),
    // A date without a time, such as 2026-12-31, read as that day everywhere.
    dayText: (date: string) => new Date(date).toLocaleDateString(locale, { timeZone: "UTC" }),
    numberText: (n: number) => n.toLocaleString(locale),
  };
}
