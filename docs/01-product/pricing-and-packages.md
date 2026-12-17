# Giá và gói — DiffViet

> **Toàn bộ con số trong tài liệu này là GIẢ ĐỊNH — CHƯA CHỐT, chờ Walter
> chốt.** Không con số nào được trình bày ra ngoài như giá đã quyết. Giá đối
> thủ là giá công bố kiểm chứng ngày 2026-12-17 (xem
> [competitor-analysis.md](competitor-analysis.md)); mục chưa kiểm chứng ghi
> rõ. Liên quan: [BRD](brd.md) · [yêu cầu](requirements.md) ·
> [quyền riêng tư](privacy-and-data-handling.md)

## 1. Nguyên tắc định giá (đề xuất, chờ chốt)

1. **Không meter tính năng cốt lõi diff text.** Unified view, word/char,
   ignore, merge, syntax highlight dùng không giới hạn lượt ở mọi gói — đây
   là khoảng trống so với Diffchecker, nơi các tính năng này "free to try,
   unlimited on Pro".
2. **Thu tiền ở chi phí thật và giá trị đội nhóm:** share link (lưu trữ),
   lịch sử đồng bộ, workspace team, API (compute), desktop file lớn/thư mục.
3. **Giá Việt hoá:** mặt bằng cá nhân/SME Việt Nam thấp hơn hẳn
   15 USD/người/tháng của Diffchecker Pro; đồng thời giữ khả năng bán quốc
   tế bằng USD nếu Walter chốt thị trường toàn cầu.
4. **Privacy không phải tính năng trả phí:** xử lý client-side và không tải
   nội dung lên máy chủ áp dụng cho cả Free. Không bán "bản không theo dõi"
   như một nâng cấp.
5. **Không quảng cáo** là giả định mặc định, vì script quảng cáo xung đột
   cam kết privacy; nếu đổi ý phải sửa cam kết công khai trước.

## 2. Đối chiếu giá đối thủ (kiểm 2026-12-17)

| Sản phẩm | Gói | Giá công bố | Ghi chú |
|---|---|---|---|
| Diffchecker | Basic | Free | Giới hạn tính năng Pro; share/save cần tài khoản |
| Diffchecker | Pro + Desktop | 15 USD/người/tháng | Nguồn thứ cấp: 21 USD nếu trả theo tháng — **chưa kiểm chứng** |
| Diffchecker | Legal / Enterprise | 20 / 40 USD/người/tháng | Enterprise chỉ annual, SAML/SCIM/iManage |
| Diffchecker API | Basic / Standard / Business | Free 50 req/tháng / 99 USD 10.000 credits / 299 USD 100.000 credits | Credit theo kích thước input |
| TextCompare | Free / Pro | Free có quảng cáo; giá Pro **chưa kiểm chứng** | Pro bỏ quảng cáo + bỏ chờ export + link không hết hạn |
| DiffNow | Free / Premium | Free ≤2 MB; Premium ≤8 MB, giá ~3 USD/tháng theo nguồn cũ — **chưa kiểm chứng** | Server-side |
| Beyond Compare | Standard / Pro | 35 / 70 USD một lần | Desktop, 3-way ở Pro |
| Kaleidoscope | Cá nhân / Team | 8 USD/tháng billed yearly / 10 USD/người/tháng | Chỉ macOS |
| Araxis Merge | Standard / Professional | 129 / 269 USD một lần | Định vị legal/formal |
| ExamDiff Pro | Standard / Master | 37,99 / 54,99 USD một lần | Chỉ Windows |
| DeltaWalker | Free / Pro | Free không hết hạn / 59,99 USD/nền tảng | 3-way khoá sau Pro |
| Nhóm VN (VuiDev, DevPixel) | Free | 0 | Chỉ text |
| APIBox | API free | 20 req/phút, tổng ≤2.000.000 ký tự | Server-side, API-first VN |

Nhận định: khoảng giá desktop mua một lần 35–70 USD là mốc tâm lý cho người
dùng pro; 15 USD/tháng thuê bao khó bán cá nhân/SME VN; API free tier của
Diffchecker (50 req/tháng) hẹp hơn nhiều so với APIBox (20 req/phút) ở thị
trường VN.

## 3. Gói giả định của DiffViet

> Mọi con số dưới đây: **giả định — chưa chốt**.

| | Free (không cần tài khoản) | Free có tài khoản | Pro | Team | API |
|---|---|---|---|---|---|
| Giá giả định | 0 | 0 | 49.000–99.000 VND/tháng hoặc 4–6 USD/tháng — giả định, chưa chốt | 79.000–149.000 VND/người/tháng — giả định, chưa chốt | Theo credit/quota, bậc khởi điểm giả định 199.000 VND/tháng — chưa chốt |
| Diff text/code đầy đủ | Không giới hạn lượt | Không giới hạn | Không giới hạn | Không giới hạn | Theo quota |
| Định dạng GĐ2 (JSON/CSV/Excel/PDF/Word/ảnh/thư mục) | Có, trần kích thước cơ bản giả định | Có | Trần cao hơn giả định | Trần cao hơn giả định | Theo credit |
| Lịch sử | Cục bộ trên thiết bị | Đồng bộ giới hạn giả định | Đồng bộ rộng hơn giả định | Chung workspace | Nhật ký sử dụng |
| Share link mã hoá + hết hạn | Không (xuất file báo cáo thay thế) | Số link/thời hạn giới hạn giả định | Nhiều hơn, thời hạn dài hơn giả định | Share trong team + quyền | Không áp dụng |
| Comment trên share | Không | Cơ bản giả định | Có | Có | Không |
| Profiles cài đặt | Cục bộ | Đồng bộ giả định | Có | Dùng chung team | Không |
| Merge 3 chiều (GĐ4) | Giả định: có ở mọi gói tại máy | Có | Có | Có | Theo quota |
| Desktop Tauri (GĐ5) | Giả định: bản cơ bản miễn phí | — | Kèm Pro hoặc mua một lần giả định 399.000–699.000 VND — chưa chốt | Kèm Team giả định | Không |
| Hỗ trợ | Tài liệu tự phục vụ | Tài liệu | Email giả định | Ưu tiên giả định | Tài liệu API + email |

Trần kích thước file, số share link, thời hạn share tối đa, dung lượng lịch
sử đồng bộ: tất cả **giả định — chưa chốt**, chốt bằng benchmark chi phí
lưu trữ/băng thông ở GĐ3 và ghi vào
[ADR-0007](../adr/0007-file-limits-heavy-formats.md) cùng
[abuse-and-rate-limiting.md](../04-security-privacy/abuse-and-rate-limiting.md).

## 4. API — mô hình giả định

- Free tier rộng hơn Diffchecker để cạnh tranh ở VN: giả định
  1.000 requests/tháng hoặc quota ký tự tương đương — **chưa chốt**, đối
  chiếu APIBox 20 req/phút và Diffchecker 50 req/tháng.
- Bậc trả phí theo credit tính theo kích thước input (text theo ký tự, ảnh
  theo pixel, PDF theo trang, Excel theo ô) như mô hình thị trường đã quen,
  nhưng hệ số credit của DiffViet là giả định — chưa chốt.
- API là bề mặt duy nhất xử lý nội dung phía máy chủ; tài liệu API phải nói
  rõ điều này, thời gian lưu trữ request (giả định: không lưu nội dung sau
  khi trả kết quả) và cách xoá. Xem
  [privacy-and-data-handling.md](privacy-and-data-handling.md).

## 5. Desktop — mô hình giả định

Desktop Tauri ở GĐ5 (offline, file lớn, thư mục). Hai phương án giả định —
chưa chốt: (a) kèm gói Pro/Team như Diffchecker; (b) mua một lần theo mốc
35–70 USD của Beyond Compare/DeltaWalker, quy đổi VN hoá. Có thể kết hợp:
bản cơ bản miễn phí làm phễu, bản đầy đủ trả phí. Licence theo thiết bị
(giả định 2–3 thiết bị — chưa chốt) và trial (giả định 14 ngày — chưa chốt)
cần quyết định riêng.

## 6. Thanh toán và thị trường (quyết định mở)

> Ghi chú triển khai (17/12/2026): backend đã có Stripe Checkout +
> Paddle + VietQR + mock dev (#49/#50), giá là **cấu hình env**
> (`BILLING_PRICE_*`) seed mặc định trong khoảng giả định ở mục 3
> (Pro 79.000 VND/5 USD, Team 119.000 VND/10 USD mỗi tháng) —
> **chưa phải giá chốt**, Walter sửa qua env/admin. Provider tắt khi
> thiếu credential; chưa kiểm chứng provider live/thu tiền thật.

- Nếu bán VN trước: VietQR/chuyển khoản + cổng nội địa; giá VND.
- Nếu bán quốc tế: Stripe/Paddle; giá USD, thuế/VAT theo cổng thanh toán.
- Hoá đơn, hoàn tiền thuê bao, huỷ gia hạn, dùng thử: chính sách chưa viết,
  chờ Walter chốt mô hình tiền trước khi GĐ3 code billing.

## 7. Quyết định mở — cần Walter chốt

1. Giá Pro/Team/API/desktop và đơn vị tiền tệ chính (VND hay USD).
2. Trần kích thước file theo gói và theo định dạng; số share link và thời
   hạn share tối đa theo gói.
3. Desktop kèm thuê bao hay mua một lần; số thiết bị mỗi licence; trial.
4. API free tier và hệ số credit; có bán API ngay GĐ4 hay muộn hơn.
5. Có quảng cáo ở Free hay không (mặc định giả định: không).
6. Cổng thanh toán và chính sách hoàn tiền/huỷ gia hạn.
7. Gói Legal/Enterprise riêng (SSO/SCIM/iManage như đối thủ) có nằm trong
   tầm nhìn hay không — hiện ngoài phạm vi catalog 74 tính năng.
