# ADR-0008: Web-First PWA, Desktop Tauri 2 Ở GĐ5

- Trạng thái: Đề xuất
- Ngày: 2026-12-17

## Bối cảnh

Người dùng tìm công cụ trên web và dùng ngay; desktop là nơi file lớn, thư
mục và offline tuyệt đối sống, nhưng làm desktop sớm nhân ba bề mặt phát
hành (Windows/macOS/Linux) trước khi biết nhu cầu. Đối thủ desktop mạnh
(Beyond Compare, WinMerge, Meld) đã chiếm thói quen người dùng chuyên sâu,
trong khi khoảng trống của DiffViet là web đa định dạng Việt hoá trước.
Mobile diff là nhu cầu phụ, không đáng một ứng dụng riêng sớm.

## Quyết định

- Web-first: Nuxt 4 PWA responsive là sản phẩm chính GĐ0–GĐ4, cài được,
  offline sau lần tải đầu cho công cụ đã nạp module.
- Desktop Tauri 2 ở GĐ5 (tính năng 65–74), dùng chung frontend và diff core
  Rust với web; thêm diff thư mục, file rất lớn dạng stream, tích hợp hệ
  điều hành và cập nhật có ký.
- Mobile chỉ PWA; chỉ xét ứng dụng riêng khi nhu cầu đã chứng minh và web
  tương đương đã ổn định.
- Mọi tính năng mới chạy trên web trước trừ tính năng bản chất desktop
  (thư mục, file vượt trần web); không fork nghiệp vụ giữa các bề mặt.

## Hệ quả

- Một codebase chính, phát hành web tức thì không qua duyệt store, tập
  trung nguồn lực vào engine/SEO/share.
- PWA trên iOS có giới hạn cài đặt/lưu trữ; lịch sử cục bộ có thể bị hệ
  điều hành dọn, phải cảnh báo và có đồng bộ tài khoản từ GĐ3 cho người cần.
- Desktop đến muộn nghĩa là người dùng file lớn/thư mục chưa được phục vụ
  ở giai đoạn đầu; chấp nhận để đổi tốc độ ra mắt web.
- Khi làm Tauri phải đầu tư ký số, kênh cập nhật và kiểm thử đa nền tảng;
  đã ghi trong quy tắc phát hành để không bất ngờ.

## Phương án đã xét

- Desktop ngay từ đầu cùng web: phủ file lớn sớm nhưng chia nguồn lực, chậm
  vòng lặp sản phẩm và SEO.
- Electron thay Tauri: hệ sinh thái lớn nhưng bản cài nặng, trái định vị
  nhẹ/offline và không dùng lại core Rust tự nhiên bằng Tauri.
- Ứng dụng mobile native sớm: tốn công nhất, nhu cầu diff trên điện thoại
  thấp, PWA đủ cho tra cứu nhanh.
