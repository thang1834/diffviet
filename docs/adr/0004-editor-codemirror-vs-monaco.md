# ADR-0004: Editor — CodeMirror 6 So Với Monaco

- Trạng thái: Đã chấp nhận (triển khai #19, 2026-12-17)
- Ngày: 2026-12-17

## Bối cảnh

Chế độ sửa trực tiếp (sửa hai phía, diff tự tính lại, merge từng thay đổi)
là khác biệt thật so với công cụ một lượt, nhưng editor là thành phần nặng
nhất trên trang công cụ SEO. Monaco (MIT) có DiffEditor sẵn, side-by-side/
inline, thuật toán advanced, giới hạn tính toán mặc định; đổi lại bundle
rất nặng, cần worker riêng, client-only, trải nghiệm mobile yếu. CodeMirror
6 `@codemirror/merge` (MIT) modular, nhẹ hơn nhiều, có MergeView split/
unified và accept/reject từng chunk, hợp Nuxt/Vue; đổi lại tính năng ngôn
ngữ (IntelliSense) kém Monaco và phải tự ghép nhiều mảnh.

## Quyết định

- Chọn CodeMirror 6 làm editor sửa trực tiếp mặc định, nạp lazy chỉ khi
  người dùng bật chế độ sửa; chế độ xem diff tĩnh tự render hunk bằng Vue +
  virtual scroll, không cần editor.
- Chỉ xét lại Monaco khi có nhu cầu đã chứng minh: language service thật
  (gợi ý code, chẩn đoán lỗi) trở thành tính năng được duyệt, hoặc
  CodeMirror không đáp ứng được merge/file lớn sau benchmark.
- Tiêu chí benchmark trước khi chốt cuối ở GĐ1: kích thước bundle gzip nạp
  thêm, thời gian mở editor trên máy yếu/mobile, độ mượt gõ và diff lại với
  file 1 MB, chất lượng merge từng chunk, khả năng tiếp cận bàn phím.
- Dù chọn editor nào, diff engine vẫn là module riêng trong worker; editor
  chỉ hiển thị và nhận thao tác merge, không tự tính diff theo cách riêng
  gây lệch kết quả với chế độ xem.

## Hệ quả

- Trang công cụ nhẹ, LCP tốt cho SEO, mobile dùng được; chi phí tích hợp
  vừa phải với hệ Vue/Nuxt.
- Không có IntelliSense kiểu VS Code; người dùng code chuyên sâu có thể
  thấy thiếu, nhưng đó không phải nhu cầu cốt lõi của diff tool.
- Tự render chế độ xem cho kiểm soát fold/điều hướng/theme/a11y, đổi lại
  phải tự kiểm thử kỹ virtual scroll với file 100.000 dòng.

## Phương án đã xét

- Monaco ngay từ đầu: DiffEditor mạnh nhưng bundle nặng phá ngân sách trang
  SEO, mobile yếu, quá khổ nếu phần lớn người dùng chỉ xem diff.
- Cả hai editor tuỳ chọn: nhân đôi chi phí tích hợp/kiểm thử, người dùng
  không cần hai trải nghiệm sửa khác nhau.
- Không editor, chỉ textarea + diff một lượt: nhẹ nhất nhưng mất sửa trực
  tiếp và merge, là điểm yếu của công cụ miễn phí hiện tại.

## Cập nhật triển khai (2026-12-17)

CodeMirror 6 MergeView đã tích hợp lazy-load sau toggle trong
`DiffTool.vue` (chunk đo thật 96.846 B gzip, không nằm trong bundle
đầu; chi tiết và bằng chứng E2E ở
[đánh giá CodeMirror](../03-backend-data/codemirror-evaluation.md)).
Benchmark còn thiếu: thời gian mở editor trên máy yếu/mobile và file
1 MB — theo dõi riêng, không chặn tính năng vì ngân sách bundle và
merge từng chunk đã đạt.
