import type { Language } from './highlight'

export interface ToolPage {
  slug: string
  language: Language
  titleVi: string
  titleEn: string
  introVi: string
  introEn: string
  guideVi: string[]
  guideEn: string[]
  sampleLeft: string
  sampleRight: string
  formatMode?: 'structured' | 'table' | 'document' | 'image' | 'archive'
  formatKind?: string
}

// Landing pages per format pair (feature #3). Phase 2 formats run the
// format tool (semantic/table/document/image/archive), text runs DiffTool.
export const TOOL_PAGES: ToolPage[] = [
  {
    slug: 'text', language: 'plain',
    titleVi: 'So sánh văn bản online', titleEn: 'Compare text online',
    introVi: 'Dán hai đoạn văn bản để thấy ngay dòng thêm, xoá và sửa — kể cả bỏ qua dấu tiếng Việt khi bản sao bị mất dấu.',
    introEn: 'Paste two texts to see added, removed and changed lines instantly — including ignoring Vietnamese diacritics.',
    guideVi: ['Dán bản gốc bên trái, bản mới bên phải (hoặc kéo-thả file).', 'Bật "Bỏ qua dấu tiếng Việt" nếu một bản bị mất dấu.', 'Dùng Alt+↓ để nhảy giữa các khối thay đổi, tải patch hoặc HTML khi cần chia sẻ.'],
    guideEn: ['Paste the original on the left and the new version on the right (or drop files).', 'Enable diacritic-insensitive comparison if one copy lost its accents.', 'Use Alt+↓ to jump between change blocks, then download a patch or HTML report.'],
    sampleLeft: 'Báo cáo tháng 11\nDoanh thu đạt 120 triệu.\nChi phí vận hành 45 triệu.\nKết luận: tăng trưởng ổn định.',
    sampleRight: 'Báo cáo tháng 12\nDoanh thu đạt 138 triệu.\nChi phí vận hành 45 triệu.\nChi phí marketing 8 triệu.\nKết luận: tăng trưởng tốt.',
  },
  {
    slug: 'code', language: 'javascript',
    titleVi: 'So sánh code online', titleEn: 'Compare code online',
    introVi: 'Diff code theo dòng/từ/ký tự với tô màu cú pháp, merge từng khối và xuất unified patch áp được bằng git apply.',
    introEn: 'Diff code by line, word or character with syntax highlighting, per-block merge and a git-apply-ready unified patch.',
    guideVi: ['Kéo-thả hai file code; ngôn ngữ được nhận diện theo đuôi file.', 'Chọn độ chính xác "Từ" để thấy đúng phần code thay đổi trong dòng.', 'Chấp nhận/từ chối từng khối để tạo bản merge, rồi tải kết quả.'],
    guideEn: ['Drop two code files; the language is detected from the extension.', 'Pick word granularity to highlight the exact change inside a line.', 'Accept or reject each block to build a merged result, then download it.'],
    sampleLeft: 'function total(items) {\n  let sum = 0\n  for (const item of items) sum += item.price\n  return sum\n}',
    sampleRight: 'function total(items, taxRate = 0.1) {\n  let sum = 0\n  for (const item of items) sum += item.price * item.qty\n  return sum * (1 + taxRate)\n}',
  },
  {
    slug: 'json', language: 'json', formatMode: 'structured', formatKind: 'json',
    titleVi: 'So sánh JSON online', titleEn: 'Compare JSON online',
    introVi: 'So hai tài liệu JSON theo cấu trúc ngay trong trình duyệt: bỏ qua thứ tự key, báo khác theo đường dẫn $.path.',
    introEn: 'Compare two JSON documents structurally in your browser: key order ignored, changes reported by $.path.',
    guideVi: ['Dán JSON hai phía; nên format đẹp (pretty-print) trước để diff theo dòng dễ đọc.', 'Bỏ qua khoảng trắng nếu hai bản format khác nhau.', 'Mẫu bỏ qua regex giúp loại timestamp/id thay đổi mỗi lần xuất.'],
    guideEn: ['Paste JSON on both sides; pretty-print first for readable line diffs.', 'Ignore whitespace if the two copies are formatted differently.', 'Custom regex ignore rules can skip timestamps and volatile ids.'],
    sampleLeft: '{\n  "name": "DiffViet",\n  "version": "1.0.0",\n  "private": true\n}',
    sampleRight: '{\n  "name": "DiffViet",\n  "version": "1.1.0",\n  "private": false,\n  "license": "UNLICENSED"\n}',
  },
  {
    slug: 'csv', language: 'plain', formatMode: 'table', formatKind: 'csv',
    titleVi: 'So sánh CSV online', titleEn: 'Compare CSV online',
    introVi: 'So hai file CSV/TSV theo hàng và ô ngay tại trình duyệt, chọn khoá hàng để nhận diện hàng thêm/xoá/sửa.',
    introEn: 'Compare two CSV/TSV files by row and cell in your browser, with an optional row key.',
    guideVi: ['Kéo-thả hai file CSV; giữ nguyên thứ tự cột để diff dòng chính xác.', 'Bỏ qua hoa/thường nếu dữ liệu nhập tay không nhất quán.', 'Tải HTML tự chứa để gửi kèm email mà không cần máy chủ lưu file.'],
    guideEn: ['Drop two CSV files; keep column order identical for accurate line diffs.', 'Ignore case if hand-entered data is inconsistent.', 'Download a self-contained HTML report to attach to email.'],
    sampleLeft: 'ma,ten,gia\nA01,Áo thun,150000\nA02,Quần jean,350000',
    sampleRight: 'ma,ten,gia\nA01,Áo thun,165000\nA02,Quần jean,350000\nA03,Mũ lưỡi trai,90000',
  },
  {
    slug: 'log', language: 'log',
    titleVi: 'So sánh log online', titleEn: 'Compare logs online',
    introVi: 'Tìm khác biệt giữa hai file log; mẫu bỏ qua regex loại timestamp và session id để chỉ còn thay đổi thật.',
    introEn: 'Find differences between two log files; regex ignore rules strip timestamps and session ids.',
    guideVi: ['Thêm mẫu bỏ qua cho timestamp, ví dụ \\d{4}-\\d{2}-\\d{2}T[\\d:]+.', 'Ẩn dòng không đổi để tập trung vào khối khác biệt.', 'File log lớn: fold mạnh và điều hướng bằng Alt+↓.'],
    guideEn: ['Add an ignore pattern for timestamps, e.g. \\d{4}-\\d{2}-\\d{2}T[\\d:]+.', 'Fold unchanged lines to focus on differences.', 'For large logs, rely on folding and Alt+↓ navigation.'],
    sampleLeft: '2026-12-17T08:00:01 INFO start\n2026-12-17T08:00:02 INFO ready\n2026-12-17T08:01:00 WARN slow query',
    sampleRight: '2026-12-17T09:00:01 INFO start\n2026-12-17T09:00:03 INFO ready\n2026-12-17T09:02:00 ERROR timeout',
  },
  {
    slug: 'markdown', language: 'markdown',
    titleVi: 'So sánh Markdown online', titleEn: 'Compare Markdown online',
    introVi: 'So hai bản Markdown theo dòng và từ, hữu ích khi rà soát tài liệu, README và ghi chú phát hành.',
    introEn: 'Compare two Markdown documents by line and word — handy for docs, READMEs and release notes.',
    guideVi: ['Dán Markdown hai phía, chọn độ chính xác "Từ".', 'Bỏ qua dòng trống nếu chỉ khác cách ngắt đoạn.', 'Copy patch để dán vào pull request hoặc issue.'],
    guideEn: ['Paste Markdown on both sides and pick word granularity.', 'Ignore blank lines if only paragraph spacing changed.', 'Copy the patch into a pull request or issue.'],
    sampleLeft: '# Hướng dẫn\n\n## Cài đặt\nChạy npm install.\n\n## Sử dụng\nMở trang và dán nội dung.',
    sampleRight: '# Hướng dẫn\n\n## Cài đặt\nChạy npm install rồi npm run dev.\n\n## Sử dụng\nMở trang, dán nội dung và bấm So sánh.',
  },
  {
    slug: 'yaml', language: 'yaml', formatMode: 'structured', formatKind: 'yaml',
    titleVi: 'So sánh YAML online', titleEn: 'Compare YAML online',
    introVi: 'Diff YAML theo cấu trúc, bỏ qua thứ tự key, báo khác theo đường dẫn nút. Chạy 100% tại trình duyệt.',
    introEn: 'Structural YAML diff ignoring key order, changes by node path. Runs 100% in your browser.',
    guideVi: ['Dán YAML hai phía hoặc kéo-thả file .yaml/.yml.', 'Anchor/alias cần mở rộng trước; công cụ sẽ báo rõ nếu gặp.', 'Tải báo cáo HTML/PDF để chia sẻ kết quả.'],
    guideEn: ['Paste YAML on both sides or drop .yaml/.yml files.', 'Expand anchors/aliases first; the tool reports them clearly.', 'Download an HTML/PDF report to share results.'],
    sampleLeft: 'name: DiffViet\nserver:\n  port: 8080', sampleRight: 'server:\n  port: 9090\nname: DiffViet',
  },
  {
    slug: 'xml', language: 'xml', formatMode: 'structured', formatKind: 'xml',
    titleVi: 'So sánh XML online', titleEn: 'Compare XML online',
    introVi: 'Diff XML theo cấu trúc nút và thuộc tính, không resolve entity ngoài (XXE-safe), tại trình duyệt.',
    introEn: 'XML diff by node structure and attributes, XXE-safe, in your browser.',
    guideVi: ['Dán XML hai phía hoặc kéo-thả file.', 'Thuộc tính hiện dạng @ten trong đường dẫn thay đổi.', 'Xuất báo cáo HTML/PDF tự chứa khi cần gửi kèm.'],
    guideEn: ['Paste XML on both sides or drop files.', 'Attributes appear as @name in change paths.', 'Export a self-contained HTML/PDF report when needed.'],
    sampleLeft: '<root><item id="1">một</item></root>', sampleRight: '<root><item id="1">một sửa</item></root>',
  },
  {
    slug: 'excel', language: 'plain', formatMode: 'table', formatKind: 'xlsx',
    titleVi: 'So sánh Excel online', titleEn: 'Compare Excel online',
    introVi: 'So XLSX/XLS/ODS theo sheet, hàng và ô ngay trên trình duyệt — file không upload lên máy chủ.',
    introEn: 'Compare XLSX/XLS/ODS by sheet, row and cell in your browser — files are never uploaded.',
    guideVi: ['Kéo-thả hai file Excel/ODS; chọn khoá hàng (ví dụ cột mã) để so đúng hàng.', 'Chỉ hàng/ô thay đổi được liệt kê, kèm sheet chứa thay đổi.', 'Tải báo cáo HTML/PDF để gửi kèm email.'],
    guideEn: ['Drop two Excel/ODS files; pick a row key (e.g. the code column).', 'Only changed rows/cells are listed, with their sheet.', 'Download an HTML/PDF report to attach to email.'],
    sampleLeft: '', sampleRight: '',
  },
  {
    slug: 'pdf', language: 'plain', formatMode: 'document', formatKind: 'pdf',
    titleVi: 'So sánh PDF online', titleEn: 'Compare PDF online',
    introVi: 'Diff text PDF theo trang ngay trên trình duyệt, kèm slider ảnh nhúng khi PDF có ảnh raster. Không upload file.',
    introEn: 'PDF text diff by page in your browser, with an embedded-image slider when present. No upload.',
    guideVi: ['Kéo-thả hai file PDF; text từng trang được trích và so theo dòng/từ.', 'PDF scan có ảnh nhúng sẽ có slider so ảnh trang.', 'PDF mã hoá cần gỡ mật khẩu trước; mật khẩu không bao giờ được gửi đi.'],
    guideEn: ['Drop two PDFs; page text is extracted and diffed by line/word.', 'Scanned PDFs with embedded images get a page-image slider.', 'Remove PDF passwords first; passwords are never sent anywhere.'],
    sampleLeft: '', sampleRight: '',
  },
  {
    slug: 'word', language: 'plain', formatMode: 'document', formatKind: 'docx',
    titleVi: 'So sánh Word DOCX online', titleEn: 'Compare Word DOCX online',
    introVi: 'Diff DOCX theo đoạn, tiêu đề, bảng và định dạng cơ bản ngay tại trình duyệt — không gửi file đi chuyển đổi như đối thủ.',
    introEn: 'DOCX diff by paragraph, heading, table and basic formatting in your browser — no conversion upload.',
    guideVi: ['Kéo-thả hai file .docx.', 'Đoạn thêm/xoá/sửa được liệt kê; bảng so theo hàng ô.', 'Xuất báo cáo HTML/PDF tự chứa.'],
    guideEn: ['Drop two .docx files.', 'Added/removed/changed paragraphs are listed; tables compare by row.', 'Export a self-contained HTML/PDF report.'],
    sampleLeft: '', sampleRight: '',
  },
  {
    slug: 'powerpoint', language: 'plain', formatMode: 'document', formatKind: 'pptx',
    titleVi: 'So sánh PowerPoint online', titleEn: 'Compare PowerPoint online',
    introVi: 'Diff PPTX theo text từng slide ngay trên trình duyệt, báo slide thêm/xoá/sửa.',
    introEn: 'PPTX diff by slide text in your browser, reporting added/removed/changed slides.',
    guideVi: ['Kéo-thả hai file .pptx.', 'Mỗi slide so riêng theo dòng text.', 'Tải báo cáo HTML/PDF khi cần chia sẻ.'],
    guideEn: ['Drop two .pptx files.', 'Each slide compares separately by text line.', 'Download an HTML/PDF report to share.'],
    sampleLeft: '', sampleRight: '',
  },
  {
    slug: 'image', language: 'plain', formatMode: 'image', formatKind: 'image',
    titleVi: 'So sánh ảnh online', titleEn: 'Compare images online',
    introVi: 'Diff pixel hai ảnh với slider, fade, blink, overlay, phần trăm lệch, vùng thay đổi và EXIF — tại trình duyệt.',
    introEn: 'Pixel-diff two images with slider, fade, blink, overlay, percent different, clusters and EXIF — in your browser.',
    guideVi: ['Kéo-thả hai ảnh PNG/JPG/WebP/GIF/BMP.', 'Chỉnh ngưỡng lệch và căn giữa nếu khác kích thước.', 'Tải ảnh diff PNG highlight vùng lệch.'],
    guideEn: ['Drop two PNG/JPG/WebP/GIF/BMP images.', 'Tune the threshold and center-align different sizes.', 'Download the highlighted diff PNG.'],
    sampleLeft: '', sampleRight: '',
  },
  {
    slug: 'folder', language: 'plain', formatMode: 'archive', formatKind: 'zip',
    titleVi: 'So sánh thư mục / ZIP online', titleEn: 'Compare folders / ZIP online',
    introVi: 'So cây thư mục hoặc hai file ZIP kèm hash SHA-256 từng file, ngay trên trình duyệt.',
    introEn: 'Compare folder trees or two ZIP files with per-file SHA-256 hashes, in your browser.',
    guideVi: ['Kéo-thả hai file ZIP hoặc chọn hai thư mục.', 'File thêm/xoá/khác nội dung được liệt kê kèm kích thước và hash.', 'Xuất báo cáo HTML/PDF danh sách thay đổi.'],
    guideEn: ['Drop two ZIP files or choose two folders.', 'Added/removed/changed files are listed with size and hash.', 'Export an HTML/PDF change report.'],
    sampleLeft: '', sampleRight: '',
  },
]
