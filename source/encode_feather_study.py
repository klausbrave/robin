"""Encode and caption the four-scale feather study. Requires Pillow and FFmpeg."""

import argparse
from pathlib import Path
import subprocess
import tempfile

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
WIDTH, HEIGHT = 1200, 750
FPS = 24
SHOTS = [
    (112, "Robin wing", "Feathers separate as the wing opens · 14× slow motion"),
    (
        84,
        "Rachis and vanes",
        "Two primaries bend, twist and recover at different rates",
    ),
    (96, "Barbules and hooklets", "Magnified vane cross-section · schematic colour"),
    (72, "Down feather", "A passing gust bends the loose branching filaments"),
]


def fonts(path, size):
    try:
        return ImageFont.truetype(
            str(Path("/System/Library/Fonts/Supplemental") / path), size
        )
    except OSError:
        return ImageFont.load_default(size=size)


def fade(y):
    return round(188 * max(0.0, min(1.0, (y - 597) / 152)) ** 1.2)


def label(shot, frame, width=WIDTH, height=HEIGHT):
    n, name, detail = SHOTS[shot - 1]
    overlay = Image.new("RGBA", (width, height))
    draw = ImageDraw.Draw(overlay)
    for y in range(590, height):
        draw.line((0, y, width, y), fill=(10, 19, 17, fade(y)))
    x = 43
    if shot == 1 and frame >= 78:
        name = "Seventh primary"
        detail = "The shaft bends and the individual barbs flex with the vane"
    if shot == 3:
        detail = (
            "Hooklets engage the neighbouring barbules"
            if frame < 17
            else "Contact slides and barbules flex"
            if frame < 41
            else "A local gap opens under tension"
            if frame < 66
            else "The vane returns as tension eases"
        ) + " · magnified mechanism"
    draw.text((x, 635), name, font=fonts("Georgia.ttf", 39), fill=(248, 242, 228, 255))
    draw.text(
        (x + 1, 694), detail, font=fonts("Arial.ttf", 22), fill=(219, 224, 211, 255)
    )
    if shot == 3:
        pairs = [((214, 163, 77), "BOW BARBULES"), ((98, 183, 156), "HOOK BARBULES")]
        for k, (color, title) in enumerate(pairs):
            sx, sy = 45 + 215 * k, 47
            draw.ellipse((sx, sy, sx + 11, sy + 11), fill=(*color, 255))
            draw.text(
                (sx + 20, sy - 4),
                title,
                font=fonts("Arial Bold.ttf", 14),
                fill=(245, 239, 224, 255),
            )
    return overlay


def encode(folder, output):
    total = sum(n for n, *_ in SHOTS)
    with tempfile.TemporaryDirectory() as temp:
        metadata = Path(temp) / "chapters.txt"
        lines = [";FFMETADATA1", "title=European robin — Feather motion"]
        start = 0
        for length, title, _ in SHOTS:
            lines += [
                "[CHAPTER]",
                f"TIMEBASE=1/{FPS}",
                f"START={start}",
                f"END={start + length}",
                f"title={title}",
            ]
            start += length
        metadata.write_text("\n".join(lines) + "\n")
        command = [
            "ffmpeg",
            "-nostdin",
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-f",
            "rawvideo",
            "-pixel_format",
            "rgb24",
            "-video_size",
            f"{WIDTH}x{HEIGHT}",
            "-framerate",
            str(FPS),
            "-i",
            "pipe:0",
            "-f",
            "ffmetadata",
            "-i",
            str(metadata),
            "-map",
            "0:v:0",
            "-map_metadata",
            "1",
            "-map_chapters",
            "1",
            "-frames:v",
            str(total),
            "-vf",
            "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "17",
            "-movflags",
            "+faststart",
            "-colorspace",
            "bt709",
            "-color_primaries",
            "bt709",
            "-color_trc",
            "bt709",
            str(output),
        ]
        with subprocess.Popen(command, stdin=subprocess.PIPE) as process:
            for index, (length, *_) in enumerate(SHOTS, 1):
                for frame in range(length):
                    path = folder / f"{index}-{frame:03}.png"
                    with Image.open(path) as im:
                        combined = Image.alpha_composite(
                            im.convert("RGBA"), label(index, frame)
                        )
                        process.stdin.write(combined.convert("RGB").tobytes())
            process.stdin.close()
            if process.wait():
                raise RuntimeError("FFmpeg failed")
    print("Encoded", total, "frames")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("frames", type=Path)
    args = parser.parse_args()
    encode(args.frames, ROOT / "renders" / "Feather motion.mp4")
