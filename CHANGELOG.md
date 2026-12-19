# Changelog

Mọi thay đổi đáng chú ý của DiffViet được ghi tại đây.

Định dạng theo [Keep a Changelog](https://keepachangelog.com/vi/1.1.0/) và
dự án tuân theo [Semantic Versioning](https://semver.org/lang/vi/). Phiên
bản bắt đầu từ **1.0.0**; giai đoạn tài liệu khởi tạo chưa có mã nguồn ứng
dụng nên các mục dưới đây ghi thay đổi tài liệu và quyết định sản phẩm.

## [Unreleased]

### Changed (bù bookkeeping + README trạng thái 87 công cụ, 20/12/2026)

- README cập nhật trạng thái hiện tại 20/12/2026: 87 công cụ IT tại
  `/cong-cu` đã live, khung Ảnh 9 chế độ/OCR, khung Tài liệu/Excel,
  service worker tự cập nhật, bỏ CodeMirror, repo public.
- `scripts/create_it_tools_issues.py` bù bookkeeping qua workflow
  `tao-issue-cong-cu.yml`: log bug issue service worker giữ bản cũ +
  focus vùng ảnh lệch 18/12/2026 (đã sửa, đóng completed) và đóng
  issue trùng #84 (locale en/zh, bỏ CDN, smoke test — đã có ở issue
  rà soát đã đóng completed, commit `cb981e6`).

### Added (86 công cụ IT tham khảo IT-Tools, 19/12/2026)

- Trang danh mục `/cong-cu` + tìm kiếm không dấu, header thêm mục Công cụ,
  mỗi công cụ route riêng `/cong-cu/<slug>` SEO, chạy 100% client-side.
- Toàn bộ 86 công cụ của CorentinTh/it-tools (upstream GPL-3.0; DiffViet
  clean-room tự viết tiếng Việt, không sao chép code/giao diện/nội dung):
  mã hoá/băm/JWT/OTP/RSA/BIP39/bcrypt, chuyển đổi JSON/YAML/TOML/XML/CSV,
  màu/ngày giờ/cơ số, mạng IPv4/IPv6/MAC/IBAN/phone, QR/WiFi QR, regex,
  crontab, Docker, meta tag, camera recorder, PDF signature...; text-diff
  và json-diff dùng khung diff sẵn có.
- Catalog/plan tại `docs/01-product/it-tools-catalog.md`; issue từng nhóm
  qua `scripts/create_it_tools_issues.py` + workflow `tao-issue-cong-cu.yml`.
- CSP mở thêm cdn.jsdelivr.net cho thư viện lazy (OCR) và camera/micro
  (self) cho camera recorder.

### Changed (rà soát công cụ IT + SVG chữ gõ, 19/12/2026)

- Khung trang Công cụ (danh mục/chi tiết/nút bấm) theo locale vi/en/zh,
  link danh mục và link quay lại giữ locale; nội dung công cụ tiếng Việt.
- Bỏ phụ thuộc CDN jsdelivr cho bcrypt/BIP39/QR: vendor thư viện vào repo
  (`apps/web/app/utils/it-tools/vendor/`, bcryptjs BSD-3, bip39 ISC,
  qrcode + dijkstrajs + encode-utf8 MIT, kèm LICENSE/attribution), nạp
  lazy, chạy offline 100% tại trình duyệt. CSP vẫn giữ cdn.jsdelivr.net
  vì OCR ảnh (Tesseract) còn nạp từ CDN.
- Smoke test cả 85 compute công cụ với dữ liệu mẫu
  (`apps/web/tests/it-tools.test.ts`).
- Thêm công cụ `typing-svg-generator` (tham khảo tính năng
  denvercoder1/readme-typing-svg, tự viết SMIL): nhiều dòng chữ gõ,
  font/cỡ/màu/nền/tốc độ/căn giữa, xem trước trực tiếp, tải SVG +
  markdown nhúng README. Tổng 87 công cụ.

### Added (UI Tài liệu + Excel kiểu khung Ảnh, sample hợp đồng/sổ đăng ký, 18/12/2026)

- Khung Tài liệu: thanh chế độ Văn bản giàu định dạng / Văn bản thường /
  Redline / Hình ảnh trang / OCR / Chi tiết file; hai cột trang đồng bộ
  cuộn, điều hướng trang, zoom; đoạn khác tô sáng tại chỗ; panel thẻ
  thay đổi (Thêm/Xoá/Thay, Trước/Sau, nút ↑/↓ + phím mũi tên, ấn thẻ
  nhảy tới trang/vị trí); tuỳ chọn Thông minh/Từ/Ký tự, bỏ qua khoảng
  trắng/hoa thường. Sample: cặp PDF hợp đồng 5 trang tự soạn tiếng Việt
  (font nhúng), thay đổi rải mọi trang.
- Khung Excel: chế độ Bảng / Theo dòng / Chi tiết file; xem
  Redline/Gốc/Đã đổi; tuỳ chọn Chuẩn/Công thức, Thông minh/Từ/Ký tự,
  khớp cột theo tiêu đề, khoá hàng, bỏ qua khoảng trắng/hoa thường, ẩn
  hàng/cột không đổi; panel thẻ thay đổi (Sửa/Thêm/Xoá + địa chỉ ô,
  nút ↑/↓ + phím mũi tên, ấn thẻ nhảy tới ô). Parser XLSX/ODS nay giữ
  lưới công thức. Sample: sổ đăng ký XLSX 40 hàng + sheet Tổng hợp.

### Added (OCR + chi tiết file khung Ảnh, chuyển vùng, 18/12/2026)

- Thanh chế độ ảnh thành 9 tab kèm icon: Hai ảnh / Mờ dần / Nhấp nháy /
  Trượt / Tô sáng vùng khác / Trừ ảnh / OCR giàu định dạng / OCR văn
  bản / Chi tiết file.
- Chi tiết file: hai cột ảnh thu nhỏ + loại file, dung lượng, chiều
  rộng/cao, độ phân giải dpi (PNG pHYs, JPEG JFIF, EXIF) và EXIF; giá
  trị khác nhau tô sáng.
- OCR tại trình duyệt (TextDetector nếu có, không thì Tesseract.js
  vie+eng nạp lazy từ CDN khi mở tab OCR lần đầu; ảnh không gửi lên
  máy chủ): OCR văn bản diff chữ hai cột, OCR giàu định dạng tô sáng
  khối chữ khác trên ảnh kèm danh sách khối.
- Danh sách thay đổi thêm nút ↑/↓ và phím mũi tên lên/xuống chuyển
  vùng trước/sau, thẻ đang chọn cuộn vào tầm nhìn.

### Fixed (cache service worker giữ bản cũ, 18/12/2026)

- Bản deploy mới tự thay bản cũ không cần Ctrl+F5: service worker
  luôn kiểm tra bản mới bỏ qua HTTP cache, tiếp quản ngay và trang tự
  tải lại một lần; HTML và file URL cố định (ảnh mẫu, manifest) lấy
  từ mạng trước, cache chỉ làm dự phòng offline.

### Removed (modal 10 ví dụ mẫu, 18/12/2026)

- Bỏ modal chọn 10 ví dụ mẫu; nút ví dụ mỗi khung nạp một mẫu của
  khung đó như trước (text hợp đồng, ảnh cặp thumbnail 10 điểm khác
  nhau, Excel/tài liệu/thư mục mẫu riêng).

### Fixed (Tới vùng ảnh lệch, Space fit, 18/12/2026)

- Nút "Tới vùng" trong Danh sách thay đổi đưa tâm vùng đúng vào giữa
  khung xem cả ngang lẫn dọc, tính cả letterbox object-contain và góc
  xoay; từ chế độ Hai ảnh nó chuyển sang Trượt (vẫn thấy cả hai bản
  hai bên đường cắt) để vùng đủ lớn thay vì hai bản nhỏ sát hai mép
  khung. Viền nét đứt vùng khớp vị trí thật trên ảnh.
- Thanh zoom bỏ số độ xoay; phím Space vừa khung/đặt lại khung ảnh
  (không cướp Space khi đang gõ hoặc focus nút/ô nhập).

### Changed (UI ảnh, tự so sánh khung file, 4–5 bản cuộn ngang, 18/12/2026)

- Khung Ảnh làm lại: thanh chế độ Hai ảnh / Mờ dần / Nhấp nháy / Trượt /
  Tô sáng vùng khác / Trừ ảnh, zoom đồng bộ (thanh trượt, lăn chuột quanh
  con trỏ, kéo pan, xoay 90°), panel "Danh sách thay đổi" gom vùng pixel
  khác nhau kèm ảnh cắt gốc/mới và nút tới từng vùng. Khi có kết quả,
  phần kết quả đẩy lên trên ô nạp file và khung xem ảnh cao 72vh.
- Cả 4 khung file (Ảnh/Tài liệu/Excel/Thư mục): bỏ nút So sánh — nạp đủ
  2 file là tự so sánh, đổi file/sửa tuỳ chọn tự chạy lại; bỏ dòng tên
  file và các nhãn trùng; nút đổi/xoá file chỉ hiện khi hover/focus vào
  ô đã nạp.
- So sánh 4–5 bản: giữ độ rộng khung như 3 bản, cột giữ bề rộng tối
  thiểu và cuộn ngang, cột Bản gốc dính trái, chữ ngắt theo từ không cắt
  giữa số.
- Nút ví dụ khung Ảnh nạp hai ảnh mẫu thật đóng gói sẵn
  (`public/samples/sample-anh-goc.jpg` / `sample-anh-moi.jpg`, bản mới
  vẽ thêm 10 điểm khác nhau tách biệt, danh sách thay đổi ra đúng
  10 vùng) thay mẫu vẽ canvas.
- Bỏ nút copy patch (tải patch vẫn trong menu tải xuống) và nhãn
  "Thay đổi x/y" trên hàng badge/bảng kết quả.

### Changed (header tab, dropzone khung file, bảng nhiều bản, 18/12/2026)

- Header thành tab Text / Ảnh / Tài liệu / Excel / Thư mục, tab đang mở
  tô nổi; bỏ link JSON/Code riêng trên header (trang vẫn vào trực tiếp
  được cho SEO). Icon sáng/tối dùng SVG mặt trời/mặt trăng riêng.
- Khung Ảnh/Tài liệu/Excel/Thư mục: bỏ hàng tab mode, mỗi ô chưa nạp
  file là vùng kéo-thả có icon, dòng định dạng hỗ trợ và nút Chọn file
  (Thư mục thêm Chọn thư mục); số bản so sánh chuyển vào nút setting mở
  modal Tuỳ chọn như khung text.
- Kết quả 3+ bản thành một bảng nhiều cột (mỗi bản một cột, badge thống
  kê riêng từng bản), chọn dòng từ bất kỳ bản nào vào kết quả merge,
  nút lấy cả khối theo từng bản.
- Lịch sử dạng timeline dọc (chấm mốc, "x phút trước", mục mới nhất nổi
  bật); khôi phục mục lịch sử không còn tạo version trùng.
- Badge thống kê không còn hiện tổng số dòng bên ngoài, chỉ trong popup
  khi hover/focus.

### Added (undo/redo, tuỳ chọn Hiển thị/Xử lý, badge thống kê, 18/12/2026)

- Undo/redo trên thanh công cụ và cụm nút Kết quả merge (Ctrl+Z /
  Ctrl+Shift+Z / Ctrl+Y ngoài ô nhập; trong ô nhập giữ undo gõ chữ của
  trình duyệt): hoàn tác sửa nội dung, nạp file/link/mẫu, biến đổi văn
  bản và quyết định merge từng dòng/khối.
- Modal Tuỳ chọn so sánh tổ chức lại Hiển thị / Xử lý: bố cục, so sánh
  tự động khi gõ (tắt thì hiện nút So sánh), ẩn thay đổi khoảng trắng,
  ẩn dòng không đổi, ngắt dòng, độ chính xác, ngôn ngữ, số bản,
  engine/thuật toán, cấu trúc; đổi giao diện màu chữ/nền + đậm/nghiêng/
  gạch chân/gạch ngang cho dòng/đoạn xoá-thêm-sửa (miễn phí, khôi phục
  mặc định được); bỏ qua dấu ngoặc kép/gạch ngang các kiểu, quy tắc bỏ
  qua từ/cụm tuỳ chỉnh; biến đổi văn bản (chữ thường, sắp xếp dòng,
  nối dòng, cắt khoảng trắng). Tuỳ chọn mới lưu vào `diffDefaults` khi
  đăng nhập, khách dùng mặc định.
- Thống kê thay đổi dạng badge hai phía (đỏ dòng xoá / xanh dòng thêm /
  hổ phách dòng sửa) kèm tổng dòng, nút copy từng bản, popup chi tiết
  dòng/ký tự kèm %; nút tới thay đổi đầu tiên (Alt+Home).

### Removed (editor CodeMirror, 18/12/2026)

- Bỏ editor CodeMirror MergeView và hai nút chuyển editor; ô nhập
  thường là editor duy nhất. Gỡ dependency `@codemirror/*` (chunk
  lazy ~304 KB, gzip ~97 KB).

### Added/Removed (số bản so sánh, bỏ trang Merge 3 chiều, 18/12/2026)

- Setting "Số bản so sánh": DiffTool (text/code/JSON/CSV/log/markdown)
  chọn 2-5 bản trong modal Tuỳ chọn so sánh, FormatTool
  (JSON/YAML/XML/CSV/Excel/PDF/Word/PPT/ảnh/thư mục) và GitHub/URL
  diff chọn 2-4 bản. Mỗi bản thêm so với bản gốc trong panel kết quả
  riêng (thống kê, tô sáng, click copy dòng); cặp gốc-mới giữ đầy đủ
  merge từng dòng/khối, tải và điều hướng. Đổi số bản không mất nội
  dung đã nhập; DiffTool lưu `versionCount` vào `diffDefaults` tự lưu
  khi đăng nhập.
- Bỏ trang Merge 3 chiều (`/merge`, vi/en/zh) theo quyết định của
  Walter: gỡ link header, route/prerender và sitemap. Logic merge3
  trong diff-core/CLI/desktop file lớn giữ nguyên.

### Changed (đồng bộ layout kết quả, 18/12/2026)

- Phần kết quả mọi khung cùng một chuẩn: khung bo góc, hàng tiêu đề
  "Kết quả ..." + tên file, nút copy + dropdown tải + phóng to căn
  phải trên hàng tiêu đề, số dòng, click nội dung copy toàn bộ
  (kéo bôi đen không copy đè), badge "Đã copy toàn bộ". Áp dụng cho
  kết quả merge của DiffTool/MergeTool (EditorPane readonly dùng
  chung), kết quả định dạng (copy/tải chuyển lên hàng tiêu đề) và
  GitHub diff/share viewer (panel `ResultPanel` dùng chung).

### Changed (tuỳ chọn so sánh tự lưu theo tài khoản, 18/12/2026)

- Modal Tuỳ chọn so sánh không còn tràn ngang (nhãn trên, select
  w-full, grid 2 cột, `min-w-0`). Bỏ nút lưu profile: đã đăng nhập
  thì tuỳ chọn tự lưu (debounce) vào `diffDefaults` phía server qua
  `PATCH /profile/settings` và nạp lại khi mở công cụ; khách (kể cả
  bản GitHub Pages không backend) luôn dùng mặc định, không còn lưu
  `diffviet-profile` trong localStorage.

### Added (SEO cho bản GitHub Pages, 18/12/2026)

- `apps/web/public/robots.txt` + `sitemap.xml` (66 URL công khai
  vi/en/zh: trang chủ, 14 trang công cụ, merge, GitHub diff, giới
  thiệu/privacy/terms, desktop; không có account/admin/team/share),
  canonical + `og:url` theo từng route, hreflang tuyệt đối dạng
  trailing-slash, OG/Twitter title/description theo từng trang,
  `og:image`/`twitter:image` icon 512. Origin canonical mặc định là
  <https://thang1834.github.io/diffviet>, đổi bằng
  `NUXT_PUBLIC_SITE_URL` khi có domain riêng. Account/share-new thêm
  `noindex`. Lưu ý: crawler chỉ đọc `robots.txt` ở gốc host nên bản
  trong `/diffviet/` chưa có hiệu lực chặn thật trên Pages (trang
  riêng vẫn có meta `noindex`); sitemap nộp thủ công qua Search
  Console. Test `apps/web/tests/seo.test.ts` ghim sitemap/robots với
  danh sách trang công cụ. CI chạy thêm trên nhánh `claude/**` để
  kiểm chứng đúng head trước khi gộp `main`.


### Fixed (ghép cặp dòng trùng lặp, 18/12/2026)

- Hậu xử lý `realignRows` trong diff-core (dùng chung jsdiff + WASM):
  dòng xoá/thêm bị ngăn bởi dòng bằng nhau trùng lặp được trượt căn lại
  thành cặp sửa khi giống nhau, vd `aaa/a/a/a -> a/b/a/a/a` giờ là
  ~1 dòng sửa +1 dòng thêm thay vì -1 xoá +2 thêm. Cặp sửa mới yêu cầu
  độ tương đồng tối thiểu nên dòng khác hẳn nhau không bị ghép bừa.

### Added (GitHub Pages, 18/12/2026)

- Workflow `.github/workflows/pages.yml` deploy bản web tĩnh lên
  <https://thang1834.github.io/diffviet/> (push `main` chạm
  `apps/web/**`/`packages/**` hoặc chạy tay). Base path cấu hình qua
  `NUXT_APP_BASE_URL` (mặc định `/`, Pages đặt `/diffviet/`); service
  worker/manifest/hreflang/share URL đều theo base. Pages chỉ có diff
  client-side + PWA, tính năng backend tắt vì không có `apps/server`.


### Added (hoàn thiện 12 mục còn mở, 17/12/2026)

- Web: CodeMirror MergeView lazy-load thật (#19, chunk 96.846 B gzip,
  fallback textarea, E2E Chromium), PDF vector Bézier/clipping/
  transform/màu/text + slider canvas theo trang (#32, giới hạn
  shading/Form XObject/object stream ghi rõ), extension MV3 load
  unpacked Chromium E2E 7/7 + zip reproducible (#70), VS Code
  .vsix + test-electron headless xanh (#72), PWA share target E2E
  local + sửa bug đăng ký service worker (#74).
- Desktop: Tauri dialog/mở-lưu file, UI đồng bộ thư mục (#66) và
  file lớn tiến trình/huỷ + merge3 (#67), workflow
  `.github/workflows/desktop.yml` build installer unsigned
  linux/windows/macos (#65, đóng khi CI build GUI xanh; ký số là
  bước phát hành cần chứng thư).
- Server: OAuth Google/GitHub PKCE + email verified policy (#43),
  Stripe Checkout/Paddle/VietQR EMVCo + webhook verify chữ ký +
  subscription lifecycle, giá cấu hình `BILLING_PRICE_*` seed giả
  định sửa được (#49/#50), AI OpenAI-compatible/Gemini consent từng
  lần enforce server+client (#69). Tất cả tắt mặc định khi thiếu
  cấu hình, chưa kiểm chứng provider live, không thu tiền thật.

### Added (GĐ5)

- GĐ5 (tính năng 65–74), **chưa deploy/ký/publish**: `crates/diffviet-core`
  (quét/so cây thư mục chống symlink escape/traversal, kế hoạch đồng bộ
  dry-run + apply có backup không xoá file, file lớn stream hash dòng +
  diff deadline, merge 3-way `similar`), CLI `apps/cli` binary
  `diffviet` (file/thư mục, unified, `--stat/-w/-i/--large/--json`,
  `sync`, `merge3`, exit 0/1/2), khung desktop Tauri 2
  `apps/desktop` (commands headless test xanh; GUI chưa compile trên
  máy thiếu libgtk/webkit dev, identifier placeholder, chưa installer),
  WASM core `packages/diff-wasm` (`similar` myers/patience/histogram,
  artifact 428.427 B/gzip 85.311 B, worker chọn WASM + jsdiff fallback,
  benchmark thật — patience mặc định vì histogram suy biến khi sửa rải
  rác), AI tóm tắt opt-in tắt mặc định + đồng ý từng lần + mock cục bộ
  (chưa chốt provider/giá), extension MV3 `apps/extension` (side panel
  diff cục bộ, zip đóng gói, chưa store), VS Code extension khung
  `apps/vscode-extension` (chưa chạy VS Code thật/marketplace), i18n zh
  fallback zh→en→vi + route `/zh`, PWA share target (chưa thử thiết bị).
- Rà soát mục cũ: OIDC (61) verify RS256/JWKS + cấp phiên khi email
  verified, migration `0003_oidc_provider.sql`; API file (56) thêm
  PNG/JPEG decode chống bomb; PDF (32) primitive vector subset +
  `diffPdfPrimitives`; CodeMirror (19) đánh giá bundle trong
  `docs/03-backend-data/codemirror-evaluation.md`, chưa tích hợp.
  OAuth (43), thanh toán (49/50) giữ khung chờ credential/giá.

### Added (GĐ4)

- GĐ4 (tính năng 53–64), **chưa deploy**: workspace team + vai trò
  owner/admin/member/viewer + mời qua token hash/hết hạn (mail dev
  outbox), quyền share trong team (view/comment/edit, thu hồi,
  share thuộc workspace, kiểm quyền mọi endpoint share/comment);
  API key hash/prefix/scope/thu hồi + API diff text/JSON và file
  (csv/docx/xlsx/pdf text-layer/ảnh PPM-PGM-RGBA; định dạng chưa
  port trả lỗi rõ ràng — 56 một phần), quota credit theo gói giả
  định, nội dung API không lưu; webhook HMAC-SHA256 + retry 3 lần
  + log giao hàng không nội dung; merge 3-way diff-core + UI chọn
  từng xung đột; GitHub diff tại client (token chỉ sessionStorage);
  so file từ URL qua proxy chống SSRF; profile so sánh team +
  version conflict; báo cáo usage team/API + cảnh báo quota; quản
  trị nền tảng quota/khoá tài khoản/audit log. SSO OIDC (61) là
  khung discovery/authorize/code-exchange/JWKS, chưa verify chữ ký
  id_token nên không cấp phiên; SAML chưa làm. Migration
  `0002_phase4.sql` (không sửa migration cũ). Giá/payment/domain/
  license vẫn chưa chốt.

### Added (GĐ3)

- GĐ3 (tính năng 41–52) đang triển khai, **chưa deploy**: backend
  Rust Axum `apps/server` modular monolith — kho in-memory cho
  dev/test, PostgreSQL + sqlx khi đặt `DATABASE_URL` (DB thật kiểm
  qua CI service `postgres:16-alpine`); đăng ký/đăng nhập email
  Argon2id, cookie session + refresh rotation + CSRF, xác thực
  email/đặt lại mật khẩu qua dev outbox (email thật chưa tích hợp);
  hồ sơ/cài đặt đồng bộ kèm version chống ghi đè; share blob mã
  hoá phía client + băm mật khẩu + `maxViews` + thu hồi/gia hạn +
  cleanup share hết hạn; bình luận mã hoá trên share (52); lịch sử
  mã hoá + thư mục + xung đột version 409; quota/rate-limit cấu
  hình qua biến môi trường (con số giả định chưa chốt). Web UI
  account/share nối API qua `NUXT_PUBLIC_API_BASE_URL`. CI thêm job
  Rust (fmt/clippy/test + PostgreSQL service) và test web nếu có;
  root scripts `server:dev`/`server:test`/`server:check`;
  `.env.example` viết lại theo biến server thật dùng (bỏ JWT/S3/
  Redis). API đặc tả cập nhật 65 endpoint toàn lộ trình (GĐ3: 43
  gồm health/version, 1 dev-only).
- GĐ3 khung/Refs, chưa phải tính năng thật: OAuth Google/GitHub
  (43) là khung tắt khi thiếu credential, chưa kiểm chứng thật;
  gói Pro/thanh toán (49) và quản lý gói/biên nhận (50) chỉ billing
  mock khung (`PAYMENT_PROVIDER=mock`) — giá, nhà cung cấp thanh
  toán, domain và license **chưa chốt**, không thu tiền thật.

### Added (GĐ0–GĐ2)

- GĐ2 (tính năng 27–40, trừ phần render vector của 32): package
  `packages/format-core` parser tự viết không dependency ngoài —
  JSON/YAML/XML semantic diff theo path, CSV/TSV theo hàng/ô + khoá
  hàng, Excel XLSX/XLS/ODS theo sheet/ô, PDF diff text theo trang +
  slider ảnh raster nhúng, DOCX theo đoạn/bảng/định dạng cơ bản, PPTX
  theo slide, ảnh pixel slider/fade/blink/overlay + % lệch + cụm vùng
  lệch + EXIF + xuất PNG, thư mục/ZIP cây file + hash SHA-256, nhận
  diện mã hoá UTF-8/UTF-16/Windows-1258 + CRLF/LF, file lớn theo tầng,
  xuất báo cáo HTML/PDF tự chứa. UI FormatTool kéo-thả tự nhận diện
  định dạng, parser nặng chạy Web Worker và lazy-load theo định dạng;
  thêm trang SEO yaml/xml/excel/pdf/word/powerpoint/image/folder
  (72 route prerender). Corpus bổ sung ảnh/PDF (đóng #8). Chưa làm:
  render trang PDF vector (#32 một phần), CodeMirror merge (#19, giữ
  ngân sách bundle), YAML anchor/alias.

- GĐ0+GĐ1 (tính năng 1–26): web Nuxt 4 + Nuxt UI v4 prerender trang công
  cụ SEO (text/code/json/csv/log/markdown, vi/en), design system + dark
  mode, PWA offline, diff core TypeScript (jsdiff trong Web Worker có
  huỷ): side-by-side/unified, refine dòng/từ/ký tự, ignore
  whitespace/case/dòng trống/dấu tiếng Việt/NFC-NFD/regex tuỳ chỉnh,
  syntax highlight nhẹ, sửa trực tiếp, merge từng hunk + undo, fold,
  điều hướng/phím tắt/thống kê, xuất patch/HTML/text, lịch sử IndexedDB,
  profile cài đặt, share qua URL fragment nén. CSP chặt, không analytics
  bên thứ ba. CI thêm typecheck/test/build; corpus + benchmark diff
  engine; script đo bundle.

## [1.0.0] - 2026-12-17

Khởi tạo tài liệu dự án DiffViet (đã chốt tên DiffViet) — công cụ so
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
