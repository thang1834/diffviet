#!/usr/bin/env python3
"""Kiểm tra tài liệu Markdown trong repo DiffViet (chỉ dùng thư viện chuẩn).

Hai kiểm tra, hỏng một trong hai là thoát mã 1:
1. Mọi link Markdown tương đối phải trỏ tới file/thư mục tồn tại.
   Bỏ qua link http://, https://, mailto:, tel: và neo thuần (#...).
   Phần neo sau dấu # trong link nội bộ được cắt bỏ trước khi kiểm tra.
2. Vệ sinh Markdown: mọi file .md phải không rỗng và dòng không trống
   đầu tiên phải là tiêu đề cấp 1 (bắt đầu bằng "# ").
"""

import re
import sys
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent.parent
LINK = re.compile(r"!?\[[^\]]*\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")
SKIP_PREFIXES = ("http://", "https://", "mailto:", "tel:", "data:", "#")


SKIP_DIRS = {".git", "node_modules", ".nuxt", ".output", "dist", "target",
             ".vscode-test", ".cache"}


def markdown_files() -> list[Path]:
    return sorted(
        md for md in ROOT.rglob("*.md") if not SKIP_DIRS.intersection(md.parts)
    )


def main() -> int:
    files = markdown_files()
    checked = 0
    broken: list[str] = []
    sanity: list[str] = []

    for md in files:
        rel = md.relative_to(ROOT)
        text = md.read_text(encoding="utf-8", errors="replace")

        # Kiểm tra vệ sinh: không rỗng, mở đầu bằng tiêu đề cấp 1.
        first = next((ln.strip() for ln in text.splitlines() if ln.strip()), "")
        if not text.strip():
            sanity.append(f"{rel}: file rỗng")
        elif not first.startswith("# "):
            sanity.append(f"{rel}: dòng đầu không phải tiêu đề '# ' (thấy: {first[:60]!r})")

        for raw in LINK.findall(text):
            target = raw.strip().strip("<>")
            if not target or target.startswith(SKIP_PREFIXES):
                continue
            target = unquote(target.split("#")[0].split("?")[0])
            if not target:
                continue
            checked += 1
            if target.startswith("/"):
                resolved = ROOT / target.lstrip("/")
            else:
                resolved = md.parent / target
            if not resolved.exists():
                broken.append(f"{rel} -> {raw}")

    print(f"Markdown files: {len(files)}")
    print(f"Checked {checked} internal links, {len(broken)} broken")
    print(f"Sanity violations: {len(sanity)}")
    for item in broken:
        print("BROKEN:", item)
    for item in sanity:
        print("SANITY:", item)
    if broken or sanity:
        print("check_links: FAILED", file=sys.stderr)
        return 1
    print("check_links: OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
