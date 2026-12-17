# ADR-0003: Diff Engine — jsdiff Trong Worker Trước, WASM Khi Benchmark Cần

- Trạng thái: Đề xuất
- Ngày: 2026-12-17

## Bối cảnh

Diff text là lõi sản phẩm: phải đúng, nhanh với file lớn, không treo giao
diện, và cho hunk dễ đọc khi code di chuyển/refactor. Thư viện jsdiff
(BSD-3-Clause) trưởng thành, chạy tốt trong Web Worker, nhưng chỉ có Myers
cơ bản, không histogram/patience, không deadline/huỷ giữa chừng. Crate Rust
`similar` (Apache-2.0) có Myers heuristic, Patience, Histogram, deadline
fallback và dùng lại được cho desktop/server, đổi lại thêm pipeline WASM,
bundle vài trăm KB và debug khó hơn.

## Quyết định

- GĐ1 dùng jsdiff trong Web Worker, tự bọc thêm: cắt prefix/suffix chung,
  hash dòng, trần dòng dài, word/char refine chỉ trong hunk, deadline ở
  tầng điều phối (huỷ worker và báo chế độ thống kê thô khi quá hạn).
- Giao diện engine ổn định ngay từ đầu: đầu vào hai phía + tuỳ chọn
  (thuật toán, ignore whitespace/case/dấu tiếng Việt/custom rule), đầu ra
  danh sách hunk + thống kê; UI không phụ thuộc thư viện cụ thể.
- Ngưỡng xét chuyển sang Rust `similar` WASM, đo trên máy tham chiếu tầm
  trung với corpus benchmark cố định:
  - file 5 MB / 100.000 dòng sửa ~5% vượt 2 s bền vững, hoặc
  - file 1 MB / 30.000 dòng vượt 500 ms bền vững, hoặc
  - nhu cầu histogram/deadline thật trở thành yêu cầu sản phẩm đã duyệt
    mà jsdiff không đáp ứng được.
- Khi chuyển, giữ jsdiff làm fallback khi WASM không tải được; cùng core
  Rust dùng cho Tauri GĐ5 và API GĐ4 nếu cần.

## Hệ quả

- Ra MVP nhanh, ít rủi ro hạ tầng; quyết định WASM dựa trên số đo thay vì
  cảm tính, tránh over-engineer sớm.
- Phải đầu tư corpus benchmark và property test ngay từ GĐ1, nếu không
  ngưỡng chuyển chỉ là khẩu hiệu.
- Hai engine cùng tồn tại một thời gian khi chuyển đổi: test phải chạy trên
  cả hai và kết quả hunk có thể khác nhau giữa thuật toán, cần ghi rõ
  thuật toán đang dùng trên giao diện.

## Phương án đã xét

- WASM ngay từ đầu: khác biệt hoá sớm nhưng chậm MVP, thêm rủi ro build/
  debug trước khi biết người dùng cần file lớn tới đâu.
- Tự viết thuật toán diff từ đầu: kiểm soát tuyệt đối nhưng dễ sai ở trường
  hợp biên, tốn công kiểm chứng mà thư viện permissive đã làm tốt.
- Dùng diff-match-patch gốc: đã archive, hết bảo trì; fork còn sống nhưng
  cộng đồng nhỏ, chỉ hợp word/char văn xuôi.
