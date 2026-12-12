"""Articulated dorsal marginal and ventral coverts on the European robin."""

import math
import random

import bpy
import numpy as np

from feathers import layout, mantle_layout, mantle_point, web_name
from morphology import smooth
from remex_finish import install_remex_finish
from scene_tools import Batch, V, X, Y, Z
from wing_detail import _feather_grids, _grid_sample, _samples


ADULT_WING = "https://www.blascozumeta.com/specie_files/10990_ENG_Erithacus_rubecula_aranzadi.pdf#page=4"
FEATHERBASE = "https://www.featherbase.info/en/specimen/1613"
FLIGHT_VIEW = "https://commons.wikimedia.org/wiki/File:Robin_in_Flight_(8398860133).jpg"
MANTLE = "Scapular and lesser-covert mantle"
DORSAL = "Open wing | dorsal marginal and lesser coverts"
VENTRAL = "Open wing | ventral greater and median coverts"
DEPLOYED = "Deployed open-wing contours"
SPAN_SAMPLE = (-1, -.87, -.61, -.29, -.075, 0, .075, .31, .64, .88, 1)


def mesh_uv(mesh):
    raw = np.empty(len(mesh.loops) * 2, dtype=np.float32)
    index = np.empty(len(mesh.loops), dtype=np.int32)
    mesh.uv_layers.active.data.foreach_get("uv", raw)
    mesh.loops.foreach_get("vertex_index", index)
    uv = np.zeros((len(mesh.vertices), 2), dtype=np.float32)
    uv[index] = raw.reshape(-1, 2)
    return uv.reshape(2, 81, 25, 2)


def mantle_bind(maps, u, v, side):
    i, j = min(79, int(80 * u)), min(23, int(24 * v))
    a, b = 80 * u - i, 24 * v - j
    uv_patch = maps[int(side > 0), i:i + 2, j:j + 2]
    uv = (1 - a) * ((1 - b) * uv_patch[0, 0] + b * uv_patch[0, 1])
    uv += a * ((1 - b) * uv_patch[1, 0] + b * uv_patch[1, 1])
    i, j = min(7, int(8 * u)), min(1, int(2 * v))
    a, b = 8 * u - i, 2 * v - j
    weights = {
        web_name(i, j, side): (1 - a) * (1 - b),
        web_name(i + 1, j, side): a * (1 - b),
        web_name(i, j + 1, side): (1 - a) * b,
        web_name(i + 1, j + 1, side): a * b,
    }
    return weights, uv


def dorsal_vanes(batch, opened, mantle, portable):
    maps = mesh_uv(mantle.data)
    rng = random.Random(9193)
    count = 0
    for side in (-1, 1):
        # Roots point into the propatagium. Distal blades point aft, with
        # progressively more outward sweep towards the manus.
        for length, root_v, units, start, stop in (
            (.27, .88, 16, .038, .885),
            (.34, .66, 15, .051, .848),
        ):
            for station in np.linspace(start, stop, units):
                u0 = station + rng.uniform(-.013, .013)
                v0 = root_v + rng.uniform(-.035, .044)
                l = length * rng.uniform(.78, 1.19)
                w = rng.uniform(.027, .037)
                flow = .04 + .029 * station + rng.uniform(-.016, .014)
                relief = rng.uniform(.41, .78)
                rowset = []
                for t in np.linspace(0, 1, 12 if portable else 20):
                    row = []
                    # Broad overlap and a softly tapering trailing tip.
                    taper = .055 + .945 * math.sin(math.pi * (.18 + .82 * t)) ** .61
                    for c in SPAN_SAMPLE:
                        u = u0 + t * flow + w * c * taper * (.87 if c < 0 else 1.0)
                        v = v0 - l * t + .047 * c * taper - .034 * c * c * taper
                        u = min(.974, max(.010, u)); v = min(.974, max(.020, v))
                        p, _ = mantle_point(u, v, side)
                        weights, uv = mantle_bind(maps, u, v, side)
                        rest = p + V((0, -side * 1.55, -.70))
                        bend = 0.36 + smooth(.09, .48, t) * (relief * (1 - .59 * c * c) + .11 * math.exp(-((c + .03) / .13) ** 2))
                        # Covert tips sit over, rather than through, their next neighbour.
                        top = p + V((0, side * .09, bend + .38 * t))
                        opened.append(tuple(top * .001))
                        row.append(batch.v(rest, weights, uv))
                    rowset.append(row)
                batch.grid(rowset, reverse=side > 0)
                count += 1
    return count


def underwing_pigment(dorsal):
    """Retain the feather grain while cooling the pigmented ventral surface."""
    finish = dorsal.copy()
    finish.name = "Wing | registered muted underwing keratin"
    node = next(node for node in finish.node_tree.nodes if node.type == "TEX_IMAGE")
    source = node.image
    width, height = source.size
    rgba = np.empty((height, width, 4), dtype=np.float32)
    source.pixels.foreach_get(rgba.ravel())
    rgb = rgba[:, :, :3]
    mean = rgb @ np.array([.24, .67, .09], dtype=np.float32)
    rgb[:] = (.75 * rgb + .25 * mean[:, :, None]) * np.array([.875, .915, .947])
    image = bpy.data.images.new("Wing | muted ventral feather registration", width, height, alpha=False)
    image.colorspace_settings.name = source.colorspace_settings.name
    image.pixels.foreach_set(rgba.ravel())
    image.update()
    image.file_format = "PNG"
    image.pack()
    node.image = image
    shader = finish.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Specular IOR Level"].default_value = .13
    shader.inputs["Roughness"].default_value = .78
    shader.inputs["Sheen Weight"].default_value = .085
    return finish


def remex_uv_maps(scene, guides):
    by_name = {g["key"]: g for g in guides}
    maps = {}
    for name in ("Primaries", "Secondaries and tertials"):
        obj = scene.objects[name]
        positions, uv = _samples(obj.data)
        for guide, _, _, uv_grid, stations, *_ in _feather_grids(obj, positions, uv, by_name):
            maps[guide["key"]] = uv_grid, stations
    return maps


def ventral_vanes(batch, opened, scene, portable):
    rng = random.Random(65021)
    _, guides = layout()
    registration = remex_uv_maps(scene, guides)
    count = 0
    for guide in guides:
        tract = guide["tract"]
        if tract not in {"P", "S"}:
            continue
        p, q = guide["a"], guide["qc"]
        width, along, normal = q @ X, q @ Y, q @ Z
        for begin, fraction, relative_width, depth in (
            (.033, .438, .88, .18),
            (.012, .282, .73, .58),
        ):
            length = guide["L"] * fraction * rng.uniform(.89, 1.08)
            half_width = guide["w"] * relative_width * rng.uniform(.94, 1.11)
            sweep = rng.uniform(-.68, .69)
            axial = 1 - (1 - np.linspace(0, 1, 16 if portable else 24)) ** 1.30
            uv_grid, stations = registration[guide["key"]]
            tex_along = begin + axial[:, None] * length / guide["L"]
            tex_across = np.asarray(SPAN_SAMPLE)[None, :] * relative_width
            uv = _grid_sample(uv_grid, stations, tex_along, tex_across)
            rows = []
            for i, t in enumerate(axial):
                stem = p + along * (guide["L"] * begin + t * length) + width * sweep * math.sin(math.pi * t)
                widen = .058 + .942 * smooth(0, .33, t) ** .65
                tip = min(1, (1 - t) / .30)
                cap = max(.022, math.sqrt(tip * (2 - tip)))
                rowset = []
                for j, c in enumerate(SPAN_SAMPLE):
                    extent = half_width * widen * cap * c * (.87 if c < 0 else 1.08)
                    rootward = along * (.47 * abs(c) * cap)
                    crown = .33 * max(.0, math.sin(math.pi * (t * .83))) * (1 - .69 * c * c)
                    shaft = .105 * math.exp(-((c + .018) / .074) ** 2) * math.sin(math.pi * t)
                    xyz = stem + width * extent + rootward
                    rest = xyz - normal * (2.15 + depth + crown + shaft)
                    lower = xyz - normal * (depth + crown + shaft + .37 * t)
                    opened.append(tuple(lower * .001))
                    rowset.append(batch.v(rest, guide["key"], uv[i, j]))
                rows.append(rowset)
            batch.grid(rows, reverse=True)
            count += 1
    return count


def attach_phase(obj, rig, opened):
    obj.shape_key_add(name="Basis")
    full = obj.shape_key_add(name=DEPLOYED)
    full.data.foreach_set("co", np.asarray(opened, dtype=np.float32).ravel())
    loc = full.driver_add("value").driver
    loc.type = "SCRIPTED"
    _, guides = mantle_layout()
    outer = next(g for g in guides if g["key"] == web_name(8, 0, -1))
    bone = rig.pose.bones[outer["key"]]
    delta = bone.bone.matrix_local.to_quaternion().inverted() @ (outer["b"] - outer["a"]) * .001
    axis = max(range(3), key=lambda k: abs(delta[k]))
    variable = loc.variables.new()
    variable.name = "extension"
    variable.type = "SINGLE_PROP"
    variable.targets[0].id = rig
    variable.targets[0].data_path = f'pose.bones["{bone.name}"].location[{axis}]'
    # The reference coordinate is zero when folded and signed in flight.
    loc.expression = f"min(max((extension / {delta[axis]:.10f} - 0.27) / 0.43, 0), 1)"
    return full


def lower_aft_skin(mantle, rig):
    """Keep the stretched support clear of the dorsal quill surfaces."""
    source = np.empty(len(mantle.data.vertices) * 3, dtype=np.float32)
    mantle.data.vertices.foreach_get("co", source)
    opened = source.reshape(2, 81, 25, 3).copy()
    for i in range(81):
        t = i / 80
        span = smooth(.11, .28, t) * (1 - smooth(.82, .96, t))
        for j in range(25):
            aft = 1 - smooth(.04, .36, j / 24)
            opened[:, i, j, 2] -= .00195 * span * aft
    attach_phase(mantle, rig, opened.reshape(-1, 3))


def install_open_wing_plumage(scene, rig, portable=False):
    """Add two feathered surfaces using the existing folding and flight controls."""
    if all(name in scene.objects for name in (DORSAL, VENTRAL)):
        install_remex_finish(scene, rig, portable=portable)
        return scene.objects[DORSAL], scene.objects[VENTRAL]
    mantle = scene.objects[MANTLE]
    lower_aft_skin(mantle, rig)
    collection = mantle.users_collection[0]
    top, bottom = Batch(), Batch()
    top_motion, bottom_motion = [], []
    top_count = dorsal_vanes(top, top_motion, mantle, portable)
    bottom_count = ventral_vanes(bottom, bottom_motion, scene, portable)
    dorsal = top.finish(DORSAL, collection, [mantle.data.materials[0]], rig)
    ventral = bottom.finish(VENTRAL, collection, [underwing_pigment(mantle.data.materials[0])], rig)
    for obj, posed, count in ((dorsal, top_motion, top_count), (ventral, bottom_motion, bottom_count)):
        attach_phase(obj, rig, posed)
        obj["Individual covert vanes"] = count
        obj["Adult spread-wing plates"] = ADULT_WING
        obj["Flight-feather reference"] = FEATHERBASE
        obj["Flight photograph"] = FLIGHT_VIEW
    install_remex_finish(scene, rig, portable=portable)
    return dorsal, ventral
