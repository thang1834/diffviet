# Danh Mục Sự Kiện Đo Lường — DiffViet

> Quy tắc bất biến: **sự kiện đo lường không chứa nội dung người dùng**.
> Cấm gửi text diff, đoạn trích, tên file, đường dẫn, tiêu đề share, comment,
> email đầy đủ, hay hash của nội dung. Vi phạm quy tắc này là sự cố privacy,
> xử lý theo [sổ rủi ro](risk-register.md).

## 1. Nguyên tắc thu thập

- Chỉ thu thập số liệu cần để trả lời câu hỏi sản phẩm cụ thể: trang công cụ
  nào được dùng, định dạng nào lỗi, file lớn có chậm không, phễu nâng gói
  rơi ở đâu.
- Ưu tiên đo lường tự host/không cookie định danh; người dùng tắt được đo
  lường và công cụ vẫn dùng đầy đủ, kể cả offline.
- Không script bên thứ ba đọc được DOM editor; nhà cung cấp analytics nào
  tự thu thập nội dung trang/form thì không dùng trên trang công cụ.
- Kiểm chứng bằng test: chèn chuỗi đánh dấu vào nội dung diff và tên file,
  khẳng định chuỗi không xuất hiện trong bất kỳ request đo lường nào — xem
  [kế hoạch kiểm thử](../05-quality-process/test-plan.md).

## 2. Quy ước đặt tên và cấu trúc

- Tên sự kiện snake_case, động từ quá khứ: `diff_completed`,
  `share_link_created`. Thuộc tính snake_case, giá trị là enum/số bucket.
- Mọi sự kiện kèm: `app_version`, `locale` (vi/en), `surface`
  (web/pwa/desktop), `plan` (guest/free/pro/team) khi biết.
- Kích thước và thời lượng luôn bucket hoá, ví dụ `size_bucket`:
  `lt_10kb`, `10kb_100kb`, `100kb_1mb`, `1mb_5mb`, `gt_5mb`;
  `duration_bucket`: `lt_100ms`, `100ms_500ms`, `500ms_2s`, `gt_2s`.
  Không gửi con số chính xác kèm định danh phiên.

## 3. Thuộc tính cho phép và cấm

| Cho phép | Cấm tuyệt đối |
|---|---|
| Định dạng diff (text/json/csv/excel/pdf/docx/image/folder) | Nội dung hai phía, đoạn trích, kết quả diff |
| Tuỳ chọn bật/tắt dạng boolean (ignore_case, ignore_diacritics…) | Tên file, đường dẫn, tiêu đề share, comment |
| Bucket kích thước/thời lượng/số hunk | Hash nội dung, số dòng chính xác kèm định danh |
| Mã lỗi chuẩn, giai đoạn lỗi (parse/diff/render) | Stack trace chứa nội dung, thông điệp lỗi gốc từ file |
| Trang công cụ, ngôn ngữ, nguồn giới thiệu gộp nhóm | URL chứa fragment share/khoá, query chứa dữ liệu người dùng |
| Gói dịch vụ, trạng thái quota dạng bucket | Email, tên, số điện thoại, thông tin thanh toán |

## 4. Danh mục sự kiện

### 4.1. Công cụ và diff (GĐ0–GĐ2)

| Sự kiện | Khi nào | Thuộc tính chính |
|---|---|---|
| `tool_page_viewed` | Mở trang công cụ | `tool` (text/json/excel…), `locale` |
| `diff_started` | Bắt đầu một lượt so sánh | `format`, `size_bucket`, `input_method` (paste/drop/file) |
| `diff_completed` | Diff xong | `format`, `duration_bucket`, `hunk_count_bucket`, tuỳ chọn ignore dạng boolean |
| `diff_failed` | Lỗi parse/engine/trần kích thước | `format`, `error_code`, `stage` |
| `diff_cancelled` | Người dùng huỷ diff file lớn | `format`, `size_bucket` |
| `merge_applied` | Merge một/nhiều hunk | `format`, `hunk_count_bucket` |
| `result_exported` | Xuất patch/HTML/PDF/copy | `format`, `export_type` |
| `pwa_installed` | Cài PWA | `surface` |
| `offline_session_started` | Mở công cụ khi offline | `tool` |

### 4.2. Tài khoản, share, gói (GĐ3–GĐ4)

| Sự kiện | Khi nào | Thuộc tính chính |
|---|---|---|
| `account_created` | Đăng ký xong | `method` (email/oauth) |
| `share_link_created` | Tạo share | `format`, `size_bucket`, `expiry_bucket`, `has_password` |
| `share_link_opened` | Mở share thành công phía client | `format` |
| `share_link_expired_view` | Mở link đã hết hạn/thu hồi | `reason` (expired/revoked) |
| `quota_limit_hit` | Chạm trần file/share/API | `limit_type`, `plan` |
| `plan_upgraded` / `plan_downgraded` | Đổi gói | `from_plan`, `to_plan` |
| `api_key_created` | Tạo API key (GĐ4) | `plan` |
| `team_member_invited` | Mời thành viên (GĐ4) | `role` |

### 4.3. Desktop (GĐ5)

| Sự kiện | Khi nào | Thuộc tính chính |
|---|---|---|
| `desktop_app_started` | Mở ứng dụng | `os` gộp nhóm, `app_version` |
| `folder_diff_completed` | Diff thư mục xong | `file_count_bucket`, `duration_bucket` |
| `desktop_update_applied` | Cập nhật bản mới | `from_version`, `to_version` |

## 5. Phễu chính

- SEO → dùng công cụ: `tool_page_viewed` → `diff_started` → `diff_completed`
  theo từng trang công cụ/ngôn ngữ, phục vụ
  [chiến lược SEO](seo-and-content-strategy.md).
- Dùng lặp lại: lượt diff theo tuần trên thiết bị (định danh ẩn danh xoay
  vòng, không gắn tài khoản khi chưa đăng nhập).
- Nâng gói: `quota_limit_hit` → xem trang giá → `plan_upgraded`; giá/giới
  hạn gói hiện là giả định chưa chốt nên phễu chỉ kích hoạt từ GĐ3.

## 6. Quản trị danh mục sự kiện

- Thêm sự kiện/thuộc tính mới phải sửa file này trong cùng PR, nêu câu hỏi
  sản phẩm cần trả lời và khẳng định không chứa nội dung người dùng.
- Sự kiện không còn dùng bị gỡ khỏi code và danh mục; dữ liệu đo lường cũ
  xoá theo thời hạn giữ đã khai trong
  [riêng tư và tuân thủ](../04-security-privacy/privacy-and-compliance.md).
- Rà soát định kỳ payload thật trên môi trường staging bằng chuỗi đánh dấu
  như mục 1; phát hiện rò là sự cố privacy mức cao nhất.

## 7. Checklist trước khi bật đo lường thật

- [ ] Mọi sự kiện trong code khớp danh mục này, không thuộc tính ngoài danh sách.
- [ ] Test chuỗi đánh dấu đạt cho mọi định dạng diff và share.
- [ ] Công tắc tắt đo lường hoạt động, mặc định tôn trọng tín hiệu Do Not Track.
- [ ] Chính sách privacy công khai mô tả đúng những gì thu thập.
- [ ] Không script đo lường nào tải trên trang công cụ ngoài danh sách đã duyệt.
