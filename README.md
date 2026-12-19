# DiffViet

Công cụ so sánh diff đa định dạng **privacy-first, Việt hoá**: text/code,
JSON/YAML/CSV, Excel, PDF, ảnh, Word/PowerPoint và thư mục — xử lý **100%
tại trình duyệt của người dùng** (kể cả DOCX/XLSX/PDF/ảnh), không cần tài
khoản để so sánh, có ignore dấu tiếng Việt, share link mã hoá phía client
kèm hết hạn, desktop offline, và **87 công cụ IT** tại `/cong-cu`
(mã hoá/băm/JWT/OTP, chuyển đổi dữ liệu, mạng, QR, SVG chữ gõ...).

> **Trạng thái hiện tại (20/12/2026): GĐ0–GĐ5 + hoàn thiện 12 mục
> còn mở + 87 công cụ IT đã triển khai và live trên GitHub Pages** —
> client-side diff/định dạng (kể cả PDF
> vector Bézier/clipping + slider canvas), ô nhập text thường
> (đã bỏ CodeMirror theo quyết định Walter 18/12/2026), khung Ảnh
> 9 chế độ gồm OCR tại trình duyệt, khung Tài liệu/Excel kiểu khung
> Ảnh, service worker tự cập nhật bản deploy mới không cần Ctrl+F5,
> 87 công cụ IT tại `/cong-cu` (86 công cụ tham khảo danh mục
> CorentinTh/it-tools clean-room tự viết tiếng Việt + SVG chữ gõ
> tham khảo readme-typing-svg; khung trang theo locale vi/en/zh,
> bcrypt/BIP39/QR vendor vào repo chạy offline, smoke test 85
> compute), backend Rust
> Axum `apps/server` (tài khoản + OAuth Google/GitHub PKCE, share/
> lịch sử mã hoá, team/API key/API diff/webhook/admin, thanh toán
> Stripe/Paddle/VietQR adapter + webhook verify chữ ký, AI tóm tắt
> OpenAI-compatible/Gemini consent từng lần), merge 3-way, GitHub/URL
> chống SSRF, Rust core thư mục/file lớn/merge3 + CLI `diffviet`,
> desktop Tauri 2 (dialog/mở-lưu, UI đồng bộ thư mục + file lớn/
> merge3, workflow CI build installer unsigned 3 OS), WASM `similar`
> (patience mặc định, jsdiff fallback), extension MV3 (load unpacked
> Chromium E2E xanh, zip đóng gói), VS Code extension (.vsix +
> test-electron headless xanh), i18n vi/en/zh, PWA share target
> (E2E local xanh). **Chưa ký installer, chưa publish
> extension/marketplace, chưa thu tiền thật.**
> Tên DiffViet và repo `thang1834/diffviet` (public) đã được Walter chốt.
>
> **Bản web tĩnh trên GitHub Pages:**
> <https://thang1834.github.io/diffviet/> — workflow
> `.github/workflows/pages.yml` tự build (base path `/diffviet/`) và
> deploy mỗi lần push `main` chạm `apps/web/**`/`packages/**`. Pages
> chỉ chứa file tĩnh nên dùng được toàn bộ diff client-side + PWA;
> tính năng backend (tài khoản, share link, team, API, thanh toán,
> AI) cần `apps/server` nên tắt trên Pages.
> Phiên bản **1.0.0**.
>
> Cấu hình chờ Walter điền khi deploy (đều tắt mặc định, xem
> [.env.example](.env.example)): OAuth
> `OAUTH_{GOOGLE,GITHUB}_{CLIENT_ID,CLIENT_SECRET,REDIRECT_URI}`;
> thanh toán `PAYMENT_PROVIDERS` + khóa Stripe/Paddle/VietQR và giá
> `BILLING_PRICE_*` (seed giả định Pro 79.000 VND, Team 119.000 VND —
> **sửa được, chưa phải giá chốt cuối**); AI `AI_PROVIDER/AI_API_KEY/
> AI_MODEL`; identifier desktop qua repo variable
> `DIFFVIET_DESKTOP_IDENTIFIER`; chứng thư ký số desktop là bước
> phát hành. Chưa kiểm chứng provider live (OAuth/Stripe/Paddle/AI),
> share sheet thiết bị thật qua HTTPS, click context-menu extension
> thật, installer đã ký/cài thử. DB PostgreSQL thật kiểm qua CI
> service; local không `DATABASE_URL` là kho in-memory dev/test.
>
> Sản phẩm **độc lập, clean-room**: không sao chép giao diện, nội dung
> hay code của Diffchecker hoặc đối thủ nào. Không dùng tên "Diffchecker"
> cho sản phẩm/repo vì đó là thương hiệu đang vận hành của
> diffchecker.com (phân tích trong
> [competitor-analysis.md](docs/01-product/competitor-analysis.md)).

## Chạy thử (dev/build/test)

Yêu cầu Node >= 22; chạy server GĐ3 cần thêm Rust stable (cargo)
trên PATH. Monorepo npm workspaces: `apps/web` (Nuxt 4) +
`packages/diff-core` (lõi diff text) + `packages/format-core` (parser
định dạng GĐ2, không dependency ngoài); `apps/server` là crate Rust
Axum độc lập (không thuộc npm workspaces).

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # unit test diff-core + format-core
npm run typecheck
npm run build      # prerender trang công cụ + PWA
npm run preview
npm run benchmark  # benchmark hồi quy diff engine trên corpus mẫu
npm run bundle:report
```

### Chạy server GĐ3 + web nối API (dev cục bộ)

Biến môi trường mẫu ở [.env.example](.env.example) (placeholder an
toàn, không commit `.env` thật). Hai cách chạy backend:

```bash
# 1) In-memory dev/test (không cần PostgreSQL, mất dữ liệu khi tắt):
npm run server:dev          # cargo run, mặc định http://127.0.0.1:8080

# 2) PostgreSQL thật qua sqlx (tự tạo DB/user dev trước):
DATABASE_URL=postgres://diffviet:diffviet@localhost:5432/diffviet npm run server:dev

npm run server:test         # cargo test (DB thật khi có TEST_DATABASE_URL)
npm run server:check        # cargo fmt --check + clippy -D warnings + test
```

Web nối API account/share bằng `NUXT_PUBLIC_API_BASE_URL`
(mặc định mẫu `http://localhost:8080`); backend cho phép origin
web qua `CORS_ALLOWED_ORIGINS=http://localhost:3000`, cookie phiên
dev để `COOKIE_SECURE=false`. Để trống `NUXT_PUBLIC_API_BASE_URL`
thì web chỉ chạy luồng diff client-side không tài khoản. Token
xác thực email/đặt lại mật khẩu ở dev lấy từ dev outbox; OAuth tắt
khi thiếu `OAUTH_*`; `PAYMENT_PROVIDER=mock` là billing giả lập,
để trống là tắt billing.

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
tạo issue/Project), P0 35 / P1 26 / P2 13. Ngoài catalog 74 tính năng,
trang `/cong-cu` có **87 công cụ IT** (catalog riêng tại
[it-tools-catalog.md](docs/01-product/it-tools-catalog.md), đã live
19/12/2026):

| Giai đoạn | Trọng tâm | Tính năng |
|---|---|---:|
| GĐ0 | Nền tảng web, SEO, PWA/offline, CI | 10 (1–10) |
| GĐ1 | MVP diff text/code đầy đủ, không backend | 16 (11–26) |
| GĐ2 | Định dạng/file đa dạng, vẫn client-side | 14 (27–40) |
| GĐ3 | Tài khoản, share mã hoá, lịch sử, gói Pro | 12 (41–52) |
| GĐ4 | Team, API công khai, merge 3-way, tích hợp | 12 (53–64) |
| GĐ5 | Desktop Tauri, CLI, AI, extension | 10 (65–74) |

API **65 endpoint** toàn lộ trình (GĐ3: 43 gồm health/version và
1 dev-only; GĐ4 +16, GĐ5 +6), luồng diff không gọi API: endpoint
chỉ xuất hiện khi dữ liệu buộc phải ở máy chủ (tài khoản, share,
thanh toán). Xem [api-specification.md](docs/03-backend-data/api-specification.md).

## Stack thiết kế đích

| Thành phần | Lựa chọn | Ghi chú |
|---|---|---|
| Web | Nuxt 4 + Nuxt UI v4, prerender trang công cụ SEO, PWA offline | Editor là client island; trang đích nhẹ, tải nhanh |
| Diff core | jsdiff (BSD-3-Clause) trong Web Worker trước | Rust `similar` (Apache-2.0) biên dịch WASM chỉ khi benchmark chứng minh cần |
| Editor | CodeMirror 6 merge (đề xuất, ADR-0004) vs Monaco | Chọn theo bundle/mobile/merge view, nạp lười |
| Parse file | Parser tự viết trong `packages/format-core` (ZIP/XML/CSV/YAML/pixel/PDF-text/Office), không dependency ngoài | Quyết định GĐ2: tránh rủi ro license/CDN của SheetJS và bundle nặng của pdf.js/Monaco; giới hạn đã biết: PDF chỉ so ảnh raster nhúng (chưa render vector), YAML chưa hỗ trợ anchor/alias, ô ngày Excel hiện số serial — xem [import-export-formats.md](docs/03-backend-data/import-export-formats.md) |
| Backend | Rust Axum + sqlx + PostgreSQL, modular monolith — **GĐ3 đang triển khai** | `apps/server`: in-memory dev/test, PostgreSQL khi có `DATABASE_URL`; Argon2id + cookie session/refresh rotation; tài khoản/share/lịch sử mã hoá, billing mock; chưa deploy |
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
[risk-register.md](docs/06-operations-customers/risk-register.md). Đã chốt:
tên DiffViet, repo `thang1834/diffviet` public, triển khai theo giai đoạn
GĐ0–GĐ5, tiến hành các giai đoạn luôn (17/12/2026). Còn mở: kiểm tra trademark/domain trước khi công khai + **license**
(chưa tạo file LICENSE vì chưa chốt); thị trường/ngôn ngữ ưu tiên và thanh
toán (Stripe/Paddle vs VietQR); giá và giới hạn gói; thời hạn hết hạn share
mặc định (mẫu env giả định 7 ngày); thời điểm desktop Tauri; tên miền và
hạ tầng deploy production. OAuth/email/payment thật chưa kiểm chứng.
