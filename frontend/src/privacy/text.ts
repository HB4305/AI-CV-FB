// The words of the privacy page. Every sentence describes what the code does: change them together
// with the session (30 minutes), the limits (an hour, or a day for an IP address's AI calls), the cookie, the logs,
// the daily totals (backend/src/stats.ts), the history (backend/src/history) and the companies in
// backend/src/ai/providers.ts. And change the date.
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
          "The text of your CV, the job description if you add one, and your questions: to write the review, the answers and, if you press Export CV, an improved CV. The site owner reads the saved reviews and chats to improve the answers.",
          "Your IP address, and how many times the AI is asked about your CV: only to limit the number of requests in an hour or a day.",
          "Totals of what happens in the app: uploads, reviews, questions, errors and your answers to “Was this helpful?”. They are not linked to you and contain nothing from your CV or your chat.",
          "Two cookies, and your choice of language, saved in your browser. One cookie connects your browser to your CV. The other holds a random number for 30 days, so that the site owner sees which saved chats came from the same browser. There are no ads, and nothing follows you to other websites.",
        ],
      },
      {
        title: "How long we keep it",
        points: [
          "The PDF file is never saved. We read its text and drop the file.",
          "The text of the CV and the job description are deleted when you press Start over, or after 30 minutes of inactivity.",
          "The improved CV is deleted together with the text of your CV, and the site owner does not see it. Your changes to it and the PDF stay in your browser: they are never sent to us.",
          "The review and the chat, which can quote your CV, are kept for 30 days and then deleted. Start over does not delete them. They are saved without your file name or IP address, together with a code made from the random number in your browser.",
          "The totals are kept for 90 days.",
          "Your IP address and these counts are deleted from our database after a day at most.",
          "Our logs contain error codes and times. They never contain your CV, your questions or the answers.",
        ],
      },
      {
        title: "Who else gets it",
        points: [
          "Cloudflare runs the AI that writes the answers. It says that it does not keep what we send and does not train AI on it.",
          "When Cloudflare cannot answer, for example because its free requests of the day are used up, we send the same things through Vercel to Parasail, a company in the United States that runs the AI instead. Both say that they do not keep what we send, and Parasail says that it does not train AI on it.",
          "Supabase stores the text until it is deleted. Vercel runs the website, and as any web host it sees your IP address.",
          "These companies can process data outside Vietnam, for example in the United States.",
          "We do not sell your data or give it to anyone else, such as employers.",
        ],
      },
      {
        title: "Your choices",
        points: [
          "Start over deletes your CV and job description at once. It does not delete the saved review and chat.",
          "You can remove your phone number, address or date of birth from the CV before you upload it. The review does not need them.",
          "To have a saved review or chat deleted before the 30 days are over, or to ask what we have about you, write to us. There are no accounts or names, so tell us when you used the app and what you asked.",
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
          "The AI models are Gemma by Google and Llama by Meta, run by Cloudflare. Parasail runs Gemma too. Built with Llama.",
        ],
      },
    ],
  },
  contact: "Contact",
  contactText: "For questions, requests about your data, or problems with the app, write to",
  updated: "Last changed on 2 January 2027. We change this date when the text changes.",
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
          "Nội dung chữ trong CV, mô tả công việc nếu bạn thêm vào, và câu hỏi của bạn: để viết nhận xét, câu trả lời và, nếu bạn bấm Xuất CV, một CV đã cải thiện. Chủ trang đọc các nhận xét và cuộc trò chuyện được lưu để cải thiện câu trả lời.",
          "Địa chỉ IP và số lần AI được hỏi về CV của bạn: chỉ để giới hạn số yêu cầu mỗi giờ hoặc mỗi ngày.",
          "Số đếm tổng về những gì xảy ra trong ứng dụng: lượt tải CV, nhận xét, câu hỏi, lỗi và câu trả lời của bạn cho “Có hữu ích không?”. Các số này không gắn với bạn và không có nội dung nào từ CV hay cuộc trò chuyện.",
          "Hai cookie, và ngôn ngữ bạn chọn, được lưu trong trình duyệt của bạn. Một cookie nối trình duyệt với CV của bạn. Cookie còn lại giữ một số ngẫu nhiên trong 30 ngày, để chủ trang biết những cuộc trò chuyện đã lưu nào đến từ cùng một trình duyệt. Không có quảng cáo, và không có gì theo dõi bạn sang trang web khác.",
        ],
      },
      {
        title: "Chúng tôi giữ trong bao lâu",
        points: [
          "File PDF không bao giờ được lưu. Chúng tôi chỉ đọc chữ trong file rồi bỏ file đi.",
          "Nội dung CV và mô tả công việc được xóa khi bạn bấm Làm lại, hoặc sau 30 phút không hoạt động.",
          "CV đã cải thiện được xóa cùng lúc với nội dung CV của bạn, và chủ trang không xem được. Những chỗ bạn sửa và file PDF chỉ nằm trong trình duyệt của bạn, không bao giờ được gửi cho chúng tôi.",
          "Nhận xét và cuộc trò chuyện, có thể trích vài phần trong CV, được giữ 30 ngày rồi xóa. Nút Làm lại không xóa chúng. Chúng được lưu không kèm tên file hay địa chỉ IP, chỉ kèm một mã tạo từ số ngẫu nhiên trong trình duyệt của bạn.",
          "Các số đếm tổng được giữ 90 ngày.",
          "Địa chỉ IP và các số lần này được xóa khỏi cơ sở dữ liệu của chúng tôi sau tối đa một ngày.",
          "Nhật ký hệ thống chỉ có mã lỗi và thời gian, không bao giờ có CV, câu hỏi hay câu trả lời.",
        ],
      },
      {
        title: "Ai khác nhận được dữ liệu",
        points: [
          "Cloudflare chạy AI viết câu trả lời. Công ty này cam kết không giữ lại nội dung chúng tôi gửi và không dùng nó để huấn luyện AI.",
          "Khi Cloudflare không trả lời được, ví dụ vì đã hết lượt miễn phí trong ngày, chúng tôi gửi cùng nội dung đó qua Vercel tới Parasail, một công ty ở Hoa Kỳ chạy AI thay thế. Cả hai cam kết không giữ lại nội dung chúng tôi gửi, và Parasail cam kết không dùng nó để huấn luyện AI.",
          "Supabase lưu nội dung cho đến khi được xóa. Vercel chạy trang web và, như mọi dịch vụ web, thấy địa chỉ IP của bạn.",
          "Các công ty này có thể xử lý dữ liệu bên ngoài Việt Nam, ví dụ tại Hoa Kỳ.",
          "Chúng tôi không bán dữ liệu và không đưa cho ai khác, chẳng hạn nhà tuyển dụng.",
        ],
      },
      {
        title: "Lựa chọn của bạn",
        points: [
          "Nút Làm lại xóa CV và mô tả công việc ngay. Nút này không xóa nhận xét và cuộc trò chuyện đã lưu.",
          "Bạn có thể bỏ số điện thoại, địa chỉ hoặc ngày sinh khỏi CV trước khi tải lên. Nhận xét không cần những thông tin này.",
          "Muốn xóa nhận xét hoặc cuộc trò chuyện đã lưu trước 30 ngày, hoặc hỏi chúng tôi đang giữ gì về bạn, hãy viết cho chúng tôi. Ứng dụng không có tài khoản hay tên, nên hãy cho biết bạn dùng lúc nào và đã hỏi gì.",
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
          "Các mô hình AI là Gemma của Google và Llama của Meta, do Cloudflare vận hành. Parasail cũng vận hành Gemma. Built with Llama.",
        ],
      },
    ],
  },
  contact: "Liên hệ",
  contactText: "Nếu có câu hỏi, yêu cầu về dữ liệu của bạn hoặc gặp lỗi, hãy viết tới",
  updated: "Cập nhật lần cuối ngày 02/01/2027. Ngày này được đổi mỗi khi nội dung thay đổi.",
};

export const PRIVACY: Record<Language, PrivacyText> = { en, vi };
