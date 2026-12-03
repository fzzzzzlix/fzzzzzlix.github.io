"""Resize one image to its final slot at <=200 dpi.

usage: prep_image.py SRC OUT CSS_W CSS_H FIT
  CSS_W/CSS_H are the slot size in CSS px (96 px = 1 in). CSS_H may be 0 (auto).
  FIT is cover (crop to the slot) or contain (fit inside it).
Prints the final CSS width and height of the placed image.
"""
import sys
from PIL import Image, ImageOps

src, out, cw, ch, fit = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4]), sys.argv[5]
SCALE = 200 / 96  # CSS px -> pixels at 200 dpi
im = ImageOps.exif_transpose(Image.open(src))
if getattr(im, "is_animated", False):
    im.seek(0)
im = im.convert("RGBA") if im.mode in ("RGBA", "LA", "P") and out.endswith(".png") else im.convert("RGB")
w, h = im.size
if fit == "cover" and ch > 0:
    target = cw / ch
    if w / h > target:
        nw = round(h * target); x = (w - nw) // 2; im = im.crop((x, 0, x + nw, h))
    else:
        nh = round(w / target); y = (h - nh) // 2; im = im.crop((0, y, w, y + nh))
    fw, fh = cw, ch
else:
    r = w / h
    fw = cw; fh = cw / r
    if ch > 0 and fh > ch:
        fh = ch; fw = ch * r
pw, ph = round(fw * SCALE), round(fh * SCALE)
if pw < im.size[0]:
    im = im.resize((pw, ph), Image.LANCZOS)
if out.endswith(".png"):
    im.save(out, optimize=True)
else:
    im.save(out, quality=84, optimize=True, progressive=True)
print(f"{fw:.1f} {fh:.1f}")
