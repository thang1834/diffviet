# Glossary — Từ điển thuật ngữ DiffViet (tên tạm)

> Phiên bản khởi tạo 1.0.0. Thuật ngữ dùng thống nhất trong docs, giao diện
> tiếng Việt và code (định danh/comment tiếng Anh). Tên DiffViet là tên tạm
> chờ Walter chốt. Liên quan: [yêu cầu](requirements.md) ·
> [diff engine và thuật toán](../03-backend-data/diff-engine-and-algorithms.md) ·
> [conventions](../05-quality-process/conventions.md)

## 1. Khái niệm diff cốt lõi

| Thuật ngữ | Tiếng Anh / định danh | Nghĩa |
|---|---|---|
| So sánh / diff | diff | Đối chiếu hai phiên bản để tìm phần thêm, xoá, sửa |
| Phía trái / phía phải | left / right, original / modified | Hai bản đưa vào so sánh; quy ước trái là bản gốc, phải là bản mới, đổi chỗ được |
| Dòng thêm / xoá / sửa | added / removed / modified line | Phân loại thay đổi theo dòng |
| Hunk | hunk | Cụm dòng thay đổi liên tục kèm ngữ cảnh, đơn vị điều hướng và merge |
| Ngữ cảnh | context | Số dòng không đổi hiển thị quanh hunk |
| Side-by-side | side-by-side / split view | Hai phía đặt cạnh nhau, cuộn đồng bộ |
| Unified | unified view | Một cột duy nhất, dòng xoá/thêm xen kẽ, giống `git diff` |
| Độ chính xác | precision / granularity | Mức so sánh: theo dòng, từ hoặc ký tự |
| Refine | word/char refine | So chi tiết theo từ/ký tự bên trong cặp dòng đã đổi |
| Dòng di chuyển | moved line/block | Khối nội dung đổi vị trí thay vì bị xoá rồi thêm mới |
| Tỉ lệ giống nhau | similarity | Phần trăm nội dung giống nhau giữa hai phía |
| Patch | unified patch | File mô tả thay đổi, áp dụng được bằng `git apply` |
| Merge 2 chiều | two-way merge | Nhận thay đổi từ phía này sang phía kia từng hunk hoặc toàn bộ |
| Merge 3 chiều | three-way merge | Gộp hai bản cùng sửa từ một bản gốc (base), xử lý conflict |
| Conflict | conflict | Hai phía cùng sửa một chỗ theo cách không tự gộp được |
| Redline | redline / tracked changes | Bản tài liệu đánh dấu thêm/xoá như sửa bài, thường cho Word/PDF |

## 2. Thuật toán và tuỳ chọn so sánh

| Thuật ngữ | Tiếng Anh / định danh | Nghĩa |
|---|---|---|
| Myers | Myers algorithm | Thuật toán diff mặc định, edit script ngắn, nhanh khi hai bản gần nhau |
| Histogram | histogram diff | Neo vào dòng hiếm, hunk dễ đọc khi code refactor/di chuyển |
| Patience | patience diff | Neo vào dòng duy nhất ở cả hai phía; tuỳ chọn nâng cao |
| Ignore whitespace | ignoreWhitespace | Bỏ qua khác biệt khoảng trắng (đầu/cuối/toàn bộ tuỳ mức) |
| Ignore case | ignoreCase | Bỏ qua khác biệt hoa/thường |
| Bỏ qua dấu tiếng Việt | ignoreVietnameseDiacritics | Coi "hồ sơ" và "ho so" như giống nhau khi bật |
| Chuẩn hoá Unicode | Unicode normalization (NFC/NFD) | Đưa text về cùng dạng tổ hợp ký tự trước khi so |
| Custom ignore rule | ignore rule / regex ignore | Quy tắc chuỗi/regex bỏ qua phần nhiễu như timestamp, build number |
| Semantic diff | semantic / structural diff | So theo cấu trúc (JSON/YAML/AST) thay vì dòng text thô |
| Khoá hàng | row key | Cột định danh để khớp hàng CSV/Excel giữa hai phía |
| Profile so sánh | comparison profile | Bộ cài đặt ignore/chế độ xem/độ chính xác lưu để dùng lại |
| Syntax highlight | syntax highlighting | Tô màu cú pháp code/dữ liệu trong diff |
| Web Worker | Web Worker | Luồng nền trình duyệt chạy diff, không treo giao diện |
| WASM | WebAssembly | Lõi Rust `similar` biên dịch chạy trong trình duyệt khi benchmark cần |
| Deadline / huỷ | deadline / cancellation | Giới hạn thời gian tính diff và khả năng dừng giữa chừng |

## 3. Định dạng và file

| Thuật ngữ | Tiếng Anh / định danh | Nghĩa |
|---|---|---|
| Client-side | client-side processing | Xử lý trên máy người dùng; nội dung không gửi lên máy chủ |
| Encoding | character encoding | Bảng mã ký tự: UTF-8, UTF-16, Windows-1258… |
| Line ending | CRLF / LF | Ký tự xuống dòng Windows/Unix |
| Cell diff | cell-level diff | So Excel/CSV theo từng ô |
| Text layer | PDF text layer | Lớp text trích được trong PDF; PDF scan thường không có |
| Pixel diff | pixel diff | So ảnh theo từng điểm ảnh, cho tỉ lệ lệch và vùng lệch |
| Slider / onion / blink | wipe / onion-skin / flicker | Chế độ xem ảnh: kéo trượt, chồng mờ, nhấp nháy luân phiên |
| EXIF | EXIF metadata | Metadata ảnh (thời gian, máy, vị trí nếu có) |
| Binary | binary file | File nhị phân; so bằng hash/kích thước/hex thay vì text |
| Hash | hash | Vân tay nội dung để biết file có đổi hay không |
| PWA | Progressive Web App | Web cài được như ứng dụng, chạy offline |
| Tauri | Tauri 2 | Khung desktop dùng chung frontend web, lõi Rust native |

## 4. Chia sẻ, tài khoản và gói

| Thuật ngữ | Tiếng Anh / định danh | Nghĩa |
|---|---|---|
| Share link | share link | Liên kết chia sẻ kết quả diff cho người khác mở |
| Mã hoá phía client | client-side encryption | Mã hoá trước khi gửi; máy chủ chỉ giữ blob mã hoá |
| Fragment khoá | URL fragment key | Khoá giải mã nằm sau dấu `#` trong URL, không gửi lên máy chủ |
| Hết hạn share | share expiry | Thời điểm link ngừng mở được và blob bị xoá |
| Thu hồi link | revoke | Chủ share chủ động xoá link trước hạn |
| Guest | guest | Người dùng không tài khoản, dùng đầy đủ diff tại máy |
| Workspace | workspace / team | Không gian đội nhóm: thành viên, vai trò, share/profile chung |
| Credit API | API credit | Đơn vị tính quota API theo kích thước input (hệ số giả định — chưa chốt) |
| API key | API key | Khoá xác thực gọi API, thu hồi/tạo mới được |
| Webhook | webhook | Máy chủ gọi ngược về hệ thống khách khi job xong |
| Meter | usage metering | Giới hạn lượt dùng tính năng — DiffViet chủ đích không meter diff cốt lõi |

## 5. Quy trình và giai đoạn

| Thuật ngữ | Nghĩa |
|---|---|
| GĐ0–GĐ5 | Sáu giai đoạn của catalog 74 tính năng: nền tảng, MVP text, định dạng, tài khoản/share, team/API, desktop/mở rộng |
| P0 / P1 / P2 | Ưu tiên tính năng: bắt buộc, quan trọng, để sau (35/26/13) |
| MVP | Bản tối thiểu ra mắt: GĐ0 + GĐ1, xem [mvp-acceptance-criteria.md](mvp-acceptance-criteria.md) |
| Clean-room | Xây dựng độc lập, không copy giao diện/nội dung/code của đối thủ; chỉ học hành vi công khai và dùng thư viện permissive |
| ADR | Architecture Decision Record — hồ sơ quyết định kiến trúc trong [docs/adr](../adr/README.md) |
| Gate | Cổng quyết định cần Walter chốt: tên, giá, deploy production, xoá dữ liệu |
| Benchmark | Đo hiệu năng diff trên file mốc để chốt trần kích thước và nhu cầu WASM |
| Corpus | Bộ file mẫu có đáp án kỳ vọng dùng kiểm thử độ đúng diff |
