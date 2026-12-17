# Quy tắc cơ sở dữ liệu — DiffViet

> Áp dụng từ GĐ3 với PostgreSQL qua sqlx. GĐ0–GĐ2 không có cơ sở
> dữ liệu máy chủ. Mô hình thực thể ở [data-model](data-model.md).

## 1. Nguyên tắc chung

- PostgreSQL là nguồn sự thật duy nhất cho dữ liệu máy chủ; không
  thêm Redis/cache cho tới khi rate-limit hoặc job nền thật sự cần
  và đo được, theo [platform-rules](platform-rules.md).
- Cơ sở dữ liệu không chứa nội dung diff dạng rõ: share và lịch sử
  chỉ là blob mã hoá phía client. Mọi đề xuất thêm cột chứa nội
  dung người dùng phải qua rà soát riêng tư trước.
- Tên bảng/cột tiếng Anh snake_case, số nhiều cho bảng
  (`accounts`, `shares`), khoá chính `id` UUID, khoá ngoại
  `<bảng_số_ít>_id`.

## 2. Kiểu dữ liệu và ràng buộc

- Thời gian `timestamptz` lưu UTC; hiển thị theo múi giờ người
  dùng phía client.
- Email chuẩn hoá chữ thường, chỉ mục duy nhất; trạng thái và gói
  dùng enum hoặc check constraint, không chuỗi tự do.
- Blob mã hoá lưu `bytea` khi kích thước vừa phải; nếu blob share
  lớn vượt ngưỡng vận hành đo được mới xét object storage, vẫn chỉ
  lưu bản mã hoá và metadata ở PostgreSQL.
- Tiền và quota dùng số nguyên theo đơn vị nhỏ nhất, không float.
  Giá/giới hạn gói hiện là **giả định chưa chốt**.

## 3. Chỉ mục và truy vấn

- Chỉ mục bắt buộc: `shares(owner_id, expires_at)`,
  `shares(expires_at)` cho job dọn hết hạn,
  `history_items(owner_id, created_at)`,
  `sessions(token_hash)`, `api_keys(key_hash)`,
  `billing_events(provider_event_id)` duy nhất.
- Danh sách dùng phân trang cursor theo `created_at` + `id`, không
  `OFFSET` sâu.
- Mọi truy vấn tài nguyên người dùng đều kèm điều kiện chủ sở hữu;
  rà soát code kiểm tra điểm này như kiểm tra bảo mật.

## 4. Xoá dữ liệu

- Share hết hạn: xoá cứng dòng và blob bởi job nền; không xoá mềm
  giữ lại blob "phòng khi cần".
- Xoá tài khoản: xoá share/lịch sử/cài đặt/phiên của tài khoản;
  ẩn danh hoá bản ghi thanh toán còn phải giữ theo nghĩa vụ tối
  thiểu.
- Xoá mềm chỉ cho thực thể cần audit khôi phục (ví dụ team), và
  phải có thời hạn xoá cứng ghi rõ.

## 5. Migration sqlx

- Migration đánh số tăng dần, không sửa migration đã áp dụng ở môi
  trường dùng chung; sửa sai bằng migration mới.
- Mỗi migration chạy được trên cơ sở dữ liệu rỗng và có đường lùi
  an toàn hoặc ghi rõ không lùi được kèm kế hoạch sao lưu.
- Thay đổi cột lớn trên bảng nhiều dòng dùng cách thêm cột mới →
  ghi song song → chuyển đổi, tránh khoá bảng dài.

## 6. Sao lưu và bảo mật dữ liệu

- Sao lưu tự động hằng ngày, kiểm tra khôi phục định kỳ; sao lưu
  chứa blob mã hoá và metadata, không chứa khoá giải mã.
- Kết nối cơ sở dữ liệu qua TLS, tài khoản ứng dụng quyền tối
  thiểu, thông tin kết nối chỉ ở biến môi trường/secret của máy
  chủ, không vào repo hay tài liệu.
- Nhật ký truy vấn không ghi tham số chứa blob, token hay mật khẩu
  đã băm.

## 7. Checklist duyệt thay đổi CSDL

1. Có cột nào chứa nội dung người dùng dạng rõ không? Nếu có, dừng
   và rà soát riêng tư.
2. Ràng buộc duy nhất/check và chỉ mục cho truy vấn mới đã đủ chưa?
3. Đường xoá dữ liệu và hết hạn cho thực thể mới là gì?
4. Migration có an toàn khi triển khai không downtime không?
