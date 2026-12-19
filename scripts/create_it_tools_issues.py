#!/usr/bin/env python3
"""Ghi chép issue cho công cụ IT DiffViet 19/12/2026 (đã hoàn thành).

Idempotent: issue đã tồn tại với cùng tiêu đề sẽ bị bỏ qua; issue còn mở
sẽ được comment commit và đóng completed. Token từ GH_TOKEN
(secrets.GITHUB_TOKEN trong Actions), repo từ GITHUB_REPOSITORY.
Chỉ dùng thư viện chuẩn Python.

Bù bookkeeping 20/12/2026: log bug issue service worker/focus fix
18/12/2026 (đã sửa, đóng completed) và đóng issue trùng
"Công cụ IT · Locale en/zh, bỏ CDN, smoke test" (#84) vì nội dung đã
có ở issue rà soát locale/bỏ CDN/smoke test đã đóng completed.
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

BUG_ISSUE = {
    "title": "Bug 18/12 · Service worker giữ bản cũ, focus vùng ảnh lệch",
    "body": (
        "Bug đã sửa 18/12/2026, live trên GitHub Pages (ghi chép bù "
        "bookkeeping 20/12/2026; nội dung liên quan cũng có ở issue "
        "UI 18/12 tối bỏ modal 10 ví dụ/service worker và issue khung "
        "Ảnh 9 chế độ):\n\n"
        "- Service worker giữ bản cũ sau deploy, phải Ctrl+F5 mới thấy "
        "bản mới. Sửa ở `728b057`: service worker luôn kiểm tra bản "
        "mới bỏ qua HTTP cache, tiếp quản ngay, trang tự tải lại một "
        "lần; HTML và file URL cố định lấy từ mạng trước, cache chỉ "
        "làm dự phòng offline.\n"
        "- Focus vùng thay đổi trên khung Ảnh: vùng không nằm đúng "
        "giữa khung xem và bị nhảy chế độ xem. Sửa ở `e9f052f` "
        "(căn giữa vùng focus, Space vừa khung), `0aa3039` (focus "
        "đúng tâm qua chế độ trượt), `9b5bccb` (focus giữ nguyên chế "
        "độ xem ảnh hiện tại), `80c3a02` (ấn thẻ thay đổi là tới "
        "vùng)."
    ),
}

# Issue tạo tay trùng nội dung issue rà soát trong ISSUES ở trên.
DUPLICATE_TITLE = "Công cụ IT · Locale en/zh, bỏ CDN, smoke test"
CANONICAL_TITLE = "Công cụ IT · Rà soát: locale khung, bỏ CDN, smoke test"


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
            existing[item["title"]] = {**issue, "state": "closed"}

    # Bug issue service worker/focus fix 18/12/2026 (đã sửa).
    bug = existing.get(BUG_ISSUE["title"])
    if bug is None:
        try:
            bug = api("POST", "/issues", {**BUG_ISSUE, "labels": ["bug"]})
        except urllib.error.HTTPError:
            bug = api("POST", "/issues", BUG_ISSUE)
        print(f"Tạo bug #{bug['number']}: {BUG_ISSUE['title']}")
    else:
        print(f"Đã có bug #{bug['number']}: {BUG_ISSUE['title']}")
    if bug["state"] == "open":
        api("POST", f"/issues/{bug['number']}/comments",
            {"body": "Đã sửa 18/12/2026 và live trên GitHub Pages. "
                     "Commit: `728b057` (service worker), `e9f052f`, "
                     "`0aa3039`, `9b5bccb`, `80c3a02` (focus vùng ảnh). "
                     "Chi tiết trong CHANGELOG.md."})
        api("PATCH", f"/issues/{bug['number']}",
            {"state": "closed", "state_reason": "completed"})
        print(f"Đóng completed bug #{bug['number']}")

    # Đóng issue trùng #84: nội dung đã có ở issue rà soát đã đóng.
    duplicate = existing.get(DUPLICATE_TITLE)
    canonical = existing.get(CANONICAL_TITLE)
    if duplicate is not None and duplicate["state"] == "open":
        ref = f"#{canonical['number']}" if canonical else "issue rà soát"
        api("POST", f"/issues/{duplicate['number']}/comments",
            {"body": f"Đóng issue trùng (bù bookkeeping 20/12/2026): "
                     f"nội dung locale en/zh, bỏ CDN jsdelivr cho "
                     f"bcrypt/BIP39/QR và smoke test 85 compute đã được "
                     f"ghi chép và đóng completed ở {ref} "
                     f"(\"{CANONICAL_TITLE}\"), triển khai ở commit "
                     f"`cb981e6`, live GitHub Pages 19/12/2026. "
                     f"Không còn việc mở ở issue này."})
        try:
            api("PATCH", f"/issues/{duplicate['number']}",
                {"state": "closed", "state_reason": "duplicate"})
        except urllib.error.HTTPError:
            api("PATCH", f"/issues/{duplicate['number']}",
                {"state": "closed", "state_reason": "not_planned"})
        print(f"Đóng duplicate #{duplicate['number']} (trùng {ref})")
    elif duplicate is not None:
        print(f"Issue trùng #{duplicate['number']} đã đóng, bỏ qua")
    else:
        print("Không thấy issue trùng, bỏ qua")

    # In danh sách issue còn mở để kiểm chứng trong log workflow.
    open_issues = api("GET", "/issues?state=open&per_page=100")
    open_issues = [i for i in open_issues if "pull_request" not in i]
    print(f"Issue còn mở: {len(open_issues)}")
    for issue in open_issues:
        print(f"  OPEN #{issue['number']}: {issue['title']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
