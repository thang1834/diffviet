# Yêu cầu sản phẩm — DiffViet (tên tạm)

> Phiên bản khởi tạo 1.0.0. Tài liệu này mô tả yêu cầu chức năng theo giai
> đoạn và định dạng, truy vết tới [feature-catalog.md](feature-catalog.md)
> (74 tính năng: GĐ0 1–10, GĐ1 11–26, GĐ2 27–40, GĐ3 41–52, GĐ4 53–64,
> GĐ5 65–74; P0 35 / P1 26 / P2 13). Truy vết dùng **khoảng giai đoạn**, số
> tính năng lẻ chỉ do catalog quyết định. Giá/giới hạn gói nhắc ở đây là
> **giả định — chưa chốt** (xem [pricing-and-packages.md](pricing-and-packages.md)).
> Liên quan: [BRD](brd.md) · [luồng người dùng](user-flows.md) ·
> [tiêu chí nghiệm thu MVP](mvp-acceptance-criteria.md) ·
> [định dạng nhập/xuất](../03-backend-data/import-export-formats.md) ·
> [yêu cầu phi chức năng](../05-quality-process/nonfunctional-requirements.md)

## 1. Nguyên tắc xuyên suốt

1. **Privacy-first:** mọi so sánh chạy trên máy người dùng, kể cả
   DOCX/XLSX/PDF/ảnh. Nội dung chỉ rời máy khi người dùng chủ động tạo share
   link (mã hoá phía client) hoặc gọi API bằng API key của chính họ. Chi
   tiết: [privacy-and-data-handling.md](privacy-and-data-handling.md),
   [ADR-0001](../adr/0001-client-side-first.md).
2. **Không meter tính năng cốt lõi:** diff text đầy đủ dùng không giới hạn
   lượt ở mọi gói, kể cả không tài khoản.
3. **Việt hoá trước, i18n sẵn sàng:** chuỗi người dùng tiếng Việt, kiến trúc
   chuỗi cho phép thêm tiếng Anh; tuỳ chọn bỏ qua dấu tiếng Việt là tính
   năng lõi, không phải phụ.
4. **Không treo giao diện:** mọi tính toán nặng chạy trong Web Worker (web)
   hoặc thread riêng (desktop), có deadline, huỷ được, báo tiến trình.
5. **Clean-room:** không sao chép giao diện/nội dung/thương hiệu đối thủ;
   dependency chỉ permissive license (xem
   [research-references.md](research-references.md)).

## 2. GĐ0 — Nền tảng web (tính năng 1–10)

- Khung Nuxt 4 + Nuxt UI v4; trang công cụ và trang nội dung prerender cho
  SEO, editor chạy client-side; một trang đích cho mỗi công cụ/cặp định dạng
  chính ([ADR-0002](../adr/0002-nuxt4-prerender-seo.md),
  [ADR-0009](../adr/0009-seo-tool-pages-i18n.md),
  [seo-and-content-strategy.md](../06-operations-customers/seo-and-content-strategy.md)).
- Design system, dark mode, responsive từ điện thoại tới màn hình rộng;
  trạng thái rỗng/lỗi/file lớn có thiết kế riêng (xem
  [design-principles.md](../02-design-frontend/design-principles.md),
  [frontend-requirements.md](../02-design-frontend/frontend-requirements.md)).
- PWA cài được, dùng offline cho các công cụ đã tải
  ([ADR-0008](../adr/0008-pwa-tauri-desktop.md)).
- Analytics chỉ ghi sự kiện không chứa nội dung người dùng (xem
  [analytics-events.md](../06-operations-customers/analytics-events.md)).
- CI kiểm link docs, lint, test; không backend ở giai đoạn này (0–2
  endpoint health/version nếu có máy chủ tĩnh).
- Trang giới thiệu cam kết privacy và hướng dẫn sử dụng tiếng Việt.

## 3. GĐ1 — MVP diff text/code (tính năng 11–26)

Nhập liệu:

- Dán text trực tiếp vào hai phía; kéo-thả hoặc chọn file text/code/log;
  hai phía không cần cùng định dạng.
- Tự nhận diện encoding phổ biến (UTF-8, UTF-16, Windows-1258) và line
  ending (CRLF/LF), cho phép đổi thủ công; chuẩn hoá Unicode NFC/NFD khi so.
- Đổi chỗ hai phía, xoá một phía, xoá cả hai, nạp ví dụ mẫu tiếng Việt.

So sánh và hiển thị:

- Side-by-side (cuộn đồng bộ) và unified; độ chính xác theo dòng, từ, ký
  tự; chuyển chế độ không cần so lại từ đầu.
- Ignore: whitespace (đầu/cuối/toàn bộ), case, **dấu tiếng Việt**, dòng
  trống, và custom ignore rules (chuỗi/regex, ví dụ timestamp, build number,
  session ID).
- Syntax highlight cho ngôn ngữ phổ biến (JavaScript/TypeScript, Python,
  Java, Go, Rust, SQL, JSON, YAML, HTML/CSS…).
- Ẩn/gập dòng không đổi với ngữ cảnh tuỳ chọn; line-wrap toggle; thống kê
  dòng thêm/xoá/sửa và tỉ lệ giống nhau.
- Điều hướng khác biệt: nhảy tới thay đổi trước/sau bằng nút và phím tắt,
  mục lục thay đổi khi nhiều hunk.
- Phát hiện dòng di chuyển (moved lines) ở mức cơ bản.

Sửa và merge:

- Sửa trực tiếp hai phía, diff tự tính lại (editor lazy-load theo
  [ADR-0004](../adr/0004-editor-codemirror-vs-monaco.md)).
- Merge từng thay đổi sang phía còn lại, merge toàn bộ một chiều; hoàn tác
  (undo) cho thao tác merge.

Xuất và lịch sử:

- Sao chép kết quả đã merge; tải unified patch (áp dụng được bằng
  `git apply`), tải báo cáo HTML tự chứa và PDF.
- Lịch sử cục bộ trên thiết bị (không tài khoản), xoá từng mục hoặc toàn bộ;
  cài đặt so sánh được nhớ lại (profiles cục bộ cơ bản).
- Chia sẻ ở MVP không backend: xuất file báo cáo tự chứa; share link thuộc
  GĐ3.

Giới hạn file lớn theo tầng kích thước, chạy worker có huỷ/tiến trình — ngưỡng số chốt bằng benchmark trong
[nonfunctional-requirements.md](../05-quality-process/nonfunctional-requirements.md)
và [ADR-0007](../adr/0007-file-limits-heavy-formats.md).

## 4. GĐ2 — Định dạng và file (tính năng 27–40)

Tất cả xử lý client-side trong worker; không định dạng nào được lặng lẽ tải lên máy chủ để chuyển đổi.

- **JSON:** semantic diff theo cấu trúc (bỏ qua thứ tự key, tuỳ chọn sắp xếp
  key, phát hiện phần tử mảng di chuyển khi có khoá nhận diện), hiển thị cây
  thêm/xoá/sửa theo path; lỗi cú pháp báo vị trí rõ ràng.
- **YAML/XML/TOML:** parse về cấu trúc rồi diff tương tự JSON khi parse
  được; fallback diff text khi không parse được, nói rõ cho người dùng.
- **CSV/TSV:** diff theo hàng/cột, chọn khoá hàng, auto-detect delimiter,
  bỏ qua thứ tự hàng tuỳ chọn, lọc chỉ hàng đổi, xuất CSV kết quả.
- **Excel (XLSX/XLS/ODS):** chọn sheet hai phía, diff theo ô (giá trị và,
  khi đọc được, công thức), ẩn dòng/cột không đổi, chuẩn hoá ngày/số, xuất
  báo cáo; trần số ô hiển thị + lọc thay đổi.
- **PDF:** diff text theo trang và diff ảnh trang (slider/fade/highlight);
  PDF có mật khẩu hỏi mật khẩu tại máy, không gửi đi; PDF scan không có
  text layer thì chỉ diff ảnh trang và nói rõ giới hạn (OCR ngoài phạm vi
  giai đoạn này).
- **Word/PowerPoint (DOCX/PPTX):** trích xuất nội dung tại máy, diff theo
  đoạn/slide, phát hiện đoạn di chuyển, thay đổi định dạng cơ bản (đậm,
  nghiêng, cỡ chữ) khi trích xuất được, xuất báo cáo thay đổi. Đây là điểm
  khác biệt privacy chính so với đối thủ phải upload để convert.
- **Ảnh:** JPG/PNG/WebP/GIF; chế độ side-by-side, slider wipe, onion-skin,
  blink, highlight vùng lệch; tỉ lệ pixel lệch, danh sách vùng lệch; tự
  căn chỉnh kích thước (resize/pad) và nói rõ cách căn; so metadata EXIF cơ
  bản; xuất PNG kết quả.
- **Thư mục/zip:** so cây thư mục hai phía (thêm/xoá/đổi theo hash), mở diff
  từng file con; giới hạn số file/tổng dung lượng theo tầng.
- **Binary:** nhận diện file nhị phân, so theo hash/kích thước và hex view
  giới hạn thay vì diff text vô nghĩa.

Chi tiết định dạng, encoding, giới hạn:
[import-export-formats.md](../03-backend-data/import-export-formats.md),
[validation-rules.md](../02-design-frontend/validation-rules.md).

## 5. GĐ3 — Tài khoản và chia sẻ (tính năng 41–52)

Backend Rust Axum + PostgreSQL bắt đầu tại đây ([ADR-0006](../adr/0006-rust-axum-backend-phase3.md)); tổng đích API khoảng 42 endpoint trên toàn lộ trình, chi tiết
[api-specification.md](../03-backend-data/api-specification.md).

- Đăng ký/đăng nhập email + OAuth, đặt lại mật khẩu, hồ sơ và cài đặt đồng
  bộ; guest vẫn dùng đầy đủ diff tại máy không cần tài khoản.
- **Share link mã hoá phía client:** nội dung mã hoá trước khi gửi, khoá nằm
  trong fragment URL, máy chủ chỉ lưu blob mã hoá + metadata tối thiểu; hết
  hạn mặc định (thời hạn cụ thể giả định — chưa chốt), chọn thời hạn, mật
  khẩu tuỳ chọn, thu hồi link, giới hạn kích thước share
  ([ADR-0005](../adr/0005-share-link-encryption-expiry.md)).
- Lịch sử diff đồng bộ đa thiết bị (chỉ mục người dùng chủ động lưu), thư
  mục diff đã lưu, comment theo dòng trên share (comment cũng mã hoá cùng
  blob hoặc ghi rõ nếu không).
- Gói Pro và thanh toán (cổng thanh toán chờ Walter chốt thị trường);
  trạng thái gói, hoá đơn, huỷ gia hạn. Giá là giả định — chưa chốt.
- Chống lạm dụng: quota share, rate-limit, token entropy cao
  ([ADR-0010](../adr/0010-abuse-quota-rate-limit.md),
  [abuse-and-rate-limiting.md](../04-security-privacy/abuse-and-rate-limiting.md)).

## 6. GĐ4 — Pro/team/API (tính năng 53–64)

- Workspace team: mời thành viên, vai trò xem/sửa/quản trị rút gọn (xem
  [rbac-permission-matrix.md](../04-security-privacy/rbac-permission-matrix.md)),
  share trong team, profiles so sánh dùng chung.
- **API công khai + API key:** diff text/JSON/CSV/Excel/ảnh/PDF qua HTTPS,
  quota/credit theo gói (giả định — chưa chốt), webhook khi job xong, tài
  liệu API và mã lỗi ổn định
  ([api-error-codes.md](../03-backend-data/api-error-codes.md)). API là nơi
  duy nhất nội dung được xử lý phía máy chủ, và chỉ khi khách hàng chủ động
  gửi bằng key của họ — cam kết này phải ghi rõ trong tài liệu API.
- Merge 3 chiều (base/left/right) với giải quyết conflict từng hunk.
- Tích hợp Git/GitHub: so hai commit/branch/file trong repo được cấp quyền;
  SSO cho team lớn (mức độ chờ nhu cầu thật).

## 7. GĐ5 — Desktop và mở rộng (tính năng 65–74)

- **Desktop Tauri 2** Windows/macOS/Linux, offline hoàn toàn, dùng chung
  frontend; file lớn và thư mục thật trên đĩa, kéo-thả từ hệ điều hành,
  tích hợp mở bằng chuột phải (shell integration) theo từng nền tảng
  ([app-release-rules.md](../06-operations-customers/app-release-rules.md)).
- Lõi diff Rust `similar` native/WASM nếu benchmark GĐ1–GĐ2 chứng minh cần,
  dùng chung web/desktop/API.
- AI tóm tắt khác biệt (chỉ chạy khi người dùng bật và đồng ý gửi nội dung
  đã chọn, hoặc mô hình tại máy nếu khả thi — quyết định mở, xung đột
  privacy phải xử lý minh bạch).
- Extension trình duyệt (so text đang chọn), đa ngôn ngữ mở rộng ngoài
  vi/en, plugin/CLI cho dev.

## 8. Yêu cầu theo vai trò

| Vai trò | Quyền cốt lõi |
|---|---|
| Guest (không tài khoản) | Toàn bộ diff tại máy GĐ1–GĐ2, lịch sử cục bộ, xuất file |
| Free (có tài khoản) | Thêm share link giới hạn, lịch sử đồng bộ giới hạn (giới hạn giả định — chưa chốt) |
| Pro | Share/lịch sử/giới hạn file cao hơn, profiles, desktop kèm theo (giả định) |
| Team admin / member | Workspace, quyền share, profiles chung, quản lý thành viên |
| API customer | API key, quota, webhook, nhật ký sử dụng không chứa nội dung |
| Platform admin | Vận hành, chống lạm dụng, không đọc được nội dung share đã mã hoá |

## 9. Ngoài phạm vi

- Không lưu trữ file gốc của người dùng trên máy chủ ngoài blob share đã mã
  hoá và dữ liệu API khách hàng chủ động gửi.
- Không OCR đầy đủ, không dịch máy, không chỉnh sửa tài liệu Office như một
  trình soạn thảo — chỉ so sánh và báo cáo thay đổi.
- Không sao chép thương hiệu/giao diện/nội dung của Diffchecker; tên
  DiffViet là tên tạm chờ Walter chốt.
