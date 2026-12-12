"""Run with Blender 5.3: blender -b -P source/build.py"""

from pathlib import Path
import sys, time, os

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here))
import bpy, numpy as np
from scene_tools import *
import anatomy, feathers, habitat, motion, pigments, upperwing

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = "European Robin | woodland encounter"
scene.unit_settings.system = "METRIC"
scene.unit_settings.length_unit = "MILLIMETERS"
scene.render.fps = 120
scene.frame_start = 1
scene.frame_end = round(motion.DURATION * motion.FPS) + 1
scene.gravity = (0, 0, -9.80665)
scene.sync_mode = "AUDIO_SYNC"
rigcol = coll("01   Robin • skeleton")
bodycol = coll("02   Robin • plumage and soft tissue")
wcol = coll("03   Robin • wing and tail tracts")
ctcol = coll("04   DK03 • museum anatomy")
stage = coll("05   Woodland • set")
light = coll("06   Photography")
wbones, guides = feathers.layout()
mb, mg = feathers.mantle_layout()
wbones.extend(mb)
wbones.extend(feathers.closed_mantle_bones())
guides.extend(mg)
rig = create_rig(anatomy.bone_layout() + wbones, rigcol)
rig["Species"] = "Erithacus rubecula • adult European robin"
rig["Reference mass (kg)"] = 0.019
rig["Gravity (m/s²)"] = 9.80665
rig["Wingbeat (Hz)"] = motion.FREQ
rig["Hop flight time (s)"] = motion.AIR
rig["Micro-CT"] = (
    "Enable the DK03 object (eye icon) and isolate it with Numpad / to see the skull."
)
contour = material(
    "Contour plumage | keratin and pigment",
    (0.21, 0.12, 0.065),
    0.69,
    1.55,
    "Contour plumage.jpg",
    0.028,
    0.000037,
)
vane = material(
    "Upperwing and rectrices | registered keratin",
    (0.14, 0.095, 0.05),
    0.70,
    1.55,
    "Upperwing plumage.jpg",
    0.021,
    0.000017,
)
closed = material(
    "Folded scapulars | lateral pigment",
    (0.14, 0.095, 0.05),
    0.70,
    1.55,
    "Plumage lateral.png",
    0.021,
    0.000017,
)
for mat, zone in [
    (closed, "folded scapulars"),
    (contour, "contours"),
    (vane, "remiges and tail"),
]:
    mat.node_tree.nodes.get("Principled BSDF").inputs[
        "Specular IOR Level"
    ].default_value = 0.16
    pigments.attach(mat, zone)
feathers.build_mantle(rig, wcol, vane)
anatomy.body(rig, bodycol, contour)
anatomy.groom(rig, bodycol, contour)
anatomy.face(rig, bodycol)
anatomy.feet(rig, bodycol)
feathers.build_feathers(guides, rig, wcol, vane)
upperwing.registered_material(wcol, guides, vane)
feathers.closed_mantle(rig, wcol, closed)
anatomy.skull(rig, ctcol)
print("ANATOMY READY", flush=True)
habitat.setting(stage, scene)
cam = habitat.camera_lighting(scene, light)
mode = os.getenv("ROBIN_PROOF") == "1"
if not mode:
    motion.install(rig, guides, np.load(ASSETS / "Gape envelope.npy"))
    ed = scene.sequence_editor_create()
    strip = ed.strips.new_sound(
        "XC700239 | contact call", str(ASSETS / "Woodland contact call.wav"), 1, 1
    )
    strip.volume = 0.75
for title, t in [
    ("Alert", 0),
    ("First call", 0.20),
    ("Listen", 1.15),
    ("Second call", 1.94),
    ("Crouch", 2.42),
    ("Hop • toe-off", motion.HOP),
    ("Hop • touchdown", motion.HOP + motion.AIR),
    ("Flight • toe-off", motion.TO),
    ("Cruise", 4.13),
    ("Flare", 4.76),
    ("Alight", motion.TD),
    ("Settled", 5.29),
]:
    scene.timeline_markers.new(title, frame=round(t * 120) + 1)
scene.render.engine = "CYCLES"
scene.cycles.samples = 48
scene.cycles.use_denoising = True
scene.render.resolution_x = 1800
scene.render.resolution_y = 1200
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.film_transparent = False
scene.render.use_sequencer = False
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.render.fps = 120
scene.frame_set(1)
bpy.context.preferences.filepaths.save_version = 0
for o in bpy.context.selected_objects:
    o.select_set(False)
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
for scr in bpy.data.screens:
    for area in scr.areas:
        if area.type == "VIEW_3D":
            s = area.spaces.active
            s.region_3d.view_perspective = "CAMERA"
            s.overlay.show_overlays = False
            s.clip_start = 0.001
            s.shading.color_type = "TEXTURE"
            s.shading.light = "STUDIO"
            s.shading.type = "MATERIAL"
            s.shading.use_scene_world = True
            s.shading.use_scene_lights = True
for action in bpy.data.actions:
    if action.name.startswith(("01 •", "02 •", "03 •", "04 •", "05 •")):
        action.asset_mark()
        action.asset_data.description = (
            "European robin • " + action.name.split(" • ")[1]
        )
readme = ROOT / "Field notes.md"
if readme.exists():
    bpy.data.texts.load(str(readme))
bpy.ops.file.pack_all()
dest = "/tmp/robin-study/Proof.blend" if mode else str(ROOT / "European Robin.blend")
bpy.ops.wm.save_as_mainfile(filepath=dest, compress=True)
print("SAVED", dest, flush=True)
