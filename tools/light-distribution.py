"""Report how the dataslate's light sits across the screen at given moments.

The lamp is a moving source, so "is it dynamic" is a question about the *light
distribution*, not about a single pixel: this samples four corners of the sheet and
prints them per frame, which is also the quickest way to see whether the drift is
big enough to read.

usage: python tools/light-distribution.py <label:path> …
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


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    labels = []
    for spec in sys.argv[1:]:
        label, _, path = spec.rpartition(":")
        image = Image.open(path).convert("L")
        w, h = image.size
        values = {}
        for name, (x0, y0, x1, y1) in REGIONS.items():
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
        for name in REGIONS:
            print(f"  {name:<14} {last[name] - first[name]:+.1f} lum")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
