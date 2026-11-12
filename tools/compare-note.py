"""Compare the dataslate surface against the in-game note.

The note is the reference the light slot is supposed to mimic, so the comparison is
worth keeping as a tool: tone (mean luminance) and **grain**, which is measured as
a high-pass, not as a raw standard deviation — a crop that spans the screen's
shading has a large σ that is mostly falloff, not texture. Subtracting a blurred
copy isolates the fibre.

usage: python tools/compare-note.py <ours.png> <note.png>
"""
from __future__ import annotations

import sys

from PIL import Image, ImageFilter, ImageChops, ImageStat


def luminance(image: Image.Image) -> Image.Image:
    return image.convert("L")


def stats(image: Image.Image, box, label: str) -> dict:
    crop = image.crop(box)
    grey = luminance(crop)
    pixels = list(grey.get_flattened_data() if hasattr(grey, "get_flattened_data") else grey.getdata())
    n = len(pixels) or 1
    mean = sum(pixels) / n

    # Grain = what survives a blur. This is the number worth matching: a raw σ on a
    # crop that spans the screen's shading mostly reports the shading.
    smoothed = grey.filter(ImageFilter.GaussianBlur(radius=6))
    detail = ImageChops.difference(grey, smoothed)
    detail_pixels = list(
        detail.get_flattened_data() if hasattr(detail, "get_flattened_data") else detail.getdata()
    )
    grain_sd = ImageStat.Stat(detail).stddev[0]

    average = tuple(sum(p[i] for p in pixels) // n for i in range(3)) if False else None
    rgb = crop.convert("RGB").resize((1, 1), Image.LANCZOS).getpixel((0, 0))
    print(
        f"  {label:<24} #{rgb[0]:02X}{rgb[1]:02X}{rgb[2]:02X}"
        f"   lum {mean:5.1f}   grain {grain_sd:4.2f}   ({100 * grain_sd / mean:4.1f}%)"
    )
    return {"mean": mean, "grain": grain_sd, "grain_pct": 100 * grain_sd / mean}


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
    print(f"  grain  {screen['grain_pct']:4.1f}% vs {reference['grain_pct']:4.1f}%  -> ours is {screen['grain_pct'] - reference['grain_pct']:+.1f} points")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
