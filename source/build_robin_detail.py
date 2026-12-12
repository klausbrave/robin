"""Add the detailed exterior, eyes, and vocal studies to the feather master."""

import os
from pathlib import Path
import sys
import bpy

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "source"))
from eye_detail import install_eyes, make_eye_scene
from robin_voice import install_voice_scenes
from bill_detail import install_bill_detail
from body_groom_detail import install_body_groom
from contour_feather_relief import install_contour_relief
from breathing import install_volume_modes
from facial_plumage import build as build_facial_plumage
from folded_plumage import finish_folded_flight_stack, install_folded_plumage
from leg_plumage import install_leg_plumage
from leg_skin import install_leg_skin
from motion import rebake_flight_feathers, rebake_leg_reach
from open_wing_plumage import install_open_wing_plumage
from portable_wing_flex import install_portable_wing_flex
from tail_junction import install_tail_junction
from wing_junction import install_wing_junction
from wing_detail import rebake_wing_flex

scene = bpy.context.scene
rig = bpy.data.objects["European Robin | Pose Rig"]
rebake_flight_feathers(rig)
rebake_leg_reach(rig)
ocular_plumage = ROOT / "assets/Contour plumage - field portrait.jpg"
if ocular_plumage.exists():
    replacement = bpy.data.images.load(str(ocular_plumage), check_existing=True)
    scene["Contour material attribution"] = ("Feather microtexture adapted from Erithacus rubecula profile.jpg "
        "by C-M, https://commons.wikimedia.org/wiki/File:Erithacus_rubecula_profile.jpg . "
        "The adapted contour texture is CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/ .")
    rig["Contour material attribution"] = scene["Contour material attribution"]
    for mat in bpy.data.materials:
        if not mat.use_nodes:
            continue
        for node in mat.node_tree.nodes:
            if (
                node.type == "TEX_IMAGE"
                and node.image
                and node.image.name == "Contour plumage.jpg"
            ):
                node.image = replacement
portable = os.getenv("ROBIN_VIEWER_EXPORT") == "1"
install_eyes(scene, rig)
install_bill_detail(scene, rig)
groom = install_body_groom(scene, rig, portable=portable)
facial_collection = bpy.data.collections.new("02 | Facial contour plumage")
scene.collection.children.link(facial_collection)
face_groom = build_facial_plumage(rig, facial_collection, portable=portable)
install_folded_plumage(scene, rig, portable=portable)
install_open_wing_plumage(scene, rig, portable=portable)
install_wing_junction(scene, rig, portable=portable)
install_tail_junction(scene, rig, portable=portable)
install_leg_skin(scene, rig, portable=portable)
leg_plumage = install_leg_plumage(scene, rig, portable=portable)
contour_relief = install_contour_relief(scene, rig, portable=portable)
# The assembled coat supplies its own fine edges. The original asset's long
# single-ribbon groom otherwise crosses the surface of the new feather layers.
legacy_groom = scene.objects.get("Contour groom | tapered distal barbs")
if legacy_groom is not None and legacy_groom.parent == rig:
    bpy.data.objects.remove(legacy_groom, do_unlink=True)
if not portable:
    from plumage_appearance import refine_native_plumage
    fine_barbs = refine_native_plumage(scene)
    if fine_barbs is not None:
        groom = [*groom, fine_barbs]
install_volume_modes(scene, rig, [*groom, face_groom, leg_plumage, *contour_relief], portable=portable)
if portable:
    install_portable_wing_flex(scene, rig)
finish_folded_flight_stack(scene, rig, portable=portable)
if not portable:
    rebake_wing_flex(scene)
    eye_scene = make_eye_scene(scene, rig)
    voices = install_voice_scenes(scene, rig)
    if bpy.context.window:
        bpy.context.window.scene = voices[0]
    notes = bpy.data.texts.new("Eye motion and voice")
    notes.write(
        "05 | Eye motion: independent gaze, iris texture, third eyelid and lower lid. Select the Voice scene for field recordings and the audio-synchronized bill. The belly and facial plumage follow breathing and vocal deformations. The shoulder plumage bends from the torso into the wing. At the rump, overlapping coverts follow the tail as it pitches and spreads. The upper and lower spread-wing coverts deploy separately from the flight feathers, which flex and twist in the wingbeat."
    )
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.file.pack_all()
    output = os.getenv("ROBIN_DETAIL_OUTPUT", ROOT / "European Robin - Feather, Eye and Voice.blend")
    bpy.ops.wm.save_as_mainfile(
        filepath=str(output),
        compress=True,
    )
else:
    os.environ.setdefault(
        "ROBIN_GLB_OUTPUT", str(ROOT / "viewer/public/assets/robin.glb")
    )
    exec(
        compile(
            (ROOT / "source/export_asset.py").read_text(),
            str(ROOT / "source/export_asset.py"),
            "exec",
        ),
        {"__file__": str(ROOT / "source/export_asset.py")},
    )
