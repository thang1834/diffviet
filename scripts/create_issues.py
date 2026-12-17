#!/usr/bin/env python3
"""Tạo một GitHub issue cho mỗi tính năng trong feature catalog DiffViet (tên tạm chờ Walter chốt).

Nguồn duy nhất: docs/01-product/feature-catalog.md — đúng 74 tính năng,
đánh số 1..74 liên tục, chia GĐ0 (1-10), GĐ1 (11-26), GĐ2 (27-40),
GĐ3 (41-52), GĐ4 (53-64), GĐ5 (65-74). Sai số lượng/thứ tự là dừng ngay.

Idempotent: issue đã tồn tại với tiêu đề đúng "N · Title" sẽ bị bỏ qua,
chạy lại không tạo trùng. Nhãn giai-doan-0..5, uu-tien-p0/p1/p2 và
nhom-<slug> được tạo nếu chưa có (422 = đã tồn tại, bỏ qua).

Xác thực: token đọc từ biến môi trường GH_TOKEN (trong GitHub Actions là
secrets.GITHUB_TOKEN). Repo đọc từ GITHUB_REPOSITORY, mặc định
thang1834/diffviet. Chỉ dùng thư viện chuẩn Python.

Dùng --dry-run để in kế hoạch (74 issue + nhãn) mà không gọi API,
không cần token.
"""

import argparse
import json
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.request
from pathlib import Path

EXPECTED_COUNT = 74
# Khoảng số tính năng theo giai đoạn, khớp feature-catalog.md.
PHASE_RANGES = {0: (1, 10), 1: (11, 26), 2: (27, 40), 3: (41, 52), 4: (53, 64), 5: (65, 74)}
DEFAULT_REPO = "thang1834/diffviet"
CATALOG = Path(__file__).resolve().parent.parent / "docs" / "01-product" / "feature-catalog.md"

PHASE_COLORS = {0: "5319e7", 1: "1d76db", 2: "0e8a16", 3: "fbca04", 4: "d93f0b", 5: "b60205"}
PRIORITY_COLORS = {"P0": "b60205", "P1": "d93f0b", "P2": "fbca04"}
GROUP_COLOR = "c2e0c6"


def slugify(text: str) -> str:
    """Chuyển tên nhóm tiếng Việt thành slug nhãn: 'Đặt lịch' -> 'dat-lich'."""
    text = unicodedata.normalize("NFD", text.replace("đ", "d").replace("Đ", "D"))
    text = "".join(c for c in text if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def parse_catalog(path: Path = CATALOG) -> list[dict]:
    """Đọc bảng tính năng dưới các tiêu đề '## GĐn' trong catalog."""
    if not path.exists():
        raise SystemExit(f"Không thấy catalog: {path}")
    features: list[dict] = []
    phase: int | None = None
    heading = re.compile(r"^##\s+GĐ(\d)\b")
    row = re.compile(r"^\|\s*(\d+)\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*(P[012])\s*\|\s*(.+?)\s*\|$")
    for line in path.read_text(encoding="utf-8").splitlines():
        match = heading.match(line)
        if match:
            phase = int(match.group(1))
            continue
        if line.startswith("## "):
            phase = None
            continue
        match = row.match(line.strip())
        if match and phase is not None:
            features.append(
                {
                    "number": int(match.group(1)),
                    "title": match.group(2).strip(),
                    "group": match.group(3).strip(),
                    "surface": match.group(4).strip(),
                    "priority": match.group(5),
                    "description": match.group(6).strip(),
                    "phase": phase,
                }
            )
    validate(features)
    return features


def validate(features: list[dict]) -> None:
    """Bắt buộc đúng 74 tính năng, số 1..74 liên tục, đúng khoảng giai đoạn."""
    if len(features) != EXPECTED_COUNT:
        raise SystemExit(
            f"Catalog có {len(features)} tính năng, kỳ vọng đúng {EXPECTED_COUNT}; dừng, không tạo issue."
        )
    numbers = [f["number"] for f in features]
    if numbers != list(range(1, EXPECTED_COUNT + 1)):
        raise SystemExit(f"Số tính năng không liên tục 1..{EXPECTED_COUNT}: {numbers}; dừng.")
    for feature in features:
        low, high = PHASE_RANGES[feature["phase"]]
        if not low <= feature["number"] <= high:
            raise SystemExit(
                f"Tính năng {feature['number']} nằm ở GĐ{feature['phase']} "
                f"nhưng khoảng đúng là {low}-{high}; dừng."
            )


def issue_title(feature: dict) -> str:
    return f"{feature['number']} · {feature['title']}"


def issue_labels(feature: dict) -> list[str]:
    return [
        f"giai-doan-{feature['phase']}",
        f"uu-tien-{feature['priority'].lower()}",
        f"nhom-{slugify(feature['group'])}",
    ]


def issue_body(feature: dict) -> str:
    return (
        f"{feature['description']}.\n\n"
        f"- Giai đoạn: GĐ{feature['phase']}\n"
        f"- Nhóm: {feature['group']}\n"
        f"- Bề mặt: {feature['surface']}\n"
        f"- Ưu tiên: {feature['priority']}\n"
        f"- Nguồn: `docs/01-product/feature-catalog.md` tính năng {feature['number']}\n\n"
        "Chỉ đóng khi có kiểm thử tương ứng trong "
        "`docs/05-quality-process/test-plan.md` và tài liệu liên quan đã cập nhật."
    )


def planned_labels(features: list[dict]) -> dict[str, str]:
    labels: dict[str, str] = {}
    for feature in features:
        labels[f"giai-doan-{feature['phase']}"] = PHASE_COLORS[feature["phase"]]
        labels[f"uu-tien-{feature['priority'].lower()}"] = PRIORITY_COLORS[feature["priority"]]
        labels[f"nhom-{slugify(feature['group'])}"] = GROUP_COLOR
    return labels


class GitHub:
    """Client GitHub REST tối thiểu bằng urllib, lỗi rõ ràng."""

    def __init__(self, repo: str, token: str) -> None:
        self.repo = repo
        self.token = token

    def api(self, method: str, path: str, payload: dict | None = None):
        # GitHub secondary rate limit (403/429) khi tạo nhiều issue liên tục:
        # chờ theo Retry-After (hoặc backoff 60s, 120s, ...) rồi thử lại,
        # tối đa 6 lần; script idempotent nên thử lại không tạo trùng.
        wait = 60
        for attempt in range(6):
            request = urllib.request.Request(
                f"https://api.github.com/repos/{self.repo}{path}",
                method=method,
                data=json.dumps(payload).encode("utf-8") if payload is not None else None,
                headers={
                    "Authorization": f"Bearer {self.token}",
                    "Accept": "application/vnd.github+json",
                    "Content-Type": "application/json",
                    "X-GitHub-Api-Version": "2022-11-28",
                },
            )
            try:
                with urllib.request.urlopen(request) as response:
                    return response.status, json.loads(response.read() or b"{}")
            except urllib.error.HTTPError as err:
                body = err.read() or b"{}"
                try:
                    parsed = json.loads(body)
                except json.JSONDecodeError:
                    parsed = {"message": body.decode("utf-8", "replace")}
                message = str(parsed.get("message", "")).lower()
                if err.code in (403, 429) and "rate limit" in message and attempt < 5:
                    retry_after = err.headers.get("Retry-After") if err.headers else None
                    delay = int(retry_after) if retry_after and retry_after.isdigit() else wait
                    print(f"Rate limit ({method} {path}); chờ {delay}s rồi thử lại "
                          f"(lần {attempt + 2}/6)...", flush=True)
                    time.sleep(delay)
                    wait *= 2
                    continue
                return err.code, parsed
            except urllib.error.URLError as err:
                raise SystemExit(f"Không gọi được GitHub API ({method} {path}): {err}") from err

    def existing_titles(self) -> set[str]:
        """Lấy mọi tiêu đề issue (kể cả đã đóng), phân trang 100/trang."""
        titles: set[str] = set()
        page = 1
        while True:
            status, issues = self.api("GET", f"/issues?state=all&per_page=100&page={page}")
            if status != 200:
                raise SystemExit(f"Liệt kê issue thất bại: HTTP {status} {issues}")
            if not issues:
                break
            titles.update(i["title"] for i in issues if "pull_request" not in i)
            if len(issues) < 100:
                break
            page += 1
        return titles


def dry_run(features: list[dict], repo: str) -> int:
    labels = planned_labels(features)
    print(f"[dry-run] Repo đích: {repo}")
    print(f"[dry-run] Catalog: {len(features)} tính năng (kỳ vọng {EXPECTED_COUNT})")
    for phase, (low, high) in PHASE_RANGES.items():
        count = sum(1 for f in features if f["phase"] == phase)
        print(f"[dry-run]   GĐ{phase}: {count} tính năng ({low}-{high})")
    print(f"[dry-run] Nhãn sẽ tạo nếu chưa có ({len(labels)}): {', '.join(sorted(labels))}")
    for feature in features:
        print(f"[dry-run] issue: {issue_title(feature)}  [{', '.join(issue_labels(feature))}]")
    print(f"[dry-run] Tổng kế hoạch: {len(features)} issue, không gọi API.")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dry-run", action="store_true", help="in kế hoạch, không gọi API")
    args = parser.parse_args(argv)

    repo = os.environ.get("GITHUB_REPOSITORY", DEFAULT_REPO).strip() or DEFAULT_REPO
    features = parse_catalog()
    print(f"Catalog: {len(features)} tính năng, repo: {repo}")

    if args.dry_run:
        return dry_run(features, repo)

    token = os.environ.get("GH_TOKEN", "").strip()
    if not token:
        print("GH_TOKEN trống: đặt GH_TOKEN (Actions: secrets.GITHUB_TOKEN) rồi chạy lại.",
              file=sys.stderr)
        return 1
    github = GitHub(repo, token)

    for name, color in sorted(planned_labels(features).items()):
        status, result = github.api("POST", "/labels", {"name": name, "color": color})
        if status == 201:
            print(f"label {name}: đã tạo")
        elif status == 422:
            print(f"label {name}: đã tồn tại")
        else:
            print(f"Tạo nhãn {name} thất bại: HTTP {status} {result}", file=sys.stderr)
            return 1

    existing = github.existing_titles()
    print(f"Issue đã có trên repo: {len(existing)}")

    created = skipped = 0
    for feature in features:
        title = issue_title(feature)
        if title in existing:
            skipped += 1
            continue
        status, result = github.api(
            "POST",
            "/issues",
            {"title": title, "body": issue_body(feature), "labels": issue_labels(feature)},
        )
        if status == 201:
            created += 1
            print(f"created #{result['number']}: {title}", flush=True)
            time.sleep(1.2)  # giãn nhịp tạo issue, tránh secondary rate limit
        else:
            print(f"Tạo issue thất bại HTTP {status}: {title} {result}", file=sys.stderr)
            return 1
    print(f"Done: created {created}, skipped {skipped} (đã tồn tại)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
