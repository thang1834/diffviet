# Quy tắc bảo mật — DiffViet

> Sản phẩm privacy-first, xử lý 100% phía client ở luồng so sánh; backend
> Rust Axum + PostgreSQL từ GĐ3 (đang triển khai, chưa deploy;
> OAuth/email/payment thật chưa kiểm chứng). Tên DiffViet đã chốt. Giá/giới hạn gói nhắc trong bộ docs là **giả định chưa chốt**.

## 1. Nguyên tắc chung

1. **Nội dung người dùng là dữ liệu không tin cậy**, kể cả khi chính người
   dùng dán vào: file có thể do người khác gửi, share link có thể chứa
   payload độc. Mọi render đều escape.
2. **Không upload là mặc định.** Luồng so sánh text/code, JSON/YAML/CSV,
   Excel, PDF, ảnh, Word/PowerPoint, thư mục chạy tại trình duyệt/desktop;
   không có đường "lặng lẽ gửi lên máy chủ để xử lý hộ".
3. Ít bề mặt tấn công nhất: MVP GĐ0–GĐ2 có 0–2 endpoint; API/team giai
   đoạn sau mới mở thêm bề mặt, kèm quota và rate-limit.
4. Fail-closed: parser lỗi, worker quá hạn, khoá share sai — dừng và báo
   lỗi, không hiển thị kết quả một phần như thể đúng.

## 2. Mô hình đe doạ chính

| Đe doạ | Ví dụ | Kiểm soát chính |
|---|---|---|
| XSS qua nội dung diff | Text/cell/tên file chứa HTML/script, mở share link là chạy | Render text, escape, CSP chặt, không `innerHTML` với dữ liệu người dùng |
| Zip bomb / parser bomb | XLSX/DOCX/zip nén lồng, XML entity, JSON lồng sâu | Trần giải nén/cấu trúc, parse trong worker, deadline |
| Lộ nội dung qua script thứ ba | Analytics/quảng cáo đọc DOM editor | Không script thứ ba trên trang editor; analytics không nội dung |
| Đoán share token | Brute-force link, link không hết hạn | Token entropy cao, hết hạn mặc định, rate-limit, thu hồi được |
| Lạm dụng lưu trữ/API | Share spam, lưu file lậu, đốt quota | Quota theo gói (giả định), trần kích thước, quét lạm dụng |
| Chiếm tài khoản (GĐ3+) | Credential stuffing, phiên bị đánh cắp | Băm mật khẩu mạnh, cookie an toàn, rate-limit đăng nhập |
| IDOR/BOLA (GĐ3+) | Đổi id share/history của người khác | Kiểm tra quyền sở hữu mọi endpoint, test ma trận quyền |

## 3. CSP và bảo vệ trình duyệt

- Content-Security-Policy chặt: `default-src 'self'`; `script-src 'self'`
  (không `unsafe-inline`, không `unsafe-eval` ngoài nhu cầu WASM đã đánh
  giá và ghi ADR); `object-src 'none'`; `base-uri 'self'`;
  `frame-ancestors 'none'` trừ trang nhúng chính thức nếu có sau này.
- Worker/WASM: `worker-src 'self'`; parser và engine chạy trong Web
  Worker không có quyền truy cập DOM, cookie hay localStorage.
- Header kèm theo: `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: no-referrer` (đặc biệt trang share để không lộ URL),
  `Permissions-Policy` tắt camera/microphone/geolocation không dùng.
- HTTPS toàn site, HSTS khi đã ổn định tên miền; cookie phiên GĐ3
  `HttpOnly; SameSite=Lax` trở lên, `Secure` bật ở production HTTPS
  qua `COOKIE_SECURE` (dev localhost tắt), CSRF token bắt buộc cho
  thao tác ghi qua cookie; CORS chỉ origin trong
  `CORS_ALLOWED_ORIGINS` kèm credentials.
- Không script bên thứ ba trên trang có editor/nội dung: analytics tự host
  hoặc không cookie, chỉ sự kiện không nội dung (xem
  [quyền riêng tư](privacy-and-compliance.md)). Quảng cáo, nếu sau này có,
  phải đánh giá lại cam kết privacy và cần Walter chốt.

## 4. XSS qua nội dung diff và xuất báo cáo

- Render diff bằng text node/component framework escape mặc định; cấm
  `v-html`/`innerHTML` với bất kỳ chuỗi nào suy ra từ file người dùng:
  nội dung dòng, tên file, tên sheet, giá trị ô, text trích PDF/DOCX,
  metadata ảnh, tiêu đề share.
- Xuất HTML/báo cáo tự chứa: escape toàn bộ, không nhúng script, CSP
  `default-src 'none'` trong file xuất khi khả thi; liên kết trong nội
  dung người dùng không tự biến thành link bấm được.
- Markdown trong nội dung so sánh hiển thị dạng text; nếu có chế độ xem
  render, phải qua sanitizer allowlist và vẫn coi là tính năng riêng có
  test XSS.
- Syntax highlight: tokenizer tự sinh span từ text đã escape, không chèn
  HTML của người dùng vào DOM.
- Tên file/ô dán từ clipboard (kể cả HTML clipboard từ Excel/Word): chỉ
  lấy text thuần hoặc parse cấu trúc đã kiểm soát, bỏ mọi thẻ/sự kiện.

## 5. Parser file nặng trong worker

- PDF (pdf.js), XLSX/DOCX/PPTX, ảnh, zip/thư mục: parse trong worker riêng,
  có trần kích thước file, trần giải nén, tỉ lệ nén, số mục, độ sâu lồng
  theo [validation](../02-design-frontend/validation-rules.md).
- Deadline + huỷ: tác vụ quá hạn bị terminate worker, báo lỗi tiếng Việt,
  không giữ bộ nhớ phình; kết quả cũ không ghi đè kết quả mới.
- Tắt tính năng parser nguy hiểm: thực thể XML ngoài (XXE), macro Office
  không bao giờ chạy, JavaScript nhúng trong PDF không thực thi, liên kết
  ngoài trong tài liệu không tự tải.
- Ảnh: giải mã qua API trình duyệt, trần megapixel trước khi cấp phát
  canvas; metadata EXIF hiển thị dạng text đã escape, không tự gửi đi.
- Cập nhật thư viện parser theo advisory bảo mật; pin phiên bản, ghi nguồn
  tải và license trong [tài liệu tham khảo](../01-product/research-references.md).

## 6. Share link mã hoá phía client (GĐ3)

- Nội dung share mã hoá tại trình duyệt bằng khoá ngẫu nhiên; khoá nằm
  trong fragment URL (`#...`) không gửi lên máy chủ; máy chủ chỉ giữ bản
  mã + metadata tối thiểu (thời hạn, kích thước, chủ sở hữu).
- Token định danh share entropy tối thiểu 128 bit từ CSPRNG; hết hạn mặc
  định ngắn (giả định 7 ngày, chưa chốt), thu hồi/gia hạn bởi chủ sở hữu;
  xem [ADR-0005](../adr/0005-share-link-encryption-expiry.md).
- Mật khẩu share (nếu đặt) là lớp bảo vệ thêm, không thay mã hoá;
  server so băm Argon2id để cổng tải blob, sai mật khẩu/khoá trả
  lỗi chung chung, rate-limit thử sai; `maxViews` và thu hồi/gia
  hạn do chủ share kiểm soát, cleanup xoá cứng blob hết hạn.
- Trang mở share: `Referrer-Policy: no-referrer`, không analytics chứa
  URL/token, không script thứ ba.

## 7. Xác thực, phiên, phân quyền (GĐ3+)

- Mật khẩu băm Argon2id (kể cả mật khẩu share, chỉ để cổng tải
  blob); không lưu mật khẩu gốc, không log mật khẩu/token. Phiên
  là cookie session + refresh rotation (refresh cũ huỷ khi xoay
  vòng), server chỉ lưu băm token, không JWT.
- Token xác thực email/đặt lại mật khẩu dùng một lần, có hạn; dev
  outbox chỉ ở dev/test và tắt ở production, email thật chưa tích
  hợp nên chưa coi là kênh khôi phục production.
- OAuth Google/GitHub (43) hiện là khung tắt khi thiếu credential,
  chưa kiểm chứng thật; khi bật phải có state + PKCE, liên kết tài
  khoản phải xác nhận, không tự gộp theo email chưa xác minh.
- Mọi endpoint kiểm tra quyền sở hữu/team theo
  [ma trận RBAC](rbac-permission-matrix.md); id không đoán được không thay
  thế kiểm tra quyền.
- API key (GĐ4): băm khi lưu, hiển thị một lần, phạm vi quyền tối thiểu,
  thu hồi tức thì, quota riêng từng key.

## 8. Bí mật và cấu hình

- Không secret/token/khoá thật trong repo, docs, log hay analytics; cấu
  hình nhạy cảm qua biến môi trường/kho bí mật của hạ tầng.
- Khoá ký phiên, khoá thanh toán, khoá email: tách theo môi trường, xoay
  vòng được, quyền tối thiểu.
- Log vận hành không chứa nội dung diff, tên file gốc, token share hay
  khoá trong fragment; xem [quan sát và SLO](../06-operations-customers/observability-and-slo.md).

## 9. Checklist cho tính năng mới

- [ ] Dữ liệu người dùng có rời thiết bị không? Nếu có, đã ghi rõ trong
  [xử lý dữ liệu riêng tư](../01-product/privacy-and-data-handling.md) chưa?
- [ ] Mọi điểm render nội dung người dùng đã escape và có test XSS chưa?
- [ ] Parser mới có trần kích thước/giải nén/deadline trong worker chưa?
- [ ] Endpoint mới có kiểm tra quyền, rate-limit, mã lỗi chuẩn chưa?
- [ ] Analytics/log mới có chắc chắn không chứa nội dung/token chưa?
- [ ] Kiểm thử theo [kế hoạch kiểm thử bảo mật](security-testing-plan.md).
