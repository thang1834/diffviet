# Quy Tắc Git, Pull Request Và Review — DiffViet

> Áp dụng từ bản 1.0.0 cho mọi bề mặt: web Nuxt 4, backend Rust Axum từ
> GĐ3, desktop Tauri 2 ở GĐ5. Catalog 74 tính năng (GĐ0 1–10, GĐ1 11–26,
> GĐ2 27–40, GĐ3 41–52, GĐ4 53–64, GĐ5 65–74), API tổng 65 endpoint.

## 1. Nguyên tắc

- `main` luôn ở trạng thái phát hành được: CI xanh, docs khớp code, không
  tính năng dở dang lộ ra người dùng (dùng cờ tính năng nếu cần merge sớm).
- Mỗi thay đổi đi qua issue → nhánh → PR → CI → review → merge; không đẩy
  thẳng lên `main` trừ sửa docs khẩn cấp được ghi lại.
- Clean-room: không commit code/nội dung sao chép từ đối thủ hay nguồn
  GPL/AGPL/không giấy phép; học hành vi ở mức mô tả, tự viết triển khai.
- Không commit secret/token/khoá thật, dữ liệu thật của người dùng, hay
  fixture lấy từ hợp đồng/hồ sơ thật.

## 2. Issue và Project

- Mỗi tính năng catalog là một issue, nhãn theo giai đoạn/ưu tiên/nhóm;
  issue ghi tiêu chí nghiệm thu và mã TC-… liên quan trong
  [test-cases.md](test-cases.md).
- Lỗi phát hiện trong quá trình làm việc mở issue riêng kèm bước tái hiện;
  lỗi tái diễn bình luận vào issue cũ thay vì mở trùng.
- Quyết định chờ Walter chốt (tên, giá/gói, thị trường, deploy production,
  xoá dữ liệu) gắn nhãn quyết định và không tự triển khai khi chưa có lời.
- Board dự án phản ánh toàn bộ catalog từ đầu, đồng bộ issue/PR đang mở;
  báo cáo tiến độ kèm thời điểm và commit/run cụ thể.

## 3. Nhánh

- Đặt tên: `feat/<số-tính-năng>-<mô-tả-ngắn>`, `fix/<mô-tả>`,
  `docs/<mô-tả>`, `chore/<mô-tả>`; mô tả tiếng Anh kebab-case.
- Nhánh ngắn hạn, rebase/cập nhật từ `main` trước khi mở PR; một nhánh một
  mục đích, không gom thay đổi không liên quan.
- Không xoá nhánh/file/dữ liệu khi chưa được Walter đồng ý, kể cả nhánh đã
  merge trông hiển nhiên thừa.

## 4. Commit

- Conventional Commits tiếng Anh: `feat(diff): add ignore diacritics option`,
  `fix(share): reject expired links`, `docs(adr): propose wasm threshold`.
- Commit nhỏ, mỗi commit một thay đổi mạch lạc và build được; không commit
  kiểu "wip" lên nhánh mở PR.
- Nhắc số tính năng/issue khi liên quan; thay đổi đảo ngược quyết định cũ
  phải kèm ADR mới hoặc cập nhật ADR trong `docs/adr/`.

## 5. Pull request

PR phải có:

- Mô tả: làm gì, vì sao, thuộc tính năng/giai đoạn nào, phạm vi không làm.
- Cách kiểm chứng: test đã chạy, mã TC-…, benchmark nếu chạm engine/parser,
  ảnh chụp nếu đổi giao diện.
- Tác động privacy: có thêm lời gọi mạng/script bên thứ ba/dependency nào
  không; nếu có, giải trình và cập nhật docs liên quan.
- Giấy phép dependency mới (chỉ permissive MIT/BSD/ISC/Apache-2.0; SheetJS
  CE từ nguồn chính thức, ghim phiên bản).
- Docs cập nhật cùng PR khi hành vi/ngưỡng/giới hạn thay đổi; số giả định
  ghi rõ giả định/chưa chốt.

## 6. CI và cổng merge

- CI mỗi PR: lint, type-check, unit/property test, kiểm link docs, ngân
  sách bundle trang công cụ, kiểm chứng privacy network cho luồng diff.
- PR chạm diff engine/parser/render: thêm benchmark hồi quy file lớn; chậm
  hơn baseline > 20% phải giải trình hoặc tối ưu — xem
  [kế hoạch kiểm thử](test-plan.md).
- Chỉ merge khi CI xanh trên đúng commit đầu PR và đã kiểm chứng trực tiếp
  kết quả run, không merge theo báo cáo truyền miệng. CI đỏ do flake phải
  có bằng chứng flake và issue theo dõi; merge qua CI đỏ là quyết định của
  Walter, ghi lại trong PR.
- Kiểm thử đầy đủ (E2E toàn bộ, benchmark đêm, kiểm tra đa trình duyệt)
  chạy trước phát hành theo
  [quy tắc phát hành](../06-operations-customers/app-release-rules.md).

## 7. Migration và dữ liệu (từ GĐ3)

- Migration PostgreSQL đánh số tăng dần, không sửa migration đã phát hành;
  migration phá vỡ tương thích tách bước mở rộng/thu hẹp.
- Dữ liệu share là ciphertext: migration không được cần đọc nội dung rõ;
  thay đổi định dạng mã hoá phải có kế hoạch tương thích link cũ hoặc hết
  hạn tự nhiên theo [ADR-0005](../adr/0005-share-link-encryption-expiry.md).
- Xoá dữ liệu người dùng (hết hạn share, xoá tài khoản) là hành động thật,
  có test chứng minh xoá, không chỉ ẩn khỏi giao diện.

## 8. Checklist review

- [ ] Đúng phạm vi issue/tính năng, không kéo tính năng giai đoạn sau vào sớm.
- [ ] Diff đúng đắn: có test round-trip/ignore option/tổ hợp tuỳ chọn liên quan.
- [ ] Privacy: không lời gọi mạng mang nội dung/tên file, analytics đúng
  danh mục cho phép, không script bên thứ ba mới chưa duyệt.
- [ ] Bảo mật: escape mọi render nội dung người dùng, trần kích thước/giải
  nén, regex người dùng có deadline chống ReDoS, token share đủ entropy.
- [ ] Hiệu năng: tác vụ nặng trong worker, huỷ được, benchmark không hồi quy.
- [ ] Tiếng Việt: chuỗi hiển thị qua i18n, lỗi plain tiếng Việt, dấu hiển
  thị đúng, NFC/NFD xử lý theo quy ước.
- [ ] Giấy phép dependency và attribution đầy đủ; không GPL/AGPL.
- [ ] Docs/ADR/changelog cập nhật; link nội bộ không hỏng; số giả định ghi rõ.
- [ ] Phần chưa kiểm chứng được ghi thẳng trong PR, không tuyên bố quá bằng chứng.

## 9. Phát hành và quay lui

- Phát hành theo [quy tắc phát hành](../06-operations-customers/app-release-rules.md):
  đánh số phiên bản từ 1.0.0, ghi chú phát hành kèm kết quả kiểm chứng
  privacy và benchmark.
- Deploy production chỉ khi Walter có lời; quay lui phải giữ được dữ liệu
  cục bộ của người dùng và link share còn hạn (từ GĐ3).
- Sau phát hành kiểm chứng bản live thật (trang công cụ, PWA offline, một
  lượt diff mẫu) rồi mới báo cáo xong, kèm thời điểm và phiên bản/commit.
