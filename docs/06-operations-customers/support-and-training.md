# Hỗ Trợ Và Đào Tạo — DiffViet

> Hỗ trợ người dùng công cụ so sánh có một nguyên tắc riêng: **không yêu cầu
> người dùng gửi nội dung họ đang so sánh**. Mọi quy trình hỗ trợ phải giải
> quyết được vấn đề mà không cần xem hợp đồng, bảng lương hay code của họ.

## 1. Nguyên tắc

- Tự phục vụ trước: trang hướng dẫn theo định dạng, câu hỏi thường gặp và
  thông báo lỗi tiếng Việt rõ nguyên nhân xử lý phần lớn thắc mắc.
- Khi cần dữ liệu tái hiện, hướng dẫn người dùng tự tạo ví dụ tối thiểu đã
  xoá nội dung nhạy cảm, hoặc dùng file mẫu tự soạn của DiffViet; không nhận
  file thật qua email/chat hỗ trợ.
- Không bao giờ yêu cầu mật khẩu, khoá fragment của share link, API key hay
  mã xác thực; nhân viên hỗ trợ không có cách xem nội dung share đã mã hoá
  và phải nói rõ điều đó khi người dùng hỏi.
- Hỗ trợ bằng tiếng Việt là chính; tiếng Anh theo thị trường khi mở rộng.

## 2. Tầng hỗ trợ

| Tầng | Kênh | Phạm vi |
|---|---|---|
| 0 — Tự phục vụ | Trang hướng dẫn/FAQ theo trang công cụ, trang trạng thái | Cách dùng, giới hạn file, privacy, lỗi thường gặp |
| 1 — Hỗ trợ chung | Email/form liên hệ trong sản phẩm | Tài khoản, gói dịch vụ, share hết hạn, lỗi sử dụng |
| 2 — Kỹ thuật | Chuyển nội bộ kèm mã lỗi/phiên bản/trình duyệt | Lỗi engine/parser, API, desktop, sự cố |
| Khẩn — Privacy/bảo mật | Kênh báo cáo bảo mật riêng | Nghi ngờ rò nội dung, lỗ hổng, lạm dụng share |

- Form liên hệ chỉ hỏi thông tin cần thiết: mô tả vấn đề, định dạng file,
  khoảng kích thước, trình duyệt/phiên bản; cảnh báo không dán nội dung diff.
- Báo cáo lỗi tự động từ client (nếu người dùng đồng ý gửi) chỉ chứa mã lỗi
  và bucket kích thước theo [sự kiện đo lường](analytics-events.md).

## 3. SLA đề xuất nội bộ (giả định, chốt theo gói khi có giá)

Giá và giới hạn gói hiện là giả định chưa chốt, nên SLA dưới đây là khung
nội bộ để chuẩn bị, không phải cam kết công khai.

| Mức | Ví dụ | Phản hồi đầu tiên mục tiêu |
|---|---|---|
| Khẩn | Nghi ngờ rò nội dung, share mở sai người, thanh toán trừ tiền sai | Trong ngày làm việc, ưu tiên cao nhất |
| Cao | Không đăng nhập được, API lỗi hàng loạt, desktop không mở | 1 ngày làm việc |
| Thường | Hỏi cách dùng, giới hạn gói, yêu cầu tính năng | 2–3 ngày làm việc |

- Gói trả phí/team (GĐ3–GĐ4) có thể có SLA nhanh hơn khi bảng giá chốt;
  bản miễn phí không bị chặn tính năng lõi diff vì lý do hỗ trợ.

## 4. Tình huống hỗ trợ thường gặp

- **File quá lớn/không so được:** giải thích trần theo định dạng/gói, gợi ý
  chia nhỏ, tắt word refine, hoặc desktop GĐ5 cho file rất lớn; không đề
  nghị gửi file lên để "so hộ".
- **Kết quả diff trông sai:** hướng dẫn kiểm tra ignore option đang bật,
  encoding, NFC/NFD, thứ tự key JSON; xin ví dụ tối thiểu đã làm sạch.
- **Share link không mở được:** phân biệt hết hạn/thu hồi/thiếu phần fragment
  sau dấu `#` khi sao chép/sai mật khẩu; nhắc khoá nằm trong link nên mất
  link là không khôi phục được nội dung.
- **Lo ngại privacy:** chỉ trang giải thích kiểm chứng bằng DevTools, chính
  sách dữ liệu; nếu người dùng báo dấu hiệu rò thật, chuyển kênh khẩn ngay.
- **Thanh toán/gói (GĐ3+):** tra cứu theo mã giao dịch, không hỏi thông tin
  thẻ; hoàn/hạ gói theo chính sách trong
  [giá và gói](../01-product/pricing-and-packages.md) khi đã chốt.
- **Yêu cầu xoá dữ liệu:** hướng dẫn tự xoá lịch sử cục bộ/share/tài khoản;
  xác nhận xoá phía server theo
  [xử lý dữ liệu](../01-product/privacy-and-data-handling.md).

## 5. Hướng dẫn theo nhóm người dùng

- Người dùng văn phòng/pháp lý: so hợp đồng, văn bản hai bản, ignore dấu/
  whitespace, xuất báo cáo; nhấn mạnh không cần tải tài liệu lên.
- Kế toán/nhân sự: so Excel/CSV bảng kê, bảng lương hai kỳ, khoá hàng, lọc
  chỉ hàng đổi.
- Lập trình viên: diff code/JSON/YAML/log, custom ignore regex, xuất patch,
  API từ GĐ4.
- Quản trị team (GĐ4): mời thành viên, quyền share, API key, quota và thu
  hồi quyền khi nhân viên rời team.

## 6. Đào tạo

- Video/bài hướng dẫn ngắn theo từng trang công cụ, dùng dữ liệu mẫu tự soạn.
- Tài liệu API và ví dụ gọi API cho gói team/dev từ GĐ4, kèm giới hạn quota
  và xử lý mã lỗi theo [đặc tả API](../03-backend-data/api-specification.md).
- Nội dung đào tạo cập nhật cùng nhịp phát hành; tính năng đổi mà hướng dẫn
  cũ còn sai là lỗi phải sửa như lỗi sản phẩm.

## 7. Chất lượng hỗ trợ

- Đo thời gian phản hồi, tỉ lệ giải quyết ở tầng 0/1, chủ đề lặp lại nhiều
  nhất; chủ đề lặp lại thành cải tiến sản phẩm hoặc bài hướng dẫn mới.
- Rà soát định kỳ phiếu hỗ trợ để chắc chắn không ai lỡ lưu nội dung nhạy
  cảm của người dùng trong hệ thống hỗ trợ; phát hiện là xoá và rút kinh nghiệm.
- Lỗi thật từ hỗ trợ mở issue kèm test hồi quy theo
  [git và review](../05-quality-process/git-and-review-rules.md).
