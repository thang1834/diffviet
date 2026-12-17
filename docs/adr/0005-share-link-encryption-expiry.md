# ADR-0005: Share Link Mã Hoá Phía Client Và Hết Hạn

- Trạng thái: Đề xuất — chờ Walter chốt ở quyết định nền tảng/giá
- Ngày: 2026-12-17

## Bối cảnh

Chia sẻ kết quả so sánh là nhu cầu thật và là điểm thu tiền từ GĐ3, nhưng
cũng là nơi cam kết privacy dễ vỡ nhất: đối thủ bị cảnh báo vì link ngắn dễ
đoán, tuỳ chọn không hết hạn, nội dung lưu dạng đọc được trên server. Nếu
DiffViet lưu nội dung rõ để share, tuyên bố client-side-first mất ý nghĩa
với đúng dữ liệu người dùng quan tâm nhất.

## Quyết định

- Nội dung share được mã hoá phía client trước khi gửi; khoá giải mã nằm ở
  fragment URL (phần sau dấu `#`, trình duyệt không gửi lên server), server
  chỉ giữ ciphertext và metadata tối thiểu.
- Token share entropy cao, không đoán được; link hết hạn mặc định ngắn
  (giả định 7 ngày bản miễn phí, dài hơn theo gói trả phí — chờ chốt giá),
  người tạo thu hồi được bất kỳ lúc nào, hết hạn là xoá thật phía server.
- Tuỳ chọn mật khẩu bổ sung cho share nhạy cảm; thử mật khẩu sai bị
  rate-limit. Giới hạn kích thước share theo gói, cơ chế trần tách khỏi
  bảng giá.
- Mất link đầy đủ gồm fragment là mất khả năng giải mã; giao diện và hỗ trợ
  phải nói rõ, không hứa khôi phục nội dung.
- Comment trên share (nếu làm) cũng mã hoá cùng khoá hoặc không làm; không
  lưu comment dạng rõ gắn với nội dung đã mã hoá.

## Hệ quả

- Server bị xâm nhập cũng không đọc được nội dung share; cam kết privacy
  nhất quán từ diff tới chia sẻ, là điểm bán hàng rõ.
- Không tìm kiếm/lập chỉ mục nội dung share phía server, không xem trước
  nội dung trong email/thông báo, hỗ trợ không khôi phục được link mất khoá.
- Người dùng sao chép link thiếu fragment sẽ không mở được: cần giao diện
  sao chép nguyên link và thông báo lỗi phân biệt rõ trường hợp này.
- Xoay vòng định dạng mã hoá phải đọc được link cũ còn hạn hoặc chờ hết hạn
  tự nhiên; ghi phiên bản định dạng trong metadata.

## Phương án đã xét

- Lưu nội dung rõ, bảo vệ bằng token dài + hết hạn: đơn giản, hỗ trợ dễ,
  nhưng server đọc được mọi thứ, trái ADR-0001.
- Share bằng file báo cáo tự chứa, không server: privacy tốt và hợp MVP
  không backend, nhưng bất tiện cộng tác và không thu tiền được; giữ làm
  tính năng xuất bản, không thay share link GĐ3.
- Mã hoá nhưng khoá gửi kèm server để khôi phục: tiện hơn nhưng biến mã hoá
  thành hình thức, mất giá trị cam kết.
