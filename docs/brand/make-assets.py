#!/usr/bin/env python3
"""
Makes every logo file the web app needs from ONE source picture (a logo on a light background).

  python3 docs/brand/make-assets.py docs/brand/logo-original.png apps/web/public/brand

Needs: pip install pillow numpy
What it does:
  1. Turns the light background into transparency (solid colours stay exactly as they are).
  2. Cuts the full logo (logo.png) and the picture mark without text (logo-mark.png).
  3. Builds square icons on white: favicon, home-screen (apple-touch), PWA 192/512 and a "maskable" 512.
  4. Writes plain PNG files only: no metadata, no colour profile, no SVG (nothing that can carry a script).
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

SRC = Path(sys.argv[1] if len(sys.argv) > 1 else 'docs/brand/logo-original.png')
OUT = Path(sys.argv[2] if len(sys.argv) > 2 else 'apps/web/public/brand')
OUT.mkdir(parents=True, exist_ok=True)

LOW, HIGH = 0.04, 0.25  # how much darker than the background a pixel must be to start / finish being solid
PAD = 6  # empty border kept around a crop, in source pixels


def cut_out(path: Path) -> Image.Image:
    rgb = np.array(Image.open(path).convert('RGB')).astype(np.float64)
    frame = np.concatenate([rgb[:6].reshape(-1, 3), rgb[-6:].reshape(-1, 3), rgb[:, :6].reshape(-1, 3), rgb[:, -6:].reshape(-1, 3)])
    bg = np.median(frame, axis=0)
    darker = np.max((bg - rgb) / bg, axis=2)
    alpha = np.clip((darker - LOW) / (HIGH - LOW), 0, 1)
    alpha = alpha * alpha * (3 - 2 * alpha)  # smooth edge
    safe = np.where(alpha > 0.002, alpha, 1)[..., None]
    # Take the background out of the edge pixels so no light halo remains around the shapes.
    colour = np.where(alpha[..., None] < 1, (rgb - bg * (1 - alpha[..., None])) / safe, rgb)
    colour = np.clip(colour, 0, 255)
    out = np.dstack([colour, alpha * 255]).round().astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


def crop_to_ink(img: Image.Image, box=None, pad=PAD) -> Image.Image:
    part = img if box is None else img.crop(box)
    a = np.array(part)[..., 3]
    ys, xs = np.where(a > 40)
    l, t, r, b = max(xs.min() - pad, 0), max(ys.min() - pad, 0), min(xs.max() + pad + 1, part.width), min(ys.max() + pad + 1, part.height)
    return part.crop((l, t, r, b))


def on_white_square(mark: Image.Image, size: int, fill: float) -> Image.Image:
    """The mark centred on a white square; `fill` = share of the square the mark may use."""
    canvas = Image.new('RGBA', (size, size), (255, 255, 255, 255))
    scale = min(size * fill / mark.width, size * fill / mark.height)
    m = mark.resize((max(1, round(mark.width * scale)), max(1, round(mark.height * scale))), Image.LANCZOS)
    canvas.alpha_composite(m, ((size - m.width) // 2, (size - m.height) // 2))
    return canvas.convert('RGB')


def save(img: Image.Image, name: str) -> None:
    img.save(OUT / name, optimize=True)  # PIL writes no EXIF / ICC unless asked to
    print(f'{name:26s}{img.width}x{img.height}  {(OUT / name).stat().st_size // 1024} KB')


full = cut_out(SRC)
# The picture mark is everything above the first empty row band that follows the top figures.
alpha = np.array(full)[..., 3]
rows = (alpha > 40).sum(axis=1)
first = int(np.argmax(rows > 0))
gap = next(y for y in range(first, len(rows)) if rows[y] == 0)  # first empty row after the mark starts
mark = crop_to_ink(full, (0, 0, full.width, gap))
text = crop_to_ink(full, (0, gap, full.width, full.height))
print('mark rows', first, '-', gap, '| mark', mark.size, '| text part', text.size)

save(crop_to_ink(full), 'logo.png')
save(mark, 'logo-mark.png')
save(on_white_square(mark, 512, 0.78), 'icon-512.png')
save(on_white_square(mark, 192, 0.78), 'icon-192.png')
save(on_white_square(mark, 512, 0.56), 'icon-maskable-512.png')  # keeps the mark inside the safe zone
save(on_white_square(mark, 180, 0.78), 'apple-touch-icon.png')
# Browser tab icons are tiny, so they use only the middle of the mark (the red figure and the arch top): easier to see.
cx = mark.width // 2
tab = mark.crop((max(cx - 112, 0), 0, min(cx + 112, mark.width), mark.height))
save(on_white_square(tab, 48, 0.94), 'favicon-48.png')
save(on_white_square(tab, 32, 0.94), 'favicon-32.png')
