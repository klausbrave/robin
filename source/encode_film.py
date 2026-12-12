"""Encode the 30 fps preview with the recorded calls and shot-speed chapters."""

import argparse
from pathlib import Path
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("frames", type=Path)
args = parser.parse_args()
chapters = [
    (0, 104, "Perch, contact calls and hop • real time"),
    (104, 165, "Take-off • quarter speed"),
    (165, 198, "Flight • 0.55 speed"),
    (198, 255, "Approach and alighting • quarter speed"),
    (255, 276, "Settling • real time"),
]
files = sorted(p.name for p in args.frames.glob("*.png"))
if files != [f"{i:04d}.png" for i in range(chapters[-1][1])]:
    raise SystemExit(
        "The film requires all 276 frames, consecutively numbered from 0000."
    )
metadata = ";FFMETADATA1\ntitle=European Robin — Woodland encounter\n"
for start, end, label in chapters:
    metadata += f"[CHAPTER]\nTIMEBASE=1/30\nSTART={start}\nEND={end}\ntitle={label}\n"
with tempfile.TemporaryDirectory() as work:
    chapter_file = Path(work) / "chapters.txt"
    chapter_file.write_text(metadata)
    subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-framerate",
            "30",
            "-i",
            str(args.frames / "%04d.png"),
            "-i",
            str(root / "assets/Woodland contact call.wav"),
            "-f",
            "ffmetadata",
            "-i",
            str(chapter_file),
            "-map",
            "0:v:0",
            "-map",
            "1:a:0",
            "-map_metadata",
            "2",
            "-map_chapters",
            "2",
            "-vf",
            "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "17",
            "-colorspace",
            "bt709",
            "-color_primaries",
            "bt709",
            "-color_trc",
            "bt709",
            "-af",
            "volume=0.75,apad",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-ar",
            "48000",
            "-shortest",
            "-t",
            "9.2",
            "-movflags",
            "+faststart",
            str(root / "renders/Woodland encounter.mp4"),
        ],
        check=True,
    )
