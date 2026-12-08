#!/usr/bin/env python3
"""
Batch-process raw 2x5 student head sprite sheets from images/head/*.png
into standardized 1280x512 (256x256 per cell) transparent WebP sprite sheets
in assets/heads/<id>.webp.

Features:
- Strips faint outer grid borders (e.g. rounded light-gray frames from AI previews).
- Uses cell 0 (neutral face) as scale reference so heads don't shrink/grow on wide expressions.
- Aligns every cell consistently by bottom-center (chin/neck anchor) to prevent head jitter.
- Compresses ~2.4MB PNGs down to ~100KB WebP for fast web loading.
"""

from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "images" / "head"
OUT_DIR = ROOT / "public" / "assets" / "heads"

COLS = 5
ROWS = 2
CELL_SIZE = 256
MARGIN = 12
TARGET_MAX = CELL_SIZE - MARGIN * 2  # 232px


def strip_outer_grid_frame(cell: Image.Image) -> Image.Image:
    """Remove faint light-gray rectangular border lines near cell edges."""
    img = cell.copy().convert("RGBA")
    px = img.load()
    w, h = img.size
    edge_band = 18

    for y in range(h):
        for x in range(w):
            in_edge = (
                x < edge_band
                or x >= w - edge_band
                or y < edge_band
                or y >= h - edge_band
            )
            if not in_edge:
                continue
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            # Light neutral gray or very faint alpha near borders -> frame artifact
            sat = max(r, g, b) - min(r, g, b)
            luma = (r + g + b) / 3
            if a < 110 or (luma > 185 and sat < 28):
                px[x, y] = (0, 0, 0, 0)

    return img


def get_head_bbox(cell: Image.Image):
    """Return bounding box of non-transparent pixels (alpha > 20)."""
    alpha = cell.getchannel("A")
    mask = alpha.point(lambda p: 255 if p > 20 else 0)
    return mask.getbbox()


def process_sheet(src_path: Path, dst_path: Path) -> None:
    im = Image.open(src_path).convert("RGBA")
    w, h = im.size

    cells = []
    bboxes = []
    for row in range(ROWS):
        y0 = round(row * h / ROWS)
        y1 = round((row + 1) * h / ROWS)
        for col in range(COLS):
            x0 = round(col * w / COLS)
            x1 = round((col + 1) * w / COLS)
            raw_cell = im.crop((x0, y0, x1, y1))
            clean_cell = strip_outer_grid_frame(raw_cell)
            bbox = get_head_bbox(clean_cell)
            cells.append(clean_cell)
            bboxes.append(bbox)

    # Use cell 0 (default neutral face) as reference scale so face size stays consistent
    ref_bbox = bboxes[0]
    if not ref_bbox:
        raise ValueError(f"Empty cell 0 in {src_path}")
    ref_w = ref_bbox[2] - ref_bbox[0]
    ref_h = ref_bbox[3] - ref_bbox[1]
    base_scale = min(TARGET_MAX / ref_w, TARGET_MAX / ref_h)

    sheet = Image.new("RGBA", (CELL_SIZE * COLS, CELL_SIZE * ROWS), (0, 0, 0, 0))

    for idx, (cell, bbox) in enumerate(zip(cells, bboxes)):
        if not bbox:
            continue
        cropped = cell.crop(bbox)
        cw, ch = cropped.size

        # Keep uniform scale unless extra effects (like exclamation mark / fist) overflow
        scale = min(base_scale, (CELL_SIZE - 8) / cw, (CELL_SIZE - 8) / ch)
        nw = max(1, round(cw * scale))
        nh = max(1, round(ch * scale))
        resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)

        # Anchor horizontally centered, vertically aligned to bottom chin anchor
        dx = (CELL_SIZE - nw) // 2
        dy = (CELL_SIZE - MARGIN) - nh
        dy = max(4, min(CELL_SIZE - nh - 4, dy))

        col = idx % COLS
        row = idx // COLS
        sheet.paste(resized, (col * CELL_SIZE + dx, row * CELL_SIZE + dy), resized)

    dst_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(dst_path, format="WEBP", quality=86, method=6)

    src_kb = src_path.stat().st_size / 1024
    dst_kb = dst_path.stat().st_size / 1024
    print(f"OK  {src_path.name} ({w}x{h}, {src_kb:.0f} KB) -> {dst_path.name} (1280x512, {dst_kb:.0f} KB)")


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    files = sorted(SRC_DIR.glob("*.png"))
    if not files:
        print(f"No PNG files found in {SRC_DIR}")
        return
    for src in files:
        dst = OUT_DIR / f"{src.stem}.webp"
        process_sheet(src, dst)


if __name__ == "__main__":
    main()
