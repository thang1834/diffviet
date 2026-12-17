# Quy tắc kiểm tra dữ liệu (validation) — DiffViet (tên tạm)

> Áp dụng chủ yếu phía client (MVP GĐ0–GĐ2 gần như không có backend);
> từ GĐ3 backend kiểm tra lại mọi dữ liệu nhận qua API/share. Mọi giới hạn
> theo gói dưới đây là **giả định chưa chốt**, chờ Walter chốt ở
> [giá và gói](../01-product/pricing-and-packages.md) và
> [ADR-0007](../adr/0007-file-limits-heavy-formats.md). Tên DiffViet là tên tạm.

## 1. Nguyên tắc chung

1. Kiểm tra sớm, tại chỗ, bằng tiếng Việt: lỗi gắn với pane/trường gây lỗi,
   nêu nguyên nhân và cách xử lý, không xoá dữ liệu người dùng đã nhập.
2. Phân biệt **giới hạn kỹ thuật** (bảo vệ trình duyệt khỏi treo/hết bộ nhớ,
   áp dụng mọi gói) và **giới hạn gói** (giả định chưa chốt, chỉ áp dụng
   khi đã chốt giá/gói). Không dùng giới hạn gói để chặn tính năng lõi
   text diff của khách chưa đăng nhập.
3. Kiểm tra theo thứ tự rẻ trước đắt sau: kích thước → đuôi file/định dạng
   thật (magic bytes) → encoding → cấu trúc (JSON/XML) → trần giải nén.
4. File vượt trần không bị cắt lặng lẽ: báo rõ, đề xuất chế độ rút gọn
   hoặc desktop Tauri (GĐ5), để người dùng quyết định.
5. Mọi trần đều có test biên (đúng trần, trần + 1) trong
   [kế hoạch kiểm thử](../05-quality-process/test-plan.md).

## 2. Giới hạn kích thước theo định dạng (giả định)

Số dưới đây là mốc thiết kế ban đầu để benchmark, **chưa chốt**; chốt lại
bằng đo trên máy thật theo [engine và thuật toán](../03-backend-data/diff-engine-and-algorithms.md).

| Định dạng | Đầy đủ tính năng | Chế độ rút gọn | Từ chối trên web |
|---|---|---|---|
| Text/code dán hoặc file | ≤ 2 MB/phía | 2–20 MB: chỉ diff dòng, tắt tinh chỉnh ký tự | > 50 MB |
| JSON/YAML | ≤ 5 MB, ≤ 200.000 nút | 5–20 MB: cây ảo hoá, tắt phát hiện di chuyển mảng | > 20 MB |
| CSV/TSV | ≤ 20 MB, ≤ 500.000 hàng | Lọc chỉ hàng đổi, phân trang | > 50 MB |
| Excel XLSX/XLS/ODS | ≤ 20 MB, ≤ 1.000.000 ô có dữ liệu | Chọn sheet, chỉ hiện hàng đổi | > 50 MB |
| PDF | ≤ 50 MB, ≤ 200 trang | Xử lý từng trang, diff text trước ảnh trang | > 100 MB |
| Ảnh JPG/PNG/WebP/GIF | ≤ 25 MB, ≤ 50 megapixel | Thu nhỏ để tính % lệch, diff theo tile khi phóng | > 100 megapixel |
| DOCX/PPTX | ≤ 20 MB | Chỉ trích text/cấu trúc, bỏ ảnh nhúng lớn | > 50 MB |
| Thư mục/zip | ≤ 2.000 file, ≤ 100 MB tổng | Chỉ so cây + hash, mở diff từng file | Vượt trần giải nén ở mục 4 |

Giới hạn gói (guest/free/pro/team) nếu áp dụng sẽ là tập con của trần kỹ
thuật trên — **giả định chưa chốt**, không ghi số gói vào giao diện cho tới
khi chốt. API/team thuộc giai đoạn sau, quota API xem
[chống lạm dụng](../04-security-privacy/abuse-and-rate-limiting.md).

## 3. Loại file và định dạng thật

- Nhận diện bằng magic bytes + cấu trúc, không tin đuôi file hay MIME do
  trình duyệt khai. Đuôi và nội dung lệch nhau: cảnh báo, cho người dùng
  chọn cách hiểu, không tự đoán lặng lẽ.
- Text/code: mọi đuôi text phổ biến; file nhị phân dán vào luồng text phải
  bị chặn kèm gợi ý chuyển sang luồng file/ảnh/thư mục tương ứng.
- Định dạng cũ nhị phân DOC/PPT/XLS: chỉ hỗ trợ mức parser client-side đọc
  được; không đọc được thì báo rõ và gợi ý chuyển sang DOCX/PPTX/XLSX,
  **không** gửi lên máy chủ để chuyển đổi (cam kết client-side).
- File có mật khẩu (PDF/Office/zip): yêu cầu mật khẩu tại chỗ, dùng trong
  bộ nhớ phiên, không lưu, không gửi đi; sai mật khẩu báo lỗi chung chung.
- Tên file hiển thị phải escape, cắt ngắn có dấu `…`, giữ đuôi file; tên
  file không bao giờ được dùng làm đường dẫn ghi đĩa trên web.

## 4. Trần giải nén và cấu trúc lồng nhau

- XLSX/DOCX/PPTX/zip là kho nén: trần tổng kích thước sau giải nén
  (giả định 200 MB), trần tỉ lệ nén (giả định 100:1), trần số mục
  (giả định 10.000), cấm mục lồng kho nén đệ quy quá 2 cấp.
- XML trong Office/JSON/YAML: tắt thực thể ngoài (XXE), trần độ sâu lồng
  (giả định 200 cấp JSON/YAML), trần số khoá/neo (anchor) chống bùng nổ
  bộ nhớ kiểu "billion laughs".
- Vượt trần: dừng parse trong worker, báo lỗi tiếng Việt, không treo tab.
  Chi tiết đe doạ: [quy tắc bảo mật](../04-security-privacy/security-rules.md).

## 5. Encoding và ký tự

- Ưu tiên UTF-8; nhận diện BOM UTF-8/UTF-16 LE/BE; thử Windows-1258 và
  TCVN3 cho file tiếng Việt cũ khi UTF-8 không hợp lệ, luôn cho chọn tay.
- Chuẩn hoá Unicode NFC khi so; giữ nguyên bản gốc khi xuất/merge.
- Line ending CRLF/LF/CR nhận diện từng phía, tuỳ chọn bỏ qua khác biệt
  line ending mặc định bật, hiển thị khi hai phía khác nhau.
- Ký tự điều khiển/NUL trong text: cảnh báo file có thể là nhị phân.
- Regex quy tắc bỏ qua tuỳ chỉnh: kiểm tra cú pháp, trần độ dài mẫu
  (giả định 500 ký tự), chạy trong worker có deadline chống ReDoS; mẫu
  lỗi báo vị trí lỗi, không làm hỏng kết quả diff hiện tại.

## 6. Validation biểu mẫu và share (từ GĐ3)

| Trường | Quy tắc |
|---|---|
| Email | Định dạng hợp lệ, chuẩn hoá chữ thường, tối đa 254 ký tự |
| Mật khẩu | Tối thiểu 10 ký tự, không trùng email, kiểm tra danh sách mật khẩu lộ phổ biến phía client khi khả thi |
| Tên hiển thị/team | 1–80 ký tự, escape khi hiển thị |
| Thời hạn share | Chọn trong danh sách cho phép; mặc định ngắn (giả định 7 ngày, chưa chốt) |
| Mật khẩu share | Tuỳ chọn; tối thiểu 8 ký tự nếu đặt |
| API key (GĐ4) | Chỉ hiển thị một lần khi tạo, đặt tên bắt buộc, thu hồi được |

Backend kiểm tra lại toàn bộ, trả mã lỗi theo
[mã lỗi API](../03-backend-data/api-error-codes.md); frontend dịch mã lỗi
thành thông báo tiếng Việt, không hiển thị thông điệp kỹ thuật thô.

## 7. Thông báo lỗi tiếng Việt mẫu

- "File vượt quá 20 MB nên trình duyệt có thể bị treo. Bạn có thể so ở chế
  độ rút gọn hoặc dùng bản desktop."
- "Không đọc được file này như Excel. File có thể đã hỏng hoặc không đúng
  định dạng .xlsx."
- "Nội dung không phải JSON hợp lệ (dòng 12, cột 5). Kiểm tra dấu phẩy và
  ngoặc rồi thử lại."
- "Hai ảnh khác kích thước (1920×1080 và 1280×720). DiffViet sẽ căn theo
  góc trên-trái và đánh dấu vùng thừa."
- "File được bảo vệ bằng mật khẩu. Nhập mật khẩu để mở ngay trên máy của
  bạn — mật khẩu không được gửi đi."
- "Mẫu bỏ qua không hợp lệ. Kiểm tra lại biểu thức chính quy."

Thông báo không chứa nội dung file, tên file đầy đủ trong log/analytics,
hay chi tiết đường dẫn hệ thống.

## 8. Đồng bộ khi thay đổi quy tắc

Thay đổi trần/định dạng phải cập nhật đồng thời file này,
[định dạng nhập/xuất](../03-backend-data/import-export-formats.md), trang
công cụ liên quan và test biên; giới hạn gói chỉ đổi sau khi Walter chốt
ở [giá và gói](../01-product/pricing-and-packages.md).
