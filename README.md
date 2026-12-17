# DiffViet (tên tạm — chờ chốt tên)

Công cụ so sánh diff đa định dạng **privacy-first, Việt hoá**: text/code,
JSON/YAML/CSV, Excel, PDF, ảnh, Word/PowerPoint và thư mục — xử lý **100%
tại trình duyệt của người dùng** (kể cả DOCX/XLSX/PDF/ảnh), không cần tài
khoản để so sánh, có ignore dấu tiếng Việt, share link mã hoá phía client
kèm hết hạn, và desktop offline ở giai đoạn sau.

> **Trạng thái hiện tại (17/12/2026): khởi tạo tài liệu.**
> Repo hiện chỉ chứa tài liệu thiết kế, **chưa có mã nguồn ứng dụng**, chưa
> tạo repo GitHub và chưa có bản chạy thử. Mọi mô tả tính năng/API/cấu trúc
> là **thiết kế đích**. Phiên bản bắt đầu từ **1.0.0**. Code chỉ bắt đầu khi
> Walter yêu cầu, theo từng giai đoạn GĐ0–GĐ5.
>
> **Tên sản phẩm chưa chốt.** "DiffViet" là tên tạm dùng nhất quán trong
> tài liệu để đổi tên bằng một lượt thay thế khi Walter chốt. Không dùng
> tên "Diffchecker" cho sản phẩm/repo: đó là thương hiệu đang vận hành của
> diffchecker.com, dùng trùng tên cùng lĩnh vực có rủi ro nhãn hiệu và gây
> nhầm lẫn là bản chính thức (phân tích trong
> [competitor-analysis.md](docs/01-product/competitor-analysis.md)).
> Đây là sản phẩm **độc lập, clean-room**: không sao chép giao diện, nội
> dung hay code của Diffchecker hoặc đối thủ nào.

## Điểm khác biệt thiết kế

- **Privacy kiểm chứng được:** lõi diff và parse file (DOCX/XLSX/PDF/ảnh)
  chạy client-side trong Web Worker; analytics không chứa nội dung; share
  link mã hoá đầu-cuối với khoá nằm trong URL fragment và hết hạn mặc
  định. Chi tiết: [privacy-and-data-handling.md](docs/01-product/privacy-and-data-handling.md).
- **Việt hoá thật:** giao diện/tài liệu tiếng Việt, ignore dấu tiếng Việt,
  chuẩn hoá NFC/NFD, đọc mã hoá Windows-1258 — khoảng trống đối thủ quốc
  tế chưa làm và tool Việt hiện chỉ làm text.
- **Free không meter tính năng cốt lõi:** side-by-side/unified, word/char,
  syntax highlight, sửa trực tiếp và merge không giới hạn lượt ở bản miễn
  phí (thiết kế đích); thu tiền ở share/team/API/desktop. **Giá và giới
  hạn gói là giả định chưa chốt** — xem
  [pricing-and-packages.md](docs/01-product/pricing-and-packages.md).
- **Đa định dạng một chỗ:** text/code, JSON/YAML/XML semantic, CSV/Excel
  theo ô, PDF text + ảnh trang, Word/PowerPoint, ảnh pixel, thư mục/zip.

## Catalog tính năng

Cố định **74 tính năng** đánh số 1–74
([feature-catalog.md](docs/01-product/feature-catalog.md) là nguồn duy nhất
tạo issue/Project), P0 35 / P1 26 / P2 13:

| Giai đoạn | Trọng tâm | Tính năng |
|---|---|---:|
| GĐ0 | Nền tảng web, SEO, PWA/offline, CI | 10 (1–10) |
| GĐ1 | MVP diff text/code đầy đủ, không backend | 16 (11–26) |
| GĐ2 | Định dạng/file đa dạng, vẫn client-side | 14 (27–40) |
| GĐ3 | Tài khoản, share mã hoá, lịch sử, gói Pro | 12 (41–52) |
| GĐ4 | Team, API công khai, merge 3-way, tích hợp | 12 (53–64) |
| GĐ5 | Desktop Tauri, CLI, AI, extension | 10 (65–74) |

API đích **42 endpoint** nhưng MVP GĐ0–GĐ2 chỉ cần 0–2 (health/version):
endpoint chỉ xuất hiện khi dữ liệu buộc phải ở máy chủ (tài khoản, share,
thanh toán). Xem [api-specification.md](docs/03-backend-data/api-specification.md).

## Stack thiết kế đích

| Thành phần | Lựa chọn | Ghi chú |
|---|---|---|
| Web | Nuxt 4 + Nuxt UI v4, prerender trang công cụ SEO, PWA offline | Editor là client island; trang đích nhẹ, tải nhanh |
| Diff core | jsdiff (BSD-3-Clause) trong Web Worker trước | Rust `similar` (Apache-2.0) biên dịch WASM chỉ khi benchmark chứng minh cần |
| Editor | CodeMirror 6 merge (đề xuất, ADR-0004) vs Monaco | Chọn theo bundle/mobile/merge view, nạp lười |
| Parse file | pixelmatch, pdf.js, PapaParse, SheetJS CE (CDN chính thức), jsondiffpatch | Tất cả client-side, license permissive — xem [research-references.md](docs/01-product/research-references.md) |
| Backend | Rust Axum + sqlx + PostgreSQL, modular monolith — **chỉ từ GĐ3** | Tài khoản/share/billing; không đa tenant từ đầu |
| Desktop | Tauri 2 ở GĐ5, dùng chung web + diff core | Offline, file lớn, thư mục đệ quy |

Quyết định kiến trúc: [docs/adr/](docs/adr/README.md) (ADR-0001 đến 0010).
Định hướng thiết kế: [DESIGN.md](DESIGN.md). Mục lục tài liệu:
[docs/README.md](docs/README.md).

## Kiểm tra tài liệu

Chỉ dùng thư viện chuẩn Python 3:

```bash
python3 scripts/check_links.py
python3 scripts/create_issues.py --dry-run
```

`check_links.py` kiểm mọi link Markdown tương đối và vệ sinh tiêu đề;
`create_issues.py --dry-run` in kế hoạch 74 issue từ catalog mà không gọi
API (không cần token). Tạo issue thật chỉ chạy trong GitHub Actions
workflow `tao-issue.yml` sau khi repo được tạo và Walter đồng ý.

## Quyết định mở — cần Walter chốt

Danh sách đầy đủ trong [brd.md](docs/01-product/brd.md) và
[risk-register.md](docs/06-operations-customers/risk-register.md). Tóm tắt:
tên/thương hiệu + tên repo + public/private + **license** (chưa tạo file
LICENSE vì chưa chốt — repo dự kiến private, không tự chọn license public);
thị trường/ngôn ngữ ưu tiên và thanh toán (Stripe/Paddle vs VietQR); giá và
giới hạn gói; thời hạn hết hạn share mặc định; phạm vi MVP (chỉ text/code
hay gồm định dạng GĐ2 ngay bản đầu); thời điểm desktop Tauri; tên miền và
hạ tầng deploy.
