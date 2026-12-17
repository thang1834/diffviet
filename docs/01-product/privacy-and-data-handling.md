# Quyền riêng tư và xử lý dữ liệu — DiffViet (tên tạm)

> Đây là cam kết sản phẩm cốt lõi, không phải trang pháp lý. Chính sách
> quyền riêng tư công khai và điều khoản sử dụng sẽ viết riêng trước khi ra
> mắt, khớp với tài liệu này. Thời hạn/limit cụ thể nhắc ở đây là
> **giả định — chưa chốt** nếu ghi như vậy.
> Liên quan: [BRD](brd.md) · [yêu cầu](requirements.md) ·
> [ADR-0001](../adr/0001-client-side-first.md) ·
> [ADR-0005](../adr/0005-share-link-encryption-expiry.md) ·
> [privacy-and-compliance](../04-security-privacy/privacy-and-compliance.md) ·
> [security-rules](../04-security-privacy/security-rules.md)

## 1. Cam kết nền

**Nội dung người dùng so sánh không rời khỏi máy của họ**, trừ hai trường
hợp người dùng chủ động và được báo rõ trước khi thực hiện:

1. Tạo **share link**: nội dung được mã hoá phía client trước khi gửi; máy
   chủ chỉ giữ blob mã hoá và không có khoá để đọc.
2. Gọi **API** bằng API key của chính khách hàng (GĐ4): nội dung được gửi
   tới máy chủ để xử lý theo yêu cầu của khách hàng; điều này ghi rõ trong
   tài liệu API, không áp dụng cho web/desktop.

Mọi định dạng — text/code, JSON/YAML/CSV, Excel, PDF, ảnh, Word/PowerPoint,
thư mục — đều phân tích và so sánh tại trình duyệt hoặc desktop. Không có
"bước chuyển đổi phía máy chủ" lặng lẽ cho bất kỳ định dạng nào; đây là điểm
khác biệt có chủ đích so với đối thủ phải upload Word/PowerPoint để convert
(xem [competitor-analysis.md](competitor-analysis.md)).

## 2. Dữ liệu nào không bao giờ rời máy

| Dữ liệu | Xử lý | Rời máy? |
|---|---|---|
| Text dán vào, file kéo-thả (mọi định dạng) | Parse + diff trong Web Worker/desktop | Không |
| Mật khẩu mở PDF/file mã hoá | Dùng tại máy để giải mã | Không |
| Kết quả diff, bản merge | Hiển thị/xuất file tại máy | Không, trừ share/API chủ động |
| Lịch sử cục bộ, profiles cục bộ | Lưu trữ trình duyệt/thiết bị (IndexedDB/local storage) | Không, trừ khi bật đồng bộ GĐ3 |
| Tên file, đường dẫn thư mục | Hiển thị tại máy | Không gửi kèm analytics |
| Nội dung comment trên share | Mã hoá cùng blob share | Chỉ dạng mã hoá |

Hệ quả kỹ thuật bắt buộc: analytics, error reporting và mọi script bên thứ
ba **không được đọc DOM của editor, nội dung file hay tên file**; CSP chặt;
không script quảng cáo đọc trang (giả định không quảng cáo — chưa chốt, xem
[pricing-and-packages.md](pricing-and-packages.md)). Kiểm chứng bằng test
mạng trong [test-plan.md](../05-quality-process/test-plan.md): thực hiện đủ
loại diff và khẳng định không request nào chứa nội dung người dùng.

## 3. Share link mã hoá + hết hạn (GĐ3)

Thiết kế theo [ADR-0005](../adr/0005-share-link-encryption-expiry.md):

- **Mã hoá phía client:** trình duyệt sinh khoá ngẫu nhiên, mã hoá nội dung
  diff (và comment) bằng thuật toán đối xứng chuẩn của Web Crypto trước khi
  gửi. Khoá nằm trong **fragment của URL** (phần sau dấu `#`), phần này
  trình duyệt không gửi lên máy chủ trong HTTP request.
- **Máy chủ chỉ lưu:** blob mã hoá, thời điểm tạo/hết hạn, kích thước,
  metadata tối thiểu để vận hành (chủ sở hữu, trạng thái thu hồi). Máy chủ
  không có khoá, không đọc được nội dung, kể cả quản trị viên hệ thống.
- **Hết hạn mặc định:** mọi share đều có thời hạn; thời hạn mặc định và tối
  đa theo gói là giả định — chưa chốt (đề xuất khởi điểm: mặc định 7 ngày,
  tối đa 30 ngày ở Free — giả định). Không có tuỳ chọn "không bao giờ hết
  hạn" ở giả định hiện tại. Hết hạn thì blob bị xoá khỏi lưu trữ, không chỉ
  ẩn link.
- **Thu hồi:** chủ share xoá link bất cứ lúc nào; xoá là xoá blob.
- **Mật khẩu tuỳ chọn:** lớp bảo vệ thêm phía client; quên mật khẩu/khoá thì
  không khôi phục được nội dung — giao diện phải nói rõ điều này trước khi
  tạo link, vì chính chúng ta cũng không đọc được.
- **Token link entropy cao**, không đoán được; rate-limit chống brute-force
  và quota chống lạm dụng lưu trữ theo
  [abuse-and-rate-limiting.md](../04-security-privacy/abuse-and-rate-limiting.md)
  và [ADR-0010](../adr/0010-abuse-quota-rate-limit.md).
- **Giới hạn kích thước share** theo gói (giả định — chưa chốt); diff lớn
  hơn giới hạn được hướng sang xuất file báo cáo tự chứa.

Trước GĐ3 (MVP không backend), chia sẻ thay bằng xuất file báo cáo
HTML/PDF/patch tự chứa do người dùng tự gửi — không qua máy chủ DiffViet.

## 4. Tài khoản, lịch sử đồng bộ và thanh toán (GĐ3+)

- Dữ liệu tài khoản tối thiểu: email, băm mật khẩu (thuật toán băm mạnh
  chuẩn hiện hành) hoặc định danh OAuth, cài đặt, trạng thái gói.
- Lịch sử diff đồng bộ chỉ gồm mục người dùng **chủ động lưu**; mặc định
  lịch sử ở cục bộ. Mục đồng bộ lưu dạng mã hoá phía client nếu khả thi với
  trải nghiệm đa thiết bị — quyết định kỹ thuật ghi ở
  [data-model.md](../03-backend-data/data-model.md), không lặng lẽ hạ chuẩn.
- Thanh toán qua cổng thanh toán; DiffViet không lưu số thẻ. Dữ liệu hoá
  đơn giữ theo yêu cầu kế toán/pháp luật áp dụng.
- API (GĐ4): request chứa nội dung do khách hàng gửi; giả định không lưu
  nội dung sau khi trả kết quả, chỉ giữ metadata sử dụng (thời điểm, kích
  thước, credit) để tính quota và chống lạm dụng — **chưa chốt**, phải ghi
  rõ trong tài liệu API trước khi mở bán.

## 5. Analytics và nhật ký

- Analytics chỉ ghi sự kiện sản phẩm không chứa nội dung: mở công cụ, loại
  định dạng (không tên file), kích thước theo khoảng, thành công/lỗi, thời
  gian diff theo khoảng. Danh mục sự kiện:
  [analytics-events.md](../06-operations-customers/analytics-events.md).
- Không ghi nội dung diff, text dán, tên file, đường dẫn, khoá share vào
  log/analytics/error report. Fragment URL chứa khoá không bao giờ được ghi
  log phía máy chủ (trình duyệt không gửi fragment) và phía client không
  được đưa fragment vào analytics.
- Cookie: chỉ cookie cần thiết cho đăng nhập/cài đặt; cookie theo dõi bên
  thứ ba mặc định không dùng — nếu thay đổi phải cập nhật cam kết công khai
  và cơ chế đồng ý trước.

## 6. Xoá dữ liệu và quyền của người dùng

- **Cục bộ:** xoá từng mục lịch sử hoặc toàn bộ dữ liệu cục bộ ngay trong
  giao diện; gỡ PWA/desktop xoá dữ liệu của ứng dụng theo cơ chế hệ điều
  hành/trình duyệt.
- **Share:** thu hồi = xoá blob ngay; hết hạn = tự xoá.
- **Tài khoản:** xoá tài khoản xoá hồ sơ, lịch sử đồng bộ, share thuộc tài
  khoản và API key; dữ liệu hoá đơn giữ theo thời hạn pháp luật nếu bắt
  buộc, tách khỏi nội dung người dùng.
- **Xuất dữ liệu:** người dùng xuất được lịch sử/cài đặt của mình ở định
  dạng đọc được trước khi xoá (phạm vi chi tiết chốt ở GĐ3).
- Thời gian hoàn tất xoá trên hệ thống sao lưu: giả định theo chu kỳ sao
  lưu — chưa chốt, ghi cụ thể trong chính sách công khai.

## 7. Tuân thủ và minh bạch

- Thị trường chính và khung pháp lý áp dụng (Việt Nam và/hoặc quốc tế như
  GDPR nếu bán toàn cầu) chờ Walter chốt; yêu cầu tuân thủ chi tiết ở
  [privacy-and-compliance.md](../04-security-privacy/privacy-and-compliance.md).
- Mọi thay đổi làm yếu cam kết ở mục 1–2 (ví dụ thêm xử lý phía máy chủ cho
  một định dạng) phải qua ADR mới, cập nhật cam kết công khai **trước** khi
  triển khai, và báo cho người dùng — không lặng lẽ upload.
- Báo cáo lỗ hổng bảo mật: kênh liên hệ công bố khi ra mắt; quy trình kiểm
  thử ở [security-testing-plan.md](../04-security-privacy/security-testing-plan.md).

## 8. Quyết định mở — cần Walter chốt

1. Thời hạn share mặc định/tối đa theo gói; có cho phép không hết hạn ở gói
   trả phí hay không.
2. Giới hạn kích thước share và số link theo gói.
3. Lịch sử đồng bộ mã hoá phía client hay mã hoá khi lưu phía máy chủ.
4. Chính sách lưu trữ nội dung API request và thời gian giữ metadata.
5. Thị trường/pháp lý áp dụng và nội dung chính sách quyền riêng tư công
   khai; có dùng analytics bên thứ ba nào không.
