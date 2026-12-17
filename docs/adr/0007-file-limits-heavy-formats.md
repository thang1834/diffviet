# ADR-0007: Giới Hạn File Theo Gói Và Định Dạng Nặng Client-Side

- Trạng thái: Đề xuất — chờ Walter chốt ở quyết định giá/giới hạn gói
- Ngày: 2026-12-17

## Bối cảnh

Định dạng nặng (Excel, PDF, DOCX/PPTX, ảnh lớn, thư mục) là nơi đối thủ
thu tiền và cũng là nơi trình duyệt dễ hết bộ nhớ nhất. Đối thủ web giới
hạn Word/PowerPoint khoảng 10 MB và upload để convert; desktop của họ xử lý
file lớn tại máy. DiffViet cam kết client-side kể cả định dạng nặng nên
trần kỹ thuật phải rõ, và trần theo gói là đòn bẩy doanh thu chính cùng
share/team/API. Giá và giới hạn gói hiện là giả định chưa chốt.

## Quyết định

- Mọi định dạng parse và diff client-side trong worker: PDF bằng pdf.js,
  Excel bằng SheetJS CE từ nguồn chính thức, CSV bằng PapaParse, ảnh bằng
  pixelmatch, DOCX/PPTX trích xuất phía client; không upload convert.
- Trần kỹ thuật theo tầng, số cụ thể là giả định chờ benchmark: text đầy đủ
  tới khoảng 5 MB, cảnh báo và chế độ thô tới 20 MB; Excel/PDF/ảnh có trần
  riêng theo cell/trang/pixel trong docs định dạng nhập/xuất.
- Trần theo gói tách khỏi trần kỹ thuật: cấu hình gói quyết định người dùng
  được dùng tới đâu, engine chỉ biết giới hạn được truyền vào. Đổi bảng giá
  không sửa engine.
- Vượt trần thì từ chối trước khi parse nặng, nêu rõ trần và gợi ý chia nhỏ
  hoặc desktop GĐ5; không treo tab rồi mới báo lỗi.
- Chống file độc hại là một phần của giới hạn: trần giải nén zip bomb, trần
  trang PDF/cell Excel/node JSON, deadline parser và regex người dùng.

## Hệ quả

- Cam kết privacy giữ được ở mọi định dạng, chi phí server không tăng theo
  kích thước file người dùng so sánh.
- File cực lớn trên web bị giới hạn thật; desktop Tauri GĐ5 là câu trả lời
  chính thức, không phải upload lên server.
- Parser client-side cho DOCX/PPTX/Excel kém giàu hơn bộ chuyển đổi server
  của đối thủ ở định dạng phức tạp; phải nêu rõ giới hạn so theo text/cell
  trích xuất trong giao diện và trang SEO.
- Giấy phép parser phải rà kỹ: chỉ permissive, SheetJS CE không dùng tính
  năng Pro, tránh PyMuPDF/MuPDF AGPL.

## Phương án đã xét

- Upload định dạng nặng lên server convert như đối thủ: giàu tính năng hơn
  nhưng phá ADR-0001 và tốn chi phí theo file.
- Không giới hạn file trên web: nghe hào phóng nhưng treo tab/hết bộ nhớ là
  trải nghiệm tệ và không còn đòn bẩy gói trả phí.
- Chỉ hỗ trợ định dạng nặng trên desktop: giữ web nhẹ nhưng mất nhu cầu
  so Excel/PDF trên web, là nhóm từ khoá SEO quan trọng.
