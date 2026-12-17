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
}

// Landing pages per format pair (feature #3). JSON/CSV semantic diff is
// phase 2; these pages honestly run line diff today and say so.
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
    slug: 'json', language: 'json',
    titleVi: 'So sánh JSON online', titleEn: 'Compare JSON online',
    introVi: 'So hai tài liệu JSON theo dòng ngay trong trình duyệt. Diff theo cấu trúc (bỏ qua thứ tự key) thuộc giai đoạn 2 và sẽ ghi rõ khi ra mắt.',
    introEn: 'Compare two JSON documents line by line in your browser. Structural diff that ignores key order lands in phase 2.',
    guideVi: ['Dán JSON hai phía; nên format đẹp (pretty-print) trước để diff theo dòng dễ đọc.', 'Bỏ qua khoảng trắng nếu hai bản format khác nhau.', 'Mẫu bỏ qua regex giúp loại timestamp/id thay đổi mỗi lần xuất.'],
    guideEn: ['Paste JSON on both sides; pretty-print first for readable line diffs.', 'Ignore whitespace if the two copies are formatted differently.', 'Custom regex ignore rules can skip timestamps and volatile ids.'],
    sampleLeft: '{\n  "name": "DiffViet",\n  "version": "1.0.0",\n  "private": true\n}',
    sampleRight: '{\n  "name": "DiffViet",\n  "version": "1.1.0",\n  "private": false,\n  "license": "UNLICENSED"\n}',
  },
  {
    slug: 'csv', language: 'plain',
    titleVi: 'So sánh CSV online', titleEn: 'Compare CSV online',
    introVi: 'So hai file CSV theo dòng ngay tại trình duyệt. Diff theo hàng/ô với khoá hàng thuộc giai đoạn 2.',
    introEn: 'Compare two CSV files line by line in your browser. Row/cell diff with a row key lands in phase 2.',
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
]
