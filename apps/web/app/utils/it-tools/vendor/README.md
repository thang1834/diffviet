# Thư viện vendor (chạy offline, không CDN)

Các file trong thư mục này được sao chép nguyên văn từ gói npm tương ứng để
công cụ chạy 100% tại trình duyệt, không phụ thuộc CDN. Chỉ sửa đổi cơ học:
đổi đuôi `.js` → `.cjs`, thêm đuôi `.cjs` vào `require(...)` nội bộ, trỏ
`encode-utf8`/`dijkstrajs` sang bản vendor kèm theo, và đổi `export default`
của encode-utf8 thành `module.exports`.

| Thư viện | Phiên bản | Giấy phép | File |
| --- | --- | --- | --- |
| bcryptjs (dcodeIO/bcrypt.js) | 2.4.3 | BSD-3-Clause (`LICENSE-bcryptjs.txt`) | `bcrypt.cjs` |
| bip39 (danh sách từ tiếng Anh) | 3.1.0 | ISC (`LICENSE-bip39.txt`) | `bip39-english.ts` (chuyển từ JSON sang TS) |
| qrcode (node-qrcode) | 1.5.3 | MIT (`LICENSE-qrcode.txt`) | `qrcode/` |
| dijkstrajs (phụ thuộc của qrcode) | 1.0.3 | MIT (`LICENSE-dijkstrajs.txt`) | `qrcode/dijkstra.cjs` |
| encode-utf8 (phụ thuộc của qrcode) | 2.0.0 | MIT, © Titus Wormer | `qrcode/encode-utf8.cjs` |
