#!/usr/bin/env python3
"""Ghi chép issue cho đợt UI DiffViet 18/12/2026 (đã hoàn thành).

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
    {
        "title": "UI 18/12 · Khung text: nhiều bản, badge, undo/redo, giao diện",
        "body": (
            "Đợt UI khung text/code 18/12/2026 (đã hoàn thành, live GitHub Pages):\n\n"
            "- Số bản so sánh 2–5, kết quả nhiều bản một bảng nhiều cột, chọn dòng/khối từ bất kỳ bản nào; 4–5 bản cuộn ngang, cột Bản gốc dính trái.\n"
            "- Badge thống kê hai phía, điều hướng khối, merge từng dòng/khối bằng chevron.\n"
            "- Undo/redo, modal Tuỳ chọn Hiển thị/Xử lý, so sánh tự động khi gõ, đổi giao diện màu/đậm/nghiêng, bỏ qua ngoặc/gạch/từ tuỳ chỉnh, biến đổi văn bản.\n"
            "- Lịch sử timeline, khôi phục không tạo version trùng; Ctrl+K phím tắt; link import GitHub/URL và JSON/YAML/XML gộp vào khung text; bỏ trang /merge, /about, /privacy, editor CodeMirror theo quyết định Walter.\n\n"
            "Commit chính: `d473680`, `56be7a8`, `2c683f0`, `6dabcbb`, `5d85af4`, `80b083e`, `a7cc3b1`, `9365241`."
        ),
    },
    {
        "title": "UI 18/12 · Header tab, dropzone và tự so sánh khung file",
        "body": (
            "Đợt UI điều hướng/khung file 18/12/2026 (đã hoàn thành, live GitHub Pages):\n\n"
            "- Header tab Text / Ảnh / Tài liệu / Excel / Thư mục; ngôn ngữ dạng select; icon sáng/tối SVG riêng.\n"
            "- Khung Ảnh/Tài liệu/Excel/Thư mục: bỏ tab mode, dropzone kéo-thả có icon/định dạng/nút Chọn file, setting mở modal.\n"
            "- Bỏ nút So sánh: nạp đủ 2 file tự so sánh, đổi file/tuỳ chọn tự chạy lại; nút đổi/xoá chỉ hiện khi hover; kết quả đẩy lên trên ô nạp.\n\n"
            "Commit chính: `614f21e`, `ae58daa`, `80b083e`, `19a3439`, `bdc8c1c`."
        ),
    },
    {
        "title": "UI 18/12 · So sánh ảnh: 6 chế độ, danh sách thay đổi, Tới vùng",
        "body": (
            "Đợt UI ảnh 18/12/2026 (đã hoàn thành, live GitHub Pages):\n\n"
            "- Thanh chế độ Hai ảnh / Mờ dần / Nhấp nháy / Trượt / Tô sáng vùng khác / Trừ ảnh.\n"
            "- Zoom đồng bộ (thanh trượt, lăn chuột quanh con trỏ, kéo pan, xoay), icon fit + Space vừa khung, căn chỉnh ảnh dạng icon toggle.\n"
            "- Panel Danh sách thay đổi gom vùng pixel khác, ảnh cắt gốc/mới, nút Tới vùng căn tâm vùng đúng giữa khung; khung xem cao 72vh.\n\n"
            "Commit chính: `4e38e54`, `a6d5b62`, `919a817`, `e9f052f`, `0aa3039`."
        ),
    },
    {
        "title": "UI 18/12 · Bộ ví dụ mẫu và ảnh mẫu 10 điểm khác nhau",
        "body": (
            "Ví dụ mẫu 18/12/2026 (đã hoàn thành, live GitHub Pages):\n\n"
            "- Nút ví dụ mở danh sách 10 mẫu: hợp đồng, code, JSON, CSV, log, ảnh, Excel, PDF, thư mục/ZIP, 3 bản hợp đồng; mẫu khác khung tự chuyển trang và so sánh.\n"
            "- Ảnh mẫu thumbnail của Walter với đúng 10 điểm khác nhau tách biệt, kiểm chứng bằng thuật toán gom vùng ra đúng 10 vùng.\n\n"
            "Commit chính: `0bcd2f1`, `af71892`, `d9eceec`."
        ),
    },
    {
        "title": "UI 18/12 · GitHub Pages và SEO",
        "body": (
            "Triển khai tĩnh 18/12/2026 (đã hoàn thành):\n\n"
            "- GitHub Pages tại https://thang1834.github.io/diffviet/ (base `/diffviet/`, push main tự deploy), link gắn vào About repo.\n"
            "- SEO: robots.txt, sitemap.xml, canonical/OG/Twitter/hreflang.\n"
            "- Lưu ý: Pages là bản tĩnh client-side; backend deploy/domain riêng chờ quyết định Walter.\n\n"
            "Commit chính: `00a16c0`, `ecbcae8`."
        ),
    },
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
                {"body": "Đã hoàn thành và live trên GitHub Pages 18/12/2026. Chi tiết commit trong nội dung issue và CHANGELOG.md."})
            api("PATCH", f"/issues/{issue['number']}",
                {"state": "closed", "state_reason": "completed"})
            print(f"Đóng completed #{issue['number']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
