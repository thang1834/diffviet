# Triển Khai Và Vận Hành — DiffViet

> Lõi sản phẩm chạy trên máy người dùng nên vận hành nhẹ ở đầu và nặng dần
> theo giai đoạn: GĐ0–GĐ2 static hosting + CDN, backend Rust Axum +
> PostgreSQL từ GĐ3, desktop Tauri 2 ở GĐ5. Catalog 74 tính năng, API tổng
> 42 endpoint. Deploy production chỉ khi Walter có lời.

## 1. Môi trường

| Môi trường | Mục đích | Dữ liệu |
|---|---|---|
| Local | Phát triển, benchmark, kiểm chứng privacy | Corpus mẫu sinh tự động, không dữ liệu thật |
| Preview | Mỗi PR một bản xem trước để nghiệm thu giao diện/SEO | Như local |
| Staging (từ GĐ3) | Kiểm thử tài khoản/share/billing sandbox, migration | Dữ liệu giả, share ciphertext mẫu |
| Production | Người dùng thật | Chỉ dữ liệu theo [xử lý dữ liệu](../01-product/privacy-and-data-handling.md) |

- Cấu hình qua biến môi trường, secret nằm ở kho secret của nền tảng deploy,
  không commit vào repo/docs; luân chuyển secret định kỳ và khi đổi người vận hành.
- Tên miền, nhà cung cấp static hosting/CDN và máy chủ GĐ3 là quyết định mở
  chờ Walter chốt; docs này mô tả yêu cầu, không tự chọn nhà cung cấp.

## 2. Thành phần vận hành theo giai đoạn

- **GĐ0–GĐ2 (tính năng 1–40):** bản prerender Nuxt 4 phục vụ qua CDN, PWA
  service worker, không máy chủ ứng dụng, không cơ sở dữ liệu. Chi phí gần
  như cố định theo băng thông; lượt diff không tốn tài nguyên server.
- **GĐ3 (41–52):** thêm backend Rust Axum + PostgreSQL cho tài khoản, share
  link mã hoá phía client, lịch sử đồng bộ, billing. Blob share là
  ciphertext, server không có khoá giải mã — [ADR-0005](../adr/0005-share-link-encryption-expiry.md),
  [ADR-0006](../adr/0006-rust-axum-backend-phase3.md).
- **GĐ4 (53–64):** team/API/webhook; thêm hàng đợi job hết hạn share, dọn
  quota, gửi webhook có retry; Redis chỉ khi tải thật chứng minh cần.
- **GĐ5 (65–74):** kênh cập nhật desktop Tauri có ký, máy chủ phân phối bản
  cài; desktop vẫn dùng offline đầy đủ khi máy chủ cập nhật sập.

## 3. Phát hành web

- Build prerender toàn bộ trang công cụ/nội dung; kiểm tra sitemap, thẻ
  meta/hreflang vi/en, ngân sách bundle trước khi đẩy CDN.
- Tài sản tĩnh băm nội dung (content hash) và cache dài hạn; HTML cache
  ngắn có kiểm soát để bản mới tới người dùng nhanh mà không vỡ PWA cũ.
- Service worker: bản mới chờ người dùng đồng ý hoặc phiên diff trống mới
  kích hoạt, không làm mất nội dung đang soạn — xem
  [yêu cầu phi chức năng](../05-quality-process/nonfunctional-requirements.md).
- Sau phát hành kiểm chứng live: mở trang công cụ chính, chạy một lượt diff
  mẫu từng định dạng chính, kiểm offline PWA, rồi mới báo cáo kèm phiên
  bản/commit và thời điểm.

## 4. Migration khi phát hành (từ GĐ3)

- Migration PostgreSQL chạy trước hoặc cùng lúc với bản backend tương thích
  ngược; không sửa migration đã phát hành.
- Thay đổi định dạng share ciphertext phải đọc được link cũ còn hạn hoặc
  chờ hết hạn tự nhiên; không có đường nào cần nội dung rõ ở server.
- Job hết hạn/xoá dữ liệu chạy nền có log đếm số bản ghi, không log nội dung.

## 5. Quay lui (rollback)

- Web tĩnh: quay lui bằng cách trỏ CDN về bản build trước; PWA trên máy
  người dùng nhận bản quay lui như một bản cập nhật bình thường.
- Backend: giữ bản trước chạy được với schema hiện tại trong cửa sổ quay
  lui đã định; migration phá vỡ tương thích phải tách bước để quay lui được.
- Desktop: kênh cập nhật rút bản lỗi, người dùng giữ bản cũ vẫn dùng offline.
- Sự cố privacy (nghi ngờ nội dung bị gửi lên) không chờ quay lui đẹp: tắt
  ngay tính năng/script gây ra, giữ bằng chứng, xử lý theo sổ rủi ro và
  [riêng tư và tuân thủ](../04-security-privacy/privacy-and-compliance.md).

## 6. Sao lưu và khôi phục (từ GĐ3)

- PostgreSQL sao lưu tự động hằng ngày, giữ nhiều thế hệ, kiểm tra khôi phục
  định kỳ trên staging; blob share ciphertext sao lưu cùng chu kỳ.
- Sao lưu không làm link đã hết hạn/đã xoá sống lại sau khôi phục: khôi
  phục xong phải chạy lại job hết hạn trước khi mở traffic.
- Dữ liệu cục bộ trên máy người dùng (lịch sử, phiên diff) không sao lưu lên
  server; mất thiết bị là mất lịch sử cục bộ trừ khi đã đồng bộ GĐ3.

## 7. Vận hành nội dung SEO

- Trang công cụ theo cặp định dạng/từ khoá vi+en phát hành cùng nhịp tính
  năng; trang nào tính năng chưa sẵn thì chưa xuất bản, không tạo trang rỗng
  để "giữ chỗ" — xem [SEO và nội dung](seo-and-content-strategy.md).
- Theo dõi thứ hạng/lưu lượng theo trang công cụ bằng dữ liệu tổng hợp,
  không gắn định danh người dùng vào nội dung diff.

## 8. Runbook sự cố thường gặp

| Sự cố | Xử lý đầu tiên |
|---|---|
| Trang công cụ trắng sau phát hành | Quay lui CDN, kiểm tra lỗi JS/CSP trên bản live |
| PWA kẹt bản cũ | Kiểm tra service worker và cache HTML, phát bản sửa có cơ chế tự làm mới an toàn |
| Share link không mở được (GĐ3) | Phân biệt hết hạn/thu hồi/sai khoá fragment/lỗi server; không yêu cầu người dùng gửi nội dung để debug |
| Backend quá tải do lạm dụng | Bật siết rate-limit/quota theo [chống lạm dụng](../04-security-privacy/abuse-and-rate-limiting.md), bảo vệ luồng diff client-side không bị ảnh hưởng |
| Nghi ngờ rò nội dung | Tắt tính năng/script liên quan, giữ log metadata, báo Walter ngay, truyền thông minh bạch theo sổ rủi ro |
| Thanh toán lỗi hàng loạt (GĐ3) | Tắt checkout mới, giữ quyền gói hiện tại, đối soát với nhà cung cấp thanh toán |

## 9. Checklist vận hành định kỳ

- Hằng tuần: lỗi client tổng hợp, trang SEO tụt hạng bất thường, dung lượng
  share sắp hết hạn tồn đọng, cảnh báo SLO.
- Hằng tháng: rà dependency và giấy phép, kiểm tra khôi phục sao lưu (GĐ3+),
  rà sự kiện analytics còn đúng danh mục cho phép, cập nhật
  [sổ rủi ro](risk-register.md).
- Mỗi phát hành: kiểm chứng privacy 0 byte, benchmark hồi quy, ngân sách
  bundle, ghi chú phát hành — theo [quy tắc phát hành](app-release-rules.md)
  và [quan trắc và SLO](observability-and-slo.md).
