# Danh mục mã lỗi API — DiffViet

> Áp dụng cho API từ GĐ3 (xem [api-specification](api-specification.md)).
> Mã lỗi dùng tiếng Anh ổn định để client dịch sang tiếng Việt;
> không đổi ý nghĩa mã đã phát hành, chỉ thêm mã mới.

## 1. Định dạng lỗi

Mọi lỗi trả về cùng một khung JSON:

```json
{
  "error": {
    "code": "share_expired",
    "message": "Share link has expired.",
    "request_id": "req_..."
  }
}
```

- `code` là hợp đồng máy đọc; client hiển thị chuỗi tiếng Việt
  theo `code`. Không đưa nội dung người dùng/blob mã hoá vào lỗi.
- Lỗi phía client (parse file, vượt trần diff) dùng cùng quy ước
  mã để giao diện có một bảng dịch duy nhất.

## 2. Xác thực và phiên (401/403)

| Mã | HTTP | Ý nghĩa |
|---|---:|---|
| `unauthenticated` | 401 | Chưa đăng nhập hoặc phiên hết hạn |
| `invalid_credentials` | 401 | Email/mật khẩu sai (không tiết lộ trường nào sai) |
| `account_disabled` | 403 | Tài khoản bị khoá do lạm dụng hoặc theo yêu cầu |
| `forbidden` | 403 | Đã đăng nhập nhưng không có quyền với tài nguyên |
| `csrf_token_invalid` | 403 | Thiếu/sai CSRF token cho thao tác ghi qua cookie |
| `oauth_failed` | 401 | Đăng nhập OAuth thất bại hoặc bị huỷ |
| `oauth_not_configured` | 503 | OAuth khung chưa có credential cho provider này (43, tắt khi thiếu `OAUTH_*`) |
| `email_not_verified` | 403 | Tài khoản chưa xác thực email cho thao tác yêu cầu xác thực |
| `email_verification_token_invalid` | 400 | Token xác thực email sai, hết hạn hoặc đã dùng |
| `password_reset_token_invalid` | 400 | Token đặt lại mật khẩu sai, hết hạn hoặc đã dùng |
| `email_already_registered` | 409 | Email đã có tài khoản khi đăng ký |

## 3. Kiểm tra dữ liệu và giới hạn (400/413/429)

| Mã | HTTP | Ý nghĩa |
|---|---:|---|
| `validation_failed` | 400 | Dữ liệu gửi lên không hợp lệ, kèm trường lỗi |
| `payload_too_large` | 413 | Blob share/lịch sử hoặc nội dung API diff vượt trần |
| `quota_exceeded` | 429 | Vượt quota gói (share, lịch sử, API diff) |
| `rate_limited` | 429 | Vượt giới hạn tần suất; kèm thời gian thử lại |
| `version_conflict` | 409 | Ghi lịch sử/cài đặt với `version` cũ; tải bản mới rồi ghi lại |
| `unsupported_format` | 400 | Định dạng không hỗ trợ ở API diff công khai |
| `invalid_regex` | 400 | Mẫu regex bỏ qua tuỳ chỉnh sai cú pháp |
| `diff_deadline_exceeded` | 408 | Lượt diff qua API vượt deadline cho phép |

Con số quota/trần cụ thể là **giả định chưa chốt**, xem
[pricing-and-packages](../01-product/pricing-and-packages.md) và
[abuse-and-rate-limiting](../04-security-privacy/abuse-and-rate-limiting.md).

## 4. Share và lịch sử (404/410)

| Mã | HTTP | Ý nghĩa |
|---|---:|---|
| `share_not_found` | 404 | Share không tồn tại (cũng dùng khi không có quyền biết) |
| `share_expired` | 410 | Share đã hết hạn và blob đã bị xoá |
| `share_password_required` | 401 | Share có mật khẩu, client cần hỏi người mở |
| `share_password_invalid` | 401 | Mật khẩu share sai (server so băm để cổng tải blob) |
| `share_view_limit_reached` | 410 | Share đã chạm `max_views`, blob không tải được nữa |
| `comment_not_found` | 404 | Bình luận không tồn tại hoặc không có quyền xoá |
| `history_item_not_found` | 404 | Mục lịch sử không tồn tại hoặc không thuộc về người gọi |
| `folder_not_found` | 404 | Thư mục lịch sử không tồn tại hoặc không thuộc về người gọi |

Server chỉ so băm mật khẩu share để quyết định cho tải blob hay
không; khoá giải mã nội dung vẫn nằm phía client (fragment URL),
server không đọc được blob dù mật khẩu đúng.

## 5. Thanh toán, team, API key (402/409)

| Mã | HTTP | Ý nghĩa |
|---|---:|---|
| `subscription_required` / `subscription_past_due` | 402 | Cần gói trả phí / thuê bao quá hạn |
| `billing_not_configured` | 503 | Billing tắt (`PAYMENT_PROVIDER` trống); GĐ3 chỉ mock khung, giá chưa chốt |
| `checkout_not_found` | 404 | Phiên checkout mock không tồn tại hoặc không thuộc về người gọi |
| `billing_provider_error` | 502 | Nhà cung cấp thanh toán lỗi, thử lại sau (provider thật chưa tích hợp) |
| `team_member_exists` / `team_invite_expired` | 409/410 | Thành viên đã có trong team / lời mời hết hạn |
| `api_key_invalid` | 401 | API key sai, đã thu hồi hoặc không tồn tại |
| `webhook_delivery_failed` | 502 | Gửi webhook thất bại sau số lần thử lại |

## 6. Hệ thống

| Mã | HTTP | Ý nghĩa |
|---|---:|---|
| `internal_error` / `service_unavailable` | 500/503 | Lỗi máy chủ (kèm `request_id`) / bảo trì, quá tải |
| `mail_delivery_failed` | 502 | Gửi thư xác thực/đặt lại thất bại (SMTP khung, chưa kiểm chứng thật) |
| `admin_not_configured` | 503 | Cleanup chưa cấu hình `ADMIN_CLEANUP_TOKEN` (trống = tắt endpoint) |

Dev outbox ngoài môi trường development trả 404 như endpoint
không tồn tại; refresh token sai/hết hạn/đã xoay vòng trả
`unauthenticated` để client đăng nhập lại.
| `ai_job_failed` | 502 | Job AI tóm tắt (GĐ5) thất bại ở nhà cung cấp |

Thêm mã mới: snake_case tiếng Anh, ghi vào file này kèm HTTP
status, bổ sung chuỗi tiếng Việt phía client và test nhánh lỗi;
không tái sử dụng mã cũ cho ý nghĩa mới.
