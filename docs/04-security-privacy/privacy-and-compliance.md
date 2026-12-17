# Quyền riêng tư và tuân thủ — DiffViet (tên tạm)

> Cam kết cốt lõi: nội dung so sánh xử lý 100% phía client, kể cả
> DOCX/XLSX/PDF/ảnh. Tên DiffViet là tên tạm chờ Walter chốt; thị trường
> bán (Việt Nam/quốc tế) **chưa chốt**, nên phần GDPR dưới đây là chuẩn bị
> có điều kiện. Giá/giới hạn gói là giả định chưa chốt.

## 1. Nguyên tắc

1. **Không upload mặc định.** Dán text, kéo-thả file, so Excel/PDF/ảnh/
   Word/PowerPoint/thư mục: dữ liệu ở trên thiết bị người dùng. Không tài
   khoản vẫn so được đầy đủ tính năng lõi.
2. **Chỉ thu thập khi có mục đích rõ và người dùng chủ động:** tạo tài
   khoản, tạo share link, đồng bộ lịch sử, thanh toán, gọi API.
3. **Máy chủ không đọc được nội dung share:** mã hoá phía client, khoá ở
   fragment URL; xem [ADR-0005](../adr/0005-share-link-encryption-expiry.md).
4. Minh bạch kiểm chứng được: trang privacy nói đúng hành vi kỹ thuật,
   không hứa "không thu thập gì" trong khi analytics vẫn chạy.

## 2. Loại dữ liệu và mục đích

| Dữ liệu | Ở đâu | Mục đích | Giai đoạn |
|---|---|---|---|
| Nội dung hai phía, file tải lên | Chỉ trên thiết bị (bộ nhớ/IndexedDB) | So sánh, merge, xuất kết quả | GĐ1–GĐ2 |
| Lịch sử cục bộ, tuỳ chọn, theme, ngôn ngữ | Thiết bị | Tiện ích, offline/PWA | GĐ0–GĐ2 |
| Bản mã share + metadata (hạn, kích thước) | Máy chủ | Người nhận mở link | GĐ3 |
| Email, tên hiển thị, băm mật khẩu | Máy chủ | Tài khoản | GĐ3 |
| Lịch sử đồng bộ (nếu bật) | Máy chủ, ưu tiên mã hoá phía client | Đa thiết bị | GĐ3 |
| Thanh toán | Nhà cung cấp thanh toán; máy chủ giữ trạng thái gói | Gói trả phí (giả định) | GĐ3 |
| Sự kiện analytics không nội dung | Máy chủ/analytics tự host | Đo tính năng, hiệu năng | GĐ0 |
| Log vận hành đã lọc | Máy chủ | Bảo mật, sửa lỗi | GĐ3 |

Không thu thập: nội dung diff trong analytics/log, tên file gốc trong sự
kiện đo lường, danh bạ, vị trí chính xác, vân tay thiết bị phục vụ quảng cáo.

## 3. Cookie và analytics không nội dung

- MVP không cần cookie theo dõi; cookie chỉ cho phiên đăng nhập (GĐ3) và
  tuỳ chọn cần thiết. Nếu dùng analytics có cookie phải có đồng ý trước
  theo quy định thị trường áp dụng.
- Sự kiện analytics chỉ gồm: loại công cụ/định dạng, khoảng kích thước
  (bucket), thời gian tính bucket, thành công/lỗi theo mã, ngôn ngữ,
  loại thiết bị. Không gồm text, tên file, token share, URL chứa fragment.
- Không script quảng cáo/mạng xã hội trên trang editor; không bán dữ liệu
  cá nhân; không dùng nội dung người dùng để huấn luyện mô hình — tính
  năng AI tóm tắt (nếu có ở giai đoạn sau) phải opt-in rõ ràng từng lần.
- Danh sách sự kiện chuẩn: [sự kiện analytics](../06-operations-customers/analytics-events.md).

## 4. Share link và dữ liệu người khác gửi

- Tạo share là hành động chủ động: giao diện cảnh báo ai có link kèm khoá
  đều xem được, thời hạn mặc định ngắn (giả định 7 ngày, chưa chốt),
  tuỳ chọn mật khẩu, thu hồi được bất cứ lúc nào.
- Hết hạn/thu hồi: bản mã bị xoá khỏi máy chủ theo lịch dọn dẹp, không giữ
  "phòng khi cần"; sao lưu (backup) hết hạn theo vòng đời ghi ở mục 7.
- Người nhận mở share không bị theo dõi nội dung; chủ share chỉ thấy số
  lượt mở tổng hợp nếu tính năng đó được chốt, không thấy danh tính người xem
  trừ khi họ đăng nhập và đồng ý.

## 5. Quyền của chủ thể dữ liệu

- Truy cập/xuất: người dùng xuất lịch sử cục bộ và dữ liệu tài khoản
  (profile, share đang hoạt động, trạng thái gói) dạng file đọc được.
- Sửa: đổi tên hiển thị, email (có xác minh), mật khẩu, tuỳ chọn đồng bộ.
- Xoá: xoá từng mục lịch sử, thu hồi share, xoá tài khoản kèm dữ liệu máy
  chủ liên quan trong thời hạn công bố (giả định 30 ngày, chưa chốt);
  dữ liệu cục bộ xoá ngay trên thiết bị bằng nút "Xoá dữ liệu trên máy này".
- Phản đối/giới hạn: tắt analytics không thiết yếu, tắt đồng bộ lịch sử mà
  vẫn dùng so sánh cục bộ.
- Kênh liên hệ riêng tư công bố trên trang privacy; thời gian phản hồi mục
  tiêu ghi rõ khi vận hành thật.

## 6. Tuân thủ theo thị trường (chưa chốt)

- **Việt Nam:** tuân thủ quy định bảo vệ dữ liệu cá nhân hiện hành về thông
  báo, đồng ý, quyền chủ thể và chuyển dữ liệu ra nước ngoài nếu máy chủ
  đặt ngoài Việt Nam; cần rà soát pháp lý trước khi thu thập dữ liệu tài
  khoản thật.
- **Quốc tế/EU (nếu bán quốc tế — chưa chốt):** chuẩn bị theo GDPR: cơ sở
  pháp lý từng mục đích, chính sách riêng tư đa ngôn ngữ, đồng ý cookie,
  quyền truy cập/xoá/di chuyển dữ liệu, thông báo vi phạm 72 giờ, đánh giá
  nhà cung cấp phụ (sub-processor) và cơ chế chuyển dữ liệu.
- Tài liệu này là yêu cầu sản phẩm, không phải tư vấn pháp lý; quyết định
  thị trường và rà soát luật sư là cổng trước GĐ3 thương mại.

## 7. Thời hạn lưu trữ

| Dữ liệu | Thời hạn dự kiến (giả định, chưa chốt) |
|---|---|
| Lịch sử cục bộ | Tới khi người dùng xoá; có tuỳ chọn tự xoá sau N ngày |
| Bản mã share | Tới hạn hết hạn/thu hồi, dọn trong 24 giờ |
| Tài khoản đã xoá | Xoá dữ liệu chính trong 30 ngày; backup hết hạn theo vòng quay |
| Log bảo mật/vận hành | 30–90 ngày, đã lọc nội dung/token |
| Hồ sơ thanh toán | Theo yêu cầu kế toán/thuế của thị trường bán |

## 8. Bên thứ ba và nhà cung cấp phụ

- Chỉ dùng nhà cung cấp cần thiết: hosting/CDN, email giao dịch, thanh
  toán, analytics không nội dung. Mỗi nhà cung cấp ghi rõ dữ liệu nào họ
  thấy; không nhà cung cấp nào thấy nội dung diff dạng rõ.
- Thay đổi nhà cung cấp phụ ảnh hưởng dữ liệu cá nhân phải cập nhật trang
  privacy trước khi áp dụng.
- Desktop Tauri (GĐ5) offline: không telemetry mặc định; kiểm tra cập nhật
  chỉ gửi phiên bản hệ điều hành/ứng dụng tối thiểu và tắt được.

## 9. Sự cố dữ liệu cá nhân

- Quy trình: phát hiện → khoanh vùng → đánh giá dữ liệu bị ảnh hưởng →
  thông báo theo nghĩa vụ thị trường áp dụng → khắc phục và ghi bài học
  vào [sổ rủi ro](../06-operations-customers/risk-register.md).
- Vì nội dung so sánh không ở máy chủ, sự cố máy chủ không làm lộ nội dung
  diff dạng rõ; thông báo sự cố phải nói đúng phạm vi này, không trấn an
  quá mức.
- Kênh báo cáo lỗ hổng công bố công khai (email bảo mật), không yêu cầu
  người báo cáo gửi nội dung nhạy cảm.

## 10. Checklist trước khi có dữ liệu thật (GĐ3)

- [ ] Trang privacy/điều khoản khớp hành vi kỹ thuật, vi/en.
- [ ] Analytics/log đã kiểm chứng không chứa nội dung, tên file, token.
- [ ] Xoá tài khoản/share/lịch sử chạy thật và kiểm chứng sau xoá.
- [ ] Thị trường bán đã chốt, rà soát pháp lý tương ứng hoàn tất.
- [ ] Danh sách nhà cung cấp phụ và thời hạn lưu trữ đã công bố.
