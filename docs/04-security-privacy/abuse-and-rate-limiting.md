# Chống lạm dụng và giới hạn tần suất — DiffViet

> Trạng thái GĐ3: quota/rate-limit đã có cơ chế trong backend
> (cấu hình qua biến môi trường `.env.example`, đếm trong tiến
> trình/DB, không Redis); con số vẫn là giả định chưa chốt.
> Áp dụng chủ yếu từ GĐ3 (share/tài khoản) và GĐ4 (API/team); GĐ0–GĐ2
> gần như không có backend nên bề mặt lạm dụng rất nhỏ. Mọi quota/giá/giới
> hạn gói dưới đây là **giả định chưa chốt**. Tên DiffViet đã chốt.
> Quyết định khung: [ADR-0010](../adr/0010-abuse-quota-rate-limit.md).

## 1. Bề mặt lạm dụng

| Bề mặt | Lạm dụng điển hình | Giai đoạn |
|---|---|---|
| Share link | Spam link, lưu trữ nội dung lậu dạng mã hoá, phát tán malware qua link | GĐ3 |
| Tài khoản | Đăng ký hàng loạt, credential stuffing, chiếm tài khoản | GĐ3 |
| API công khai | Đốt quota, cào dữ liệu, dùng như proxy xử lý miễn phí | GĐ4 |
| Team/workspace | Mời spam, leo thang quyền, xuất dữ liệu hàng loạt | GĐ4 |
| Trang công cụ/SEO | Bot cào, tấn công từ chối dịch vụ tầng ứng dụng | GĐ0 |
| Email hệ thống | Dùng email xác minh/đặt lại mật khẩu để spam người khác | GĐ3 |

Nguyên tắc: chống lạm dụng không được phá cam kết privacy — không quét nội
dung diff dạng rõ (máy chủ cũng không có), không theo dõi người dùng
thường để bắt thiểu số lạm dụng.

## 2. Token share: entropy và vòng đời

- Định danh share và khoá mã hoá sinh bằng CSPRNG, entropy tối thiểu
  128 bit mỗi thành phần; không dùng id tuần tự, timestamp hay băm nội dung
  làm token.
- Khoá nằm trong fragment URL, không gửi lên máy chủ, không ghi log,
  không vào analytics/referrer (`Referrer-Policy: no-referrer`).
- Hết hạn mặc định ngắn (giả định 7 ngày, chưa chốt); gia hạn là hành động
  chủ động của chủ sở hữu; thu hồi có hiệu lực ngay.
- Mở share sai khoá/mật khẩu: lỗi chung chung, đếm lần sai theo share và
  theo IP, làm chậm dần (backoff), khoá tạm sau ngưỡng (giả định 20 lần
  sai/giờ/share, chưa chốt) mà không khoá vĩnh viễn chủ sở hữu hợp lệ.
- Không liệt kê được share: endpoint danh sách chỉ trả share của chính
  chủ sở hữu đã xác thực; token sai và token không tồn tại trả cùng một lỗi.

## 3. Quota theo gói (giả định chưa chốt)

Số dưới đây chỉ để thiết kế cơ chế đếm và thông báo; **không** phải giá/
giới hạn đã chốt và không hiển thị cho người dùng trước khi chốt ở
[giá và gói](../01-product/pricing-and-packages.md).

| Hạng mục | Guest | Free | Pro | Team |
|---|---|---|---|---|
| So sánh cục bộ text/code | Không giới hạn lượt | Không giới hạn lượt | Không giới hạn lượt | Không giới hạn lượt |
| Share đang hoạt động | 0 | 10 | 200 | Theo workspace |
| Kích thước một share (bản mã) | — | 1 MB | 10 MB | 10 MB |
| Thời hạn share tối đa | — | 7 ngày | 90 ngày | 90 ngày |
| Lịch sử đồng bộ | Không | 50 mục | 1.000 mục | Theo workspace |
| API (GĐ4) | Không | Không | Quota tháng | Quota tháng cao hơn |
| Thành viên team | — | — | — | Theo gói |

- Vượt quota: thông báo tiếng Việt rõ hạng mục, mức đã dùng/giới hạn và
  cách xử lý (xoá share cũ, chờ hết hạn, nâng gói khi đã chốt giá).
- Đếm quota ở backend là nguồn sự thật; frontend chỉ hiển thị, không tự
  quyết định cho phép.
- Trần kỹ thuật file (bảo vệ trình duyệt/máy chủ) tách khỏi quota gói,
  xem [validation](../02-design-frontend/validation-rules.md).

## 4. Rate-limit theo hành động

Ngưỡng khởi điểm giả định, tinh chỉnh bằng dữ liệu thật và ghi vào
[vận hành](../06-operations-customers/deployment-and-operations.md):

| Hành động | Giới hạn giả định | Khoá đếm |
|---|---|---|
| Đăng nhập sai | 10 lần/15 phút, backoff tăng dần | Tài khoản + IP |
| Đăng ký | 5 tài khoản/giờ | IP + dấu hiệu thiết bị tối thiểu |
| Email xác minh/đặt lại mật khẩu | 3 lần/giờ/địa chỉ | Địa chỉ email + IP |
| Tạo share | 60 lần/giờ (free), cao hơn theo gói | Tài khoản |
| Mở share sai khoá/mật khẩu | 20 lần/giờ/share | Share + IP |
| API diff (GĐ4) | Theo quota gói + trần burst/phút | API key |
| Mời thành viên team | 50 lời mời/ngày/workspace | Workspace |

- Trả `429` kèm thời gian thử lại; mã lỗi chuẩn ở
  [mã lỗi API](../03-backend-data/api-error-codes.md).
- Rate-limit không dựa duy nhất vào IP (NAT dùng chung ở Việt Nam phổ
  biến): kết hợp tài khoản/key/share để tránh chặn oan tập thể.
- CAPTCHA/challenge chỉ là lớp cuối khi tín hiệu lạm dụng rõ, ưu tiên
  giải pháp tôn trọng riêng tư; không đặt challenge trước luồng so sánh
  cục bộ không tài khoản.

## 5. Spam, lưu trữ lậu, nội dung bị cấm

- Vì share mã hoá phía client, máy chủ không đọc nội dung: xử lý báo cáo
  lạm dụng dựa trên báo cáo kèm link đầy đủ do người báo cáo cung cấp,
  metadata (kích thước, tần suất tạo, tài khoản tạo) và mẫu hành vi.
- Kênh báo cáo lạm dụng công khai; share bị báo cáo hợp lệ bị gỡ/thu hồi,
  tài khoản tái phạm bị giới hạn/khoá theo thang xử lý công bố trong điều khoản.
- Trần kích thước + hết hạn mặc định + quota là kiểm soát chính chống biến
  share thành kho lưu trữ lậu miễn phí; không hứa quét nội dung mã hoá.
- Tên miền/trang mở share tách khỏi trang chính nếu cần để bảo vệ uy tín
  SEO/email khi bị lạm dụng phát tán.

## 6. Brute-force và chiếm tài khoản

- Đăng nhập: rate-limit + backoff + thông báo chung chung; cảnh báo đăng
  nhập lạ qua email; phiên có thể thu hồi từ xa.
- Đặt lại mật khẩu: token một lần, entropy cao, hết hạn ngắn (giả định
  1 giờ), dùng xong huỷ, không lộ tài khoản có tồn tại hay không.
- API key: entropy cao, băm khi lưu, phạm vi tối thiểu, thu hồi tức thì,
  cảnh báo khi dùng bất thường (vượt burst, địa chỉ mới) ở GĐ4.

## 7. Chống lạm dụng tầng hạ tầng

- CDN/WAF cho trang công cụ và tài nguyên tĩnh; trần kích thước request
  API/share ở biên; timeout và trần đồng thời cho endpoint nặng.
- Endpoint sức khoẻ/version (0–2 endpoint ở MVP) không lộ thông tin nội bộ.
- Giám sát chỉ số lạm dụng tổng hợp (tỉ lệ 429, share bị gỡ, đăng ký bất
  thường) không chứa nội dung người dùng; xem
  [quan sát và SLO](../06-operations-customers/observability-and-slo.md).

## 8. Xử lý và khiếu nại

- Thang xử lý: cảnh báo → giới hạn tính năng → khoá tạm → khoá vĩnh viễn,
  ghi lý do và bằng chứng metadata, có kênh khiếu nại cho người bị xử lý oan.
- Quyết định tự động (rate-limit/quota) phải giải thích được bằng số liệu
  hiển thị cho người dùng; không "khoá lặng lẽ" không lý do.
- Rà soát ngưỡng định kỳ; thay đổi quota gói chỉ sau khi Walter chốt giá/gói.
