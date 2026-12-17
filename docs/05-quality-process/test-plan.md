# Kế Hoạch Kiểm Thử — DiffViet

> Phạm vi: catalog 74 tính năng (GĐ0 1–10, GĐ1 11–26, GĐ2 27–40, GĐ3 41–52,
> GĐ4 53–64, GĐ5 65–74), API tổng 65 endpoint từ GĐ3. Ngưỡng hiệu năng là
> mục tiêu giả định trong [yêu cầu phi chức năng](nonfunctional-requirements.md),
> phải benchmark lại khi có code thật. Test case chi tiết:
> [test-cases.md](test-cases.md).

## 1. Chiến lược

Diff tool sai một dòng là mất niềm tin, và rò nội dung người dùng là mất sản
phẩm. Ba trụ kiểm thử theo thứ tự ưu tiên:

1. **Đúng đắn của diff**: kết quả áp patch phải tái tạo đúng bản đích; ignore
   option không được nuốt thay đổi thật.
2. **Privacy kiểm chứng được**: luồng diff thường gửi 0 byte nội dung lên
   mạng; analytics/log không chứa nội dung hay tên file.
3. **Không treo, không vỡ**: file lớn/hỏng/độc hại bị chặn có kiểm soát,
   giao diện luôn huỷ được và báo rõ bằng tiếng Việt.

Clean-room: test viết từ đặc tả hành vi của DiffViet và tính chất toán học
của diff (round-trip, đối xứng), không sao chép test/fixture của sản phẩm
đối thủ hay repo GPL/AGPL.

## 2. Cấp độ kiểm thử

| Cấp | Phạm vi | Công cụ hướng tới |
|---|---|---|
| Unit | Thuật toán diff, chuẩn hoá tiếng Việt, ignore rule, parse từng định dạng, mã hoá share | Vitest (TS), cargo test (Rust core từ khi có) |
| Property-based / fuzz | Sinh cặp text ngẫu nhiên, kiểm round-trip patch, không crash, không treo quá deadline | fast-check hoặc tương đương; cargo fuzz cho Rust core |
| Component | Pane diff, fold, điều hướng thay đổi, trạng thái rỗng/lỗi/file lớn | Vitest + Vue Test Utils |
| E2E | Luồng dán–so–merge–xuất, kéo-thả file, share link, offline PWA | Playwright trên bản prerender thật |
| Network/privacy | Chặn và ghi mọi request khi diff từng định dạng; khẳng định không có nội dung | Playwright request interception + kiểm tra payload |
| Benchmark hồi quy | Corpus file lớn theo mục 5, so baseline mỗi PR chạm engine | Script benchmark trong CI, lưu lịch sử kết quả |
| Bảo mật | XSS qua nội dung diff/tên file/cell, zip bomb, file parser độc hại | Bộ payload cố định + [kế hoạch kiểm thử bảo mật](../04-security-privacy/security-testing-plan.md) |
| Thủ công | Trình duyệt thật (gồm Cốc Cốc), máy yếu, mobile, screen reader, dark mode | Checklist nghiệm thu theo giai đoạn |

## 3. Corpus file mẫu

Corpus nằm trong repo kiểm thử, sinh tự động phần lớn để tránh đưa dữ liệu
thật của người dùng vào repo. Không dùng hợp đồng/hồ sơ thật làm fixture.

- **Text/code**: hợp đồng mẫu tự soạn, code nhiều ngôn ngữ, log có timestamp,
  file minified một dòng rất dài, dòng trống/`}` lặp nhiều, hai bản giống hệt,
  hai bản không dòng nào chung, chỉ đổi thứ tự đoạn (moved block).
- **Tiếng Việt**: có dấu đầy đủ; cùng nội dung bỏ dấu; trộn có dấu/không dấu;
  cùng một đoạn ở dạng NFC và NFD; dấu thanh đặt khác vị trí (hoà/hòa);
  chữ đ/Đ, ơ/ư, viết hoa có dấu; văn bản gõ kiểu Telex/VNI chưa chuyển;
  encoding UTF-8, UTF-8 BOM, UTF-16 LE/BE, Windows-1258; CRLF/LF/CR trộn.
- **Dữ liệu**: JSON lồng sâu, mảng object đổi thứ tự, số nguyên/số thực/ký
  hiệu khoa học; YAML anchor/alias; CSV dấu phẩy/chấm phẩy/tab, quote chứa
  xuống dòng, hàng trùng khoá; XML đổi thứ tự thuộc tính.
- **File nặng**: XLSX nhiều sheet/công thức/cell rỗng, ODS, DOCX có bảng và
  ảnh nhúng, PPTX, PDF có text layer nhiều cột, PDF scan không text layer,
  PDF có mật khẩu, ảnh PNG/JPG/WebP khác kích thước, ảnh chụp màn hình lệch
  1 pixel, thư mục cây sâu có file nhị phân (GĐ5).
- **File hỏng/độc hại**: file cắt cụt, sai đuôi, zip bomb trong XLSX/DOCX,
  PDF khai báo trang khổng lồ, ảnh header khai kích thước phi lý, JSON lồng
  sâu gây tràn stack, regex ignore rule gây backtracking thảm hoạ (ReDoS).
- **Kích thước**: thang 10 KB / 100 KB / 1 MB / 5 MB / 20 MB cho text; thang
  tương đương cho JSON/CSV/Excel/PDF/ảnh theo trần ở
  [ADR-0007](../adr/0007-file-limits-heavy-formats.md).

## 4. Fuzz diff engine

- Sinh ngẫu nhiên cặp chuỗi từ bảng chữ cái nhỏ (nhiều dòng trùng) và từ
  corpus tiếng Việt; tính chất bắt buộc: `applyPatch(a, diff(a,b)) == b`,
  diff(a,a) rỗng, số dòng thêm/xoá khớp thống kê hiển thị, không vượt
  deadline đã đặt, không cấp phát bộ nhớ vô hạn.
- Fuzz riêng từng ignore option (whitespace, case, dấu tiếng Việt, custom
  regex) và tổ hợp của chúng: bật ignore không bao giờ làm mất thay đổi
  ngoài phạm vi ignore đã khai.
- Fuzz parser định dạng (JSON/YAML/CSV/XLSX/PDF/ảnh) bằng đột biến byte từ
  file mẫu hợp lệ: parser phải trả lỗi có kiểm soát, không crash tab/worker.
- Seed fuzz gây lỗi được lưu thành test hồi quy cố định kèm mô tả; không xoá
  seed cũ khi sửa lỗi.

## 5. Benchmark hồi quy file lớn

- Bộ benchmark cố định chạy trong CI khi PR chạm diff engine, parser hoặc
  render: mỗi kịch bản ở mục 3 (thang kích thước) đo thời gian diff, thời
  gian render hunk đầu, bộ nhớ đỉnh của worker.
- Baseline lưu theo commit; lệch chậm hơn > 20% hoặc vượt ngưỡng giả định ở
  [yêu cầu phi chức năng](nonfunctional-requirements.md) thì CI cảnh báo và
  PR phải giải trình hoặc tối ưu trước khi merge.
- Ngưỡng xét chuyển jsdiff → Rust `similar` WASM: file 5 MB/100.000 dòng
  vượt 2 s bền vững trên máy tham chiếu, hoặc nhu cầu histogram/deadline thật
  không đáp ứng được — quyết định theo [ADR-0003](../adr/0003-diff-engine-worker-wasm.md),
  không chuyển theo cảm tính.
- Benchmark chạy trên máy CI có thể nhiễu: dùng trung vị nhiều lần chạy,
  tách benchmark "cổng merge" (nhỏ, ổn định) khỏi benchmark "đêm" (đầy đủ).

## 6. Kiểm chứng privacy "0 byte tải lên"

Đây là kiểm thử cổng phát hành, không phải kiểm thử tuỳ chọn.

- E2E chặn toàn bộ request sau khi trang tải xong, rồi thực hiện diff từng
  định dạng (text, JSON, CSV, Excel, PDF, DOCX, ảnh): khẳng định không có
  request nào mang nội dung, tên file hay hash nội dung; tốt nhất là không
  có request phát sinh nào ngoài analytics đã khai.
- Kiểm tra payload analytics theo danh mục cho phép ở
  [sự kiện đo lường](../06-operations-customers/analytics-events.md): chèn
  chuỗi đánh dấu duy nhất vào nội dung diff và tên file, khẳng định chuỗi
  không xuất hiện trong bất kỳ request/log nào.
- Kiểm tra không script bên thứ ba nào tải trên trang công cụ ngoài danh
  sách đã duyệt; CSP chặn kết nối lạ và test phải bắt được khi CSP bị nới.
- Share link GĐ3: kiểm chứng server chỉ nhận ciphertext, khoá chỉ nằm ở
  fragment (fragment không gửi lên server), link hết hạn trả lỗi đúng và
  dữ liệu bị xoá thật — theo [ADR-0005](../adr/0005-share-link-encryption-expiry.md).
- Kết quả kiểm chứng privacy ghi vào ghi chú mỗi phát hành; hỏng một mục là
  chặn phát hành.

## 7. XSS và nội dung không tin cậy

- Mọi bề mặt render nội dung người dùng đều có test payload: text diff,
  tên file, cell Excel/CSV, text trích từ PDF/DOCX, metadata ảnh, tiêu đề
  share, comment (GĐ3+), xuất HTML/PDF/Markdown.
- Payload gồm thẻ script, thuộc tính sự kiện, `javascript:` URL, SVG độc,
  markdown chèn HTML, ký tự điều khiển/bidi đảo chiều hiển thị.
- Xuất HTML tĩnh phải escape toàn bộ; mở file xuất ra không chạy script.
  Chi tiết đe doạ: [quy tắc bảo mật](../04-security-privacy/security-rules.md).

## 8. Cổng theo giai đoạn

| Giai đoạn | Cổng kiểm thử tối thiểu |
|---|---|
| GĐ0 (1–10) | CI xanh: lint, type-check, unit, kiểm link docs, ngân sách bundle trang công cụ, kiểm chứng privacy khung |
| GĐ1 (11–26) | Corpus text/tiếng Việt đầy đủ, fuzz round-trip, benchmark 5 MB, E2E dán–so–merge–xuất, offline PWA |
| GĐ2 (27–40) | Corpus từng định dạng mới, fuzz parser, zip bomb/ReDoS, privacy 0 byte cho mọi định dạng, XSS xuất HTML |
| GĐ3 (41–52) | Test API GĐ3 (43 endpoint gồm health/version; DB thật qua CI PostgreSQL), share mã hoá/hết hạn/xoá thật, quota và chống lạm dụng, billing mock khung |
| GĐ4 (53–64) | Phân quyền team/API key, rate-limit, webhook ký và retry, 3-way merge conflict |
| GĐ5 (65–74) | Tauri đa nền tảng, diff thư mục/file rất lớn, cập nhật ứng dụng và quay lui, offline tuyệt đối |

## 9. Hồi quy, flake và nghiệm thu

- Lỗi thật nào cũng thành test hồi quy trước hoặc cùng PR sửa lỗi; ghi mã
  test case TC-… tương ứng trong [test-cases.md](test-cases.md).
- Test flake bị cách ly có thời hạn kèm issue, không tắt lặng lẽ; test
  benchmark nhiễu xử lý theo mục 5, không nới ngưỡng để cho xanh.
- Nghiệm thu thủ công mỗi giai đoạn theo
  [tiêu chí nghiệm thu MVP](../01-product/mvp-acceptance-criteria.md) trên
  trình duyệt thật và máy yếu; ghi rõ phần chưa kiểm chứng được.
