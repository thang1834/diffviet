# Đặc tả API — DiffViet

> API chỉ kích hoạt từ GĐ3, khi sản phẩm lần đầu có dữ liệu buộc
> phải ở máy chủ. GĐ0–GĐ2 (MVP diff) **không cần API**: so sánh,
> parse file và lịch sử cục bộ đều chạy phía client theo
> [ADR-0001](../adr/0001-client-side-first.md).

## 1. Nguyên tắc: endpoint chỉ khi dữ liệu buộc ở server

Một endpoint chỉ được thêm khi dữ liệu của nó không thể ở lại máy
người dùng:

- Tài khoản và phiên đăng nhập (nhiều thiết bị cùng một người).
- Share link cho người khác mở (blob đã mã hoá phía client).
- Lịch sử diff đồng bộ đa thiết bị (blob mã hoá).
- Thuê bao và thanh toán (nhà cung cấp thanh toán yêu cầu webhook).
- Team, API key, webhook, tích hợp GitHub (GĐ4).
- Đồng bộ desktop, job AI tóm tắt, token plugin (GĐ5).

Ngược lại, **không có endpoint nào để tính diff cho web**, không
endpoint tải file lên để chuyển đổi định dạng, không endpoint lưu
nội dung diff dạng rõ. Ngoại lệ duy nhất là API diff công khai ở
GĐ4: người gọi chủ động gửi nội dung qua API bằng API key của họ,
được ghi rõ trong tài liệu API và không làm thay đổi cam kết mặc
định của giao diện web.

## 2. Quy ước chung

- Đường dẫn gốc `/api/v1/`; phiên bản API tách khỏi phiên bản sản
  phẩm 1.0.0. Thay đổi phá vỡ hợp đồng phải lên `/api/v2/`.
- Định danh trong API (tên trường, mã lỗi) dùng tiếng Anh chuyên
  nghiệp; thông điệp hiển thị cho người dùng do client dịch sang
  tiếng Việt theo mã lỗi, xem [api-error-codes](api-error-codes.md).
- Xác thực phiên web bằng cookie HttpOnly + CSRF token; API công
  khai GĐ4 bằng API key trong header; desktop/plugin GĐ5 bằng token
  riêng có phạm vi hẹp.
- Mọi danh sách có phân trang cursor; mọi thao tác tạo tài nguyên
  có thể gửi kèm khoá idempotency để tránh tạo trùng khi mạng lỗi.
- Giới hạn tần suất và quota theo gói áp dụng từ GĐ3, chi tiết ở
  [abuse-and-rate-limiting](../04-security-privacy/abuse-and-rate-limiting.md)
  và [ADR-0010](../adr/0010-abuse-quota-rate-limit.md). Con số quota
  cụ thể là **giả định chưa chốt**.
- Vai trò trong bảng: `guest` (chưa đăng nhập), `user` (tài khoản
  thường), `team-admin`, `platform-admin`, `api-key`, `system`
  (webhook/job nội bộ). Ma trận quyền đầy đủ ở
  [rbac-permission-matrix](../04-security-privacy/rbac-permission-matrix.md).

## 3. GĐ0–GĐ2: 2 endpoint vận hành (chỉ khi có máy chủ tĩnh)

MVP diff không gọi API. Hai endpoint dưới đây chỉ tồn tại nếu hạ
tầng tĩnh cần kiểm tra sức khoẻ/phiên bản; chúng không nhận nội
dung người dùng.

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 1 | GET | `/api/v1/health` | GĐ0–GĐ2 | guest | Kiểm tra dịch vụ còn sống, không kèm dữ liệu |
| 2 | GET | `/api/v1/version` | GĐ0–GĐ2 | guest | Phiên bản sản phẩm/API đang phục vụ |

## 4. GĐ3: tài khoản, share, lịch sử, thanh toán (+18)

### 4.1 Xác thực (6)

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 3 | POST | `/api/v1/auth/register` | GĐ3 | guest | Đăng ký tài khoản email/mật khẩu |
| 4 | POST | `/api/v1/auth/login` | GĐ3 | guest | Đăng nhập, tạo phiên |
| 5 | POST | `/api/v1/auth/logout` | GĐ3 | user | Đăng xuất, huỷ phiên hiện tại |
| 6 | POST | `/api/v1/auth/refresh` | GĐ3 | user | Làm mới phiên đăng nhập |
| 7 | POST | `/api/v1/auth/password-reset` | GĐ3 | guest/user | Yêu cầu và xác nhận đặt lại mật khẩu qua email |
| 8 | GET | `/api/v1/auth/oauth/callback` | GĐ3 | guest | Callback đăng nhập OAuth (Google/GitHub) |

### 4.2 Hồ sơ và cài đặt (2)

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 9 | GET | `/api/v1/profile` | GĐ3 | user | Lấy hồ sơ, gói hiện tại và cài đặt đồng bộ |
| 10 | PATCH | `/api/v1/profile/settings` | GĐ3 | user | Cập nhật cài đặt (ngôn ngữ, tuỳ chọn diff mặc định) |

### 4.3 Share link mã hoá (4)

Nội dung share được mã hoá phía client; máy chủ chỉ nhận blob mã
hoá và metadata (thời hạn, kích thước, tuỳ chọn mật khẩu). Khoá
giải mã nằm trong fragment URL, không gửi lên máy chủ. Xem
[ADR-0005](../adr/0005-share-link-encryption-expiry.md).

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 11 | POST | `/api/v1/shares` | GĐ3 | user | Tạo share từ blob mã hoá, đặt thời hạn hết hạn |
| 12 | GET | `/api/v1/shares/{shareId}` | GĐ3 | guest/user | Lấy blob mã hoá + metadata để client giải mã |
| 13 | PATCH | `/api/v1/shares/{shareId}` | GĐ3 | user | Gia hạn hoặc đổi tuỳ chọn share của chính mình |
| 14 | DELETE | `/api/v1/shares/{shareId}` | GĐ3 | user | Xoá share ngay, không chờ hết hạn |

### 4.4 Lịch sử diff đã lưu (4)

Lịch sử đồng bộ cũng lưu dạng blob mã hoá phía client; máy chủ
không đọc được nội dung hai phía.

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 15 | GET | `/api/v1/history` | GĐ3 | user | Liệt kê lịch sử đã lưu (metadata, phân trang) |
| 16 | POST | `/api/v1/history` | GĐ3 | user | Lưu một diff vào lịch sử đồng bộ (blob mã hoá) |
| 17 | GET | `/api/v1/history/{historyId}` | GĐ3 | user | Lấy blob mã hoá của một mục lịch sử |
| 18 | DELETE | `/api/v1/history/{historyId}` | GĐ3 | user | Xoá một mục lịch sử |

### 4.5 Thanh toán và thuê bao (2)

Nhà cung cấp thanh toán chưa chốt (Stripe/Paddle so với VietQR),
xem [external-integrations](external-integrations.md). Webhook của
nhà cung cấp là endpoint hệ thống, xác thực bằng chữ ký.

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 19 | POST | `/api/v1/billing/checkout` | GĐ3 | user | Tạo phiên thanh toán nâng cấp gói |
| 20 | POST | `/api/v1/billing/webhook` | GĐ3 | system | Nhận sự kiện thanh toán, cập nhật thuê bao |

Trạng thái gói hiện tại đọc qua `GET /api/v1/profile` (endpoint 9),
không tạo endpoint riêng.

## 5. GĐ4: team, API công khai, webhook, GitHub, admin (+16)

### 5.1 Team/workspace và thành viên (6)

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 21 | POST | `/api/v1/teams` | GĐ4 | user | Tạo workspace team |
| 22 | GET | `/api/v1/teams/{teamId}` | GĐ4 | user | Xem workspace và vai trò của mình |
| 23 | PATCH | `/api/v1/teams/{teamId}` | GĐ4 | team-admin | Đổi tên/cài đặt workspace |
| 24 | POST | `/api/v1/teams/{teamId}/members` | GĐ4 | team-admin | Mời thành viên bằng email |
| 25 | PATCH | `/api/v1/teams/{teamId}/members/{memberId}` | GĐ4 | team-admin | Đổi vai trò thành viên |
| 26 | DELETE | `/api/v1/teams/{teamId}/members/{memberId}` | GĐ4 | team-admin | Gỡ thành viên khỏi workspace |

### 5.2 API key và API diff công khai (4)

API diff công khai là nơi duy nhất nội dung diff được gửi lên máy
chủ để tính, do người gọi chủ động dùng API key. Nội dung không
được lưu lại sau khi trả kết quả, trừ nhật ký vận hành không chứa
nội dung.

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 27 | POST | `/api/v1/api-keys` | GĐ4 | user/team-admin | Tạo API key (chỉ hiển thị một lần) |
| 28 | GET | `/api/v1/api-keys` | GĐ4 | user/team-admin | Liệt kê API key (metadata, không lộ khoá) |
| 29 | DELETE | `/api/v1/api-keys/{keyId}` | GĐ4 | user/team-admin | Thu hồi API key |
| 30 | POST | `/api/v1/diff` | GĐ4 | api-key | Tính diff text/JSON qua API, tính quota theo kích thước |

### 5.3 Webhook đi (2)

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 31 | POST | `/api/v1/webhooks` | GĐ4 | team-admin | Đăng ký webhook nhận sự kiện team/share |
| 32 | DELETE | `/api/v1/webhooks/{webhookId}` | GĐ4 | team-admin | Huỷ đăng ký webhook |

### 5.4 Tích hợp GitHub (2)

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 33 | POST | `/api/v1/integrations/github/connect` | GĐ4 | user/team-admin | Kết nối tài khoản/tổ chức GitHub qua OAuth |
| 34 | DELETE | `/api/v1/integrations/github` | GĐ4 | user/team-admin | Ngắt kết nối GitHub, thu hồi token đã lưu |

### 5.5 Admin, quota và chống lạm dụng (2)

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 35 | GET | `/api/v1/admin/usage` | GĐ4 | platform-admin | Thống kê sử dụng/quota tổng hợp, không chứa nội dung |
| 36 | PATCH | `/api/v1/admin/accounts/{accountId}/limits` | GĐ4 | platform-admin | Điều chỉnh giới hạn/khoá tài khoản lạm dụng |

## 6. GĐ5: desktop, AI, plugin (+6)

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 37 | GET | `/api/v1/desktop/sync` | GĐ5 | user | Tải cài đặt/lịch sử mã hoá về desktop Tauri |
| 38 | PUT | `/api/v1/desktop/sync` | GĐ5 | user | Đẩy cài đặt/lịch sử mã hoá từ desktop lên |
| 39 | POST | `/api/v1/ai/summaries` | GĐ5 | user | Tạo job AI tóm tắt khác biệt (chỉ khi người dùng chủ động gửi) |
| 40 | GET | `/api/v1/ai/summaries/{jobId}` | GĐ5 | user | Lấy trạng thái/kết quả job AI tóm tắt |
| 41 | POST | `/api/v1/plugin-tokens` | GĐ5 | user | Cấp token phạm vi hẹp cho extension/plugin |
| 42 | DELETE | `/api/v1/plugin-tokens/{tokenId}` | GĐ5 | user | Thu hồi token plugin |

Job AI là tính năng tuỳ chọn có đồng ý rõ ràng: nội dung chỉ rời
máy khi người dùng bấm tạo tóm tắt và được thông báo trước. Mặc
định sản phẩm không gửi nội dung cho bất kỳ mô hình AI nào.

## 7. Tổng kết đếm endpoint

| Giai đoạn | Nhóm | Số endpoint |
|---|---|---:|
| GĐ0–GĐ2 | Vận hành tĩnh (health/version) | 2 |
| GĐ3 | Xác thực 6 + hồ sơ/cài đặt 2 + share 4 + lịch sử 4 + thanh toán 2 | 18 |
| GĐ4 | Team 6 + API key/diff công khai 4 + webhook 2 + GitHub 2 + admin 2 | 16 |
| GĐ5 | Đồng bộ desktop 2 + AI tóm tắt 2 + token plugin 2 | 6 |
| **Tổng** |  | **42** |

Tổng 42 khớp với bảng đánh số 1–42 ở trên. Catalog tính năng tương
ứng ở [feature-catalog](../01-product/feature-catalog.md) (74 tính
năng: GĐ0 1–10, GĐ1 11–26, GĐ2 27–40, GĐ3 41–52, GĐ4 53–64,
GĐ5 65–74); nhiều tính năng phía client không cần endpoint nào.

Thêm endpoint mới phải cập nhật bảng này, mã lỗi liên quan trong
[api-error-codes](api-error-codes.md) và ma trận quyền; không thêm
endpoint "cho có" ngoài nguyên tắc ở mục 1.
