"""Add an editable 25 fps song scene in Blender 5.3, leaving saving to the caller.

blender -b "European Robin - Feather, Eye and Voice.blend" \
    --python-exit-code 1 -P source/filmed_song.py -P your_render_or_save_script.py
"""

import hashlib
import json
import math
from pathlib import Path
import wave

import bpy
from mathutils import Matrix, Quaternion
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SCENE_NAME = "Voice | Filmed song"
SOURCE_SCENE = "Voice | European robin repertoire"
REPERTOIRE = ROOT / "assets/repertoire"
GAPE_RADIANS = math.radians(14.5)  # Same range as the viewer's Mandible quaternion.
FPS = 25


def read_song():
    recording = next(
        row for row in json.loads((REPERTOIRE / "manifest.json").read_text())
        if row["id"] == "profile_song"
    )
    path = REPERTOIRE / recording["file"]
    bank = json.loads((ROOT / "viewer/public/assets/repertoire/motion.json").read_text())
    track = bank["tracks"][recording["id"]]
    if hashlib.sha256(path.read_bytes()).hexdigest() != track["sha256"]:
        raise ValueError("The filmed song and its motion track have different source hashes.")
    with wave.open(str(path), "rb") as sound:
        duration = sound.getnframes() / sound.getframerate()
    samples = np.asarray(track["samples"], dtype=float).reshape(-1, 4) / bank["scale"]
    if (track["jawSource"] != "filmed-tip-separation" or abs(track["duration"] - duration) > 1e-5
            or len(samples) != 1 + math.ceil(duration * bank["rate"])):
        raise ValueError("Invalid filmed song cue data. Rebuild with source/voice_profiles.py.")
    frames = 1 + np.arange(len(samples)) * FPS / bank["rate"]
    return recording, path, frames, samples, duration


def action_curves(owner, name):
    action = bpy.data.actions.new(name)
    slot = action.slots.new(id_type=owner.id_type, name="Filmed song")
    layer = action.layers.new("Performance")
    curves = layer.strips.new(type="KEYFRAME").channelbag(slot, ensure=True).fcurves
    animation = owner.animation_data_create()
    animation.action = action
    animation.action_slot = slot
    return curves


def add_curve(curves, path, frames, values, index=0):
    curve = curves.new(path, index=index)
    curve.keyframe_points.add(len(frames))
    points = np.column_stack((frames, values)).astype(np.float32)
    curve.keyframe_points.foreach_set("co", points.ravel())
    for point in curve.keyframe_points:
        point.interpolation = "LINEAR"
    curve.update()


def copy_performer(source, scene):
    # The existing scene contains one rig plus its skinned meshes, camera,
    # three area lights and canopy plate. Copy any animated data before edits.
    performer = next(obj for obj in source.objects if obj.type == "ARMATURE")
    copies = {}
    for obj in source.objects:
        duplicate = obj.copy()
        duplicate.name = "Filmed | " + obj.name.removeprefix("Voice | ")
        duplicate.animation_data_clear()
        if obj.type in {"CAMERA", "LIGHT", "ARMATURE"} or getattr(obj.data, "shape_keys", None):
            duplicate.data = obj.data.copy()
            keys = getattr(duplicate.data, "shape_keys", None)
            if keys:
                keys.animation_data_clear()
                for key in keys.key_blocks[1:]:
                    key.value = 0.
        scene.collection.objects.link(duplicate)
        copies[obj] = duplicate
    for obj, duplicate in copies.items():
        duplicate.parent = copies.get(obj.parent)
        for modifier in duplicate.modifiers:
            if modifier.type == "ARMATURE":
                modifier.object = copies[modifier.object]
    rig = copies[performer]
    for bone in rig.pose.bones:
        bone.matrix_basis = Matrix.Identity(4)
        bone.rotation_mode = "QUATERNION"
    scene.camera = copies[source.camera]
    scene.world = source.world.copy() if source.world else None
    return rig


def bake_performance(scene, rig, frames, samples):
    jaw, throat, chest, nod = samples.T
    curves = action_curves(rig, "Filmed | Mandible and head")
    # In the GLB +Z is Blender -Y. The bill faces -X at rest in both spaces.
    for name, angles in (("Mandible", -GAPE_RADIANS * jaw), ("Head", -nod)):
        rest = rig.data.bones[name].matrix_local.to_quaternion()
        local = rest.inverted()
        values = np.array([
            tuple(local @ Quaternion((0, 1, 0), float(angle)) @ rest)
            for angle in angles
        ])
        for index, channel in enumerate(values.T):
            add_curve(curves, f'pose.bones["{name}"].rotation_quaternion', frames, channel, index)
    count = 0
    for obj in scene.objects:
        keys = getattr(obj.data, "shape_keys", None)
        if not keys or "Vocal throat" not in keys.key_blocks:
            continue
        curves = action_curves(keys, obj.name + " | Breath")
        for label, channel in (("Sternal breathing", chest), ("Vocal throat", throat)):
            add_curve(curves, f'key_blocks["{label}"].value', frames, channel)
        count += 1
    if not count:
        raise ValueError("The source scene has no breathing surfaces.")
    return count


def install_filmed_song():
    """Select the new performance and return its scene, without writing a .blend."""
    recording, path, frames, samples, duration = read_song()
    source = bpy.data.scenes[SOURCE_SCENE]
    if SCENE_NAME in bpy.data.scenes:
        raise ValueError(f"Scene already exists: {SCENE_NAME}")
    scene = bpy.data.scenes.new(SCENE_NAME)
    scene.render.fps = FPS
    scene.render.fps_base = 1
    scene.frame_start = 1
    scene.frame_end = round(duration * FPS)
    scene.render.engine = source.render.engine
    scene.render.resolution_x = source.render.resolution_x
    scene.render.resolution_y = source.render.resolution_y
    scene.render.resolution_percentage = 100
    scene.render.use_sequencer = False
    scene.render.use_compositing = False
    scene.view_settings.view_transform = source.view_settings.view_transform
    scene.view_settings.look = source.view_settings.look
    scene.use_audio = True
    scene.sync_mode = "AUDIO_SYNC"
    rig = copy_performer(source, scene)
    count = bake_performance(scene, rig, frames, samples)
    audio = scene.sequence_editor_create().strips.new_sound(
        "Robin Singing · Gail Hampshire · CC BY 2.0", str(path), channel=1, frame_start=1
    )
    audio.sound.pack()
    scene["Recording"] = json.dumps(recording, ensure_ascii=False, indent=2)
    scene["Description"] = (
        "Projected bill-tip separation traced from 96 frames and scaled to the rig. "
        "Head pitch is approximate. Sternal and throat motion are acoustic estimates. "
        "The soundtrack comes from the same film. See Recording for credits and edits."
    )
    scene.timeline_markers.new("Robin Singing · 7.20 s in the film", frame=1)
    scene.timeline_markers.new("Largest traced gape", frame=round(frames[samples[:, 0].argmax()]))
    if bpy.context.window:
        bpy.context.window.scene = scene
    scene.frame_set(1)
    print(f"{scene.name} · {scene.frame_end} frames at {FPS} fps · "
          f"{len(frames)} motion samples · {count} breathing surfaces · sound packed", flush=True)
    return scene


if __name__ == "__main__":
    install_filmed_song()
