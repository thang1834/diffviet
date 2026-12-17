# Catalog Tính Năng DiffViet

Nguồn duy nhất để tạo issue và GitHub Project. Đánh số ổn định 1–74, không
trùng, không thiếu; tính năng mới thêm số tiếp theo, không đánh số lại.
Ưu tiên: P0 bắt buộc cho giai đoạn dùng được, P1 cần cho vận hành/trải
nghiệm tốt, P2 tăng trưởng/tối ưu. Cột Bề mặt cho biết tính năng sống ở
đâu (Web/PWA/API/Desktop/CLI/Extension/Repo). Luồng người dùng:
[user-flows.md](user-flows.md). Yêu cầu chi tiết:
[requirements.md](requirements.md). Tên DiffViet là tên tạm chờ Walter
chốt (xem [brd.md](brd.md)); đổi tên sau này bằng một lượt thay thế.

## Phân giai đoạn

| Giai đoạn | Trọng tâm | Số tính năng | P0/P1/P2 |
|---|---|---:|---|
| GĐ0 | Nền tảng web: khung Nuxt, design system, trang công cụ SEO, PWA/offline, analytics không nội dung, CI | 10 | 7/2/1 |
| GĐ1 | MVP diff text/code đầy đủ, không meter tính năng cốt lõi, không tài khoản | 16 | 12/3/1 |
| GĐ2 | Định dạng và file: dữ liệu có cấu trúc, bảng tính, tài liệu, ảnh, thư mục — vẫn 100% client-side | 14 | 6/6/2 |
| GĐ3 | Tài khoản, chia sẻ mã hoá, lịch sử đồng bộ và gói Pro — backend đầu tiên | 12 | 7/4/1 |
| GĐ4 | Pro/team/API: workspace, API công khai, merge 3-way, tích hợp | 12 | 3/6/3 |
| GĐ5 | Desktop Tauri offline, CLI, AI và mở rộng nền tảng | 10 | 0/5/5 |
| **Tổng** | | **74** | **35/26/13** |

MVP dùng được = GĐ0 + GĐ1 (diff text/code đầy đủ, không backend, không
tài khoản); GĐ2 mở rộng định dạng vẫn 100% client-side. Backend chỉ xuất
hiện ở GĐ3 cho tài khoản/share/billing — xem
[api-specification.md](../03-backend-data/api-specification.md).

## GĐ0 (10 tính năng)

| # | Tính năng | Nhóm | Bề mặt | Ưu tiên | Mô tả ngắn |
|---|---|---|---|---|---|
| 1 | Khung Nuxt 4 + Nuxt UI v4, prerender trang công cụ cho SEO | Nền tảng | Web | P0 | Trang công cụ/nội dung render sẵn, editor là client island chạy trên trình duyệt |
| 2 | Design system, dark mode và khung i18n tiếng Việt/tiếng Anh | Giao diện | Web | P0 | Token màu/chữ dùng chung, chuỗi người dùng tiếng Việt trước, định danh tiếng Anh |
| 3 | Trang đích công cụ theo cặp định dạng kèm nội dung hướng dẫn SEO | Tăng trưởng | Web | P0 | Mỗi cặp định dạng một trang đích, dùng ngay không tường đăng nhập |
| 4 | PWA cài đặt được và dùng offline phần lõi diff | Nền tảng | Web/PWA | P0 | Cài như app, mất mạng vẫn so sánh text/file đã nạp được |
| 5 | Web Worker tính diff có huỷ và báo tiến trình, không treo giao diện | Lõi diff | Web | P0 | Mọi phép diff nặng chạy ngoài main thread, huỷ được giữa chừng |
| 6 | CSP chặt, analytics không chứa nội dung và chỉ thị privacy rõ ràng | Bảo mật | Web | P0 | Không script bên thứ ba đọc nội dung editor; trang ghi rõ dữ liệu không rời máy |
| 7 | CI kiểm link tài liệu, dry-run catalog và kiểm thử khung | Vận hành | Repo | P0 | check_links 0 link hỏng và catalog đủ 74 tính năng mới xanh |
| 8 | Corpus file mẫu và benchmark hồi quy cho diff engine | Chất lượng | Repo | P1 | File mẫu text/code/JSON/CSV/ảnh/PDF kèm ngưỡng thời gian hồi quy |
| 9 | Trang giới thiệu, privacy và điều khoản khung chờ chốt pháp lý | Sản phẩm | Web | P1 | Nội dung khung trung thực về xử lý client-side, chưa phải văn bản pháp lý cuối |
| 10 | Ngân sách hiệu năng bundle và tốc độ tải trang công cụ | Chất lượng | Web | P2 | Đo bundle editor, đặt trần để trang SEO tải nhanh trên mobile |

## GĐ1 (16 tính năng)

| # | Tính năng | Nhóm | Bề mặt | Ưu tiên | Mô tả ngắn |
|---|---|---|---|---|---|
| 11 | Dán text hai phía và so sánh ngay, không cần tài khoản | Lõi diff | Web | P0 | Mở trang là dùng, kết quả hiện tại chỗ, không gửi dữ liệu lên máy chủ |
| 12 | Kéo-thả và mở file text/code cho hai phía | Nhập liệu | Web | P0 | Nhận file từ máy, tự nhận diện loại file và mã hoá ký tự cơ bản |
| 13 | Chế độ side-by-side cuộn đồng bộ và unified | Hiển thị | Web | P0 | Hai cách xem chính, chuyển qua lại không tính diff lại |
| 14 | Độ chính xác theo dòng, từ và ký tự chuyển không cần so lại | Lõi diff | Web | P0 | Refine word/char chỉ trong hunk đã đổi, có trần kích thước |
| 15 | Ignore whitespace, ignore case và bỏ qua dòng trống | Lõi diff | Web | P0 | Tuỳ chọn chuẩn của diff text, áp dụng ngay khi bật/tắt |
| 16 | Ignore dấu tiếng Việt và chuẩn hoá Unicode NFC/NFD | Lõi diff | Web | P0 | So văn bản có dấu/không dấu, tránh báo khác do dạng tổ hợp ký tự |
| 17 | Custom ignore rules bằng regex (timestamp, build number, session ID) | Lõi diff | Web | P1 | Người dùng khai mẫu bỏ qua, có kiểm tra regex an toàn và giới hạn thời gian |
| 18 | Syntax highlight cho ngôn ngữ và định dạng phổ biến | Hiển thị | Web | P0 | Code, JSON, YAML, SQL, log… tô màu nhẹ, không nạp grammar thừa |
| 19 | Sửa trực tiếp hai phía, diff tự tính lại (editor merge) | Editor | Web | P0 | Gõ là diff cập nhật, dùng component editor nhẹ nạp lười (lazy-load) |
| 20 | Merge từng thay đổi: chấp nhận hoặc từ chối từng hunk | Editor | Web | P0 | Mũi tên/nút theo hunk và chấp nhận tất cả, có hoàn tác |
| 21 | Ẩn/fold dòng không đổi, ngữ cảnh quanh thay đổi và line-wrap | Hiển thị | Web | P0 | File dài vẫn đọc được, mở rộng vùng ẩn theo nhu cầu |
| 22 | Điều hướng thay đổi trước/sau, phím tắt và thống kê thêm/xoá | Hiển thị | Web | P0 | Nhảy tới thay đổi bằng phím, thấy tổng số dòng thêm/xoá/sửa |
| 23 | Copy và tải kết quả: unified patch, HTML và text | Xuất kết quả | Web | P0 | Patch áp được bằng git apply, HTML tự chứa đã escape nội dung |
| 24 | Lịch sử diff cục bộ trên thiết bị và xoá lịch sử | Cá nhân | Web | P1 | Lưu IndexedDB trên máy người dùng, xoá từng mục hoặc toàn bộ |
| 25 | Profile cài đặt so sánh lưu cục bộ | Cá nhân | Web | P1 | Lưu bộ tuỳ chọn ignore/độ chính xác/hiển thị để dùng lại |
| 26 | Chia sẻ diff nhỏ qua URL fragment nén, không qua máy chủ | Chia sẻ | Web | P2 | Nội dung nằm ở fragment trình duyệt không gửi lên server, cảnh báo giới hạn độ dài |

## GĐ2 (14 tính năng)

| # | Tính năng | Nhóm | Bề mặt | Ưu tiên | Mô tả ngắn |
|---|---|---|---|---|---|
| 27 | JSON semantic diff: sắp xếp key, bỏ qua thứ tự key | Dữ liệu | Web | P0 | So theo cấu trúc/path, highlight added/removed/changed trên cây |
| 28 | YAML và XML semantic diff theo cấu trúc | Dữ liệu | Web | P1 | Chuẩn hoá trước khi so, báo khác theo đường dẫn nút |
| 29 | CSV/TSV diff theo hàng và ô, chọn khoá hàng | Bảng tính | Web | P0 | Không diff text thô; nhận diện hàng thêm/xoá/sửa theo khoá |
| 30 | Excel XLSX/XLS/ODS diff theo sheet và ô ngay trên trình duyệt | Bảng tính | Web | P0 | Parse client-side trong worker, lọc chỉ ô thay đổi, không upload |
| 31 | PDF diff text theo trang ngay trên trình duyệt | Tài liệu | Web | P0 | Trích text theo vị trí từng trang rồi diff, không upload |
| 32 | PDF diff ảnh trang với slider và overlay | Tài liệu | Web | P1 | Render trang ra canvas, so pixel từng trang cho PDF scan/hình |
| 33 | Word DOCX diff nội dung và định dạng cơ bản client-side | Tài liệu | Web | P0 | Giải nén/parse tại trình duyệt — điểm khác biệt privacy so với đối thủ upload để convert |
| 34 | PowerPoint PPTX diff text theo slide client-side | Tài liệu | Web | P2 | Trích text từng slide, báo slide thêm/xoá/sửa |
| 35 | Ảnh diff pixel: slider, fade, blink, overlay và phần trăm lệch | Ảnh | Web | P0 | Chống false-positive anti-aliasing, xuất ảnh diff PNG |
| 36 | Ảnh: căn chỉnh/resize/pad, vùng lệch theo cụm và so EXIF | Ảnh | Web | P1 | Xử lý ảnh khác kích thước, liệt kê vùng thay đổi và metadata |
| 37 | Thư mục và file zip diff cây file kèm hash nội dung | Thư mục | Web | P1 | So cấu trúc thư mục, file chỉ ở một phía và file khác nội dung |
| 38 | Nhận diện mã hoá UTF-8/UTF-16/Windows-1258 và chuẩn hoá CRLF/LF | Nhập liệu | Web | P1 | File Windows/Việt Nam cũ đọc đúng, tuỳ chọn bỏ qua khác line ending |
| 39 | File lớn theo tầng: cảnh báo, chỉ line diff và fold mạnh | Hiệu năng | Web | P1 | Trần kích thước/dòng theo tầng, gợi ý desktop khi vượt ngưỡng web |
| 40 | Xuất báo cáo PDF/HTML tự chứa cho mọi định dạng | Xuất kết quả | Web | P2 | Báo cáo chia sẻ được mà không cần máy chủ lưu nội dung |

## GĐ3 (12 tính năng)

| # | Tính năng | Nhóm | Bề mặt | Ưu tiên | Mô tả ngắn |
|---|---|---|---|---|---|
| 41 | Backend Rust Axum + PostgreSQL modular monolith, health/version | Nền tảng | API | P0 | Chỉ phục vụ tài khoản/share/billing, lõi diff vẫn ở client |
| 42 | Đăng ký/đăng nhập email, xác thực và đặt lại mật khẩu | Tài khoản | Web/API | P0 | Tài khoản chỉ cần cho lưu/chia sẻ/nâng cấp, không chặn diff miễn phí |
| 43 | Đăng nhập OAuth Google và GitHub | Tài khoản | Web/API | P1 | Giảm ma sát đăng ký cho người dùng dev và văn phòng |
| 44 | Hồ sơ người dùng và cài đặt đồng bộ | Tài khoản | Web/API | P1 | Cài đặt diff theo tài khoản, dùng chung đa thiết bị |
| 45 | Share link mã hoá phía client, khoá trong URL fragment, hết hạn mặc định | Chia sẻ | Web/API | P0 | Máy chủ chỉ giữ blob mã hoá, không đọc được nội dung diff |
| 46 | Share link: mật khẩu, giới hạn lượt xem, thu hồi và gia hạn | Chia sẻ | Web/API | P1 | Chủ link kiểm soát vòng đời, hết hạn là xoá blob |
| 47 | Lịch sử diff lưu trữ mã hoá và thư mục diff đã lưu | Cá nhân | Web/API | P0 | Lưu để mở lại, nội dung mã hoá phía client trước khi gửi |
| 48 | Đồng bộ lịch sử và cài đặt đa thiết bị | Cá nhân | Web/API | P1 | Mở cùng diff trên máy khác sau đăng nhập |
| 49 | Gói Pro và thanh toán thuê bao (nhà cung cấp chưa chốt) | Thương mại | Web/API | P0 | Giá/giới hạn là giả định chờ Walter chốt, xem pricing-and-packages |
| 50 | Quản lý gói: nâng/hạ/huỷ gói, biên nhận và lịch sử thanh toán | Thương mại | Web/API | P0 | Người dùng tự quản lý thuê bao, không khoá dữ liệu khi hạ gói |
| 51 | Quota, rate-limit và chống lạm dụng share/API, token entropy cao | Bảo mật | API | P0 | Chống spam lưu trữ, brute-force token và lạm dụng chi phí |
| 52 | Bình luận inline theo dòng trên share link | Chia sẻ | Web/API | P2 | Trao đổi ngay trên diff đã chia sẻ, quyền theo chủ link |

## GĐ4 (12 tính năng)

| # | Tính năng | Nhóm | Bề mặt | Ưu tiên | Mô tả ngắn |
|---|---|---|---|---|---|
| 53 | Workspace team, thành viên và vai trò quản trị | Team | Web/API | P0 | Team nhẹ, không đa tenant phức tạp từ đầu |
| 54 | Quyền xem/sửa/bình luận share link trong team | Team | Web/API | P1 | Chia sẻ nội bộ theo vai trò, thu hồi quyền được |
| 55 | API key và API diff công khai cho text/JSON | API | API | P0 | Quota theo gói (giả định chưa chốt), tài liệu và ví dụ gọi |
| 56 | API diff tài liệu, ảnh và Excel theo quota/credit | API | API | P1 | Định dạng nặng qua API có giới hạn kích thước rõ ràng |
| 57 | Webhook sự kiện share và API | API | API | P2 | Thông báo khi share hết hạn, quota sắp chạm ngưỡng |
| 58 | Merge 3-way trên web (base, ours, theirs) | Editor | Web | P1 | Giải quyết xung đột từng hunk, xuất kết quả merge |
| 59 | Tích hợp GitHub: so file/commit/pull request | Tích hợp | Web/API | P1 | Dán link GitHub, nạp hai phía để diff tại client khi có thể |
| 60 | So sánh file từ URL công khai với chống SSRF | Tích hợp | Web/API | P2 | Chỉ URL công khai, giới hạn kích thước và thời gian tải |
| 61 | SSO SAML/OIDC cho team | Team | Web/API | P2 | Đăng nhập doanh nghiệp, kích hoạt khi có khách team thật |
| 62 | Quản trị nền tảng: quota, lạm dụng, khoá tài khoản và audit log | Quản trị | Web/API | P0 | Vận hành an toàn mà không đọc nội dung diff của người dùng |
| 63 | Profile so sánh dùng chung team và chính sách ignore chung | Team | Web/API | P1 | Chuẩn hoá cách so sánh trong tổ chức |
| 64 | Báo cáo sử dụng team/API và cảnh báo quota | Team | Web/API | P1 | Thấy mức dùng theo thành viên/API key, cảnh báo trước khi chạm trần |

## GĐ5 (10 tính năng)

| # | Tính năng | Nhóm | Bề mặt | Ưu tiên | Mô tả ngắn |
|---|---|---|---|---|---|
| 65 | Desktop Tauri Windows/macOS/Linux offline dùng chung web và diff core | Desktop | Desktop | P1 | File không rời máy, cùng giao diện và engine với web |
| 66 | Desktop diff thư mục đệ quy và đồng bộ thư mục hai phía | Desktop | Desktop | P1 | So cây thư mục lớn, sao chép phần khác có xác nhận |
| 67 | Desktop file rất lớn stream/mmap và merge 3-way | Desktop | Desktop | P1 | Vượt trần trình duyệt cho log/dump dữ liệu lớn |
| 68 | Rust similar WASM core thay jsdiff khi benchmark đạt ngưỡng | Lõi diff | Web/Desktop | P1 | Histogram/patience + deadline thật, jsdiff làm fallback |
| 69 | AI tóm tắt khác biệt dạng opt-in kèm cảnh báo privacy | AI | Web/API | P2 | Chỉ gửi nội dung khi người dùng đồng ý rõ ràng từng lần |
| 70 | Extension trình duyệt so text đang chọn và nội dung trang | Tích hợp | Extension | P2 | Chọn hai đoạn text trên web rồi diff ngay |
| 71 | CLI diffviet cho terminal và CI | Desktop | CLI | P1 | Diff file/thư mục, mã thoát theo khác biệt cho pipeline |
| 72 | Tích hợp IDE (VS Code) mở diff trong editor | Tích hợp | Extension | P2 | Đưa kết quả diff vào quy trình code hằng ngày |
| 73 | Đa ngôn ngữ mở rộng ngoài tiếng Việt/tiếng Anh | Giao diện | Web | P2 | Thêm ngôn ngữ theo nhu cầu thị trường đã chốt |
| 74 | Mobile PWA nâng cao: nhận file chia sẻ từ app khác | Giao diện | PWA | P2 | Share target và mở file từ ứng dụng khác trên điện thoại |
