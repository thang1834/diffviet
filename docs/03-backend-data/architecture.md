# Kiến trúc hệ thống — DiffViet

> Trạng thái (17/12/2026): phiên bản 1.0.0, GĐ0+GĐ1+GĐ2 đã triển khai phía client; GĐ3 (41–52) đang triển khai backend `apps/server` + UI account/share, chưa deploy production.
> Tên DiffViet, repo thang1834/diffviet (private) đã được Walter chốt 17/12/2026.
> Sản phẩm clean-room, độc lập; không sao chép giao diện, nội dung hay
> mã nguồn của bất kỳ công cụ so sánh nào đang vận hành.

## 1. Nguyên tắc nền tảng: client-first

DiffViet là công cụ so sánh diff đa định dạng (text/code,
JSON/YAML/CSV, Excel, PDF, ảnh, Word/PowerPoint, thư mục) với cam kết
privacy-first: **toàn bộ việc so sánh chạy trên máy người dùng**.

- GĐ0–GĐ2 (tính năng 1–40 trong
  [feature-catalog](../01-product/feature-catalog.md)) không cần
  backend, không cần tài khoản. Người dùng mở trang, dán hoặc kéo-thả
  hai phía, nhận kết quả ngay trong trình duyệt.
- Kể cả DOCX/XLSX/PDF/ảnh cũng trích xuất và so sánh phía client
  bằng thư viện JavaScript/WASM chạy trong Web Worker. Đây là điểm
  khác biệt cốt lõi so với các công cụ web phải tải file văn phòng
  lên máy chủ để chuyển đổi trước khi so.
- Máy chủ chỉ xuất hiện từ GĐ3, và chỉ là **lớp phụ**: tài khoản,
  share link mã hoá, lịch sử đồng bộ, thanh toán. Máy chủ không bao
  giờ là nơi tính diff cho luồng web thông thường.
- Hệ quả thiết kế: mọi tính năng mới phải trả lời câu hỏi "có bắt
  buộc phải rời máy người dùng không?" trước khi được đưa lên server.
  Nguyên tắc này được ghi thành quyết định tại
  [ADR-0001](../adr/0001-client-side-first.md) và chi tiết hoá trong
  [privacy-and-data-handling](../01-product/privacy-and-data-handling.md).

## 2. Stack đã chốt theo giai đoạn

| Lớp | Công nghệ | Giai đoạn | Ghi chú |
|---|---|---|---|
| Web | Nuxt 4 + Nuxt UI v4, prerender trang công cụ | GĐ0 | SEO là kênh tăng trưởng chính; editor là client island |
| PWA | Service worker, cài đặt được, dùng offline | GĐ0–GĐ1 | Cùng codebase web, không làm app mobile riêng |
| Diff engine (đầu) | jsdiff (npm `diff`) trong Web Worker | GĐ1 | Đủ cho text/code; xem ngưỡng chuyển WASM ở mục 6 |
| Diff engine (sau) | Rust crate `similar` biên dịch WASM | Khi benchmark chứng minh cần | Histogram/patience, deadline, file lớn |
| Trích xuất định dạng | pdf.js, SheetJS CE, PapaParse, pixelmatch, jsondiffpatch | GĐ2 | Tất cả phía client, chi tiết ở [import-export-formats](import-export-formats.md) |
| Backend | Rust Axum + Tokio + sqlx + PostgreSQL | GĐ3 | Modular monolith, chỉ account/share/history/billing |
| Desktop | Tauri 2, dùng chung frontend + diff core | GĐ5 | Offline, file lớn, diff thư mục |
| API/team | Mở rộng backend GĐ3 | GĐ4 | Workspace, API key, webhook, tích hợp GitHub |

Quyết định tương ứng: [ADR-0002](../adr/0002-nuxt4-prerender-seo.md),
[ADR-0003](../adr/0003-diff-engine-worker-wasm.md),
[ADR-0006](../adr/0006-rust-axum-backend-phase3.md),
[ADR-0008](../adr/0008-pwa-tauri-desktop.md).

Định danh và comment trong code dùng tiếng Anh chuyên nghiệp; chuỗi
hiển thị cho người dùng và tài liệu dùng tiếng Việt (giao diện có
thể bổ sung tiếng Anh theo [ADR-0009](../adr/0009-seo-tool-pages-i18n.md)).

## 3. Sơ đồ thành phần

```text
┌──────────────────────────────────────────────────────────────┐
│ Trình duyệt / PWA (GĐ0+)        Desktop Tauri 2 (GĐ5)        │
│ ┌────────────────────────────┐  ┌──────────────────────────┐ │
│ │ Nuxt 4 UI (prerender SEO)  │  │ Cùng frontend Nuxt       │ │
│ │ - trang công cụ theo cặp   │  │ - kéo-thả file/thư mục   │ │
│ │   định dạng, hướng dẫn     │  │ - file lớn, offline      │ │
│ │ - editor hai phía, merge   │  └────────────┬─────────────┘ │
│ └────────────┬───────────────┘               │ Tauri command│
│              │ postMessage                   │ (Rust native)│
│ ┌────────────▼───────────────┐  ┌────────────▼─────────────┐ │
│ │ Web Worker: diff engine    │  │ Rust core native         │ │
│ │ - jsdiff (GĐ1)             │  │ - crate similar          │ │
│ │ - Rust similar WASM (sau)  │  │ - hash cây thư mục       │ │
│ │ - parser PDF/Excel/CSV/JSON│  └──────────────────────────┘ │
│ │ - pixelmatch cho ảnh       │                               │
│ └────────────────────────────┘                               │
│ Lưu trữ cục bộ: IndexedDB (lịch sử, cài đặt) — không rời máy │
└──────────────────────────┬───────────────────────────────────┘
                           │ HTTPS, chỉ từ GĐ3, chỉ metadata
                           │ + blob share đã mã hoá phía client
┌──────────────────────────▼───────────────────────────────────┐
│ Backend Rust Axum + PostgreSQL (GĐ3+) — lớp phụ              │
│ auth · profile · share (blob mã hoá) · history · billing     │
│ team/API/webhook (GĐ4) · đồng bộ desktop/AI job (GĐ5)        │
└──────────────────────────────────────────────────────────────┘
```

Điểm cần đọc kỹ trong sơ đồ: mũi tên duy nhất ra khỏi máy người
dùng nằm ở GĐ3 và chỉ mang metadata cùng blob đã mã hoá. Luồng so
sánh thuần (GĐ0–GĐ2) không có mũi tên nào ra mạng ngoài việc tải
trang tĩnh và tài nguyên ứng dụng.

## 4. Monorepo đích

```text
diffviet/
  apps/
    web/            # Nuxt 4 + Nuxt UI v4, prerender + PWA
    desktop/        # Tauri 2 (GĐ5), nhúng bản build của apps/web
    server/         # Rust Axum (GĐ3), modular monolith
  packages/
    diff-core/      # Giao diện diff dùng chung: kiểu dữ liệu hunk,
                    # tuỳ chọn ignore, hợp đồng worker (tiếng Anh)
    diff-worker/    # Web Worker bọc jsdiff, sau là WASM similar
    format-parsers/ # Trích xuất JSON/YAML/CSV/Excel/PDF/DOCX/ảnh
    ui/             # Component Vue dùng chung web/desktop
  crates/
    diff-engine/    # Rust bọc similar; biên dịch WASM cho web,
                    # native cho Tauri/server khi cần (GĐ5/GĐ4)
  docs/             # Bộ docs này
```

Nguyên tắc chia gói:

- `diff-core` không phụ thuộc DOM, Vue hay Tauri; nó định nghĩa hợp
  đồng dữ liệu (hunk, dòng, tuỳ chọn) để web, desktop và API công
  khai (GĐ4) nói cùng một ngôn ngữ.
- Parser định dạng tách khỏi engine: parser biến file thành cấu trúc
  so sánh được (dòng text, cây JSON, bảng cell, ảnh pixel), engine
  chỉ so cấu trúc. Nhờ vậy thêm định dạng mới không đụng thuật toán.
- `apps/server` không chứa logic diff ở GĐ3. API diff công khai ở
  GĐ4 là ngoại lệ có chủ đích, dùng lại `crates/diff-engine`, và
  phải ghi rõ trong tài liệu API rằng nội dung gửi qua API là do
  người gọi chủ động gửi, khác cam kết mặc định của web.

## 5. Ranh giới Web Worker

- Mọi phép tính diff và parse file nặng chạy trong Web Worker,
  không bao giờ trên main thread. Main thread chỉ render kết quả
  theo kiểu virtual scroll và nhận sự kiện người dùng.
- Hợp đồng worker: nhận `{ id, kind, left, right, options }`, trả
  `{ id, hunks, stats }` hoặc lỗi có mã; hỗ trợ huỷ theo `id` và
  deadline phía client (chi tiết ở
  [diff-engine-and-algorithms](diff-engine-and-algorithms.md)).
- File được chuyển vào worker dạng `ArrayBuffer` transferable để
  tránh sao chép bộ nhớ; kết quả hunk là dữ liệu thuần, không chứa
  HTML. Việc render luôn escape nội dung người dùng (xem
  [security-rules](../04-security-privacy/security-rules.md)).
- Worker không có quyền truy cập mạng theo thiết kế: không fetch
  nội dung người dùng đi đâu cả. CSP của trang phải chặn kết nối
  ngoài danh sách cho phép; analytics (nếu có) chỉ gửi sự kiện
  không chứa nội dung, theo
  [analytics-events](../06-operations-customers/analytics-events.md).

## 6. Ranh giới WASM và ngưỡng kích hoạt

Giai đoạn đầu dùng jsdiff vì đơn giản, bundle nhẹ, đủ nhanh cho
text thông thường. Chuyển sang Rust `similar` biên dịch WASM khi
benchmark trên corpus chuẩn chứng minh một trong các điều sau:

- File text/code cỡ 5 MB hoặc khoảng 100.000 dòng mỗi phía cho thời
  gian diff vượt ngưỡng trải nghiệm đã chốt trong
  [nonfunctional-requirements](../05-quality-process/nonfunctional-requirements.md)
  trên máy tầm trung.
- Nhu cầu thuật toán histogram/patience cho code refactor trở thành
  tính năng được người dùng yêu cầu thật, không phải suy đoán.
- Desktop Tauri (GĐ5) cần cùng một engine native, và việc duy trì
  hai engine (JS cho web, Rust cho desktop) gây lệch kết quả.

Khi chuyển, jsdiff vẫn giữ vai trò dự phòng nếu WASM không tải
được. Quyết định và ngưỡng đo ghi tại
[ADR-0003](../adr/0003-diff-engine-worker-wasm.md); quy trình
benchmark ở [test-plan](../05-quality-process/test-plan.md).

## 7. Ranh giới Tauri desktop (GĐ5)

- Desktop tái dùng nguyên frontend web; phần native chỉ làm những
  việc trình duyệt không làm tốt: đọc file rất lớn theo luồng, băm
  và so cây thư mục đệ quy, tích hợp kéo-thả từ hệ điều hành, hoạt
  động offline hoàn toàn.
- Diff core native là cùng crate Rust với bản WASM, tránh hai hành
  vi diff khác nhau giữa web và desktop.
- Desktop không tự ý đồng bộ nội dung lên server. Đồng bộ cài đặt
  và lịch sử (nếu người dùng bật) đi qua endpoint GĐ5 trong
  [api-specification](api-specification.md), vẫn theo nguyên tắc
  blob mã hoá cho nội dung diff đã lưu.

## 8. Backend từ GĐ3: modular monolith nhỏ

Backend GĐ3 là một tiến trình Axum duy nhất (`apps/server`) với
các module `identity`, `share`, `history`, `billing`, sau đó thêm
`team`, `api-keys`, `webhooks`, `admin` ở GĐ4. Không microservice,
không đa tenant kiểu nền tảng lớn: workspace team ở GĐ4 là lớp nhẹ
trên tài khoản cá nhân.

- Trạng thái thực tế GĐ3: kho in-memory cho dev/test; đặt
  `DATABASE_URL` thì PostgreSQL + sqlx là nguồn sự thật (DB thật
  kiểm qua CI service `postgres:16-alpine` với `TEST_DATABASE_URL`).
  Chưa deploy production, chưa chốt domain/hạ tầng.
- Xác thực: Argon2id + cookie session/refresh rotation + CSRF,
  không JWT. Verify/reset email qua dev outbox (email thật chưa
  tích hợp); OAuth Google/GitHub là khung tắt khi thiếu credential;
  billing chỉ mock khung vì giá/nhà cung cấp chưa chốt.
- Dữ liệu server chỉ gồm tài khoản, metadata share/bình luận, blob
  mã hoá, lịch sử/thư mục đã lưu, thuê bao mock và (GĐ4) team/API
  key. Mô hình chi tiết ở [data-model](data-model.md), endpoint ở
  [api-specification](api-specification.md) (65 endpoint toàn lộ
  trình, GĐ3 là 43 gồm health/version).
- Không Redis/S3 ở GĐ3: rate-limit/quota đếm trong tiến trình/DB,
  blob mã hoá nằm trong DB; chỉ thêm khi tải thật chứng minh cần,
  theo [platform-rules](platform-rules.md).
- Share link mã hoá phía client: khoá nằm trong fragment của URL,
  server chỉ lưu blob mã hoá và metadata hết hạn, không đọc được
  nội dung. Xem [ADR-0005](../adr/0005-share-link-encryption-expiry.md).

## 9. Triển khai theo giai đoạn

| Giai đoạn | Hạ tầng | Ghi chú |
|---|---|---|
| GĐ0–GĐ2 | Static hosting + CDN | Prerender Nuxt, PWA; chi phí gần như chỉ tên miền/CDN |
| GĐ3 | Thêm 1 máy chủ Axum + PostgreSQL (chưa deploy) | Sao lưu, TLS, cleanup share hết hạn; chờ Walter chốt domain/hạ tầng/giá |
| GĐ4 | Cùng máy chủ, thêm hàng đợi webhook nếu cần | API công khai có quota và rate-limit |
| GĐ5 | Kênh phát hành desktop (ký số, cập nhật) | Theo [app-release-rules](../06-operations-customers/app-release-rules.md) |

Chi tiết vận hành ở
[deployment-and-operations](../06-operations-customers/deployment-and-operations.md).
Không triển khai production khi chưa có lời chốt của Walter, theo
quy trình chung của dự án.

## 10. Giới hạn đã biết và quyết định mở

- Trần kích thước file phía client phụ thuộc RAM trình duyệt; số
  cụ thể theo định dạng và gói là **giả định chưa chốt**, xem
  [import-export-formats](import-export-formats.md) và
  [pricing-and-packages](../01-product/pricing-and-packages.md).
- Editor sửa trực tiếp chọn CodeMirror 6 hay Monaco là quyết định
  mở, ghi tại [ADR-0004](../adr/0004-editor-codemirror-vs-monaco.md);
  tiêu chí chính là kích thước bundle ảnh hưởng tốc độ trang SEO.
- Thanh toán quốc tế hay nội địa chưa chốt, xem
  [external-integrations](external-integrations.md).
- Tên sản phẩm DiffViet đã chốt; đổi tên sau này không ảnh hưởng kiến
  trúc nhưng phải kiểm tra trùng lặp thương hiệu/tên miền trước khi
  công khai, theo [risk-register](../06-operations-customers/risk-register.md).
