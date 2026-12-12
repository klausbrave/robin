"""Build the editable feather study from the existing rigged robin master."""

import bpy
import math
import sys
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "source"))
from feather_macro import create_hook_scene, create_vane_scene
from down_detail import create_down_scene
from wing_detail import install_wing_detail
from motion import FPS, FREQ, TO, state
from feathers import layout

WING_START = TO - 0.085
WING_RATE = 0.073
WING_FRAMES = 112


def wing_camera(scene, rig):
    data = bpy.data.cameras.new("Feather study | wing close-up")
    cam = bpy.data.objects.new("Feather study | wing close-up", data)
    scene.collection.objects.link(cam)
    data.type = "ORTHO"
    data.clip_start = 0.001
    data.ortho_scale = 0.205
    scene.camera = cam
    detail_lens = bpy.data.cameras.new("Feather study | P7 barb crop")
    detail = bpy.data.objects.new(detail_lens.name, detail_lens)
    scene.collection.objects.link(detail)
    detail_lens.type = "ORTHO"
    detail_lens.ortho_scale = 0.034
    detail_lens.clip_start = 0.0001
    primary = rig.pose.bones["P07.L"]
    _, guides = layout()
    guide = next(g for g in guides if g["key"] == "P07.L")
    rest_normal = guide["qc"] @ Vector((0, 0, 1))
    scene["Description"] = (
        "The original 120 fps wing performance with elastic rachis and vane detail."
    )
    for i in range(WING_FRAMES):
        t = WING_START + WING_RATE * i / 24
        frame = 1 + FPS * t
        scene.frame_set(int(frame), subframe=frame % 1)
        root = state(t)[0]
        extend = max(0.0, min(1.0, (t - WING_START) / 0.085))
        center = (
            Vector((16.0, -18.0 - 40.0 * extend, 62.0 + 3 * extend)) + root
        ) * 0.001
        cam.location = center + Vector((-0.065, -0.160, 0.295))
        cam.rotation_euler = (center - cam.location).to_track_quat("-Z", "Y").to_euler()
        cam.keyframe_insert("location", frame=frame)
        cam.keyframe_insert("rotation_euler", frame=frame)
        normal = (
            primary.matrix @ primary.bone.matrix_local.inverted()
        ).to_quaternion() @ rest_normal
        direction = (primary.tail - primary.head).normalized()
        nview = (normal + direction * 0.18).normalized()
        focus = rig.matrix_world @ primary.head.lerp(primary.tail, 0.76)
        detail.location = focus + nview * 0.15
        detail.rotation_euler = (-nview).to_track_quat("-Z", "Y").to_euler()
        detail.keyframe_insert("location", frame=frame)
        detail.keyframe_insert("rotation_euler", frame=frame)
    scene.frame_set(round(1 + FPS * (TO + 0.017)))
    for label, t in (
        ("Folded", WING_START),
        ("Extension", TO - 0.032),
        ("Stroke reversal", TO + 0.5 / FREQ),
        ("Second downstroke", TO + 1 / FREQ),
    ):
        scene.timeline_markers.new(label, frame=round(1 + t * FPS))
    scene.render.use_sequencer = False
    if hasattr(scene.render, "use_motion_blur"):
        scene.render.use_motion_blur = False
    return scene


def build():
    original = bpy.context.scene
    rig = next(
        o for o in original.objects if o.type == "ARMATURE" and "Pose Rig" in o.name
    )
    install_wing_detail(original, rig)
    original.name = "01 | Robin wing close-up"
    wing_camera(original, rig)
    scenes = (original, create_vane_scene(), create_hook_scene(), create_down_scene())
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                view = area.spaces.active
                view.region_3d.view_perspective = "CAMERA"
                view.overlay.show_overlays = False
                view.clip_start = 0.000005
    if bpy.context.window:
        bpy.context.window.scene = original
    notes = bpy.data.texts.get("Read me | Feather motion") or bpy.data.texts.new(
        "Read me | Feather motion"
    )
    notes.write(
        "EUROPEAN ROBIN / FEATHER MOTION\n\n"
        "Choose a numbered scene in Blender's scene selector. The first scene is the original "
        "performance with the added geometric wing detail. The close-up cameras and timeline markers "
        "are included. Scenes 02–04 are magnified studies with editable shape-key animations. "
        "Select the corresponding mesh object and expand Shape Keys to inspect the individual deformation channels.\n"
        "The companion research document records references and the limits of the mechanical models.\n"
    )
    research = ROOT / "Feather and fur research.md"
    if research.is_file():
        bpy.data.texts.load(str(research))
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(
        filepath=str(ROOT / "European Robin - Feather Detail.blend"), compress=True
    )
    print("FEATHER STUDY SCENES:", [s.name for s in scenes], flush=True)


if __name__ == "__main__":
    build()
