# Quy Ước Mã Nguồn Và Tài Liệu — DiffViet

> Áp dụng cho toàn bộ mã nguồn từ bản 1.0.0: web Nuxt 4 + Nuxt UI v4,
> backend Rust Axum từ GĐ3, desktop Tauri 2 ở GĐ5. Catalog 74 tính năng,
> API tổng 42 endpoint; tham chiếu tính năng theo số trong
> [feature catalog](../01-product/feature-catalog.md).

## 1. Ngôn ngữ

- Định danh (biến, hàm, component, bảng, cột, endpoint), comment trong code
  và thông điệp commit: **tiếng Anh chuyên nghiệp**.
- Chuỗi hiển thị cho người dùng: tiếng Việt là gốc, tiếng Anh qua i18n;
  không hard-code chuỗi hiển thị trong component.
- Tài liệu trong `docs/`: tiếng Việt; thuật ngữ kỹ thuật giữ nguyên tiếng
  Anh khi dịch ra gây mơ hồ (diff, hunk, merge, worker, fragment).
- Tên tạm DiffViet chỉ xuất hiện ở bề mặt thương hiệu/docs; định danh code
  dùng tên miền trung tính (`diffEngine`, `shareLink`) để đổi tên sản phẩm
  không phải refactor toàn repo.

## 2. Đặt tên

| Đối tượng | Quy ước | Ví dụ |
|---|---|---|
| File Vue component | PascalCase | `DiffPane.vue`, `ShareLinkDialog.vue` |
| File TS thường | kebab-case | `diff-engine.ts`, `vietnamese-normalize.ts` |
| Hàm/biến TS | camelCase, động từ cho hàm | `computeLineDiff`, `ignoreDiacritics` |
| Type/interface | PascalCase, không tiền tố I | `DiffOptions`, `Hunk` |
| Hằng số | UPPER_SNAKE_CASE | `MAX_TEXT_BYTES` |
| Rust module/hàm/biến | snake_case; type PascalCase | `share_link`, `create_share` |
| Bảng/cột PostgreSQL | snake_case số nhiều cho bảng | `share_links`, `expires_at` |
| Endpoint API | kebab-case, danh từ số nhiều | `/api/v1/share-links` |
| Sự kiện analytics | snake_case, động từ quá khứ | `diff_completed` |
| Test case | TC- + số theo giai đoạn | `TC-106` |

- Không viết tắt tự chế; viết tắt chuẩn ngành (URL, API, PDF, NFC) giữ nguyên.
- Boolean đặt tên dạng câu hỏi/khẳng định: `isExpired`, `hasConflict`,
  `ignoreCase` (tuỳ chọn) phân biệt với hành động `setIgnoreCase`.

## 3. Chuỗi, encoding và tiếng Việt

- Mọi chuỗi nội bộ là Unicode; khi so sánh chuẩn hoá NFC theo mặc định,
  giữ nguyên chuỗi gốc để hiển thị/xuất bản — không bao giờ ghi đè nội dung
  người dùng bằng bản đã chuẩn hoá.
- Ignore dấu tiếng Việt là một tuỳ chọn riêng (`ignoreDiacritics`), tách
  khỏi ignore case và ignore whitespace; tổ hợp ba tuỳ chọn phải có test.
- Đọc file: nhận diện UTF-8/BOM/UTF-16/Windows-1258, báo rõ khi không chắc;
  xuất file mặc định UTF-8, giữ line ending theo lựa chọn người dùng.
- Số, ngày giờ hiển thị theo locale vi-VN/en; lưu trữ và API dùng ISO 8601
  UTC. Kích thước file hiển thị KB/MB thập phân nhất quán toàn sản phẩm.

## 4. Cấu trúc mã và ranh giới

- Diff engine là module thuần (không DOM, không mạng) chạy trong Web
  Worker; UI chỉ gửi hai phía + tuỳ chọn và nhận hunk. Engine test được
  độc lập bằng unit/property test.
- Parser từng định dạng (JSON/YAML/CSV/Excel/PDF/DOCX/ảnh) là module riêng,
  nạp lazy, chạy trong worker, đầu ra chuẩn hoá về mô hình diff chung.
- Không module client nào được gọi mạng mang nội dung người dùng; mọi lời
  gọi mạng đi qua một lớp API client duy nhất để kiểm chứng privacy và CSP.
  Share mã hoá phía client theo [ADR-0005](../adr/0005-share-link-encryption-expiry.md).
- Backend GĐ3 theo modular monolith: module theo miền (account, share,
  billing, team, api-key), không truy cập chéo bảng của module khác tuỳ tiện
  — xem [kiến trúc](../03-backend-data/architecture.md) và
  [quy tắc backend](../03-backend-data/backend-rules.md).
- Thư viện bên thứ ba: chỉ permissive (MIT/BSD/ISC/Apache-2.0), ghim phiên
  bản, giữ LICENSE/NOTICE; cấm GPL/AGPL/không giấy phép. Thêm dependency
  mới phải ghi lý do và giấy phép trong PR.

## 5. API và lỗi

- API REST JSON, tiền tố `/api/v1`, tổng đích 42 endpoint; endpoint chỉ tồn
  tại khi dữ liệu buộc phải ở server — [đặc tả API](../03-backend-data/api-specification.md).
- Lỗi trả mã máy đọc được theo [mã lỗi API](../03-backend-data/api-error-codes.md)
  kèm thông điệp tiếng Việt cho người dùng; không trả stack trace, không
  chứa nội dung diff/tên file trong lỗi hay log.
- Mọi endpoint ghi đều idempotent khi có thể hoặc nhận idempotency key;
  phân trang cursor cho danh sách lịch sử/share.
- Giới hạn file/quota kiểm tra ở cả client (trải nghiệm) và server (cưỡng
  chế) từ GĐ3; số trần lấy từ cấu hình gói, không hard-code rải rác.

## 6. Chuỗi hiển thị và i18n

- Khoá i18n theo miền tính năng: `diff.ignoreDiacritics`,
  `share.expiresInDays`; bản dịch vi/en cùng PR với tính năng.
- Trang công cụ SEO có URL và nội dung riêng theo ngôn ngữ, không dịch máy
  hàng loạt — [ADR-0009](../adr/0009-seo-tool-pages-i18n.md).
- Thông báo lỗi file lớn/hỏng/sai định dạng viết bằng tiếng Việt plain,
  nêu nguyên nhân và cách xử lý; không hiện mã lỗi trần cho người dùng cuối.

## 7. Bảng thuật ngữ Việt → Anh (định danh)

| Tiếng Việt | Định danh | Ghi chú |
|---|---|---|
| So sánh / khác biệt | `diff` | Danh từ và động từ |
| Đoạn khác biệt | `hunk` | Một cụm thay đổi liên tục |
| Phía trái/phải (bản gốc/bản mới) | `original` / `modified` | Thống nhất mọi định dạng |
| Bỏ qua khoảng trắng | `ignoreWhitespace` | |
| Bỏ qua hoa thường | `ignoreCase` | |
| Bỏ qua dấu tiếng Việt | `ignoreDiacritics` | Điểm khác biệt sản phẩm |
| Quy tắc bỏ qua tuỳ chỉnh | `ignoreRule` | Regex người dùng khai |
| Gộp thay đổi | `merge` / `applyChange` | Merge từng hunk |
| Liên kết chia sẻ | `shareLink` | Mã hoá phía client |
| Hết hạn | `expiresAt` / `isExpired` | |
| Lịch sử cục bộ | `localHistory` | Chỉ trên thiết bị |
| Gói dịch vụ | `plan` | free/pro/team, giá giả định chưa chốt |
| Hạn mức | `quota` | Theo gói |
| Thư mục so sánh | `folderDiff` | GĐ5 desktop là chính |

Thuật ngữ đầy đủ: [glossary](../01-product/glossary.md).

## 8. Tham chiếu tính năng và test

- Issue/PR/commit nhắc số tính năng catalog khi liên quan, ví dụ
  `feat(diff): ignore Vietnamese diacritics (#23)`.
- Test case ghi mã TC-… theo [test-cases.md](test-cases.md); test tự động
  đặt tên chứa mã TC khi là test hồi quy của một TC cụ thể.
- Quyết định kiến trúc mới hoặc đảo ngược quyết định cũ phải có ADR trong
  `docs/adr/`, không chỉ nằm trong PR.

## 9. Tài liệu

- Mỗi file docs bắt đầu bằng tiêu đề `#`, tiếng Việt, link nội bộ tương đối
  và chỉ tới file tồn tại; kiểm link chạy trong CI.
- Số liệu giả định (giá, giới hạn gói, ngưỡng hiệu năng) ghi rõ "giả định/
  chưa chốt/cần benchmark" ngay tại chỗ, không để người đọc tưởng đã chốt.
- Không đưa secret/token/khoá thật vào docs, code, fixture hay commit.
- Thay đổi hành vi phải cập nhật docs liên quan trong cùng PR; changelog cập
  nhật theo [quy tắc phát hành](../06-operations-customers/app-release-rules.md).

## 10. Công cụ ép tuân thủ

- ESLint + Prettier (TS/Vue), `cargo fmt` + `clippy` (Rust), type-check
  nghiêm ngặt; CI chặn merge khi lint/type/test đỏ.
- Kiểm ngân sách bundle trang công cụ và kiểm chứng privacy network là
  cổng CI, không phải việc làm tay khi nhớ.
- Review checklist ở [git và review](git-and-review-rules.md) gồm mục giấy
  phép dependency và mục không gửi nội dung người dùng.
