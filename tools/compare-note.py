"""Compare the dataslate surface against the in-game note.

The note is the reference the light slot is supposed to mimic, so the comparison is
worth keeping as a tool: tone (mean luminance), grain amplitude (standard deviation
of luminance, which is what "texture" means numerically), and where the light falls.

usage: python tools/compare-note.py <ours.png> <note.png>
"""
from __future__ import annotations

import sys

from PIL import Image


def stats(image: Image.Image, box, label: str) -> dict:
    crop = image.crop(box)
    pixels = list(crop.get_flattened_data() if hasattr(crop, "get_flattened_data") else crop.getdata())
    luminance = [sum(p[:3]) // 3 for p in pixels]
    n = len(luminance) or 1
    mean = sum(luminance) / n
    variance = sum((v - mean) ** 2 for v in luminance) / n
    sd = variance ** 0.5
    average = tuple(sum(p[i] for p in pixels) // n for i in range(3))
    print(
        f"  {label:<26} #{average[0]:02X}{average[1]:02X}{average[2]:02X}"
        f"   lum {mean:5.1f}   grain {sd:4.2f}   ({100 * sd / mean:4.1f}%)"
    )
    return {"mean": mean, "sd": sd}


def main() -> int:
    if len(sys.argv) < 3:
        print(__doc__)
        return 2
    ours = Image.open(sys.argv[1]).convert("RGB")
    note = Image.open(sys.argv[2]).convert("RGB")
    w, h = ours.size

    print(f"ours {ours.size}")
    # Empty screen away from text and away from the rail, and the rail itself.
    screen = stats(ours, (int(w * 0.25), int(h * 0.64), int(w * 0.56), int(h * 0.9)), "ours: empty screen")
    stats(ours, (int(w * 0.04), int(h * 0.64), int(w * 0.14), int(h * 0.9)), "ours: rail")

    print(f"note {note.size}")
    nw, nh = note.size
    reference = stats(note, (int(nw * 0.58), int(nh * 0.44), int(nw * 0.64), int(nh * 0.80)), "note: screen")

    print("\nthe gap that is left")
    print(f"  tone   {screen['mean']:5.1f} vs {reference['mean']:5.1f}  -> ours is {screen['mean'] - reference['mean']:+.1f} lum")
    print(f"  grain  {100 * screen['sd'] / screen['mean']:4.1f}% vs {100 * reference['sd'] / reference['mean']:4.1f}%")
    print("  (tone is a palette decision: the palette drives the rail, cards and")
    print("   component fills, so moving it means moving the whole light ramp)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
