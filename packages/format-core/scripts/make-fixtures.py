#!/usr/bin/env python3
"""Generate small binary fixtures for format-core tests.

Uses openpyxl / python-docx / Pillow when available and LibreOffice
headless for ODS/XLS/PDF conversions. Fixtures are committed; CI only
reads them and never runs this script.
"""
import io
import os
import subprocess
import sys
import zipfile

ROOT = os.path.join(os.path.dirname(__file__), "..", "fixtures")
os.makedirs(ROOT, exist_ok=True)


def path(name):
    return os.path.join(ROOT, name)


def make_xlsx():
    from openpyxl import Workbook

    for side, price, extra in [("left", 150000, False), ("right", 165000, True)]:
        wb = Workbook()
        ws = wb.active
        ws.title = "SanPham"
        ws.append(["ma", "ten", "gia"])
        ws.append(["A01", "Áo thun", price])
        ws.append(["A02", "Quần jean", 350000])
        if extra:
            ws.append(["A03", "Mũ lưỡi trai", 90000])
        ws2 = wb.create_sheet("Kho")
        ws2.append(["ma", "ton"])
        ws2.append(["A01", 12 if side == "left" else 9])
        wb.save(path(f"sample-{side}.xlsx"))


def make_docx():
    from docx import Document

    for side, months, fee in [("left", 12, "10.000.000"), ("right", 24, "12.000.000")]:
        doc = Document()
        doc.add_heading("Hợp đồng dịch vụ", level=1)
        doc.add_paragraph(f"Điều 2: Thời hạn {months} tháng kể từ ngày ký.")
        p = doc.add_paragraph()
        run = p.add_run(f"Điều 3: Phí dịch vụ {fee} đồng/tháng.")
        run.bold = side == "right"
        table = doc.add_table(rows=2, cols=2)
        table.rows[0].cells[0].text = "Hạng mục"
        table.rows[0].cells[1].text = "Số lượng"
        table.rows[1].cells[0].text = "Tư vấn"
        table.rows[1].cells[1].text = "10" if side == "left" else "14"
        if side == "right":
            doc.add_paragraph("Điều 5: Bảo mật thông tin hai bên.")
        doc.save(path(f"sample-{side}.docx"))


def make_pptx():
    def slide_xml(lines):
        paras = "".join(
            f'<a:p><a:r><a:t>{line}</a:t></a:r></a:p>' for line in lines
        )
        return (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
            'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">'
            f"<p:cSld><p:spTree><p:sp><p:txBody>{paras}</p:txBody></p:sp></p:spTree></p:cSld></p:sld>"
        )

    decks = {
        "left": [["Báo cáo quý 3", "Doanh thu 120 triệu"], ["Kế hoạch", "Mở 2 chi nhánh"]],
        "right": [["Báo cáo quý 4", "Doanh thu 138 triệu"], ["Kế hoạch", "Mở 2 chi nhánh"], ["Cảm ơn", "Hỏi đáp"]],
    }
    for side, slides in decks.items():
        with zipfile.ZipFile(path(f"sample-{side}.pptx"), "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
            for i, lines in enumerate(slides, 1):
                z.writestr(f"ppt/slides/slide{i}.xml", slide_xml(lines))


def make_images():
    from PIL import Image, ImageDraw

    for side, color, box in [("left", (30, 120, 200), (10, 10, 50, 50)),
                             ("right", (30, 120, 200), (14, 10, 54, 50))]:
        img = Image.new("RGB", (80, 60), (255, 255, 255))
        draw = ImageDraw.Draw(img)
        draw.rectangle(box, fill=color)
        draw.rectangle((60, 40, 75, 55), fill=(200, 60, 60))
        img.save(path(f"sample-{side}.png"))
    # JPEG with EXIF for metadata diff tests.
    for side, model in [("left", "DiffVietCam A"), ("right", "DiffVietCam B")]:
        img = Image.new("RGB", (40, 30), (240, 240, 240))
        exif = Image.Exif()
        exif[0x010F] = "DiffViet"
        exif[0x0110] = model
        exif[0x0132] = "2026:12:17 10:00:00"
        img.save(path(f"sample-{side}.jpg"), exif=exif)


def make_archives():
    sets = {
        "left": {"a.txt": "một\n", "dir/b.txt": "hai\n", "old.txt": "cũ\n"},
        "right": {"a.txt": "một\n", "dir/b.txt": "hai sửa\n", "new.txt": "mới\n"},
    }
    for side, files in sets.items():
        with zipfile.ZipFile(path(f"sample-{side}.zip"), "w", zipfile.ZIP_DEFLATED) as z:
            for name, content in files.items():
                z.writestr(name, content)


def convert_with_libreoffice():
    jobs = [
        ("sample-left.xlsx", "ods"), ("sample-right.xlsx", "ods"),
        ("sample-left.xlsx", "xls"), ("sample-right.xlsx", "xls"),
        ("sample-left.docx", "pdf"), ("sample-right.docx", "pdf"),
    ]
    for source, fmt in jobs:
        target = path(os.path.splitext(source)[0] + "." + fmt)
        if os.path.exists(target):
            os.remove(target)
        subprocess.run(
            ["soffice", "--headless", "--convert-to", fmt, "--outdir", ROOT, path(source)],
            check=True, capture_output=True, timeout=120,
        )
        print("converted", source, "->", os.path.basename(target))


if __name__ == "__main__":
    make_xlsx()
    make_docx()
    make_pptx()
    make_images()
    make_archives()
    if "--no-lo" not in sys.argv:
        convert_with_libreoffice()
    for name in sorted(os.listdir(ROOT)):
        print(name, os.path.getsize(path(name)))
