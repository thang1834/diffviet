# Chiến Lược SEO Và Nội Dung — DiffViet

> Người dùng tìm công cụ so sánh theo nhu cầu cụ thể ("so sánh hai file
> Excel", "json diff") và dùng ngay không đăng ký. SEO là kênh tăng trưởng
> chính, nhưng không đánh đổi privacy: trang công cụ không tường đăng nhập,
> không script quảng cáo đọc nội dung. Quyết định nền:
> [ADR-0009](../adr/0009-seo-tool-pages-i18n.md),
> [ADR-0002](../adr/0002-nuxt4-prerender-seo.md).

## 1. Nguyên tắc

- Mỗi trang đích là một công cụ dùng được thật kèm nội dung hướng dẫn thật;
  không tạo trang rỗng/nhân bản chỉ đổi từ khoá (thin content) để giữ chỗ.
- Không tường đăng nhập, không bắt cài ứng dụng, không popup che công cụ;
  tính năng lõi text diff không giới hạn lượt ở bản miễn phí (điểm khác
  biệt so với đối thủ meter tính năng cốt lõi).
- Tốc độ là một phần của SEO: ngân sách bundle và Core Web Vitals theo
  [yêu cầu phi chức năng](../05-quality-process/nonfunctional-requirements.md);
  editor/parser nặng nạp lazy sau khi người dùng tương tác.
- Nội dung viết gốc bằng tiếng Việt cho thị trường Việt, bản tiếng Anh viết
  lại theo nhu cầu tìm kiếm tiếng Anh, không dịch máy hàng loạt.

## 2. Trang công cụ theo cặp định dạng và từ khoá

Mỗi cặp định dạng/công cụ có một trang đích prerender, URL ngắn mô tả đúng
việc, công cụ đặt sẵn đúng chế độ của trang đó.

| Nhóm trang | Ví dụ từ khoá vi | Ví dụ từ khoá en | Giai đoạn |
|---|---|---|---|
| Text/code | so sánh văn bản, so sánh hai đoạn text, kiểm tra khác biệt | text diff, compare text online | GĐ1 |
| Code theo ngôn ngữ | so sánh code JavaScript/Python/SQL | javascript diff, sql diff | GĐ1–GĐ2 |
| JSON/YAML/XML | so sánh JSON, kiểm tra khác biệt JSON | json diff, yaml diff | GĐ2 |
| CSV/Excel | so sánh hai file Excel, so sánh CSV | excel compare, csv diff | GĐ2 |
| PDF/Word/PowerPoint | so sánh hai file PDF, so sánh Word | pdf compare, word document compare | GĐ2 |
| Ảnh | so sánh hai hình ảnh, tìm điểm khác nhau giữa hai ảnh | image diff, compare images | GĐ2 |
| Thư mục | so sánh hai thư mục | folder compare | GĐ5 (desktop) |
| Theo nhu cầu | so sánh hợp đồng, so sánh bảng lương, bỏ qua dấu tiếng Việt khi so sánh | compare contracts online privately | GĐ1–GĐ3 |

- Trang theo nhu cầu chỉ xuất bản khi tính năng tương ứng dùng được thật và
  nội dung hướng dẫn đúng quy trình của nhu cầu đó, ví dụ so hợp đồng kèm
  hướng dẫn ignore dấu/whitespace và cảnh báo privacy.
- Trang cặp chéo định dạng (PDF ↔ Word, Excel ↔ CSV) chỉ làm khi phép so
  chéo đã hỗ trợ thật ở GĐ2, nêu rõ giới hạn so theo text trích xuất.

## 3. Cấu trúc một trang công cụ

1. Tiêu đề và mô tả ngắn đúng nhu cầu tìm kiếm, cam kết privacy một dòng:
   xử lý trên máy, không tải nội dung lên.
2. Công cụ dùng ngay ở phần đầu trang, đặt sẵn định dạng của trang.
3. Hướng dẫn từng bước kèm ví dụ mẫu tự soạn (không dùng dữ liệu thật).
4. Giải thích tuỳ chọn quan trọng của định dạng đó: ignore whitespace/case/
   dấu tiếng Việt, semantic diff, khoá hàng CSV, diff theo cell Excel.
5. Giới hạn hiện tại nói thẳng: trần kích thước theo gói (giả định chưa
   chốt giá), định dạng chưa hỗ trợ, PDF scan không có text layer.
6. Câu hỏi thường gặp viết từ thắc mắc thật, liên kết nội bộ tới trang công
   cụ liên quan và bài hướng dẫn sâu.
7. Thẻ meta, dữ liệu có cấu trúc, hreflang vi/en, canonical đúng một bản.

## 4. Nội dung hướng dẫn và uy tín

- Bài hướng dẫn sâu theo tình huống Việt Nam: rà soát hợp đồng hai bản, đối
  chiếu bảng kê/biểu mẫu, kiểm tra file cấu hình, so bảng lương hai kỳ —
  dữ liệu ví dụ tự soạn, không lấy hồ sơ thật.
- Trang giải thích privacy kiểm chứng được: cách tự kiểm tra bằng DevTools
  rằng không có nội dung rời máy; đây là nội dung khác biệt hoá, không phải
  khẩu hiệu. Liên kết [xử lý dữ liệu](../01-product/privacy-and-data-handling.md).
- Trang so sánh với cách làm khác (dùng Git diff, dùng Word track changes,
  dùng công cụ desktop) viết trung thực, không bôi xấu đối thủ, không dùng
  thương hiệu đối thủ làm từ khoá gây nhầm lẫn nguồn gốc.
- Cập nhật nội dung khi tính năng/giới hạn đổi; trang lỗi thời về giới hạn
  file là lỗi sản phẩm, sửa cùng PR tính năng.

## 5. i18n vi/en

- URL riêng theo ngôn ngữ, hreflang hai chiều, sitemap tách theo ngôn ngữ.
- Thứ tự ưu tiên ngôn ngữ theo quyết định thị trường của Walter (chưa chốt);
  khung kỹ thuật hỗ trợ cả hai ngay từ GĐ0 để không phải làm lại URL.
- Từ khoá tiếng Việt không dấu cũng là nhu cầu thật: nội dung trang phải
  khớp được cả truy vấn có dấu và không dấu nhờ tiêu đề/mô tả viết tự nhiên,
  không nhồi từ khoá.

## 6. Đo lường và vòng lặp cải tiến

- Theo dõi theo trang: hiển thị/click tìm kiếm, tỉ lệ dùng công cụ sau khi
  vào trang, tỉ lệ hoàn thành diff — chỉ số liệu tổng hợp theo
  [sự kiện đo lường](analytics-events.md), không gắn nội dung người dùng.
- Trang có traffic nhưng tỉ lệ dùng thấp: kiểm tra tốc độ tải, vị trí công
  cụ, mức khớp nhu cầu; sửa trang trước khi tạo thêm trang mới.
- Không mua liên kết, không mạng lưới trang vệ tinh, không nội dung tự động
  hàng loạt; tăng trưởng dựa trên công cụ tốt và hướng dẫn thật.

## 7. Rủi ro và giới hạn

- Phụ thuộc Google là rủi ro đã ghi trong [sổ rủi ro](risk-register.md):
  giảm thiểu bằng người dùng quay lại (PWA, lịch sử cục bộ), share link,
  desktop và cộng đồng dev, không chỉ một kênh tìm kiếm.
- Tên sản phẩm DiffViet đã chốt tên chờ chốt; đổi tên phải có kế hoạch chuyển
  hướng URL và giữ thứ hạng, quyết định trước khi đầu tư nội dung lớn.

## 8. Trạng thái triển khai trên GitHub Pages (18/12/2026)

- Đã có: `robots.txt` + `sitemap.xml` tĩnh trong `apps/web/public/`
  (66 URL vi/en/zh, chỉ trang công khai, kèm hreflang alternate),
  canonical/`og:url` theo route, hreflang tuyệt đối trailing-slash,
  OG/Twitter title/description theo trang và ảnh icon 512. Origin
  canonical mặc định `https://thang1834.github.io/diffviet`, ghi đè
  bằng `NUXT_PUBLIC_SITE_URL` khi chốt domain riêng (đồng thời cập
  nhật hai file tĩnh và bỏ tiền tố `/diffviet` trong robots).
- Giới hạn đã biết: crawler chỉ đọc `robots.txt` ở gốc host
  (`thang1834.github.io/robots.txt`) nên file trong `/diffviet/`
  chưa chặn được gì trên Pages; trang account/admin/team/share dựa
  vào meta `noindex`. Sitemap cần nộp thủ công qua Google Search
  Console/Bing Webmaster (chưa có tài khoản/quyền xác minh).
- Chưa làm: dữ liệu có cấu trúc (JSON-LD), ảnh OG riêng 1200×630,
  trang đích theo nhu cầu (mục 2), đo lường Search Console (mục 6).
