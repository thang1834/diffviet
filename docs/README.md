# Tài Liệu DiffViet

Mục lục bộ tài liệu khởi tạo của DiffViet, công cụ so sánh diff đa định
dạng privacy-first, Việt hoá, xử lý 100% client-side. Trạng thái
17/12/2026: repo thang1834/diffviet (private) đã tạo, **GĐ0+GĐ1 đang
triển khai** (MVP diff text/code client-side). Phiên bản 1.0.0. Sản phẩm
độc lập, clean-room — không sao chép giao diện/nội dung/code của
Diffchecker; tên DiffViet đã được Walter chốt (rủi ro thương hiệu nếu
dùng tên Diffchecker: xem
[competitor-analysis.md](01-product/competitor-analysis.md)).

Kiểm tra tài liệu: `python3 scripts/check_links.py` (link nội bộ + vệ sinh
Markdown) và `python3 scripts/create_issues.py --dry-run` (catalog đủ 74
tính năng). Kết quả kiểm cuối được ghi ở mục cuối file này sau mỗi đợt sửa
lớn.

## Thứ tự đọc đề xuất

Người mới: [BRD](01-product/brd.md) →
[feature-catalog](01-product/feature-catalog.md) →
[kiến trúc](03-backend-data/architecture.md) →
[ADR-0001 client-side-first](adr/0001-client-side-first.md) →
[privacy](01-product/privacy-and-data-handling.md). Người code giai đoạn
nào đọc requirements + tài liệu 02/03/04 của giai đoạn đó và test-plan.

## 01 — Sản phẩm

| Tài liệu | Nội dung |
|---|---|
| [brd.md](01-product/brd.md) | Bài toán, thị trường, phạm vi, quyết định mở |
| [competitor-analysis.md](01-product/competitor-analysis.md) | Diffchecker + đối thủ, khoảng trống, rủi ro thương hiệu, tên thay thế |
| [research-references.md](01-product/research-references.md) | Repo/thư viện GitHub, license dùng/học/tránh, clean-room |
| [feature-catalog.md](01-product/feature-catalog.md) | **74 tính năng** 1–74, nguồn duy nhất tạo issue/Project |
| [requirements.md](01-product/requirements.md) | Yêu cầu chức năng theo giai đoạn/định dạng |
| [pricing-and-packages.md](01-product/pricing-and-packages.md) | Gói free/pro/team/API — **giả định, chưa chốt** |
| [privacy-and-data-handling.md](01-product/privacy-and-data-handling.md) | Client-side mặc định, share mã hoá + hết hạn, xoá dữ liệu |
| [mvp-acceptance-criteria.md](01-product/mvp-acceptance-criteria.md) | Tiêu chí nghiệm thu MVP GĐ0+GĐ1 |
| [user-flows.md](01-product/user-flows.md) | Luồng người dùng chính và ngoại lệ |
| [user-stories-use-cases.md](01-product/user-stories-use-cases.md) | User story/use case theo nhóm người dùng |
| [glossary.md](01-product/glossary.md) | Thuật ngữ diff tiếng Việt/tiếng Anh |

## 02 — Thiết kế & frontend

| Tài liệu | Nội dung |
|---|---|
| [design-principles.md](02-design-frontend/design-principles.md) | Nguyên tắc sản phẩm/UI/privacy/hiệu năng |
| [frontend-requirements.md](02-design-frontend/frontend-requirements.md) | Editor hai pane, merge, trạng thái rỗng/lỗi/file lớn |
| [ui-design-rules.md](02-design-frontend/ui-design-rules.md) | Bố cục, màu diff, accessibility, token |
| [validation-rules.md](02-design-frontend/validation-rules.md) | Giới hạn file/mã hoá, thông báo lỗi tiếng Việt |

## 03 — Kỹ thuật & dữ liệu

| Tài liệu | Nội dung |
|---|---|
| [architecture.md](03-backend-data/architecture.md) | Client-first, server lớp phụ từ GĐ3, monorepo đích |
| [diff-engine-and-algorithms.md](03-backend-data/diff-engine-and-algorithms.md) | Myers/patience/histogram, Worker/WASM, trần file lớn |
| [import-export-formats.md](03-backend-data/import-export-formats.md) | Định dạng hỗ trợ, giới hạn, mã hoá, xuất patch/report |
| [data-model.md](03-backend-data/data-model.md) | Account/share/history/subscription (GĐ3+) |
| [api-specification.md](03-backend-data/api-specification.md) | **65 endpoint** (GĐ3: 43 gồm health/version + 1 dev-only), luồng diff không cần API |
| [api-error-codes.md](03-backend-data/api-error-codes.md) | Mã lỗi API và thông điệp tiếng Việt |
| [backend-rules.md](03-backend-data/backend-rules.md) | Quy tắc backend Rust Axum (kích hoạt GĐ3) |
| [database-rules.md](03-backend-data/database-rules.md) | Quy tắc PostgreSQL/migration (kích hoạt GĐ3) |
| [platform-rules.md](03-backend-data/platform-rules.md) | Cache, job hết hạn share, rate-limit |
| [external-integrations.md](03-backend-data/external-integrations.md) | Thanh toán (chưa chốt), email, OAuth, analytics |

## 04 — Bảo mật & quyền riêng tư

| Tài liệu | Nội dung |
|---|---|
| [security-rules.md](04-security-privacy/security-rules.md) | CSP, XSS qua nội dung diff, sanitization |
| [privacy-and-compliance.md](04-security-privacy/privacy-and-compliance.md) | Cam kết không upload, cookie/analytics, tuân thủ |
| [abuse-and-rate-limiting.md](04-security-privacy/abuse-and-rate-limiting.md) | Lạm dụng share/API, quota, token entropy |
| [rbac-permission-matrix.md](04-security-privacy/rbac-permission-matrix.md) | guest/free/pro/team-admin/platform-admin |
| [security-testing-plan.md](04-security-privacy/security-testing-plan.md) | Kiểm thử bảo mật theo bề mặt tấn công |

## 05 — Chất lượng & quy trình

| Tài liệu | Nội dung |
|---|---|
| [nonfunctional-requirements.md](05-quality-process/nonfunctional-requirements.md) | Hiệu năng file lớn, offline, bundle SEO |
| [test-plan.md](05-quality-process/test-plan.md) | Corpus mẫu, fuzz diff engine, benchmark hồi quy |
| [test-cases.md](05-quality-process/test-cases.md) | Test case theo giai đoạn |
| [coding-readiness-checklist.md](05-quality-process/coding-readiness-checklist.md) | Điều kiện trước khi code từng giai đoạn |
| [conventions.md](05-quality-process/conventions.md) | Định danh/comment tiếng Anh, chuỗi UI tiếng Việt |
| [git-and-review-rules.md](05-quality-process/git-and-review-rules.md) | Branch/commit/review/CI |

## 06 — Vận hành & khách hàng

| Tài liệu | Nội dung |
|---|---|
| [deployment-and-operations.md](06-operations-customers/deployment-and-operations.md) | Static hosting/CDN cho MVP, backend sau |
| [observability-and-slo.md](06-operations-customers/observability-and-slo.md) | Metric không chứa nội dung người dùng |
| [seo-and-content-strategy.md](06-operations-customers/seo-and-content-strategy.md) | Trang công cụ theo định dạng/từ khoá vi+en |
| [analytics-events.md](06-operations-customers/analytics-events.md) | Sự kiện đo lường, cấm gửi nội dung/tên file |
| [app-release-rules.md](06-operations-customers/app-release-rules.md) | PWA trước, Tauri desktop GĐ5 |
| [support-and-training.md](06-operations-customers/support-and-training.md) | Hỗ trợ người dùng, tài liệu hướng dẫn |
| [risk-register.md](06-operations-customers/risk-register.md) | Sổ rủi ro: thương hiệu, SEO, lạm dụng, license, privacy |

## ADR — quyết định kiến trúc

[adr/README.md](adr/README.md) — 10 ADR: client-side-first, Nuxt/SEO, diff
engine Worker/WASM, editor CodeMirror vs Monaco, share mã hoá + hết hạn,
backend Rust GĐ3, giới hạn file/định dạng nặng, PWA/Tauri, SEO/i18n, chống
lạm dụng/quota.

## Quyết định mở — cần Walter chốt

1. Kiểm tra trademark/domain trước khi công khai (tên DiffViet + repo private đã chốt), public
   hay private, license (chưa tạo LICENSE vì chưa chốt).
2. Thị trường/ngôn ngữ ưu tiên (Việt Nam trước hay toàn cầu tiếng Anh) và
   thanh toán Stripe/Paddle vs VietQR.
3. Giá và giới hạn gói free/pro/team/API/desktop (mọi con số trong
   [pricing-and-packages.md](01-product/pricing-and-packages.md) là giả
   định chưa chốt); có quảng cáo hay không.
4. Thời hạn hết hạn share mặc định và giới hạn kích thước share.
5. Phạm vi MVP: chỉ text/code GĐ1 hay gồm định dạng GĐ2 ngay bản đầu.
6. Thời điểm desktop Tauri (GĐ5 như đề xuất hay sớm hơn); mobile chỉ PWA.
7. Tên miền và hạ tầng deploy (static hosting/CDN, VPS khi tới GĐ3).

## Kết quả kiểm tra tài liệu

Kiểm chứng cuối đợt khởi tạo 17/12/2026: 65 file (58 Markdown, trong đó
55 file trong `docs/`), 6.658 dòng; `check_links.py`: 491 link nội bộ,
**0 hỏng**, 0 vi phạm vệ sinh; `create_issues.py --dry-run`: đủ 74 tính
năng đúng khoảng giai đoạn (P0 35/P1 26/P2 13), 37 nhãn; API đích 42
endpoint đánh số 1–65 (GĐ3: 43 gồm health/version, GĐ4: +16, GĐ5: +6; cập nhật GĐ3 17/12/2026).
