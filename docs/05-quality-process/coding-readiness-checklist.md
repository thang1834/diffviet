# Checklist Sẵn Sàng Trước Khi Code — DiffViet

> Cổng giai đoạn cho catalog 74 tính năng (GĐ0 1–10, GĐ1 11–26, GĐ2 27–40,
> GĐ3 41–52, GĐ4 53–64, GĐ5 65–74) và API tổng 65 endpoint từ GĐ3. Phiên bản
> khởi đầu 1.0.0. Mục nào ghi "Walter chốt" thì chưa chốt là chưa qua cổng,
> không tự suy diễn thay.

## 1. Nguyên tắc cổng giai đoạn

- Chỉ code tính năng thuộc giai đoạn đang mở; tính năng giai đoạn sau chỉ
  được chuẩn bị ở mức docs/ADR, không dựng hạ tầng "cho có" (đặc biệt:
  không backend trước GĐ3, không Tauri trước GĐ5 trừ spike có thời hạn).
- Mỗi giai đoạn qua cổng khi: docs của giai đoạn đủ để code không phải đoán,
  test case TC-… tương ứng đã có, tiêu chí nghiệm thu viết xong.
- Quyết định nền tảng/giá/thị trường chờ Walter chốt; quyết định kỹ thuật
  trong phạm vi đã duyệt thì tự triển khai và báo cáo theo từng việc xong.

## 2. Quyết định phải chốt trước GĐ0/GĐ1

- [ ] Tên sản phẩm chính thức (DiffViet đã chốt tên), kiểm tra trùng thương
  hiệu/domain/GitHub; không dùng tên trùng thương hiệu đối thủ.
- [ ] Thị trường và thứ tự ngôn ngữ: tiếng Việt trước hay song song vi/en;
  kéo theo SEO và thanh toán về sau.
- [ ] Public/private repo và giấy phép mã nguồn.
- [ ] Cam kết privacy công khai: client-side 100% kể cả DOCX/XLSX/PDF/ảnh,
  0 byte nội dung tải lên ở luồng diff thường — [ADR-0001](../adr/0001-client-side-first.md).
- [ ] Phạm vi MVP: GĐ1 chỉ text/code hay kéo thêm JSON/CSV từ GĐ2 lên.
- [ ] Editor: CodeMirror 6 hay Monaco theo benchmark bundle/mobile/merge —
  [ADR-0004](../adr/0004-editor-codemirror-vs-monaco.md).
- [ ] Diff engine khởi đầu jsdiff trong Web Worker và ngưỡng xét WASM —
  [ADR-0003](../adr/0003-diff-engine-worker-wasm.md).
- [ ] Giá và giới hạn gói: hiện là giả định trong
  [giá và gói](../01-product/pricing-and-packages.md); chốt trước GĐ3, không
  chặn GĐ0–GĐ2 vì cơ chế trần tách khỏi bảng giá.

## 3. Tài liệu bắt buộc trước khi code từng phần

- [ ] Trang công cụ/SEO: [SEO và nội dung](../06-operations-customers/seo-and-content-strategy.md),
  [ADR-0002](../adr/0002-nuxt4-prerender-seo.md), [ADR-0009](../adr/0009-seo-tool-pages-i18n.md).
- [ ] Diff engine: [engine và thuật toán](../03-backend-data/diff-engine-and-algorithms.md),
  [định dạng nhập/xuất](../03-backend-data/import-export-formats.md).
- [ ] Giao diện: [nguyên tắc thiết kế](../02-design-frontend/design-principles.md),
  [yêu cầu frontend](../02-design-frontend/frontend-requirements.md),
  [quy tắc UI](../02-design-frontend/ui-design-rules.md),
  [quy tắc kiểm chứng đầu vào](../02-design-frontend/validation-rules.md).
- [ ] Bảo mật/privacy: [quy tắc bảo mật](../04-security-privacy/security-rules.md),
  [xử lý dữ liệu](../01-product/privacy-and-data-handling.md),
  [chống lạm dụng](../04-security-privacy/abuse-and-rate-limiting.md).
- [ ] Backend GĐ3: [kiến trúc](../03-backend-data/architecture.md),
  [mô hình dữ liệu](../03-backend-data/data-model.md),
  [đặc tả API](../03-backend-data/api-specification.md),
  [mã lỗi API](../03-backend-data/api-error-codes.md),
  [ma trận phân quyền](../04-security-privacy/rbac-permission-matrix.md).
- [ ] Kiểm thử: [kế hoạch kiểm thử](test-plan.md), [test case](test-cases.md),
  [yêu cầu phi chức năng](nonfunctional-requirements.md).

## 4. Môi trường và công cụ

- [ ] Node/pnpm (hoặc trình quản lý gói đã chốt) ghim phiên bản, lockfile
  commit vào repo; Nuxt 4 + Nuxt UI v4 dựng được bản prerender.
- [ ] CI chạy: lint, type-check, unit test, kiểm link docs, ngân sách
  bundle trang công cụ; benchmark hồi quy khi chạm engine.
- [ ] Corpus file mẫu và script sinh dữ liệu kiểm thử có sẵn, gồm tiếng Việt
  NFC/NFD/có dấu/không dấu theo [kế hoạch kiểm thử](test-plan.md).
- [ ] Kiểm chứng privacy network chạy được trong E2E ngay từ GĐ0, không đợi
  tới khi có tính năng share.
- [ ] Danh sách thư viện dự kiến kèm giấy phép đã rà: chỉ permissive
  (MIT/BSD/ISC/Apache-2.0); cấm GPL/AGPL và repo không giấy phép; SheetJS CE
  lấy từ nguồn chính thức và ghim phiên bản — chi tiết ở
  [tài liệu tham khảo](../01-product/research-references.md).

## 5. Dữ liệu thử và nghiệm thu

- [ ] Fixture tự soạn/sinh tự động, không đưa hợp đồng/hồ sơ thật của người
  dùng vào repo kiểm thử.
- [ ] Tiêu chí nghiệm thu MVP đo được: [tiêu chí nghiệm thu](../01-product/mvp-acceptance-criteria.md).
- [ ] Máy/trình duyệt nghiệm thu gồm máy yếu và Cốc Cốc, không chỉ máy dev.
- [ ] Kịch bản offline PWA và file lớn có người chạy thử thủ công mỗi giai đoạn.

## 6. Tiêu chí bắt đầu từng giai đoạn

| Giai đoạn | Điều kiện bắt đầu |
|---|---|
| GĐ0 (1–10) | Tên tạm dùng được cho docs, stack Nuxt 4 chốt, khung trang công cụ + CI + privacy test |
| GĐ1 (11–26) | Editor và engine chốt theo benchmark, corpus text/tiếng Việt sẵn, TC-101…TC-120 viết xong |
| GĐ2 (27–40) | Giấy phép từng parser đã rà, trần file từng định dạng khai trong docs, TC-201…TC-215 sẵn |
| GĐ3 (41–52) | Walter chốt giá/gói/thị trường thanh toán, ADR-0005/0006/0010 được duyệt, mô hình dữ liệu + API xong |
| GĐ4 (53–64) | GĐ3 ổn định, ma trận phân quyền team/API xong, chính sách quota/rate-limit chốt |
| GĐ5 (65–74) | Web có người dùng thật, nhu cầu desktop/file lớn chứng minh được, kế hoạch ký/phát hành đa nền tảng |

## 7. Việc cấm trước khi qua cổng

- Không upload nội dung người dùng lên server để "xử lý hộ" bất kỳ định dạng
  nào, kể cả tạm thời; muốn đổi phải sửa cam kết privacy công khai trước và
  được Walter duyệt.
- Không gắn analytics/script bên thứ ba đọc được DOM editor; không gửi nội
  dung/tên file trong sự kiện đo lường.
- Không copy code/giao diện/nội dung của đối thủ; clean-room tuyệt đối, chỉ
  học hành vi và tính năng ở mức mô tả.
- Không tự deploy production, không xoá dữ liệu/branch/file khi chưa có lời
  Walter; không chốt giá/tên/thị trường thay Walter.
- Không thêm dependency GPL/AGPL/không giấy phép, không dùng tính năng trả
  phí của thư viện (ví dụ SheetJS Pro) khi chưa mua giấy phép.

## 8. RACI đề xuất

| Việc | Walter | Lapis |
|---|---|---|
| Tên, thị trường, giá/gói, deploy production, xoá dữ liệu | Chốt | Đề xuất kèm phương án và hệ quả |
| Kiến trúc, thuật toán, thư viện permissive, test, CI | Được báo cáo | Tự triển khai trong phạm vi đã duyệt |
| Cam kết privacy công khai và thay đổi của nó | Chốt | Soạn, kiểm chứng bằng test network |
| Phát hành bản mới | Chốt cổng phát hành | Chuẩn bị checklist, ghi chú, kết quả kiểm chứng |

## 9. Cổng chất lượng tổng hợp

Trước khi tuyên bố một giai đoạn xong: CI xanh trên commit cụ thể, test case
của giai đoạn chạy và ghi kết quả, benchmark không hồi quy quá ngưỡng,
kiểm chứng privacy 0 byte đạt, docs cập nhật cùng PR, phần chưa kiểm chứng
ghi rõ. Quy tắc nhánh/review ở [git và review](git-and-review-rules.md),
quy ước mã ở [conventions](conventions.md).
