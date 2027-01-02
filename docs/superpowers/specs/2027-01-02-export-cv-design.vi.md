# Export CV: thiết kế

Ngày: 2027-01-02. Trạng thái: đã duyệt.

## Mục đích

Người dùng đọc nhận xét xong vẫn phải tự mở CV cũ ra sửa. Tính năng này cho họ tải về một CV PDF đã được cải
thiện, trình bày theo mẫu LaTeX mà chủ dự án đưa.

## Người dùng thấy gì

1. Dưới phần nhận xét có nút **Export CV**. Bấm vào thì AI viết lại CV.
2. Bản xem trước hiện ra, trình bày giống mẫu. Bấm vào một dòng để sửa hoặc xóa.
3. Câu AI đã sửa được đánh dấu. Mở dòng đó ra thì thấy câu cũ và nút **Dùng câu cũ**.
4. Chỗ thiếu số liệu là `[X%]`, tô vàng. Còn chỗ như vậy thì nút **Export PDF** mở đúng dòng đó, chưa xuất.
5. Bấm **Export PDF**: file tải về luôn, không có hộp thoại in.

Nút "Tải về dạng Markdown" đổi tên thành "Tải nhận xét" để không nhầm với Export CV.

## Mẫu PDF

Một cột, khổ A4, không ảnh. Các số đo lấy từ file LaTeX (1 pt của LaTeX = 72/72.27 pt của PDF):

| Phần | Cỡ chữ / khoảng cách dòng | Kiểu |
| --- | --- | --- |
| Lề | trái, phải 0.67in; trên 0.61in; dưới 0.55in | |
| Họ tên | 20 / 23 | đậm, giữa |
| Vị trí | 10.7 / 12 | đậm, giữa |
| Liên hệ | 8.55 / 10.5 | giữa, cách nhau bằng dấu gạch đứng, link gạch chân |
| Tên mục | 10.3 / 12 | đậm, cách trên 9; đường kẻ 0.35 bên dưới |
| Nội dung | 10 / 12.6 | canh đều hai bên |
| Tên dự án, công ty | 10.1 / 12 | đậm, ngày tháng 8.8 đậm bên phải |
| Vai trò, công nghệ, link | 8.8 / 11.1 | vai trò in nghiêng |
| Gạch đầu dòng | 10 / 12.6 | thụt 11, cách nhau 2.5, từ khóa đậm |

- Thứ tự mục: giới thiệu, học vấn, kỹ năng, kinh nghiệm, dự án, rồi các mục khác của CV. Kinh nghiệm dùng kiểu của dự án.
- Tên mục và nội dung giữ ngôn ngữ của CV gốc.
- CV dài thì sang trang 2. Không tự thu nhỏ chữ. Một gạch đầu dòng không bị cắt ngang hai trang.
- Không tự ngắt từ ở cuối dòng, để phần mềm tuyển dụng đọc đúng chữ.

**Font:** mẫu dùng Latin Modern Roman. App dùng CMU Serif, cùng gốc Computer Modern, vì có sẵn trên npm (gói
`computer-modern`, giấy phép OFL).

## Đã thử (2027-01-02, CV bịa)

- Thư viện `@react-pdf/renderer` chạy được trong trình duyệt, khoảng 0,1 giây cho một CV một trang trên máy Mac.
- Font có đủ chữ tiếng Việt. Chữ trong PDF chọn và copy được.
- So với PDF do LaTeX thật tạo ra từ cùng nội dung: bố cục giống nhau, sai lệch vài pt, được chỉnh khi làm.
- AI viết lại cả CV, mỗi trường hợp một lần: Gemma 13 giây với CV thường (49 neuron), 21 giây với CV dài (134 neuron).
  Giới hạn 60 giây hiện có là đủ.
- Llama trả về JSON nhiều tầng bị hỏng cả hai lần. Vì vậy AI trả về chữ theo dòng, không phải JSON.

## Các cách đã cân nhắc

| Cách | Được | Mất |
| --- | --- | --- |
| **Tạo PDF trong trình duyệt (đã chọn)** | Tải về luôn, không tốn server, không gửi CV cho thêm ai | Tải thêm thư viện và font |
| Chức năng in của trình duyệt | Ít code nhất | Hộp thoại in, khó dùng trên điện thoại |
| Dịch vụ LaTeX | Giống mẫu tuyệt đối | Gửi CV cho bên thứ ba, chậm (6 giây với texlive.net), phụ thuộc dịch vụ |
| Thêm tab LaTeX cạnh bản xem trước | Người rành LaTeX lấy được code | Đa số người dùng không cần. Chủ dự án đã quyết định bỏ |

## Cách hoạt động

1. **Đọc link.** Hiện app chỉ đọc chữ, nên địa chỉ nằm sau chữ "GitHub" bị mất. Khi đọc PDF, app lấy thêm các link và
   ghép vào đúng chữ theo vị trí trên trang.
2. **Viết lại.** `POST /api/cv-draft` gửi CV, danh sách link, nhận xét và mô tả công việc (nếu có) cho AI, nhận về chữ
   theo dòng (`# tên`, `## mục`, `### dự án || ngày`, `- gạch đầu dòng`). CV vẫn là dữ liệu không tin cậy, dùng cùng cách
   bọc thẻ.
3. **Kiểm tra bằng code, không chỉ dặn AI:**
   - AI chỉ được viết số thứ tự của link (`link:3`), nên không bịa được địa chỉ;
   - số nào không có trong CV gốc bị đổi thành `[X]` hoặc `[X%]`, người dùng phải tự điền;
   - code tự so với CV gốc để biết câu nào đã bị sửa và câu cũ là câu nào.
4. **Lưu.** Bản nháp nằm trong phiên và bị xóa cùng CV (Start over, hoặc 30 phút không dùng). Nó không vào lịch sử 30 ngày.
   Bấm Export CV lần nữa thì dùng lại bản nháp, không gọi AI.
5. **Sửa và xuất** chạy hoàn toàn trong trình duyệt, không gửi gì lên server.

Tải lại trang thì mất phần người dùng tự sửa, nên trình duyệt hỏi trước khi rời trang.

## Giới hạn và lỗi

- CV bị cắt ở 12.000 ký tự: không cho export và nói lý do.
- File bị cảnh báo không phải CV: chỉ export được sau khi người dùng đã chọn nhận xét.
- Một lần tạo bản nháp tính là một lượt gọi AI trong các giới hạn hiện có, và dùng chung quota mỗi ngày.
- AI lỗi hoặc hết quota: báo lỗi tại chỗ, như phần nhận xét.

## Trang quyền riêng tư

Thêm, bằng cả hai ngôn ngữ: bản nháp CV được lưu và xóa cùng CV; file PDF được tạo trong trình duyệt và không gửi đi đâu.

## Chưa làm trong bản đầu

Nhiều mẫu, file Word, file LaTeX, ảnh, giữ thiết kế gốc, thêm mục mới, lưu phần người dùng sửa sau khi tải lại trang.

## Kiểm tra

- Unit: đọc câu trả lời theo dòng, số và link lạ, tìm câu cũ, ghép link theo vị trí, `[X%]` chặn việc xuất.
- Trình duyệt: tạo nháp, sửa, dùng câu cũ, tải PDF, đọc lại chữ trong PDF; màn hình rộng từ 320 đến 1440 px.
- AI thật: chạy lại `npm run eval:injection` cho prompt mới, chỉ với CV giả.
