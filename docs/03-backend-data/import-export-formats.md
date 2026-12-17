# Định dạng nhập/xuất — DiffViet

> Nguyên tắc: mọi định dạng đều được đọc và so sánh **phía client**
> (trình duyệt/PWA, sau là Tauri desktop). Không định dạng nào phải
> tải lên máy chủ để chuyển đổi, kể cả DOCX/XLSX/PDF/ảnh — đây là
> cam kết privacy cốt lõi tại
> [ADR-0001](../adr/0001-client-side-first.md).
> Mọi giới hạn kích thước theo gói trong file này là **giả định
> chưa chốt**, chờ Walter quyết định cùng
> [pricing-and-packages](../01-product/pricing-and-packages.md).

## 1. Định dạng hỗ trợ theo giai đoạn

| Nhóm | Định dạng | Giai đoạn | Cách so sánh |
|---|---|---|---|
| Text/code | `.txt .md` và mã nguồn phổ biến, log, `.env`, `.toml`, `.ini` | GĐ1 | Diff dòng/từ/ký tự, tô sáng cú pháp |
| Dữ liệu cấu trúc | JSON, YAML, XML | GĐ2 | Semantic diff theo cây, xem [diff-engine-and-algorithms](diff-engine-and-algorithms.md) |
| Bảng | CSV, TSV | GĐ2 | Hàng/cell, khoá hàng tuỳ chọn |
| Bảng tính | XLSX, XLS, ODS | GĐ2 | Theo sheet, hàng, cell; công thức so riêng khi trích được |
| PDF | PDF có lớp text và PDF scan | GĐ2 | Diff text theo trang + diff ảnh trang |
| Ảnh | PNG, JPG, WebP, GIF (khung đầu), BMP | GĐ2 | Pixel diff, vùng lệch, slider/onion/blink |
| Văn phòng | DOCX, PPTX | GĐ2 | Đoạn/bảng/slide trích phía client |
| Thư mục | Hai thư mục hoặc hai file ZIP | GĐ2 (ZIP), GĐ5 (thư mục thật trên desktop) | Cây file, băm nội dung, mở từng cặp file khác nhau |
| Nhị phân khác | Mọi file còn lại | GĐ2 | Chỉ báo kích thước, băm, khác/giống; không diff nội dung |

Hai phía không bắt buộc cùng định dạng khi có đường chuyển đổi rõ
ràng (ví dụ PDF so với DOCX theo lớp text trích xuất, CSV so với
XLSX theo bảng). Giao diện phải ghi rõ lớp so sánh đang dùng để
người dùng không hiểu nhầm mức độ chính xác.

Định dạng cũ DOC/PPT nhị phân và HEIC nằm ngoài phạm vi ban đầu vì
parser phía client chưa đủ tin cậy; chỉ bổ sung khi có thư viện
client-side đạt yêu cầu giấy phép và bảo trì, ghi vào
[research-references](../01-product/research-references.md).

## 2. Giới hạn kích thước (giả định chưa chốt)

Giới hạn tồn tại vì RAM trình duyệt và trải nghiệm, không phải vì
chi phí máy chủ. Số dưới đây là mốc thiết kế ban đầu để benchmark,
**chưa phải giới hạn gói chính thức**:

| Nhóm | Mốc thiết kế ban đầu mỗi phía | Hành vi khi vượt |
|---|---|---|
| Text/code | 10 MB hoặc ~200.000 dòng | Cảnh báo, diff thô theo dòng; gợi ý desktop |
| JSON/YAML/XML | 10 MB, trần node hiển thị riêng | Thống kê đầy đủ, cây render ảo hoá |
| CSV/TSV | 20 MB, đọc theo chunk | Lọc hàng đổi, phân trang hiển thị |
| Excel/ODS | 10 MB | Chọn sheet để so, không nạp mọi sheet cùng lúc |
| PDF | 25 MB, xử lý từng trang | So theo khoảng trang người dùng chọn |
| Ảnh | 25 MB, cạnh dài tối đa theo bộ nhớ canvas | Thu nhỏ để tính tỉ lệ, diff tile khi cần |
| DOCX/PPTX | 10 MB | Trích text/cấu trúc; ảnh nhúng so riêng nếu chọn |
| ZIP | 50 MB, trần số mục và tổng giải nén | Chặn zip bomb, xem mục 5 |

Nếu sau này chia giới hạn theo gói miễn phí/trả phí, nguyên tắc là
không khoá tính năng diff text cốt lõi theo lượt dùng; giới hạn
nằm ở kích thước, định dạng nặng, lịch sử và chia sẻ. Quyết định
cuối cùng thuộc Walter, ghi tại
[ADR-0007](../adr/0007-file-limits-heavy-formats.md).

## 3. Mã hoá ký tự và cuối dòng

- Tự nhận diện UTF-8 (có/không BOM), UTF-16 LE/BE (theo BOM và
  heuristic), Windows-1258 cho văn bản tiếng Việt cũ, và một số
  bảng mã Latin phổ biến. Người dùng đổi được bảng mã thủ công khi
  nhận diện sai; giao diện hiển thị bảng mã đang dùng cho từng
  phía.
- Nội dung sau khi đọc được chuẩn hoá về NFC để so sánh; bản gốc
  giữ nguyên cho hiển thị và xuất file. Khác biệt NFC/NFD không bị
  báo là khác nội dung trừ khi người dùng tắt chuẩn hoá.
- CRLF, LF và CR được nhận diện; tuỳ chọn bỏ qua khác biệt cuối
  dòng mặc định bật, nhưng thống kê vẫn cho biết hai phía dùng kiểu
  cuối dòng nào.
- File chứa byte NUL hoặc tỉ lệ ký tự điều khiển cao được coi là
  nhị phân: không ép diff text, chuyển sang chế độ băm/kích thước.
- Tên file và nội dung cell/đoạn trích luôn được escape khi render
  và khi xuất HTML, chống XSS qua file diff.

## 4. Xuất kết quả

| Định dạng xuất | Nội dung | Giai đoạn |
|---|---|---|
| Unified patch (`.patch`/`.diff`) | Áp dụng được bằng công cụ patch/git apply cho diff text | GĐ1 |
| HTML tự chứa | Một file HTML duy nhất, không gọi mạng, nội dung đã escape | GĐ1 |
| Markdown | Tóm tắt thay đổi + khối diff, dán vào issue/tài liệu | GĐ1 |
| PDF báo cáo | Bản in của kết quả diff, có thống kê và dấu thời gian | GĐ2 |
| JSON delta | Delta cấu trúc cho JSON/YAML, kèm tuỳ chọn đã dùng | GĐ2 |
| PNG ảnh diff | Ảnh highlight vùng lệch kèm tỉ lệ pixel khác | GĐ2 |
| Excel/CSV báo cáo | Danh sách hàng/cell thay đổi cho diff bảng | GĐ2 |
| File kết quả merge | Nội dung sau khi chấp nhận/từ chối từng thay đổi | GĐ1 (text), mở rộng theo định dạng |

Xuất file luôn tạo tại máy người dùng và tải xuống trực tiếp;
không qua máy chủ. Báo cáo xuất ra ghi rõ tuỳ chọn ignore đã áp
dụng để người nhận hiểu vì sao một số khác biệt không xuất hiện.

Chia sẻ bằng liên kết (GĐ3) không phải "xuất file": nội dung được
mã hoá phía client trước khi gửi blob lên máy chủ, khoá nằm trong
fragment URL, liên kết có thời hạn hết hạn. Chi tiết tại
[ADR-0005](../adr/0005-share-link-encryption-expiry.md) và
[api-specification](api-specification.md).

## 5. An toàn khi đọc file không tin cậy

- Parser chạy trong Web Worker, có trần kích thước đầu vào, trần
  giải nén cho định dạng nén (XLSX/DOCX/PPTX/ZIP đều là ZIP) và
  deadline; file vượt trần bị từ chối bằng lỗi rõ ràng.
- Không thực thi macro, script hay nội dung nhúng trong file; liên
  kết ngoài trong tài liệu không tự động tải.
- PDF có mật khẩu: hỏi mật khẩu tại máy, giải mã phía client,
  không gửi mật khẩu đi đâu; sai mật khẩu báo lỗi, không thử lại
  vô hạn.
- Ảnh và PDF render qua canvas; metadata EXIF chỉ hiển thị khi
  người dùng mở mục metadata, và bị loại khỏi ảnh diff xuất ra trừ
  khi người dùng chọn giữ.

Quy tắc bảo mật đầy đủ ở
[security-rules](../04-security-privacy/security-rules.md).

## 6. Thư viện phía client và giấy phép

Chỉ dùng thư viện giấy phép permissive; trước khi thêm dependency
thật phải đọc lại LICENSE của đúng phiên bản sẽ pin, giữ
attribution/NOTICE theo yêu cầu. Không lấy mã nguồn GPL/AGPL và
không dùng tính năng thương mại của bản Pro của bất kỳ thư viện
nào.

| Thư viện | Vai trò | Giấy phép | Lưu ý vận hành |
|---|---|---|---|
| jsdiff (npm `diff`) | Diff text dòng/từ/ký tự, tạo patch | BSD-3-Clause | Chạy trong Worker; không có histogram/patience |
| Rust `similar` (WASM/native) | Engine nâng cao, file lớn | Apache-2.0 | Chỉ khi benchmark kích hoạt, xem [ADR-0003](../adr/0003-diff-engine-worker-wasm.md) |
| pixelmatch | So pixel ảnh | ISC | Ứng viên nghiên cứu; GĐ2 tự viết thuật toán tương đương (threshold + anti-alias) trong format-core |
| pdf.js (`pdfjs-dist`) | Render và trích text PDF | Apache-2.0 | Ứng viên nghiên cứu; tự viết trích text/ToUnicode + ảnh nhúng + primitive vector (Bézier/clipping/transform/màu/text) vẽ lại canvas theo trang (#32); pdf.js chỉ cần nếu muốn render đầy đủ |
| PapaParse | Đọc CSV/TSV theo chunk | MIT | Ứng viên nghiên cứu; GĐ2 tự viết parser RFC 4180 |
| SheetJS CE | Đọc XLSX/XLS/ODS | Apache-2.0 (bản CE) | Ứng viên nghiên cứu; GĐ2 tự viết parser XLSX/ODS (ZIP+XML) và XLS (OLE2/BIFF8) để tránh phụ thuộc CDN/license |
| jsondiffpatch | Delta JSON theo đường dẫn | MIT | Ứng viên nghiên cứu; GĐ2 tự viết semantic diff theo path |
| CodeMirror 6 merge | Editor sửa trực tiếp hai phía | MIT | Đã tích hợp lazy-load (#19, chunk 96.846 B gzip); quyết định ở [ADR-0004](../adr/0004-editor-codemirror-vs-monaco.md) |

**Quyết định triển khai GĐ2 (17/12/2026):** không thêm dependency
parser nào; `packages/format-core` tự viết toàn bộ (ZIP, XML, CSV,
YAML subset, XLSX/ODS/XLS, DOCX/PPTX, PDF text/ảnh nhúng, pixel diff,
EXIF, hash, báo cáo) để giữ bundle nhẹ (tổng JS gzip gồm lazy chunk
205 KB / trần 250 KB), tránh rủi ro CDN/license và kiểm chứng được
bằng unit test + fixture. Cập nhật #32 (2026-12-17): PDF vector đã
parse primitive (đường/chữ nhật/Bézier c-v-y giữ điểm điều khiển,
clipping cơ bản W/W* + q/Q, transform cm, màu gray/RGB/CMYK, dash,
text định vị) và vẽ lại canvas theo trang với slider chồng lớp +
diff primitive từng trang; fixture tự sinh
`packages/format-core/fixtures/vector-{left,right}.pdf`. Giới hạn
còn lại trung thực: chưa shading/trong suốt ExtGState/soft mask,
chưa đệ quy Form XObject (Do), chưa object stream/xref stream, clip
lồng nhau thay thế thay vì giao, font canvas thay bằng sans-serif hệ
thống và độ rộng glyph xấp xỉ, MediaBox kế thừa từ Pages node chưa
đọc (fallback 612×792), PDF mã hoá bị từ chối. YAML anchor/alias bị
từ chối rõ ràng, ô ngày Excel hiện số serial. Danh sách ứng viên
phía trên giữ làm tham chiếu nếu sau này cần nâng cấp (ví dụ pdf.js
cho render đầy đủ).
