# ADR-0009: SEO Trang Công Cụ Theo Định Dạng Và i18n Vi/En

- Trạng thái: Đề xuất — chờ Walter chốt ở quyết định thị trường/ngôn ngữ
- Ngày: 2026-12-17

## Bối cảnh

Nhu cầu diff đến từ tìm kiếm theo việc cụ thể, không phải từ thương hiệu:
người dùng gõ "json diff", "so sánh hai file Excel" rồi dùng công cụ đầu
tiên mở nhanh và không bắt đăng ký. Đối thủ lớn chiếm từ khoá tiếng Anh
chung; khoảng trống là từ khoá tiếng Việt, nhu cầu Việt Nam (hợp đồng, bảng
kê, ignore dấu) và cam kết privacy kiểm chứng được. Thứ tự thị trường
vi trước hay en song song là quyết định của Walter, kéo theo nội dung và
thanh toán về sau.

## Quyết định

- Một trang đích prerender cho mỗi cặp định dạng/công cụ và nhu cầu thật,
  công cụ đặt sẵn đúng chế độ, kèm hướng dẫn từng bước và giới hạn nói thẳng.
- Không tường đăng nhập, không trang rỗng giữ chỗ, không nhân bản trang chỉ
  đổi từ khoá; trang chỉ xuất bản khi tính năng dùng được thật.
- URL riêng theo ngôn ngữ vi/en, hreflang hai chiều, nội dung viết gốc theo
  nhu cầu tìm kiếm từng ngôn ngữ, không dịch máy hàng loạt.
- Tốc độ tải và bundle nhẹ là điều kiện SEO, phối hợp ADR-0002 và ADR-0004;
  nội dung privacy kiểm chứng được là trang trụ cột liên kết từ mọi trang
  công cụ.
- Đo lường theo trang ở mức tổng hợp không nội dung để cải tiến vòng lặp;
  không mua liên kết, không mạng lưới trang vệ tinh.

## Hệ quả

- Kênh tăng trưởng chính rõ ràng và rẻ, khớp hành vi người dùng công cụ.
- Phụ thuộc Google là rủi ro lớn đã ghi trong sổ rủi ro; cần kênh quay lại
  PWA/share/desktop/cộng đồng để giảm phụ thuộc.
- Sản xuất nội dung chất lượng theo từng định dạng tốn công biên tập thật,
  không tự động hoá hàng loạt được mà không thành thin content.
- Đổi tên sản phẩm sau khi đầu tư SEO sẽ tốn công chuyển hướng; chốt tên
  trước khi mở rộng nội dung lớn.

## Phương án đã xét

- Một trang công cụ duy nhất cho mọi định dạng: gọn nhưng không khớp ý định
  tìm kiếm cụ thể, thua đối thủ có trang theo định dạng.
- Chỉ tiếng Anh đánh thị trường toàn cầu: lưu lượng lớn nhưng cạnh tranh
  trực diện đối thủ mạnh và bỏ khoảng trống Việt hoá.
- Quảng cáo trả phí thay SEO: tốn tiền liên tục, script quảng cáo xung đột
  cam kết privacy trên trang công cụ.
