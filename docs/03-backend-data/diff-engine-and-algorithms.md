# Diff engine và thuật toán — DiffViet

> Phạm vi: lõi so sánh chạy phía client (Web Worker trên web, native
> trong Tauri ở GĐ5). Tài liệu này chốt hành vi thuật toán và trần
> hiệu năng; định dạng file vào/ra ở
> [import-export-formats](import-export-formats.md), kiến trúc tổng
> thể ở [architecture](architecture.md).

## 1. Mô hình so sánh chung

Mọi định dạng đều được parser chuyển thành một trong bốn cấu trúc
so sánh được, rồi engine xử lý theo cấu trúc đó:

| Cấu trúc | Định dạng | Đơn vị so sánh |
|---|---|---|
| Dòng text | text, code, log, Markdown, cấu hình | Dòng, tinh chỉnh theo từ/ký tự trong hunk |
| Cây | JSON, YAML, XML | Node theo đường dẫn (path) |
| Bảng | CSV, TSV, Excel | Hàng theo khoá, cell theo cột |
| Pixel | Ảnh, trang PDF render | Pixel, gom thành vùng lệch |

Kết quả trả về là danh sách hunk có cấu trúc (loại thay đổi, vị trí
hai phía, nội dung từng phía, thống kê cộng/trừ), không phải HTML.
Giao diện tự render và luôn escape nội dung người dùng.

## 2. Thuật toán diff dòng

Ba thuật toán được hỗ trợ theo lộ trình; mặc định chọn theo loại
nội dung, người dùng đổi được trong tuỳ chọn nâng cao:

- **Myers (heuristic)** — mặc định cho text thường và văn xuôi.
  Cho edit script ngắn, nhanh khi hai bản gần nhau (chi phí tỉ lệ
  với độ lớn hai phía nhân số lần sửa). Điểm yếu: có thể neo vào
  dòng trùng lặp vô nghĩa như dòng trống hay dấu đóng ngoặc, khiến
  hunk khó đọc khi code di chuyển vị trí.
- **Histogram** — mặc định đề xuất cho code khi engine WASM sẵn
  sàng. Neo vào các dòng hiếm (không cần duy nhất) nên hunk khớp
  cách người đọc hiểu refactor/di chuyển hàm; suy biến mượt trên
  file nhiều dòng lặp. Đây là thuật toán Git dùng cho merge hiện
  đại.
- **Patience** — tuỳ chọn nâng cao. Neo vào dòng duy nhất ở cả hai
  phía; đẹp khi có dòng neo rõ, vô ích khi file toàn dòng lặp
  (dữ liệu cấu hình, bảng kê) nên luôn có fallback sang Myers hoặc
  histogram khi số dòng neo quá ít.

Giai đoạn jsdiff (GĐ1) chỉ có Myers; histogram/patience đến cùng
Rust `similar` WASM khi ngưỡng kích hoạt ở mục 8 đạt. Giao diện
không hứa thuật toán chưa có trong bản phát hành tương ứng.

Trước khi chạy thuật toán, engine luôn:

1. Cắt tiền tố và hậu tố chung của hai phía.
2. Băm từng dòng để so sánh nhanh và phát hiện dòng di chuyển.
3. Đánh dấu dòng quá dài bất thường (minified, base64, JSON một
   dòng) để không diff theo dòng một cách vô nghĩa; các dòng này
   được so theo ký tự có trần hoặc báo "dòng quá dài" kèm thống kê.

## 3. Độ mịn: dòng, từ, ký tự

- **Theo dòng** là lớp chính, luôn chạy.
- **Theo từ** chỉ tinh chỉnh bên trong các cặp dòng đã đổi thuộc
  cùng hunk, để tô sáng phần chữ thật sự khác.
- **Theo ký tự** dùng khi người dùng chọn độ chính xác cao hoặc khi
  dòng ngắn; không bao giờ chạy ký tự trên toàn file.

Trần tinh chỉnh (giả định ban đầu, chốt bằng benchmark): bỏ qua
tinh chỉnh từ/ký tự khi một dòng dài hơn khoảng 2.000 ký tự, khi
hunk chứa quá nhiều dòng đổi liên tiếp, hoặc khi tổng ký tự phải
tinh chỉnh vượt ngân sách của một lượt diff. Khi bỏ qua, giao diện
ghi rõ "chỉ so theo dòng do nội dung lớn" thay vì im lặng cho kết
quả kém mịn.

Tách từ phải tôn trọng tiếng Việt: từ được tách theo khoảng trắng
và dấu câu, giữ nguyên dấu thanh trong token; không tách rời dấu
kết hợp (combining mark) khỏi ký tự gốc khi diff theo ký tự.

## 4. Tuỳ chọn bỏ qua (ignore)

Các tuỳ chọn áp dụng ở bước chuẩn hoá trước khi so, nhưng hiển thị
vẫn giữ nguyên văn gốc hai phía:

| Tuỳ chọn | Hành vi |
|---|---|
| Bỏ qua khoảng trắng | Coi chuỗi khoảng trắng/tab liên tiếp là một; tuỳ chọn con: bỏ qua khoảng trắng đầu/cuối dòng, bỏ qua dòng trống |
| Bỏ qua hoa/thường | So sánh không phân biệt chữ hoa/thường, gồm chữ Việt có dấu (ví dụ "Đ" và "đ") |
| Bỏ qua dấu tiếng Việt | Chuẩn hoá bỏ dấu thanh và dấu phụ khi so sánh: "hợp đồng" khớp "hop dong". Chỉ ảnh hưởng so sánh, không sửa nội dung hiển thị |
| Chuẩn hoá Unicode | Đưa cả hai phía về cùng dạng NFC trước khi so, để văn bản NFC và NFD của cùng một chữ không bị báo khác. Mặc định bật |
| Bỏ qua cuối dòng | CRLF và LF coi như nhau khi so; vẫn báo thống kê nếu hai phía khác kiểu cuối dòng |
| Regex tuỳ chỉnh | Danh sách mẫu người dùng tự định nghĩa (dấu thời gian, mã phiên, số build…); phần khớp mẫu bị thay bằng placeholder khi so |

Quy tắc an toàn cho regex tuỳ chỉnh:

- Mẫu do người dùng nhập được kiểm tra cú pháp trước khi chạy; mẫu
  lỗi báo rõ vị trí lỗi, không làm hỏng lượt diff.
- Regex chạy trong worker với deadline riêng; mẫu gây quay lui
  thảm hoạ (catastrophic backtracking) bị huỷ và báo lỗi thay vì
  treo tab.
- Giới hạn số mẫu và độ dài mẫu theo gói là **giả định chưa chốt**,
  xem [pricing-and-packages](../01-product/pricing-and-packages.md).

Bỏ qua dấu tiếng Việt là tính năng phân biệt của DiffViet: hồ sơ,
hợp đồng và biểu mẫu Việt Nam thường tồn tại song song bản có dấu
đầy đủ và bản gõ không dấu hoặc lỗi dấu; người dùng cần thấy khác
biệt nội dung thật, không bị ngập trong khác biệt dấu. Chuẩn hoá
NFC/NFD xử lý trường hợp ngược lại: cùng một chữ nhưng mã hoá
Unicode khác nhau do nguồn soạn thảo khác nhau.

## 5. Semantic diff cho JSON/YAML/XML

So theo cấu trúc thay vì theo dòng chữ:

- Parse thành cây; so node theo đường dẫn. Thứ tự khoá trong object
  không tạo khác biệt; đổi thứ tự phần tử mảng có tuỳ chọn coi là
  di chuyển hay thay đổi.
- Báo cáo theo loại: thêm, xoá, đổi giá trị, đổi kiểu dữ liệu
  (ví dụ số `1` thành chuỗi `"1"` là thay đổi thật, không bỏ qua).
- YAML: neo (anchor/alias) được giải quyết trước khi so; comment
  trong YAML mặc định bỏ qua khi so semantic, có tuỳ chọn so cả
  comment theo dòng nếu người dùng cần.
- XML: so theo phần tử và thuộc tính; thứ tự thuộc tính không tạo
  khác biệt; khoảng trắng giữa các thẻ theo tuỳ chọn bỏ qua.
- Khi một phía không parse được, engine báo lỗi vị trí parse và đề
  nghị chuyển sang diff text thường, không tự đoán cấu trúc.
- JSON lớn: trần số node hiển thị và render cây theo virtual
  scroll; phần vượt trần vẫn được đếm thống kê đầy đủ.

Thư viện nền cho JSON là jsondiffpatch (MIT) ở giai đoạn đầu; YAML
và XML dùng parser phía client rồi đưa về cùng mô hình cây nội bộ
để một bộ render dùng chung. Chi tiết thư viện và giấy phép ở
[import-export-formats](import-export-formats.md).

## 6. Bảng, ảnh và văn phòng (tóm tắt thuật toán)

- **CSV/Excel:** so theo hàng với khoá hàng tuỳ chọn (một hoặc
  nhiều cột); hàng không có khoá thì khớp theo thứ tự. Cell so theo
  giá trị đã chuẩn hoá (số, ngày, chuỗi); công thức Excel so riêng
  với giá trị tính được khi parser trích được cả hai.
- **Ảnh:** so pixel bằng pixelmatch, có ngưỡng dung sai màu và bỏ
  qua nhiễu khử răng cưa; kết quả gồm tỉ lệ pixel lệch và các vùng
  lệch gom cụm. Hai ảnh khác kích thước được căn chỉnh/pad theo
  tuỳ chọn trước khi so, ghi rõ cách căn đã dùng.
- **PDF:** hai lớp độc lập — diff text trích theo trang và diff ảnh
  trang render. PDF scan không có lớp text thì chỉ diff ảnh trang;
  OCR nằm ngoài phạm vi các giai đoạn đầu.
- **Word/PowerPoint:** trích cấu trúc đoạn/bảng/slide phía client
  rồi diff theo đoạn và cell; thay đổi định dạng thuần tuý (font,
  cỡ chữ) tách thành nhóm báo cáo riêng khi parser trích được.

## 7. Trần hiệu năng, deadline và huỷ

Nguyên tắc: không lượt diff nào được treo giao diện hay ăn hết bộ
nhớ tab mà không báo trước.

- Mọi lượt diff chạy trong Web Worker với **deadline** và khả năng
  **huỷ** khi người dùng sửa nội dung, đổi tuỳ chọn hoặc bấm dừng.
  Kết quả của lượt đã huỷ không được ghi đè kết quả mới hơn (kiểm
  tra theo mã lượt chạy).
- Trần theo tầng kích thước (giả định ban đầu, chốt bằng benchmark
  và theo gói chưa chốt): nội dung nhỏ diff đầy đủ kèm tinh chỉnh
  từ/ký tự; nội dung trung bình chỉ diff dòng và gấp mạnh phần
  không đổi; nội dung rất lớn cảnh báo trước, chỉ cho thống kê và
  hunk thô hoặc đề nghị dùng desktop Tauri (GĐ5).
- Render dùng virtual scroll, gấp phần không đổi mặc định, mục lục
  thay đổi để nhảy nhanh khi số hunk lớn.
- Ảnh rất lớn: tính tỉ lệ lệch trên bản thu nhỏ trước, diff đầy đủ
  theo tile khi cần. PDF xử lý từng trang, không nạp mọi trang
  cùng lúc. CSV/Excel đọc theo chunk và lọc chỉ hàng đổi khi hiển
  thị.
- Khi vượt trần cứng, engine trả lỗi có mã rõ ràng (xem
  [api-error-codes](api-error-codes.md) cho quy ước mã lỗi dùng
  chung) kèm gợi ý hành động, không trả kết quả một phần gây hiểu
  nhầm là đầy đủ.

## 8. Lộ trình engine: jsdiff trước, Rust similar WASM sau

| Tiêu chí | jsdiff trong Worker (GĐ1) | Rust `similar` WASM |
|---|---|---|
| Thuật toán | Myers | Myers, histogram, patience, Hunt, LCS |
| Deadline/huỷ giữa chừng | Tự đặt trần, huỷ ở mức lượt chạy | Deadline-aware, fallback thuật toán |
| Kích thước bundle | Nhẹ | Thêm vài trăm KB WASM |
| Dùng chung desktop | Không | Cùng crate với Tauri native |
| Giấy phép | BSD-3-Clause | Apache-2.0 |

Ngưỡng kích hoạt chuyển WASM ghi tại
[ADR-0003](../adr/0003-diff-engine-worker-wasm.md): benchmark trên
corpus chuẩn cho thấy jsdiff vượt ngưỡng thời gian ở cỡ file mục
tiêu, hoặc nhu cầu histogram/file lớn trở thành yêu cầu thật của
người dùng, hoặc desktop GĐ5 cần một engine thống nhất. Trước khi
đạt ngưỡng, không thêm pipeline WASM chỉ vì "sau này sẽ cần".

## 9. Benchmark và kiểm chứng

- Corpus chuẩn gồm: code refactor di chuyển hàm, log dài, JSON/YAML
  cấu hình lớn, văn xuôi tiếng Việt có dấu/không dấu, bảng kê CSV,
  file minified một dòng, hai file gần như không liên quan (trường
  hợp xấu nhất của Myers).
- Mỗi lần đổi engine hoặc thuật toán mặc định phải chạy lại corpus,
  ghi thời gian và bộ nhớ trên máy tầm trung, so với mốc trước;
  hồi quy hiệu năng đáng kể phải có giải thích trong PR.
- Tính đúng đắn kiểm bằng test thuộc tính: áp dụng edit script lên
  phía trái phải tái tạo đúng phía phải (sau chuẩn hoá ignore đã
  chọn); các trường hợp dấu tiếng Việt NFC/NFD có bộ test riêng.
- Kế hoạch kiểm thử đầy đủ ở
  [test-plan](../05-quality-process/test-plan.md) và
  [test-cases](../05-quality-process/test-cases.md); ngưỡng trải
  nghiệm ở
  [nonfunctional-requirements](../05-quality-process/nonfunctional-requirements.md).
