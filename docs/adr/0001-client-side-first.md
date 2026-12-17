# ADR-0001: Client-Side-First — Diff Chạy Trên Máy Người Dùng

- Trạng thái: Đề xuất — chờ Walter chốt ở quyết định nền tảng
- Ngày: 2026-12-17

## Bối cảnh

Người dùng so sánh hợp đồng, bảng lương, hồ sơ và code nội bộ — nội dung
nhạy cảm mà họ ngại dán lên trang nước ngoài. Đối thủ đa định dạng hiện tại
xử lý text/PDF trong trình duyệt nhưng vẫn gửi Word/PowerPoint lên dịch vụ
chuyển đổi của họ; nhóm công cụ Việt hoá hiện chỉ làm text. Khoảng trống
lớn nhất là đa định dạng + 100% client-side + tiếng Việt, với cam kết kiểm
chứng được "0 byte nội dung tải lên". Đây là quyết định nền tảng: nó ràng
buộc kiến trúc, chi phí, SEO, analytics và mọi tính năng sau này.

## Quyết định

- Mọi phép so sánh chạy trên máy người dùng: text/code, JSON/YAML/CSV,
  Excel, PDF, ảnh, Word/PowerPoint đều parse và diff phía client (Web
  Worker/WASM trên web, native trên desktop GĐ5).
- Luồng diff thường không gửi nội dung, tên file hay hash nội dung lên mạng;
  kiểm chứng bằng test network là cổng phát hành.
- Không tài khoản vẫn dùng đầy đủ tính năng lõi; server chỉ xuất hiện từ
  GĐ3 cho tài khoản/share/billing và chỉ giữ ciphertext + metadata.
- Analytics/log không chứa nội dung người dùng; không script bên thứ ba đọc
  được DOM editor; CSP chặt.
- Tính năng nào buộc phải gửi nội dung đi (ví dụ AI tóm tắt ở GĐ5 nếu làm)
  phải có đồng ý rõ từng lần và sửa cam kết công khai trước khi bật.

## Hệ quả

- Khác biệt hoá rõ, chi phí hạ tầng GĐ0–GĐ2 gần mức static hosting, offline
  PWA tự nhiên, bề mặt tấn công phía server nhỏ.
- Giới hạn bởi RAM/CPU trình duyệt: file rất lớn cần trần theo tầng và
  desktop GĐ5; parser định dạng nặng phải chạy được client-side, không có
  đường tắt upload để convert.
- Không có dữ liệu nội dung để huấn luyện/cá nhân hoá phía server; đo lường
  chỉ ở mức tổng hợp không nội dung.
- Một lần lặng lẽ upload là mất uy tín không lấy lại được, nên cam kết này
  phải được bảo vệ bằng test tự động chứ không chỉ bằng quy ước.

## Phương án đã xét

- Server-side diff như một số đối thủ web: file lớn dễ xử lý hơn nhưng phá
  định vị privacy, tốn chi phí theo lượt, người dùng nhạy cảm không dám dùng.
- Lai: text client-side, định dạng nặng upload convert: đúng điểm yếu của
  đối thủ, cam kết privacy thành nửa vời và khó truyền thông.
- Chỉ desktop offline: privacy tuyệt đối nhưng mất kênh SEO/web dùng ngay,
  là kênh tăng trưởng chính của loại sản phẩm này.
