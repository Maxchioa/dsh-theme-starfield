"""Print a scan line as runs of equal colour, so element fills can be read off.

`sample one pixel` misses thin elements and lands on glyphs; a run-length scan
along a row or column shows where each surface starts and ends. Colours are
quantised to 3 bits per channel by default, which collapses antialiasing noise
but keeps a 4-value difference visible.

usage:
  python tools/scan-line.py <image> h <y-fraction> [x0 x1]
  python tools/scan-line.py <image> v <x-fraction> [y0 y1]
"""
from __future__ import annotations

import sys

from PIL import Image


def hexof(px) -> str:
    return "#{:02X}{:02X}{:02X}".format(*px[:3])


def quantise(px, bits: int):
    step = 1 << bits
    return tuple((c // step) * step for c in px[:3])


def main() -> int:
    if len(sys.argv) < 4:
        print(__doc__)
        return 2
    path, axis, at = sys.argv[1], sys.argv[2], float(sys.argv[3])
    span = [float(x) for x in sys.argv[4:6]] if len(sys.argv) >= 6 else [0.0, 1.0]
    image = Image.open(path).convert("RGB")
    w, h = image.size
    bits = 3

    if axis == "h":
        y = min(h - 1, int(at * h))
        points = [(x, y) for x in range(int(span[0] * w), int(span[1] * w))]
        print(f"horizontal scan at y={y} ({at:.3f} of {h}), x {points[0][0]}..{points[-1][0]}")
    elif axis == "v":
        x = min(w - 1, int(at * w))
        points = [(x, y) for y in range(int(span[0] * h), int(span[1] * h))]
        print(f"vertical scan at x={x} ({at:.3f} of {w}), y {points[0][1]}..{points[-1][1]}")
    else:
        print("axis must be h or v")
        return 2

    runs = []
    for point in points:
        colour = quantise(image.getpixel(point), bits)
        if runs and runs[-1][0] == colour:
            runs[-1][2] = point
            runs[-1][3] += 1
        else:
            runs.append([colour, point, point, 1])

    for colour, start, end, count in runs:
        if count < 3:
            continue
        pos = start[0] if axis == "h" else start[1]
        length = end[0] - start[0] if axis == "h" else end[1] - start[1]
        print(f"  {hexof(colour)}  at {pos:>5}  len {length:>5}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
