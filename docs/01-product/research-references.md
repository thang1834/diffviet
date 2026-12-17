# Tham khảo nghiên cứu — repo, thư viện và clean-room

> Nghiên cứu ngày **2026-12-17**. Chỉ nghiên cứu để chọn dependency và học
> pattern; **không copy code** của sản phẩm đối thủ (clean-room). Số sao là
> xấp xỉ tại thời điểm kiểm chứng qua trang GitHub/nguồn tổng hợp ghi ngày
> trong tháng 12/2026; không kiểm được ghi "chưa kiểm chứng". License ghi
> theo SPDX khi xác định được — trước khi thêm dependency thật vẫn phải đọc
> lại file LICENSE của đúng version sẽ pin, kèm NOTICE/attribution. Đây
> không phải tư vấn pháp lý.
> Liên quan: [phân tích đối thủ](competitor-analysis.md) ·
> [diff engine và thuật toán](../03-backend-data/diff-engine-and-algorithms.md) ·
> [định dạng nhập/xuất](../03-backend-data/import-export-formats.md) ·
> [ADR-0003](../adr/0003-diff-engine-worker-wasm.md) ·
> [ADR-0004](../adr/0004-editor-codemirror-vs-monaco.md)

## 1. Nguyên tắc clean-room

- DiffViet là sản phẩm độc lập: giao diện, nội dung, tên gọi tự thiết kế;
  không sao chép bố cục/màu sắc/câu chữ của Diffchecker hay đối thủ nào.
- Chỉ dùng trực tiếp thư viện có license permissive (MIT, BSD-3-Clause, ISC,
  Apache-2.0) và giữ copyright + license text; Apache-2.0 thêm NOTICE và
  đánh dấu file đã sửa nếu có sửa.
- Repo GPL/AGPL chỉ **học hành vi/UX** (quan sát tính năng công khai), không
  lấy code, không dịch code sang ngôn ngữ khác, không copy thuật toán đặc
  thù từ mã nguồn của chúng.
- Repo **không có license** = all rights reserved theo mặc định: bỏ qua, dù
  code trông tiện.
- Tính năng Pro/enterprise của thư viện hai tầng (ví dụ SheetJS Pro) không
  được dùng; kiểm tra từng tính năng thuộc bản nào trước khi dựa vào.

## 2. Thuật toán diff text

| Repo | Sao ≈ | License | Vai trò |
|---|---|---|---|
| [kpdecker/jsdiff](https://github.com/kpdecker/jsdiff) (npm `diff`) | ~9,2k; push 2026-12-15; v9.0.0 | BSD-3-Clause | **Dùng trực tiếp** giai đoạn đầu: diffLines/Words/Chars/Json, createPatch/applyPatch, chạy trong Web Worker. Không có patience/histogram; file rất lớn cần tự đặt trần + deadline |
| [mitsuhiko/similar](https://github.com/mitsuhiko/similar) | ~1,36k; crate 3.2.1 | Apache-2.0 | **Dùng trực tiếp khi benchmark chứng minh cần**: Rust zero-dependency, Myers heuristic/raw, Patience, Histogram deadline-aware, Hunt, LCS, unified diff, 3-way merge; biên dịch WASM cho web, dùng lại native cho Tauri/server |
| [google/diff-match-patch](https://github.com/google/diff-match-patch) | ~8,1k; **archived 2024-08-05** | Apache-2.0 | **Tránh bản gốc** (hết bảo trì); chỉ học pattern semantic cleanup/patch fuzzy |
| [dmsnell/diff-match-patch](https://github.com/dmsnell/diff-match-patch) | ~73 | Apache-2.0 | Dùng có điều kiện nếu cần DMP cho word/char văn xuôi; cộng đồng nhỏ nên pin version + test kỹ |
| [sergi/go-diff](https://github.com/sergi/go-diff) | ~2,1k | MIT | Học pattern nếu sau này có backend Go; không liên quan stack hiện tại |
| [Wilfred/difftastic](https://github.com/Wilfred/difftastic) | ~26,4k; 0.72.0 | MIT (parser vendored kiểm từng thư mục) | **Học pattern** structural diff theo AST (tree-sitter), fallback line diff; tính năng semantic code để giai đoạn sau, tốn RAM |
| [afnanenayet/diffsitter](https://github.com/afnanenayet/diffsitter) | ~2,4k | MIT | Học pattern AST diff gọn; tự nhận WIP, không làm dependency lõi |

Lựa chọn thuật toán: **Myers heuristic** mặc định cho text thường;
**Histogram** cho code (neo dòng hiếm, hunk dễ đọc khi refactor/di chuyển);
Patience là tuỳ chọn nâng cao; word/char refine chỉ trong hunk đã đổi và có
trần kích thước. Chi tiết ngưỡng và benchmark:
[diff-engine-and-algorithms.md](../03-backend-data/diff-engine-and-algorithms.md).

## 3. Hiển thị diff trên web

| Repo | Sao ≈ | License | Vai trò |
|---|---|---|---|
| [codemirror/merge](https://github.com/codemirror/merge) (`@codemirror/merge`) | repo con nhỏ, hệ CodeMirror 6 lớn | MIT | **Ứng viên chính cho chế độ sửa trực tiếp**: MergeView split + unified, accept/reject từng chunk, modular, bundle nhỏ, hợp Nuxt/Vue; lazy-load |
| [microsoft/monaco-editor](https://github.com/microsoft/monaco-editor) | ~47,1k; 0.58.0 | MIT | Ứng viên thay thế: DiffEditor mạnh, `maxComputationTime` mặc định 5.000 ms, `maxFileSize` 50 MB; nhưng bundle rất nặng, hại tốc độ trang SEO |
| [rtfpessoa/diff2html](https://github.com/rtfpessoa/diff2html) | ~3,4k | MIT | Xuất/chia sẻ HTML tĩnh từ unified diff; bắt buộc sanitize/escape (XSS từ nội dung user) |
| [otakustay/react-diff-view](https://github.com/otakustay/react-diff-view) | ~1,0k | MIT | Chỉ liên quan nếu chọn React — DiffViet dùng Vue nên không dùng |
| `react-diff-viewer` gốc | chưa kiểm chứng | MIT | **Tránh**: kẹt React 15/16, release cuối 2020 |

Quyết định editor là [ADR-0004](../adr/0004-editor-codemirror-vs-monaco.md).
View xem diff tĩnh tự render hunk bằng component Vue + virtual scroll (fold
unchanged, nhảy thay đổi, word highlight, a11y, theme) — không có thư viện
diff-view Vue nào đáng tin hơn cách tự render từ output jsdiff/`similar`.

## 4. Ảnh, PDF, Excel, CSV, JSON

| Repo | Sao ≈ | License | Vai trò |
|---|---|---|---|
| [mapbox/pixelmatch](https://github.com/mapbox/pixelmatch) | ~7,0k; 8.0.0 | ISC | **Dùng trực tiếp** diff ảnh: chống false-positive anti-aliasing, perceptual color; bắt buộc cùng kích thước nên tự resize/pad/align; UX slider/onion/blink tự làm quanh nó |
| [rsmbl/Resemble.js](https://github.com/rsmbl/Resemble.js) | ~4,6k | MIT | Dự phòng/học pattern; ít bảo trì hơn pixelmatch |
| [dmtrKovalenko/odiff](https://github.com/dmtrKovalenko/odiff) | ~3,3k | MIT | Học pattern + ứng viên Tauri/CLI/server (native Zig/SIMD), không nhúng web được |
| [mozilla/pdf.js](https://github.com/mozilla/pdf.js) (`pdfjs-dist`) | ~54,3k | Apache-2.0 | **Dùng trực tiếp**: render trang ra canvas (→ pixelmatch theo trang) + trích text theo vị trí (→ text diff), worker riêng. PDF scan không có text layer → chỉ diff ảnh trang/OCR ngoài phạm vi đầu |
| [SheetJS/sheetjs](https://github.com/SheetJS/sheetjs) (CE) | ~36,3k mirror | Apache-2.0 (CE); Pro thương mại | **Dùng có điều kiện**: đọc xlsx/xls/ods/csv, diff theo sheet/cell. Bắt buộc lấy tarball từ CDN chính thức + pin + ghi nguồn; không cài `xlsx` từ npm (bản cũ, thiếu vá bảo mật); không dùng tính năng Pro |
| [exceljs/exceljs](https://github.com/exceljs/exceljs) | ~15,5k; 4.4.0 (2023) | MIT | Dự phòng nếu cần style/formula xlsx; rủi ro bảo trì + advisory chưa vá, phải audit |
| [mholt/PapaParse](https://github.com/mholt/PapaParse) | ~13,6k | MIT | **Dùng trực tiếp** CSV/TSV: auto-detect delimiter, quote/line-break, stream + Web Worker |
| [benjamine/jsondiffpatch](https://github.com/benjamine/jsondiffpatch) | ~5,4k | MIT | **Dùng trực tiếp** JSON: delta theo path, array move detection; HTML formatter phải escape; file lớn cần trần node + virtual render |

**Tránh PyMuPDF/MuPDF** (AGPL-3.0-or-commercial) cho mọi hướng xử lý PDF.

## 5. App diff hoàn chỉnh — chỉ học kiến trúc/UX

| Repo | License | Bài học | Cảnh báo |
|---|---|---|---|
| Meld — <https://gitlab.gnome.org/GNOME/meld> | **GPL-2.0-or-later** | UX 2/3-way merge, diff thư mục, đồng bộ scroll, sửa trực tiếp | Không copy code |
| [KDE/kdiff3](https://github.com/KDE/kdiff3) | **GPL-2.0-or-later** | Merge 3 chiều tự động, giải quyết conflict từng hunk | Không lấy code |
| [WinMerge/winmerge](https://github.com/WinMerge/winmerge) | **GPL-2.0** | Folder compare + filter, plugin, patch, image diff | Không lấy code; cũng là đối thủ desktop |
| [dandavison/delta](https://github.com/dandavison/delta) | MIT | Trình bày word-level highlight, side-by-side + wrap, điều hướng n/N | Là pager, không phải engine |
| [so-fancy/diff-so-fancy](https://github.com/so-fancy/diff-so-fancy) | MIT | Unified diff "human-readable" | Không làm dependency |
| text-compare (JamesClayPatton) | **AGPL-3.0** | Định vị privacy client-side của đối thủ trực tiếp | Không lấy code; AGPL kéo nghĩa vụ công bố source khi chạy dịch vụ mạng |
| OmniDiff (ivankovic/omnidiff) | **AGPL-3.0-only** + commercial | Ví dụ bẫy license ở structural diff | Tránh làm dependency; difftastic (MIT) là đường an toàn |

## 6. Bảng license — tránh / cẩn thận

| Nhóm | Ví dụ | Hệ quả thực tế |
|---|---|---|
| GPL-2.0(-or-later) | Meld, KDiff3, WinMerge | Copy/link code vào sản phẩm phân phối → mở source toàn bộ theo GPL. Chỉ học UX/hành vi |
| AGPL-3.0 | text-compare, OmniDiff, PyMuPDF/MuPDF | Chạy dịch vụ mạng cũng kích hoạt nghĩa vụ công bố source. Tránh làm dependency |
| Không license | Nhiều repo "diffchecker clone" nhỏ | All rights reserved mặc định. Bỏ qua |
| Enterprise/Pro upsell | SheetJS Pro, tính năng trả phí đối thủ | Bản CE permissive dùng được; tính năng Pro không được lấy |
| Permissive nhưng điều kiện vận hành | SheetJS CE (CDN riêng), google/diff-match-patch (archive), ExcelJS (ngừng release), difftastic vendored parsers | Pin version, giữ LICENSE/NOTICE, audit advisory, ghi nguồn tải; kiểm license dependency con |
| Permissive an toàn | jsdiff, similar, Monaco, CodeMirror, pixelmatch, pdf.js, PapaParse, jsondiffpatch, delta, difftastic | Dùng trực tiếp cho cả thương mại; giữ copyright + license text |

## 7. Hệ quả cho stack DiffViet

- **GĐ0–GĐ2 (web client-side):** Nuxt 4 + Nuxt UI v4 prerender/SEO + PWA;
  jsdiff trong Web Worker; tự render hunk bằng Vue; CodeMirror merge
  lazy-load cho sửa trực tiếp (chờ ADR-0004); pixelmatch cho ảnh;
  pdfjs-dist cho PDF; PapaParse cho CSV; SheetJS CE từ CDN chính thức cho
  Excel; jsondiffpatch cho JSON. DOCX/PPTX trích xuất client-side bằng
  parser chạy trong worker (lựa chọn thư viện cụ thể chốt khi code GĐ2,
  phải qua kiểm tra license như trên).
- **Khi benchmark chứng minh cần:** lõi Rust bọc `similar` biên dịch WASM
  chạy trong Worker, jsdiff làm fallback; cùng lõi dùng cho Tauri GĐ5 và
  backend GĐ3+ nếu cần diff phía máy chủ cho API.
- **Giới hạn file lớn:** worker có deadline + huỷ + tiến trình; cắt
  prefix/suffix chung; hash dòng; trần theo tầng kích thước; virtual
  scroll; ảnh downscale/tile; PDF theo trang; CSV/Excel stream/chunk.
  Số cụ thể chốt bằng benchmark, ghi vào
  [nonfunctional-requirements.md](../05-quality-process/nonfunctional-requirements.md)
  và [ADR-0007](../adr/0007-file-limits-heavy-formats.md).
- **Bảo mật render:** mọi nội dung user phải escape; parser PDF/Excel chạy
  trong worker với trần kích thước/giải nén (zip bomb trong xlsx). Xem
  [security-rules.md](../04-security-privacy/security-rules.md).
