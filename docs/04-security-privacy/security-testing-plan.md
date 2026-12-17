# Kế hoạch kiểm thử bảo mật — DiffViet (tên tạm)

> Trọng tâm khác hệ thống backend-first: bề mặt chính là trình duyệt,
> parser file và nội dung người dùng tự dán/gửi nhau. Backend Rust Axum +
> PostgreSQL chỉ từ GĐ3, API/team từ GĐ4. Tên DiffViet là tên tạm;
> quota/giới hạn gói trong test là **giả định chưa chốt** cho tới khi chốt.

## 1. Phạm vi và nguyên tắc

- Kiểm thử theo giai đoạn: GĐ0–GĐ2 tập trung XSS, CSP, parser bomb, rò rỉ
  qua analytics/log; GĐ3 thêm xác thực/share/RBAC; GĐ4 thêm API key/quota;
  GĐ5 thêm desktop Tauri (quyền file, cập nhật ứng dụng).
- Mọi lỗi bảo mật tìm thấy đều có test hồi quy; payload kiểm thử dùng dữ
  liệu tổng hợp, không dùng nội dung thật của người dùng.
- Không kiểm thử phá hoại trên production; môi trường staging tách dữ liệu,
  tài khoản test riêng.
- Khung tham chiếu: OWASP ASVS/WSTG cho web và API, áp dụng chọn lọc theo
  bề mặt thật của từng giai đoạn; mức mục tiêu ghi trong
  [yêu cầu phi chức năng](../05-quality-process/nonfunctional-requirements.md).

## 2. XSS qua nội dung diff

Corpus payload bắt buộc, chạy ở mọi điểm render: dòng text, tên file, tên
sheet, giá trị ô Excel/CSV, text trích PDF/DOCX/PPTX, metadata ảnh EXIF,
tiêu đề/mô tả share, tên hiển thị/team, nội dung bình luận (nếu có).

- Payload thẻ/script/sự kiện, `javascript:` URL, SVG độc, HTML clipboard
  dán từ Excel/Word, ký tự Unicode điều hướng hai chiều (bidi) giả mạo
  tên file, chuỗi dài gây vỡ layout.
- Kiểm tra cả: side-by-side, unified, merge view, cây JSON, bảng Excel,
  cây thư mục, lịch sử cục bộ, trang mở share, xuất HTML/báo cáo/PDF,
  sao chép patch.
- Tiêu chí đạt: payload hiển thị dạng text, không thực thi, không tạo
  liên kết bấm được ngoài ý muốn, CSP không bị vi phạm.

## 3. CSP, script thứ ba, rò rỉ dữ liệu

- Kiểm tra header CSP/HSTS/nosniff/referrer-policy trên trang công cụ,
  editor, share, tài khoản; thử chèn script inline/ngoài đều bị chặn.
- Rà soát mạng khi so sánh cục bộ: không request nào chứa nội dung, tên
  file gốc hay đoạn text — kiểm bằng test tự động chặn mạng và đối chiếu
  cam kết "không upload" ở [quyền riêng tư](privacy-and-compliance.md).
- Analytics/log: gửi thử nội dung đánh dấu duy nhất, xác nhận không xuất
  hiện trong sự kiện/log; URL share/fragment không vào analytics/referrer.
- PWA/service worker: cache không giữ nội dung diff/share; đăng xuất xoá
  dữ liệu phiên khỏi cache; bản cập nhật không phục vụ mã cũ lẫn mới.

## 4. Parser file nặng và zip bomb

- Corpus file độc/tổng hợp: XLSX/DOCX/PPTX/zip nén lồng, tỉ lệ nén cực cao,
  số mục khổng lồ, XML entity (XXE/billion laughs), JSON/YAML lồng sâu và
  anchor bùng nổ, PDF JavaScript nhúng, ảnh megapixel lớn/khai sai kích
  thước, CSV quote không đóng, regex bỏ qua gây ReDoS.
- Kiểm tra trần ở [validation](../02-design-frontend/validation-rules.md):
  đúng trần chạy được, trần + 1 bị từ chối bằng thông báo tiếng Việt,
  worker bị terminate đúng deadline, tab không treo, bộ nhớ hồi phục.
- Fuzz parser/engine: đầu vào ngẫu nhiên và đột biến từ file mẫu hợp lệ,
  chạy trong CI theo ngân sách thời gian; crash/hang là lỗi chặn phát hành.
- File có mật khẩu: sai mật khẩu không lộ thông tin, mật khẩu không vào
  log/lịch sử/analytics.

## 5. Share link và mã hoá phía client (GĐ3)

- Token/khoá: entropy, không đoán được, không tuần tự; fragment không xuất
  hiện trong log máy chủ, analytics, referrer, email thông báo.
- Hết hạn/thu hồi: mở sau hạn bị từ chối, bản mã bị dọn; gia hạn chỉ chủ
  sở hữu; sai khoá/mật khẩu lỗi chung chung + rate-limit/backoff.
- Máy chủ chỉ giữ bản mã: kiểm tra DB/log/backup không có nội dung dạng rõ
  bằng chuỗi đánh dấu duy nhất.
- Sửa bản mã trên đường truyền/lưu trữ: giải mã thất bại an toàn, không
  hiển thị nội dung rác như kết quả thật.

## 6. Xác thực, RBAC, IDOR/BOLA (GĐ3–GĐ4)

- Ma trận [RBAC](rbac-permission-matrix.md): mỗi ô từ chối có test tự động
  với vai guest/free/pro/team-admin/platform-admin và chủ/không-chủ,
  trong/ngoài workspace.
- Đổi id share/history/API key/team của người khác: luôn từ chối, không lộ
  tồn tại; liệt kê không trả dữ liệu người khác.
- Đăng nhập/đặt lại mật khẩu: brute-force bị rate-limit, token một lần hết
  hạn ngắn, không lộ email có tồn tại, phiên thu hồi được, cookie đúng cờ
  bảo mật, CSRF bị chặn.
- API key (GĐ4): key đã thu hồi/hết quota/sai phạm vi bị từ chối; key không
  xuất hiện trong log; quota đếm đúng khi gọi đồng thời.

## 7. Lạm dụng và rate-limit

- Kiểm tra ngưỡng ở [chống lạm dụng](abuse-and-rate-limiting.md): tạo
  share hàng loạt, đăng ký hàng loạt, mở share sai khoá, gọi API vượt
  burst/quota — đều nhận `429`/từ chối đúng mã lỗi, người dùng hợp lệ
  cùng IP NAT không bị chặn oan hàng loạt.
- Báo cáo lạm dụng: gỡ share, khoá tài khoản tái phạm, khiếu nại — chạy
  thử quy trình vận hành trên staging.

## 8. Desktop Tauri (GĐ5)

- Quyền file tối thiểu: chỉ đọc thư mục người dùng chọn, ghi kết quả merge
  khi xác nhận đích, không ghi đè lặng lẽ; đường dẫn chứa `..`/symlink
  được xử lý an toàn.
- Cập nhật ứng dụng có chữ ký, kiểm tra bản cập nhật giả mạo bị từ chối;
  telemetry tắt mặc định đúng cam kết.
- Engine native dùng chung corpus fuzz/benchmark với bản web/WASM.

## 9. Mức độ nghiêm trọng và cổng phát hành

| Mức | Ví dụ | Cổng |
|---|---|---|
| Nghiêm trọng | XSS lưu trữ qua share, lộ nội dung dạng rõ, vượt quyền đọc dữ liệu người khác | Chặn phát hành, sửa + test hồi quy |
| Cao | Parser bomb treo tab hàng loạt, đoán được token share, bypass quota/API key | Chặn phát hành tính năng liên quan |
| Trung bình | Thiếu header phụ, thông báo lỗi lộ chi tiết, rate-limit chưa chặt | Sửa trong đợt hiện tại hoặc ghi rủi ro có hạn |
| Thấp | Cải thiện thông điệp, header tuỳ chọn | Đưa vào backlog có nhãn bảo mật |

## 10. Nhịp kiểm thử và ghi nhận

- CI mỗi PR: test XSS corpus, header, trần parser, RBAC/API khi có backend;
  fuzz ngắn mỗi PR, fuzz dài định kỳ.
- Rà soát phụ thuộc/parser theo advisory; nâng cấp thư viện parser phải
  chạy lại corpus file độc.
- Trước mỗi giai đoạn mở bề mặt mới (GĐ3 share, GĐ4 API, GĐ5 desktop):
  kiểm thử thâm nhập tập trung bề mặt đó, ghi kết quả và phần chưa kiểm
  chứng vào [sổ rủi ro](../06-operations-customers/risk-register.md).
- Lỗi bảo mật ghi issue nhãn riêng, không đính kèm nội dung người dùng
  thật; payload tái hiện dùng dữ liệu tổng hợp.
