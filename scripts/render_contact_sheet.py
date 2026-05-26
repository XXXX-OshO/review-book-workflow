#!/usr/bin/env python3
"""Render a PDF into page images and one full contact sheet for visual QA."""

from __future__ import annotations

import argparse
import math
import re
import shutil
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


def natural_key(path: Path):
    return [int(part) if part.isdigit() else part for part in re.split(r"(\d+)", path.name)]


def fit_image(image: Image.Image, width: int, height: int) -> Image.Image:
    copy = image.copy()
    copy.thumbnail((width, height), Image.Resampling.LANCZOS)
    canvas = Image.new("RGB", (width, height), "white")
    x = (width - copy.width) // 2
    y = (height - copy.height) // 2
    canvas.paste(copy.convert("RGB"), (x, y))
    return canvas


def render_pages(pdf: Path, pages_dir: Path, dpi: int) -> list[Path]:
    if pages_dir.exists():
        shutil.rmtree(pages_dir)
    pages_dir.mkdir(parents=True, exist_ok=True)
    prefix = pages_dir / "page"
    subprocess.run(
        ["pdftoppm", "-png", "-r", str(dpi), str(pdf), str(prefix)],
        check=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    return sorted(pages_dir.glob("page-*.png"), key=natural_key)


def make_contact_sheet(
    page_images: list[Path],
    output_file: Path,
    cols: int,
    thumb_width: int,
    thumb_height: int,
) -> None:
    margin = 24
    gap = 18
    label_height = 28
    rows = math.ceil(len(page_images) / cols)
    sheet_width = margin * 2 + cols * thumb_width + (cols - 1) * gap
    sheet_height = margin * 2 + rows * (thumb_height + label_height) + (rows - 1) * gap
    sheet = Image.new("RGB", (sheet_width, sheet_height), "#f7f7f4")
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default()

    for index, image_path in enumerate(page_images):
        row = index // cols
        col = index % cols
        x = margin + col * (thumb_width + gap)
        y = margin + row * (thumb_height + label_height + gap)
        with Image.open(image_path) as image:
            thumb = fit_image(image, thumb_width, thumb_height)
        sheet.paste(thumb, (x, y))
        draw.rectangle([x, y, x + thumb_width, y + thumb_height], outline="#d8d8d8", width=2)
        label = f"Page {index + 1:02d}"
        bbox = draw.textbbox((0, 0), label, font=font)
        draw.text(
            (x + (thumb_width - (bbox[2] - bbox[0])) / 2, y + thumb_height + 7),
            label,
            fill="#333333",
            font=font,
        )

    output_file.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(output_file, quality=92)


def main() -> int:
    parser = argparse.ArgumentParser(description="Render PDF pages and a visual QA contact sheet.")
    parser.add_argument("pdf", help="Path to final.pdf")
    parser.add_argument("visual_dir", help="Directory where visual_check outputs are written")
    parser.add_argument("--dpi", type=int, default=110)
    parser.add_argument("--cols", type=int, default=6)
    parser.add_argument("--thumb-width", type=int, default=178)
    parser.add_argument("--thumb-height", type=int, default=242)
    args = parser.parse_args()

    pdf = Path(args.pdf).resolve()
    visual_dir = Path(args.visual_dir).resolve()
    if not pdf.exists():
        raise FileNotFoundError(f"PDF not found: {pdf}")

    pages_dir = visual_dir / "rendered_pages"
    page_images = render_pages(pdf, pages_dir, args.dpi)
    if not page_images:
        raise RuntimeError(f"No page images were rendered from {pdf}")

    contact_sheet = visual_dir / "contact_sheet_all.jpg"
    make_contact_sheet(page_images, contact_sheet, args.cols, args.thumb_width, args.thumb_height)

    report = visual_dir / "visual_contact_sheet_report.md"
    report.write_text(
        "\n".join(
            [
                "# Visual Contact Sheet",
                "",
                f"- Source PDF: `{pdf}`",
                f"- Rendered pages: {len(page_images)}",
                f"- Page image directory: `{pages_dir}`",
                f"- Full contact sheet: `{contact_sheet}`",
                "",
                "Manual QA should review the contact sheet first, then open individual page PNGs for any small cutout, scaling, or text-alignment issue.",
                "",
            ]
        ),
        encoding="utf8",
    )
    print(contact_sheet)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
