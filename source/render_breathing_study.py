"""Render the ventral plumage and articulated bill during the first field recording."""
import json
from pathlib import Path
import sys

import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
frames = Path(args[0])
frames.mkdir(parents=True, exist_ok=True)
scene = bpy.data.scenes["Voice | European robin repertoire"]
bpy.context.window.scene = scene
camera = scene.camera
target = Vector((-0.028, -0.002, 0.058))
direction = Vector((-0.33, -1.0, 0.055)).normalized()
camera.location = target + direction * 0.15
camera.rotation_euler = (-direction).to_track_quat("-Z", "Y").to_euler()
camera.data.ortho_scale = 0.106
camera.data.clip_start = 0.001
camera.data.dof.use_dof = False
plate = scene.objects.get("Voice | canopy plate")
if plate:
    plate.rotation_euler = camera.rotation_euler
    plate.location = camera.location + camera.rotation_euler.to_matrix() @ Vector((0, 0, -0.46))
    plate.scale = (1.38, 1.38, 1)

scene.render.engine = "BLENDER_EEVEE"
scene.eevee.taa_render_samples = 24
scene.render.use_sequencer = False
scene.render.use_motion_blur = False
scene.render.resolution_x = 1200
scene.render.resolution_y = 800
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "JPEG"
scene.render.image_settings.color_mode = "RGB"
scene.render.image_settings.quality = 98
track = json.loads(scene["Recordings"])[0]
quiet = 31
count = quiet + round(track["audio_seconds"] * 24) + 17
print("VOICE STUDY", track["id"], count, "AUDIO START FRAMES", quiet, flush=True)
for index in map(int, args[1:]) if len(args) > 1 else range(count):
    if index < quiet:
        frame = scene.frame_start + (track["start_frame"] - scene.frame_start) * index / quiet
    else:
        frame = track["start_frame"] + index - quiet
    scene.frame_set(int(frame), subframe=frame % 1)
    scene.render.filepath = str(frames / f"{index:04}.jpg")
    bpy.ops.render.render(write_still=True, scene=scene.name)
