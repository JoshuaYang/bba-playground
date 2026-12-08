#!/usr/bin/env python3
"""
Process images/街机篮球道具精灵图集.png (7x3 grid, 21 items) into a clean
1120x480 (160x160 per cell) transparent WebP sprite sheet at assets/items.webp.

Uses valley-finding around expected 7-column / 3-row splits so icons with uneven
horizontal spacing are sliced right through the empty gaps with zero bleeding.
"""

from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC_PATH = ROOT / "images" / "街机篮球道具精灵图集.png"
OUT_PATH = ROOT / "public" / "assets" / "items.webp"

COLS = 7
ROWS = 3
CELL_SIZE = 160
MARGIN = 10
TARGET_MAX = CELL_SIZE - MARGIN * 2


def clean_background(im: Image.Image) -> Image.Image:
    """Remove faint white/gray background haze while preserving crisp icons."""
    img = im.copy().convert("RGBA")
    px = img.load()
    w, h = img.size

    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a < 55:
                px[x, y] = (0, 0, 0, 0)
                continue
            sat = max(r, g, b) - min(r, g, b)
            luma = (r + g + b) / 3
            if (a < 160 and sat < 26 and luma > 145) or (luma > 240 and sat < 12 and a < 245):
                px[x, y] = (0, 0, 0, 0)
    return img


def find_valley_cuts(counts, n_parts, search_radius=75):
    """Find n_parts - 1 cut positions at minimum density valleys near equal intervals."""
    length = len(counts)
    cuts = [0]
    for k in range(1, n_parts):
        center = round(k * length / n_parts)
        lo = max(cuts[-1] + 40, center - search_radius)
        hi = min(length - 40, center + search_radius)
        min_val = min(counts[lo : hi + 1])
        # Pick the midpoint of the widest run of minimum values (typically 0)
        best_x = center
        best_dist = 10**9
        for x in range(lo, hi + 1):
            if counts[x] == min_val and abs(x - center) < best_dist:
                best_dist = abs(x - center)
                best_x = x
        cuts.append(best_x)
    cuts.append(length)
    return [(cuts[i], cuts[i + 1]) for i in range(n_parts)]


def strip_bottom_shadow(cell: Image.Image) -> Image.Image:
    """Trim faint neutral gray elliptical drop shadow at the bottom of an extracted icon."""
    img = cell.copy().convert("RGBA")
    px = img.load()
    w, h = img.size
    cut_y = int(h * 0.80)
    for y in range(cut_y, h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            sat = max(r, g, b) - min(r, g, b)
            luma = (r + g + b) / 3
            if sat < 22 and luma > 135 and a < 225:
                px[x, y] = (0, 0, 0, 0)
    return img


def main():
    if not SRC_PATH.exists():
        raise FileNotFoundError(f"Missing {SRC_PATH}")

    raw = Image.open(SRC_PATH).convert("RGBA")
    im = clean_background(raw)
    w, h = im.size
    a_px = im.getchannel("A").load()

    # Row cuts (3 rows)
    row_counts = [sum(1 for x in range(w) if a_px[x, y] > 100) for y in range(h)]
    row_segs = find_valley_cuts(row_counts, ROWS, search_radius=60)

    sheet = Image.new("RGBA", (CELL_SIZE * COLS, CELL_SIZE * ROWS), (0, 0, 0, 0))

    for r_idx, (ry0, ry1) in enumerate(row_segs):
        col_counts = [
            sum(1 for y in range(ry0, ry1) if a_px[x, y] > 100)
            for x in range(w)
        ]
        col_segs = find_valley_cuts(col_counts, COLS, search_radius=75)

        for c_idx, (cx0, cx1) in enumerate(col_segs):
            crop = im.crop((cx0, ry0, cx1, ry1))
            crop = strip_bottom_shadow(crop)
            bbox = crop.getchannel("A").point(lambda p: 255 if p > 45 else 0).getbbox()
            if not bbox:
                continue
            icon = crop.crop(bbox)
            cw, ch = icon.size
            scale = min(TARGET_MAX / cw, TARGET_MAX / ch)
            nw = max(1, round(cw * scale))
            nh = max(1, round(ch * scale))
            resized = icon.resize((nw, nh), Image.Resampling.LANCZOS)

            dx = (CELL_SIZE - nw) // 2
            dy = (CELL_SIZE - nh) // 2
            sheet.paste(resized, (c_idx * CELL_SIZE + dx, r_idx * CELL_SIZE + dy), resized)

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(OUT_PATH, format="WEBP", quality=88, method=6)
    src_kb = SRC_PATH.stat().st_size / 1024
    dst_kb = OUT_PATH.stat().st_size / 1024
    print(f"OK  rows={row_segs} -> {OUT_PATH.name} ({CELL_SIZE*COLS}x{CELL_SIZE*ROWS}, {dst_kb:.0f} KB from {src_kb:.0f} KB)")


if __name__ == "__main__":
    main()
