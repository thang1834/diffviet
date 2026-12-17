# Quy tắc nền tảng — DiffViet

> Quy tắc vận hành chung cho quota, hết hạn share, rate-limit và
> job nền. Phần phía client áp dụng từ GĐ0; phần máy chủ kích hoạt
> từ GĐ3 cùng backend.

## 1. Nguyên tắc tính giới hạn

- Giới hạn tồn tại để bảo vệ trải nghiệm và chi phí, không để khoá
  tính năng diff text cốt lõi theo lượt dùng. Người dùng miễn phí
  vẫn so sánh text đầy đủ phía client.
- Mọi con số quota/trần trong tài liệu hiện là **giả định chưa
  chốt**, chờ Walter quyết định cùng
  [pricing-and-packages](../01-product/pricing-and-packages.md).
  Khi chốt, cập nhật một nơi duy nhất rồi dẫn chiếu, tránh mỗi file
  một con số.
- Giới hạn phía client (kích thước file theo định dạng) ghi ở
  [import-export-formats](import-export-formats.md); giới hạn máy
  chủ (số share, dung lượng lịch sử, quota API) áp dụng từ GĐ3/GĐ4.

## 2. Share link: hết hạn và thu hồi

- Mọi share đều có thời hạn hết hạn; mặc định ngắn (đề xuất 7
  ngày, tối đa theo gói) thay vì không hết hạn. Người tạo gia hạn
  hoặc xoá ngay được qua API GĐ3.
- Job nền chạy định kỳ xoá cứng share đã hết hạn, gồm blob mã hoá;
  sau xoá, mở link trả `share_expired` hoặc `share_not_found` theo
  [api-error-codes](api-error-codes.md).
- Mã share đủ entropy để không đoán/brute-force được; endpoint lấy
  share có rate-limit riêng theo
  [abuse-and-rate-limiting](../04-security-privacy/abuse-and-rate-limiting.md).
- Mật khẩu share (nếu đặt) tham gia khoá giải mã phía client; máy
  chủ không biết và không kiểm tra được mật khẩu.

## 3. Rate-limit và quota

| Bề mặt | Giai đoạn | Cách tính |
|---|---|---|
| Đăng nhập/đặt lại mật khẩu | GĐ3 | Theo IP + tài khoản, chống dò mật khẩu |
| Tạo share/lịch sử | GĐ3 | Theo tài khoản và gói: số lượng + tổng dung lượng blob |
| Mở share | GĐ3 | Theo IP, chống quét mã share |
| API diff công khai | GĐ4 | Theo API key: số yêu cầu + byte xử lý, tính theo phía lớn hơn |
| Webhook đi | GĐ4 | Thử lại backoff, ngắt mạch khi đích lỗi kéo dài |
| Job AI tóm tắt | GĐ5 | Theo tài khoản/gói, vì tốn chi phí nhà cung cấp |

Vượt giới hạn trả `rate_limited` hoặc `quota_exceeded` kèm thời
gian thử lại; không âm thầm làm chậm hay cắt kết quả diff.

## 4. Job nền

- Job tối thiểu từ GĐ3: dọn share hết hạn, dọn phiên hết hạn, gửi
  email giao dịch, xử lý lại webhook thanh toán lỗi.
- Job phải idempotent: chạy lại không tạo trùng, không xoá nhầm dữ
  liệu còn hạn.
- Job ghi metric số lượng xử lý và lỗi, không ghi nội dung/blob.
- Hàng đợi riêng (Redis) chỉ thêm khi job trong tiến trình không
  còn đủ, đo bằng độ trễ thật.

## 5. Cache và nội dung tĩnh

- Trang công cụ prerender và tài nguyên ứng dụng cache ở CDN với
  phiên bản theo nội dung; HTML trang công cụ không chứa dữ liệu
  người dùng nên cache công khai an toàn.
- Phản hồi API chứa dữ liệu tài khoản/share không cache công khai;
  đặt header cache riêng tư/no-store phù hợp.
- Service worker PWA chỉ cache vỏ ứng dụng và tài nguyên tĩnh,
  không cache nội dung diff người dùng đã nhập.

## 6. Phiên bản và tương thích

- Sản phẩm khởi đầu 1.0.0; API `/api/v1/` ổn định trong suốt vòng
  đời v1, thay đổi phá vỡ lên `/api/v2/` kèm thời gian chuyển đổi.
- Desktop Tauri (GĐ5) và plugin dùng token phạm vi hẹp, tương
  thích ngược với API theo phiên bản tối thiểu ghi trong bản phát
  hành, theo
  [app-release-rules](../06-operations-customers/app-release-rules.md).
