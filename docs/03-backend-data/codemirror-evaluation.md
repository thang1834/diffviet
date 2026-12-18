# Đánh Giá CodeMirror 6 Cho Editor Sửa Trực Tiếp (#19)

- Ngày đo: 2026-12-17
- Trạng thái: đánh giá bằng số để chốt ADR-0004; đã tích hợp ở mảng
  WEB (#19) theo kịch bản A, rồi **gỡ bỏ 2026-12-18** theo quyết định
  của Walter (ô nhập thường là editor duy nhất; chunk lazy ~304 KB /
  gzip ~97 KB không còn trong bundle). File giữ làm bằng chứng quyết định.
- Liên quan: [ADR-0004](../adr/0004-editor-codemirror-vs-monaco.md),
  ngân sách bundle trong
  [yêu cầu phi chức năng](../05-quality-process/nonfunctional-requirements.md)
  (JS ban đầu trang công cụ ≤ 250 KB gzip; editor nạp lazy, không nằm trong
  bundle đầu).

## Cách đo

Đo ngoài repo (thư mục tạm, không cài vào `apps/web`): `npm install`
`@codemirror/merge@6.13.0`, `@codemirror/view@6.44.3`,
`@codemirror/state@6.7.6`, `@codemirror/commands@6.11.2`,
`@codemirror/language@6.13.1`, `@codemirror/lang-javascript@6.2.5`, rồi
bundle từng kịch bản bằng esbuild (`--bundle --minify --format=esm`) và nén
`gzip -9`. Đây là kích thước chunk lazy tối thiểu thực tế khi người dùng bật
chế độ sửa, chưa tính code Vue bọc editor (ước lượng vài KB).

| Kịch bản | Nội dung | Raw | Gzip |
| --- | --- | ---: | ---: |
| A. Merge hai phía | `MergeView` + `lineNumbers` + history + default/history keymap + line wrapping | 305.439 B | **98.967 B ≈ 96,6 KiB** |
| B. A + ngôn ngữ JS | thêm `@codemirror/lang-javascript` | 426.377 B | 143.037 B ≈ 139,7 KiB |
| C. Unified merge | `unifiedMergeView` thay `MergeView`, còn lại như A | 304.231 B | 98.891 B ≈ 96,6 KiB |
| D. Editor một phía | `EditorView` + lineNumbers/history/keymap/wrapping, không merge | 281.917 B | 91.127 B ≈ 89,0 KiB |

Nhận xét từ số đo:

- Phần merge chỉ chênh ~7,6 KiB gzip so với editor một phía (A so với D):
  chi phí chính là `view` + `state`, không phải tính năng merge.
- Mỗi gói ngôn ngữ nạp thêm đáng kể: riêng JavaScript +~43 KiB gzip.
  Ngôn ngữ phải nạp lazy theo định dạng người dùng chọn, không bundle sẵn
  một bộ ngôn ngữ.
- Đối chiếu nguồn ngoài (bundlephobia, truy cập 2026-12-17):
  `@codemirror/merge@6.13.0` toàn bộ dependency ≈ 94.548 B gzip — khớp với
  phép đo A/C ở trên. `monaco-editor@0.58.0` có chunk chính ≈ 1.093.371 B
  gzip (chưa tính worker ngôn ngữ) — nặng hơn CodeMirror merge khoảng
  **11 lần**, xác nhận nhận định định tính trong ADR-0004.

## So với hiện tại và ngân sách

- Editor hiện tại là `<textarea>` thuần trong `DiffTool.vue`/`MergeTool.vue`:
  0 B bundle thêm, nhưng không có số dòng đồng bộ, không highlight, không
  accept/reject từng chunk, sửa hai phía phải tính diff lại toàn bộ.
- `node scripts/bundle-report.mjs` trên bản build hiện có (2026-12-17):
  tổng JS gzip 256,3 KB trên 68 file (đã gồm lazy chunk) so với ngân sách
  250 KB cho JS **ban đầu**; script cảnh báo tổng vượt ngân sách, cần kiểm
  tra phần nạp đầu khi phát hành. Dù vậy, ngân sách chỉ ràng buộc bundle
  đầu: CodeMirror nạp lazy khi bật chế độ sửa thì không cộng vào 250 KB
  này, nhưng cộng ~97 KiB gzip vào tổng tải của người dùng thực sự sửa —
  tương đương ~39% ngân sách đầu, tải một lần rồi cache theo chunk.
- Trên 4G chậm (~1,6 Mbps hiệu dụng), 97 KiB gzip ≈ 0,5 giây tải thêm khi
  bật sửa lần đầu; chấp nhận được cho một hành động chủ động của người
  dùng, không chấp nhận được nếu nằm trong bundle đầu của trang SEO.

## Kết luận

**Nên tích hợp CodeMirror 6, nhưng chưa ngay trong đợt này** — số liệu
ủng hộ ADR-0004 (merge đầy đủ chỉ ~97 KiB gzip lazy, Monaco nặng hơn ~11
lần), song điều kiện tiên quyết chưa đủ:

1. Chỉ tích hợp khi chế độ sửa trực tiếp được duyệt làm tính năng (hiện
   textarea + diff một lượt vẫn đáp ứng luồng chính); tích hợp sớm là thêm
   ~97 KiB và bề mặt kiểm thử cho tính năng chưa chốt.
2. Bắt buộc nạp lazy bằng dynamic import khi người dùng bật sửa; chunk
   editor không được xuất hiện trong bundle đầu — kiểm chứng bằng
   `bundle-report` trước/sau và giữ cảnh báo tổng JS trong tầm kiểm soát.
3. Bắt đầu với kịch bản A/C (không gói ngôn ngữ); ngôn ngữ nạp lazy từng
   gói theo định dạng, mỗi gói phải qua cùng phép đo này (JS +43 KiB là
   mốc tham chiếu).
4. Trước khi chốt cuối, benchmark còn thiếu trong ADR-0004 vẫn phải làm:
   thời gian mở editor trên máy yếu/mobile, độ mượt gõ + diff lại với file
   1 MB, chất lượng merge từng chunk, khả năng tiếp cận bàn phím. Số
   bundle ở đây chỉ trả lời một trong năm tiêu chí đó.
5. Diff engine vẫn là module riêng trong worker như ADR-0004 đã chốt;
   editor chỉ hiển thị/nhận thao tác merge, không tự tính diff lệch với
   chế độ xem tĩnh.

Khi các điều kiện trên thỏa, chi phí bundle không còn là lý do trì hoãn:
97 KiB gzip lazy cho merge hai phía là rẻ so với giá trị sửa trực tiếp, và
rẻ hơn Monaco một bậc độ lớn.

## Trạng thái triển khai (#19, 2026-12-17)

Đã tích hợp kịch bản A (MergeView hai phía, không gói ngôn ngữ):

- `DiffTool.vue` có toggle "Ô nhập thường / Editor sửa trực tiếp
  (CodeMirror)"; mặc định vẫn textarea (0 B). Component
  `CodeMirrorMerge.vue` nạp qua `LazyCodeMirrorMerge` và CodeMirror
  chỉ vào qua dynamic `import()` trong component, nên chunk editor
  không nằm trong bundle đầu. Khi chunk đang tải hoặc tải lỗi
  (offline lần đầu, asset bị chặn), hai textarea fallback vẫn sửa
  được; sửa ở editor ghi vào cùng `left`/`right` nên diff phía dưới
  tự tính lại qua watcher debounce sẵn có.
- Merge accept/reject: nút revert từng chunk của MergeView
  (`revertControls: 'a-to-b'`) cộng toolbar bàn phím được — nhận khối
  (phải → trái), bỏ khối (trái → phải), nhảy khối trước/sau. Toán
  học revert nằm ở `app/utils/merge-editor-logic.ts` (thuần, có test
  đối chiếu với `Chunk` thật của `@codemirror/merge`).
- Dependency thêm vào `apps/web`: `@codemirror/merge@^6.13.0`,
  `@codemirror/view@^6.44.3`, `@codemirror/state@^6.7.6`,
  `@codemirror/commands@^6.11.2` (đúng các phiên bản đã đo).
- Đo chunk thật trên bản build (`npm run build`, 2026-12-17): chunk
  CodeMirror 303.891 B raw / **96.846 B gzip** — khớp phép đo kịch
  bản A (96,6 KiB). Không file HTML prerender nào tham chiếu chunk
  này; chỉ chunk component lazy import nó. E2E Chromium
  (`apps/web/scripts/e2e-web.mjs`) xác nhận chunk chỉ được fetch sau
  khi bật toggle, gõ trong editor làm diff tính lại, accept chunk
  đổi tài liệu phía trái, tắt toggle quay về textarea.
- Chưa đo: thời gian mở editor trên máy yếu/mobile và độ mượt với
  file 1 MB (tiêu chí 4 ở phần kết luận) — cần thiết bị thật; ngân
  sách bundle đã đạt nên không chặn phát hành tính năng.
