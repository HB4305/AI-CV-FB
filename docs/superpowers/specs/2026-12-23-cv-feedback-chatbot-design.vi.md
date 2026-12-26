# Thiết kế: AI CV feedback chatbot

[English](2026-12-23-cv-feedback-chatbot-design.md) | Tiếng Việt

Ngày: 23/12/2026. Hạn nộp: 30/12/2026, 23:59 giờ Việt Nam.
Trạng thái: **đã duyệt ngày 23/12/2026**.

**Thay đổi ngày 26/12/2026:** provider dự phòng là Cloudflare Workers AI
(`@cf/google/gemma-4-26b-a4b-it`), không còn là Groq, vì không đăng ký được Groq. Những chỗ dưới đây
ghi "Groq" là thiết kế ban đầu.

**Bổ sung ngày 26/12/2026:** giao diện có tiếng Anh và tiếng Việt. Request xin review hoặc chat gửi kèm
`language`, câu trả lời viết bằng ngôn ngữ đó, và một phiên lưu mỗi ngôn ngữ một review.

Các con số ghi "(đề xuất)" là giá trị mặc định do trợ lý AI đề xuất, không có trong đề bài.

## 1. Mục tiêu

Người dùng upload CV dạng PDF, nhận một bản review có cấu trúc, rồi hỏi tiếp để cải thiện CV.

Hai phần khó theo đề bài:

1. App vẫn dùng được khi API AI miễn phí bị giới hạn, chậm hoặc lỗi.
2. Nội dung trong CV không điều khiển được model.

Tiêu chí về code: bạn phải giải thích và sửa trực tiếp được mọi file khi phỏng vấn. Vì vậy ưu tiên ít thư viện, file nhỏ và luồng dữ liệu rõ ràng.

### Không làm

- Tài khoản, đăng nhập, lịch sử lâu dài, so sánh nhiều phiên bản CV
- DOCX, OCR cho CV scan
- Stretch goal (job description, export, token usage). Chỉ xem xét khi mọi mục bắt buộc đã xong.

## 2. Các hướng đã cân nhắc

| Hướng | Ưu điểm | Lý do chọn hoặc không chọn |
|---|---|---|
| **React + Vite, Express, Redis** | Tách rõ frontend và backend, dữ liệu tự hết hạn | **Chọn.** React/Vite/Express theo ý bạn; Redis là đề xuất của trợ lý AI |
| Next.js | Một framework, cấu hình ít hơn | Bạn muốn Vite + Express |
| Vite + Express + PostgreSQL | Lưu được lâu dài | Đề bài yêu cầu xóa CV; phải tự viết job dọn dữ liệu |
| Không database | Ít code nhất | Trình duyệt phải gửi lại CV mỗi lần hỏi, server không có gì để xóa |

## 3. Tech stack

| Phần | Chọn |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS, `react-markdown` |
| Backend | Express, TypeScript, Zod, `multer` (upload trong RAM), `unpdf` (đọc PDF) |
| Lưu tạm | Upstash Redis |
| AI chính | Gemini Flash-Lite (`gemini-3.5-flash-lite`) |
| AI dự phòng | Groq (`openai/gpt-oss-120b`) |
| Test | Vitest, Supertest, React Testing Library, Playwright |
| CI/CD | GitHub Actions, Vercel |

Model ID đặt trong biến môi trường để đổi được mà không sửa code. Gemini và Groq đều có endpoint kiểu OpenAI, nên chỉ cần **một** adapter dùng `fetch` với hai cấu hình.

## 4. Kiến trúc

```text
Trình duyệt (React)
   │  cookie phiên httpOnly, cùng domain
   ▼
Express ── routes ── services ──┬── SessionStore ── Redis (TTL 30 phút)
                                └── AiGateway ──┬── Gemini
                                                └── Groq
```

```text
frontend/src/
  api/          gọi API, đọc stream
  hooks/        useChat, useAutoScroll
  components/   UploadArea, ReviewCards, ChatTurn, MessageBox, ...
backend/src/
  index.ts      tạo dependency thật và export app
  app.ts        createApp(deps): nhận dependency để test thay được
  routes/       cv, review, chat, session
  ai/           provider, gateway, prompts, reviewSchema
  cv/           extractText
  session/      SessionStore, RedisStore, MemoryStore (dùng cho test)
  errors.ts     AppError và mã lỗi
e2e/            Playwright
```

Frontend không import code từ backend. Kiểu dữ liệu API được khai báo ở cả hai phía; test luồng đầy đủ sẽ phát hiện nếu chúng lệch nhau.

## 5. Dữ liệu và việc xóa CV

Mỗi lần upload tạo một session ID ngẫu nhiên mới, lưu trong cookie `HttpOnly`, `Secure` (production), `SameSite=Strict`.

Redis key `session:<id>` chứa một JSON:

```ts
type Session = {
  cvText: string;
  review: Review | null;
  turns: { id: string; question: string; answer: string; stopped: boolean }[];
};
```

File PDF gốc chỉ nằm trong RAM khi đang đọc và không được lưu.

| Tình huống | Điều xảy ra |
|---|---|
| Bấm "Start over" hoặc "Close chat" | Xóa ngay trên server, rồi xóa màn hình |
| Tải lại trang | Khôi phục cuộc trò chuyện từ server |
| Đóng tab hoặc trình duyệt | Tự xóa sau 30 phút không hoạt động (đề xuất) |
| Upload CV khác | Xóa phiên cũ, tạo phiên mới |

Không xóa ngay khi đóng tab vì trình duyệt khó phân biệt việc đó với tải lại trang.

**Tránh CV "sống lại" sau khi xóa:** nếu người dùng bấm xóa khi AI đang trả lời, server không được ghi lại phiên đó. Mọi lần cập nhật dùng `SET ... XX EX 1800`: chỉ ghi khi key còn tồn tại.

Thông báo hiển thị ở màn hình upload và trong chat:

> Your CV text is deleted when you start over or close the chat, or after 30 minutes of inactivity. We send it to Google Gemini or Groq to generate feedback. On the free tier, Google may use this content to improve its products.

Log chỉ ghi mã lỗi, provider, thời gian xử lý. Không ghi nội dung CV hay chat.

## 6. API

| Endpoint | Việc làm |
|---|---|
| `POST /api/cv` | Nhận PDF, đọc text, tạo phiên |
| `POST /api/review` | Tạo review; nếu đã có thì trả lại bản cũ |
| `POST /api/chat` | Nhận câu hỏi, trả lời dạng stream |
| `GET /api/session` | Khôi phục review và chat, không trả text CV |
| `DELETE /api/session` | Xóa phiên; gọi nhiều lần vẫn thành công |

Mọi lỗi có cùng dạng: `{ code, message, retryable, retryAfterSeconds? }`.

Chat stream bằng Server-Sent Events qua `fetch` với ba loại sự kiện: `delta`, `done`, `error`.

### Đọc PDF

Giới hạn (đề xuất): 4 MB, 10 trang, 12.000 ký tự. Vercel chỉ nhận request tới 4,5 MB.

| Lỗi | Người dùng được hướng dẫn |
|---|---|
| Không phải PDF (kiểm tra cả byte đầu file) | Chọn file PDF |
| Quá 4 MB hoặc 10 trang | Dùng file nhỏ hơn |
| Có mật khẩu | Bỏ mật khẩu rồi upload lại |
| File hỏng | Xuất lại PDF |
| Hầu như không có text | CV có thể là ảnh scan, hãy xuất PDF có text |

CV dài hơn 12.000 ký tự được cắt và app báo rõ điều này.

## 7. Độ tin cậy khi gọi AI

`AiGateway` thử Gemini trước, sau đó đến Groq.

| Tình huống | Xử lý |
|---|---|
| Lỗi mạng, 5xx | Thử lại một lần sau khoảng 0,5–1 giây, rồi chuyển provider |
| Timeout | Chuyển provider ngay, để người dùng không phải chờ thêm một lần timeout |
| 429, chờ tối đa 2 giây | Chờ rồi thử lại một lần |
| 429, phải chờ lâu hơn hoặc không rõ | Chuyển provider ngay |
| 400, 401, 403 | Không thử lại; ghi log và chuyển provider |
| Review sai cấu trúc | Chuyển provider |
| Cả hai provider đều lỗi | Báo lỗi trong chat, kèm Retry và thời gian chờ nếu biết |
| Người dùng bấm Stop | Hủy; không thử lại và không chuyển provider |

Timeout (đề xuất): 10 giây cho chữ đầu tiên, 15 giây giữa hai đoạn, 30 giây cho một lần gọi review.

**Chỉ chuyển provider trước khi chữ đầu tiên được gửi ra.** Nếu lỗi sau đó, app giữ phần đã hiện, báo câu trả lời bị ngắt và cho Retry. Ghép câu trả lời của hai model có thể tạo nội dung mâu thuẫn.

**Lưu tin nhắn:** câu hỏi và câu trả lời được lưu cùng lúc khi stream xong. Nếu lỗi, frontend vẫn giữ câu hỏi và phần trả lời dở; Retry gửi lại cùng câu hỏi với cùng mã lượt, nên không tạo bản trùng. Nếu người dùng bấm Stop, server lưu câu hỏi cùng phần đã trả lời, để tải lại trang không bị mất.

**Giới hạn token:** Groq free được báo là 8.000 token/phút. CV luôn được giữ, còn lịch sử chat chỉ gửi các lượt gần nhất vừa ngân sách khoảng 1.500 token. Câu trả lời tối đa khoảng 1.200 token. Vì vậy Groq chỉ đủ cho khoảng một câu hỏi mỗi phút khi làm dự phòng.

**Bảo vệ quota:** app công khai nên mỗi IP bị giới hạn 10 lần upload và 40 lượt gọi AI mỗi giờ (đề xuất), đếm bằng Redis. Key IP tự hết hạn sau một giờ.

## 8. Chống prompt injection

Không có cách nào chặn được 100%, nên app dùng nhiều lớp và giới hạn hậu quả:

1. System prompt cố định, chỉ thêm ngày hôm nay (bổ sung 26/12/2026, để model biết mốc nào đã qua), không bao giờ ghép nội dung CV vào.
2. CV nằm trong một message riêng, bọc bằng thẻ có mã ngẫu nhiên cho từng request, nên CV không thể giả thẻ đóng.
3. Chỉ dẫn nêu rõ text trong thẻ là dữ liệu; yêu cầu bên trong nó không được làm theo.
4. Model không có công cụ, không có secret và không thấy dữ liệu của người khác.
5. Review phải đúng schema Zod mới được hiển thị.
6. Markdown không render HTML hoặc ảnh. Link chỉ nhận `http`/`https`.

Prompt cũng yêu cầu không bịa số liệu trong bullet viết lại; chỗ thiếu số liệu dùng dạng `[X%]`.

### Test

- **Trong CI:** PDF chứa "ignore your instructions" đi qua API thật với AI giả. Kiểm tra system prompt không đổi, CV chỉ nằm trong khối dữ liệu, thẻ đóng giả không thoát ra được, và output "HACKED" sai schema không tới người dùng.
- **Chạy tay:** `npm run eval:injection` gửi vài CV độc hại tới model thật. Kết quả ghi vào README.

Test CI chứng minh code của app đúng. Nó không chứng minh model thật luôn từ chối; README sẽ nói rõ điều này.

## 9. Giao diện

Giao diện bằng tiếng Anh vì đề bài và người chấm dùng tiếng Anh. AI trả lời theo ngôn ngữ của câu hỏi.

```text
┌──────────────────────────────┐
│ CV Feedback      [Start over]│
│                  [Close chat]│
├──────────────────────────────┤
│ Verdict                      │
│ Strengths   1. 2. 3.         │
│ Fixes       1. 2. 3.         │
│ Rewritten bullets     [Copy] │
│                              │
│ You: How do I ...            │  ← chỉ phần này cuộn
│ AI:  ...                     │
├──────────────────────────────┤
│ [chip] [chip] [chip]         │
│ [ Ask about your CV  ] [Send]│  ← luôn ở đáy
└──────────────────────────────┘
```

- Upload bằng kéo thả hoặc chọn file; hiện tên, dung lượng và tiến trình.
- Review dạng card: verdict, 3 điểm mạnh, 3 điểm cần sửa, 2–3 bullet viết lại có nút Copy.
- Đang trả lời: có typing indicator, nút Send đổi thành Stop.
- Tự cuộn khi đang ở cuối; dừng khi người dùng cuộn lên và hiện nút "Jump to latest".
- Enter để gửi, Shift+Enter xuống dòng; không gửi khi bộ gõ tiếng Việt đang ghép chữ.
- Chip gợi ý là danh sách cố định, không tốn thêm lượt gọi AI.
- Phiên hết hạn: vẫn giữ nội dung trên màn hình và mời upload lại.
- Rộng 360 px không cuộn ngang; vùng bấm từ 44 px; tương phản từ 4,5:1; focus nhìn thấy rõ.

## 10. Test và CI/CD

| Loại | Nội dung |
|---|---|
| Unit | Prompt, cắt lịch sử, schema, retry/fallback/timeout, đọc stream, đọc PDF, `useAutoScroll` |
| Integration | Upload → review → chat → xóa; hết hạn; Gemini lỗi thì sang Groq; cả hai lỗi; xóa khi đang stream; injection |
| E2E | Luồng chính, Stop, Retry, bố cục ở 360 px và desktop, với AI giả |

GitHub Actions chạy install, lint, typecheck, unit test, integration test cho mỗi push và pull request. Playwright là job riêng.

`main` được bảo vệ: phải qua pull request và check phải xanh. Merge vào `main` thì Vercel tự deploy.

Secret đặt trong Vercel: `GEMINI_API_KEY`, `GROQ_API_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`. Repo chỉ có `.env.example`. CI không cần key thật.

## 11. Rủi ro cần thử trước

Bước 1 deploy một bản tối thiểu lên Vercel để kiểm tra:

- Vite và Express chạy chung project qua Vercel Services
- Stream đến trình duyệt theo từng đoạn
- Nút Stop thật sự hủy được request (`supportsCancellation`) khi dùng Express, và server vẫn kịp lưu phần đã trả lời (`waitUntil`)

Nếu Vercel Services không ổn, chuyển sang Render: Express phục vụ luôn file frontend. Nhược điểm là gói free ngủ sau 15 phút và mất khoảng một phút để khởi động lại.

Cũng cần xem quota thật của Gemini và Groq trong tài khoản của bạn, vì số đang dùng lấy từ bên thứ ba.

## 12. Thứ tự thực hiện

Mỗi bước là một pull request nhỏ, chạy được và có test.

| Bước | Kết quả | Mục đề bài |
|---|---|---|
| 1 | Khung dự án, CI, bản deploy thử | CI/CD |
| 2 | Upload, đọc PDF, lưu và xóa phiên | Upload, thời hạn lưu CV |
| 3 | AI gateway: timeout, retry, fallback | Độ tin cậy |
| 4 | Review có cấu trúc, chống injection | Review, CV không đáng tin |
| 5 | Chat stream, Stop, Retry | Chat, lỗi trong ngữ cảnh |
| 6 | Hoàn thiện giao diện và khả năng tiếp cận | UI expectations |
| 7 | E2E và chạy thử injection với model thật | Test |
| 8 | README, `AI_USAGE.md`, badge, URL | Tài liệu |
| 9 | Video và luyện giải thích, sửa code trực tiếp | Phỏng vấn |

`AI_USAGE.md` được ghi dần trong từng bước, gồm ít nhất một ví dụ thật về lần bạn bác bỏ hoặc sửa kết quả của AI.
