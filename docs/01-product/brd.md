# BRD — DiffViet (tên tạm)

> Phiên bản khởi tạo: 1.0.0. Trạng thái: chỉ có docs, chưa có code ứng dụng.
> "DiffViet" là **tên tạm chờ Walter chốt**; chưa kiểm tra chính thức
> trademark/domain. Giá và giới hạn gói trong toàn bộ bộ docs là **giả định —
> chưa chốt**, trừ khi ghi rõ khác.
> Tài liệu liên quan: [mục lục docs](../README.md) ·
> [phân tích đối thủ](competitor-analysis.md) ·
> [catalog tính năng](feature-catalog.md) · [yêu cầu](requirements.md) ·
> [giá và gói](pricing-and-packages.md) ·
> [quyền riêng tư và xử lý dữ liệu](privacy-and-data-handling.md)

## 1. Bài toán

So sánh hai phiên bản của một nội dung — đoạn văn, file code, cấu hình
JSON/YAML, bảng CSV/Excel, tài liệu PDF/Word, ảnh, cả thư mục — là nhu cầu
hằng ngày của lập trình viên, kế toán, cán bộ hành chính, luật sư, người rà
soát hợp đồng và hồ sơ. Công cụ quốc tế phổ biến nhất trong nhóm này là
Diffchecker (xem [phân tích đối thủ](competitor-analysis.md)), nhưng với người
dùng Việt Nam nó có bốn điểm trừ rõ ràng, kiểm chứng ngày 2026-12-17:

1. **Privacy chưa trọn:** text và PDF chạy trong trình duyệt, nhưng
   Word/PowerPoint trên web phải gửi tới dịch vụ chuyển đổi của hãng trước
   khi so sánh. Hợp đồng, bảng lương, hồ sơ đất đai là đúng loại file người
   dùng không muốn tải lên máy chủ nước ngoài.
2. **Tính năng cốt lõi bị giới hạn lượt ở gói miễn phí:** unified view, độ
   chính xác theo từ/ký tự, sửa trực tiếp và merge đều "dùng thử miễn phí,
   không giới hạn ở Pro" — tức là bị meter.
3. **Giá cao so với mặt bằng Việt Nam:** Pro + Desktop công bố
   15 USD/người/tháng, trong khi desktop mua một lần của đối thủ chỉ
   35–70 USD và nhóm công cụ Việt Nam hiện gần như miễn phí.
4. **Không Việt hoá:** giao diện, tài liệu, ví dụ đều tiếng Anh; chưa công cụ
   nào trong khảo sát nhấn mạnh xử lý dấu tiếng Việt (chuẩn hoá NFC/NFD, tuỳ
   chọn bỏ qua dấu khi so sánh).

Nhóm công cụ Việt Nam hiện có chỉ làm text đơn giản hoặc API phía máy chủ,
chưa có sản phẩm đa định dạng độc lập. Đó là khoảng trống DiffViet nhắm tới.

## 2. Tầm nhìn và định vị

DiffViet là công cụ so sánh diff **đa định dạng, privacy-first, Việt hoá**,
xây dựng clean-room độc lập — không sao chép giao diện, nội dung hay thương
hiệu của Diffchecker hay bất kỳ đối thủ nào.

Ba trụ định vị:

- **100% client-side, kể cả định dạng nặng.** Text/code, JSON/YAML/CSV,
  Excel, PDF, ảnh, Word/PowerPoint đều được phân tích và so sánh ngay trên
  máy người dùng (trình duyệt hoặc desktop). Cam kết kiểm chứng được:
  nội dung so sánh không rời khỏi máy, trừ khi người dùng chủ động tạo share
  link — và khi đó nội dung được mã hoá phía client, khoá nằm trong phần
  fragment của URL nên máy chủ không đọc được (xem
  [privacy-and-data-handling.md](privacy-and-data-handling.md) và
  [ADR-0001](../adr/0001-client-side-first.md),
  [ADR-0005](../adr/0005-share-link-encryption-expiry.md)).
- **Việt hoá thật, không phải dịch máy một lớp.** Giao diện, tài liệu hướng
  dẫn, ví dụ hợp đồng/biểu mẫu Việt Nam, tuỳ chọn bỏ qua dấu tiếng Việt và
  chuẩn hoá Unicode khi so sánh. Tiếng Anh là ngôn ngữ thứ hai cho SEO và
  thị trường quốc tế (thứ tự ưu tiên chờ Walter chốt).
- **Free không meter tính năng cốt lõi.** Diff text đầy đủ — side-by-side,
  unified, theo dòng/từ/ký tự, ignore, merge — dùng không giới hạn lượt.
  Thu tiền ở những thứ tốn chi phí thật hoặc giá trị đội nhóm: share link,
  lịch sử đồng bộ, workspace team, API, desktop cho file lớn/thư mục.
  Mọi con số giá hiện là giả định — chưa chốt (xem
  [pricing-and-packages.md](pricing-and-packages.md)).

## 3. Đối tượng người dùng và giá trị nhận được

| Nhóm | Nhu cầu điển hình | Giá trị DiffViet |
|---|---|---|
| Lập trình viên / DevOps | So code, cấu hình JSON/YAML/.env, log; xuất patch | Diff nhanh không cần đăng nhập, semantic diff JSON/YAML, xuất unified patch |
| Kế toán / hành chính | So hai bản Excel/CSV, biểu mẫu, danh sách | Diff theo ô/hàng, khoá hàng tuỳ chọn, không tải bảng lương lên máy chủ |
| Pháp chế / rà soát hợp đồng | So hai bản Word/PDF, redline | Xử lý DOCX/PDF tại máy, xuất báo cáo thay đổi |
| Cán bộ hồ sơ (đất đai, hành chính) | So biểu mẫu, danh sách thửa/chủ, văn bản có dấu | Việt hoá, bỏ qua dấu khi cần, chạy offline/PWA |
| Đội nhóm / doanh nghiệp nhỏ | Chia sẻ kết quả so sánh, bình luận, API | Share link mã hoá + hết hạn, workspace, API (giai đoạn sau) |

## 4. Phạm vi sản phẩm theo giai đoạn

Catalog đầy đủ gồm **74 tính năng**: GĐ0 nền tảng 10 (1–10), GĐ1 MVP
text/code 16 (11–26), GĐ2 định dạng và file 14 (27–40), GĐ3 tài khoản và
chia sẻ 12 (41–52), GĐ4 Pro/team/API 12 (53–64), GĐ5 desktop và mở rộng 10
(65–74); ưu tiên P0 35 / P1 26 / P2 13. Chi tiết tại
[feature-catalog.md](feature-catalog.md); yêu cầu truy vết theo khoảng giai
đoạn tại [requirements.md](requirements.md).

| Giai đoạn | Trọng tâm | Backend |
|---|---|---|
| GĐ0 | Khung Nuxt 4 + Nuxt UI v4, trang công cụ prerender/SEO, PWA/offline, analytics không nội dung, CI | Không (0–2 endpoint) |
| GĐ1 | MVP diff text/code đầy đủ, không meter, lịch sử cục bộ | Không |
| GĐ2 | JSON/YAML/CSV semantic, Excel, PDF, Word/PowerPoint, ảnh, thư mục/zip — tất cả client-side | Không |
| GĐ3 | Tài khoản, share link mã hoá + hết hạn, lịch sử đồng bộ, gói Pro + thanh toán | Rust Axum + PostgreSQL bắt đầu tại đây |
| GĐ4 | Workspace team, API công khai + API key, webhook, merge 3 chiều, tích hợp Git | Mở rộng |
| GĐ5 | Desktop Tauri 2 offline (file lớn, thư mục), AI tóm tắt khác biệt, extension | Tuỳ chọn đồng bộ |

Tổng đích API khoảng **42 endpoint**, chỉ xuất hiện khi dữ liệu buộc phải ở
máy chủ. MVP (GĐ0+GĐ1) không cần tài khoản, không cần backend, chi phí hạ
tầng gần như static hosting. Tiêu chí nghiệm thu MVP:
[mvp-acceptance-criteria.md](mvp-acceptance-criteria.md).

## 5. Stack và nguyên tắc kỹ thuật

- **Web:** Nuxt 4 + Nuxt UI v4, prerender trang công cụ cho SEO, editor là
  client island, PWA cài được và chạy offline
  ([ADR-0002](../adr/0002-nuxt4-prerender-seo.md),
  [ADR-0008](../adr/0008-pwa-tauri-desktop.md)).
- **Diff engine:** thư viện jsdiff chạy trong Web Worker trước; chỉ chuyển
  lõi Rust `similar` biên dịch WASM khi benchmark file lớn chứng minh cần
  ([ADR-0003](../adr/0003-diff-engine-worker-wasm.md),
  [diff-engine-and-algorithms.md](../03-backend-data/diff-engine-and-algorithms.md)).
- **Backend:** Rust Axum + sqlx + PostgreSQL, modular monolith, chỉ từ GĐ3
  ([ADR-0006](../adr/0006-rust-axum-backend-phase3.md)).
- **Desktop:** Tauri 2 ở GĐ5, dùng chung frontend và (khi có) lõi diff Rust,
  chạy offline hoàn toàn.
- **Quy ước:** định danh và comment trong code bằng tiếng Anh chuyên nghiệp;
  docs và chuỗi hiển thị cho người dùng bằng tiếng Việt (kèm bản tiếng Anh
  khi làm i18n). Xem [conventions.md](../05-quality-process/conventions.md).

## 6. Mô hình kinh doanh (giả định — chưa chốt)

Hướng giả định: Free hào phóng cho diff tại máy; Pro cho share/lịch sử/giới
hạn file cao hơn; Team cho workspace và quyền; API tính theo credit hoặc
quota; desktop mua một lần hoặc kèm Pro. **Mọi con số cụ thể đều là giả định
chờ Walter chốt**, đối chiếu giá đối thủ tại
[pricing-and-packages.md](pricing-and-packages.md). Quảng cáo là quyết định
mở và xung đột tiềm tàng với cam kết privacy nếu script quảng cáo đọc được
trang — mặc định giả định là không quảng cáo.

## 7. Chỉ số thành công

- **Kích hoạt:** tỉ lệ phiên truy cập trang công cụ có thực hiện ít nhất một
  lần so sánh; thời gian từ mở trang tới kết quả diff đầu tiên.
- **Chất lượng lõi:** thời gian diff với file mốc benchmark (ví dụ 1 MB /
  5 MB text), tỉ lệ phiên bị treo/lỗi worker — ngưỡng cụ thể trong
  [nonfunctional-requirements.md](../05-quality-process/nonfunctional-requirements.md).
- **Privacy:** số byte nội dung người dùng gửi lên máy chủ ngoài share link
  chủ động = 0, kiểm chứng bằng test mạng trong
  [test-plan.md](../05-quality-process/test-plan.md).
- **Tăng trưởng:** traffic SEO theo trang công cụ/định dạng, tỉ lệ quay lại,
  số share link được tạo (khi có GĐ3).
- **Doanh thu (từ GĐ3):** chuyển đổi Free → Pro, giữ chân theo tháng; mục
  tiêu số lượng chưa chốt.

## 8. Rủi ro và giả định chính

| Rủi ro / giả định | Ảnh hưởng | Giảm thiểu |
|---|---|---|
| Tên "DiffViet" trùng thương hiệu/domain | Phải đổi tên muộn, mất SEO | Kiểm tra GitHub/domain/tìm kiếm web trước khi chốt; tên thay thế ở [competitor-analysis.md](competitor-analysis.md) |
| Dùng tên "Diffchecker" | Rủi ro thương hiệu của hãng đang vận hành | Không dùng; chỉ nhắc dạng so sánh trong docs nội bộ |
| File nặng (PDF/Excel/ảnh lớn) vượt khả năng trình duyệt | Treo tab, trải nghiệm xấu | Worker + deadline + huỷ, trần kích thước theo tầng, desktop GĐ5 cho file lớn ([ADR-0007](../adr/0007-file-limits-heavy-formats.md)) |
| Lạm dụng share link/API (spam, lưu trữ lậu, brute-force token) | Chi phí, uy tín privacy | Mã hoá phía client, hết hạn mặc định, quota/rate-limit ([ADR-0010](../adr/0010-abuse-quota-rate-limit.md)) |
| Phụ thuộc SEO Google | Traffic biến động | Nội dung hướng dẫn thật theo định dạng, PWA/quay lại trực tiếp, desktop |
| Giả định người dùng VN coi trọng privacy + Việt hoá đủ để trả tiền | Doanh thu thấp hơn kỳ vọng | Free hào phóng làm phễu; giá VN hoá (giả định — chưa chốt); đo chuyển đổi trước khi mở rộng team/API |

Sổ rủi ro đầy đủ: [risk-register.md](../06-operations-customers/risk-register.md).

## 9. Bên liên quan và quyết định cần chốt

- **Walter** — chủ sản phẩm: chốt tên/thương hiệu, thị trường và thứ tự ngôn
  ngữ, giá/giới hạn gói, thời hạn share mặc định, phạm vi MVP, cổng deploy
  production và xoá dữ liệu.
- **Lapis** — triển khai docs/code theo giai đoạn, báo cáo từng việc xong,
  không tự deploy production, không tự xoá dữ liệu.
- Quyết định mở được liệt kê tại cuối
  [pricing-and-packages.md](pricing-and-packages.md) và
  [privacy-and-data-handling.md](privacy-and-data-handling.md); quyết định đã
  chốt ghi thành ADR trong [docs/adr](../adr/README.md).
