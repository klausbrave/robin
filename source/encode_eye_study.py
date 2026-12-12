"""Encode the eye study directly from its numbered Blender camera frames."""

import argparse
import json
import shutil
import subprocess
import tempfile
from fractions import Fraction
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WIDTH, HEIGHT = 1200, 800
FPS = 24


def validate_frames(directory, expected, stills):
    frames = sorted(p.name for p in directory.glob("*.png"))
    count = expected if expected is not None else len(frames)
    if not frames or frames != [f"{i:04d}.png" for i in range(count)]:
        raise SystemExit(
            f"Expected {count or 'consecutive'} frames numbered from 0000.png in {directory}."
        )
    for frame in stills:
        if frame is not None and not 0 <= frame < count:
            raise SystemExit(f"Still frame {frame} is outside 0–{count - 1}.")
    for name in frames:
        with (directory / name).open("rb") as source:
            header = source.read(24)
        size = tuple(int.from_bytes(header[i : i + 4], "big") for i in (16, 20))
        if (
            header[:8] != b"\x89PNG\r\n\x1a\n"
            or header[12:16] != b"IHDR"
            or size != (WIDTH, HEIGHT)
        ):
            raise SystemExit(f"{name} must be a {WIDTH} × {HEIGHT} PNG.")
    return count


def encode(directory, output, count):
    with tempfile.TemporaryDirectory(dir=output.parent) as work:
        temporary = Path(work) / output.name
        subprocess.run(
            [
                "ffmpeg",
                "-nostdin",
                "-hide_banner",
                "-loglevel",
                "error",
                "-framerate",
                str(FPS),
                "-start_number",
                "0",
                "-i",
                str(directory / "%04d.png"),
                "-frames:v",
                str(count),
                "-map",
                "0:v:0",
                "-vf",
                "scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p",
                "-c:v",
                "libx264",
                "-preset",
                "slow",
                "-crf",
                "15",
                "-colorspace",
                "bt709",
                "-color_primaries",
                "bt709",
                "-color_trc",
                "bt709",
                "-metadata",
                "title=European Robin — Eye Study",
                "-movflags",
                "+faststart",
                str(temporary),
            ],
            check=True,
        )
        stream = json.loads(
            subprocess.check_output(
                [
                    "ffprobe",
                    "-v",
                    "error",
                    "-select_streams",
                    "v:0",
                    "-show_entries",
                    "stream=width,height,nb_frames,r_frame_rate,codec_name,pix_fmt",
                    "-of",
                    "json",
                    str(temporary),
                ],
                text=True,
            )
        )["streams"][0]
        verified = (
            (stream["width"], stream["height"]) == (WIDTH, HEIGHT)
            and int(stream["nb_frames"]) == count
            and Fraction(stream["r_frame_rate"]) == FPS
            and stream["codec_name"] == "h264"
            and stream["pix_fmt"] == "yuv420p"
        )
        if not verified:
            raise RuntimeError(
                f"Encoded video did not match the study format: {stream}"
            )
        temporary.replace(output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "frames", type=Path, help="Directory containing 0000.png onward"
    )
    parser.add_argument("--expected-frames", type=int, help="Required frame count")
    parser.add_argument(
        "--still-frame", type=int, help="Frame to copy as Eye portrait.png"
    )
    parser.add_argument(
        "--detail-frame", type=int, help="Frame to copy as Eye detail.png"
    )
    parser.add_argument(
        "--output", type=Path, default=ROOT / "renders" / "Eye study.mp4"
    )
    args = parser.parse_args()
    stills = [
        (args.still_frame, "Eye portrait.png"),
        (args.detail_frame, "Eye detail.png"),
    ]
    count = validate_frames(args.frames, args.expected_frames, [i for i, _ in stills])
    args.output.parent.mkdir(parents=True, exist_ok=True)
    encode(args.frames, args.output, count)
    for index, filename in stills:
        if index is not None:
            shutil.copyfile(
                args.frames / f"{index:04d}.png", args.output.parent / filename
            )
    print(
        f"Verified {count} frames · {WIDTH} × {HEIGHT} · {FPS} fps · {count / FPS:.3f} seconds"
    )
    print(args.output)


if __name__ == "__main__":
    main()
