# Ma trận phân quyền RBAC rút gọn — DiffViet

> Năm vai: guest, free, pro, team-admin, platform-admin. Thành viên team
> thường dùng quyền của gói team nhưng không quản trị workspace — ghi chú
> ở mục 4 thay vì thêm vai riêng. Tên DiffViet đã chốt; giá/giới hạn
> gói là **giả định chưa chốt**. Backend chỉ từ GĐ3, API/team từ GĐ4.

## 1. Năm vai trò

| Vai | Định nghĩa | Giai đoạn |
|---|---|---|
| `guest` | Chưa đăng nhập; so sánh cục bộ, mở share link có khoá | GĐ0 |
| `free` | Tài khoản miễn phí; share/history đồng bộ trong quota giả định | GĐ3 |
| `pro` | Tài khoản trả phí cá nhân; quota/hạn share cao hơn (giả định) | GĐ3 |
| `team-admin` | Quản trị workspace team: thành viên, quyền share team, API key team | GĐ4 |
| `platform-admin` | Vận hành nền tảng: lạm dụng, hỗ trợ, cấu hình; không đọc nội dung người dùng | GĐ3 |

Nguyên tắc: quyền tối thiểu, kiểm tra ở backend cho mọi endpoint (frontend
ẩn nút chỉ là UX), không vai nào — kể cả platform-admin — đọc được nội
dung diff/share dạng rõ vì mã hoá phía client.

## 2. Ký hiệu

- `✓` được phép; `—` không được phép; `◐` được phép có điều kiện/quota;
  `chủ` chỉ dữ liệu của chính mình; `ws` chỉ trong workspace của mình.

## 3. Ma trận theo miền

### 3.1 So sánh và dữ liệu cục bộ

| Quyền | guest | free | pro | team-admin | platform-admin |
|---|---|---|---|---|---|
| So text/code/JSON/YAML/CSV tại máy | ✓ | ✓ | ✓ | ✓ | ✓ |
| So Excel/PDF/ảnh/Word/PowerPoint/thư mục tại máy | ✓ | ✓ | ✓ | ✓ | ✓ |
| Merge, xuất patch/HTML/PDF/báo cáo | ✓ | ✓ | ✓ | ✓ | ✓ |
| Lịch sử cục bộ, xoá dữ liệu trên máy | ✓ | ✓ | ✓ | ✓ | ✓ |
| PWA offline / desktop Tauri (GĐ5) | ✓ | ✓ | ✓ | ✓ | ✓ |

Tính năng lõi cục bộ không phân biệt gói; giới hạn file kỹ thuật áp dụng
như nhau theo [validation](../02-design-frontend/validation-rules.md).

### 3.2 Share link và lịch sử đồng bộ (GĐ3)

| Quyền | guest | free | pro | team-admin | platform-admin |
|---|---|---|---|---|---|
| Mở share có link + khoá hợp lệ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Tạo share mã hoá + hết hạn | — | ◐ quota | ◐ quota cao | ◐ ws | — |
| Xem danh sách share của mình | — | chủ | chủ | ws | — |
| Thu hồi/gia hạn share | — | chủ | chủ | ws | ◐ gỡ lạm dụng |
| Đặt mật khẩu share | — | ✓ | ✓ | ✓ | — |
| Lịch sử đồng bộ đa thiết bị | — | ◐ quota | ◐ quota cao | ◐ ws | — |
| Bình luận trên share | — | ◐ nếu chốt tính năng | ◐ | ◐ ws | — |

### 3.3 Tài khoản, gói, thanh toán (GĐ3)

| Quyền | guest | free | pro | team-admin | platform-admin |
|---|---|---|---|---|---|
| Đăng ký/đăng nhập/đặt lại mật khẩu | ✓ | ✓ | ✓ | ✓ | ✓ |
| Sửa profile, đổi mật khẩu, thu hồi phiên | — | chủ | chủ | chủ | — |
| Nâng/hạ gói cá nhân, xem hoá đơn | — | chủ | chủ | chủ | — |
| Xoá tài khoản của mình | — | chủ | chủ | ◐ chuyển quyền ws trước | — |
| Điều chỉnh gói/hoàn tiền thủ công | — | — | — | — | ✓ có audit |

### 3.4 Team và API (GĐ4)

| Quyền | guest | free | pro | team-admin | platform-admin |
|---|---|---|---|---|---|
| Tạo workspace team | — | — | ◐ nếu chốt | ✓ | — |
| Mời/gỡ thành viên, đổi vai trong ws | — | — | — | ws | — |
| Share thuộc workspace, quyền xem/sửa | — | — | — | ws | — |
| Tạo/thu hồi API key cá nhân | — | — | ◐ quota | ◐ | — |
| Tạo/thu hồi API key team | — | — | — | ws | — |
| Gọi API diff bằng API key | — | — | ◐ quota | ◐ quota ws | — |
| Webhook/tích hợp Git của ws | — | — | — | ws | — |

Thành viên team không phải team-admin: dùng share/API của workspace theo
phạm vi được cấp, không mời/gỡ thành viên, không tạo API key team.

### 3.5 Vận hành nền tảng

| Quyền | guest | free | pro | team-admin | platform-admin |
|---|---|---|---|---|---|
| Xem chỉ số vận hành tổng hợp không nội dung | — | — | — | — | ✓ |
| Xử lý báo cáo lạm dụng, gỡ share, khoá tài khoản | — | — | — | — | ✓ có audit |
| Cấu hình quota/rate-limit hệ thống | — | — | — | — | ✓ |
| Đọc nội dung diff/share dạng rõ | — | — | — | — | — (mã hoá client) |
| Truy cập dữ liệu tài khoản phục vụ hỗ trợ | — | — | — | — | ◐ tối thiểu, có audit |

## 4. Quy tắc phạm vi đặc biệt

- **Sở hữu:** share/history/API key thuộc một chủ (cá nhân hoặc workspace);
  chuyển quyền sở hữu là thao tác riêng, ghi audit, không suy ra từ việc
  biết link/id.
- **Link không phải quyền quản trị:** có link + khoá chỉ được xem (và bình
  luận nếu bật), không thu hồi/gia hạn/xem danh sách share của chủ.
- **Hết hạn gói:** pro/team hết hạn thì quota về mức free cho tạo mới;
  share đã tạo giữ nguyên tới hạn hết hạn của nó, không xoá đột ngột —
  chi tiết chốt cùng [giá và gói](../01-product/pricing-and-packages.md).
- **Rời workspace:** thành viên rời/bị gỡ mất quyền ws ngay; share ws vẫn
  thuộc workspace, share cá nhân vẫn thuộc cá nhân.
- **Platform-admin:** tách tài khoản vận hành khỏi tài khoản dùng thường,
  bắt buộc xác thực mạnh, mọi thao tác nhạy cảm ghi audit không chứa nội dung.

## 5. Leo thang quyền và kiểm thử

- Không endpoint nào tin vai/quota do client khai; backend suy ra từ phiên/
  API key và dữ liệu gói hiện tại.
- Test ma trận: mỗi ô `—`/`chủ`/`ws` có test từ chối (IDOR/BOLA) trong
  [kế hoạch kiểm thử bảo mật](security-testing-plan.md); thêm endpoint mới
  phải thêm hàng vào ma trận này trước khi phát hành.
- API tổng 65 endpoint (GĐ3: 43 gồm health/version và dev outbox dev-only), luồng diff GĐ0–GĐ2 không gọi API; ma trận áp dụng dần theo
  giai đoạn, không dựng RBAC phức tạp trước khi có backend.
