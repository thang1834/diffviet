# Mô hình dữ liệu — DiffViet

> Trạng thái GĐ3 (17/12/2026): backend `apps/server` chạy kho
> in-memory cho dev/test và PostgreSQL + sqlx khi đặt
> `DATABASE_URL` (DB thật kiểm qua CI service `postgres:16-alpine`,
> chưa deploy production). Bảng dưới đây là mô hình thực tế GĐ3;
> billing chỉ là bản ghi mock khung, giá/gói chưa chốt. GĐ0–GĐ2
> không có cơ sở dữ liệu máy chủ: lịch sử và cài đặt nằm trong
> IndexedDB trên máy người dùng.

## 1. Nguyên tắc dữ liệu

- Máy chủ **không lưu nội dung diff dạng rõ**. Share và lịch sử
  đồng bộ chỉ lưu blob đã mã hoá phía client cùng metadata tối
  thiểu; khoá giải mã nằm ở máy người dùng hoặc trong fragment URL
  của share link, không bao giờ gửi lên server.
- Không bảng nào chứa nội dung file, tên file gốc hay đoạn text
  người dùng so sánh, trừ khi người dùng tự đặt tiêu đề cho mục đã
  lưu (trường tuỳ chọn, cảnh báo rõ khi nhập).
- Mọi thực thể có `id` UUID, `created_at`, `updated_at` (UTC);
  xoá mềm chỉ dùng nơi cần khôi phục/audit, share hết hạn thì xoá
  cứng blob theo [platform-rules](platform-rules.md).
- Tên bảng/cột dùng tiếng Anh snake_case; quy tắc chi tiết ở
  [database-rules](database-rules.md).

## 2. Thực thể GĐ3

| Bảng | Trường chính | Ghi chú |
|---|---|---|
| `accounts` | `id`, `email` (duy nhất), `password_hash` (Argon2id), `display_name`, `locale`, `email_verified_at`, `status` | Tài khoản OAuth khung có thể không có mật khẩu; OAuth thật chưa kiểm chứng |
| `oauth_identities` | `account_id`, `provider`, `provider_subject` | Khung tính năng 43, tắt khi thiếu credential |
| `sessions` | `account_id`, `session_token_hash`, `refresh_token_hash`, `expires_at`, `refresh_expires_at`, `revoked_at` | Cookie session + refresh rotation; chỉ lưu băm token, không JWT, không token rõ |
| `auth_tokens` | `account_id`, `kind` (`email_verification`/`password_reset`), `token_hash`, `expires_at`, `used_at` | Token một lần; dev/test thư vào dev outbox, email thật chưa tích hợp |
| `account_settings` | `account_id`, `settings` (JSONB), `version` | Cài đặt đồng bộ kèm version chống ghi đè; không chứa nội dung diff |
| `shares` | `id`, `owner_id`, `encrypted_blob`, `blob_size`, `expires_at`, `password_hash` (tuỳ chọn), `max_views` (tuỳ chọn), `view_count`, `revoked_at` | Blob mã hoá phía client; `id` đủ entropy chống đoán link; băm mật khẩu chỉ để cổng tải blob |
| `share_comments` | `id`, `share_id`, `author_id` (tuỳ chọn), `line_anchor`, `encrypted_body`, `created_at` | Thân bình luận mã hoá phía client (52); server không đọc được |
| `history_folders` | `id`, `owner_id`, `name` | Thư mục lịch sử của một tài khoản |
| `history_items` | `id`, `owner_id`, `folder_id` (tuỳ chọn), `encrypted_blob`, `blob_size`, `title` (tuỳ chọn), `format_kind`, `version` | `format_kind` chỉ là loại định dạng; `version` cho xung đột đồng bộ (409) |
| `subscriptions` | `account_id`, `plan`, `status`, `current_period_end`, `provider`, `provider_ref` | GĐ3 chỉ bản ghi mock (`provider=mock`); gói/giá **giả định chưa chốt** |
| `billing_receipts` | `account_id`, `subscription_id`, `amount`, `currency`, `status`, `provider_ref`, `issued_at` | Biên nhận mock khung (50); không phải chứng từ thu tiền thật |
| `billing_events` | `provider`, `provider_event_id` (duy nhất), `account_id`, `event_kind`, `processed_at` | Khung chống xử lý trùng webhook; provider thật chưa chốt/kiểm chứng |
| `checkout_sessions` | `id`, `account_id`, `plan`, `status`, `provider`, `provider_ref`, `expires_at` | Phiên checkout mock khung (49); không phải phiên thu tiền thật |

Dev outbox (thư xác thực/đặt lại ở dev) và bộ đếm rate-limit/
quota là trạng thái trong tiến trình ở GĐ3, không phải bảng DB và
không cần Redis; dev outbox tắt ở production.
## 3. Thực thể GĐ4–GĐ5

| Bảng | Giai đoạn | Trường chính | Ghi chú |
|---|---|---|---|
| `teams` | GĐ4 | `id`, `name`, `owner_id`, `plan` | Workspace nhẹ, không đa tenant phức tạp |
| `team_members` | GĐ4 | `team_id`, `account_id`, `role` | Vai trò: admin/member; mời qua email có bảng lời mời riêng nếu cần |
| `api_keys` | GĐ4 | `owner_id`/`team_id`, `key_hash`, `key_prefix`, `quota`, `revoked_at` | Chỉ lưu băm khoá; khoá rõ hiển thị một lần lúc tạo |
| `api_usage_daily` | GĐ4 | `api_key_id`, `day`, `requests`, `bytes_processed` | Đếm quota, không lưu nội dung đã gửi qua API diff |
| `webhooks` | GĐ4 | `team_id`, `url`, `secret_hash`, `event_kinds`, `status` | Gửi sự kiện metadata, không kèm nội dung diff |
| `github_connections` | GĐ4 | `account_id`/`team_id`, `provider_account`, `token_encrypted` | Token mã hoá khi lưu, phạm vi quyền tối thiểu |
| `plugin_tokens` | GĐ5 | `account_id`, `token_hash`, `scope`, `revoked_at` | Token phạm vi hẹp cho extension/plugin |
| `ai_summary_jobs` | GĐ5 | `account_id`, `status`, `created_at`, `finished_at` | Không lưu nội dung đầu vào sau khi job xong; kết quả giữ theo chính sách xoá đã công bố |

## 4. Quan hệ chính

```text
accounts 1—n oauth_identities, sessions, auth_tokens, shares,
             history_folders, history_items
accounts 1—1 account_settings, subscriptions (hiện hành)
accounts 1—n billing_receipts, billing_events
shares   1—n share_comments
history_folders 1—n history_items (folder_id tuỳ chọn)
teams    1—n team_members n—1 accounts
teams/accounts 1—n api_keys 1—n api_usage_daily
teams    1—n webhooks
```

Share thuộc về tài khoản tạo ra; người mở share không cần tài
khoản và không tạo bản ghi nào ngoài bộ đếm lượt xem tổng hợp.
Lịch sử thuộc về một tài khoản; chia sẻ lịch sử cho team (nếu làm
ở GĐ4) phải qua cơ chế share riêng, không nới quyền đọc trực tiếp
bảng `history_items`.

## 5. Vòng đời và xoá dữ liệu

- Share tự hết hạn theo `expires_at` (mặc định giả định 7 ngày,
  chưa chốt), vượt `max_views` hoặc bị chủ thu hồi thì không tải
  được nữa; cleanup (endpoint admin có token, hoặc job nền khi
  deploy) xoá cứng blob + bình luận của share, không giữ bản sao.
- Xoá tài khoản: xoá hoặc ẩn danh hoá dữ liệu tài khoản, xoá share
  và lịch sử của tài khoản, giữ lại bản ghi thanh toán theo nghĩa
  vụ kế toán/pháp lý tối thiểu.
- Người dùng xuất được metadata tài khoản của mình; nội dung blob
  chỉ họ giải mã được nên máy chủ không "trả lại nội dung" thay họ.
- Sao lưu cơ sở dữ liệu chứa blob mã hoá và metadata; khôi phục sao
  lưu không làm lộ nội dung vì khoá không nằm trên server.

Cam kết công khai tương ứng ở
[privacy-and-data-handling](../01-product/privacy-and-data-handling.md)
và [privacy-and-compliance](../04-security-privacy/privacy-and-compliance.md).
