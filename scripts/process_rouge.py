#!/usr/bin/env python3
"""
Batch-process raw roguelike sprite sheets in images/rouge/*.png into clean,
standardized WebP sheets in public/assets/rouge/*.webp.
"""

from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "images" / "rouge"
OUT = ROOT / "public" / "assets" / "rouge"


def clean_soft_bg(im: Image.Image, white_thresh=244):
    """Strip faint near-white haze if present while preserving crisp artwork."""
    img = im.copy().convert("RGBA")
    px = img.load()
    w, h = img.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a < 28:
                px[x, y] = (0, 0, 0, 0)
            elif a < 140 and max(r, g, b) - min(r, g, b) < 20 and (r + g + b) / 3 > 195:
                px[x, y] = (0, 0, 0, 0)
            elif a < 245 and (r + g + b) / 3 > white_thresh and max(r, g, b) - min(r, g, b) < 8:
                px[x, y] = (0, 0, 0, 0)
    return img


def process_grid(src_name: str, out_name: str, cols: int, rows: int, cell_size: int, align="center", margin=8):
    src_path = SRC / src_name
    if not src_path.exists():
        print(f"SKIP missing {src_name}")
        return

    raw = Image.open(src_path).convert("RGBA")
    im = clean_soft_bg(raw)
    w, h = im.size
    sheet = Image.new("RGBA", (cols * cell_size, rows * cell_size), (0, 0, 0, 0))
    target = cell_size - margin * 2

    # For character animation sheets, keep consistent scale based on median cell height
    cells = []
    bboxes = []
    for r in range(rows):
        y0 = round(r * h / rows)
        y1 = round((r + 1) * h / rows)
        for c in range(cols):
            x0 = round(c * w / cols)
            x1 = round((c + 1) * w / cols)
            cell = im.crop((x0, y0, x1, y1))
            bbox = cell.getchannel("A").point(lambda p: 255 if p > 35 else 0).getbbox()
            cells.append((c, r, cell))
            bboxes.append(bbox)

    valid_hs = sorted((b[3] - b[1]) for b in bboxes if b)
    valid_ws = sorted((b[2] - b[0]) for b in bboxes if b)
    med_h = valid_hs[len(valid_hs) // 2] if valid_hs else target
    med_w = valid_ws[len(valid_ws) // 2] if valid_ws else target
    uniform_scale = min(target / max(1, med_w), target / max(1, med_h))

    for (c, r, cell), bbox in zip(cells, bboxes):
        if not bbox:
            continue
        icon = cell.crop(bbox)
        cw, ch = icon.size
        if align == "bottom":
            scale = min(uniform_scale, (cell_size - 6) / cw, (cell_size - 6) / ch)
        else:
            scale = min(target / cw, target / ch)
        nw = max(1, round(cw * scale))
        nh = max(1, round(ch * scale))
        resized = icon.resize((nw, nh), Image.Resampling.LANCZOS)

        dx = (cell_size - nw) // 2
        if align == "bottom":
            dy = (cell_size - margin) - nh
            dy = max(2, min(cell_size - nh - 2, dy))
        else:
            dy = (cell_size - nh) // 2
        sheet.paste(resized, (c * cell_size + dx, r * cell_size + dy), resized)

    dst_path = OUT / out_name
    dst_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(dst_path, format="WEBP", quality=86, method=5)
    print(
        f"OK  {src_name} ({src_path.stat().st_size/1024:.0f} KB) -> "
        f"{out_name} ({cols*cell_size}x{rows*cell_size}, {dst_path.stat().st_size/1024:.0f} KB)"
    )


def process_tiles():
    """Extract seamless-cropped grass/flower/dirt/stone tiles without dark grid borders."""
    src_path = SRC / "卡通风格草地地形瓦片图集.png"
    if not src_path.exists():
        return
    im = Image.open(src_path).convert("RGB")
    w, h = im.size
    cols, rows = 8, 4
    cell_size = 128

    # Pick 8 clean tiles: 5 grass/flower variants (row 0, col 0..4), 1 dirt (row 1, col 1), 2 stone (row 2, col 0 & 4)
    picks = [
        (0, 0), (1, 0), (2, 0), (3, 0), (4, 0),
        (1, 1), (0, 2), (4, 2),
    ]
    sheet = Image.new("RGB", (len(picks) * cell_size, cell_size))

    for i, (c, r) in enumerate(picks):
        x0 = round(c * w / cols)
        x1 = round((c + 1) * w / cols)
        y0 = round(r * h / rows)
        y1 = round((r + 1) * h / rows)
        # Inset generously to crop out rounded dark border frame completely
        cw, ch = x1 - x0, y1 - y0
        ix = round(cw * 0.12)
        iy = round(ch * 0.14)
        tile = im.crop((x0 + ix, y0 + iy, x1 - ix, y1 - iy))
        # Center-crop square
        tw, th = tile.size
        side = min(tw, th)
        sx = (tw - side) // 2
        sy = (th - side) // 2
        sq = tile.crop((sx, sy, sx + side, sy + side)).resize((cell_size, cell_size), Image.Resampling.LANCZOS)
        sheet.paste(sq, (i * cell_size, 0))

    dst_path = OUT / "tiles.webp"
    dst_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(dst_path, format="WEBP", quality=86, method=5)
    print(f"OK  tiles -> tiles.webp ({sheet.size[0]}x{sheet.size[1]}, {dst_path.stat().st_size/1024:.0f} KB)")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    process_grid("无头角色动漫动作精灵表.png", "hero_body.webp", 8, 4, 160, align="bottom", margin=8)
    process_grid("蓝色史莱姆动作精灵表.png", "slime.webp", 8, 4, 128, align="bottom", margin=8)
    process_grid("史莱姆王动画精灵图集.png", "slime_king.webp", 8, 4, 192, align="bottom", margin=8)
    process_grid("彩色卡通怪物机器人图鉴.png", "monsters.webp", 4, 3, 160, align="bottom", margin=8)
    process_grid("炫彩卡通武器道具图标合集.png", "weapons.webp", 4, 4, 160, align="center", margin=8)
    process_grid("绚彩RPG道具图标合集.png", "rpg_icons.webp", 8, 5, 128, align="center", margin=6)
    process_grid("卡通风格森林资源图标合集.png", "props.webp", 4, 4, 192, align="bottom", margin=8)
    process_grid("彩色卡通爆炸特效精灵图集.png", "vfx.webp", 4, 4, 192, align="center", margin=6)
    process_tiles()


if __name__ == "__main__":
    main()
