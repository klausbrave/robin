"""Assemble the eight unblurred model renders into the field plate."""

import argparse
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parent.parent
FONTS = Path("/System/Library/Fonts/Supplemental")
PAPER = "#f5f3ec"
INK = "#282b24"
SUBTLE = "#595e52"
RULE = "#c9c9bb"
MARGIN = 66
GAP = 18
IMAGE_W = 800
IMAGE_H = 600
WIDTH = MARGIN * 2 + 4 * IMAGE_W + 3 * GAP
HEIGHT = 1660


def font(family, size, index=0):
    return ImageFont.truetype(str(FONTS / family), size, index=index)


def draw_group(sheet, start_y, title, views, frames):
    draw = ImageDraw.Draw(sheet)
    heading = font("GillSans.ttc", 30)
    caption = font("GillSans.ttc", 26)
    frame_info = font("GillSans.ttc", 21)
    draw.text((MARGIN, start_y), title, font=heading, fill=INK, anchor="lt")
    title_width = draw.textlength(title, font=heading)
    draw.line(
        (MARGIN + title_width + 27, start_y + 12, WIDTH - MARGIN, start_y + 12),
        fill=RULE,
        width=2,
    )
    image_y = start_y + 47
    for i, (file, label, timing) in enumerate(views):
        x = MARGIN + i * (IMAGE_W + GAP)
        with Image.open(frames / f"{file}.png") as source:
            if source.size != (IMAGE_W, IMAGE_H):
                raise ValueError(
                    f"Unexpected render dimensions in {file}: {source.size}"
                )
            sheet.paste(source.convert("RGB"), (x, image_y))
        caption_y = image_y + IMAGE_H + 18
        draw.text((x, caption_y), label, font=caption, fill=INK, anchor="lt")
        if timing:
            draw.text(
                (x, caption_y + 33), timing, font=frame_info, fill=SUBTLE, anchor="lt"
            )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "frames", type=Path, help="Folder containing the eight coverage PNGs"
    )
    parser.add_argument(
        "--output", type=Path, default=ROOT / "renders" / "Pose study.jpg"
    )
    args = parser.parse_args()
    sheet = Image.new("RGB", (WIDTH, HEIGHT), PAPER)
    draw = ImageDraw.Draw(sheet)
    title = font("Baskerville.ttc", 82)
    latin = font("Baskerville.ttc", 47, index=2)
    sub = font("GillSans.ttc", 29)
    draw.text((MARGIN, 86), "European robin", font=title, fill=INK, anchor="ls")
    title_end = MARGIN + draw.textlength("European robin", font=title)
    draw.text(
        (title_end + 36, 83), "Erithacus rubecula", font=latin, fill=SUBTLE, anchor="ls"
    )
    draw.text((WIDTH - MARGIN, 84), "Pose study", font=sub, fill=SUBTLE, anchor="rs")
    draw_group(
        sheet,
        156,
        "Perched",
        [
            ("quarter", "Three-quarter view", ""),
            ("lateral", "Side view", ""),
            ("front", "Front view", ""),
            ("back", "Rear three-quarter view", ""),
        ],
        args.frames,
    )
    draw_group(
        sheet,
        889,
        "In flight",
        [
            ("dorsal", "Dorsal view", "Mid-downstroke, 220 ms after toe-off"),
            (
                "wing-side",
                "Front three-quarter view",
                "Mid-downstroke, 220 ms after toe-off",
            ),
            ("ventral", "Ventral view", "244 ms after toe-off"),
            ("landing", "Landing flare", "80 ms before touchdown"),
        ],
        args.frames,
    )
    args.output.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(args.output, quality=94, subsampling=0, dpi=(240, 240))


if __name__ == "__main__":
    main()
