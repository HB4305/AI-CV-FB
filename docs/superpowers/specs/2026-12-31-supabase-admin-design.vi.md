# Thiết kế: chuyển sang Postgres (Supabase) và trang /admin

Ngày: 31/12/2026. Trạng thái: **chờ duyệt**. Thay cho bản nháp `2026-12-31-admin-page-design.vi.md` (bản đó dùng Redis).

## 1. Bạn đã chốt

| Câu hỏi | Chọn |
|---|---|
| Database | PostgreSQL qua Supabase, thay Upstash Redis |
| Lưu lịch sử chat của ai | **Tất cả người dùng** |
| Đăng nhập admin | **Tự làm trong Postgres** |
| Admin sửa được gì | **Toàn bộ `SYSTEM_PROMPT`** |
| Mục tiêu | Đổi prompt và xem lịch sử chat mà không deploy lại code |

## 2. Các cách đã cân nhắc

| Phần | Cách | Kết luận |
|---|---|---|
| Chuyển database | Chỉ đưa dữ liệu admin sang Postgres, giữ Redis cho phiên và giới hạn | Ít rủi ro hơn, nhưng phải chạy hai dịch vụ. Bạn muốn đổi database nên không chọn |
| | **Chuyển tất cả sang Postgres** | **Chọn.** Một dịch vụ. Sửa được luôn lỗi hai tab mất một câu hỏi |
| Kết nối | Thư viện `supabase-js` (qua HTTP) | Các thao tác cộng dồn phải viết thành hàm SQL, khó test |
| | **SQL trực tiếp, thư viện `postgres`, cổng pooler 6543** | **Chọn.** Test được trên máy bằng PGlite, không cần Docker |
| Xóa dữ liệu hết hạn | Xóa lúc có request | CV có thể nằm lại lâu khi không ai dùng app |
| | **`pg_cron` chạy mỗi phút** | **Chọn** |

## 3. Dữ liệu

Mọi bảng nằm trong schema `app`, không nằm trong `public`, và bật Row Level Security. Nhờ vậy API công khai của Supabase không đọc được.

| Bảng | Chứa gì | Giữ bao lâu |
|---|---|---|
| `sessions` | chữ trong CV, mô tả công việc, nhận xét, chat | 30 phút không hoạt động |
| `rate_limits` | số request theo IP hoặc theo CV | 1 giờ |
| `neurons` | lượt AI đã dùng trong ngày | 2 ngày |
| `tallies` | số đếm ẩn danh | 90 ngày |
| `conversations` | nhận xét và chat, **không có** text CV, mô tả công việc, tên file, IP | 30 ngày |
| `prompts` | mỗi lần lưu prompt là một dòng | không hết hạn |
| `admins`, `admin_sessions` | tên, mật khẩu đã băm, phiên đăng nhập | phiên 8 giờ |

Mã phiên trong database được băm (SHA-256), nên đọc được database cũng không mở được phiên của người dùng.

## 4. Prompt

- Admin sửa toàn bộ `SYSTEM_PROMPT`, từ 1 đến 8.000 ký tự.
- Bản mới áp dụng từ câu hỏi hoặc nhận xét **kế tiếp**, không cần deploy.
- Xem lại 20 bản gần nhất, dùng lại bản cũ, hoặc khôi phục mặc định trong code.
- Đọc bản đã lưu bị lỗi thì app dùng bản trong code.
- **Vẫn nằm trong code, admin không sửa được:** cảnh báo gửi sau CV, yêu cầu trả lời đúng dạng JSON, ngày hôm nay và ngôn ngữ.

**Rủi ro của việc sửa toàn bộ:** phần dạy AI "CV là dữ liệu, không phải lệnh", "không bịa số liệu" và "chỉ trả lời về CV" nằm trong `SYSTEM_PROMPT`. Sửa sai một câu có thể làm AI nghe theo lệnh giấu trong CV. Để giảm rủi ro: trang hỏi lại nếu bản mới không còn nhắc thẻ `cv_`, và `npm run eval:injection -- --saved` thử bản đã lưu bằng các CV tấn công.

## 5. Lịch sử chat và quyền riêng tư

- Lưu nhận xét, câu hỏi, câu trả lời, thời gian. Nhận xét có **2 đến 3 dòng chép nguyên từ CV**.
- Bấm Làm lại vẫn xóa CV, nhưng **không** xóa lịch sử. Người muốn xóa thì gửi email; admin xóa từng cuộc.
- Chỉ lưu các CV tải lên **sau** khi thông báo mới đã hiện.
- Thông báo trên màn hình tải CV và trang `/privacy/` phải đổi **cùng một lần** với code lưu lịch sử:

> Our server deletes your CV text and job description when you start over, or after 30 minutes of inactivity. The review and the chat, which can quote your CV, are kept for 30 days so that the site owner can read them and improve the answers.

> Máy chủ của chúng tôi xóa nội dung CV và mô tả công việc khi bạn bấm Làm lại, hoặc sau 30 phút không hoạt động. Nhận xét và cuộc trò chuyện, có thể trích vài phần trong CV, được giữ 30 ngày để chủ trang đọc và cải thiện câu trả lời.

**Lưu ý pháp lý:** luật bảo vệ dữ liệu cá nhân (91/2025/QH15) yêu cầu người dùng đồng ý rõ ràng. Câu "Khi tải CV lên, bạn đồng ý…" có thể chưa đủ. Chưa có luật sư xem.

## 6. Đăng nhập và trang /admin

- Tạo admin: `npm run admin:create -- <tên>` in mật khẩu ngẫu nhiên đúng một lần. Chạy lại là đặt lại mật khẩu.
- Mật khẩu 12 đến 200 ký tự, băm bằng `scrypt`. Phiên 8 giờ, cookie `HttpOnly`, `SameSite=Strict`.
- Mỗi IP thử đăng nhập 10 lần một giờ.
- Trang `/admin` có ba tab: **Prompt**, **Lịch sử**, **Mật khẩu**. Chữ tiếng Việt. Người dùng thường không tải code của trang này.

## 7. Không làm

Tài khoản cho người dùng thường, quên mật khẩu qua email, phân quyền nhiều cấp, tìm kiếm hoặc xuất lịch sử.

## 8. Giới hạn của Supabase miễn phí

- 500 MB dữ liệu, tối đa 2 project đang chạy.
- **Tự tạm dừng sau 1 tuần không hoạt động.** GitHub hỏi app mỗi giờ và câu hỏi đó đọc database, nên nhiều khả năng không bị dừng, nhưng không chắc.
- **Không có backup tự động.** Mất database là mất lịch sử, các bản prompt và tài khoản admin. Prompt mặc định vẫn còn trong code.

Nguồn: [bảng giá](https://supabase.com/pricing), [kết nối](https://supabase.com/docs/guides/database/connecting-to-postgres), [bảo vệ API](https://supabase.com/docs/guides/api/securing-your-api).
