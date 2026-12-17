# Bộ Test Case Cốt Lõi — DiffViet

> Mã TC theo giai đoạn của catalog 74 tính năng: GĐ0 1–10, GĐ1 11–26,
> GĐ2 27–40, GĐ3 41–52, GĐ4 53–64, GĐ5 65–74. Mỗi test case ghi điều kiện
> đầu vào và kết quả mong đợi; dữ liệu lấy từ corpus ở
> [kế hoạch kiểm thử](test-plan.md), không dùng dữ liệu thật của người dùng.
> Ngưỡng thời gian là mục tiêu giả định, xem
> [yêu cầu phi chức năng](nonfunctional-requirements.md).

## GĐ0 — Nền tảng web (tính năng 1–10)

| Mã | Kịch bản | Kết quả mong đợi |
|---|---|---|
| TC-001 | Mở trang công cụ text lần đầu, chưa đăng nhập | Nội dung hướng dẫn hiển thị ngay (prerender), ô dán hai phía dùng được, không tường đăng nhập |
| TC-002 | Tắt mạng sau lần tải đầu, tải lại trang | PWA mở offline, diff text chạy bình thường |
| TC-003 | Kiểm tra bundle trang công cụ trong CI | JS ban đầu trong ngân sách giả định, editor/parser nặng không nằm trong bundle đầu |
| TC-004 | Chuyển light/dark mode, tải lại | Theme giữ nguyên, màu thêm/xoá đạt tương phản, kèm dấu +/− |
| TC-005 | Điều hướng chỉ bằng bàn phím | Tới được mọi điều khiển chính, focus nhìn thấy, phím tắt nhảy thay đổi hoạt động |
| TC-006 | Mở trang trên mobile 360 px | Hai pane xếp dọc, không tràn ngang, nút so sánh chạm được |
| TC-007 | Sự kiện analytics khi mở trang | Chỉ có thuộc tính trong danh mục cho phép, không nội dung/tên file |
| TC-008 | CSP: chèn script lạ qua console thử nghiệm | Bị chặn, vi phạm được ghi nhận theo chính sách đã khai |

## GĐ1 — MVP diff text/code (tính năng 11–26)

| Mã | Kịch bản | Kết quả mong đợi |
|---|---|---|
| TC-101 | Dán hai đoạn text khác 3 dòng, so side-by-side | Đúng 3 hunk, cuộn đồng bộ, thống kê +/− khớp |
| TC-102 | Chuyển unified ↔ side-by-side | Cùng tập thay đổi, không tính lại sai, vị trí đang xem giữ tương đối |
| TC-103 | Độ chính xác dòng → từ → ký tự | Highlight thu hẹp đúng phần đổi, không đổi số hunk dòng |
| TC-104 | Ignore whitespace: chỉ khác khoảng trắng/thụt lề | Báo không khác biệt; tắt ignore thì hiện đúng các dòng đó |
| TC-105 | Ignore case: chỉ khác hoa/thường | Báo không khác biệt, kể cả chữ có dấu viết hoa |
| TC-106 | Ignore dấu tiếng Việt: "hợp đồng" ↔ "hop dong" | Báo không khác biệt khi bật; tắt thì hiện thay đổi |
| TC-107 | Cùng đoạn tiếng Việt dạng NFC ↔ NFD | Chuẩn hoá coi là giống nhau theo mặc định, nội dung gốc không bị sửa |
| TC-108 | Dấu thanh khác vị trí: "hoà" ↔ "hòa" | Xử lý nhất quán theo quy tắc đã khai trong docs, có test cố định |
| TC-109 | Custom ignore regex cho timestamp/session id | Dòng chỉ khác timestamp bị bỏ qua; regex sai cú pháp báo lỗi tiếng Việt |
| TC-110 | Regex ignore gây backtracking thảm hoạ | Bị deadline chặn, báo lỗi, tab không treo |
| TC-111 | Sửa trực tiếp một phía sau khi diff | Diff tự tính lại sau debounce, không mất vị trí cuộn vô cớ |
| TC-112 | Merge từng thay đổi sang phía kia | Chỉ hunk được chọn thay đổi; undo khôi phục đúng |
| TC-113 | Ẩn dòng không đổi, nhảy thay đổi trước/sau | Fold đúng ngữ cảnh, phím tắt và nút bấm khớp nhau |
| TC-114 | Hai bản giống hệt / rỗng một phía / rỗng cả hai | Trạng thái "không khác biệt" hoặc toàn bộ thêm/xoá, không lỗi |
| TC-115 | File 1 MB sửa 5%, file 5 MB/100.000 dòng | Trong ngưỡng giả định hoặc có tiến trình + huỷ; UI không đứng hình |
| TC-116 | Hai bản không dòng nào chung, kích thước lớn | Deadline fallback kích hoạt, báo rõ chế độ thống kê thô |
| TC-117 | Xuất unified patch rồi áp bằng công cụ chuẩn | Áp patch tái tạo đúng bản đích (round-trip) |
| TC-118 | Copy/tải kết quả, xuất HTML chứa payload XSS | Nội dung escape, mở file xuất không chạy script |
| TC-119 | Lịch sử cục bộ: mở lại phiên cũ, xoá một mục, xoá toàn bộ | Khôi phục đúng hai phía và tuỳ chọn; xoá là mất thật trên thiết bị |
| TC-120 | Encoding UTF-16 và Windows-1258, CRLF trộn LF | Đọc đúng tiếng Việt, cảnh báo khi không chắc encoding |

## GĐ2 — Định dạng và file (tính năng 27–40)

| Mã | Kịch bản | Kết quả mong đợi |
|---|---|---|
| TC-201 | JSON đổi thứ tự key, semantic diff | Báo không khác biệt; đổi giá trị lồng sâu chỉ rõ đúng path |
| TC-202 | JSON mảng object đổi thứ tự phần tử | Nhận diện di chuyển theo khoá đối tượng đã khai, không báo xoá/thêm toàn bộ |
| TC-203 | YAML anchor/alias và đổi kiểu số/chuỗi | So theo giá trị đã giải, nêu rõ khác biệt kiểu |
| TC-204 | CSV khác delimiter, quote chứa xuống dòng | Parse đúng, diff theo hàng/cell với khoá hàng tuỳ chọn |
| TC-205 | Excel hai sheet, đổi giá trị và công thức | Chỉ rõ sheet/cell đổi, phân biệt đổi công thức và đổi kết quả |
| TC-206 | XLSX zip bomb / DOCX hỏng / sai đuôi | Bị chặn trước khi ngốn bộ nhớ, lỗi tiếng Việt rõ nguyên nhân |
| TC-207 | PDF text layer hai cột, đổi một đoạn | Diff theo trang đúng đoạn, không xáo thứ tự cột |
| TC-208 | PDF scan không text layer | Chuyển diff ảnh trang, thông báo rõ không có text để so |
| TC-209 | PDF có mật khẩu, nhập sai rồi nhập đúng | Sai báo lỗi không lộ nội dung; đúng thì so bình thường, mật khẩu không gửi đi |
| TC-210 | DOCX/PPTX đổi đoạn, bảng, ảnh nhúng | Hiện thay đổi text/bảng; xử lý hoàn toàn client-side |
| TC-211 | Ảnh khác 1 pixel, khác kích thước, lệch vị trí | Highlight vùng lệch, % lệch hợp lý, căn chỉnh/pad theo tuỳ chọn |
| TC-212 | Ảnh slider/fade/blink và metadata | Chuyển mode mượt, metadata hiển thị không chứa dữ liệu thừa ngoài khai báo |
| TC-213 | Kéo-thả hai file khác định dạng (PDF ↔ DOCX) | So theo text trích xuất, nêu rõ giới hạn của phép so |
| TC-214 | Privacy network cho từng định dạng GĐ2 | 0 byte nội dung/tên file rời máy, kể cả DOCX/XLSX/PDF/ảnh |
| TC-215 | File vượt trần gói (giả định) | Từ chối trước khi parse nặng, nêu trần và gợi ý, không treo |

## GĐ3 — Tài khoản và chia sẻ (tính năng 41–52)

| Mã | Kịch bản | Kết quả mong đợi |
|---|---|---|
| TC-301 | Đăng ký/đăng nhập/OAuth, sai mật khẩu nhiều lần | Vào được đúng tài khoản; khoá tạm/rate-limit theo chính sách chống lạm dụng |
| TC-302 | Tạo share link, mở ở trình duyệt khác | Xem đúng diff; server chỉ giữ ciphertext, khoá ở fragment |
| TC-303 | Sửa fragment/khoá của share link | Giải mã thất bại có kiểm soát, không lộ một phần nội dung |
| TC-304 | Share hết hạn và share bị thu hồi | Link trả lỗi đúng mã, dữ liệu phía server bị xoá thật |
| TC-305 | Share có mật khẩu bổ sung | Không mật khẩu không xem được, thử sai bị rate-limit |
| TC-306 | Lịch sử đồng bộ đa thiết bị, xoá một mục | Đồng bộ đúng; xoá lan tới mọi thiết bị và server |
| TC-307 | Nâng/hạ gói, thanh toán sandbox thất bại | Quyền theo gói cập nhật đúng, không mất dữ liệu khi hạ gói |
| TC-308 | Vượt quota share/lưu trữ (giả định) | Chặn tạo mới kèm giải thích, diff client-side vẫn dùng bình thường |
| TC-309 | Comment theo dòng trên share (nếu trong phạm vi GĐ3) | Comment gắn đúng hunk, escape XSS, xoá được |
| TC-310 | Xoá tài khoản | Dữ liệu server xoá theo chính sách, share thuộc tài khoản ngừng hoạt động |

## GĐ4 — Pro/team/API (tính năng 53–64)

| Mã | Kịch bản | Kết quả mong đợi |
|---|---|---|
| TC-401 | Mời thành viên team, phân quyền xem/sửa share | Quyền áp đúng ma trận RBAC, người ngoài team không truy cập được |
| TC-402 | Tạo/thu hồi API key, gọi API diff | Key thu hồi ngừng ngay; key không hiện lại toàn văn sau khi tạo |
| TC-403 | API vượt rate-limit/quota | Trả mã lỗi chuẩn kèm thời gian thử lại, không xử lý nửa vời |
| TC-404 | Webhook sự kiện share/API | Ký đúng, retry có backoff, payload không chứa nội dung diff |
| TC-405 | 3-way merge có conflict hai phía cùng sửa một hunk | Đánh dấu conflict rõ, chọn phía nào cũng cho kết quả đúng |
| TC-406 | Tích hợp Git/GitHub (nếu trong phạm vi) | Chỉ đọc phạm vi đã cấp quyền, thu hồi quyền có hiệu lực |
| TC-407 | SSO team (nếu trong phạm vi) | Đăng nhập qua IdP, vai trò ánh xạ đúng, đăng xuất toàn cục hoạt động |

## GĐ5 — Desktop và mở rộng (tính năng 65–74)

| Mã | Kịch bản | Kết quả mong đợi |
|---|---|---|
| TC-501 | Tauri offline tuyệt đối: tắt mạng, diff mọi định dạng | Hoạt động đầy đủ, không request nền mang nội dung |
| TC-502 | Diff thư mục cây sâu, file nhị phân, file đổi tên | Cây kết quả đúng, file nhị phân so theo hash/kích thước |
| TC-503 | File text rất lớn trên desktop (> trần web) | Stream/chunk, tiến trình và huỷ, không ngốn hết RAM |
| TC-504 | Cập nhật ứng dụng và quay lui bản lỗi | Cập nhật có kiểm chứng chữ ký; quay lui giữ được dữ liệu cục bộ |
| TC-505 | AI tóm tắt khác biệt (nếu bật) | Chỉ gửi khi người dùng đồng ý rõ từng lần; tắt là không gửi gì |
| TC-506 | Extension trình duyệt (nếu trong phạm vi) | Quyền tối thiểu, không đọc nội dung trang ngoài thao tác người dùng |

## Ghi nhận kết quả

- Mỗi lần chạy nghiệm thu ghi: phiên bản, commit, môi trường, mã TC đạt/
  không đạt/chưa chạy và lý do. TC chưa chạy không được tính là đạt.
- TC hỏng thành issue kèm dữ liệu tái hiện tối thiểu; sửa xong bổ sung test
  tự động tương ứng trước khi đóng issue.
- Liên kết: [kế hoạch kiểm thử](test-plan.md),
  [tiêu chí nghiệm thu MVP](../01-product/mvp-acceptance-criteria.md),
  [kiểm thử bảo mật](../04-security-privacy/security-testing-plan.md).
