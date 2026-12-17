# DiffViet — tiện ích mở rộng trình duyệt (MV3)

Chọn hai đoạn văn bản trên bất kỳ trang web nào rồi so sánh ngay trong side
panel. Toàn bộ việc so sánh chạy cục bộ trong trình duyệt: **không gửi nội
dung ra mạng, không máy chủ, không tài khoản, không theo dõi.**

## Cách dùng

1. Bôi đen đoạn văn bản thứ nhất → chuột phải → **DiffViet: chọn làm phía trái**.
2. Bôi đen đoạn văn bản thứ hai (cùng trang hoặc trang khác) → chuột phải →
   **DiffViet: chọn làm phía phải**. Side panel tự mở và hiển thị kết quả:
   hai cột, dòng xoá/thêm/sửa tô màu, từ thay đổi trong dòng sửa được tô đậm,
   kèm thống kê (tỉ lệ giống, số dòng thêm/xoá/sửa/không đổi).
3. Cũng có thể dán trực tiếp vào hai ô trong side panel, bấm **So sánh**,
   **Đổi hai phía**, hoặc bật **Bỏ qua khoảng trắng**.
4. Bấm biểu tượng DiffViet trên thanh công cụ để mở side panel bất cứ lúc nào.
5. **Xoá dữ liệu đã lưu** xoá cả hai đoạn văn bản khỏi bộ nhớ của trình duyệt.

Giới hạn an toàn: mỗi phía tối đa 20.000 dòng; phần khác nhau quá lớn sẽ hiển
thị dạng thô theo khối (không tô từng từ) thay vì treo trình duyệt — panel sẽ
báo rõ khi điều này xảy ra.

## Cài đặt bản chưa đóng gói (load unpacked)

Chưa phát hành lên Chrome Web Store. Cài thủ công:

**Chrome**

1. Mở `chrome://extensions`, bật **Developer mode** (góc phải trên).
2. Bấm **Load unpacked**, chọn thư mục `apps/extension` này.
3. Ghim biểu tượng DiffViet lên thanh công cụ nếu muốn.

**Cốc Cốc**

1. Mở `coccoc://extensions`, bật **Chế độ nhà phát triển**.
2. Bấm **Tải tiện ích đã giải nén** (Load unpacked), chọn thư mục
   `apps/extension` này.

Cập nhật code xong bấm nút **Reload** trên thẻ tiện ích ở trang extensions.

## Quyền (permissions) — vì sao cần từng quyền

Nguyên tắc: quyền tối thiểu, **không có host permission** (`<all_urls>`),
không content script chạy sẵn trên mọi trang.

| Quyền | Dùng để làm gì | Không dùng để |
|---|---|---|
| `contextMenus` | Thêm hai mục "chọn làm phía trái/phải" khi bôi đen text và mục mở panel | — |
| `storage` | Lưu hai đoạn text đã chọn vào `chrome.storage.local` để side panel đọc và so sánh; nút "Xoá dữ liệu đã lưu" xoá sạch | Không đồng bộ đám mây (`storage.sync` không được dùng) |
| `sidePanel` | Hiển thị bảng so sánh ở thanh bên | — |
| `activeTab` | Chỉ khi người dùng chủ động bấm menu DiffViet (hoặc biểu tượng) mới được chạm vào tab hiện tại; quyền hết khi tab chuyển trang/đóng | Không truy cập tab nào khác, không chạy nền |
| `scripting` | Chèn `content.js` vào tab hiện tại **theo yêu cầu** để đọc đúng đoạn text đang bôi đen | Không chèn sẵn vào mọi trang; manifest không khai `content_scripts` |

`content.js` chỉ trả lời một yêu cầu duy nhất ("text đang chọn là gì") và chỉ
đọc `window.getSelection()` — không đọc toàn trang, không nghe phím, không gửi
gì đi đâu. Trên trang nội bộ của trình duyệt (`chrome://`, trang tiện ích,
trình xem PDF) việc chèn bị chặn; khi đó tiện ích dùng đoạn text mà sự kiện
chuột phải đã kèm sẵn.

## Riêng tư

- Không có bất kỳ lời gọi mạng nào trong code (test tự động kiểm tra điều này:
  không `fetch`/`XMLHttpRequest`/`WebSocket`, không URL từ xa).
- Text đã chọn chỉ nằm trong `chrome.storage.local` của trình duyệt này cho
  tới khi người dùng bấm **Xoá dữ liệu đã lưu** hoặc gỡ tiện ích.
- Kết quả so sánh render bằng `textContent`, không `innerHTML`, nên text lấy
  từ trang web không thể chèn HTML/script vào panel.

## Phát triển

Không phụ thuộc npm nào; chỉ cần Node ≥ 22.

```bash
cd apps/extension
npm test            # node:test — diff, manifest, đóng gói zip
npm run icons       # sinh lại icons/*.png (đã commit sẵn, hiếm khi cần)
npm run package     # tạo dist/diffviet-extension.zip (store-only, tái lập được)
npm run e2e         # load unpacked trong Chromium thật qua CDP (cần Chrome đầy đủ,
                    # chrome-headless-shell không hỗ trợ extension; CHROME_PATH để chỉ định)
```

Cấu trúc: `manifest.json` (MV3), `background.js` (service worker: menu +
lưu lựa chọn), `content.js` (đọc selection theo yêu cầu), `sidepanel.*`
(giao diện), `lib/diff.js` (diff dòng/từ thuần, dùng chung cho UI và test),
`scripts/package.mjs` (đóng gói zip không cần thư viện), `test/`.

## Trạng thái kiểm chứng

Đã kiểm chứng load unpacked trong Chromium thật (Chrome for Testing
159, headless, `scripts/e2e-chromium.mjs`, 7/7): service worker đăng
ký, context menu đã tạo (probe trùng id bị từ chối), side panel mở
khi bấm icon, content script trả đúng text đang chọn trên trang mẫu,
side panel diff/render và tự cập nhật khi storage đổi (chuỗi phía sau
menu chuột phải). Zip đóng gói tái lập được (hai lần chạy cho cùng
md5). Chưa kiểm chứng được bằng tự động hoá: cú click menu chuột phải
thật và cấp quyền `activeTab` theo gesture người dùng (headless không
lái được menu gốc) — cần kiểm tra tay một lần trên Chrome/Cốc Cốc
trước khi phát hành store. **Chưa** phát hành lên store.
