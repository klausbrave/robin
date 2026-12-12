"""Rerun the frame 981 intervention on the three stored, lossless plates."""

import argparse
from pathlib import Path

from PIL import Image, ImageChops

MEDIA = Path(__file__).resolve().parents[1] / "viewer/publish/media"
# Pillow uses a half-open box. These are left, top, right, bottom.
BOX = (56, 62, 412, 284)
EXPECTED = {"shafts": 365, "webs": 16676}


def crop(key):
    with Image.open(MEDIA / f"methods-{key}.webp") as im:
        if im.size != (864, 540):
            raise ValueError(f"{key} has a different projection or crop")
        return im.convert("RGB").convert("L").crop(BOX)


def measure(threshold=12):
    base = crop("base")
    pixels = base.width * base.height
    for key in EXPECTED:
        delta = ImageChops.difference(base, crop(key))
        count = sum(delta.histogram()[threshold + 1:])
        yield key, count, pixels


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--threshold", type=int, default=12,
                        help="Count absolute differences strictly larger than this (0 to 254).")
    args = parser.parse_args()
    if not 0 <= args.threshold <= 254:
        parser.error("threshold must be between 0 and 254")
    for key, count, pixels in measure(args.threshold):
        title = "Vanes" if key == "webs" else "Shafts"
        print(f"{title} hidden    {count:,} / {pixels:,}    {100 * count / pixels:.2f}%")
        if args.threshold == 12 and (count != EXPECTED[key] or pixels != 79032):
            raise SystemExit(f"Results for {title.lower()} differ from the published plate.")


if __name__ == "__main__":
    main()
