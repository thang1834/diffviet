# ADR-0010: Chống Lạm Dụng — Quota, Rate-Limit, Token Entropy Cao

- Trạng thái: Đề xuất
- Ngày: 2026-12-17

## Bối cảnh

Từ GĐ3 server giữ ciphertext share và từ GĐ4 mở API/team: bề mặt lạm dụng
xuất hiện gồm lưu file lậu dạng mã hoá, spam share link, brute-force token/
mật khẩu share, vét quota API, tạo tài khoản hàng loạt để lách giới hạn.
Vì nội dung mã hoá phía client, server không quét được nội dung; chống lạm
dụng phải dựa trên metadata, quota và hành vi, không dựa trên đọc nội dung
người dùng.

## Quyết định

- Token share và API key entropy cao, lưu phía server dạng băm; thử sai bị
  rate-limit theo IP/tài khoản/token, khoá tạm khi vượt ngưỡng.
- Quota theo gói cho: số share đang sống, tổng dung lượng ciphertext, thời
  hạn tối đa, lượt API, thành viên team; số cụ thể theo bảng giá giả định
  chờ chốt, cơ chế cưỡng chế ở server, client chỉ hiển thị.
- Rate-limit theo endpoint và theo tài khoản/API key; trả mã lỗi chuẩn kèm
  thời gian thử lại, không xử lý nửa vời khi đã chặn.
- Phát hiện bất thường chỉ bằng metadata: tốc độ tạo share, tỉ lệ link hết
  hạn không ai mở, dung lượng tăng đột biến; biện pháp leo thang từ cảnh
  báo, siết quota, tới khoá tài khoản lạm dụng có quy trình khiếu nại.
- Không lưu nội dung dạng rõ ở bất kỳ đâu để "phục vụ chống lạm dụng";
  báo cáo lạm dụng từ người nhận link xử lý bằng thu hồi link, không cần
  đọc nội dung.

## Hệ quả

- Chi phí lưu trữ/băng thông được bảo vệ, share/API không thành kho file
  miễn phí vô hạn, uy tín privacy không bị đánh đổi lấy kiểm duyệt nội dung.
- Người dùng hợp lệ chạm quota sẽ bị chặn tạo mới; thông báo phải rõ trần,
  thời điểm giải phóng và cách nâng gói, trong khi diff client-side vẫn
  dùng bình thường.
- Chống lạm dụng bằng metadata có thể báo động giả; cần quy trình mở khoá
  và ghi nhận quyết định, không khoá lặng lẽ vĩnh viễn.
- Thêm vận hành: dashboard quota/lạm dụng, job dọn hết hạn, cảnh báo dung
  lượng; đã đưa vào docs quan trắc và vận hành.

## Phương án đã xét

- Không quota/rate-limit lúc đầu, xử lý khi bị lạm dụng: rẻ trước mắt nhưng
  một đợt spam share/API có thể đốt chi phí và uy tín trong vài ngày.
- Quét nội dung share phía server để chống lạm dụng: phá mã hoá đầu-cuối và
  ADR-0001, không chấp nhận.
- Bắt đăng nhập/xác minh nặng cho mọi lượt dùng: giảm lạm dụng nhưng giết
  trải nghiệm dùng ngay không tài khoản, là kênh tăng trưởng chính.
