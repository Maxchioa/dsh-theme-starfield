"""Crop the same *pixel* window out of several renders and stack them 1:1.

Amplitude decisions about texture cannot be made from a downscaled thumbnail: at
100% a 2% grain is obvious and at 25% it has vanished. This takes a 320×240 window
out of each capture without scaling, labelled, so candidates and the reference can
be compared at the pixel level.

usage: python tools/grain-compare.py <out.png> <label:path:x,y> …
"""
from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image, ImageDraw

SIZE = (320, 240)
LABEL_H = 22
GAP = 4


def main() -> int:
    if len(sys.argv) < 3:
        print(__doc__)
        return 2
    out = Path(sys.argv[1])
    panels = []
    for spec in sys.argv[2:]:
        label, _, rest = spec.partition(':')
        path, _, offset = rest.rpartition(':')
        x, y = (int(v) for v in offset.split(','))
        image = Image.open(path).convert('RGB')
        panels.append((label, image.crop((x, y, x + SIZE[0], y + SIZE[1]))))

    cols = 2
    rows = (len(panels) + cols - 1) // cols
    sheet = Image.new(
        "RGB",
        (cols * (SIZE[0] + GAP) + GAP, rows * (SIZE[1] + LABEL_H + GAP) + GAP),
        (26, 28, 34),
    )
    draw = ImageDraw.Draw(sheet)
    for index, (label, panel) in enumerate(panels):
        col = index % cols
        row = index // cols
        x = GAP + col * (SIZE[0] + GAP)
        y = GAP + row * (SIZE[1] + LABEL_H + GAP)
        sheet.paste(panel, (x, y + LABEL_H))
        draw.text((x + 4, y + 6), label, fill=(236, 240, 246))
    sheet.save(out)
    print(f"wrote {out} ({sheet.width}x{sheet.height})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
