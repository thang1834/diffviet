# ADR-0006: Backend Rust Axum + PostgreSQL Chỉ Từ GĐ3

- Trạng thái: Đề xuất
- Ngày: 2026-12-17

## Bối cảnh

MVP diff không cần server: xử lý client-side, lịch sử cục bộ, xuất file
báo cáo. Dựng backend ngay từ đầu tốn chi phí vận hành, bề mặt tấn công và
thời gian, trong khi chưa có dữ liệu nào buộc phải ở server. Tới GĐ3 mới
phát sinh nhu cầu thật: tài khoản, share link cho người khác mở, lịch sử đa
thiết bị, billing; GĐ4 thêm team/API/webhook. Tổng đích 42 endpoint, nhỏ
hơn một bậc so với nền tảng giao dịch vì lõi không nằm trên server.

## Quyết định

- GĐ0–GĐ2 không backend ứng dụng: static hosting + CDN, không API "cho có".
- Từ GĐ3 dựng backend Rust Axum + sqlx + PostgreSQL, modular monolith theo
  miền: account, share, history, billing, sau đó team, api-key, webhook,
  admin/quota.
- Không đa tenant từ đầu: tài khoản cá nhân trước, workspace team nhẹ ở GĐ4
  khi có gói team thật.
- Server chỉ giữ dữ liệu buộc phải ở server: tài khoản, ciphertext share,
  metadata, trạng thái gói; không nhận nội dung diff dạng rõ ở bất kỳ
  endpoint nào.
- Redis/hàng đợi/object storage chỉ thêm khi tải thật chứng minh cần
  (rate-limit, job hết hạn, webhook retry), PostgreSQL gánh giai đoạn đầu.

## Hệ quả

- MVP ra mắt nhanh, chi phí gần như cố định, ít bề mặt tấn công; đội tập
  trung vào engine và SEO.
- Doanh thu chỉ đến từ GĐ3, nên định giá phải bán share/lịch sử/team/API/
  desktop chứ không bán tính năng lõi diff miễn phí.
- Khi backend xuất hiện, phải bổ sung vận hành thật: sao lưu, migration,
  SLO, chống lạm dụng — đã chuẩn bị khung trong docs vận hành.
- Rust khớp thế mạnh của đội và dùng lại diff core cho API/desktop; đổi lại
  tốc độ viết CRUD chậm hơn framework web động, chấp nhận được với 42 endpoint.

## Phương án đã xét

- Backend ngay GĐ0: sẵn sàng cho tài khoản/share nhưng trả chi phí vận hành
  và bảo mật trước khi có người dùng, dễ bịa endpoint thừa.
- Backend Node/TypeScript dùng chung ngôn ngữ frontend: viết nhanh nhưng
  tách khỏi core Rust dự kiến cho WASM/desktop, hai hệ sinh thái vẫn phải nuôi.
- Dịch vụ backend có sẵn (BaaS): nhanh lúc đầu nhưng dữ liệu share/tài khoản
  nằm ở nhà cung cấp thứ ba, khó giữ cam kết privacy và khó rời đi.
