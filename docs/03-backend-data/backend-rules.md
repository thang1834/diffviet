# Quy tắc backend — DiffViet

> Chỉ áp dụng từ GĐ3, khi backend Rust Axum + PostgreSQL được kích
> hoạt cho tài khoản/share/lịch sử/thanh toán. GĐ0–GĐ2 không có
> backend; không dựng máy chủ sớm "để dành".

## 1. Nguyên tắc
- Backend là lớp phụ của sản phẩm client-first, không phải trung
  tâm. Mọi tính năng backend phải chứng minh dữ liệu buộc ở server
  theo nguyên tắc ở [api-specification](api-specification.md).
- Modular monolith một tiến trình Axum; module theo miền:
  `identity`, `share`, `history`, `billing`, từ GĐ4 thêm `team`,
  `api_keys`, `webhooks`, `admin`. Không microservice ở quy mô này.
- Định danh và comment code tiếng Anh chuyên nghiệp; chuỗi người
  dùng tiếng Việt nằm phía client, backend chỉ trả mã lỗi ổn định
  theo [api-error-codes](api-error-codes.md).

## 2. Kiến trúc module và lớp

Mỗi module chia lớp thực dụng: handler HTTP mỏng → service chứa
quy tắc miền → repository truy cập PostgreSQL bằng sqlx. Handler
không chứa SQL; service không biết chi tiết HTTP ngoài kiểu lỗi
miền được ánh xạ sang mã lỗi API ở rìa.

- Module chỉ gọi nhau qua giao diện service công khai. Logic diff
  không nằm trong backend GĐ3; API diff GĐ4 dùng lại crate
  diff-engine chung, deadline và trần kích thước riêng cho API.

## 3. Xác thực và phân quyền

- Phiên web: cookie HttpOnly, Secure, SameSite phù hợp, CSRF token
  cho thao tác ghi. Token phiên chỉ lưu băm trong cơ sở dữ liệu.
- Mật khẩu băm bằng thuật toán mạnh hiện hành (Argon2id); không
  bao giờ ghi mật khẩu/token/khoá vào log.
- API key và token plugin chỉ lưu băm, hiển thị rõ một lần lúc tạo,
  thu hồi được ngay.
- Mọi truy vấn tài nguyên theo chủ sở hữu đều lọc theo
  `account_id`/`team_id` của người gọi; tài nguyên của người khác
  trả 404 thay vì 403 khi việc tiết lộ tồn tại gây rủi ro (share,
  lịch sử). Ma trận quyền ở
  [rbac-permission-matrix](../04-security-privacy/rbac-permission-matrix.md).

## 4. Dữ liệu và riêng tư

- Share/lịch sử chỉ nhận và lưu blob mã hoá phía client; backend
  không có khoá giải mã, không ghi blob vào log, không đưa blob
  vào analytics hay báo cáo lỗi.
- Nhật ký vận hành chỉ chứa metadata: mã yêu cầu, endpoint, trạng
  thái, thời gian, kích thước blob. Không nội dung, không tên file
  gốc, không fragment URL chứa khoá share.
- Xoá share hết hạn và xoá dữ liệu khi xoá tài khoản là hành vi
  bắt buộc, có job nền và test, xem [platform-rules](platform-rules.md).

## 5. Transaction, idempotency, webhook

- Thao tác nhiều bảng (tạo thuê bao từ webhook, mời thành viên)
  chạy trong một transaction.
- Webhook thanh toán chống trùng bằng `provider_event_id` duy nhất;
  xử lý lại cùng sự kiện phải cho cùng kết quả.
- Endpoint tạo tài nguyên hỗ trợ khoá idempotency để client thử lại
  an toàn khi mạng lỗi.
- Webhook đi (GĐ4) ký bằng secret riêng, thử lại có backoff, chỉ
  chứa metadata sự kiện, không chứa nội dung diff.

## 6. Lỗi, log và quan trắc

- Lỗi miền ánh xạ sang mã lỗi API; lỗi hệ thống trả
  `internal_error` kèm `request_id`, chi tiết chỉ ở log máy chủ.
- Metric và cảnh báo theo
  [observability-and-slo](../06-operations-customers/observability-and-slo.md);
  metric không chứa nội dung người dùng.
- Rate-limit và quota áp dụng ở rìa API theo
  [abuse-and-rate-limiting](../04-security-privacy/abuse-and-rate-limiting.md);
  con số cụ thể là giả định chưa chốt.

## 7. Kiểm thử backend

- Test service với PostgreSQL thật: share hết hạn, webhook trùng,
  phân quyền chủ sở hữu, thu hồi API key; test hợp đồng mã lỗi/
  phân trang và tải ở trần kích thước. Dữ liệu mẫu tự tạo, không
  dùng nội dung người dùng thật.
