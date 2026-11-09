"""Sample the running app's light surface and compare it against the palette.

The comparison that matters is not "does it look like the design" in the abstract:
it is which *token* each region ended up with. The dataslate has four anchors —
paper, rail, stencil plate, primary block — and every deviation below is one of
them landing on the wrong value.

usage: python tools/sample-surface.py <image> [--grid]
"""
from __future__ import annotations

import sys

from PIL import Image

# The palette the light slot is supposed to paint (src/palette.js).
EXPECTED = {
    "paper (transcript ground)": "#C7C8D3",
    "rail (sidebar)": "#B6B7C4",
    "stencil plate (brand bar)": "#747879",
    "plate ink": "#FFFFFF",
    "primary block (action)": "#363B43",
    "action ink": "#EFEFF3",
    "card / layer-1": "#D4D4DD",
    "ink": "#363B43",
    "ink-3 (captions)": "#6E767F",
    "route (selection)": "#267F91",
}


def hexof(px: tuple[int, int, int]) -> str:
    return "#{:02X}{:02X}{:02X}".format(*px[:3])


def main() -> int:
    path = sys.argv[1]
    image = Image.open(path).convert("RGB")
    w, h = image.size
    print(f"image {w}x{h}")

    # Regions picked off the screenshot, as fractions of the window so the scale
    # factor does not matter.
    samples = {
        "rail (sidebar)": (0.055, 0.30),
        "rail (sidebar, lower)": (0.10, 0.62),
        "brand bar": (0.075, 0.046),
        "brand bar (right end)": (0.115, 0.046),
        "transcript ground": (0.55, 0.30),
        "transcript ground (lower)": (0.55, 0.80),
        "card (diff block)": (0.45, 0.19),
        "soft card (user bubble)": (0.73, 0.377),
        "composer card": (0.45, 0.90),
        "send button": (0.800, 0.949),
        "status strip (bottom)": (0.55, 0.985),
        "tab underline": (0.1665, 0.0685),
    }

    print("\nregion rehearse (fraction -> pixel)")
    for name, (fx, fy) in samples.items():
        x, y = int(fx * w), int(fy * h)
        px = image.getpixel((x, y))
        print(f"  {name:<26} ({fx:.2f},{fy:.2f}) -> ({x},{y}) {hexof(px)}")

    # A coarse grid of the chrome: what values the window actually uses.
    print("\nmost common colours (2% quantised, top 12)")
    small = image.resize((w // 2, h // 2))
    counts: dict[str, int] = {}
    for px in small.getdata():
        q = tuple((c // 8) * 8 for c in px)
        key = hexof(q)
        counts[key] = counts.get(key, 0) + 1
    total = sum(counts.values())
    for key, n in sorted(counts.items(), key=lambda kv: -kv[1])[:12]:
        print(f"  {key}  {100.0 * n / total:5.1f}%")

    print("\nexpected (src/palette.js, light slot)")
    for name, value in EXPECTED.items():
        print(f"  {name:<26} {value}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
