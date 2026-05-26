#!/usr/bin/env python3
import json
import sys
from pathlib import Path
from PIL import Image, ImageChops


def main():
    if len(sys.argv) != 3:
        print("usage: pixel_diff.py A.png B.png", file=sys.stderr)
        return 2
    a_path = Path(sys.argv[1])
    b_path = Path(sys.argv[2])
    a = Image.open(a_path).convert("RGB")
    b = Image.open(b_path).convert("RGB")
    width = min(a.width, b.width)
    height = min(a.height, b.height)
    a_crop = a.crop((0, 0, width, height))
    b_crop = b.crop((0, 0, width, height))
    diff = ImageChops.difference(a_crop, b_crop)
    bbox = diff.getbbox()
    nonzero = 0
    total_abs = 0
    if bbox:
        pixels = diff.load()
        for y in range(height):
            for x in range(width):
                r, g, bl = pixels[x, y]
                value = r + g + bl
                if value:
                    nonzero += 1
                    total_abs += value
    total = width * height
    result = {
        "imageA": str(a_path),
        "imageB": str(b_path),
        "sizeA": [a.width, a.height],
        "sizeB": [b.width, b.height],
        "comparedSize": [width, height],
        "differentPixels": nonzero,
        "differentPixelRatio": round(nonzero / total, 8) if total else 0,
        "meanAbsChannelDiff": round(total_abs / (total * 3), 6) if total else 0,
        "diffBoundingBox": list(bbox) if bbox else None
    }
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
