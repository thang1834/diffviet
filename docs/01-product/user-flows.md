# Luồng người dùng — DiffViet (tên tạm)

> Phiên bản khởi tạo 1.0.0. Luồng ghi theo giai đoạn của
> [feature-catalog.md](feature-catalog.md): GĐ0 1–10, GĐ1 11–26, GĐ2 27–40,
> GĐ3 41–52, GĐ4 53–64, GĐ5 65–74. Giá/giới hạn gói nhắc trong luồng là
> **giả định — chưa chốt**. Liên quan: [yêu cầu](requirements.md) ·
> [user stories](user-stories-use-cases.md) ·
> [quyền riêng tư](privacy-and-data-handling.md) ·
> [frontend requirements](../02-design-frontend/frontend-requirements.md)

## 1. Nguyên tắc luồng

- **Dùng ngay, không đăng nhập:** mọi luồng diff tại máy bắt đầu không cần
  tài khoản, kể cả sau khi có GĐ3. Đăng nhập chỉ xuất hiện khi người dùng
  chọn share/lịch sử đồng bộ/team.
- **Privacy nhìn thấy được:** mỗi màn hình nhập file có chỉ thị ngắn "xử lý
  trên máy của bạn, không tải lên máy chủ" và liên kết tới trang cam kết.
- **Lỗi nói rõ cách sửa:** file quá lớn, sai định dạng, regex không hợp lệ,
  PDF có mật khẩu — thông báo tiếng Việt kèm hành động tiếp theo, không mã
  lỗi trần.
- **Không mất việc đang làm:** đổi chế độ xem/ignore không xoá nội dung hai
  phía; tải lại trang khôi phục được phiên cục bộ nếu người dùng cho phép
  lưu lịch sử.

## 2. Luồng A — So sánh text lần đầu (GĐ1, luồng chính)

1. Người dùng vào trang công cụ từ tìm kiếm hoặc trang chủ; thấy hai ô nhập
   trái/phải, nút kéo-thả file, ví dụ mẫu và chỉ thị privacy.
2. Dán text hoặc thả file vào mỗi phía. Hệ thống nhận diện encoding/line
   ending, hiển thị tên file/kích thước/số dòng tại máy.
3. Bấm "So sánh" (hoặc tự so khi đủ hai phía, tuỳ cài đặt). Diff chạy trong
   worker; file lớn hiện tiến trình và nút huỷ.
4. Kết quả side-by-side: dòng thêm/xoá/sửa tô màu, thống kê, gập vùng không
   đổi. Người dùng chuyển unified, đổi độ chính xác dòng/từ/ký tự, bật
   ignore whitespace/case/dấu tiếng Việt — kết quả cập nhật tại chỗ.
5. Nhảy giữa các thay đổi bằng nút/phím tắt; sửa trực tiếp một phía thì
   diff tính lại.
6. Kết thúc bằng một trong: sao chép bản merge, tải patch/HTML/PDF, lưu vào
   lịch sử cục bộ, hoặc xoá để so cặp mới.

Nhánh lỗi: một phía trống → nhắc bổ sung, vẫn cho so với phía trống nếu
người dùng xác nhận; file nhị phân → chuyển luồng binary GĐ2 hoặc báo rõ ở
MVP; vượt trần kích thước → giải thích trần và gợi ý cắt file/desktop sau
này.

## 3. Luồng B — Merge từng thay đổi (GĐ1)

1. Từ kết quả diff, mỗi hunk có nút nhận thay đổi sang trái/phải.
2. Nhận một hunk cập nhật phía đích và đánh dấu hunk đã xử lý; hoàn tác
   khôi phục trạng thái trước.
3. "Nhận tất cả" theo một chiều có xác nhận khi số hunk lớn.
4. Sao chép/tải kết quả merge; hệ thống nhắc kiểm tra lại trước khi dùng
   cho code/hồ sơ quan trọng.

## 4. Luồng C — Custom ignore rules (GĐ1)

1. Mở cài đặt so sánh, thêm rule chuỗi hoặc regex (ví dụ bỏ qua timestamp,
   build number), đặt tên rule.
2. Regex không hợp lệ báo lỗi tại chỗ, không áp dụng rule hỏng.
3. Áp dụng: các dòng chỉ khác ở phần bị ignore được coi như không đổi và
   đánh dấu mờ để người dùng biết rule đang tác động.
4. Lưu rule vào profile cục bộ để dùng lại; xoá rule bất cứ lúc nào.

## 5. Luồng D — JSON/YAML/CSV semantic (GĐ2)

1. Thả hai file JSON/YAML/CSV; hệ thống nhận diện định dạng, parse tại máy.
2. Parse lỗi: chỉ vị trí lỗi, đề nghị diff dạng text.
3. JSON/YAML: cây cấu trúc thêm/xoá/sửa theo path, tuỳ chọn bỏ qua thứ tự
   key và thứ tự mảng; bấm một node nhảy tới đoạn text tương ứng.
4. CSV: bảng hàng/cột, chọn khoá hàng, lọc chỉ hàng đổi, xuất CSV kết quả.
5. Xuất báo cáo như luồng A.

## 6. Luồng E — Excel, PDF, Word/PowerPoint, ảnh, thư mục (GĐ2)

- **Excel:** chọn sheet hai phía (mặc định sheet cùng tên), diff theo ô, ẩn
  dòng/cột không đổi, lọc thay đổi, xuất báo cáo. File có mật khẩu: hỏi tại
  máy, sai mật khẩu báo rõ, không gửi mật khẩu đi đâu.
- **PDF:** chọn chế độ text theo trang hoặc ảnh trang; điều hướng trang có
  thay đổi; PDF scan không có text layer thì báo giới hạn và chỉ diff ảnh.
- **Word/PowerPoint:** trích xuất tại máy, diff theo đoạn/slide, xem thay
  đổi định dạng cơ bản, xuất báo cáo. Chỉ thị privacy nhấn mạnh file không
  tải lên để chuyển đổi.
- **Ảnh:** hai ảnh đặt cạnh, chọn slider/onion/blink/highlight; xem tỉ lệ
  lệch và danh sách vùng lệch; ảnh khác kích thước được hỏi cách căn
  (resize/pad) và ghi rõ lựa chọn; xuất PNG.
- **Thư mục/zip:** cây hai phía với trạng thái thêm/xoá/đổi; bấm file con mở
  diff tương ứng theo định dạng; vượt giới hạn số file thì báo và cho lọc
  theo đuôi file.

## 7. Luồng F — Lịch sử cục bộ và profiles (GĐ1–GĐ2)

1. Sau mỗi lần so sánh, mục lịch sử cục bộ được lưu trên thiết bị (người
   dùng tắt được).
2. Mở lại một mục khôi phục hai phía + cài đặt; xoá từng mục hoặc toàn bộ
   có xác nhận.
3. Profile cài đặt (ignore, chế độ xem, độ chính xác) đặt tên và áp dụng
   nhanh; profile mặc định cho code/văn bản/bảng tính là gợi ý, không ép.

## 8. Luồng G — Share link mã hoá (GĐ3)

1. Từ kết quả diff, bấm "Chia sẻ". Chưa đăng nhập thì mời đăng nhập/đăng ký,
   đồng thời vẫn đề nghị xuất file báo cáo không cần tài khoản.
2. Chọn thời hạn (mặc định giả định — chưa chốt), mật khẩu tuỳ chọn; giao
   diện giải thích khoá nằm trong link, ai có link + mật khẩu (nếu đặt) mở
   được, mất link thì không khôi phục được nội dung.
3. Trình duyệt mã hoá, gửi blob, nhận link hoàn chỉnh chứa fragment khoá;
   sao chép link.
4. Người nhận mở link: trình duyệt tải blob, giải mã tại máy bằng khoá
   trong fragment, hiển thị diff; link hết hạn/thu hồi hiện thông báo rõ,
   không lộ metadata nội dung.
5. Chủ share xem danh sách link, thu hồi, gia hạn trong giới hạn gói
   (giả định — chưa chốt); comment theo dòng nếu bật.

## 9. Luồng H — Tài khoản, gói Pro, team (GĐ3–GĐ4)

1. Đăng ký email/OAuth, xác thực, đặt lại mật khẩu; guest chuyển thành tài
   khoản không mất lịch sử cục bộ (hỏi có đồng bộ lên không).
2. Nâng cấp Pro: xem gói (giá giả định — chưa chốt), thanh toán qua cổng,
   trạng thái gói và hoá đơn trong cài đặt; huỷ gia hạn giữ quyền tới cuối
   kỳ đã trả.
3. Team: tạo workspace, mời thành viên, gán vai trò xem/sửa/quản trị, share
   và profile dùng chung; rời/xoá workspace có xác nhận và quy tắc dữ liệu
   rõ ràng.
4. Xoá tài khoản: cảnh báo dữ liệu sẽ xoá, xuất dữ liệu trước nếu muốn, xác
   nhận hai bước (xem [privacy-and-data-handling.md](privacy-and-data-handling.md)).

## 10. Luồng I — API cho nhà phát triển (GĐ4)

1. Tạo API key trong cài đặt, xem quota/credit còn lại (giả định — chưa
   chốt), đọc tài liệu API và mã lỗi.
2. Gọi API diff bằng key; nhận kết quả + credit đã dùng; webhook khi job
   dài xong.
3. Key lộ: thu hồi và tạo mới ngay; nhật ký sử dụng không chứa nội dung.

## 11. Luồng J — Desktop Tauri offline (GĐ5)

1. Cài desktop, mở file/thư mục từ hệ điều hành hoặc kéo-thả; mọi luồng
   A–F chạy offline, file lớn/thư mục thật trên đĩa.
2. Tuỳ chọn đăng nhập để đồng bộ share/profile; không đăng nhập vẫn dùng
   đầy đủ diff tại máy.
3. Cập nhật ứng dụng theo
   [app-release-rules.md](../06-operations-customers/app-release-rules.md),
   không tự gửi nội dung người dùng trong báo cáo lỗi.
