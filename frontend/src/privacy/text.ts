// The words of the privacy page. Every sentence describes what the code does: change them together
// with the session (30 minutes), the hourly limits (IP address and uploaded CV), the cookie, the logs,
// the daily totals (backend/src/stats.ts) and the companies in backend/src/ai/providers.ts. And change
// the date.
import type { Language } from "../api/types";

export const CONTACT_EMAIL = "hoaichaobai@gmail.com";

export type Part = { title: string; sections: { title: string; points: string[] }[] };

type PrivacyText = {
  title: string;
  back: string;
  intro: string;
  privacy: Part;
  terms: Part;
  contact: string;
  contactText: string;
  updated: string;
};

const en: PrivacyText = {
  title: "Privacy and terms",
  back: "Back to CV Feedback",
  intro:
    "CV Feedback is a free personal project, run by Lê Mai Hoài Bảo in Vietnam. This page says what happens to your CV and what you can expect from the app.",
  privacy: {
    title: "Privacy",
    sections: [
      {
        title: "What we use",
        points: [
          "The text of your CV, the job description if you add one, and your questions: only to write the review and the answers.",
          "Your IP address, and how many times the AI is asked about your CV: only to limit the number of requests in an hour.",
          "Totals of what happens in the app: uploads, reviews, questions, errors and your answers to “Was this helpful?”. They are not linked to you and contain nothing from your CV or your chat.",
          "One cookie, which connects your browser to your CV, and your choice of language, saved in your browser. There are no ads and no tracking.",
        ],
      },
      {
        title: "How long we keep it",
        points: [
          "The PDF file is never saved. We read its text and drop the file.",
          "The text of the CV, the job description, the review and the chat are deleted when you press Start over or Close chat, or after 30 minutes of inactivity.",
          "The totals are kept for 90 days.",
          "Your IP address and these counts are deleted from our database after an hour at most.",
          "Our logs contain error codes and times. They never contain your CV, your questions or the answers.",
        ],
      },
      {
        title: "Who else gets it",
        points: [
          "Cloudflare runs the AI that writes the answers. It says that it does not keep what we send and does not train AI on it.",
          "Upstash stores the text until it is deleted. Vercel runs the website, and as any web host it sees your IP address.",
          "These companies can process data outside Vietnam, for example in the United States.",
          "We do not sell your data or give it to anyone else, such as employers.",
        ],
      },
      {
        title: "Your choices",
        points: [
          "You can delete everything yourself at any time with Start over or Close chat.",
          "You can remove your phone number, address or date of birth from the CV before you upload it. The review does not need them.",
          "You can ask us what we have about you, or ask us to correct or delete it. There are no accounts, so 30 minutes after your last visit there is normally nothing left to find.",
        ],
      },
    ],
  },
  terms: {
    title: "Terms",
    sections: [
      {
        title: "When you use the app",
        points: [
          "You are at least 16 years old.",
          "You upload your own CV, or have permission from the person it is about.",
          "You do not try to break the app, get around its limits or use it for anything illegal.",
        ],
      },
      {
        title: "What you can expect",
        points: [
          "The answers are written by AI and can be wrong. Check every line before you put it into your CV, and never claim something that is not true.",
          "The review is advice. It does not promise an interview or a job.",
          "The app is free and comes without any guarantee. It has a daily limit, and it can change, be interrupted or end.",
          "Your CV stays yours, and you may use the review and the answers as you like.",
          "The AI models are Gemma by Google and Llama by Meta, both run by Cloudflare. Built with Llama.",
        ],
      },
    ],
  },
  contact: "Contact",
  contactText: "For questions, requests about your data, or problems with the app, write to",
  updated: "Last changed on 31 December 2026. We change this date when the text changes.",
};

const vi: PrivacyText = {
  title: "Riêng tư và điều khoản",
  back: "Quay lại Nhận xét CV",
  intro:
    "Nhận xét CV là dự án cá nhân miễn phí, do Lê Mai Hoài Bảo vận hành tại Việt Nam. Trang này cho biết CV của bạn được xử lý thế nào và bạn có thể mong đợi gì ở ứng dụng.",
  privacy: {
    title: "Riêng tư",
    sections: [
      {
        title: "Chúng tôi dùng gì",
        points: [
          "Nội dung chữ trong CV, mô tả công việc nếu bạn thêm vào, và câu hỏi của bạn: chỉ để viết nhận xét và câu trả lời.",
          "Địa chỉ IP và số lần AI được hỏi về CV của bạn: chỉ để giới hạn số yêu cầu mỗi giờ.",
          "Số đếm tổng về những gì xảy ra trong ứng dụng: lượt tải CV, nhận xét, câu hỏi, lỗi và câu trả lời của bạn cho “Có hữu ích không?”. Các số này không gắn với bạn và không có nội dung nào từ CV hay cuộc trò chuyện.",
          "Một cookie để nối trình duyệt với CV của bạn, và ngôn ngữ bạn chọn, lưu trong trình duyệt. Không có quảng cáo và không theo dõi bạn.",
        ],
      },
      {
        title: "Chúng tôi giữ trong bao lâu",
        points: [
          "File PDF không bao giờ được lưu. Chúng tôi chỉ đọc chữ trong file rồi bỏ file đi.",
          "Nội dung CV, mô tả công việc, nhận xét và cuộc trò chuyện được xóa khi bạn bấm Làm lại từ đầu hoặc Đóng chat, hoặc sau 30 phút không hoạt động.",
          "Các số đếm tổng được giữ 90 ngày.",
          "Địa chỉ IP và các số lần này được xóa khỏi cơ sở dữ liệu của chúng tôi sau tối đa một giờ.",
          "Nhật ký hệ thống chỉ có mã lỗi và thời gian, không bao giờ có CV, câu hỏi hay câu trả lời.",
        ],
      },
      {
        title: "Ai khác nhận được dữ liệu",
        points: [
          "Cloudflare chạy AI viết câu trả lời. Công ty này cam kết không giữ lại nội dung chúng tôi gửi và không dùng nó để huấn luyện AI.",
          "Upstash lưu nội dung cho đến khi được xóa. Vercel chạy trang web và, như mọi dịch vụ web, thấy địa chỉ IP của bạn.",
          "Các công ty này có thể xử lý dữ liệu bên ngoài Việt Nam, ví dụ tại Hoa Kỳ.",
          "Chúng tôi không bán dữ liệu và không đưa cho ai khác, chẳng hạn nhà tuyển dụng.",
        ],
      },
      {
        title: "Lựa chọn của bạn",
        points: [
          "Bạn có thể tự xóa mọi thứ bất cứ lúc nào bằng nút Làm lại từ đầu hoặc Đóng chat.",
          "Bạn có thể bỏ số điện thoại, địa chỉ hoặc ngày sinh khỏi CV trước khi tải lên. Nhận xét không cần những thông tin này.",
          "Bạn có thể hỏi chúng tôi đang giữ gì về bạn, hoặc yêu cầu sửa hay xóa. Ứng dụng không có tài khoản, nên 30 phút sau lần dùng cuối, thường không còn gì để tìm.",
        ],
      },
    ],
  },
  terms: {
    title: "Điều khoản",
    sections: [
      {
        title: "Khi bạn dùng ứng dụng",
        points: [
          "Bạn từ 16 tuổi trở lên.",
          "Bạn tải lên CV của chính mình, hoặc được người có CV đó cho phép.",
          "Bạn không phá hoại ứng dụng, không lách giới hạn và không dùng nó cho việc trái pháp luật.",
        ],
      },
      {
        title: "Bạn có thể mong đợi gì",
        points: [
          "Câu trả lời do AI viết và có thể sai. Hãy kiểm tra từng dòng trước khi đưa vào CV, và đừng ghi điều không đúng sự thật.",
          "Nhận xét chỉ là lời khuyên, không hứa hẹn bạn sẽ được phỏng vấn hay có việc làm.",
          "Ứng dụng miễn phí và không kèm bảo đảm nào. Ứng dụng có giới hạn mỗi ngày, và có thể thay đổi, gián đoạn hoặc ngừng hoạt động.",
          "CV vẫn là của bạn, và bạn được dùng nhận xét cùng câu trả lời theo ý mình.",
          "Các mô hình AI là Gemma của Google và Llama của Meta, đều do Cloudflare vận hành. Built with Llama.",
        ],
      },
    ],
  },
  contact: "Liên hệ",
  contactText: "Nếu có câu hỏi, yêu cầu về dữ liệu của bạn hoặc gặp lỗi, hãy viết tới",
  updated: "Cập nhật lần cuối ngày 31/12/2026. Ngày này được đổi mỗi khi nội dung thay đổi.",
};

export const PRIVACY: Record<Language, PrivacyText> = { en, vi };
