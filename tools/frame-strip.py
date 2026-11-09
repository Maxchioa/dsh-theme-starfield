"""Stitch a set of harness frames into one labelled strip, for comparison.

The star map is now navigated rather than scrolled, and a single still cannot show
that: what has to be seen is the *same* volume from different camera poses. This
builds a horizontal strip of frames taken at chosen moments, each labelled, so the
effect can be judged (and reviewed later) without a screen recording.

usage: python tools/frame-strip.py <out.png> <label:path> <label:path> …
"""
from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image, ImageDraw

LABEL_H = 26
GAP = 6


def main() -> int:
    if len(sys.argv) < 3:
        print(__doc__)
        return 2
    out = Path(sys.argv[1])
    frames = []
    for spec in sys.argv[2:]:
        label, _, path = spec.partition(':')
        frames.append((label, Image.open(path).convert('RGB')))

    width = sum(f.width for _, f in frames) + GAP * (len(frames) - 1)
    height = max(f.height for _, f in frames) + LABEL_H
    strip = Image.new('RGB', (width, height), (24, 26, 32))
    draw = ImageDraw.Draw(strip)

    x = 0
    for label, frame in frames:
        strip.paste(frame, (x, LABEL_H))
        draw.text((x + 6, 7), label, fill=(232, 236, 242))
        x += frame.width + GAP

    strip.save(out)
    print(f"wrote {out} ({strip.width}x{strip.height})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
