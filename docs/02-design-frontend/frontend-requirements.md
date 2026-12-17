# Yêu cầu frontend — DiffViet (tên tạm)

> Áp dụng cho web Nuxt 4 + Nuxt UI v4 (prerender/SEO + PWA) và, từ GĐ5,
> desktop Tauri 2 dùng chung frontend. Tên DiffViet là tên tạm chờ Walter
> chốt. Giới hạn theo gói trong file này là **giả định chưa chốt**.

## 1. Bề mặt và phân loại trang

| Bề mặt | Giai đoạn | Ghi chú |
|---|---|---|
| Trang chủ + trang công cụ theo định dạng | GĐ0–GĐ2 | Prerender, nội dung hướng dẫn thật, editor là đảo client |
| Editor so sánh (text/code) | GĐ1 | Lõi sản phẩm, không cần tài khoản |
| Trang định dạng: JSON/YAML/CSV, Excel, PDF, ảnh, Word/PowerPoint, thư mục | GĐ2 | Parser client-side trong worker, kể cả DOCX/XLSX/PDF/ảnh |
| Tài khoản, share link, lịch sử đồng bộ | GĐ3 | Backend Rust Axum + PostgreSQL bắt đầu từ đây |
| Team/API, merge 3-way | GĐ4 | API/team là giai đoạn sau, không có ở MVP |
| Desktop Tauri offline | GĐ5 | File lớn, thư mục, kéo-thả từ hệ điều hành |

Mỗi trang công cụ dùng chung một khung editor; khác nhau ở parser, tuỳ
chọn so sánh và cách render kết quả. Catalog đầy đủ:
[catalog tính năng](../01-product/feature-catalog.md).

## 2. Editor hai pane

- **Side-by-side là mặc định** trên màn rộng: pane trái "Bản gốc", pane
  phải "Bản mới", cuộn đồng bộ theo dòng tương ứng, số dòng hai phía,
  vùng đệm (filler) giữ thẳng hàng khi thêm/xoá khối.
- **Unified view** chuyển đổi không cần tính lại diff: một cột, dòng xoá
  trước dòng thêm, ký hiệu `−`/`+` ở đầu dòng.
- **Độ chính xác** dòng / từ / ký tự chuyển tại chỗ; tinh chỉnh từ/ký tự
  chỉ chạy trong các khối đã đổi và có trần kích thước (xem
  [engine và thuật toán](../03-backend-data/diff-engine-and-algorithms.md)).
- **Tuỳ chọn so sánh:** bỏ qua khoảng trắng (đầu/cuối dòng, toàn bộ),
  bỏ qua hoa/thường, bỏ qua dấu tiếng Việt, chuẩn hoá Unicode NFC/NFD
  (luôn bật), quy tắc bỏ qua tuỳ chỉnh (regex, ví dụ timestamp/số build),
  ẩn dòng không đổi với ngữ cảnh 3 dòng, bật/tắt ngắt dòng (wrap).
- **Syntax highlight** theo ngôn ngữ nhận diện từ đuôi file hoặc chọn tay;
  highlight không được làm chậm cuộn (virtual scroll, chỉ render vùng nhìn).
- **Sửa trực tiếp:** người dùng sửa cả hai phía, diff tính lại có debounce
  trong Web Worker; không mất vị trí con trỏ/cuộn khi kết quả về. Lựa chọn
  component editor: [ADR-0004](../adr/0004-editor-codemirror-vs-monaco.md).
- **Nhập liệu:** dán text, kéo-thả file vào từng pane hoặc cả vùng, chọn
  file, dán từ clipboard, mở từ lịch sử cục bộ. Hai phía không bắt buộc
  cùng định dạng ở luồng text.

## 3. Merge view

- Mỗi khối thay đổi có nút lấy từ trái/phải (mũi tên hai chiều), áp dụng
  từng khối hoặc toàn bộ; trạng thái đã merge hiển thị rõ và hoàn tác
  được (undo/redo theo bước merge).
- Kết quả merge xem trước ở pane thứ ba hoặc chế độ riêng, sao chép/tải
  xuống được; không tự ghi đè file gốc trên đĩa (web) — desktop Tauri chỉ
  ghi khi người dùng xác nhận đường dẫn đích.
- Merge 3-way (có bản tổ tiên chung) thuộc GĐ4, không hứa ở MVP.

## 4. Điều hướng thay đổi và phím tắt

- Thanh tóm tắt: tổng dòng thêm/xoá/sửa, số khối thay đổi, vị trí khối
  hiện tại dạng "3/17".
- Nút trước/sau và minimap/overview ruler đánh dấu vị trí thay đổi dọc
  tài liệu; bấm vào dấu là nhảy tới khối đó.
- Phím tắt mặc định (hiển thị trong hộp trợ giúp `?`, không xung đột gõ
  tiếng Việt/IME):

| Phím | Hành động |
|---|---|
| `Alt+↓` / `Alt+↑` | Khối thay đổi tiếp theo / trước |
| `Alt+1` / `Alt+2` | Lấy khối hiện tại từ bản gốc / bản mới |
| `Ctrl/Cmd+Enter` | Tính lại diff ngay |
| `Ctrl/Cmd+Shift+U` | Chuyển side-by-side ↔ unified |
| `Ctrl/Cmd+Shift+C` | Sao chép kết quả/patch |
| `Esc` | Đóng hộp thoại, huỷ tác vụ đang tính |

- Mọi phím tắt đều có nút bấm tương đương; không chức năng nào chỉ dùng
  được bằng phím tắt.

## 5. Trạng thái màn hình

| Trạng thái | Yêu cầu |
|---|---|
| Rỗng | Hai vùng dán/kéo-thả rõ nhãn, ví dụ mẫu một bấm, cam kết "nội dung không rời khỏi máy của bạn" |
| Một phía trống | So vẫn chạy (toàn bộ là thêm/xoá) kèm gợi ý, không báo lỗi |
| Đang tính | Chỉ báo tiến trình theo giai đoạn (đọc file → phân tích → so sánh), nút Huỷ, UI không đóng băng |
| File lớn | Cảnh báo trước khi tính: kích thước, số dòng ước lượng, chế độ rút gọn (chỉ diff dòng, tắt tinh chỉnh ký tự) hoặc gợi ý desktop; ngưỡng ở [validation](validation-rules.md) |
| Lỗi định dạng/encoding | Thông báo tiếng Việt nêu nguyên nhân và cách xử lý, giữ nguyên nội dung đã nhập, cho chọn encoding thủ công |
| Không có khác biệt | Thông điệp tích cực rõ ràng + tóm tắt tuỳ chọn đang bật (ví dụ đang bỏ qua dấu) để tránh hiểu nhầm "giống hệt tuyệt đối" |
| Quá nhiều khác biệt | Phân trang/nhảy theo mục lục khối, fold mạnh, không render toàn bộ DOM |
| Ngoại tuyến (PWA) | So sánh cục bộ vẫn chạy; share/đồng bộ báo rõ cần mạng, không mất dữ liệu đang sửa |

## 6. Định dạng đặc thù (GĐ2)

- **JSON/YAML:** diff theo cấu trúc (đường dẫn khoá, bỏ qua thứ tự khoá),
  cây thu gọn/mở rộng, lỗi cú pháp chỉ rõ dòng/cột.
- **CSV/Excel:** diff theo hàng/ô, chọn sheet, chọn khoá hàng, ẩn hàng/cột
  không đổi, phân biệt đổi giá trị và đổi công thức khi parser đọc được.
- **PDF:** diff text theo trang và/hoặc ảnh trang; PDF scan không có lớp
  text phải báo rõ giới hạn, không hứa OCR ở bản đầu.
- **Ảnh:** side-by-side, slider, fade/onion, highlight vùng lệch, phần
  trăm pixel khác; hai ảnh khác kích thước phải căn chỉnh/thu phóng minh bạch.
- **Word/PowerPoint:** trích xuất và so nội dung **tại trình duyệt**, không
  gửi lên dịch vụ chuyển đổi; giới hạn định dạng cũ (DOC/PPT nhị phân) ghi
  rõ trên trang công cụ.
- **Thư mục:** cây thư mục hai phía, trạng thái chỉ-có-một-bên/đã-đổi/giống
  nhau, bấm file để mở diff chi tiết; trên web dùng chọn thư mục/zip,
  desktop Tauri đọc trực tiếp.

## 7. Khả năng tiếp cận (a11y)

- Điều hướng bàn phím trọn vẹn: thứ tự Tab hợp lý, focus ring rõ, nhảy
  khối thay đổi bằng phím, không bẫy focus ngoài hộp thoại.
- Màu thêm/xoá kèm ký hiệu và nhãn chữ; tương phản đạt WCAG 2.2 AA cho
  text và chỉ báo trạng thái, kiểm cả dark mode.
- Trình đọc màn hình: vùng kết quả có `aria-live` tóm tắt ("17 khối thay
  đổi, 42 dòng thêm, 30 dòng xoá"), mỗi khối có nhãn mô tả, nút merge có
  nhãn hành động cụ thể chứ không chỉ biểu tượng.
- Tôn trọng `prefers-reduced-motion`; không nhấp nháy để báo thay đổi
  (chế độ blink của ảnh phải tắt được và không tự chạy).

## 8. Dark mode, i18n, PWA

- **Dark mode:** theo hệ thống hoặc chọn tay, lưu lựa chọn cục bộ; bảng
  màu diff riêng cho tối/sáng, kiểm tương phản độc lập.
- **i18n vi/en:** tiếng Việt mặc định, tiếng Anh đầy đủ chuỗi giao diện và
  thông báo lỗi; URL theo ngôn ngữ phục vụ SEO
  ([ADR-0009](../adr/0009-seo-tool-pages-i18n.md)); định dạng số/ngày theo
  locale; không nối chuỗi cứng trong component.
- **PWA:** cài được, cache vỏ ứng dụng + parser đã dùng, hoạt động offline
  cho so sánh cục bộ; bản cập nhật mới báo rõ, không tự tải lại khi đang
  sửa dở. Xem [ADR-0008](../adr/0008-pwa-tauri-desktop.md).

## 9. Hiệu năng frontend

- Diff và parse không chạy trên luồng chính; huỷ được khi người dùng đổi
  nội dung/tuỳ chọn (kết quả cũ bị loại, không ghi đè kết quả mới).
- Virtual scroll cho tài liệu dài; fold dòng không đổi mặc định khi file lớn.
- Lazy-load parser/editor theo định dạng; trang đích SEO không nạp bundle
  của mọi định dạng. Ngân sách cụ thể:
  [yêu cầu phi chức năng](../05-quality-process/nonfunctional-requirements.md).
