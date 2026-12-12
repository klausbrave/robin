"""Render the authored asset. Usage after Blender --: portrait|proof|coverage|film."""

import bpy, sys, os, math, time
from pathlib import Path
from mathutils import Vector as V

root = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root / "source"))
from motion import state, TO, TD, DURATION
from scene_tools import look, SCALE

scene = bpy.context.scene
args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else ["portrait"]
kind = args[0]
out = root / "renders"
tmp = Path("/tmp/robin-study")
scene.render.use_sequencer = False
scene.render.use_compositing = True


def setup(w, h, samples, fast=False):
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 4
    scene.cycles.transparent_max_bounces = 2
    pref = bpy.context.preferences.addons["cycles"].preferences
    try:
        pref.compute_device_type = "METAL"
        pref.refresh_devices()
        for d in pref.devices:
            d.use = d.type == "METAL"
        if any(d.use for d in pref.devices) and os.getenv("ROBIN_CPU") != "1":
            scene.cycles.device = "GPU"
    except TypeError:
        pass
    scene.render.use_persistent_data = True
    if os.getenv("ROBIN_EEVEE") == "1":
        scene.render.engine = "BLENDER_EEVEE"
        scene.eevee.taa_render_samples = max(8, samples)
        scene.render.use_persistent_data = True


def time_at(t):
    frame = 1 + t * 120
    f = int(frame)
    scene.frame_set(f, subframe=frame - f)


def render(p):
    scene.render.filepath = str(p)
    bpy.ops.render.render(write_still=True)
    print("RENDERED", p, flush=True)


def study(t, angle, filename, span=185):
    time_at(t)
    bird = state(t)[0]
    cam = scene.camera
    cam.animation_data_clear()
    cam.data.animation_data_clear()
    cam.data.dof.use_dof = False
    target = bird + V((12, 0, 52))
    cam.location = (target + V(angle)) * 0.001
    look(cam, target)
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = span * 0.001
    render(tmp / filename)


if kind == "proof":
    setup(900, 600, 12)
    time_at(0)
    render(tmp / "perch-proof.png")
elif kind == "portrait":
    setup(2100, 1400, 64)
    time_at(0.08)
    render(out / "Woodland portrait.png")
elif kind == "coverage":
    setup(800, 600, 16)
    nt = scene.world.node_tree
    back = next(
        n for n in nt.nodes if n.type == "BACKGROUND" and n.name != "Background"
    )
    for link in list(back.inputs[0].links):
        nt.links.remove(link)
    back.inputs[0].default_value = (0.19, 0.205, 0.18, 1)
    back.inputs[1].default_value = 0.95
    for t, angle, file, span in [
        (0, (-80, -390, 66), "quarter.png", 171),
        (0, (0, -400, 0), "lateral.png", 174),
        (0, (-400, -9, 44), "front.png", 170),
        (0, (360, 83, 136), "back.png", 159),
        (TO + 3.23 / 14.65, (30, -83, 450), "dorsal.png", 324),
        (TO + 3.23 / 14.65, (-310, -280, 60), "wing-side.png", 235),
        (TD - 0.08, (-200, -340, 186), "landing.png", 281),
        (TO + 0.244, (15, -65, -420), "ventral.png", 250),
    ]:
        if not args[1:] or file in args[1:]:
            study(t, angle, file, span)
elif kind == "flight":
    setup(1800, 1200, 52)
    time_at(TO + 6.20 / 14.65)
    cam = scene.camera
    cam.animation_data_clear()
    cam.data.animation_data_clear()
    target = state(TO + 6.20 / 14.65)[0] + V((4, 0, 57))
    ofs = V((-250, -360, 320))
    cam.location = (target + ofs) * SCALE
    look(cam, target)
    cam.data.lens = 68
    cam.data.dof.focus_distance = ofs.length * 0.001
    cam.data.dof.aperture_fstop = 28
    render(out / "Flight portrait.png")
elif kind == "film":
    setup(1620, 1080, int(os.getenv("ROBIN_SAMPLES", "12")))
    folder = Path(os.getenv("ROBIN_FRAMES", str(tmp / "frames")))
    folder.mkdir(exist_ok=True)
    # Source time and screen time coincide through the second call and the lateral hop.
    # The departure and alighting run at quarter speed for leg / wing inspection.
    times = []
    for a, b, rate in [
        (0, 3.48, 1.0),
        (3.48, 3.99, 0.25),
        (3.99, 4.60, 0.55),
        (4.60, 5.075, 0.25),
        (5.075, 5.78, 1.0),
    ]:
        count = round((b - a) * 30 / rate)
        times.extend(a + (b - a) * j / count for j in range(count))
    for i, t in enumerate(times):
        if i < int(os.getenv("ROBIN_FIRST", "0")) or i >= int(
            os.getenv("ROBIN_LAST", "9999")
        ):
            continue
        dest = folder / ("%04d.png" % i)
        if dest.exists():
            continue
        time_at(t)
        render(dest)
    print("FILM FRAME COUNT", len(times), flush=True)
