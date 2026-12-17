# Tiêu chí nghiệm thu MVP — DiffViet (tên tạm)

> Phiên bản khởi tạo 1.0.0. MVP = GĐ0 (nền tảng, tính năng 1–10) + GĐ1
> (diff text/code, tính năng 11–26) trong
> [feature-catalog.md](feature-catalog.md). Giá/giới hạn gói không thuộc MVP
> và mọi con số liên quan là giả định — chưa chốt.
> Liên quan: [yêu cầu](requirements.md) · [luồng người dùng](user-flows.md) ·
> [kế hoạch kiểm thử](../05-quality-process/test-plan.md) ·
> [test cases](../05-quality-process/test-cases.md) ·
> [yêu cầu phi chức năng](../05-quality-process/nonfunctional-requirements.md)

## 1. Định nghĩa MVP

MVP là bản web công khai đầu tiên mà một người dùng Việt Nam mở lên là so
sánh được hai đoạn text/file text-code đầy đủ tính năng, **không đăng nhập,
không tải nội dung lên máy chủ, không bị giới hạn lượt**, và xuất được kết
quả. MVP không có backend tài khoản/share/thanh toán (GĐ3), không có định
dạng nặng Excel/PDF/Word/ảnh/thư mục (GĐ2) trừ khi Walter chốt mở rộng phạm
vi — quyết định mở ghi ở mục 6.

Ba câu hỏi nghiệm thu tổng: (1) diff có đúng và nhanh không, (2) privacy có
kiểm chứng được không, (3) người dùng mới có tự dùng được bằng tiếng Việt
không cần hướng dẫn ngoài không.

## 2. Cổng quyết định (gates)

- **Tên/thương hiệu:** tên DiffViet là tên tạm; trước khi công khai phải
  kiểm tra GitHub/domain/tìm kiếm web và Walter chốt tên cuối (xem
  [competitor-analysis.md](competitor-analysis.md)).
- **Deploy production:** chỉ khi Walter đồng ý rõ ràng; nghiệm thu trên môi
  trường thử trước.
- **Cam kết privacy công khai:** nội dung trang privacy khớp
  [privacy-and-data-handling.md](privacy-and-data-handling.md) và đã qua
  kiểm chứng mạng ở mục 4.
- **Không xoá dữ liệu** người dùng/thử nghiệm ngoài quy trình đã chốt.

## 3. Tiêu chí nghiệm thu chức năng

Nhập liệu và so sánh:

- [ ] Dán text hai phía, kéo-thả file, chọn file đều tạo được diff; đổi chỗ,
      xoá một phía/cả hai, nạp ví dụ mẫu tiếng Việt hoạt động.
- [ ] Encoding UTF-8/UTF-16/Windows-1258 và CRLF/LF nhận diện đúng trên bộ
      file mẫu; đổi thủ công được; text tiếng Việt NFC/NFD so sánh đúng.
- [ ] Side-by-side cuộn đồng bộ và unified hiển thị nhất quán cùng một kết
      quả; độ chính xác dòng/từ/ký tự chuyển qua lại không cần so lại và
      không đổi kết luận thêm/xoá.
- [ ] Ignore whitespace, case, dấu tiếng Việt, dòng trống cho kết quả đúng
      trên ca kiểm thử có đáp án; custom ignore rules (chuỗi/regex) áp dụng
      và báo lỗi regex không hợp lệ rõ ràng.
- [ ] Syntax highlight đúng cho các ngôn ngữ cam kết ở GĐ1, không làm sai
      nội dung hiển thị (ký tự đặc biệt, HTML trong text phải escape).
- [ ] Gập dòng không đổi, line-wrap, thống kê thêm/xoá/sửa và tỉ lệ giống
      nhau khớp kết quả diff.
- [ ] Nhảy thay đổi trước/sau bằng nút và phím tắt tới đúng hunk; mục lục
      thay đổi hoạt động khi nhiều hunk.

Sửa, merge, xuất:

- [ ] Sửa trực tiếp hai phía thì diff tính lại đúng, không mất vị trí cuộn
      một cách khó chịu; hoàn tác merge hoạt động.
- [ ] Merge từng thay đổi và merge toàn bộ một chiều cho kết quả đúng trên
      ca kiểm thử; sao chép kết quả merge đúng nội dung.
- [ ] Tải unified patch áp dụng được bằng `git apply` trên repo mẫu; báo
      cáo HTML tự chứa mở offline đúng; PDF xuất ra đọc được, tiếng Việt có
      dấu không lỗi font.
- [ ] Lịch sử cục bộ lưu/nạp/xoá từng mục và xoá toàn bộ; cài đặt so sánh
      được nhớ sau khi tải lại trang.

Trải nghiệm và nội dung:

- [ ] Toàn bộ giao diện, thông báo lỗi, hướng dẫn bằng tiếng Việt; không sót
      chuỗi tiếng Anh ngoài thuật ngữ được chấp nhận trong
      [glossary.md](glossary.md).
- [ ] Trang công cụ prerender có nội dung hướng dẫn thật, mở trực tiếp từ
      tìm kiếm dùng được ngay không tường đăng nhập.
- [ ] PWA cài được; sau lần tải đầu, công cụ text dùng offline được.
- [ ] Responsive: dùng được trên điện thoại (xem diff, điều hướng thay đổi)
      và màn hình rộng; dark mode đọc rõ.
- [ ] Truy cập bàn phím: thao tác chính không cần chuột; trạng thái focus
      nhìn thấy; độ tương phản đạt mức ghi trong
      [ui-design-rules.md](../02-design-frontend/ui-design-rules.md).

## 4. Tiêu chí phi chức năng và privacy

- [ ] **Privacy kiểm chứng được:** chạy đủ loại diff của MVP trong khi ghi
      lại network; khẳng định không request nào chứa nội dung người dùng,
      tên file hay text dán; analytics chỉ chứa sự kiện không nội dung theo
      [analytics-events.md](../06-operations-customers/analytics-events.md).
- [ ] **Hiệu năng:** diff file mốc benchmark (kích thước chốt trong
      [nonfunctional-requirements.md](../05-quality-process/nonfunctional-requirements.md))
      hoàn thành trong ngưỡng đã ghi, giao diện không treo; file vượt trần
      bị từ chối/hạ cấp có thông báo rõ, huỷ được giữa chừng.
- [ ] **Độ đúng thuật toán:** bộ corpus diff mẫu (gồm tiếng Việt có dấu,
      dòng lặp, di chuyển khối, file rỗng, hai file giống hệt, hai file
      không dòng chung) cho kết quả khớp đáp án kỳ vọng; patch tạo ra áp
      dụng ngược lại đúng.
- [ ] **Bảo mật render:** text chứa HTML/script hiển thị dạng text, không
      thực thi; CSP áp dụng; không script bên thứ ba đọc editor.
- [ ] **Tốc độ tải trang công cụ:** đạt ngưỡng Core Web Vitals ghi trong
      yêu cầu phi chức năng trên kết nối di động mô phỏng; editor nặng
      lazy-load, không chặn lần diff đầu tiên.
- [ ] **CI xanh** trên commit nghiệm thu: lint, test, kiểm link docs; báo
      cáo nghiệm thu ghi rõ commit và môi trường.

## 5. Điều kiện không nghiệm thu (chặn phát hành)

- Bất kỳ request nào gửi nội dung người dùng lên máy chủ ngoài cam kết.
- Diff sai trên ca corpus cơ bản, hoặc patch xuất ra không áp dụng được.
- File kích thước thường dùng làm treo tab không huỷ được.
- XSS qua nội dung dán/file; script bên thứ ba đọc được nội dung editor.
- Giao diện còn chuỗi chưa Việt hoá ở luồng chính, hoặc trang công cụ bắt
  đăng nhập mới dùng được.
- Tên/thương hiệu chưa được Walter chốt mà đã công khai dưới tên đó.

## 6. Quyết định mở ảnh hưởng nghiệm thu

1. MVP chỉ text/code (GĐ1) hay gồm luôn JSON/CSV của GĐ2 — đổi danh sách
   kiểm tra ở mục 3 tương ứng.
2. Ngưỡng benchmark file lớn cụ thể và trần kích thước từng tầng
   ([ADR-0007](../adr/0007-file-limits-heavy-formats.md)).
3. Editor sửa trực tiếp chọn CodeMirror hay Monaco
   ([ADR-0004](../adr/0004-editor-codemirror-vs-monaco.md)) — nghiệm thu
   theo hành vi, không theo thư viện.
4. Tên cuối, domain, môi trường deploy production.
