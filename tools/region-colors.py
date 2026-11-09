"""Report the fill colour of named regions in a screenshot, and crop them.

Sampling single pixels lies: a point lands on a glyph, an icon or an antialiased
edge. Each region is sampled as its **modal colour** over a downscaled crop,
which is the surface under the content, and the crops are also written out as a
contact sheet so the region definitions can be checked by eye.

usage: python tools/region-colors.py <image> <out-dir>

The regions are described in fractions of the image, so the same table applies to
the running app (2557x1639) and to the harness render (1600x1000).
"""
from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image, ImageDraw

# (name, left, top, right, bottom) as fractions of the image.
REGIONS = [
    ("rail / blank sidebar", 0.03, 0.30, 0.10, 0.56),
    ("rail / below nav", 0.03, 0.60, 0.10, 0.66),
    ("brand plate", 0.02, 0.040, 0.128, 0.052),
    ("new session button", 0.02, 0.076, 0.135, 0.090),
    ("session row (idle)", 0.02, 0.255, 0.135, 0.268),
    ("session row (active)", 0.02, 0.296, 0.135, 0.310),
    ("transcript ground (upper)", 0.42, 0.18, 0.46, 0.20),
    ("transcript ground (mid)", 0.42, 0.62, 0.46, 0.64),
    ("transcript ground (lower)", 0.42, 0.86, 0.46, 0.88),
    ("card / diff block", 0.36, 0.175, 0.40, 0.20),
    ("card / code block", 0.36, 0.335, 0.40, 0.355),
    ("user bubble", 0.735, 0.378, 0.760, 0.394),
    ("composer card", 0.36, 0.905, 0.40, 0.925),
    ("composer button (send)", 0.795, 0.945, 0.815, 0.962),
    ("status strip", 0.45, 0.985, 0.55, 0.995),
    ("tab underline", 0.104, 0.0685, 0.112, 0.0700),
]


def modal_color(crop: Image.Image) -> tuple[str, float]:
    """Most common colour of a crop, as #RRGGBB and its share."""
    small = crop.resize((max(1, crop.width // 2), max(1, crop.height // 2)))
    counts: dict[tuple[int, int, int], int] = {}
    data = small.get_flattened_data() if hasattr(small, "get_flattened_data") else list(small.getdata())
    for px in data:
        key = tuple((c // 4) * 4 for c in px[:3])
        counts[key] = counts.get(key, 0) + 1
    total = sum(counts.values()) or 1
    best = max(counts.items(), key=lambda kv: kv[1])
    r, g, b = best[0]
    return "#{:02X}{:02X}{:02X}".format(r, g, b), 100.0 * best[1] / total


def main() -> int:
    if len(sys.argv) < 3:
        print(__doc__)
        return 2
    source = Image.open(sys.argv[1]).convert("RGB")
    out_dir = Path(sys.argv[2])
    out_dir.mkdir(parents=True, exist_ok=True)
    w, h = source.size
    print(f"{sys.argv[1]}  {w}x{h}\n")

    thumbs = []
    print(f"{'region':<28} {'fill':<9} {'share':>6}  crop px")
    for name, l, t, r, b in REGIONS:
        box = (int(l * w), int(t * h), int(r * w), int(b * h))
        crop = source.crop(box)
        colour, share = modal_color(crop)
        print(f"{name:<28} {colour:<9} {share:5.0f}%  {box[2] - box[0]}x{box[3] - box[1]}")
        thumbs.append((name, colour, crop))

    # contact sheet: the crops at 2x, labelled by fill colour
    pad = 8
    width = max(c.width for _, _, c in thumbs) * 2 + pad * 2
    height = sum(c.height * 2 + pad + 14 for _, _, c in thumbs) + pad
    sheet = Image.new("RGB", (width, height), (32, 32, 36))
    draw = ImageDraw.Draw(sheet)
    y = pad
    for name, colour, crop in thumbs:
        scaled = crop.resize((crop.width * 2, crop.height * 2), Image.NEAREST)
        sheet.paste(scaled, (pad, y))
        draw.text((pad, y + scaled.height + 1), f"{name} = {colour}", fill=(230, 230, 235))
        y += scaled.height + pad + 14
    sheet_path = out_dir / "regions.png"
    sheet.save(sheet_path)
    print(f"\ncontact sheet: {sheet_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
