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
| `password_reset_token_invalid` | 400 | Token đặt lại mật khẩu sai hoặc hết hạn |

## 3. Kiểm tra dữ liệu và giới hạn (400/413/429)

| Mã | HTTP | Ý nghĩa |
|---|---:|---|
| `validation_failed` | 400 | Dữ liệu gửi lên không hợp lệ, kèm trường lỗi |
| `payload_too_large` | 413 | Blob share/lịch sử hoặc nội dung API diff vượt trần |
| `quota_exceeded` | 429 | Vượt quota gói (share, lịch sử, API diff) |
| `rate_limited` | 429 | Vượt giới hạn tần suất; kèm thời gian thử lại |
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
| `history_item_not_found` | 404 | Mục lịch sử không tồn tại hoặc không thuộc về người gọi |

Máy chủ không kiểm tra được mật khẩu share (chỉ tham gia khoá
giải mã phía client); mã trên chỉ dựa trên metadata.

## 5. Thanh toán, team, API key (402/409)

| Mã | HTTP | Ý nghĩa |
|---|---:|---|
| `subscription_required` / `subscription_past_due` | 402 | Cần gói trả phí / thuê bao quá hạn |
| `billing_provider_error` | 502 | Nhà cung cấp thanh toán lỗi, thử lại sau |
| `team_member_exists` / `team_invite_expired` | 409/410 | Thành viên đã có trong team / lời mời hết hạn |
| `api_key_invalid` | 401 | API key sai, đã thu hồi hoặc không tồn tại |
| `webhook_delivery_failed` | 502 | Gửi webhook thất bại sau số lần thử lại |

## 6. Hệ thống

| Mã | HTTP | Ý nghĩa |
|---|---:|---|
| `internal_error` / `service_unavailable` | 500/503 | Lỗi máy chủ (kèm `request_id`) / bảo trì, quá tải |
| `ai_job_failed` | 502 | Job AI tóm tắt (GĐ5) thất bại ở nhà cung cấp |

Thêm mã mới: snake_case tiếng Anh, ghi vào file này kèm HTTP
status, bổ sung chuỗi tiếng Việt phía client và test nhánh lỗi;
không tái sử dụng mã cũ cho ý nghĩa mới.
