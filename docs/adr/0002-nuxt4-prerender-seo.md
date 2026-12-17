# ADR-0002: Nuxt 4 Prerender Trang Công Cụ Cho SEO

- Trạng thái: Đề xuất
- Ngày: 2026-12-17

## Bối cảnh

Người dùng đến từ tìm kiếm theo nhu cầu cụ thể ("so sánh hai file Excel",
"json diff") và dùng ngay không đăng ký. Trang công cụ phải có nội dung
hướng dẫn thật để xếp hạng, tải nhanh trên mạng yếu, và công cụ dùng được
ngay khi trang mở. SPA thuần tải chậm, nội dung trống với trình thu thập;
SSR toàn bộ kèm editor nặng lại phá ngân sách tải trang. Stack cần khớp
kinh nghiệm Nuxt/Vue sẵn có của đội và dùng lại được cho PWA/desktop.

## Quyết định

- Frontend Nuxt 4 + Nuxt UI v4; trang công cụ và nội dung hướng dẫn
  prerender tĩnh, phục vụ qua CDN.
- Editor và diff engine là client island: HTML prerender chứa hướng dẫn và
  khung công cụ, phần tương tác nặng nạp lazy sau khi trang hiển thị.
- Parser định dạng nặng (PDF/Excel/ảnh/DOCX) nạp theo định dạng người dùng
  chọn, không nằm trong bundle ban đầu.
- PWA cài được và offline sau lần tải đầu; service worker cập nhật không
  làm mất phiên diff đang mở.
- Ngân sách bundle trang công cụ và Core Web Vitals là cổng CI, ngưỡng giả
  định trong yêu cầu phi chức năng, benchmark lại khi có code.

## Hệ quả

- SEO và tốc độ cùng đạt: nội dung thật cho trình thu thập, người dùng thấy
  công cụ ngay, chi phí phục vụ thấp.
- Phải kỷ luật lazy-load và đo bundle liên tục; một dependency nặng lọt vào
  bundle đầu là tụt hạng và chậm trang.
- Prerender nhiều trang theo cặp định dạng/ngôn ngữ làm thời gian build tăng
  theo số trang; cần build tăng dần khi catalog trang lớn.
- Logic client island phải xử lý trạng thái chưa nạp xong một cách rõ ràng,
  không để người dùng bấm vào công cụ chưa sẵn sàng mà không phản hồi.

## Phương án đã xét

- SPA thuần không prerender: đơn giản nhưng SEO yếu, trang trắng khi tải
  chậm, mất kênh tăng trưởng chính.
- SSR động mọi trang: nội dung tươi nhưng cần máy chủ chạy liên tục cho
  việc vốn tĩnh, chi phí và vận hành thừa ở GĐ0–GĐ2.
- Framework khác (React/Next): hệ sinh thái diff-view sẵn hơn nhưng lệch
  kinh nghiệm đội và không giải quyết được bài toán bundle tốt hơn.
