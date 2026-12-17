# Định hướng thiết kế DiffViet

Tài liệu này tóm tắt định hướng thiết kế của DiffViet và trỏ tới đặc tả
chi tiết trong `docs/02-design-frontend/`. Khi có mâu thuẫn, đặc tả chi
tiết trong `docs/02` là nguồn chuẩn.

> Trạng thái: tài liệu khởi tạo 17/12/2026, GĐ0+GĐ1 đang triển khai mã nguồn giao diện.
> Tên DiffViet đã được Walter chốt 17/12/2026. Thiết kế clean-room, độc lập —
> không sao chép giao diện của Diffchecker hay đối thủ nào.

## Đặc tả chi tiết

| Tài liệu | Nội dung |
|---|---|
| [design-principles.md](docs/02-design-frontend/design-principles.md) | Nguyên tắc sản phẩm, UI/UX, privacy, hiệu năng |
| [frontend-requirements.md](docs/02-design-frontend/frontend-requirements.md) | Editor hai pane, merge view, trạng thái rỗng/lỗi/file lớn |
| [ui-design-rules.md](docs/02-design-frontend/ui-design-rules.md) | Bố cục, màu diff, typography, accessibility, design token |
| [validation-rules.md](docs/02-design-frontend/validation-rules.md) | Giới hạn kích thước/loại file/mã hoá và thông báo lỗi tiếng Việt |

Luồng người dùng: [user-flows.md](docs/01-product/user-flows.md). Thuật
ngữ: [glossary.md](docs/01-product/glossary.md).

## Ba bề mặt, một hệ thống

1. **Trang công cụ SEO (người lạ từ tìm kiếm).** Mở là dùng ngay: hai ô
   dán/kéo-thả file, nút so sánh, không tường đăng nhập, tải nhanh trên
   mobile. Mỗi cặp định dạng một trang đích có hướng dẫn ngắn tiếng Việt.
2. **Không gian làm việc diff (người dùng quay lại).** Editor hai pane,
   điều hướng thay đổi, merge, lịch sử cục bộ, profile cài đặt. Ưu tiên
   mật độ thông tin vừa phải, phím tắt, dark mode, đọc diff dài không mỏi.
3. **Quản trị/team/API (giai đoạn sau).** Share link, workspace, API key,
   quota. Ưu tiên rõ ràng về quyền, hạn hết hạn và mức sử dụng; không bao
   giờ hiển thị nội dung diff của người khác trong màn hình quản trị.

## Nguyên tắc thị giác và tương tác

- Màu thêm/xoá/sửa phân biệt bằng **màu + ký hiệu + nhãn** (không chỉ màu)
  để người mù màu vẫn đọc được; tương phản đạt WCAG AA cho text diff.
- Chỉ thị privacy hiện diện nhưng không phô trương: một dòng trạng thái
  "Xử lý trên máy của bạn — không gửi dữ liệu" kèm liên kết giải thích,
  đổi trạng thái thật khi người dùng chủ động share/lưu đám mây.
- Trạng thái file lớn/đang tính/lỗi là thiết kế hạng nhất: tiến trình,
  nút huỷ, thông báo lỗi tiếng Việt nói rõ nguyên nhân và cách xử lý
  (file quá lớn → gợi ý chia nhỏ hoặc desktop), không treo tab im lặng.
- Tiếng Việt là ngôn ngữ mặc định của giao diện; thuật ngữ kỹ thuật giữ
  tiếng Anh khi quen thuộc (diff, merge, commit) và giải thích trong
  glossary. Định danh code/comment tiếng Anh chuyên nghiệp.
- Bundle trang công cụ là ngân sách cứng: editor nặng nạp lười, trang đích
  SEO không gánh toàn bộ thư viện parse mọi định dạng.
