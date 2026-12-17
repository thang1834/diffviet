# DiffViet — tiện ích VS Code

So sánh hai đoạn text đã chọn hoặc hai file bằng **diff editor gốc của
VS Code** (`vscode.diff`). Mọi thứ chạy cục bộ: đoạn text đã chọn chỉ giữ
trong bộ nhớ của extension host, file được so sánh trực tiếp theo URI —
**không gửi nội dung ra mạng, không ghi file tạm**.

## Lệnh

| Lệnh | Cách dùng |
|---|---|
| `DiffViet: So sánh đoạn text đã chọn` (`diffviet.diffSelectedText`) | Bôi đen đoạn thứ nhất → chạy lệnh (lưu làm phía trái) → bôi đen đoạn thứ hai (file khác cũng được) → chạy lại lệnh: diff editor mở với hai tài liệu untitled, giữ nguyên tô màu cú pháp theo ngôn ngữ của editor nguồn. Cũng có trong menu chuột phải của editor khi đang bôi đen. |
| `DiffViet: So sánh hai file…` (`diffviet.diffTwoFiles`) | Trong Explorer: chọn 2 file (Ctrl+click) → chuột phải → lệnh này; hoặc chuột phải 1 file rồi chọn file còn lại qua hộp thoại; hoặc chạy từ Command Palette và chọn cả hai file. Lưu ý: sửa trong diff editor là sửa file thật. |
| `DiffViet: Xoá đoạn text đã lưu` (`diffviet.clearStoredSelection`) | Huỷ phía trái đang chờ (nếu đổi ý giữa chừng). |

Chi tiết hành vi: xuống dòng được chuẩn hoá CRLF/CR → LF trước khi so sánh
đoạn text (tránh diff toàn bộ dòng chỉ vì khác hệ điều hành); đoạn text rỗng
hoặc quá 5.000.000 ký tự bị từ chối kèm thông báo; hai phía giống hệt nhau
vẫn mở diff và báo rõ là giống nhau.

## Chạy thử bằng F5 (Extension Development Host)

Chưa phát hành lên Marketplace. Chạy từ mã nguồn:

1. Cài dependency của repo ở thư mục gốc nếu chưa có (`npm install` tại gốc
   repo — extension dùng `typescript` sẵn có trong `node_modules` của repo,
   không có dependency riêng).
2. Biên dịch: `cd apps/vscode-extension && npm run compile`
   (sinh `out/extension.js` + `out/logic.js`).
3. Mở **thư mục `apps/vscode-extension`** bằng VS Code, tạo
   `.vscode/launch.json` với nội dung dưới đây (file này bị `.gitignore` của
   repo chặn nên không commit sẵn), rồi bấm **F5**:

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "name": "Run DiffViet Extension",
      "type": "extensionHost",
      "request": "launch",
      "args": ["--extensionDevelopmentPath=${workspaceFolder}"],
      "outFiles": ["${workspaceFolder}/out/**/*.js"],
      "preLaunchTask": "npm: compile"
    }
  ]
}
```

   Kèm `.vscode/tasks.json` nếu muốn tự biên dịch trước khi chạy:

```json
{
  "version": "2.0.0",
  "tasks": [
    {
      "label": "npm: compile",
      "type": "shell",
      "command": "npm run compile",
      "problemMatcher": ["$tsc"]
    }
  ]
}
```

4. Cửa sổ **Extension Development Host** mở ra: mở hai file bất kỳ, thử ba
   lệnh DiffViet trong Command Palette (Ctrl+Shift+P), menu chuột phải trong
   Explorer và trong editor.

## Phát triển

```bash
cd apps/vscode-extension
npm run compile   # tsc (strict) từ node_modules của repo → out/
npm test          # compile + node:test cho logic thuần và package.json
```

Cấu trúc: `src/extension.ts` (adapter mỏng trên VS Code API: lệnh, hộp thoại,
tài liệu untitled), `src/logic.ts` (logic thuần: chuẩn hoá text, kiểm tra,
đặt nhãn/tiêu đề, đoán ngôn ngữ — có test), `src/vscode.d.ts` (khai báo tối
thiểu phần API dùng tới, vì repo chưa có `@types/vscode` và slice này không
thêm dependency; khi chuẩn bị phát hành thật hãy thay bằng `@types/vscode`
chính thức và xoá file này), `test/logic.test.mjs`, `.vscodeignore` (loại
`src/`, `test/` khỏi gói `.vsix` khi đóng gói sau này).

`publisher` trong `package.json` hiện là `diffviet` (tên giữ chỗ, chưa đăng
ký trên Marketplace).

## Trạng thái kiểm chứng

Đã kiểm chứng: `tsc --strict` biên dịch sạch, test logic + cấu trúc
`package.json` chạy bằng Node, đóng gói `.vsix` bằng
`npm run package` (`@vscode/vsce`, devDependency — gói chỉ gồm
`out/extension.js`, `out/logic.js`, `package.json`, `readme.md`,
`icon.png`), và chạy trong VS Code thật headless bằng
`xvfb-run -a npm run test:electron` (`@vscode/test-electron`):
extension kích hoạt, 3 lệnh đăng ký, `diffTwoFiles` mở diff editor
với hai file thật, `diffSelectedText` hai bước mở diff untitled.
Chưa kiểm chứng: hộp thoại chọn file (Command Palette, không lái
được headless) và menu ngữ cảnh Explorer bằng chuột thật — kiểm tra
tay bằng F5 trước khi phát hành Marketplace. Repo chưa có file
LICENSE nên vsce cảnh báo thiếu license khi đóng gói; `publisher`
vẫn là tên giữ chỗ. Refs #72.
