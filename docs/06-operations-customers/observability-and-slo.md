# Quan Trắc Và SLO — DiffViet

> Nguyên tắc xuyên suốt: quan trắc không bao giờ chứa nội dung người dùng,
> tên file hay đoạn diff. Mọi metric/log đều là số đếm, mã lỗi và kích thước
> theo khoảng (bucket), không phải dữ liệu gốc. Liên quan:
> [sự kiện đo lường](analytics-events.md),
> [riêng tư và tuân thủ](../04-security-privacy/privacy-and-compliance.md).

## 1. Nguyên tắc

- Client-side là mặc định: phần lớn "sự cố" của người dùng (file quá lớn,
  parser lỗi, diff chậm) xảy ra trên máy họ; quan trắc client chỉ gửi số
  liệu tổng hợp khi người dùng không tắt đo lường, và không kèm nội dung.
- Không script quan trắc bên thứ ba đọc được DOM editor; thư viện đo lỗi
  phải cấu hình tắt thu thập nội dung trang, breadcrumb chứa text nhập.
- Mọi trường log/metric mới phải qua rà soát privacy trong PR, giống sự kiện
  analytics: trường nào có thể chứa nội dung/tên file thì cấm.

## 2. Log cấu trúc (backend từ GĐ3)

- Log JSON một dòng: thời gian UTC, mức, mã sự kiện, mã yêu cầu, endpoint,
  mã trạng thái, thời lượng, mã lỗi API theo
  [mã lỗi API](../03-backend-data/api-error-codes.md).
- Cấm log: nội dung diff, ciphertext share nguyên văn, khoá fragment, mật
  khẩu, token, API key, email đầy đủ (chỉ dạng băm/mặt nạ khi buộc phải đối soát).
- Log truy cập tách khỏi log ứng dụng; thời gian giữ log ngắn, ghi rõ trong
  chính sách dữ liệu, xoá tự động.

## 3. Metric

| Nhóm | Metric | Ghi chú |
|---|---|---|
| Web/SEO | Lượt xem trang công cụ theo trang/ngôn ngữ, Core Web Vitals tổng hợp | Không định danh cá nhân |
| Diff client | Số lượt diff theo định dạng, khoảng kích thước, khoảng thời gian, tỉ lệ huỷ/timeout | Bucket hoá, không kích thước chính xác kèm định danh |
| Lỗi client | Mã lỗi parser/engine theo định dạng, phiên bản trình duyệt gộp nhóm | Không stack chứa nội dung người dùng |
| Share (GĐ3) | Tạo/mở/hết hạn/thu hồi, khoảng kích thước ciphertext, tỉ lệ lỗi giải mã phía client tự báo | Server không biết nội dung |
| API (GĐ4) | Yêu cầu theo endpoint/gói, rate-limit bị chặn, quota chạm trần | Theo [chống lạm dụng](../04-security-privacy/abuse-and-rate-limiting.md) |
| Hạ tầng | CPU/RAM/đĩa, kết nối PostgreSQL, job hết hạn tồn đọng, hàng đợi webhook | Cảnh báo trước khi đầy |

## 4. Tracing

- Backend GĐ3: trace theo mã yêu cầu xuyên module account/share/billing;
  span chỉ mang tên thao tác và mã lỗi, không mang payload.
- Client không gửi trace chi tiết từng thao tác gõ phím; chỉ đo thời lượng
  diff theo bucket như mục 3.

## 5. Health check

- Web tĩnh: kiểm tra trang công cụ chính trả 200 và chứa nội dung prerender,
  không chỉ kiểm tra máy chủ sống.
- Backend: endpoint sức khoẻ tách liveness/readiness; readiness gồm
  PostgreSQL và job nền; health check không lộ phiên bản chi tiết ra ngoài.
- Desktop GĐ5: kênh cập nhật có kiểm tra tính sẵn sàng và chữ ký bản cài.

## 6. SLO và SLI đề xuất (giả định, chốt lại khi có dữ liệu thật)

| Dịch vụ | SLI | SLO giả định |
|---|---|---|
| Trang công cụ web | Tỉ lệ tải thành công + LCP đạt ngưỡng | 99,9% tải thành công; LCP ≤ 2,5 s ở phân vị 75 |
| Diff client-side | Tỉ lệ lượt diff hoàn thành không lỗi engine | ≥ 99,5% theo báo cáo tổng hợp |
| Share mở link (GĐ3) | Tỉ lệ mở thành công khi link còn hạn và đúng khoá | ≥ 99,9% phía server |
| API công khai (GĐ4) | Tỉ lệ 5xx, độ trễ phân vị 95 | 5xx < 0,5%; p95 theo từng endpoint khi chốt |
| Job hết hạn share | Độ trễ xoá sau thời điểm hết hạn | Xoá thật trong 24 giờ, mục tiêu 1 giờ |

- SLO phía client phụ thuộc máy/mạng người dùng nên dùng để phát hiện hồi
  quy theo phiên bản, không cam kết bồi thường.
- Ngân sách lỗi (error budget) cạn thì ưu tiên độ tin cậy hơn tính năng mới
  trong kỳ tiếp theo; quyết định ghi vào ghi chú phát hành.

## 7. Cảnh báo

- Cảnh báo khi: trang công cụ lỗi hàng loạt, tỉ lệ lỗi engine tăng đột biến
  theo phiên bản mới, share/API 5xx vượt ngưỡng, job hết hạn tồn đọng, đĩa/
  dung lượng share sắp đầy, dấu hiệu lạm dụng lưu trữ.
- Cảnh báo privacy là mức cao nhất: phát hiện request lạ mang payload lớn từ
  trang công cụ hoặc script ngoài danh sách cho phép thì báo ngay và xử lý
  theo runbook ở [triển khai và vận hành](deployment-and-operations.md).
- Mỗi cảnh báo có runbook ngắn và người chịu trách nhiệm; cảnh báo nhiễu bị
  tinh chỉnh, không tắt lặng lẽ.

## 8. Chi phí quan trắc

- Ưu tiên công cụ tự host hoặc gói rẻ ở giai đoạn đầu; lấy mẫu log/metric
  theo tỉ lệ khi lưu lượng SEO tăng, giữ nguyên metric cổng privacy/SLO.
- Không đánh đổi privacy lấy quan trắc rẻ hơn: nhà cung cấp nào buộc thu
  thập nội dung trang thì không dùng trên trang công cụ.
