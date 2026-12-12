"""Render the saved eye study at 24 fps, expanding rapid blinks around key events."""

from pathlib import Path
import sys
import bpy

points = [
    (0.0, 0.0),
    (0.70, 0.28),
    (1.3, 0.48),
    (2.03, 1.39),
    (2.77, 1.64),
    (3.54, 2.70),
    (4.4, 3.44),
    (5.12, 3.73),
    (6.2, 5.18),
    (7, 5.58),
    (7.54, 5.96),
]


def source_time(elapsed):
    for (start, a), (end, b) in zip(points, points[1:]):
        if elapsed <= end:
            return a + (b - a) * (elapsed - start) / (end - start)
    return points[-1][1]


args = sys.argv[sys.argv.index("--") + 1 :]
folder = Path(args[0])
folder.mkdir(exist_ok=True, parents=True)
indices = range(180) if len(args) == 1 else map(int, args[1:])
scene = bpy.data.scenes["05 | Eye motion"]
bpy.context.window.scene = scene
scene.render.image_settings.color_mode = "RGB"
scene.render.image_settings.compression = 24
for i in indices:
    frame = 1 + 120 * source_time(i / 24)
    scene.frame_set(int(frame), subframe=frame % 1)
    scene.render.filepath = str(folder / f"{i:04}.png")
    bpy.ops.render.render(write_still=True, scene=scene.name)
