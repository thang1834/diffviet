# Đặc tả API — DiffViet

> Trạng thái GĐ4 (17/12/2026): backend Rust Axum `apps/server` đã
> triển khai tính năng 41–64 (56/61 một phần/khung) — kho in-memory cho dev/test,
> PostgreSQL + sqlx khi đặt `DATABASE_URL`. Chưa deploy production;
> OAuth Google/GitHub (43: state + PKCE, chỉ email đã xác thực),
> billing (49/50: Stripe/Paddle/VietQR + mock dev, giá cấu hình env
> seed giả định chưa phải giá chốt) và AI tóm tắt (69: OpenAI-
> compatible/Gemini, consent từng lần) đã triển khai, đều tắt khi
> thiếu credential và chưa kiểm chứng provider live; email thật chưa tích hợp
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
| 12 | GET | `/api/v1/auth/oauth/providers` | GĐ3 | guest | Provider OAuth đã cấu hình (UI chỉ hiện nút tương ứng) |
| 13 | GET | `/api/v1/auth/oauth/{provider}/start` | GĐ3 | guest | Bắt đầu OAuth `google`/`github`: state + PKCE S256, tắt khi thiếu credential |
| 14 | GET | `/api/v1/auth/oauth/callback` | GĐ3 | guest | Callback OAuth: đổi code+verifier, userinfo, chỉ email đã xác thực mới tạo/liên kết tài khoản, cấp phiên |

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

### 4.6 Thanh toán và thuê bao — Stripe/Paddle/VietQR/mock (#49/#50)

Giá là **cấu hình env** (`BILLING_PRICE_*`), seed mặc định giả định từ
[pricing-and-packages](../01-product/pricing-and-packages.md) (Pro
79.000 VND / 5 USD, Team 119.000 VND / 10 USD mỗi tháng) —
`priceStatus: "assumed_configurable_not_final"`, **chưa phải giá chốt**,
Walter sửa qua env không cần sửa code. Provider chỉ bật khi có
credential (`PAYMENT_PROVIDERS` liệt kê + key tương ứng; thiếu key =
tắt, checkout trả 503 `billing_not_configured`). Mock giữ cho dev.
Nâng cấp qua checkout (Stripe/Paddle hosted, VietQR chuyển khoản với
nội dung đối soát duy nhất + QR payload EMVCo); hạ gói/huỷ gia hạn có
hiệu lực cuối kỳ, không xoá dữ liệu; gia hạn qua webhook
`invoice.paid`/`transaction.completed` + biên nhận idempotent theo
provider ref. Webhook verify chữ ký trên raw body (Stripe
`t=,v1=` HMAC, Paddle `ts=;h1=` HMAC, VietQR generic
`x-diffviet-signature: sha256=<HMAC>`), cửa sổ chống replay 300 giây
(Stripe/Paddle), idempotent theo provider event id. Client không tự
xác nhận được checkout thật (chỉ mock confirm; VietQR xác nhận bằng
admin token hoặc webhook ký). Chưa kiểm chứng provider live/credential
thật. Migration `0004_billing_providers.sql` thêm cột checkout/receipt.

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 34 | GET | `/api/v1/billing/plans` | GĐ3 | guest/user | Gói + giá cấu hình (giả định) + provider đang bật |
| 35 | GET | `/api/v1/billing/subscription` | GĐ3 | user | Thuê bao hiện tại |
| 36 | PATCH | `/api/v1/billing/subscription` | GĐ3 | user | Hạ về free = huỷ gia hạn cuối kỳ; nâng gói thật phải qua checkout (409 `checkout_required`); mock đổi ngay (dev) |
| 37 | POST | `/api/v1/billing/subscription/cancel` | GĐ3 | user | Huỷ gia hạn (gọi provider trước, dùng tới hết kỳ; không khoá dữ liệu) |
| 38 | POST | `/api/v1/billing/checkout` | GĐ3 | user | Tạo checkout `{plan, provider}` → `checkoutUrl` (Stripe/Paddle) hoặc `vietqr{content,qrPayload}` |
| 39 | GET | `/api/v1/billing/checkout/{checkoutId}` | GĐ3 | user | Trạng thái checkout của mình |
| 40 | POST | `/api/v1/billing/checkout/{checkoutId}/confirm` | GĐ3 | user | Chỉ mock dev tự xác nhận; provider thật trả 403 |
| 41 | GET | `/api/v1/billing/receipts` | GĐ3 | user | Biên nhận (số tiền/tiền tệ/provider ref) |
| 42 | POST | `/api/v1/billing/webhook` | GĐ3 | system | Webhook mock dev (không ký, chỉ khi mock bật) |
| 43 | POST | `/api/v1/billing/webhook/{provider}` | GĐ3 | system | Webhook ký `stripe`/`paddle`/`vietqr`: verify chữ ký + replay + idempotency |
| 44 | POST | `/api/v1/billing/vietqr/confirm` | GĐ3 | platform-admin | Xác nhận chuyển khoản VietQR theo nội dung đối soát (`x-admin-token`, số tiền phải khớp) |

### 4.7 AI tóm tắt diff (#69)

Tắt mặc định; chỉ bật khi đủ `AI_PROVIDER` (`openai` OpenAI-compatible
hoặc `gemini`) + `AI_API_KEY` + `AI_MODEL`. Consent từng lần enforce cả
client lẫn server: thiếu `consent: true` cho đúng request đó → 403
`ai_consent_required`, provider không bị gọi. Cần đăng nhập + email đã
xác thực, cap payload (`AI_MAX_INPUT_CHARS`, tối đa 80 dòng mẫu),
rate-limit theo tài khoản, nội dung/khoá không log không lưu. Chưa
kiểm chứng provider live.

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 45 | GET | `/api/v1/ai/status` | GĐ5 | guest/user | AI đã bật chưa, provider/model, cap, yêu cầu consent |
| 46 | POST | `/api/v1/ai/summarize` | GĐ5 | user | Tóm tắt diff với consent từng lần |

### 4.8 Dev và vận hành nội bộ (2)

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 42 | GET | `/api/v1/dev/outbox` | GĐ3 | dev | Hộp thư dev: token xác thực/đặt lại mật khẩu; chỉ dev/test, tắt ở production |
| 43 | POST | `/api/v1/admin/cleanup-expired` | GĐ3 | platform-admin | Dọn share hết hạn/vượt lượt xem; cần `ADMIN_CLEANUP_TOKEN`, trống là tắt |

## 5. GĐ4: team, API công khai, webhook, GitHub, admin (+39)

Trạng thái triển khai 17/12/2026: các endpoint dưới đây đã có trong
`apps/server` (migration `0002_phase4.sql`), trừ ghi chú khung ở
OIDC/GitHub. RBAC kiểm mọi endpoint team/admin/API key; quota/credit
là giả định chưa chốt, cấu hình qua `.env.example`.

### 5.1 Team/workspace, thành viên, mời (10) — tính năng 53

Vai trò `owner`/`admin`/`member`/`viewer`. Mời bằng email: token
chỉ lưu hash, hết hạn 7 ngày, gửi qua mail adapter (dev outbox ở
dev, token chỉ hiện trong response khi `APP_ENV=development`).
Không gỡ/hạ owner cuối cùng.

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 44 | POST | `/api/v1/teams` | GĐ4 | user | Tạo workspace team (người tạo là owner) |
| 45 | GET | `/api/v1/teams` | GĐ4 | user | Liệt kê team của mình + vai trò |
| 46 | GET | `/api/v1/teams/{teamId}` | GĐ4 | viewer+ | Xem workspace và vai trò của mình |
| 47 | PATCH | `/api/v1/teams/{teamId}` | GĐ4 | team-admin | Đổi tên workspace |
| 48 | GET | `/api/v1/teams/{teamId}/members` | GĐ4 | viewer+ | Thành viên + lời mời đang chờ |
| 49 | POST | `/api/v1/teams/{teamId}/invitations` | GĐ4 | team-admin | Mời thành viên bằng email + vai trò |
| 50 | POST | `/api/v1/teams/invitations/accept` | GĐ4 | user | Chấp nhận mời bằng token (đúng email tài khoản) |
| 51 | PATCH | `/api/v1/teams/{teamId}/members/{accountId}` | GĐ4 | team-admin | Đổi vai trò thành viên |
| 52 | DELETE | `/api/v1/teams/{teamId}/members/{accountId}` | GĐ4 | team-admin | Gỡ thành viên khỏi workspace |
| 53 | GET | `/api/v1/teams/{teamId}/shares` | GĐ4 | viewer+ | Share thuộc workspace (metadata) |

### 5.2 Quyền share trong team (3) — tính năng 54

Share có `workspaceId` + `visibility=link|team` (tạo/sửa share ở
mục 4.3). Share `team`: chỉ thành viên/grantee có quyền đủ mức
(`view`/`comment`/`edit`) mới đọc/bình luận/sửa được, kể cả khi có
link; grant theo tài khoản hoặc theo vai trò, thu hồi được.

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 54 | POST | `/api/v1/teams/{teamId}/share-grants` | GĐ4 | member+/chủ share | Cấp quyền view/comment/edit cho tài khoản/vai trò |
| 55 | GET | `/api/v1/teams/{teamId}/share-grants` | GĐ4 | viewer+ | Liệt kê grant của team |
| 56 | DELETE | `/api/v1/teams/{teamId}/share-grants/{grantId}` | GĐ4 | chủ share/team-admin | Thu hồi quyền |

### 5.3 API key và API diff công khai (5) — tính năng 55/56

API diff công khai là nơi duy nhất nội dung diff được gửi lên máy
chủ để tính, do người gọi chủ động dùng API key — khác hẳn luồng
web 100% client-side. Nội dung xử lý trong bộ nhớ, **không lưu**,
không log; chỉ ghi usage record (loại, byte, credit). API key chỉ
lưu hash, hiện secret một lần, prefix hiển thị, scope
`diff:text|diff:json|diff:file|url:fetch`, thu hồi được, rate-limit
theo key, quota credit tháng theo gói giả định (file tính ×5).

Ví dụ:

```bash
curl -X POST "$API/api/v1/diff" \
  -H "X-Api-Key: dvk_..." -H "Content-Type: application/json" \
  -d '{"left":"a\nb","right":"a\nc","format":"text"}'
curl -X POST "$API/api/v1/diff/files" \
  -H "X-Api-Key: dvk_..." -H "Content-Type: application/json" \
  -d '{"leftBase64":"...","rightBase64":"...","format":"xlsx"}'
```

Định dạng file phía server: text, csv, json, docx (đoạn văn),
xlsx (ô theo sheet, shared strings), pdf (text layer, không OCR),
ảnh PPM/PGM/RGBA thô. PNG/JPEG/PPTX/định dạng khác trả
`422 format_unsupported_server` rõ ràng — phần này của 56 là một
phần, dùng web client cho định dạng còn lại.

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 57 | POST | `/api/v1/api-keys` | GĐ4 | user/team-admin | Tạo API key (secret hiện một lần) |
| 58 | GET | `/api/v1/api-keys` | GĐ4 | user | Liệt kê API key của mình (metadata) |
| 59 | DELETE | `/api/v1/api-keys/{keyId}` | GĐ4 | chủ key/team-admin | Thu hồi API key |
| 82 | POST | `/api/v1/diff` | GĐ4 | api-key | Diff text/JSON qua API, tính credit theo byte |
| 83 | POST | `/api/v1/diff/files` | GĐ4 | api-key | Diff file base64 (định dạng trên), credit ×5 |

### 5.4 Webhook đi (5) — tính năng 57

Sự kiện: `team.created`, `share.grant_created`, `share.expired`,
`api.diff_completed`, `quota.warning`, `webhook.test`. Ký
`X-DiffViet-Signature: sha256=<HMAC-SHA256(secret, raw JSON)>`,
secret dẫn xuất từ pepper máy chủ (không lưu secret), retry tối đa
3 lần, log giao hàng không chứa nội dung diff. URL receiver qua
kiểm tra SSRF; `http://localhost` chỉ khi cấu hình dev cho phép.

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 84 | POST | `/api/v1/webhooks` | GĐ4 | user/team-admin | Đăng ký webhook (secret hiện một lần) |
| 85 | GET | `/api/v1/webhooks` | GĐ4 | user | Liệt kê webhook của mình |
| 86 | DELETE | `/api/v1/webhooks/{webhookId}` | GĐ4 | chủ/team-admin | Huỷ đăng ký webhook |
| 87 | GET | `/api/v1/webhooks/{webhookId}/deliveries` | GĐ4 | chủ webhook | Log giao hàng (attempt/status, không nội dung) |
| 66 | POST | `/api/v1/webhooks/{webhookId}/test` | GĐ4 | chủ webhook | Gửi sự kiện `webhook.test` |

### 5.5 URL công khai chống SSRF, GitHub, OIDC (6) — tính năng 59/60/61

`url-fetch`: chỉ https, cổng 80/443, không credential, chặn
localhost/.local/.internal, IP private/loopback/link-local/
multicast/CGNAT và host resolve ra các IP đó, redirect tối đa 3
lần có kiểm tra lại từng chặng, giới hạn byte/thời gian/content-type
text-like. Còn cửa sổ TOCTOU DNS rebinding giữa kiểm tra và kết
nối — ghim IP đã kiểm chứng kèm TLS SNI là việc phải làm trước
production. GitHub diff chạy tại client; token người dùng tự nhập
chỉ ở sessionStorage, không gửi lên server DiffViet. OIDC là khung:
discovery/authorize/state/nonce/code-exchange/JWKS fetch đã có,
nhưng **chưa verify chữ ký id_token nên không cấp phiên**; SAML
chưa triển khai.

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 67 | POST | `/api/v1/url-fetch` | GĐ4 | user/api-key `url:fetch` | Tải file text từ URL công khai qua proxy chống SSRF |
| 68 | POST | `/api/v1/integrations/github/connect` | GĐ4 | user | Khai báo chế độ client-token (không lưu token) |
| 69 | DELETE | `/api/v1/integrations/github` | GĐ4 | user | Ngắt kết nối (không có token phía server) |
| 70 | GET | `/api/v1/auth/oidc/status` | GĐ4 | guest | Trạng thái OIDC/SAML (khung) |
| 71 | GET | `/api/v1/auth/oidc/start` | GĐ4 | guest | Bắt đầu OIDC qua discovery (tắt khi thiếu env) |
| 72 | GET | `/api/v1/auth/oidc/callback` | GĐ4 | guest | Callback OIDC (khung, chưa cấp phiên) |

### 5.6 Profile team, usage, admin (9) — tính năng 62/63/64

Profile so sánh dùng chung: settings ignore/context/pattern được
validate chặt, sửa kèm `version` (xung đột trả 409). Usage từ
usage records thật, cảnh báo khi chạm 80% quota giả định. Admin
nền tảng qua `PLATFORM_ADMIN_EMAILS` hoặc `X-Admin-Token`: chỉ số
liệu tổng hợp/metadata, không xem nội dung diff; khoá tài khoản
thu hồi mọi phiên; mọi thao tác admin ghi audit log.

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 73 | POST | `/api/v1/teams/{teamId}/profiles` | GĐ4 | member+ | Tạo profile so sánh team |
| 74 | GET | `/api/v1/teams/{teamId}/profiles` | GĐ4 | viewer+ | Liệt kê profile team |
| 75 | PATCH | `/api/v1/teams/{teamId}/profiles/{profileId}` | GĐ4 | người tạo/team-admin | Sửa profile kèm version |
| 76 | DELETE | `/api/v1/teams/{teamId}/profiles/{profileId}` | GĐ4 | người tạo/team-admin | Xoá profile |
| 77 | GET | `/api/v1/teams/{teamId}/usage` | GĐ4 | viewer+ | Usage theo thành viên/API key/loại + cảnh báo quota |
| 78 | GET | `/api/v1/admin/usage` | GĐ4 | platform-admin | Thống kê tổng hợp, không nội dung |
| 79 | GET | `/api/v1/admin/accounts` | GĐ4 | platform-admin | Tài khoản + plan/credit (metadata) |
| 80 | PATCH | `/api/v1/admin/accounts/{accountId}/limits` | GĐ4 | platform-admin | Khoá/mở tài khoản, đặt trần credit |
| 81 | GET | `/api/v1/admin/audit-logs` | GĐ4 | platform-admin | Audit log gần nhất |

## 6. GĐ5: desktop, AI, plugin (+6, chưa triển khai)

| # | Method | Path | Giai đoạn | Vai trò | Mô tả |
|---|---|---|---|---|---|
| 82 | GET | `/api/v1/desktop/sync` | GĐ5 | user | Tải cài đặt/lịch sử mã hoá về desktop Tauri |
| 83 | PUT | `/api/v1/desktop/sync` | GĐ5 | user | Đẩy cài đặt/lịch sử mã hoá từ desktop lên |
| 84 | POST | `/api/v1/ai/summaries` | GĐ5 | user | Tạo job AI tóm tắt khác biệt (chỉ khi người dùng chủ động gửi) |
| 85 | GET | `/api/v1/ai/summaries/{jobId}` | GĐ5 | user | Lấy trạng thái/kết quả job AI tóm tắt |
| 86 | POST | `/api/v1/plugin-tokens` | GĐ5 | user | Cấp token phạm vi hẹp cho extension/plugin |
| 87 | DELETE | `/api/v1/plugin-tokens/{tokenId}` | GĐ5 | user | Thu hồi token plugin |

Job AI là tính năng tuỳ chọn có đồng ý rõ ràng: nội dung chỉ rời
máy khi người dùng bấm tạo tóm tắt và được thông báo trước. Mặc
định sản phẩm không gửi nội dung cho bất kỳ mô hình AI nào.

## 7. Tổng kết đếm endpoint

| Giai đoạn | Nhóm | Số endpoint |
|---|---|---:|
| GĐ3 (vận hành) | Health/version | 2 |
| GĐ3 | Xác thực 11 + hồ sơ/cài đặt/đồng bộ 4 + share 5 + bình luận 3 + lịch sử/thư mục 8 + billing mock 8 + dev/admin 2 | 41 |
| GĐ4 | Team 10 + grant 3 + API key/diff 5 + webhook 5 + URL/GitHub/OIDC 6 + profile/usage/admin 9 | 39 |
| GĐ5 | Đồng bộ desktop 2 + AI tóm tắt 2 + token plugin 2 | 6 |
| **Tổng** |  | **88** |

Tổng 88 khớp với bảng đánh số 1–88 ở trên (GĐ3 43 + GĐ4 39 đã triển khai, GĐ5 6 thiết kế đích) (trong đó 1 endpoint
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
