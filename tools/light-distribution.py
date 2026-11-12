"""Report how the dataslate's light sits across the screen at given moments.

Two questions, two modes:

- default: luminance of four corners per frame. "Is the light moving / following
  the cursor" is a question about the *balance* between regions, not about one
  pixel.
- `--spot x,y`: luminance at a point and out along a ring, which answers "is there
  a visible pool here, or just a slightly uneven sheet?".

usage:
  python tools/light-distribution.py <label:path> …
  python tools/light-distribution.py --spot 1220,760 <label:path> …
"""
from __future__ import annotations

import sys

from PIL import Image, ImageStat

# Corners of the screen area, in fractions: inside the app chrome, outside the
# transcript text, so the samples are bare sheet.
REGIONS = {
    "top-left": (0.16, 0.12, 0.31, 0.26),
    "top-right": (0.75, 0.12, 0.90, 0.26),
    "bottom-left": (0.16, 0.76, 0.31, 0.90),
    "bottom-right": (0.75, 0.76, 0.90, 0.90),
}


def patch_mean(image: Image.Image, x: int, y: int, size: int = 56) -> float:
    w, h = image.size
    box = (max(0, x - size // 2), max(0, y - size // 2), min(w, x + size // 2), min(h, y + size // 2))
    return ImageStat.Stat(image.crop(box)).mean[0]


def main() -> int:
    args = sys.argv[1:]
    spot = None
    if args and args[0] == "--spot":
        spot = tuple(int(v) for v in args[1].split(","))
        args = args[2:]
    if not args:
        print(__doc__)
        return 2

    labels = []
    for spec in args:
        label, _, path = spec.rpartition(":")
        image = Image.open(path).convert("L")
        if spot is not None:
            values = {
                "at cursor": patch_mean(image, *spot),
                "+120px": patch_mean(image, spot[0] + 120, spot[1]),
                "+240px": patch_mean(image, spot[0] + 240, spot[1]),
                "+380px": patch_mean(image, spot[0] + 380, spot[1]),
            }
            labels.append((label, values))
            print(
                f"{label:<16} "
                + "  ".join(f"{name} {value:5.1f}" for name, value in values.items())
                + f"   falloff {values['at cursor'] - values['+380px']:4.1f}"
            )
            continue
        values = {}
        for name, (x0, y0, x1, y1) in REGIONS.items():
            w, h = image.size
            box = (int(x0 * w), int(y0 * h), int(x1 * w), int(y1 * h))
            values[name] = ImageStat.Stat(image.crop(box)).mean[0]
        labels.append((label, values))
        print(
            f"{label:<12} "
            + "  ".join(f"{name} {value:5.1f}" for name, value in values.items())
            + f"   spread {max(values.values()) - min(values.values()):4.1f}"
        )

    if len(labels) > 1:
        print("\nchange between the first and last frame")
        first, last = labels[0][1], labels[-1][1]
        for name in first:
            print(f"  {name:<14} {last[name] - first[name]:+.1f} lum")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
