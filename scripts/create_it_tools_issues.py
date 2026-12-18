#!/usr/bin/env python3
"""Ghi chép issue cho công cụ IT DiffViet 19/12/2026 (đã hoàn thành).

Idempotent: issue đã tồn tại với cùng tiêu đề sẽ bị bỏ qua; issue còn mở
sẽ được comment commit và đóng completed. Token từ GH_TOKEN
(secrets.GITHUB_TOKEN trong Actions), repo từ GITHUB_REPOSITORY.
Chỉ dùng thư viện chuẩn Python.
"""

import json
import os
import sys
import urllib.error
import urllib.request

REPO = os.environ.get("GITHUB_REPOSITORY", "thang1834/diffviet")
TOKEN = os.environ.get("GH_TOKEN", "")

ISSUES = [
    {"title": "Công cụ IT · Danh mục, tìm kiếm và điều hướng", "body": "Trang /cong-cu, tìm kiếm không dấu, nhóm theo loại, header mục Công cụ, route riêng từng công cụ SEO. Catalog/plan: docs/01-product/it-tools-catalog.md (86 công cụ tham khảo CorentinTh/it-tools GPL-3.0, clean-room tự viết tiếng Việt)."},
    {"title": "Công cụ IT · Mã hoá và bảo mật", "body": "Base64 chuỗi/file, Basic Auth, bcrypt, BIP39, mã hoá AES-GCM, hash, HMAC, JWT, OTP/TOTP, độ mạnh mật khẩu, RSA, obfuscator, token, ULID, UUID."},
    {"title": "Công cụ IT · Chuyển đổi dữ liệu và văn bản", "body": "Case, màu, ngày giờ, HTML entities, cơ số, JSON/YAML/TOML/XML/CSV, list, Markdown, số La Mã, slug, SQL, nhiệt độ, binary/NATO/unicode, numeronym, email normalizer."},
    {"title": "Công cụ IT · Rà soát: locale khung, bỏ CDN, smoke test", "body": "Khung trang Công cụ theo locale en/zh + link giữ locale; bcrypt/BIP39/QR vendor vào repo (BSD-3/ISC/MIT) chạy offline, bỏ phụ thuộc CDN jsdelivr; smoke test cả 85 compute với dữ liệu mẫu."},
    {"title": "Công cụ IT · SVG chữ gõ (typing animation)", "body": "Tham khảo tính năng denvercoder1/readme-typing-svg, tự viết SMIL tại trình duyệt: nhiều dòng, font/cỡ/màu/nền/tốc độ/căn giữa, xem trước trực tiếp, tải SVG + copy markdown nhúng README. Route /cong-cu/typing-svg-generator."},
    {"title": "Công cụ IT · Mạng, phát triển, toán và media", "body": "ASCII drawer, benchmark, chmod, chronometer, crontab, device info, Docker, emoji, ETA, git/regex memo + tester, WYSIWYG, HTTP status, IBAN, IPv4/IPv6, keycode, lorem, MAC, math, meta tag, MIME, PDF signature, phần trăm, phone, QR/WiFi QR, port, safelink, SVG placeholder, thống kê văn bản, URL, user-agent, camera recorder."},
]


def api(method: str, path: str, payload: dict | None = None) -> dict | list:
    req = urllib.request.Request(
        f"https://api.github.com/repos/{REPO}{path}",
        method=method,
        data=json.dumps(payload).encode() if payload is not None else None,
        headers={
            "Authorization": f"Bearer {TOKEN}",
            "Accept": "application/vnd.github+json",
            "Content-Type": "application/json",
        },
    )
    with urllib.request.urlopen(req) as resp:
        return json.load(resp)


def main() -> int:
    if not TOKEN:
        print("Thiếu GH_TOKEN", file=sys.stderr)
        return 1
    existing = {}
    page = 1
    while True:
        batch = api("GET", f"/issues?state=all&per_page=100&page={page}")
        if not batch:
            break
        for issue in batch:
            if "pull_request" not in issue:
                existing[issue["title"]] = issue
        page += 1
    for item in ISSUES:
        issue = existing.get(item["title"])
        if issue is None:
            issue = api("POST", "/issues", {"title": item["title"], "body": item["body"]})
            print(f"Tạo #{issue['number']}: {item['title']}")
        else:
            print(f"Đã có #{issue['number']}: {item['title']}")
        if issue["state"] == "open":
            api("POST", f"/issues/{issue['number']}/comments",
                {"body": "Đã hoàn thành và live trên GitHub Pages 19/12/2026. Chi tiết commit trong nội dung issue và CHANGELOG.md."})
            api("PATCH", f"/issues/{issue['number']}",
                {"state": "closed", "state_reason": "completed"})
            print(f"Đóng completed #{issue['number']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
