# Mô hình dữ liệu — DiffViet

> Kích hoạt từ GĐ3. GĐ0–GĐ2 không có cơ sở dữ liệu máy chủ: lịch sử
> và cài đặt nằm trong IndexedDB trên máy người dùng. File này chỉ
> mô hình hoá dữ liệu buộc phải ở server: tài khoản, share, lịch
> sử đồng bộ, thuê bao và (GĐ4) team/API key.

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
| `accounts` | `id`, `email` (duy nhất), `password_hash`, `display_name`, `locale`, `status` | Mật khẩu chỉ lưu băm mạnh; tài khoản OAuth có thể không có mật khẩu |
| `oauth_identities` | `account_id`, `provider`, `provider_subject` | Một tài khoản gắn nhiều nhà cung cấp |
| `sessions` | `account_id`, `token_hash`, `expires_at`, `last_seen_at` | Chỉ lưu băm token phiên, không lưu token rõ |
| `account_settings` | `account_id`, `settings` (JSONB) | Cài đặt đồng bộ: ngôn ngữ, tuỳ chọn diff mặc định; không chứa nội dung |
| `shares` | `id`, `owner_id`, `encrypted_blob`, `blob_size`, `expires_at`, `password_protected`, `view_count` | Blob mã hoá phía client; `id` đủ entropy chống đoán link |
| `history_items` | `id`, `owner_id`, `encrypted_blob`, `blob_size`, `title` (tuỳ chọn), `format_kind` | `format_kind` chỉ là loại định dạng (text/json/…), không phải nội dung |
| `subscriptions` | `account_id`, `plan`, `status`, `current_period_end`, `provider_ref` | Gói và giá là **giả định chưa chốt** |
| `billing_events` | `provider`, `provider_event_id` (duy nhất), `account_id`, `event_kind`, `processed_at` | Chống xử lý trùng webhook thanh toán |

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
accounts 1—n oauth_identities, sessions, shares, history_items
accounts 1—1 account_settings, subscriptions (hiện hành)
accounts 1—n billing_events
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

- Share tự hết hạn theo `expires_at` do người tạo chọn trong giới
  hạn gói; job nền xoá cứng blob sau hết hạn, không giữ bản sao.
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
