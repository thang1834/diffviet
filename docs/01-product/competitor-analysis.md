# Phân tích đối thủ — DiffViet (tên tạm)

> Ngày kiểm chứng: **2026-12-17** (Asia/Saigon), từ nguồn công khai.
> Clean-room: chỉ ghi tính năng/quan sát thị trường, **không sao chép giao
> diện, nội dung hay thương hiệu** của bất kỳ đối thủ nào. Giá là giá công bố
> tại ngày kiểm, có thể đổi theo vùng/khuyến mãi. Mục không kiểm chứng được
> ghi rõ **"chưa kiểm chứng"**. Tài liệu liên quan: [BRD](brd.md) ·
> [tham khảo nghiên cứu](research-references.md) ·
> [giá và gói](pricing-and-packages.md)

## 1. Diffchecker — đối thủ chuẩn tham chiếu

Nguồn chính thức: <https://www.diffchecker.com/> · <https://www.diffchecker.com/pricing/> · <https://www.diffchecker.com/public-api/> · <https://www.diffchecker.com/word-pdf-compare/>

### 1.1 Bề mặt sản phẩm

| Bề mặt | Có? | Ghi chú kiểm chứng |
|---|---|---|
| Web | Có | Dán text / kéo-thả file, không cần tài khoản để so sánh; tài khoản để lưu/chia sẻ/nâng cấp |
| Desktop Windows/Mac/Linux | Có | Offline, file không rời máy; licence dùng 3 thiết bị cùng lúc (FAQ pricing); trial 14 ngày không cần thẻ (nguồn thứ cấp) |
| API HTTPS | Có | Text/document/image/Excel; credit theo kích thước input |
| Word add-in, Git, iManage | Có | iManage gắn Legal/Enterprise |
| MCP cho AI assistant | Có | Desktop MCP (local) + hosted MCP dùng credit API; mức GA **chưa kiểm chứng** (trang staging) |
| Browser extension | **Chưa kiểm chứng** | Không thấy trên trang chủ/pricing đã đọc |
| Mobile app riêng | **Chưa kiểm chứng** | Không thấy trên các trang đã đọc |

### 1.2 Loại diff

- **Text/code/data:** .txt, .md, code nhiều ngôn ngữ, .json, .xml, .yaml,
  .toml, .env, .csv, .tsv, log; hai phía không cần cùng định dạng; tuyên bố
  không giới hạn kích thước file trên web (file lớn render chậm hơn).
- **Document:** DOC/DOCX/PDF/PPTX, PDF↔Word, phát hiện nội dung di chuyển,
  thay đổi định dạng (font/size/màu), ảnh nhúng, PDF có mật khẩu, OCR PDF
  scan, redline xuất PDF/Word/Tracked Changes, accept/reject redline.
- **Image:** JPG/PNG/WebP/GIF/HEIC/PDF; side-by-side/highlight/fade/slider
  (trang chủ nói 9 mode gồm flicker, pixel subtraction), auto-alignment,
  OCR text trong ảnh, so metadata EXIF, xuất PNG.
- **Spreadsheet:** XLSX/XLS/CSV/TSV; Excel redline, phát hiện đổi công thức,
  ignore whitespace/case, chuẩn hoá ngày, ẩn dòng/cột không đổi.
- **Folder & batch (Desktop):** hai thư mục side-by-side, cây đệ quy, so
  hàng loạt.
- **JSON semantic diff** (bỏ qua thứ tự key): **chưa kiểm chứng** — không
  thấy trang JSON-diff chuyên biệt trong các trang đã đọc.

### 1.3 Tính năng chính (text)

Side-by-side (mặc định, cuộn đồng bộ) + unified; độ chính xác Smart/word/character chuyển không cần so lại; ignore whitespace, ignore case, **custom ignore rules** (timestamp/build number/session ID); syntax highlight; real-time editor sửa hai phía diff tự tính lại; merge từng thay đổi; ẩn dòng không đổi; share link (cần tài khoản miễn phí) + comment theo dòng; xuất PDF; AI summary (Pro); dark mode; profiles cài đặt (phạm vi theo gói **chưa kiểm chứng** chi tiết).

### 1.4 Giá công bố (kiểm 2026-12-17)

| Gói | Giá | Điểm chính |
|---|---|---|
| Basic | Free | Giới hạn truy cập tính năng Pro |
| Pro + Desktop | 15 USD/người/tháng | Không quảng cáo, unlimited Pro, Desktop offline, Redline, folder & batch, AI summary. Nguồn thứ cấp: 21 USD/tháng nếu trả theo tháng — **chưa kiểm chứng** trên trang chính thức |
| Legal | 20 USD/người/tháng | Pro+Desktop + iManage + profiles |
| Enterprise | 40 USD/người/tháng, chỉ annual | SAML SSO, SCIM, iManage, dedicated support |
| API Basic | Free | 50 requests/tháng, max request 5 MB, không cần thẻ |
| API Standard | 99 USD/tháng | 10.000 credits/tháng, max 100 MB |
| API Business | 299 USD/tháng | 100.000 credits/tháng, max 100 MB |
| API Enterprise | Custom | Allocation tuỳ chỉnh |

Credit API (1 credit =): text 300.000 ký tự; image 4.000.000 pixel; PDF plain 3 trang; PDF rich 1 trang; document redline 100.000 byte; Excel 15.000 cell; tính theo phía lớn hơn.

### 1.5 Giới hạn free và privacy claim

- Chính thức: side-by-side + Smart precision luôn có; unified, word/character,
  syntax highlight, real-time editing, merge là "free to try, unlimited on
  Pro". Nguồn thứ cấp ghi unified + real-time 5 lượt/tháng, character +
  merge 10 lượt/tháng — con số **chưa kiểm chứng** trên trang chính thức.
- Web document: Word/PowerPoint tối đa 10 MB trên web.
- Privacy: text và PDF chạy trong trình duyệt; **Word/PowerPoint trên web
  gửi tới conversion service của hãng trước khi so** (chính hãng công bố ở
  FAQ trang word-pdf-compare). Desktop offline hoàn toàn. TLS in transit;
  ISO/IEC 27001 là tuyên bố của hãng.
- Nguồn thứ cấp (Jazz, 30/11/2026) cảnh báo saved diff link 8 ký tự ai có
  link cũng mở được, có tuỳ chọn không hết hạn — **chưa tự kiểm chứng**
  policy gốc trong đợt này.

### 1.6 Mạnh / yếu

**Mạnh:** phủ đa định dạng hiếm có trong một sản phẩm; editor sống + merge + custom ignore rules là khác biệt thật; phân khúc Legal/iManage và API credit rõ ràng; SEO/thương hiệu mạnh cho truy vấn "diff checker". **Yếu/khoảng trống:** tính năng cốt lõi text bị meter ở free; Word/PPT web phải upload để convert; giá Pro cao so với desktop mua một lần và mặt bằng VN; không thấy semantic JSON/YAML diff hay 3-way merge (3-way **chưa kiểm chứng**, không liệt kê ở pricing); share phụ thuộc tài khoản; không Việt hoá.

## 2. Đối thủ chính

### 2.1 Web text-diff / đa định dạng

| Đối thủ | URL | Loại diff | Giá | Đáng học | Yếu/khoảng trống |
|---|---|---|---|---|---|
| TextCompare | <https://www.textcompare.org/> | Text, CSV/Excel, PDF/Word, image; web + desktop | Free có quảng cáo; Pro bỏ quảng cáo/chờ export, link không hết hạn (giá Pro **chưa kiểm chứng**) | Phạm vi gần Diffchecker nhưng free hào phóng: moved lines, ignore regex, value view JSON/XML/YAML, expiry link 1h–1 năm, history trên thiết bị | Word/PPT/ODF vẫn upload để convert; thương hiệu yếu |
| DiffNow (PrestoSoft) | <https://www.diffnow.com/compare-files?ref=tutorial> | Text/code, Word/Excel/PPT/PDF (trích text), binary hex, ZIP, URL | Free ≤2 MB/file; Premium ≤8 MB (giá ~3 USD/tháng theo nguồn cũ — **chưa kiểm chứng**) | Phủ binary + Office + ZIP trên web, save/share, profiles | **Server-side**: cả hai phía upload; giao diện cũ, quảng cáo, giới hạn thấp |
| Text Compare | <https://comparetext.me/> | Text/code/data file | Free, không đăng ký | Privacy-first client-side, auto-compare khi gõ, 4 view, Myers | Chỉ text; không doc/image/Excel thật, share/merge **chưa kiểm chứng** |
| Compare Text Online | <https://compare-text.online/> | Text, JSON, PDF, image (trang con) | Free unlimited (theo FAQ) | Hệ trang con theo định dạng tốt cho SEO; export patch/HTML/Markdown, JSON sort key | Độ sâu từng định dạng **chưa kiểm chứng**; thương hiệu generic |
| Mergely | <https://www.thegeeksclub.com/platforms/mergely/> | Text 2 phía, merge; thư viện JS nhúng | Open-source GPL/LGPL/MPL; CDL trả phí liên hệ | Mô hình thư viện nhúng, ignore accent, client-side | Không 3-way, không syntax highlight sẵn; chỉ text |
| jsondiff | <https://jsondiff.com> | JSON visual | Free (gói trả phí **chưa kiểm chứng**) | Chuyên biệt một việc, chạy browser | Chỉ JSON, dán tay, file lớn bất tiện |

### 2.2 Desktop / pro

| Đối thủ | URL | Loại diff | Giá (tổng hợp 12/2026) | Đáng học | Yếu/khoảng trống |
|---|---|---|---|---|---|
| Beyond Compare | <https://www.scootersoftware.com> | File, folder sync, image, table, archive; 3-way ở Pro | Standard 35 USD một lần; Pro 70 USD | Chuẩn mực folder sync + mua một lần | Không web/share link; trial chứ không free |
| WinMerge | <https://winmerge.org> | File/folder 2- & 3-way, image, table | Free open-source GPL | 3-way miễn phí + shell integration | Chỉ Windows; UX kỹ thuật; mức PDF **chưa kiểm chứng** |
| Meld | <https://meldmerge.org> | File/folder 2- & 3-way, VCS view | Free open-source | 3-way + merge conflict trực quan, Git integration | Không web; không doc/Excel/image chuyên sâu |
| Kaleidoscope | <https://kaleidoscope.app> | Text, image, folder, 3-way, Git history | 8 USD/tháng billed yearly; Team 10 USD/người/tháng | Polish native Mac + image diff | Chỉ Mac; subscription |
| Araxis Merge | <https://www.araxis.com> | Code, contract/doc, folder sync; 3-way ở Professional | Standard 129 USD; Professional 269 USD một lần | Định vị formal/legal review, báo cáo | Đắt nhất nhóm; không web/API |
| ExamDiff Pro | <https://www.prestosoft.com/edp_diffnow.asp> | File/folder/Word/Excel/PPT/PDF/ZIP; merge 2/3-way ở Master | Standard 37,99 USD; Master 54,99 USD một lần | Engine chung web (DiffNow) + desktop offline | Chỉ Windows; chi tiết free edition **chưa kiểm chứng** |
| DeltaWalker | <https://www.deltawalker.com/purchase/new> | File/folder/image/binary/archive; 3-way + sync ở Pro | Free không hết hạn (kích hoạt email); Pro 59,99 USD/nền tảng | Free edition đa nền tảng làm phễu | 3-way/sync khoá sau Pro |

### 2.3 Việt Nam / Việt hoá

| Đối thủ | URL | Loại diff | Giá | Đáng học | Yếu/khoảng trống |
|---|---|---|---|---|---|
| VuiDev DiffPatch | <https://vuidev.vn/cong-cu-so-sanh-van-ban> | Text dòng/ký tự/word, unified+split, xuất .patch | Free | Việt hoá hoàn toàn, 100% client-side, xuất patch chuẩn git apply | Tự nhận không có merge; chỉ text; một trang trong hệ tool |
| APIBox Text Compare | <https://apibox.io.vn/tools/text-diff/> | API text lines/words/chars/sentences/JSON + patch + similarity | Free 20 req/phút, tổng ≤2.000.000 ký tự, body ≤4 MB | API-first cho dev VN, JSON structural, similarity score | Server-side; không UI diff giàu, không doc/image |
| DevPixel VN Text Diff | <https://tools.devpixelvn.com/tools/text-diff> | Text line/word/char, similarity | Free | Privacy-first + similarity stats, ignore case/whitespace | Chỉ text; share/export/merge **chưa kiểm chứng** |

Ngoài ra: ToolsAlike bản Việt <https://toolsalike.com/vi/text/text-diff-checker/> và Newisty bản Việt — tool text đơn giản, Newisty xử lý **server-side** và giới hạn 1.500 dòng.

## 3. Bảng tính năng cốt lõi

✓ có · ~ một phần/giới hạn · ✗ không thấy · ? chưa kiểm chứng

| Tính năng | Diffchecker | TextCompare | DiffNow | Web text free (comparetext.me/VuiDev) | Beyond Compare | WinMerge/Meld | Kaleidoscope/Araxis |
|---|---|---|---|---|---|---|---|
| Side-by-side + unified | ✓ (unified meter free) | ✓ | ~ | ✓ | ✓ | ✓ | ✓ |
| Word/char precision | ✓ (meter free) | ✓ | ✓ | ✓ | ✓ | ~ | ✓ |
| Ignore whitespace/case | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Custom ignore / regex | ✓ | ✓ regex | ~ Premium | ~ | ✓ (?) | ~ | ? |
| Syntax highlight | ✓ (meter free) | ✓ 35+ | ✓ | ~ | ✓ | ✓ | ✓ |
| Real-time edit + merge 2-way | ✓ (meter free) | ✓ merge | ✗ (?) | ✗/~ | ✓ | ✓ | ✓ |
| 3-way merge | ? không liệt kê | ? | ✗ web | ✗ | ✓ Pro | ✓ free | ✓ (Araxis Pro) |
| Share link + comment | ✓ cần account | ✓ expiry chọn được | ✓ | ✗ | ✗ | ✗ | ✗ |
| Xuất PDF/patch/report | ✓ PDF | ✓ PDF/HTML/MD | ~ Premium | ✓ patch (VuiDev) | ~ (?) | ~ | ✓ report |
| Document Word/PDF redline | ✓ mạnh | ✓ | ~ trích text | ✗ | ~ | ✗/~ | ✓ Araxis |
| Image diff | ✓ slider/fade/OCR/EXIF | ✓ 5 mode | ✗ | ✗ | ✓ | ~ WinMerge | ✓ Kaleidoscope |
| Excel/CSV cell diff | ✓ formula | ✓ row matching | ~ trích text | ✗ | ✓ table | ~ table | ? |
| Folder/batch | ✓ Desktop | ? | ✓ ZIP web | ✗ | ✓ sync mạnh | ✓ | ✓ |
| Semantic JSON/YAML | ? | ✓ value view | ✗ | ~ APIBox | ~ | ✗ | ✗ |
| API | ✓ credit 99 USD+ | ? | ✗ | ✓ APIBox free tier | scripting Pro | ✗ | ✗ |
| Privacy client-side mặc định | ~ Word/PPT upload | ~ tương tự | ✗ server | ✓ | ✓ local | ✓ local | ✓ local |
| Tiếng Việt | ✗ | ✗ | ✗ | ✓ nhóm VN | ✗ (?) | ~ bản dịch cộng đồng (?) | ✗ |

## 4. Khoảng trống thị trường DiffViet nhắm tới

1. **Privacy-first thật + Việt hoá + đa định dạng:** nhóm VN chỉ làm text
   hoặc API server-side; nhóm đa định dạng vẫn upload Word/PPT và không có
   tiếng Việt. Xử lý 100% tại trình duyệt kể cả DOCX/XLSX/PDF/ảnh, cam kết
   kiểm chứng được "nội dung không rời máy", giao diện + tài liệu tiếng
   Việt — đánh vào hợp đồng, hồ sơ đất đai, bảng lương, code nội bộ.
2. **Free không meter tính năng cốt lõi:** cho unlimited text diff đầy đủ,
   thu tiền ở share/team/API/desktop.
3. **Semantic diff cho dữ liệu VN:** JSON/YAML/CSV/Excel theo cấu trúc,
   chuẩn hoá dấu tiếng Việt (NFC/NFD, có dấu/không dấu khi ignore) — chưa
   ai trong danh sách nhấn mạnh; Mergely ignore accent là gợi ý gần nhất.
4. **Share link an toàn hơn:** hết hạn mặc định ngắn, mật khẩu tuỳ chọn, mã
   hoá phía client (key ở fragment URL, máy chủ không đọc được).
5. **Giá VN:** 15 USD/người/tháng khó bán cá nhân/SME VN; desktop mua một
   lần hoặc gói VN hoá là dư địa (số cụ thể là giả định — chưa chốt, xem
   [pricing-and-packages.md](pricing-and-packages.md)).
6. **Offline/PWA + desktop nhẹ:** PWA cài được dùng chung codebase web;
   Tauri desktop ở GĐ5 rẻ hơn ba app native riêng.

## 5. Rủi ro thương hiệu và tên thay thế

"Diffchecker" là tên sản phẩm/thương hiệu đang vận hành của Checker Software Inc. (theo nguồn thứ cấp Jazz), gắn với diffchecker.com và các gói trả phí. Đặt repo/sản phẩm cùng tên dễ bị hiểu là bản chính thức/liên quan, rủi ro khiếu nại trademark, takedown/đổi tên, và không đăng ký được domain/thương hiệu riêng. Đây là nhận định cảm tính, **không phải tư vấn pháp lý/trademark chính thức**. Khuyến nghị: không dùng "diffchecker" làm tên sản phẩm/repo; chỉ nhắc dạng so sánh "kiểu Diffchecker" trong docs nội bộ.

Năm tên thay thế (cảm tính trùng lặp, **chưa tra trademark/domain chính thức**):

| Tên | Repo gợi ý | Cảm tính trùng lặp |
|---|---|---|
| **DiffViet** (tên tạm đang dùng) | `diffviet` | Rõ định vị VN; chưa thấy sản phẩm diff nổi bật cùng tên trong khảo sát; kiểm tra domain/GitHub trước khi chốt |
| **SoKhac** | `sokhac` | Tiếng Việt ngắn, nghĩa trực tiếp "so chỗ khác"; khả năng trùng thấp, cần kiểm tra |
| **KhacNhau** | `khacnhau` | Dễ nhớ với người Việt, dài hơn; có thể trùng tool generic — kiểm tra |
| **DiffLens** | `difflens` | Tiếng Anh, gợi "kính lúp khác biệt"; họ "lens" phổ biến, nguy cơ trùng vừa |
| **DeltaView** | `deltaview` | Chuyên nghiệp nhưng "Delta" đã có DeltaWalker cùng ngành — xếp cuối |

## 6. Nguồn (truy cập 2026-12-17)

- Diffchecker chính thức: <https://www.diffchecker.com/> · <https://www.diffchecker.com/pricing/> · <https://www.diffchecker.com/public-api/> · <https://www.diffchecker.com/docs/getting-started/> · <https://www.diffchecker.com/word-pdf-compare/>
- Đối thủ web/VN: <https://www.textcompare.org/> · <https://www.textcompare.org/features/> · <https://www.diffnow.com/compare-files?ref=tutorial> · <https://comparetext.me/> · <https://compare-text.online/> · <https://jsondiff.com> · <https://vuidev.vn/cong-cu-so-sanh-van-ban> · <https://apibox.io.vn/tools/text-diff/> · <https://tools.devpixelvn.com/tools/text-diff>
- Desktop: <https://www.scootersoftware.com> · <https://winmerge.org> · <https://meldmerge.org> · <https://kaleidoscope.app> · <https://www.araxis.com> · <https://www.deltawalker.com/purchase/new>
- Tổng hợp/thứ cấp: <https://thecomputermanual.com/manual/best-file-compare-tools/> · <https://quartzspire.com/guides/software/file-comparison-tools-two-way-vs-three-way/> · <https://www.serplark.com/blog/best-file-comparison-software/> · <https://www.toolbox-kit.com/blog/best-free-diff-checkers-compared> · <https://jazz.security/dlp-explained/dlp-basics/is-diffchecker-safe-for-company-documents/> · <https://www.thegeeksclub.com/platforms/diffchecker/>

Mục chưa kiểm chứng cần kiểm lại trước khi dùng cho quyết định giá/tính năng: giá Pro trả theo tháng và số lượt meter free của Diffchecker, giá Pro TextCompare, giá Premium DiffNow hiện tại, semantic JSON và 3-way của Diffchecker, browser extension/mobile app của Diffchecker, trademark/domain của mọi tên thay thế.
