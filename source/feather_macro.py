"""Macro specimens for the European robin feather-motion study."""

import math
import random

import bpy
import numpy as np
from mathutils import Vector
from scene_tools import Batch, material, tube
from morphology import smooth

FPS = 24
W, H = 1200, 750
V = Vector


def studio(name, target, view, span, end):
    scene = bpy.data.scenes.new(name)
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.length_unit = "MILLIMETERS"
    scene.frame_end = end
    scene.render.fps = FPS
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 16
    scene.render.resolution_x = W
    scene.render.resolution_y = H
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.world = bpy.data.worlds.new(name + " | backdrop")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes.get("Background").inputs[0].default_value = (
        0.020,
        0.031,
        0.030,
        1,
    )
    scene.world.node_tree.nodes.get("Background").inputs[1].default_value = 0.65
    scene.view_settings.view_transform = "AgX"

    def aim(obj, point):
        obj.rotation_euler = (
            (V(point) - obj.location).to_track_quat("-Z", "Y").to_euler()
        )

    lens = bpy.data.cameras.new(name + " | lens")
    camera = bpy.data.objects.new(name + " | camera", lens)
    scene.collection.objects.link(camera)
    scene.camera = camera
    lens.type = "ORTHO"
    lens.ortho_scale = span / 1000
    lens.clip_start = 0.000005
    lens.clip_end = 10
    camera.location = (V(target) + V(view) * span) / 1000
    aim(camera, V(target) / 1000)

    for label, offset, power, tint, size in [
        ("Long soft key", (-0.48, -0.05, 0.75), 45.0, (1, 0.89, 0.73), 0.58),
        ("Broad cool fill", (0.16, 0.4, 0.68), 26.0, (0.64, 0.83, 1), 0.65),
        ("Raking rim", (0.55, 0.47, 0.38), 35.0, (1, 0.78, 0.52), 0.32),
    ]:
        data = bpy.data.lights.new(label, "AREA")
        data.energy = power * (span / 1000) ** 2
        data.shape = "DISK"
        data.size = size * span / 1000
        data.color = tint
        obj = bpy.data.objects.new(label, data)
        scene.collection.objects.link(obj)
        obj.location = (V(target) + V(offset) * span) / 1000
        aim(obj, V(target) / 1000)
    return scene


def polyline(batch, points, radius, slot=0, sides=5, ratio=1.0):
    radius = (
        [float(r) for r in radius] if np.ndim(radius) else [float(radius)] * len(points)
    )
    tube(batch, points, radius, None, slot, sides, ratio)


def oscillator(frames, natural_frequency, damping, desired):
    """Sample a damped second order response to a smooth target in display time."""
    x = v = 0.0
    dt = 1 / (FPS * 16)
    omega = math.tau * natural_frequency
    result = []
    for step in range((frames - 1) * 16 + 1):
        if step:
            v += dt * (omega**2 * (desired(step * dt) - x) - 2 * damping * omega * v)
            x += v * dt
        if step % 16 == 0:
            result.append(x)
    return result


def animate_shape(obj, label, mapping, sequence):
    if obj.data.shape_keys is None:
        obj.shape_key_add(name="Basis")
    key = obj.shape_key_add(name=label)
    key.slider_min = -1.5
    key.slider_max = 1.5
    verts = obj.data.vertices
    raw = np.empty(len(verts) * 3, dtype=np.float32)
    verts.foreach_get("co", raw)
    point = raw.reshape(-1, 3) * 1000
    key.data.foreach_set("co", (mapping(point) * 0.001).astype(np.float32).ravel())
    for frame, amplitude in enumerate(sequence, 1):
        key.value = amplitude
        key.keyframe_insert("value", frame=frame)
    key.value = sequence[0]


def vane_outline(s):
    return math.sin(math.pi * max(0, min(1, s**0.84))) ** 0.59 * (
        0.65 + 0.35 * smooth(0.04, 0.45, s)
    )


def specimen_geometry(scene, label, length, spread, offset, angle, hue, slot_seed):
    rng = random.Random(slot_seed)
    stem, left, right = Batch(), Batch(), Batch()
    color = np.asarray(hue)
    names = ["umber", "walnut", "ochre edge", "dark barb", "translucent edge"]
    values = [0.78, 0.94, 1.13, 0.69, 1.30]
    keratin = [
        material(f"{label} | {name}", tuple(color * val), 0.48 + val * 0.09, 1.55)
        for val, name in zip(values, names)
    ]
    shaftmat = material(label + " | rachis keratin", (0.205, 0.12, 0.055), 0.47, 1.55)
    polyline(
        stem,
        [(0, length * s / 60, 1.75 * math.sin(math.pi * s / 60)) for s in range(61)],
        [0.060 + 0.47 * (1 - s / 60) ** 1.85 for s in range(61)],
        sides=12,
        ratio=0.7,
    )
    for side, batch in [(-1, left), (1, right)]:
        for i in range(190):
            s = 0.070 + 0.919 * (i + rng.uniform(-0.24, 0.25)) / 189
            r = vane_outline(s)
            width = spread * r * (1.19 if side < 0 else 0.76)
            width *= 1.0 + 0.018 * math.sin(100 * s) + 0.008 * rng.gauss(0, 1)
            y0 = length * s
            h = 1.75 * math.sin(math.pi * s)
            bend = 0.29 * width + min(width * 0.44, (length - y0) * 0.57)
            points = [
                (
                    side * width * t,
                    y0 + bend * (t * (1.10 - 0.10 * t)),
                    h + (0.42 * t - 0.96 * t * t) * r + rng.uniform(-0.025, 0.025) * t,
                )
                for t in (k / 6 for k in range(7))
            ]
            base = rng.uniform(0.079, 0.105)
            row = [base * (0.38 + 0.62 * (1 - j / 6) ** 0.68) for j in range(7)]
            slot = rng.choices(range(5), [5, 16, 1, 4, 0.6])[0]
            polyline(batch, points, row, slot, 5, 0.63)
    result = []
    for name, part, palette in [
        ("Rachis", stem, [shaftmat]),
        ("Broad vane | individual barbs", left, keratin),
        ("Narrow vane | individual barbs", right, keratin),
    ]:
        obj = part.finish(f"{label} | {name}", scene.collection, palette)
        obj.location = V(offset) / 1000
        obj.rotation_euler.z = math.radians(angle)
        result.append(obj)
    return result


def create_vane_scene():
    end = 86
    scene = studio(
        "02 | Rachis and vanes", (0, 31.5, 0.8), (0.12, -0.37, 0.97), 105.0, end
    )
    scene.camera.rotation_euler.rotate_axis("Z", math.radians(-64))
    for light in (o for o in scene.objects if o.type == "LIGHT"):
        light.data.energy *= 0.46
    scene["description"] = (
        "Two neighboring feather reconstructions at approximately robin scale."
    )
    current = lambda t: (
        0.76 * math.exp(-(((t - 0.79) / 0.25) ** 2))
        - 0.62 * math.exp(-(((t - 1.52) / 0.33) ** 2))
        + 0.84 * math.exp(-(((t - 2.26) / 0.35) ** 2))
    )
    for i, (label, length, width, offset, angle, hue, delay) in enumerate(
        [
            ("P5", 64.0, 6.5, (3.1, -0.3, -0.35), -10.5, (0.102, 0.061, 0.030), 0.0),
            ("P6", 64.5, 6.8, (-3.0, -0.8, 2.0), 11.0, (0.142, 0.094, 0.050), 0.115),
        ]
    ):
        pieces = specimen_geometry(
            scene, label, length, width, offset, angle, hue, 203 + i
        )
        bow = oscillator(end, 3.3 - 0.55 * i, 0.38, lambda t: current(t - delay))
        twist = oscillator(end, 2.6, 0.41, lambda t: current(t - delay - 0.065))
        lift = oscillator(
            end,
            4.1,
            0.37,
            lambda t: 0.84 * math.exp(-(((t - 2.36 - delay) / 0.23) ** 2)),
        )
        for obj in pieces:

            def rachis(p):
                q = p.copy()
                u = np.clip(q[:, 1] / length, 0.0, 1.0)
                q[:, 2] += (5.5 + i * 1.5) * u**2.3
                q[:, 0] += (1.9 - i * 0.5) * u**1.7
                q[:, 1] -= 0.44 * u**3.5
                return q

            def washout(p):
                q = p.copy()
                u = np.clip(q[:, 1] / length, 0.0, 1.0)
                radians = (0.33 + i * 0.09) * u**1.28
                q[:, 0] = p[:, 0] * np.cos(radians) - p[:, 2] * np.sin(radians)
                q[:, 2] = p[:, 0] * np.sin(radians) + p[:, 2] * np.cos(radians)
                return q

            animate_shape(obj, "Distributed rachis bow", rachis, bow)
            animate_shape(obj, "Distal washout", washout, twist)
            if "Broad vane" in obj.name:

                def bend_barbs(p):
                    q = p.copy()
                    u = np.clip(q[:, 1] / length, 0.0, 1.0)
                    band = np.exp(-(((u - (0.66 + i * 0.07)) / 0.095) ** 4))
                    weight = band * np.clip(-q[:, 0] / (width * 0.98), 0, 1) ** 1.8
                    q[:, 2] += 1.75 * weight
                    q[:, 1] += 0.85 * weight
                    return q

                animate_shape(obj, "Coupled distal barb patch", bend_barbs, lift)
    for frame, name in [
        (1, "Rest"),
        (23, "Bend under load"),
        (41, "Twist on reversal"),
        (61, "Barb patch lags"),
        (86, "Settled"),
    ]:
        scene.timeline_markers.new(name, frame=frame)
    return scene


def create_hook_scene():
    # Physical staging in millimetres. Colors and motion are enlarged for legibility.
    end = 96
    scene = studio(
        "03 | Barbules and hooklets",
        (0.02, 0.005, 0.015),
        (-0.10, -0.29, 0.98),
        0.66,
        end,
    )
    scene["description"] = (
        "Magnified mechanism model, informed by microscopy across bird species."
    )
    tau = np.asarray(
        [
            smooth(0.40, 1.20, t) * (1 - smooth(2.60, 3.55, t))
            for t in np.arange(end) / FPS
        ]
    )
    release = np.asarray(
        [
            smooth(1.63, 1.90, t) * (1 - smooth(2.19, 2.98, t))
            for t in np.arange(end) / FPS
        ]
    )
    bow = material("Proximal bow barbules | amber", (0.30, 0.142, 0.037), 0.46)
    hook = material("Distal hook barbules | muted jade", (0.043, 0.233, 0.176), 0.41)
    spine = material("Terminal hooklets | pale keratin", (0.57, 0.32, 0.11), 0.36)
    cores = [
        material("Barb core | warm amber", (0.16, 0.053, 0.017), 0.39),
        material("Barb core | deep teal", (0.018, 0.074, 0.057), 0.39),
    ]
    for side, source in enumerate([-1, 1]):
        base = Batch()
        branches = Batch()
        length = 0.40
        pts = [
            (
                length * (k / 38 - 0.5),
                source * (0.071 + 0.008 * math.cos(math.pi * k / 38)),
                0.010 * math.sin(math.pi * k / 38),
            )
            for k in range(39)
        ]
        polyline(
            base, pts, [0.012 - 0.004 * k / 38 for k in range(39)], sides=16, ratio=0.72
        )
        for i in range(24):
            x = -0.186 + i * 0.0158
            y = source * (0.071 + 0.008 * math.cos(math.pi * (x / length + 0.5)))
            if side == 0:
                p = [
                    (x, y, 0.0),
                    (x + 0.012, -0.046, 0.005),
                    (x + 0.026, -0.020, 0.014),
                    (x + 0.033, 0.005, 0.021),
                    (x + 0.031, 0.023, 0.025),
                    (x + 0.027, 0.030, 0.027),
                ]
                polyline(
                    branches,
                    p,
                    [0.0044, 0.004, 0.0034, 0.0023, 0.0019, 0.0008],
                    0,
                    8,
                    0.69,
                )
                for k in (2, 3, 4):
                    px, py, pz = p[k]
                    polyline(
                        branches,
                        [
                            (px, py, pz),
                            (px - 0.0015, py + 0.003, pz + 0.004),
                            (px - 0.005, py + 0.007, pz + 0.006),
                        ],
                        [0.0018, 0.0014, 0.0004],
                        1,
                        5,
                    )
            else:
                p = [
                    (x + 0.003, y, 0.0),
                    (x + 0.011, 0.046, 0.008),
                    (x + 0.021, 0.025, 0.023),
                    (x + 0.038, 0.010, 0.032),
                    (x + 0.042, -0.014, 0.034),
                    (x + 0.048, -0.031, 0.033),
                ]
                polyline(
                    branches,
                    p,
                    [0.0043, 0.0039, 0.0035, 0.0026, 0.0017, 0.0008],
                    0,
                    8,
                    0.67,
                )
                for k in (2, 3, 4):
                    px, py, pz = p[k]
                    polyline(
                        branches,
                        [
                            (px, py, pz),
                            (px - 0.004, py - 0.004, pz - 0.004),
                            (px - 0.008, py - 0.007, pz - 0.012),
                            (px - 0.014, py - 0.005, pz - 0.017),
                            (px - 0.017, py, pz - 0.017),
                        ],
                        [0.0021, 0.0017, 0.0015, 0.001, 0.00035],
                        1,
                        6,
                    )
        prefix = "Bow side" if side == 0 else "Hook side"
        for part, label, materials in [
            (base, "barb segment", [cores[side]]),
            (
                branches,
                "barbules and terminal geometry",
                [bow if side == 0 else hook, spine],
            ),
        ]:
            obj = part.finish(prefix + " | " + label, scene.collection, materials)

            def load(p):
                q = p.copy()
                rooted = np.clip((abs(p[:, 1]) - 0.015) / 0.06, 0, 1)
                q[:, 1] += source * 0.022 * (0.29 + 0.71 * rooted)
                q[:, 0] += (0.019 if side else -0.01) * (1 - rooted)
                q[:, 2] += (0.013 if side else 0.004) * (1 - rooted)
                return q

            def unseat(p):
                q = p.copy()
                edge = np.clip((p[:, 0] + 0.2) / 0.37, 0, 1)
                rooted = np.clip((abs(p[:, 1]) - 0.015) / 0.06, 0, 1)
                q[:, 1] += source * edge * 0.025
                q[:, 2] += (1 - rooted) * edge * (0.022 if side else -0.006)
                return q

            animate_shape(obj, "Slide and flex under load", load, tau)
            animate_shape(obj, "Local unhooking", unseat, release)
    for frame, name in [
        (1, "Interlocked"),
        (14, "Start of sliding"),
        (33, "Flex under tension"),
        (48, "Local release"),
        (64, "Unload"),
        (90, "Return"),
    ]:
        scene.timeline_markers.new(name, frame=frame)
    magnification = 100
    scene.unit_settings.scale_length = 1 / magnification
    for obj in scene.objects:
        if obj.type == "MESH":
            obj.scale *= magnification
        else:
            obj.location *= magnification
            if obj.type == "CAMERA":
                obj.data.ortho_scale *= magnification
                obj.data.clip_start *= magnification
            elif obj.type == "LIGHT":
                obj.data.energy *= magnification**2
                obj.data.size *= magnification
    for surface in [bow, hook, spine, *cores]:
        shader = surface.node_tree.nodes.get("Principled BSDF")
        shader.inputs["Emission Color"].default_value = shader.inputs[
            "Base Color"
        ].default_value
        shader.inputs["Emission Strength"].default_value = 0.09
    return scene
