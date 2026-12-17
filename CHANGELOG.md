# Changelog

Mọi thay đổi đáng chú ý của DiffViet (tên tạm) được ghi tại đây.

Định dạng theo [Keep a Changelog](https://keepachangelog.com/vi/1.1.0/) và
dự án tuân theo [Semantic Versioning](https://semver.org/lang/vi/). Phiên
bản bắt đầu từ **1.0.0**; giai đoạn tài liệu khởi tạo chưa có mã nguồn ứng
dụng nên các mục dưới đây ghi thay đổi tài liệu và quyết định sản phẩm.

## [Unreleased]

### Added

- (Chưa có mục nào. Ghi thay đổi tài liệu/quyết định mới tại đây trước khi
  phát hành phiên bản tiếp theo.)

## [1.0.0] - 2026-12-17

Khởi tạo tài liệu dự án DiffViet (tên tạm chờ Walter chốt) — công cụ so
sánh diff đa định dạng privacy-first, Việt hoá, xử lý 100% client-side.
Chưa có mã nguồn ứng dụng, chưa tạo repo GitHub; toàn bộ nội dung là thiết
kế đích, clean-room và độc lập với Diffchecker.

### Added

- Catalog cố định 74 tính năng chia 6 giai đoạn (GĐ0 nền tảng web 1–10,
  GĐ1 MVP text/code 11–26, GĐ2 định dạng/file 27–40, GĐ3 tài khoản/share/
  Pro 41–52, GĐ4 team/API 53–64, GĐ5 desktop/CLI/AI 65–74) tại
  `docs/01-product/feature-catalog.md`.
- Tài liệu sản phẩm `docs/01-product/`: BRD, phân tích đối thủ, tham chiếu
  nghiên cứu GitHub/license, requirements, giá/gói (giả định chưa chốt),
  privacy và xử lý dữ liệu, nghiệm thu MVP, user flows/stories, glossary.
- Tài liệu thiết kế/frontend `docs/02-design-frontend/` và `DESIGN.md`.
- Tài liệu kỹ thuật `docs/03-backend-data/`: kiến trúc client-first, diff
  engine/thuật toán, định dạng nhập/xuất, mô hình dữ liệu, API 42 endpoint
  đích (MVP 0–2), mã lỗi, quy tắc backend/database/nền tảng, tích hợp.
- Tài liệu bảo mật `docs/04-security-privacy/`: quy tắc bảo mật, privacy/
  tuân thủ, chống lạm dụng/rate-limit, RBAC rút gọn, kế hoạch kiểm thử.
- Tài liệu chất lượng `docs/05-quality-process/` và vận hành
  `docs/06-operations-customers/` (gồm SEO, analytics không nội dung, sổ
  rủi ro).
- ADR-0001 đến ADR-0010 tại `docs/adr/`: client-side-first, Nuxt/SEO, diff
  engine Worker/WASM, editor, share mã hoá, backend GĐ3, giới hạn file,
  PWA/Tauri, SEO/i18n, chống lạm dụng.
- `README.md`, `.env.example` (chỉ biến từ GĐ3, MVP không cần biến môi
  trường), `.gitignore`, `scripts/check_links.py`,
  `scripts/create_issues.py` (idempotent, có `--dry-run`) và workflow
  `ci.yml`/`tao-issue.yml`.

### Notes

- Giá, giới hạn gói, thời hạn share, thị trường/thanh toán, tên sản phẩm
  và license đều là **quyết định mở — cần Walter chốt**; chưa tạo file
  LICENSE vì repo dự kiến private và chưa chốt license.
- Nghiên cứu đối thủ/GitHub chỉ học pattern clean-room; không sao chép
  code, giao diện, asset hay văn bản của Diffchecker/đối thủ.
