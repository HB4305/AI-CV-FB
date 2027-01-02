// Every word on the page, in the two languages. TypeScript checks that neither lacks one.
import { createContext, useContext } from "react";
import type { ErrorCode, Language } from "./api/types";

const en = {
  title: "CV Feedback",
  language: "Language",
  name: "English", // what this language calls itself
  startOver: "Start over",
  uploadAgain: "Upload again",
  tryDeletingAgain: "Try deleting again",
  retry: "Retry",
  retryIn: (label: string, time: string) => `${label} in ${time}`,
  tryAgainIn: (time: string) => `You can try again in ${time}.`,
  minutes: (count: number) => `${count} min`,
  hours: (count: number) => `${count} h`,
  loading: "Loading…",
  writingReview: "Writing your review… This can take up to a minute.",
  rewritingReview: "Writing the review in English…",
  choosePdf: "Choose a PDF or drop it here",
  chooseAnother: "Choose another file",
  reviewMyCv: "Review my CV",
  uploadLimits: "Up to 4 MB and 10 pages",
  uploadProgress: "Upload progress",
  uploading: (percent: number) => `Uploading ${percent}%`,
  readingCv: "Reading your CV…",
  privacy:
    "Your CV is not used to train AI. We send your CV, your job description and your questions to Cloudflare, whose AI writes the answers. When Cloudflare cannot answer, we send them through Vercel to the AI of Parasail. All three say that they do not keep them or train on them. Our server deletes your CV text and job description when you start over, or after 30 minutes of inactivity. The review and the chat, which can quote your CV, are kept for 30 days so that the site owner can read them, grouped by browser, and improve the answers.",
  agree: "By uploading a CV, you agree to this and to our terms.",
  privacyLink: "Privacy and terms (opens in a new tab)",
  truncated: "Your CV is long, so we only read the first 12,000 characters.",
  notCv:
    "This file does not look like a CV: we could not find its usual parts, such as Experience, Education or Skills.",
  reviewAnyway: "Review it anyway",
  addJobDescription: "Add job description (optional)",
  jobDescriptionPlaceholder: "Paste the job description here…",
  jobDescriptionTruncated: "Job description was trimmed to 10,000 characters.",
  verdict: "Verdict",
  strengths: "Strengths",
  fixes: "Fixes",
  rewrittenBullets: "Rewritten bullets",
  before: "Before: ",
  after: "After:",
  downloadMarkdown: "Download the review",
  exportCv: "Export CV",
  exportCvTooLong:
    "Your CV is too long to export: we only read its first 12,000 characters, so the end would be missing.",
  writingCv: "Writing your improved CV… This usually takes less than half a minute.",
  backToReview: "Back to the review",
  cvPreview: "CV preview",
  cvHelp: "Click any line to change it. Check every line before you send the CV: an AI wrote it.",
  cvFixes: "What the review asked to fix",
  cvFixesHelp:
    "The AI fixed what it could with the facts in your CV. Anything only you know, please add yourself.",
  cvLegendChanged: "Worded differently from your CV",
  cvLegendGap: "A number to fill in",
  cvMissing: "These lines of your CV may be missing from the new one. Check if you need them:",
  cvGapsLeft: (count: number) =>
    count === 1 ? "1 line needs a number" : `${count} lines need a number`,
  cvReady: "Ready to export",
  fillIn: "Fill in",
  exportPdf: "Export PDF",
  makingPdf: "Making the PDF…",
  pdfFailed: "We couldn't make the PDF. Check your connection and try again.",
  editLine: "Edit: ",
  lineText: "Text of this line",
  boldHint: "**two stars** make words bold.",
  lineBefore: "Your CV said: ",
  useOriginal: "Use my old line",
  useAi: "Use the AI's line",
  undoEdit: "Undo my change",
  deleteLine: "Delete line",
  doneEditing: "Done",
  deletedLine: "Deleted line. Click to write it again.",
  helpfulQuestion: "Was this helpful?",
  yes: "Yes",
  no: "No",
  feedbackThanks: "Thanks for your feedback.",
  copy: "Copy",
  copied: "Copied",
  copyFailed: "Copy failed",
  conversation: "Conversation",
  table: "Table",
  jumpToLatest: "Jump to latest",
  answerReady: "Answer ready.",
  you: "You: ",
  answer: "Answer: ",
  thinking: "Thinking…",
  stopped: "Stopped.",
  tokensUsed: (count: number) => `${count.toLocaleString("en-US")} tokens used`,
  askAboutCv: "Ask about your CV",
  send: "Send",
  stop: "Stop",
  questionTooLong: "Please keep your question under 2,000 characters.",
  suggestions: [
    "How do I fix the most important issue?",
    "Which skills should I highlight more?",
    "How can I make my summary stronger?",
    "Which bullets need numbers?",
  ],
  // Errors arrive with an English message, which is shown as it is.
  errors: {} as Partial<Record<ErrorCode, string>>,
};

const viErrors: Record<ErrorCode, string> = {
  NO_FILE: "Vui lòng chọn một file PDF.",
  NOT_PDF: "File này không phải PDF. Vui lòng chọn file PDF.",
  FILE_TOO_LARGE: "File lớn hơn 4 MB. Vui lòng tải lên file PDF nhỏ hơn.",
  TOO_MANY_PAGES: "File PDF dài hơn 10 trang. Vui lòng tải lên CV ngắn hơn.",
  PDF_PASSWORD: "File PDF có mật khẩu. Hãy bỏ mật khẩu rồi thử lại.",
  PDF_CORRUPT: "Không mở được file PDF này. Hãy xuất lại file rồi thử lại.",
  PDF_NO_TEXT:
    "Không tìm thấy chữ đọc được. CV của bạn có thể là ảnh scan; hãy xuất thành PDF dạng chữ.",
  CV_TOO_LONG:
    "CV của bạn quá dài để xuất: chỉ 12.000 ký tự đầu được đọc, nên phần cuối sẽ bị thiếu.",
  SESSION_EXPIRED: "Phiên đã hết hạn và CV của bạn đã bị xóa. Hãy tải lên lại để tiếp tục.",
  INVALID_REQUEST: "Yêu cầu này không hợp lệ.",
  QUESTION_TOO_LONG: "Câu hỏi cần ngắn hơn 2.000 ký tự.",
  TOO_MANY_REQUESTS: "Bạn đã hết lượt dùng trong một giờ. Vui lòng thử lại sau.",
  DAILY_LIMIT_REACHED:
    "Đã hết lượt AI miễn phí của hôm nay. Vui lòng quay lại vào ngày mai.",
  DAILY_IP_LIMIT: "Mạng của bạn đã dùng hết lượt AI của hôm nay. Vui lòng thử lại sau.",
  AI_RATE_LIMITED: "Dịch vụ AI miễn phí đang bận. Vui lòng thử lại sau ít phút.",
  AI_UNAVAILABLE: "Dịch vụ AI không phản hồi. Vui lòng thử lại.",
  AI_INTERRUPTED: "Câu trả lời bị gián đoạn. Vui lòng thử lại.",
  STORAGE_UNAVAILABLE: "Không kết nối được nơi lưu trữ. Vui lòng thử lại.",
  ADMIN_LOGIN_FAILED: "Sai tên đăng nhập hoặc mật khẩu.",
  ADMIN_LOGIN_REQUIRED: "Vui lòng đăng nhập lại.",
  NOT_FOUND: "Không có gì ở đây.",
  INTERNAL: "Đã có lỗi xảy ra. Vui lòng thử lại.",
  UNREACHABLE: "Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.",
  DELETE_FAILED: "Không xóa được CV của bạn trên máy chủ. Vui lòng thử lại.",
};

const vi: typeof en = {
  title: "Nhận xét CV",
  language: "Ngôn ngữ",
  name: "Tiếng Việt",
  startOver: "Làm lại",
  uploadAgain: "Tải lên lại",
  tryDeletingAgain: "Thử xóa lại",
  retry: "Thử lại",
  retryIn: (label, time) => `${label} sau ${time}`,
  tryAgainIn: (time) => `Bạn có thể thử lại sau ${time}.`,
  minutes: (count) => `${count} phút`,
  hours: (count) => `${count} giờ`,
  loading: "Đang tải…",
  writingReview: "Đang viết nhận xét… Việc này có thể mất tới một phút.",
  rewritingReview: "Đang viết nhận xét bằng tiếng Việt…",
  choosePdf: "Chọn file PDF hoặc thả vào đây",
  chooseAnother: "Chọn file khác",
  reviewMyCv: "Nhận xét CV",
  uploadLimits: "Tối đa 4 MB và 10 trang",
  uploadProgress: "Tiến độ tải lên",
  uploading: (percent) => `Đang tải lên ${percent}%`,
  readingCv: "Đang đọc CV…",
  privacy:
    "CV của bạn không được dùng để huấn luyện AI. CV, mô tả công việc và câu hỏi của bạn được gửi tới Cloudflare để AI viết câu trả lời. Khi Cloudflare không trả lời được, chúng được gửi qua Vercel tới AI của Parasail. Cả ba công ty cam kết không lưu lại và không dùng chúng để huấn luyện AI. Máy chủ của chúng tôi xóa nội dung CV và mô tả công việc khi bạn bấm Làm lại, hoặc sau 30 phút không hoạt động. Nhận xét và cuộc trò chuyện, có thể trích vài phần trong CV, được giữ 30 ngày để chủ trang đọc, gom theo từng trình duyệt, và cải thiện câu trả lời.",
  agree: "Khi tải CV lên, bạn đồng ý với những điều này và với điều khoản của chúng tôi.",
  privacyLink: "Riêng tư và điều khoản (mở tab mới)",
  truncated: "CV của bạn dài nên chỉ 12.000 ký tự đầu được đọc.",
  notCv:
    "File này có vẻ không phải CV: không thấy các mục thường có như Kinh nghiệm, Học vấn, Kỹ năng.",
  reviewAnyway: "Vẫn chấm file này",
  addJobDescription: "Thêm mô tả công việc (không bắt buộc)",
  jobDescriptionPlaceholder: "Dán mô tả công việc vào đây…",
  jobDescriptionTruncated: "Mô tả công việc đã được cắt bớt còn 10.000 ký tự.",
  verdict: "Đánh giá chung",
  strengths: "Điểm mạnh",
  fixes: "Cần sửa",
  rewrittenBullets: "Dòng viết lại",
  before: "Trước: ",
  after: "Sau:",
  downloadMarkdown: "Tải nhận xét",
  exportCv: "Xuất CV",
  exportCvTooLong:
    "CV của bạn quá dài để xuất: chỉ 12.000 ký tự đầu được đọc, nên phần cuối sẽ bị thiếu.",
  writingCv: "Đang viết CV mới… Thường mất chưa tới nửa phút.",
  backToReview: "Quay lại nhận xét",
  cvPreview: "Xem trước CV",
  cvHelp: "Bấm vào một dòng để sửa. Hãy đọc lại từng dòng trước khi gửi CV, vì đây là AI viết.",
  cvFixes: "Những chỗ nhận xét bảo cần sửa",
  cvFixesHelp:
    "AI đã sửa những gì có đủ thông tin trong CV. Điều gì chỉ bạn biết thì bạn tự thêm nhé.",
  cvLegendChanged: "Khác với câu trong CV của bạn",
  cvLegendGap: "Chỗ cần điền số",
  cvMissing: "Những dòng này trong CV cũ có thể đã bị thiếu ở bản mới. Xem lại nếu bạn cần:",
  cvGapsLeft: (count) => `Còn ${count} dòng cần điền số`,
  cvReady: "Có thể xuất",
  fillIn: "Điền số",
  exportPdf: "Xuất PDF",
  makingPdf: "Đang tạo PDF…",
  pdfFailed: "Không tạo được PDF. Hãy kiểm tra mạng rồi thử lại.",
  editLine: "Sửa: ",
  lineText: "Nội dung dòng này",
  boldHint: "**hai dấu sao** để in đậm.",
  lineBefore: "CV của bạn viết: ",
  useOriginal: "Dùng câu cũ",
  useAi: "Dùng câu của AI",
  undoEdit: "Bỏ phần đã sửa",
  deleteLine: "Xóa dòng",
  doneEditing: "Xong",
  deletedLine: "Đã xóa dòng này. Bấm để viết lại.",
  helpfulQuestion: "Có hữu ích không?",
  yes: "Có",
  no: "Không",
  feedbackThanks: "Cảm ơn bạn đã góp ý.",
  copy: "Sao chép",
  copied: "Đã chép",
  copyFailed: "Không chép được",
  conversation: "Cuộc trò chuyện",
  table: "Bảng",
  jumpToLatest: "Xuống tin mới nhất",
  answerReady: "Đã có câu trả lời.",
  you: "Bạn: ",
  answer: "Trả lời: ",
  thinking: "Đang suy nghĩ…",
  stopped: "Đã dừng.",
  tokensUsed: (count) => `Đã dùng ${count.toLocaleString("vi-VN")} token`,
  askAboutCv: "Hỏi về CV của bạn",
  send: "Gửi",
  stop: "Dừng",
  questionTooLong: "Câu hỏi cần ngắn hơn 2.000 ký tự.",
  suggestions: [
    "Sửa vấn đề quan trọng nhất thế nào?",
    "Nên làm nổi bật kỹ năng nào hơn?",
    "Làm phần tóm tắt mạnh hơn thế nào?",
    "Mục nào cần thêm số liệu?",
  ],
  errors: viErrors,
};

export const TEXT: Record<Language, typeof en> = { en, vi };

export const LanguageContext = createContext<Language>("en");
export const useLanguage = () => useContext(LanguageContext);
export const useText = () => TEXT[useLanguage()];

const STORAGE_KEY = "language";

// What the user chose before, or else `fallback`, or else Vietnamese for a Vietnamese browser and
// English for others.
export function initialLanguage(fallback?: Language): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "en" || saved === "vi") return saved;
  } catch {
    // A browser may refuse its storage. Then the choice is just not remembered.
  }
  return fallback ?? (navigator.language.startsWith("vi") ? "vi" : "en");
}

export function saveLanguage(language: Language): void {
  try {
    localStorage.setItem(STORAGE_KEY, language);
  } catch {
    // As above.
  }
}
