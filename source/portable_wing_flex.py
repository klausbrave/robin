"""Low-density rachis geometry sharing the browser vanes' elastic modes."""

import math

import bpy
import numpy as np

from feathers import layout
from scene_tools import Batch, SCALE
from wing_detail import TRANSVERSE, _displacements, _feather_grids, _grid_sample, _samples

SHAPES = ("Flight feather bend", "Flight feather twist")


def set_modes(obj, positions, motions):
    if obj.data.shape_keys is None:
        obj.shape_key_add(name="Basis")
    for name, offset in zip(SHAPES, motions):
        key = obj.shape_key_add(name=name)
        key.slider_min = -1.0
        key.slider_max = 1.0
        key.data.foreach_set("co", np.ascontiguousarray(positions + offset).ravel())


def install_portable_wing_flex(scene, rig):
    _, guides = layout()
    guide_by_name = {guide["key"]: guide for guide in guides}
    collection = bpy.data.collections.new("03 | Articulated flight feather shafts")
    scene.collection.children.link(collection)
    shafts = Batch()
    shaft_modes = ([], [])
    parts = (scene.objects["Primaries"], scene.objects["Secondaries and tertials"])
    for obj in parts:
        positions, uv = _samples(obj.data)
        vane_modes = [np.zeros_like(positions) for _ in SHAPES]
        for guide, indices, grid, uv_grid, stations, normal, length, side, layer in _feather_grids(
            obj, positions, uv, guide_by_name
        ):
            s, t = np.meshgrid(stations, TRANSVERSE, indexing="ij")
            for out, delta in zip(vane_modes, _displacements(guide, normal, length, s, t, side, layer)):
                out[indices] = delta.reshape(-1, 3)

            s = np.linspace(0.16, 0.99, 15, dtype=np.float32)
            t = np.zeros_like(s)
            centers = _grid_sample(grid, stations, s, t)
            coordinates = _grid_sample(uv_grid, stations, s, t)
            radii = 0.00019 * (length / 0.06) ** 0.75 * ((1.0 - s) ** 1.16 + 0.025)
            tangent = np.gradient(centers, axis=0)
            sideways = np.cross(tangent, normal)
            sideways /= np.maximum(1e-12, np.linalg.norm(sideways, axis=1, keepdims=True))
            # Express each edge of the shaft in the vane's transverse coordinate
            # system so torsion rotates the cross-section around its centerline.
            left = _grid_sample(grid, stations, s, t - 0.1)
            right = _grid_sample(grid, stations, s, t + 0.1)
            width = np.sum((right - left) * sideways, axis=1) / 0.2
            across = np.divide(radii, width, out=np.zeros_like(radii), where=abs(width) > 1e-8)
            angles = np.arange(5) * math.tau / 5
            web = np.clip(across[:, None] * np.cos(angles), -1, 1)
            deviations = _displacements(guide, normal, length, np.broadcast_to(s[:, None], web.shape), web, side, layer)
            rows = []
            for index, (center, radius, texcoord) in enumerate(zip(centers, radii, coordinates)):
                row = []
                for segment, angle in enumerate(angles):
                    profile = sideways[index] * math.cos(angle) + normal * (0.72 * math.sin(angle) + 0.35)
                    row.append(shafts.v((center + profile * radius) / SCALE, guide["key"], texcoord))
                    for out, delta in zip(shaft_modes, deviations):
                        out.append(delta[index, segment])
                rows.append([*row, row[0]])
            shafts.grid(rows, reverse=True)
        set_modes(obj, positions, vane_modes)

    mat = parts[0].data.materials[0].copy()
    mat.name = "Flight feather shafts | registered keratin"
    shader = mat.node_tree.nodes.get("Principled BSDF")
    for link in list(shader.inputs["Normal"].links):
        mat.node_tree.links.remove(link)
    shader.inputs["Roughness"].default_value = 0.78
    shader.inputs["Specular IOR Level"].default_value = 0.12
    shaft_obj = shafts.finish("Flight feather shafts | primaries and secondaries", collection, [mat], rig)
    positions, _ = _samples(shaft_obj.data)
    set_modes(shaft_obj, positions, [np.asarray(x, dtype=np.float32) for x in shaft_modes])
