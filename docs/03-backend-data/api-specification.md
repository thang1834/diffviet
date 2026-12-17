# Đặc tả API — DiffViet

> Trạng thái GĐ3 (17/12/2026): backend Rust Axum `apps/server` đang
> được triển khai cho tính năng 41–52 — kho in-memory cho dev/test,
> PostgreSQL + sqlx khi đặt `DATABASE_URL`. Chưa deploy production;
> OAuth (43) là khung tắt khi thiếu credential, billing (49/50) chỉ
> mock khung vì giá/nhà cung cấp chưa chốt, email thật chưa tích hợp
> (verify/reset đi qua dev outbox). GĐ0–GĐ2 (diff) **không cần API**:
> so sánh, parse file và lịch sử cục bộ chạy phía client theo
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
- Xác thực phiên web bằng cookie session HttpOnly + refresh token
  xoay vòng (rotation: refresh cũ bị huỷ khi cấp refresh mới) +
  CSRF token cho thao tác ghi qua cookie; mật khẩu băm Argon2id.
  Không dùng JWT ở GĐ3. API công khai GĐ4 bằng API key trong
  header; desktop/plugin GĐ5 bằng token riêng có phạm vi hẹp.
- CORS chỉ cho origin trong `CORS_ALLOWED_ORIGINS`; cookie
  `Secure` bật ở production HTTPS (`COOKIE_SECURE`), `SameSite`
  theo [security-rules](../04-security-privacy/security-rules.md).
- Mọi danh sách có phân trang cursor; mọi thao tác tạo tài nguyên
  có thể gửi kèm khoá idempotency để tránh tạo trùng khi mạng lỗi.
- Lịch sử/cài đặt đồng bộ dùng trường `version` (optimistic
  concurrency): ghi với version cũ trả `409 version_conflict`,
  client tải lại rồi ghi tiếp, server không tự ghi đè lặng lẽ.
- Giới hạn tần suất và quota theo gói áp dụng từ GĐ3, chi tiết ở
  [abuse-and-rate-limiting](../04-security-privacy/abuse-and-rate-limiting.md)
  và [ADR-0010](../adr/0010-abuse-quota-rate-limit.md). Con số quota
  cụ thể là **giả định chưa chốt** (cấu hình qua biến môi trường,
  xem `.env.example` ở gốc repo).
- Vai trò trong bảng: `guest` (chưa đăng nhập), `user` (tài khoản
  thường), `team-admin`, `platform-admin`, `api-key`, `system`
  (webhook/job nội bộ), `dev` (chỉ môi trường dev/test). Ma trận
  quyền đầy đủ ở
  [rbac-permission-matrix](../04-security-privacy/rbac-permission-matrix.md).

## 3. Vận hành: 2 endpoint (health/version)

Luồng diff không gọi API. Hai endpoint dưới đây do backend GĐ3
phục vụ để kiểm tra sức khoẻ/phiên bản; chúng không nhận nội dung
người dùng.

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 1 | GET | `/api/v1/health` | GĐ3 | guest | Kiểm tra dịch vụ còn sống, không kèm dữ liệu |
| 2 | GET | `/api/v1/version` | GĐ3 | guest | Phiên bản sản phẩm/API đang phục vụ |

## 4. GĐ3: tài khoản, share, lịch sử, thanh toán (+41)

### 4.1 Xác thực (11)

Đăng ký/đăng nhập email + mật khẩu (Argon2id), cookie session +
refresh rotation. Xác thực email và đặt lại mật khẩu dùng token
một lần; ở dev/test thư đi vào dev outbox (endpoint 42), email
thật chưa tích hợp/chưa kiểm chứng (`MAIL_PROVIDER=dev|smtp`,
SMTP là khung chưa kiểm chứng máy chủ thật). OAuth Google/GitHub
(43) là khung: thiếu đủ `OAUTH_*_CLIENT_ID/SECRET/REDIRECT_URI`
thì provider tương ứng tắt, chưa kiểm chứng credential thật.

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 3 | POST | `/api/v1/auth/register` | GĐ3 | guest | Đăng ký tài khoản email/mật khẩu, gửi token xác thực email |
| 4 | POST | `/api/v1/auth/login` | GĐ3 | guest | Đăng nhập, tạo cookie session + refresh token |
| 5 | POST | `/api/v1/auth/logout` | GĐ3 | user | Đăng xuất, huỷ phiên/refresh hiện tại |
| 6 | POST | `/api/v1/auth/refresh` | GĐ3 | user | Xoay vòng refresh token, cấp session mới, huỷ refresh cũ |
| 7 | POST | `/api/v1/auth/verify-email` | GĐ3 | guest | Xác thực email bằng token một lần |
| 8 | GET | `/api/v1/auth/verify-email` | GĐ3 | guest | Xác thực email qua link trong thư (token trên query) |
| 9 | POST | `/api/v1/auth/verify-email/resend` | GĐ3 | guest/user | Gửi lại thư xác thực email (rate-limit) |
| 10 | POST | `/api/v1/auth/password-reset` | GĐ3 | guest | Yêu cầu đặt lại mật khẩu qua email (không lộ email có tồn tại) |
| 11 | POST | `/api/v1/auth/password-reset/confirm` | GĐ3 | guest | Xác nhận đặt lại mật khẩu bằng token một lần |
| 12 | GET | `/api/v1/auth/oauth/{provider}/start` | GĐ3 | guest | Bắt đầu OAuth `google`/`github` (khung, tắt khi thiếu credential) |
| 13 | GET | `/api/v1/auth/oauth/callback` | GĐ3 | guest | Callback OAuth (khung, chưa kiểm chứng credential thật) |

### 4.2 Hồ sơ, cài đặt và đồng bộ (4)

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 14 | GET | `/api/v1/profile` | GĐ3 | user | Lấy hồ sơ, gói hiện tại và cài đặt đồng bộ |
| 15 | PATCH | `/api/v1/profile` | GĐ3 | user | Cập nhật hồ sơ (tên hiển thị, ngôn ngữ) |
| 16 | PATCH | `/api/v1/profile/settings` | GĐ3 | user | Cập nhật cài đặt đồng bộ kèm `version`; version cũ trả `409 version_conflict` |
| 17 | GET | `/api/v1/sync` | GĐ3 | user | Kéo trạng thái đồng bộ: cài đặt + thư mục/lịch sử metadata + version |

### 4.3 Share link mã hoá (5)

Nội dung share được mã hoá phía client; máy chủ chỉ nhận blob mã
hoá và metadata (thời hạn, kích thước, `maxViews`, băm mật khẩu
share nếu đặt — server kiểm mật khẩu để mở cổng tải blob, nhưng
không có khoá giải mã nội dung). Khoá giải mã nằm trong fragment
URL, không gửi lên máy chủ. Xem
[ADR-0005](../adr/0005-share-link-encryption-expiry.md). Hết hạn,
vượt `maxViews` hoặc bị thu hồi thì blob không tải được nữa và
cleanup (endpoint 43, hoặc job nền theo `CLEANUP_INTERVAL_SECS`)
xoá cứng blob.

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 18 | POST | `/api/v1/shares` | GĐ3 | user | Tạo share từ blob mã hoá: thời hạn, mật khẩu tuỳ chọn, `maxViews` tuỳ chọn |
| 19 | GET | `/api/v1/shares` | GĐ3 | user | Liệt kê share của chính mình (metadata, không kèm blob) |
| 20 | GET | `/api/v1/shares/{shareId}` | GĐ3 | guest/user | Lấy blob mã hoá + metadata để client giải mã; đếm lượt xem |
| 21 | PATCH | `/api/v1/shares/{shareId}` | GĐ3 | user | Gia hạn/đổi tuỳ chọn (thời hạn, mật khẩu, `maxViews`) share của mình |
| 22 | DELETE | `/api/v1/shares/{shareId}` | GĐ3 | user | Thu hồi/xoá share ngay, không chờ hết hạn |

### 4.4 Bình luận trên share (3)

Thân bình luận mã hoá phía client như blob share; server chỉ giữ
bản mã + metadata tối thiểu (share, dòng neo, thời gian, tác giả
nếu đăng nhập). Tính năng 52.

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 23 | GET | `/api/v1/shares/{shareId}/comments` | GĐ3 | guest/user | Liệt kê bình luận mã hoá của share còn hiệu lực |
| 24 | POST | `/api/v1/shares/{shareId}/comments` | GĐ3 | guest/user | Thêm bình luận mã hoá neo theo dòng |
| 25 | DELETE | `/api/v1/shares/{shareId}/comments/{commentId}` | GĐ3 | user | Xoá bình luận của mình hoặc trên share của mình |

### 4.5 Lịch sử diff đã lưu và thư mục (8)

Lịch sử đồng bộ lưu dạng blob mã hoá phía client; máy chủ không
đọc được nội dung hai phía. Cập nhật dùng `version` chống ghi đè
giữa các thiết bị (`409 version_conflict`). Tính năng 47/48.

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 26 | GET | `/api/v1/history` | GĐ3 | user | Liệt kê lịch sử đã lưu (metadata, lọc theo thư mục, phân trang) |
| 27 | POST | `/api/v1/history` | GĐ3 | user | Lưu một diff vào lịch sử đồng bộ (blob mã hoá) |
| 28 | GET | `/api/v1/history/folders` | GĐ3 | user | Liệt kê thư mục lịch sử của mình |
| 29 | POST | `/api/v1/history/folders` | GĐ3 | user | Tạo thư mục lịch sử |
| 30 | DELETE | `/api/v1/history/folders/{folderId}` | GĐ3 | user | Xoá thư mục (mục bên trong về thư mục gốc) |
| 31 | GET | `/api/v1/history/{historyId}` | GĐ3 | user | Lấy blob mã hoá của một mục lịch sử |
| 32 | PATCH | `/api/v1/history/{historyId}` | GĐ3 | user | Cập nhật blob/tiêu đề/thư mục kèm `version`; xung đột trả 409 |
| 33 | DELETE | `/api/v1/history/{historyId}` | GĐ3 | user | Xoá một mục lịch sử |

### 4.6 Thanh toán và thuê bao — mock khung (8)

Giá, gói và nhà cung cấp thanh toán **chưa chốt** (Stripe/Paddle
so với VietQR), xem [external-integrations](external-integrations.md)
và [pricing-and-packages](../01-product/pricing-and-packages.md).
GĐ3 chỉ có billing mock khung (`PAYMENT_PROVIDER=mock` hoặc tắt
khi để trống, giá trị khác bị server từ chối): plans/subscription/
receipts/checkout là dữ liệu giả lập cho dev/test, **không thu
tiền thật**, webhook chưa nối nhà cung cấp thật và chưa kiểm
chứng. Tính năng 49/50 ở trạng thái khung/Refs.

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 34 | GET | `/api/v1/billing/plans` | GĐ3 | guest/user | Liệt kê gói (mock khung, giá giả định chưa chốt) |
| 35 | GET | `/api/v1/billing/subscription` | GĐ3 | user | Thuê bao hiện tại của tài khoản (mock) |
| 36 | PATCH | `/api/v1/billing/subscription` | GĐ3 | user | Đổi tuỳ chọn thuê bao (mock, ví dụ tự gia hạn) |
| 37 | POST | `/api/v1/billing/subscription/cancel` | GĐ3 | user | Huỷ gia hạn thuê bao (mock; không khoá dữ liệu đã lưu) |
| 38 | POST | `/api/v1/billing/checkout` | GĐ3 | user | Tạo phiên checkout nâng cấp gói (mock) |
| 39 | POST | `/api/v1/billing/checkout/{checkoutId}/confirm` | GĐ3 | user | Xác nhận checkout mock để kích hoạt gói trong dev/test |
| 40 | GET | `/api/v1/billing/receipts` | GĐ3 | user | Biên nhận/lịch sử thanh toán (mock) |
| 41 | POST | `/api/v1/billing/webhook` | GĐ3 | system | Nhận sự kiện thanh toán (khung; provider thật chưa chốt/kiểm chứng) |

### 4.7 Dev và vận hành nội bộ (2)

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 42 | GET | `/api/v1/dev/outbox` | GĐ3 | dev | Hộp thư dev: token xác thực/đặt lại mật khẩu; chỉ dev/test, tắt ở production |
| 43 | POST | `/api/v1/admin/cleanup-expired` | GĐ3 | platform-admin | Dọn share hết hạn/vượt lượt xem; cần `ADMIN_CLEANUP_TOKEN`, trống là tắt |

## 5. GĐ4: team, API công khai, webhook, GitHub, admin (+16)

### 5.1 Team/workspace và thành viên (6)

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 44 | POST | `/api/v1/teams` | GĐ4 | user | Tạo workspace team |
| 45 | GET | `/api/v1/teams/{teamId}` | GĐ4 | user | Xem workspace và vai trò của mình |
| 46 | PATCH | `/api/v1/teams/{teamId}` | GĐ4 | team-admin | Đổi tên/cài đặt workspace |
| 47 | POST | `/api/v1/teams/{teamId}/members` | GĐ4 | team-admin | Mời thành viên bằng email |
| 48 | PATCH | `/api/v1/teams/{teamId}/members/{memberId}` | GĐ4 | team-admin | Đổi vai trò thành viên |
| 49 | DELETE | `/api/v1/teams/{teamId}/members/{memberId}` | GĐ4 | team-admin | Gỡ thành viên khỏi workspace |

### 5.2 API key và API diff công khai (4)

API diff công khai là nơi duy nhất nội dung diff được gửi lên máy
chủ để tính, do người gọi chủ động dùng API key. Nội dung không
được lưu lại sau khi trả kết quả, trừ nhật ký vận hành không chứa
nội dung.

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 50 | POST | `/api/v1/api-keys` | GĐ4 | user/team-admin | Tạo API key (chỉ hiển thị một lần) |
| 51 | GET | `/api/v1/api-keys` | GĐ4 | user/team-admin | Liệt kê API key (metadata, không lộ khoá) |
| 52 | DELETE | `/api/v1/api-keys/{keyId}` | GĐ4 | user/team-admin | Thu hồi API key |
| 53 | POST | `/api/v1/diff` | GĐ4 | api-key | Tính diff text/JSON qua API, tính quota theo kích thước |

### 5.3 Webhook đi (2)

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 54 | POST | `/api/v1/webhooks` | GĐ4 | team-admin | Đăng ký webhook nhận sự kiện team/share |
| 55 | DELETE | `/api/v1/webhooks/{webhookId}` | GĐ4 | team-admin | Huỷ đăng ký webhook |

### 5.4 Tích hợp GitHub (2)

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 56 | POST | `/api/v1/integrations/github/connect` | GĐ4 | user/team-admin | Kết nối tài khoản/tổ chức GitHub qua OAuth |
| 57 | DELETE | `/api/v1/integrations/github` | GĐ4 | user/team-admin | Ngắt kết nối GitHub, thu hồi token đã lưu |

### 5.5 Admin, quota và chống lạm dụng (2)

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 58 | GET | `/api/v1/admin/usage` | GĐ4 | platform-admin | Thống kê sử dụng/quota tổng hợp, không chứa nội dung |
| 59 | PATCH | `/api/v1/admin/accounts/{accountId}/limits` | GĐ4 | platform-admin | Điều chỉnh giới hạn/khoá tài khoản lạm dụng |

## 6. GĐ5: desktop, AI, plugin (+6)

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 60 | GET | `/api/v1/desktop/sync` | GĐ5 | user | Tải cài đặt/lịch sử mã hoá về desktop Tauri |
| 61 | PUT | `/api/v1/desktop/sync` | GĐ5 | user | Đẩy cài đặt/lịch sử mã hoá từ desktop lên |
| 62 | POST | `/api/v1/ai/summaries` | GĐ5 | user | Tạo job AI tóm tắt khác biệt (chỉ khi người dùng chủ động gửi) |
| 63 | GET | `/api/v1/ai/summaries/{jobId}` | GĐ5 | user | Lấy trạng thái/kết quả job AI tóm tắt |
| 64 | POST | `/api/v1/plugin-tokens` | GĐ5 | user | Cấp token phạm vi hẹp cho extension/plugin |
| 65 | DELETE | `/api/v1/plugin-tokens/{tokenId}` | GĐ5 | user | Thu hồi token plugin |

Job AI là tính năng tuỳ chọn có đồng ý rõ ràng: nội dung chỉ rời
máy khi người dùng bấm tạo tóm tắt và được thông báo trước. Mặc
định sản phẩm không gửi nội dung cho bất kỳ mô hình AI nào.

## 7. Tổng kết đếm endpoint

| Giai đoạn | Nhóm | Số endpoint |
|---|---|---:|
| GĐ3 (vận hành) | Health/version | 2 |
| GĐ3 | Xác thực 11 + hồ sơ/cài đặt/đồng bộ 4 + share 5 + bình luận 3 + lịch sử/thư mục 8 + billing mock 8 + dev/admin 2 | 41 |
| GĐ4 | Team 6 + API key/diff công khai 4 + webhook 2 + GitHub 2 + admin 2 | 16 |
| GĐ5 | Đồng bộ desktop 2 + AI tóm tắt 2 + token plugin 2 | 6 |
| **Tổng** |  | **65** |

Tổng 65 khớp với bảng đánh số 1–65 ở trên (trong đó 1 endpoint
dev-only là dev outbox, tắt ở production). Con số này thay cho
ước lượng 42 endpoint của đợt docs khởi tạo, khi verify-email,
OAuth start, danh sách share, bình luận, thư mục lịch sử, đồng
bộ, billing chi tiết và dev outbox chưa được tách endpoint.
Catalog tính năng tương ứng ở
[feature-catalog](../01-product/feature-catalog.md) (74 tính
năng: GĐ0 1–10, GĐ1 11–26, GĐ2 27–40, GĐ3 41–52, GĐ4 53–64,
GĐ5 65–74); nhiều tính năng phía client không cần endpoint nào.

Thêm endpoint mới phải cập nhật bảng này, mã lỗi liên quan trong
[api-error-codes](api-error-codes.md) và ma trận quyền; không thêm
endpoint "cho có" ngoài nguyên tắc ở mục 1.
