# Quyết Định Kiến Trúc (ADR) — DiffViet

Thư mục này ghi các quyết định kiến trúc và sản phẩm nền tảng của DiffViet
(tên tạm chờ Walter chốt), công cụ so sánh diff đa định dạng privacy-first.
Catalog 74 tính năng theo giai đoạn GĐ0 1–10, GĐ1 11–26, GĐ2 27–40,
GĐ3 41–52, GĐ4 53–64, GĐ5 65–74; API tổng 42 endpoint từ GĐ3; phiên bản
khởi đầu 1.0.0.

## Cách dùng ADR

- Mỗi quyết định lớn, khó đảo ngược hoặc ảnh hưởng nhiều giai đoạn có một
  ADR riêng: trạng thái, bối cảnh, quyết định, hệ quả, phương án đã xét.
- Trạng thái "Đề xuất" là quyết định kỹ thuật đang chờ rà soát khi bắt đầu
  code giai đoạn liên quan. Trạng thái "Đề xuất — chờ Walter chốt" là quyết
  định nền tảng/giá/thị trường: chưa chốt thì không triển khai phần phụ
  thuộc, không tự suy diễn thay Walter.
- Đảo ngược một ADR đã duyệt thì viết ADR mới thay thế và ghi rõ ADR cũ bị
  thay thế bởi ADR nào; không sửa lặng lẽ nội dung quyết định cũ.
- Số liệu trong ADR (ngưỡng file, thời hạn share, giới hạn gói) là giả định
  cần benchmark/chốt giá, ghi rõ ngay trong từng ADR.

## Mục lục

| ADR | Quyết định | Trạng thái | Giai đoạn áp dụng |
|---|---|---|---|
| [ADR-0001](0001-client-side-first.md) | Client-side-first: diff chạy trên máy người dùng, không upload nội dung mặc định | Đề xuất — chờ Walter chốt | GĐ0 trở đi |
| [ADR-0002](0002-nuxt4-prerender-seo.md) | Nuxt 4 + Nuxt UI v4, prerender trang công cụ cho SEO, editor là client island | Đề xuất | GĐ0 |
| [ADR-0003](0003-diff-engine-worker-wasm.md) | Diff engine jsdiff trong Web Worker trước, Rust `similar` WASM khi benchmark vượt ngưỡng | Đề xuất | GĐ1, xét lại theo benchmark |
| [ADR-0004](0004-editor-codemirror-vs-monaco.md) | Editor CodeMirror 6 so với Monaco theo bundle/mobile/merge | Đề xuất | GĐ1 |
| [ADR-0005](0005-share-link-encryption-expiry.md) | Share link mã hoá phía client, khoá ở fragment URL, hết hạn mặc định | Đề xuất — chờ Walter chốt | GĐ3 |
| [ADR-0006](0006-rust-axum-backend-phase3.md) | Backend Rust Axum + PostgreSQL chỉ từ GĐ3, modular monolith | Đề xuất | GĐ3 |
| [ADR-0007](0007-file-limits-heavy-formats.md) | Giới hạn file theo gói và xử lý định dạng nặng client-side | Đề xuất — chờ Walter chốt | GĐ2–GĐ3 |
| [ADR-0008](0008-pwa-tauri-desktop.md) | Web-first PWA, desktop Tauri 2 ở GĐ5 dùng chung frontend và diff core | Đề xuất | GĐ0 và GĐ5 |
| [ADR-0009](0009-seo-tool-pages-i18n.md) | SEO một trang đích cho mỗi cặp định dạng/công cụ, i18n vi/en | Đề xuất — chờ Walter chốt | GĐ0 trở đi |
| [ADR-0010](0010-abuse-quota-rate-limit.md) | Chống lạm dụng: quota, rate-limit, token share entropy cao, không lưu nội dung dạng rõ | Đề xuất | GĐ3–GĐ4 |

## Quan hệ giữa các ADR

- ADR-0001 là quyết định nền: mọi ADR khác phải nhất quán với cam kết
  không upload nội dung; muốn phá lệ phải thay thế ADR-0001 trước và cập
  nhật cam kết privacy công khai.
- ADR-0002 + ADR-0004 + ADR-0009 cùng quyết định tốc độ và khả năng tìm
  thấy của trang công cụ: prerender, bundle editor nhẹ, trang theo định dạng.
- ADR-0003 + ADR-0007 + ADR-0008 quyết định file lớn xử lý ở đâu: worker,
  WASM khi cần, desktop khi vượt trần web.
- ADR-0005 + ADR-0006 + ADR-0010 quyết định phần server từ GĐ3: chỉ giữ
  ciphertext và metadata, chống lạm dụng ngay từ thiết kế.

## Tài liệu liên quan

- [Mục lục docs](../README.md)
- [Kiến trúc](../03-backend-data/architecture.md)
- [Diff engine và thuật toán](../03-backend-data/diff-engine-and-algorithms.md)
- [Xử lý dữ liệu và riêng tư](../01-product/privacy-and-data-handling.md)
- [Checklist sẵn sàng trước khi code](../05-quality-process/coding-readiness-checklist.md)
- [Sổ rủi ro](../06-operations-customers/risk-register.md)
