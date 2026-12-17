# Sổ Rủi Ro — DiffViet

> Sổ rủi ro của sản phẩm diff đa định dạng privacy-first, DiffViet
> chờ Walter chốt, giá/giới hạn gói là giả định chưa chốt. Rà soát mỗi tháng
> và trước mỗi cổng giai đoạn (GĐ0 1–10, GĐ1 11–26, GĐ2 27–40, GĐ3 41–52,
> GĐ4 53–64, GĐ5 65–74).

## 1. Cách dùng sổ

- Mức độ = khả năng xảy ra × tác động, xếp Cao/Trung bình/Thấp; rủi ro Cao
  phải có chủ sở hữu và hành động giảm thiểu đang chạy, không chỉ ghi nhận.
- Chủ sở hữu mặc định: Walter cho quyết định thương hiệu/giá/thị trường/
  pháp lý; Lapis cho kỹ thuật/vận hành trong phạm vi đã duyệt.
- Rủi ro thành sự cố thật thì mở issue sự cố, cập nhật sổ sau khi xử lý,
  không xoá dòng rủi ro cũ.

## 2. Sổ rủi ro

| # | Rủi ro | Mức độ | Giảm thiểu | Chủ sở hữu |
|---|---|---|---|---|
| R-01 | Trùng thương hiệu đối thủ: tên/sản phẩm gây nhầm với Diffchecker của Checker Software Inc., khiếu nại nhãn hiệu, mất domain/repo | Cao | Không dùng tên Diffchecker; DiffViet đã chốt làm tên/repo private; vẫn cần kiểm tra trademark/domain trước khi công khai và đầu tư SEO; clean-room giao diện/nội dung | Walter |
| R-02 | Tên tạm đổi muộn: đổi tên sau khi đã có traffic SEO, người dùng, link share | Trung bình | Chốt tên trước GĐ1 ra mắt công khai; định danh code trung tính; kế hoạch chuyển hướng URL nếu đổi | Walter |
| R-03 | Sự cố privacy: nội dung người dùng bị gửi lên server/script bên thứ ba/analytics do lỗi hoặc dependency | Cao | Kiến trúc client-side 100% ([ADR-0001](../adr/0001-client-side-first.md)), kiểm chứng network 0 byte là cổng phát hành, CSP chặt, cấm script đọc DOM editor, runbook tắt tính năng ngay | Lapis |
| R-04 | Share link bị lộ/brute-force: link đoán được, không hết hạn, khoá nằm ở server | Cao | Mã hoá phía client, khoá ở fragment, token entropy cao, hết hạn mặc định, rate-limit, thu hồi được ([ADR-0005](../adr/0005-share-link-encryption-expiry.md)) | Lapis |
| R-05 | Lạm dụng lưu trữ/share/API: lưu file lậu dạng ciphertext, spam share, vét quota, chi phí băng thông | Cao | Quota theo gói, trần kích thước/thời hạn, rate-limit, phát hiện bất thường theo metadata, khoá tài khoản lạm dụng ([ADR-0010](../adr/0010-abuse-quota-rate-limit.md)) | Lapis |
| R-06 | Giấy phép thư viện: lẫn GPL/AGPL (Meld/KDiff3/WinMerge/text-compare/PyMuPDF), repo không giấy phép, tính năng SheetJS Pro, SheetJS CE lấy sai nguồn cũ | Cao | Chỉ permissive MIT/BSD/ISC/Apache-2.0, rà giấy phép từng dependency và dependency con, SheetJS CE từ CDN chính thức ghim phiên bản, giữ LICENSE/NOTICE | Lapis |
| R-07 | Phụ thuộc SEO Google: thuật toán đổi, đối thủ lớn chiếm từ khoá, trang công cụ bị coi thin content | Cao | Nội dung hướng dẫn thật theo cặp định dạng, tốc độ tải tốt, kênh quay lại PWA/share/desktop/cộng đồng, không thủ thuật SEO đen | Lapis + Walter |
| R-08 | Giá/giới hạn gói chưa chốt: định giá sai, free quá hào phóng không ai trả, hoặc meter tính năng lõi làm mất khác biệt | Trung bình | Giữ số là giả định trong docs, cơ chế trần tách khỏi bảng giá, chốt giá trước GĐ3 dựa trên chi phí share/API thật | Walter |
| R-09 | Hiệu năng file lớn: diff treo tab, hết bộ nhớ trình duyệt, người dùng mất phiên đang soạn | Trung bình | Worker + deadline + huỷ, trần theo tầng, benchmark hồi quy, ngưỡng WASM rõ ([ADR-0003](../adr/0003-diff-engine-worker-wasm.md)) | Lapis |
| R-10 | XSS qua nội dung diff/tên file/cell/metadata, file độc hại (zip bomb, PDF/ảnh khai kích thước phi lý, ReDoS) | Cao | Escape mọi render, parser trong worker có trần giải nén, regex có deadline, bộ test payload cố định | Lapis |
| R-11 | Kết quả diff sai lặng lẽ: ignore option nuốt thay đổi, semantic JSON/Excel so sai, chuẩn hoá tiếng Việt làm mất khác biệt thật | Cao | Property test round-trip, corpus tiếng Việt NFC/NFD/có dấu/không dấu, nêu rõ tuỳ chọn đang bật trên giao diện | Lapis |
| R-12 | Đối thủ sao chép định vị privacy/Việt hoá hoặc hạ giá | Trung bình | Khác biệt bền: ignore dấu tiếng Việt, hướng dẫn tình huống Việt Nam, desktop offline, tốc độ ra tính năng theo catalog | Walter |
| R-13 | Chi phí vận hành GĐ3+ vượt doanh thu: lưu trữ share, băng thông, hỗ trợ, thanh toán quốc tế | Trung bình | Hoãn backend tới GĐ3, quota/hết hạn chặt, đo chi phí theo gói trước khi chốt giá | Walter |
| R-14 | Pháp lý dữ liệu khi bán quốc tế: GDPR/quyền xoá dữ liệu, cookie/analytics, thuế thanh toán | Trung bình | Ít dữ liệu server ngay từ kiến trúc, chính sách xoá thật, chốt thị trường trước khi bật thanh toán | Walter |
| R-15 | Dependency ngừng bảo trì (editor, parser Excel/PDF) hoặc lỗ hổng chưa vá | Trung bình | Ghim phiên bản, rà advisory định kỳ, module parser tách rời để thay thế, giữ jsdiff làm fallback khi lên WASM | Lapis |
| R-16 | Desktop đa nền tảng tốn công ký/phát hành/cập nhật, ăn vào nguồn lực web | Thấp | Hoãn Tauri tới GĐ5 khi nhu cầu chứng minh được, dùng chung frontend/core ([ADR-0008](../adr/0008-pwa-tauri-desktop.md)) | Lapis |
| R-17 | Người dùng mất khoá share/lịch sử cục bộ rồi trách sản phẩm không khôi phục được | Trung bình | Cảnh báo rõ khi tạo share/xoá lịch sử, hướng dẫn lưu link đầy đủ gồm fragment, hỗ trợ không hứa khôi phục nội dung mã hoá | Lapis |

## 3. Quyết định phạm vi giảm rủi ro

- Không upload nội dung để xử lý hộ bất kỳ định dạng nào, kể cả DOCX/PPTX
  như đối thủ đang làm trên web; đây là khác biệt cốt lõi và là cam kết
  không được phá lặng lẽ.
- Không quảng cáo/script bên thứ ba trên trang công cụ ở giai đoạn đầu;
  doanh thu dự kiến từ gói Pro/team/API/desktop, giá chưa chốt.
- Không tính năng AI gửi nội dung đi nơi khác nếu không có đồng ý rõ từng
  lần của người dùng (GĐ5, nếu làm).
- Không mở API công khai trước khi quota/rate-limit/chống lạm dụng xong ở GĐ4.

## 4. Rà soát sổ

- Rà soát hằng tháng cùng checklist vận hành ở
  [triển khai và vận hành](deployment-and-operations.md); rủi ro đổi mức độ
  phải ghi lý do và ngày.
- Trước mỗi cổng giai đoạn, rà riêng rủi ro của giai đoạn sắp mở: GĐ2 giấy
  phép parser, GĐ3 share/billing/giá, GĐ4 lạm dụng API/team, GĐ5 ký và
  phát hành desktop.
- Liên quan: [phân tích đối thủ](../01-product/competitor-analysis.md),
  [tài liệu tham khảo](../01-product/research-references.md),
  [chống lạm dụng](../04-security-privacy/abuse-and-rate-limiting.md).
