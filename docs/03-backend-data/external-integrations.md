# Tích hợp bên ngoài — DiffViet

> Mọi tích hợp đều phải tôn trọng cam kết client-first: không nhà
> cung cấp nào nhận nội dung diff của người dùng, trừ hai ngoại lệ
> chủ động và có thông báo rõ — API diff công khai (GĐ4, người gọi
> tự gửi bằng API key) và AI tóm tắt (GĐ5, người dùng bấm tạo).

## 1. Quy tắc chung
- Tích hợp chỉ kích hoạt ở giai đoạn ghi kèm; GĐ0–GĐ2 không cần
  tích hợp máy chủ nào ngoài static hosting/CDN và analytics không
  nội dung. Secret chỉ ở biến môi trường/secret máy chủ.
- Nhà cung cấp lỗi không làm hỏng luồng diff phía client. Trước
  khi dùng dịch vụ mới phải kiểm tra giấy phép/điều khoản dữ liệu,
  ghi vào [research-references](../01-product/research-references.md).

## 2. Thanh toán (#49/#50) — đã triển khai cả ba, bật bằng credential

Stripe Checkout, Paddle Billing và VietQR đều đã có trong backend;
provider nào bật do credential env quyết định (thiếu key = tắt), giá
là cấu hình env seed giả định chưa phải giá chốt. Chưa kiểm chứng
provider live. Đặc tính từng hướng:

| Hướng | Ưu điểm | Nhược điểm |
|---|---|---|
| Stripe hoặc Paddle | Bán quốc tế, thuê bao/thuế VAT do nền tảng xử lý (Paddle là merchant of record) | Cần điều kiện tài khoản/pháp nhân phù hợp; phí theo giao dịch |
| VietQR | Quen thuộc người dùng Việt Nam, chi phí thấp | Đối soát và tự động hoá thuê bao phải tự xây; khó bán quốc tế |

Dù chọn hướng nào: backend chỉ lưu trạng thái thuê bao và mã tham
chiếu nhà cung cấp, không lưu số thẻ; webhook xác thực chữ ký và
chống trùng theo [backend-rules](backend-rules.md). Giá gói là
giả định chưa chốt tại
[pricing-and-packages](../01-product/pricing-and-packages.md).

## 3. Email giao dịch (GĐ3)

- Dùng cho xác minh tài khoản, đặt lại mật khẩu, lời mời team
  (GĐ4), thông báo thanh toán.
- Email không chứa nội dung diff, không chứa khoá giải mã share;
  link đặt lại mật khẩu có thời hạn ngắn và dùng một lần.
- Nhà cung cấp email chọn theo khả năng gửi vào hộp thư Việt Nam
  và quốc tế; cấu hình SPF/DKIM/DMARC đầy đủ trước khi gửi thật.

## 4. Đăng nhập OAuth (GĐ3) và GitHub (GĐ4)

- OAuth đăng nhập (#43): Google và GitHub đã triển khai
  (authorization-code + state + PKCE S256, chỉ email đã xác thực ở
  provider mới tạo/liên kết tài khoản); chỉ xin quyền tối thiểu
  (định danh, email), không xin quyền đọc repo ở luồng đăng nhập.
  Tắt khi thiếu credential; chưa kiểm chứng credential thật.
- Tích hợp GitHub GĐ4 (so sánh thay đổi trong repo/PR) là kết nối
  riêng, quyền phạm vi hẹp, token mã hoá khi lưu, ngắt kết nối
  thu hồi được ngay qua API trong
  [api-specification](api-specification.md).
- Không dùng dữ liệu OAuth cho mục đích ngoài đăng nhập/tích hợp
  người dùng đã bật.

## 5. Analytics và báo cáo lỗi

- Analytics chỉ ghi sự kiện không chứa nội dung: mở trang công cụ,
  loại định dạng đã so, kích thước theo khoảng, thành công/lỗi.
  Không ghi text, tên file, nội dung cell hay fragment URL.
- Script bên thứ ba không được đọc DOM editor; ưu tiên analytics
  tự host hoặc cấu hình loại trừ vùng nhập liệu, theo
  [analytics-events](../06-operations-customers/analytics-events.md)
  và [security-rules](../04-security-privacy/security-rules.md).
- Báo cáo lỗi phía client phải lọc bỏ nội dung người dùng trước
  khi gửi; lỗi parse file chỉ gửi mã lỗi và loại định dạng.

## 6. AI tóm tắt (GĐ5, tuỳ chọn)

- Chỉ chạy khi người dùng chủ động yêu cầu và được thông báo nội
  dung sẽ rời máy tới nhà cung cấp mô hình.
- Đầu vào gửi đi là phần thay đổi tối thiểu cần tóm tắt, không gửi
  toàn bộ file khi không cần; kết quả và thời gian lưu theo chính
  sách xoá đã công bố trong
  [privacy-and-data-handling](../01-product/privacy-and-data-handling.md).
- Đã triển khai (#69) adapter OpenAI-compatible + Gemini cấu hình
  bằng env (`AI_PROVIDER`/`AI_API_KEY`/`AI_MODEL`, tắt mặc định),
  consent từng lần enforce ở server; chọn nhà cung cấp thật vẫn cần
  tiêu chí: không dùng dữ liệu khách hàng để huấn luyện, có cam kết
  xoá, chi phí theo gói rõ ràng. Chưa kiểm chứng provider live.

Checklist vận hành: ghi rõ giai đoạn/dữ liệu gửi đi; điều khoản
nhà cung cấp không mâu thuẫn cam kết privacy; secret, chữ ký
webhook, chống trùng, suy giảm có test; người dùng ngắt kết nối
và xoá dữ liệu liên quan được.
