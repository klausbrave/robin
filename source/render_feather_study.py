"""Render the four Blender studies into frames for the annotated film."""

import os
import sys
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "source"))
from motion import FPS, TO

FPS_FILM = 24
WING_START = TO - 0.085
WING_RATE = 0.073
SHOTS = [
    ("01", 112, lambda i: 1 + FPS * (WING_START + WING_RATE * i / FPS_FILM)),
    ("02", 84, lambda i: i + 1),
    ("03", 96, lambda i: i + 1),
    ("Down", 72, lambda i: i + 1),
]


def render(index, folder, proof):
    prefix, length, time_at = SHOTS[index - 1]
    scene = next(s for s in bpy.data.scenes if s.name.startswith(prefix))
    if bpy.context.window:
        bpy.context.window.scene = scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = int(os.getenv("ROBIN_DETAIL_SAMPLES", "12"))
    scene.render.use_sequencer = False
    scene.render.use_compositing = False
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 750
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.compression = 29
    scene.render.film_transparent = False
    if hasattr(scene.render, "use_motion_blur"):
        scene.render.use_motion_blur = False
    folder.mkdir(parents=True, exist_ok=True)
    frames = [int(length * 0.53)] if proof else range(length)
    if not proof and os.getenv("ROBIN_TEST_FRAMES"):
        frames = [int(n) for n in os.getenv("ROBIN_TEST_FRAMES").split(",")]
    study_camera = scene.camera
    for i in frames:
        target = folder / (f"{index}-proof.png" if proof else f"{index}-{i:03}.png")
        if target.is_file() and not proof:
            continue
        f = time_at(i)
        scene.frame_set(int(f), subframe=f % 1)
        if index == 1:
            scene.camera = (
                scene.objects["Feather study | P7 barb crop"]
                if i >= 78
                else study_camera
            )
        scene.render.filepath = str(target)
        bpy.ops.render.render(write_still=True, scene=scene.name)
    print("DONE", index, len(frames), flush=True)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :]
    index = int(args[0])
    render(index, Path(args[1]), "--proof" in args)
