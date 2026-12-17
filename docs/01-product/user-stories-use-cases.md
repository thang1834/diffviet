# User stories và use cases — DiffViet (tên tạm)

> Phiên bản khởi tạo 1.0.0. Story ghi theo giai đoạn của
> [feature-catalog.md](feature-catalog.md) (GĐ0 1–10, GĐ1 11–26, GĐ2 27–40,
> GĐ3 41–52, GĐ4 53–64, GĐ5 65–74). Giá/giới hạn gói là giả định — chưa
> chốt. Liên quan: [yêu cầu](requirements.md) · [luồng người dùng](user-flows.md) ·
> [tiêu chí nghiệm thu MVP](mvp-acceptance-criteria.md) ·
> [test cases](../05-quality-process/test-cases.md)

## 1. Nhân vật (personas)

| Persona | Bối cảnh | Điều họ sợ nhất |
|---|---|---|
| Dev | So code/cấu hình/log nhiều lần mỗi ngày | Tool chậm, bắt đăng nhập, lộ code nội bộ |
| Kế toán / hành chính | So hai bản Excel/CSV, biểu mẫu | Tải bảng lương/danh sách lên site lạ |
| Pháp chế | Rà soát hai bản hợp đồng Word/PDF | Upload hợp đồng để convert, sót thay đổi nhỏ |
| Cán bộ hồ sơ | So biểu mẫu, danh sách có dấu tiếng Việt | Khác biệt dấu/encoding làm nhiễu kết quả |
| Trưởng nhóm | Chia sẻ kết quả so sánh cho đội | Link share không hết hạn, ai có link cũng xem mãi |
| Nhà phát triển tích hợp | Gọi API diff trong hệ thống riêng | Giá/quota khó đoán, lưu nội dung request |

## 2. GĐ1 — MVP text/code (tính năng 11–26)

- **US-01:** Là dev, tôi dán hai đoạn code và thấy ngay dòng thêm/xoá/sửa
  side-by-side, để không phải cài tool hay đăng nhập.
  Chấp nhận: không tường đăng nhập; diff chạy tại máy; cuộn đồng bộ.
- **US-02:** Là dev, tôi chuyển unified và độ chính xác từ/ký tự mà không so
  lại, để xem thay đổi nhỏ trong dòng dài.
- **US-03:** Là cán bộ hồ sơ, tôi bật "bỏ qua dấu tiếng Việt" và "bỏ qua
  khoảng trắng" để hai bản danh sách chỉ khác dấu/căn lề được coi như giống
  nhau, nhưng vẫn thấy đánh dấu mờ chỗ đã bỏ qua.
- **US-04:** Là dev, tôi đặt custom ignore rule cho timestamp/build number
  để log hai lần chạy chỉ còn khác biệt thật.
  Chấp nhận: regex sai báo lỗi tại chỗ; rule lưu vào profile.
- **US-05:** Là người rà soát văn bản, tôi sửa trực tiếp phía phải và diff
  tính lại ngay, để thử phương án sửa mà không rời trang.
- **US-06:** Là dev, tôi merge từng hunk sang phía trái và hoàn tác được,
  rồi sao chép kết quả.
- **US-07:** Là dev, tôi tải unified patch và áp dụng bằng `git apply` sạch
  trên repo của mình.
- **US-08:** Là người dùng quay lại, tôi mở lịch sử cục bộ trên chính thiết
  bị này để so lại cặp hôm qua, và xoá được toàn bộ lịch sử khi dùng máy
  chung.
- **US-09:** Là người dùng file lớn, tôi thấy tiến trình và huỷ được thay vì
  tab treo; file vượt trần được giải thích rõ.
- **US-10:** Là người dùng điện thoại, tôi mở link công cụ, dán hai đoạn
  ngắn và nhảy giữa các thay đổi bằng nút bấm.

## 3. GĐ2 — Định dạng và file (tính năng 27–40)

- **US-11:** Là dev, tôi so hai file JSON mà thứ tự key khác nhau và chỉ
  thấy giá trị thật sự đổi, theo path rõ ràng.
- **US-12:** Là DevOps, tôi so hai cấu hình YAML và biết key nào thêm/xoá/
  sửa mà không bị nhiễu bởi thụt lề.
- **US-13:** Là kế toán, tôi so hai CSV theo khoá mã nhân viên, lọc chỉ hàng
  đổi và xuất kết quả, thay vì diff text thô lệch dòng.
- **US-14:** Là kế toán, tôi so hai Excel theo ô trên cùng sheet, ẩn dòng
  không đổi, và file không rời máy.
- **US-15:** Là pháp chế, tôi so hai bản Word tại trình duyệt — không upload
  để convert — và xuất báo cáo đoạn thêm/xoá/sửa.
- **US-16:** Là pháp chế, tôi so hai PDF theo text từng trang và theo ảnh
  trang khi cần nhìn bố cục; PDF có mật khẩu được hỏi tại máy.
- **US-17:** Là designer, tôi kéo slider trên hai ảnh để thấy vùng lệch,
  xem tỉ lệ pixel lệch và danh sách vùng lệch.
- **US-18:** Là dev, tôi thả hai thư mục (hoặc zip) và thấy file nào
  thêm/xoá/đổi, bấm vào file con để diff chi tiết.
- **US-19:** Là người dùng gặp file nhị phân, tôi được báo rõ và xem hash/
  kích thước/hex giới hạn thay vì diff text vô nghĩa.

## 4. GĐ3 — Tài khoản và chia sẻ (tính năng 41–52)

- **US-20:** Là trưởng nhóm, tôi tạo share link hết hạn sau thời gian tôi
  chọn, biết rằng nội dung mã hoá phía client và máy chủ không đọc được.
  Chấp nhận: giao diện giải thích khoá trong link; thu hồi được; hết hạn
  thì không mở được nữa.
- **US-21:** Là người nhận link, tôi mở diff ngay không cần tài khoản; link
  hết hạn hiện thông báo rõ, không lộ nội dung.
- **US-22:** Là người dùng nhiều máy, tôi đăng nhập để lịch sử đã chủ động
  lưu và profile đồng bộ, trong khi diff tại máy vẫn không cần đăng nhập.
- **US-23:** Là người dùng Pro (giá giả định — chưa chốt), tôi có giới hạn
  share/file cao hơn và quản lý được hoá đơn/huỷ gia hạn.
- **US-24:** Là người dùng muốn rời dịch vụ, tôi xuất dữ liệu của mình rồi
  xoá tài khoản, và share thuộc tài khoản bị xoá theo.

## 5. GĐ4 — Team/API/merge 3 chiều (tính năng 53–64)

- **US-25:** Là trưởng nhóm, tôi tạo workspace, mời thành viên với vai trò
  xem/sửa, dùng chung profile so sánh của đội.
- **US-26:** Là nhà phát triển tích hợp, tôi tạo API key, gọi diff
  text/JSON/CSV và biết credit đã dùng; tài liệu nói rõ nội dung request
  được xử lý phía máy chủ và chính sách lưu trữ.
- **US-27:** Là dev, tôi merge 3 chiều base/left/right và giải quyết conflict
  từng hunk khi hai người cùng sửa một file.
- **US-28:** Là dev, tôi so hai commit/branch trong repo được cấp quyền mà
  không tải file về tay.

## 6. GĐ5 — Desktop và mở rộng (tính năng 65–74)

- **US-29:** Là người dùng file lớn/thư mục, tôi cài desktop Tauri chạy
  offline, mở file từ hệ điều hành và so thư mục thật trên đĩa.
- **US-30:** Là người dùng hay so text trên web, tôi bôi đen hai đoạn và gọi
  extension để diff ngay.
- **US-31:** Là người rà soát dài, tôi bật AI tóm tắt khác biệt chỉ sau khi
  được hỏi rõ nội dung nào sẽ gửi đi — hoặc chạy tại máy nếu có.

## 7. Use case biên bắt buộc xử lý

| Tình huống | Hành vi kỳ vọng |
|---|---|
| Hai phía giống hệt | Thông báo "không có khác biệt" kèm thống kê, không màn hình trống |
| Một phía trống / cả hai trống | Nhắc bổ sung; cho so với phía trống khi xác nhận |
| File rỗng, file chỉ dòng trống | Diff đúng, không lỗi |
| Encoding lạ, ký tự hỏng | Báo vị trí/đề nghị đổi encoding, không hiển thị rác lặng lẽ |
| CRLF vs LF, NFC vs NFD | Tuỳ chọn chuẩn hoá; mặc định không báo khác biệt giả |
| Dòng cực dài (minified/base64) | Cảnh báo, hạ cấp refine, không treo tab |
| JSON/YAML sai cú pháp | Chỉ vị trí lỗi, đề nghị diff text |
| Excel nhiều sheet, sheet không trùng tên | Cho chọn cặp sheet thủ công |
| PDF scan không text layer | Nói rõ giới hạn, diff ảnh trang |
| Ảnh khác kích thước | Hỏi cách căn, ghi rõ lựa chọn |
| Share link sai khoá/hết hạn/thu hồi | Thông báo rõ, không lộ metadata nội dung |
| Regex ignore không hợp lệ | Lỗi tại chỗ, rule cũ vẫn giữ |
| Mất mạng giữa chừng (web) | Diff tại máy vẫn chạy; share/đồng bộ báo lỗi và thử lại được |
