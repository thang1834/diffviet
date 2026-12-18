# Catalog công cụ IT (tham khảo IT-Tools)

Ngày lập: 19/12/2026. Nguồn tham khảo tính năng: https://github.com/CorentinTh/it-tools
(license upstream **GPL-3.0**, không phải MIT). DiffViet chỉ học danh mục
tính năng, tự viết code/giao diện/nội dung tiếng Việt clean-room, không sao
chép code, giao diện hay văn bản của upstream.

## Kế hoạch

1. Trang danh mục `/cong-cu` + tìm kiếm không dấu, nhóm theo loại.
2. Mỗi công cụ route riêng `/cong-cu/<slug>` (SEO title/description), chạy
   100% client-side; bcrypt/QR/wordlist BIP39 là thư viện vendor trong repo
   (`apps/web/app/utils/it-tools/vendor/`, giấy phép BSD-3/ISC/MIT, nạp lazy)
   nên chạy offline; riêng OCR ảnh vẫn nạp Tesseract từ CDN khi mở.
   Dữ liệu người dùng không gửi máy chủ.
   Khung trang danh mục/chi tiết theo locale vi/en/zh (link giữ locale),
   nội dung từng công cụ tiếng Việt.
3. `text-diff`/`json-diff` dùng khung diff sẵn có của DiffViet.
4. Kiểm chứng: typecheck, web test, generate base `/diffviet/`, Pages live.
5. Issue từng nhóm qua `scripts/create_it_tools_issues.py` +
   workflow `tao-issue-cong-cu.yml` (idempotent); Project #15 sync sau.

## Danh mục (87 công cụ)

| # | Slug tham khảo | Route DiffViet |
|---|---|---|
| 1 | `ascii-text-drawer` | `/cong-cu/ascii-text-drawer` |
| 2 | `base64-file-converter` | `/cong-cu/base64-file-converter` |
| 3 | `base64-string-converter` | `/cong-cu/base64-string-converter` |
| 4 | `basic-auth-generator` | `/cong-cu/basic-auth-generator` |
| 5 | `bcrypt` | `/cong-cu/bcrypt` |
| 6 | `benchmark-builder` | `/cong-cu/benchmark-builder` |
| 7 | `bip39-generator` | `/cong-cu/bip39-generator` |
| 8 | `camera-recorder` | `/cong-cu/camera-recorder` |
| 9 | `case-converter` | `/cong-cu/case-converter` |
| 10 | `chmod-calculator` | `/cong-cu/chmod-calculator` |
| 11 | `chronometer` | `/cong-cu/chronometer` |
| 12 | `color-converter` | `/cong-cu/color-converter` |
| 13 | `crontab-generator` | `/cong-cu/crontab-generator` |
| 14 | `date-time-converter` | `/cong-cu/date-time-converter` |
| 15 | `device-information` | `/cong-cu/device-information` |
| 16 | `docker-run-to-docker-compose-converter` | `/cong-cu/docker-run-to-docker-compose-converter` |
| 17 | `email-normalizer` | `/cong-cu/email-normalizer` |
| 18 | `emoji-picker` | `/cong-cu/emoji-picker` |
| 19 | `encryption` | `/cong-cu/encryption` |
| 20 | `eta-calculator` | `/cong-cu/eta-calculator` |
| 21 | `git-memo` | `/cong-cu/git-memo` |
| 22 | `hash-text` | `/cong-cu/hash-text` |
| 23 | `hmac-generator` | `/cong-cu/hmac-generator` |
| 24 | `html-entities` | `/cong-cu/html-entities` |
| 25 | `html-wysiwyg-editor` | `/cong-cu/html-wysiwyg-editor` |
| 26 | `http-status-codes` | `/cong-cu/http-status-codes` |
| 27 | `iban-validator-and-parser` | `/cong-cu/iban-validator-and-parser` |
| 28 | `integer-base-converter` | `/cong-cu/integer-base-converter` |
| 29 | `ipv4-address-converter` | `/cong-cu/ipv4-address-converter` |
| 30 | `ipv4-range-expander` | `/cong-cu/ipv4-range-expander` |
| 31 | `ipv4-subnet-calculator` | `/cong-cu/ipv4-subnet-calculator` |
| 32 | `ipv6-ula-generator` | `/cong-cu/ipv6-ula-generator` |
| 33 | `json-diff` | `/cong-cu/json-diff` |
| 34 | `json-minify` | `/cong-cu/json-minify` |
| 35 | `json-to-csv` | `/cong-cu/json-to-csv` |
| 36 | `json-to-toml` | `/cong-cu/json-to-toml` |
| 37 | `json-to-xml` | `/cong-cu/json-to-xml` |
| 38 | `json-to-yaml-converter` | `/cong-cu/json-to-yaml-converter` |
| 39 | `json-viewer` | `/cong-cu/json-viewer` |
| 40 | `jwt-parser` | `/cong-cu/jwt-parser` |
| 41 | `keycode-info` | `/cong-cu/keycode-info` |
| 42 | `list-converter` | `/cong-cu/list-converter` |
| 43 | `lorem-ipsum-generator` | `/cong-cu/lorem-ipsum-generator` |
| 44 | `mac-address-generator` | `/cong-cu/mac-address-generator` |
| 45 | `mac-address-lookup` | `/cong-cu/mac-address-lookup` |
| 46 | `markdown-to-html` | `/cong-cu/markdown-to-html` |
| 47 | `math-evaluator` | `/cong-cu/math-evaluator` |
| 48 | `meta-tag-generator` | `/cong-cu/meta-tag-generator` |
| 49 | `mime-types` | `/cong-cu/mime-types` |
| 50 | `numeronym-generator` | `/cong-cu/numeronym-generator` |
| 51 | `otp-code-generator-and-validator` | `/cong-cu/otp-code-generator-and-validator` |
| 52 | `password-strength-analyser` | `/cong-cu/password-strength-analyser` |
| 53 | `pdf-signature-checker` | `/cong-cu/pdf-signature-checker` |
| 54 | `percentage-calculator` | `/cong-cu/percentage-calculator` |
| 55 | `phone-parser-and-formatter` | `/cong-cu/phone-parser-and-formatter` |
| 56 | `qr-code-generator` | `/cong-cu/qr-code-generator` |
| 57 | `random-port-generator` | `/cong-cu/random-port-generator` |
| 58 | `regex-memo` | `/cong-cu/regex-memo` |
| 59 | `regex-tester` | `/cong-cu/regex-tester` |
| 60 | `roman-numeral-converter` | `/cong-cu/roman-numeral-converter` |
| 61 | `rsa-key-pair-generator` | `/cong-cu/rsa-key-pair-generator` |
| 62 | `safelink-decoder` | `/cong-cu/safelink-decoder` |
| 63 | `slugify-string` | `/cong-cu/slugify-string` |
| 64 | `sql-prettify` | `/cong-cu/sql-prettify` |
| 65 | `string-obfuscator` | `/cong-cu/string-obfuscator` |
| 66 | `svg-placeholder-generator` | `/cong-cu/svg-placeholder-generator` |
| 67 | `temperature-converter` | `/cong-cu/temperature-converter` |
| 68 | `text-diff` | `/cong-cu/text-diff` |
| 69 | `text-statistics` | `/cong-cu/text-statistics` |
| 70 | `text-to-binary` | `/cong-cu/text-to-binary` |
| 71 | `text-to-nato-alphabet` | `/cong-cu/text-to-nato-alphabet` |
| 72 | `text-to-unicode` | `/cong-cu/text-to-unicode` |
| 73 | `token-generator` | `/cong-cu/token-generator` |
| 74 | `toml-to-json` | `/cong-cu/toml-to-json` |
| 75 | `toml-to-yaml` | `/cong-cu/toml-to-yaml` |
| 76 | `ulid-generator` | `/cong-cu/ulid-generator` |
| 77 | `url-encoder` | `/cong-cu/url-encoder` |
| 78 | `url-parser` | `/cong-cu/url-parser` |
| 79 | `user-agent-parser` | `/cong-cu/user-agent-parser` |
| 80 | `uuid-generator` | `/cong-cu/uuid-generator` |
| 81 | `wifi-qr-code-generator` | `/cong-cu/wifi-qr-code-generator` |
| 82 | `xml-formatter` | `/cong-cu/xml-formatter` |
| 83 | `xml-to-json` | `/cong-cu/xml-to-json` |
| 84 | `yaml-to-json-converter` | `/cong-cu/yaml-to-json-converter` |
| 85 | `yaml-to-toml` | `/cong-cu/yaml-to-toml` |
| 86 | `yaml-viewer` | `/cong-cu/yaml-viewer` |
| 87 | `typing-svg-generator` | `/cong-cu/typing-svg-generator` |

## Giới hạn đã biết

- MAC lookup: bảng OUI rút gọn các hãng phổ biến, không phải cơ sở dữ liệu đầy đủ.
- Phone parser: mã quốc gia phổ biến + Việt Nam, không thay libphonenumber.
- YAML/TOML/XML: subset cấu trúc dữ liệu thông dụng.
- Camera recorder cần quyền camera/micro của trình duyệt và HTTPS.
- BIP39/bcrypt/QR dùng thư viện vendor, chạy offline.
- `typing-svg-generator` (tham khảo tính năng denvercoder1/readme-typing-svg,
  tự viết SMIL): SVG động gõ từng dòng, font/cỡ/màu/nền/tốc độ/căn giữa,
  xem trước trực tiếp, tải SVG + markdown nhúng README.
