from collections import deque
from pathlib import Path
from PIL import Image, ImageFilter
import json
import sys

PROCESS_VERSION = "cutout-v11"

INTERNAL_CLEANUP_SOURCES = {
    "ChatGPT Image 2026年5月14日 14_10_51 (1).png",
    "ChatGPT Image 2026年5月14日 14_30_30 (5).png",
}

def is_neutral_background(pixel):
    r, g, b = pixel[:3]
    return max(r, g, b) > 205 and max(r, g, b) - min(r, g, b) < 20


def is_green_screen(pixel):
    r, g, b = pixel[:3]
    return g > 150 and g - r > 25 and g - b > 20


def is_loose_neutral(pixel):
    r, g, b = pixel[:3]
    return max(r, g, b) > 190 and max(r, g, b) - min(r, g, b) < 45

def is_edge_background(pixel):
    return is_neutral_background(pixel) or is_green_screen(pixel)


def is_fringe_background(pixel):
    r, g, b = pixel[:3]
    neutral = max(r, g, b) > 188 and max(r, g, b) - min(r, g, b) < 34
    green_screen = g > 135 and g - r > 18 and g - b > 14
    return neutral or green_screen


def has_transparent_neighbor(mask, x, y, width, height, radius=2):
    for ny in range(max(0, y - radius), min(height, y + radius + 1)):
        row = ny * width
        for nx in range(max(0, x - radius), min(width, x + radius + 1)):
            if mask[row + nx]:
                return True
    return False


def remove_large_background_islands(pixels, mask, width, height):
    seen = bytearray(width * height)
    for y in range(height):
        for x in range(width):
            start = y * width + x
            if seen[start] or mask[start] or not is_edge_background(pixels[x, y]):
                continue
            queue = deque([(x, y)])
            seen[start] = 1
            component = []
            touches_removed = False
            while queue:
                cx, cy = queue.popleft()
                idx = cy * width + cx
                component.append(idx)
                if has_transparent_neighbor(mask, cx, cy, width, height, radius=1):
                    touches_removed = True
                for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                    if 0 <= nx < width and 0 <= ny < height:
                        nidx = ny * width + nx
                        if seen[nidx] or mask[nidx] or not is_edge_background(pixels[nx, ny]):
                            continue
                        seen[nidx] = 1
                        queue.append((nx, ny))
            neutralish = sum(1 for idx in component if is_loose_neutral(pixels[idx % width, idx // width]))
            if touches_removed or (len(component) > 1800 and neutralish / len(component) > 0.7):
                for idx in component:
                    mask[idx] = 1


def restore_known_foreground(source, source_pixels, output):
    if source.name != "ChatGPT Image 2026年5月14日 14_10_51 (1).png":
        return
    output_pixels = output.load()
    for y in range(314, 374):
        for x in range(252, 382):
            r, g, b, a = source_pixels[x, y]
            if max(r, g, b) > 190 and max(r, g, b) - min(r, g, b) < 42:
                output_pixels[x, y] = (r, g, b, a)


def cutout_image(source, target):
    image = Image.open(source).convert("RGBA")
    width, height = image.size
    pixels = image.load()
    visited = bytearray(width * height)
    queue = deque()
    needs_internal_cleanup = source.name in INTERNAL_CLEANUP_SOURCES

    def push(x, y):
        idx = y * width + x
        if visited[idx]:
            return
        if not is_edge_background(pixels[x, y]):
            return
        visited[idx] = 1
        queue.append((x, y))

    for x in range(width):
        push(x, 0)
        push(x, height - 1)
    for y in range(height):
        push(0, y)
        push(width - 1, y)

    while queue:
        x, y = queue.popleft()
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < width and 0 <= ny < height:
                push(nx, ny)

    if needs_internal_cleanup:
        remove_large_background_islands(pixels, visited, width, height)

    output = Image.new("RGBA", image.size)
    output_pixels = output.load()
    for y in range(height):
        for x in range(width):
            idx = y * width + x
            r, g, b, a = pixels[x, y]
            alpha = 0 if visited[idx] else a
            if needs_internal_cleanup and alpha and is_fringe_background((r, g, b, a)) and has_transparent_neighbor(visited, x, y, width, height):
                alpha = 0
            output_pixels[x, y] = (r, g, b, alpha)

    restore_known_foreground(source, pixels, output)

    alpha = output.getchannel("A").filter(ImageFilter.GaussianBlur(0.35))
    output.putalpha(alpha)

    bbox = output.getbbox()
    if bbox:
        output = output.crop(bbox)
    output.save(target)
    return output.size


def main():
    if len(sys.argv) != 3:
        raise SystemExit("Usage: process_design_assets.py <source_dir> <target_dir>")
    source_dir = Path(sys.argv[1])
    target_dir = Path(sys.argv[2])
    target_dir.mkdir(parents=True, exist_ok=True)
    manifest_path = target_dir / "manifest.json"
    prior_version = ""
    if manifest_path.exists():
        try:
            prior = json.loads(manifest_path.read_text(encoding="utf8"))
            prior_version = prior[0].get("processVersion", "") if prior else ""
        except Exception:
            prior_version = ""
    manifest = []
    for index, source in enumerate(sorted(source_dir.glob("*.png")), start=1):
        target = target_dir / f"design_{index:02d}.png"
        try:
            if prior_version == PROCESS_VERSION and target.exists() and target.stat().st_mtime >= source.stat().st_mtime:
                with Image.open(target) as existing:
                    size = existing.size
            else:
                size = cutout_image(source, target)
            manifest.append({
                "id": f"design_{index:02d}",
                "processVersion": PROCESS_VERSION,
                "source": source.name,
                "path": f"assets/design/{target.name}",
                "width": size[0],
                "height": size[1]
            })
        except Exception as error:
            manifest.append({
                "id": f"design_{index:02d}",
                "source": source.name,
                "error": str(error)
            })
    (target_dir / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf8")


if __name__ == "__main__":
    main()
