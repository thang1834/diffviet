# Quy Tắc Phát Hành Ứng Dụng — DiffViet

> Sản phẩm mới bắt đầu ở phiên bản **1.0.0**. Bề mặt theo giai đoạn: web +
> PWA từ GĐ0, backend/API từ GĐ3, desktop Tauri 2 ở GĐ5. Catalog 74 tính
> năng, API tổng 42 endpoint. Deploy production chỉ khi Walter có lời.

## 1. Nguyên tắc

- Mỗi phát hành phải kiểm chứng được: phiên bản, commit, kết quả CI/test,
  benchmark, kiểm chứng privacy 0 byte — ghi trong ghi chú phát hành.
- Không phát hành tính năng giai đoạn sau lẫn vào bản hiện tại khi chưa qua
  cổng giai đoạn trong
  [checklist sẵn sàng](../05-quality-process/coding-readiness-checklist.md).
- Thay đổi phá vỡ cam kết privacy, định dạng share hoặc API công khai phải
  có ADR và thông báo trước cho người dùng bị ảnh hưởng.
- Phần chưa kiểm chứng ghi thẳng trong ghi chú phát hành, không tuyên bố
  quá bằng chứng (ví dụ chưa thử trên trình duyệt/máy cụ thể).

## 2. Đánh số phiên bản và kênh

- Semantic Versioning: `MAJOR.MINOR.PATCH`, khởi đầu 1.0.0 cho bản phát
  hành đầu tiên của sản phẩm mới.
- Web/PWA và desktop dùng chung số phiên bản sản phẩm; backend ghi phiên
  bản triển khai riêng nhưng tương thích theo mục 5.
- Kênh: `stable` cho người dùng thật; `preview` cho bản xem trước nội bộ/
  người dùng thử nghiệm đồng ý; không đẩy bản preview thành stable lặng lẽ.
- Ghi chú phát hành tiếng Việt (và tiếng Anh khi có thị trường en), nêu
  tính năng mới theo số catalog, sửa lỗi, thay đổi giới hạn/gói nếu có.

## 3. Web/PWA

- Phát hành qua CDN theo [triển khai và vận hành](deployment-and-operations.md):
  prerender đầy đủ, kiểm sitemap/hreflang, ngân sách bundle trang công cụ.
- Service worker cập nhật an toàn: không làm mất phiên diff đang mở; người
  dùng offline nhận bản mới ở lần online tiếp theo.
- Kiểm chứng live sau phát hành: trang công cụ chính, một lượt diff mẫu,
  offline PWA, trang SEO mới (nếu có) hiển thị đúng nội dung.
- Quay lui web bằng bản build trước; sự cố privacy tắt tính năng gây ra ngay,
  không chờ chu kỳ phát hành.

## 4. Desktop Tauri (GĐ5)

- Bản cài Windows/macOS/Linux ký số theo nền tảng; kênh cập nhật kiểm chứng
  chữ ký trước khi áp, người dùng hoãn cập nhật được và dùng offline tiếp.
- Desktop dùng chung frontend và diff core với web; tính năng chỉ-desktop
  (thư mục, file rất lớn) ghi rõ trong ghi chú phát hành.
- Rút bản lỗi khỏi kênh cập nhật là thao tác vận hành được phép làm ngay;
  quay lui giữ dữ liệu cục bộ và lịch sử trên máy.
- Kiểm thử phát hành desktop gồm cài mới, nâng cấp từ bản trước, gỡ cài đặt
  không để lại dữ liệu ngoài ý muốn.

## 5. Tương thích API ngược (từ GĐ3)

- API `/api/v1` tổng đích 42 endpoint; trong cùng major không xoá/đổi nghĩa
  trường, chỉ thêm trường tuỳ chọn — [đặc tả API](../03-backend-data/api-specification.md).
- Share link còn hạn phải mở được qua các bản phát hành; đổi định dạng mã
  hoá theo [ADR-0005](../adr/0005-share-link-encryption-expiry.md) phải đọc
  được bản cũ hoặc chờ hết hạn tự nhiên.
- API key và webhook GĐ4: thay đổi payload webhook tăng phiên bản sự kiện,
  giữ bản cũ trong cửa sổ chuyển đổi đã thông báo.
- Client cũ (PWA chưa cập nhật, desktop cũ) gặp API mới phải lỗi rõ ràng
  bằng tiếng Việt kèm hướng cập nhật, không hỏng lặng lẽ.

## 6. Quay lui bản lỗi

| Tình huống | Hành động |
|---|---|
| Lỗi giao diện/engine không mất dữ liệu | Quay lui web/kênh desktop, phát bản vá |
| Lỗi làm sai kết quả diff | Rút bản ngay, thông báo rõ phạm vi ảnh hưởng, bổ sung test hồi quy |
| Nghi ngờ rò nội dung người dùng | Tắt tính năng/script liên quan ngay, xử lý sự cố privacy, truyền thông minh bạch |
| Lỗi share/API phía server | Quay lui backend trong cửa sổ tương thích schema, giữ link còn hạn mở được |
| Lỗi thanh toán/gói | Tắt checkout mới, giữ quyền gói hiện tại, đối soát trước khi mở lại |

## 7. Checklist phát hành

- [ ] CI xanh trên đúng commit phát hành, kiểm chứng trực tiếp kết quả run.
- [ ] Test case của giai đoạn chạy xong, kết quả ghi theo mã TC-… trong
  [test-cases.md](../05-quality-process/test-cases.md).
- [ ] Kiểm chứng privacy network 0 byte đạt cho mọi định dạng trong bản.
- [ ] Benchmark hồi quy file lớn không vượt ngưỡng; bundle trang công cụ
  trong ngân sách.
- [ ] Docs, trang SEO, chính sách privacy khớp hành vi bản mới; số giả định
  (giá/giới hạn) không bị viết thành đã chốt.
- [ ] Ghi chú phát hành + changelog cập nhật; Walter duyệt cổng deploy.
- [ ] Kiểm chứng live sau phát hành và báo cáo kèm thời điểm, phiên bản, commit.
