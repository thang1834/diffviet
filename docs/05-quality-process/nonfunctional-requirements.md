# Yêu Cầu Phi Chức Năng — DiffViet

> Mọi ngưỡng số trong file này là **mục tiêu giả định** cho bản 1.0.0, cần
> benchmark trên máy thật ở GĐ0/GĐ1 rồi chốt lại. Ngưỡng nào chưa đo được
> phải ghi rõ "chưa benchmark" trong báo cáo phát hành, không tuyên bố như
> cam kết đã kiểm chứng. Bối cảnh sản phẩm: [BRD](../01-product/brd.md),
> [yêu cầu](../01-product/requirements.md),
> [catalog 74 tính năng](../01-product/feature-catalog.md).

## 1. Hiệu năng diff (client-side)

Đo trên máy tham chiếu tầm trung (CPU 4 nhân, RAM 8 GB, Chrome/Cốc Cốc bản
mới) và một máy yếu (RAM 4 GB) để không chỉ tối ưu cho máy dev.

| Kịch bản | Mục tiêu giả định | Ghi chú |
|---|---|---|
| Text ≤ 100 KB / ≤ 5.000 dòng, sửa ~5% | Diff xong ≤ 100 ms, cảm giác tức thì khi gõ | Real-time edit phải debounce, không diff lại toàn bộ mỗi phím |
| Text 1 MB / ~30.000 dòng, sửa ~5% | ≤ 500 ms trong Web Worker, UI không đứng hình | Word/char refine chỉ trong hunk đã đổi |
| Text 5 MB / 100.000 dòng | ≤ 2 s hoặc báo tiến trình + huỷ được | Đây là ngưỡng xét chuyển WASM, xem [ADR-0003](../adr/0003-diff-engine-worker-wasm.md) |
| Text 20 MB | Chỉ line diff + fold mạnh, cảnh báo trước khi chạy, huỷ được bất kỳ lúc nào | Vượt trần gói thì từ chối kèm gợi ý desktop (GĐ5) |
| JSON/YAML ≤ 5 MB | Parse + semantic diff ≤ 1 s | Trần số node, render cây ảo hoá |
| CSV ≤ 100.000 hàng | Parse stream + diff theo hàng/cell ≤ 2 s | Chỉ render hàng đổi mặc định |
| Excel ≤ 10 MB, ≤ 50.000 cell/sheet | Đọc + diff cell ≤ 3 s trong worker | Zip bomb phải bị chặn trước khi giải nén hết |
| PDF ≤ 100 trang | Trích text + diff theo trang, xử lý từng trang, không nạp mọi trang cùng lúc | PDF scan không có text layer: chỉ diff ảnh trang ở GĐ2 |
| Ảnh ≤ 8K mỗi phía | Pixel diff ≤ 1 s ở độ phân giải hiển thị; full-res theo tile khi cần | Downscale để tính % lệch trước |

- Không bao giờ chạy diff/parse trên main thread; mọi tác vụ nặng ở Web
  Worker (web) hoặc thread riêng (Tauri GĐ5), có deadline, huỷ và tiến trình.
- Thuật toán phải cắt prefix/suffix chung, hash từng dòng, và có trần cho
  dòng quá dài (minified, base64): dòng > ~2.000 ký tự bỏ qua word refine.
- Hai bản rất khác nhau (edit distance lớn) là trường hợp xấu nhất của
  Myers: phải có deadline fallback (thống kê thô/hunk thô) thay vì treo tab.
- Render dùng virtual scroll + fold dòng không đổi mặc định; DOM không được
  chứa toàn bộ 100.000 dòng cùng lúc.

## 2. Tải trang, bundle và SEO

Trang công cụ là kênh tăng trưởng chính (xem
[SEO và nội dung](../06-operations-customers/seo-and-content-strategy.md)
và [ADR-0009](../adr/0009-seo-tool-pages-i18n.md)), nên ngân sách tải trang
là yêu cầu cứng, không phải tối ưu về sau.

- Trang công cụ prerender: HTML có nội dung hướng dẫn thật, dùng được ngay
  không cần đăng nhập, không tường đăng nhập.
- LCP mục tiêu ≤ 2,5 s trên mạng 4G chậm, CLS ≤ 0,1, INP ≤ 200 ms (mục tiêu
  giả định theo ngưỡng Core Web Vitals tốt; đo bằng dữ liệu thật sau phát hành).
- JS ban đầu của trang công cụ (gzip) mục tiêu ≤ 250 KB; editor, parser
  PDF/Excel/ảnh và diff engine nạp lazy theo định dạng người dùng chọn.
  Monaco/CodeMirror không nằm trong bundle đầu — xem
  [ADR-0004](../adr/0004-editor-codemirror-vs-monaco.md).
- Font tiếng Việt subset theo nhu cầu, không tải toàn bộ họ font; ảnh minh
  hoạ nén và có kích thước khai báo để tránh CLS.

## 3. Riêng tư và bảo mật (phi chức năng)

- Cam kết cốt lõi: nội dung so sánh xử lý 100% trên máy người dùng, kể cả
  DOCX/XLSX/PDF/ảnh; **0 byte nội dung tải lên** ở luồng diff thường. Kiểm
  chứng bằng test network, xem [kế hoạch kiểm thử](test-plan.md).
- Analytics và log không chứa nội dung người dùng, tên file hay đoạn text —
  xem [sự kiện đo lường](../06-operations-customers/analytics-events.md).
- Share link (GĐ3) mã hoá phía client, khoá nằm ở fragment URL, hết hạn mặc
  định — [ADR-0005](../adr/0005-share-link-encryption-expiry.md).
- Mọi nội dung người dùng khi render đều escape; CSP chặt, không script bên
  thứ ba đọc được DOM editor. Chi tiết:
  [quy tắc bảo mật](../04-security-privacy/security-rules.md),
  [riêng tư và tuân thủ](../04-security-privacy/privacy-and-compliance.md).

## 4. Offline và PWA

- Sau lần tải đầu, công cụ text/code/JSON/CSV dùng được offline hoàn toàn
  (PWA cài được, service worker cache shell + engine). Định dạng nặng
  (PDF/Excel/ảnh) offline được khi module tương ứng đã từng nạp; nếu chưa,
  thông báo rõ cần mạng lần đầu cho module đó thay vì lỗi trắng.
- Cập nhật PWA không được làm mất nội dung đang soạn: giữ trạng thái hai
  phía trong bộ nhớ/IndexedDB cục bộ, chỉ áp bản mới khi người dùng đồng ý
  hoặc khi không có phiên diff đang mở.
- Lịch sử cục bộ nằm trên thiết bị, người dùng xoá được từng mục/toàn bộ;
  không đồng bộ lên server trước GĐ3 và chỉ khi có tài khoản + đồng ý rõ.

## 5. Khả dụng, tương thích, tiếp cận

- Trình duyệt đích: Chrome/Edge/Cốc Cốc, Firefox, Safari hai bản major gần
  nhất; mobile web dùng được cho text/JSON (diff trên điện thoại là nhu cầu
  phụ nhưng không được vỡ layout).
- WCAG 2.2 AA cho luồng chính: điều hướng bàn phím tới thay đổi trước/sau,
  focus nhìn thấy, màu thêm/xoá không phải kênh thông tin duy nhất (kèm dấu
  +/− và nhãn), tương phản đạt chuẩn ở cả light/dark mode.
- Tiếng Việt có dấu hiển thị đúng ở mọi font/mức zoom; chuẩn hoá NFC khi so
  sánh theo tuỳ chọn, không tự sửa nội dung gốc của người dùng.
- Lỗi file hỏng/quá lớn/sai định dạng phải nói rõ nguyên nhân và cách xử lý
  bằng tiếng Việt, không hiện stack trace hay mã lỗi trần.

## 6. Khả năng mở rộng và chi phí

- GĐ0–GĐ2 không backend: chi phí hạ tầng gần mức static hosting + CDN; tăng
  trưởng traffic SEO không làm tăng chi phí xử lý theo lượt diff.
- Backend Rust Axum + PostgreSQL chỉ từ GĐ3 (tài khoản/share/billing), tổng
  đích 65 endpoint — [ADR-0006](../adr/0006-rust-axum-backend-phase3.md),
  [đặc tả API](../03-backend-data/api-specification.md). SLO phía server ở
  [quan trắc và SLO](../06-operations-customers/observability-and-slo.md).
- Giới hạn file theo gói là giả định chưa chốt giá; cơ chế trần kỹ thuật
  phải tách khỏi bảng giá để đổi gói không phải sửa engine — xem
  [ADR-0007](../adr/0007-file-limits-heavy-formats.md) và
  [giá và gói](../01-product/pricing-and-packages.md).

## 7. Kiểm chứng

- Mỗi ngưỡng ở mục 1–2 có benchmark/test tương ứng trong
  [kế hoạch kiểm thử](test-plan.md) và [test case](test-cases.md); CI chạy
  benchmark hồi quy file lớn, lệch > 20% so với baseline phải giải trình.
- Trước mỗi phát hành: đo bundle trang công cụ, chạy kiểm chứng privacy
  network, kiểm offline PWA. Kết quả ghi vào ghi chú phát hành theo
  [quy tắc phát hành](../06-operations-customers/app-release-rules.md).
