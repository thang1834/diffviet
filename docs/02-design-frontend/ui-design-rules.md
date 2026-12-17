# Quy tắc thiết kế UI — DiffViet (tên tạm)

> Token và bảng màu gốc ở [DESIGN.md](../../DESIGN.md); file này là quy tắc
> áp dụng. Tên DiffViet là tên tạm chờ Walter chốt. Giao diện clean-room,
> không sao chép bố cục/màu sắc nhận diện của công cụ so sánh khác.

## 1. Nguyên tắc chung

- Nội dung diff là trung tâm: chrome giao diện tối giản, một thanh công cụ
  chính, tuỳ chọn nâng cao trong panel thu gọn.
- Nhất quán xuyên định dạng: cùng màu/ký hiệu cho thêm, xoá, sửa ở text,
  JSON, Excel, PDF, ảnh và thư mục.
- Mọi hành động có phản hồi trong 100 ms (trạng thái bấm, spinner cục bộ
  hoặc thông báo), kể cả khi tác vụ thật chạy trong worker.
- Không dùng màu làm tín hiệu duy nhất; luôn kèm ký hiệu `+`/`−`/`~`,
  nhãn chữ hoặc họa tiết.

## 2. Bố cục và điều hướng

- Đầu trang: tên sản phẩm, điều hướng công cụ theo định dạng, chọn ngôn
  ngữ vi/en, chuyển sáng/tối, trạng thái tài khoản (từ GĐ3).
- Vùng làm việc: thanh tuỳ chọn so sánh → hai pane (hoặc unified) → thanh
  tóm tắt/điều hướng khối thay đổi cố định khi cuộn.
- Trang công cụ SEO: phần hướng dẫn/ví dụ nằm dưới vùng làm việc, không
  chen giữa hai pane; người dùng vào là so được ngay.
- Màn hẹp (< 768 px): pane xếp dọc có nhãn "Bản gốc/Bản mới" dính khi cuộn,
  hoặc unified mặc định; thanh công cụ cuộn ngang có kiểm soát, không vỡ layout.
- Không cuộn ngang toàn trang; cuộn ngang chỉ trong pane code khi tắt wrap.

## 3. Màu sắc diff

| Ý nghĩa | Ký hiệu | Yêu cầu |
|---|---|---|
| Dòng/ô thêm | `+` | Nền xanh lá nhạt, chữ tương phản AA, bản dark riêng |
| Dòng/ô xoá | `−` | Nền đỏ nhạt, gạch ngang chỉ ở mức từ/ký tự khi cần |
| Dòng/ô sửa | `~` | Nền vàng/hổ phách nhạt, phân biệt được với thêm/xoá |
| Tinh chỉnh trong dòng | — | Nền đậm hơn cùng họ màu, không đổi màu chữ gây khó đọc |
| Khối đang chọn | — | Viền/focus rõ, không chỉ đổi nền |
| Dòng không đổi đã fold | `⋯` | Nền trung tính, ghi số dòng đã ẩn, bấm để mở |

- Kiểm mù màu đỏ–xanh: thêm/xoá phân biệt thêm bằng ký hiệu, vị trí pane
  và độ sáng nền khác nhau; có tuỳ chọn bảng màu thân thiện mù màu.
- Syntax highlight không được tranh chấp với nền diff: token màu giữ độ
  tương phản trên cả ba nền thêm/xoá/sửa, sáng và tối.

## 4. Chữ và mật độ

- Font giao diện: sans hỗ trợ tiếng Việt đầy đủ dấu; font code: monospace
  có dấu tiếng Việt và phân biệt rõ `0/O`, `1/l/I`.
- Cỡ chữ nội dung diff điều chỉnh được (nhỏ/vừa/lớn), lưu cục bộ; mặc định
  dễ đọc trên màn hình thường, không ép mật độ kiểu IDE.
- Số dòng, số liệu tóm tắt dùng chữ số tabular để không nhảy layout.
- Nhãn, nút, thông báo bằng tiếng Việt ngắn gọn, động từ rõ: "So sánh",
  "Lấy từ bản mới", "Ẩn dòng không đổi". Chuỗi tiếng Anh tương đương khi
  chuyển ngôn ngữ, không để sót chuỗi cứng.

## 5. Thành phần đặc thù

- **Pane nhập liệu:** nhãn phía, tên file + kích thước + encoding sau khi
  tải, nút xoá phía, vùng kéo-thả đổi trạng thái khi file lơ lửng phía trên.
- **Thanh tuỳ chọn:** nhóm theo ý nghĩa (độ chính xác, bỏ qua, hiển thị),
  trạng thái bật/tắt đọc được không cần hover; đổi tuỳ chọn tính lại có
  chỉ báo, không nhấp nháy toàn vùng.
- **Điều hướng khối:** nút trước/sau, bộ đếm "khối 3/17", overview ruler
  dọc mép pane; trên màn hẹp rút thành thanh dưới.
- **Bảng Excel/CSV:** hàng/cột cố định khi cuộn, ô đổi có viền + ký hiệu,
  lọc "chỉ hiện hàng đổi" là công tắc rõ ràng.
- **Ảnh:** thanh trượt slider kéo được bằng bàn phím, nhãn phần trăm lệch,
  nút đổi chế độ (cạnh nhau/slider/fade/highlight) dạng nhóm chọn một.
- **Cây thư mục/JSON:** thu gọn theo cấp, trạng thái từng nút bằng biểu
  tượng + chữ, tìm kiếm trong cây không làm mất trạng thái mở/đóng.

## 6. Hành động và xác nhận

- Hành động phá huỷ (xoá cả hai phía, xoá lịch sử, thu hồi share link)
  phải xác nhận nêu rõ hậu quả, hoặc hoàn tác được trong thời gian hợp lý.
- Merge toàn bộ phải xem trước số khối sẽ áp dụng; merge từng khối không
  cần hộp thoại nhưng có undo.
- Nút chính mỗi màn hình chỉ một: "So sánh" khi chưa có kết quả, sau đó
  hành động chính chuyển theo ngữ cảnh (sao chép/xuất/chia sẻ).
- Trạng thái vô hiệu hoá kèm lý do khi hover/focus (ví dụ "Cần nội dung ở
  ít nhất một phía"), không để nút xám câm.

## 7. Trạng thái màn hình

Tuân theo bảng trạng thái ở [yêu cầu frontend](frontend-requirements.md):
rỗng, đang tính (tiến trình + huỷ), file lớn (cảnh báo + chế độ rút gọn),
lỗi (nguyên nhân + cách xử lý), không khác biệt (kèm tuỳ chọn đang bật),
ngoại tuyến. Không dùng trang lỗi trắng, không toast cho lỗi cần hành động
— lỗi gắn với vùng gây lỗi và giữ nguyên dữ liệu người dùng đã nhập.

## 8. Biểu mẫu và tài khoản (từ GĐ3)

- Đăng ký/đăng nhập/share: nhãn trên trường, lỗi dưới trường bằng tiếng
  Việt, không xoá dữ liệu đã nhập khi lỗi.
- Tạo share link: hiển thị rõ thời hạn, có/không mật khẩu, cảnh báo "ai có
  link và khoá trong link đều xem được" trước khi tạo; sao chép link có
  phản hồi đã sao chép.
- Mọi giới hạn gói hiển thị kèm ghi chú khi là **giả định chưa chốt** trong
  giai đoạn docs; bản phát hành chỉ hiển thị số đã chốt ở
  [giá và gói](../01-product/pricing-and-packages.md).

## 9. Định dạng dữ liệu Việt Nam

- Số: dấu chấm phân cách nghìn, dấu phẩy thập phân trong giao diện tiếng
  Việt (ví dụ 1.234 dòng, 98,5%); giao diện tiếng Anh theo locale en.
- Ngày giờ share/lịch sử: `dd/MM/yyyy HH:mm`, kèm múi giờ khi hiển thị hạn
  hết hạn cho người ở múi khác.
- Kích thước file: KB/MB với một chữ số thập phân khi cần; không hiển thị
  byte thô trừ chi tiết kỹ thuật.

## 10. Khả năng tiếp cận và responsive

- Tương phản WCAG 2.2 AA, focus ring luôn thấy, vùng bấm tối thiểu 40 px
  trên cảm ứng, không phụ thuộc hover.
- Zoom trình duyệt 200% không mất chức năng; layout một cột ở màn hẹp vẫn
  giữ đủ điều hướng khối và merge.
- `prefers-reduced-motion` tắt animation chuyển cảnh; chế độ blink ảnh
  không tự chạy.

## 11. Hiệu năng giao diện

- Virtual scroll cho diff dài; fold dòng không đổi; không render toàn bộ
  cây JSON/bảng Excel khi dữ liệu lớn.
- Ảnh xem trước dùng bản thu nhỏ cho slider/fade, bản gốc chỉ khi phóng to.
- Lazy-load parser và editor nặng theo định dạng đang mở.

## 12. Quy trình duyệt thiết kế

- Màn hình mới phải có đủ trạng thái rỗng/đang tính/lỗi/file lớn/không
  khác biệt và bản dark mode trước khi coi là xong.
- Kiểm trực quan trên màn rộng, màn hẹp, sáng/tối và với nội dung tiếng
  Việt có dấu dài; ghi quyết định lệch quy tắc vào ADR liên quan.
