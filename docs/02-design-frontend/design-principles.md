# Nguyên tắc thiết kế — DiffViet (tên tạm)

> DiffViet là tên tạm, chờ Walter chốt tên/thương hiệu chính thức. Sản phẩm
> độc lập, clean-room: không sao chép giao diện, nội dung hay bố cục của bất
> kỳ công cụ so sánh nào khác. Phiên bản khởi tạo: 1.0.0.

## 1. DiffViet là gì, và không là gì

DiffViet là công cụ so sánh khác biệt (diff) đa định dạng: text/code,
JSON/YAML/CSV, Excel, PDF, ảnh, Word/PowerPoint và thư mục. Điểm khác biệt
cốt lõi là **privacy-first, xử lý 100% phía client** — kể cả DOCX/XLSX/PDF/
ảnh — kết hợp Việt hoá đầy đủ và tuỳ chọn bỏ qua dấu tiếng Việt khi so.

DiffViet không phải: trình soạn thảo văn bản đầy đủ, hệ thống quản lý tài
liệu, dịch vụ lưu trữ file, hay công cụ đồng bộ thư mục hai chiều. Việc sửa
nội dung trong editor chỉ phục vụ mục đích so sánh và hợp nhất (merge) hai
phía, không thay thế IDE hay bộ Office.

Nguyên tắc nền tảng được ghi ở
[ADR-0001](../adr/0001-client-side-first.md); phạm vi sản phẩm ở
[BRD](../01-product/brd.md) và [catalog tính năng](../01-product/feature-catalog.md)
(74 tính năng, GĐ0–GĐ5).

## 2. Nguyên tắc sản phẩm

1. **Không upload là mặc định, không phải tuỳ chọn.** Nội dung người dùng
   dán/tải lên không rời khỏi thiết bị trong luồng so sánh thường. Chỉ khi
   người dùng chủ động tạo share link (GĐ3) hoặc dùng API/team (giai đoạn
   sau) dữ liệu mới đi qua máy chủ, và khi đó phải mã hoá phía client
   (xem [ADR-0005](../adr/0005-share-link-encryption-expiry.md)).
2. **Dùng ngay, không tường đăng nhập.** Khách chưa có tài khoản so được
   text/code đầy đủ tính năng lõi; không giới hạn lượt dùng cho side-by-side,
   unified, độ chính xác từ/ký tự hay merge cơ bản. Thu phí (nếu có) ở
   share/team/API/desktop và giới hạn file lớn — giá và giới hạn gói hiện là
   **giả định chưa chốt**, xem [giá và gói](../01-product/pricing-and-packages.md).
3. **Một việc, làm sâu.** Mỗi trang công cụ tập trung một cặp định dạng
   (ví dụ JSON, Excel, PDF) để vừa dễ dùng vừa phục vụ SEO; chi tiết ở
   [ADR-0009](../adr/0009-seo-tool-pages-i18n.md).
4. **Việt hoá là tính năng, không phải bản dịch phụ.** Giao diện, thông báo
   lỗi, tài liệu và ví dụ mẫu bằng tiếng Việt trước; tiếng Anh là ngôn ngữ
   thứ hai. Chuỗi người dùng tiếng Việt, định danh và comment trong code
   tiếng Anh chuyên nghiệp.
5. **Dấu tiếng Việt được xử lý có ý thức.** Chuẩn hoá Unicode (NFC/NFD)
   luôn bật để tránh khác biệt giả; tuỳ chọn "bỏ qua dấu tiếng Việt" là
   lựa chọn rõ ràng của người dùng, mặc định tắt vì dấu mang nghĩa.
6. **Kết quả phải kiểm chứng được.** Mọi con số hiển thị (số dòng thêm/xoá,
   phần trăm pixel lệch, số ô Excel đổi) phải suy ra trực tiếp từ dữ liệu
   so sánh, không ước lượng trang trí.

## 3. Nguyên tắc giao diện

- **Hai phía luôn đối xứng.** Bên trái (gốc) và bên phải (mới) có cùng
  trọng lượng thị giác; màu thêm/xoá/sửa nhất quán ở mọi định dạng và
  không bao giờ là tín hiệu duy nhất (kèm ký hiệu `+`/`−`/`~` và nhãn chữ).
- **Khác biệt là nhân vật chính.** Chrome giao diện (thanh công cụ, menu)
  nhường chỗ cho vùng diff; tuỳ chọn nâng cao thu gọn, không che nội dung.
- **Trạng thái luôn nói rõ.** Rỗng, đang tính, file lớn, lỗi định dạng,
  không có khác biệt — mỗi trạng thái có thông điệp tiếng Việt và hành
  động tiếp theo cụ thể, theo [yêu cầu frontend](frontend-requirements.md).
- **Không bất ngờ.** Đổi tuỳ chọn so sánh không làm mất nội dung đang sửa;
  hành động phá huỷ (xoá hai phía, ghi đè khi merge toàn bộ) phải xác nhận
  hoặc hoàn tác được.
- **Đọc được trên màn hẹp.** Side-by-side chuyển thành unified hoặc xếp dọc
  có nhãn phía rõ ràng; không cuộn ngang toàn trang.

Chi tiết token, màu, khoảng cách: [quy tắc UI](ui-design-rules.md) và
[DESIGN.md](../../DESIGN.md).

## 4. Nguyên tắc kiến trúc phía client

- Stack: Nuxt 4 + Nuxt UI v4, prerender trang công cụ cho SEO, editor là
  đảo client (client island); xem [ADR-0002](../adr/0002-nuxt4-prerender-seo.md).
- Engine diff chạy trong Web Worker: jsdiff trước, chỉ chuyển Rust
  `similar` biên dịch WASM khi benchmark chứng minh cần; xem
  [ADR-0003](../adr/0003-diff-engine-worker-wasm.md) và
  [engine và thuật toán](../03-backend-data/diff-engine-and-algorithms.md).
- Parser định dạng nặng (PDF, XLSX, DOCX, ảnh) chạy trong worker riêng,
  có trần kích thước và huỷ được; không chạy trên luồng chính.
- PWA cài được, dùng offline cho luồng so sánh cục bộ; desktop Tauri 2 ở
  GĐ5 dùng chung frontend và engine, xem
  [ADR-0008](../adr/0008-pwa-tauri-desktop.md).
- Backend Rust Axum + PostgreSQL chỉ xuất hiện từ GĐ3 (tài khoản, share,
  lịch sử đồng bộ, thanh toán); MVP GĐ0–GĐ2 có 0–2 endpoint. Tổng đích
  42 endpoint, xem [đặc tả API](../03-backend-data/api-specification.md).

## 5. Nguyên tắc dữ liệu

- Lịch sử so sánh mặc định chỉ lưu trên thiết bị (IndexedDB/localStorage
  theo mức nhạy cảm), người dùng xoá được từng mục và toàn bộ.
- Không analytics chứa nội dung: sự kiện chỉ ghi loại định dạng, kích
  thước theo khoảng, thời gian tính — không ghi nội dung, tên file gốc
  hay đoạn text. Xem [quyền riêng tư](../04-security-privacy/privacy-and-compliance.md).
- Share link mã hoá phía client, khoá nằm trong fragment URL, có hạn hết
  hạn mặc định; máy chủ chỉ giữ bản mã. Xem
  [xử lý dữ liệu riêng tư](../01-product/privacy-and-data-handling.md).
- Xuất kết quả (patch, HTML, PDF, báo cáo) là file tự chứa, escape toàn bộ
  nội dung người dùng; xem [định dạng nhập/xuất](../03-backend-data/import-export-formats.md).

## 6. Bảo mật theo thiết kế

Mọi nội dung người dùng (text dán, tên file, ô Excel, text trích từ PDF)
đều là dữ liệu không tin cậy: render dạng text, không chèn HTML thô.
CSP chặt, không script bên thứ ba đọc được DOM editor. Chi tiết bắt buộc ở
[quy tắc bảo mật](../04-security-privacy/security-rules.md); kiểm tra đầu
vào ở [quy tắc validation](validation-rules.md).

## 7. Chất lượng và vận hành

- Mỗi thay đổi engine phải qua corpus file mẫu + benchmark hồi quy; ngưỡng
  hiệu năng ở [yêu cầu phi chức năng](../05-quality-process/nonfunctional-requirements.md).
- Trang công cụ phải tải nhanh: ngân sách bundle cho editor, lazy-load
  parser theo định dạng, không nạp Monaco/CodeMirror khi chỉ xem tĩnh
  (quyết định editor ở [ADR-0004](../adr/0004-editor-codemirror-vs-monaco.md)).
- Quyết định lớn ghi ADR; cải thiện review ghi vào đúng file docs liên
  quan, không tạo file tổng hợp rời.

## 8. Quyết định mở

- Tên/thương hiệu chính thức thay "DiffViet", tên miền, public/private.
- Thị trường trước (Việt Nam hay quốc tế) — kéo theo thanh toán và thứ tự
  i18n; xem [chiến lược SEO/nội dung](../06-operations-customers/seo-and-content-strategy.md).
- Giá và giới hạn từng gói: **giả định chưa chốt** trong toàn bộ bộ docs.
- Thời hạn share mặc định và trần kích thước share.
