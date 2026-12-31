# Admin hai thứ tiếng, gom chat theo trình duyệt, cảnh báo file không giống CV

Ngày 2026-12-31.

## Chủ trang muốn gì

1. Trang `/admin` đổi được tiếng Anh và tiếng Việt.
2. Admin thấy các cuộc chat gom theo từng người.
3. Upload một file đọc được chữ nhưng không phải CV (hợp đồng lao động, giấy tờ linh tinh) thì app
   phải nhận ra.

## Đã chốt với chủ trang

- Gom theo **mã ngẫu nhiên của trình duyệt**, không lưu địa chỉ IP.
- Kiểm tra ở **backend**, chỉ **cảnh báo**, người dùng tự chọn đi tiếp hay không.

## Thiết kế

### 1. Hai thứ tiếng

- Trang admin dùng lại menu cờ và lựa chọn ngôn ngữ đã lưu của trang chính.
- Chưa chọn gì thì là tiếng Việt, như hiện nay.
- Chữ của admin nằm riêng trong `frontend/src/admin/text.ts`, hai tiếng phải đủ như nhau.

### 2. Gom theo trình duyệt

- Cookie `visitor_id`: mã ngẫu nhiên, sống 30 ngày, HttpOnly, chỉ gửi tới `/api/cv`.
- Chỉ đặt khi trang đã hiện lời báo mới (header `X-Privacy-Notice: history-visitor`). Tab mở từ
  trước vẫn lưu lịch sử như cũ nhưng không bị gom.
- Database chỉ lưu bản băm của mã: cột mới `app.conversations.visitor`. Chạy `db:migrate` **trước**
  khi đưa code lên; cột mới không làm hỏng code cũ.
- `GET /api/admin/conversations` trả về các nhóm, nhóm mới hoạt động ở trên, 20 nhóm một trang.
  Cuộc chat cũ không có mã thì đứng riêng.
- Trang riêng tư và lời báo ở trang upload nói rõ: thêm cookie này, để làm gì, bao lâu.

### 3. Cảnh báo không giống CV

- Hàm `looksLikeCv(text)`: không gọi AI, không tốn lượt.
  - Giống CV khi thấy tiêu đề của ít nhất **2 nhóm mục** (giới thiệu, kinh nghiệm, học vấn, kỹ năng,
    dự án, khác), tiếng Anh hoặc tiếng Việt, có dấu hay không.
  - Không giống CV khi có ít nhất **2 dấu hiệu của giấy tờ khác** (hợp đồng, tin tuyển dụng).
- Upload trả thêm `looksLikeCv`. Sai thì trang dừng lại **trước khi chấm**, hiện cảnh báo và hai nút:
  "Vẫn chấm" và "Chọn file khác". Tải lại trang vẫn thấy cảnh báo.
- Vì chỉ cảnh báo nên đoán sai không chặn ai. Muốn chính xác hơn thì sau này hỏi thêm AI.

## Không làm

- Không lưu IP, không đặt tên cho người dùng, không xóa cả nhóm một lần.

## Việc phải làm

1. `looksLikeCv` + route upload + session + màn cảnh báo.
2. Cookie, cột `visitor`, API gom nhóm, giao diện nhóm, chữ riêng tư.
3. Chữ admin hai tiếng + menu cờ.
4. Chụp ảnh cho chủ trang duyệt, rồi migrate, mở PR, đưa lên, thử trên app thật.
