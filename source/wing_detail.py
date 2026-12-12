"""Attach a deformable rachis and pennaceous barb geometry to the original wing skin."""

import math

import bpy
import numpy as np

from feathers import layout
from motion import FPS, TD, TO, feather_events, state

VANE_OBJECTS = (
    "Primaries",
    "Secondaries and tertials",
    "Greater coverts",
    "Median and lesser coverts",
    "Alulae",
)
TRANSVERSE = np.asarray(
    (-1, -0.91, -0.62, -0.25, -0.035, 0, 0.035, 0.25, 0.62, 0.91, 1)
)
SHAPE_NAMES = (
    "Rachis bending",
    "Vane torsion",
    "Vane recoil",
    "Distal barb motion",
    "Barb response delay",
)


def _samples(me):
    xyz = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", xyz)
    uv = np.empty(len(me.loops) * 2, np.float32)
    indices = np.empty(len(me.loops), np.int32)
    me.uv_layers.active.data.foreach_get("uv", uv)
    me.loops.foreach_get("vertex_index", indices)
    by_vertex = np.zeros((len(me.vertices), 2), np.float32)
    by_vertex[indices] = uv.reshape(-1, 2)
    return xyz.reshape(-1, 3), by_vertex


def _grid_sample(grid, stations, along, across):
    """Interpolate the exact existing vane lattice in two parametric directions."""
    ri = np.clip(
        np.searchsorted(stations, along, side="right") - 1, 0, len(stations) - 2
    )
    ci = np.clip(
        np.searchsorted(TRANSVERSE, across, side="right") - 1, 0, len(TRANSVERSE) - 2
    )
    r = ((along - stations[ri]) / (stations[ri + 1] - stations[ri]))[..., None]
    c = ((across - TRANSVERSE[ci]) / (TRANSVERSE[ci + 1] - TRANSVERSE[ci]))[..., None]
    lower = grid[ri, ci] * (1 - c) + grid[ri, ci + 1] * c
    upper = grid[ri + 1, ci] * (1 - c) + grid[ri + 1, ci + 1] * c
    return lower * (1 - r) + upper * r


def _feather_grids(ob, xyz, uv, guides):
    by_group = {}
    for v in ob.data.vertices:
        by_group.setdefault(v.groups[0].group, []).append(v.index)
    for group, ids in by_group.items():
        g = guides[ob.vertex_groups[group].name]
        if ob.name == "Alulae":
            row_counts = [20, 20, 20]
        elif ob.name == "Median and lesser coverts":
            row_counts = [
                33 if g["L"] * fraction > 25 else 20 for fraction in (0.44, 0.30)
            ]
        else:
            row_counts = [len(ids) // 11]
        if sum(row_counts) * 11 != len(ids):
            raise ValueError(f"Unexpected vane topology on {ob.name}, {g['key']}")
        start = 0
        for layer, rows in enumerate(row_counts):
            sub = np.array(ids[start : start + rows * 11])
            start += rows * 11
            grid = xyz[sub].reshape(rows, 11, 3)
            uv_grid = uv[sub].reshape(rows, 11, 2)
            stations = 1 - (1 - np.linspace(0, 1, rows)) ** 1.36
            side = 1 if g["side"] > 0 else -1
            wing_normal = np.asarray(g["qc"].to_matrix().col[2])
            span = grid[-1, 5] - grid[0, 5]
            width = grid[rows // 2, -1] - grid[rows // 2, 0]
            normal = np.cross(width, span)
            normal /= np.linalg.norm(normal)
            if np.dot(normal, wing_normal) < 0:
                normal *= -1
            length = np.linalg.norm(span)
            yield g, sub, grid, uv_grid, stations, normal, length, side, layer


def _displacements(g, normal, length, s, t, side, layer):
    """Small, load-driven cantilever modes in the feather's own frame."""
    station = np.asarray(s)
    web = np.asarray(t)
    phase = 0.22 * g["i"] + 0.16 * layer + 0.21 * side
    beam = station**2 * (6 - 4 * station + station**2) / 3
    bend = 0.050 * length * beam
    twist = 0.00085 * station**1.6 * web * (length / 0.06) ** 0.72
    recoil = 0.024 * length * beam
    # Neighboring barbs share load through the vane. Free edges can lag a little.
    fringe = 0.00017 * np.clip((abs(web) - 0.57) / 0.43, 0, 1) ** 1.5 * station**1.3
    shape = (
        bend * (0.92 + 0.09 * math.cos(phase)),
        twist * (0.86 + 0.12 * math.sin(phase)),
        recoil * (0.77 + 0.23 * math.sin(phase)),
        fringe * np.cos(21 * station + phase + 0.45 * web),
        fringe * np.sin(21 * station + phase + 0.45 * web),
    )
    return [np.multiply.outer(mode, normal).astype(np.float32) for mode in shape]


class _Filaments:
    """Vectorized mesh tubes with matching parametric deformation and feather weights."""

    def __init__(self):
        self.n = 0
        self.positions = []
        self.faces = []
        self.uvs = []
        self.modes = [[] for _ in SHAPE_NAMES]
        self.groups = {}
        self.filament_count = 0

    def append(self, centers, radii, uv, deltas, normal, group, sides):
        count, steps = centers.shape[:2]
        tangents = np.gradient(centers, axis=1)
        tangents /= np.maximum(1e-12, np.linalg.norm(tangents, axis=-1, keepdims=True))
        lateral = np.cross(tangents, normal)
        lateral /= np.maximum(1e-12, np.linalg.norm(lateral, axis=-1, keepdims=True))
        binormal = np.cross(lateral, tangents)
        angles = np.arange(sides) / sides * math.tau
        positions = centers[:, :, None] + radii[:, :, None, None] * (
            np.cos(angles)[None, None, :, None] * lateral[:, :, None, :]
            + 0.72 * np.sin(angles)[None, None, :, None] * binormal[:, :, None, :]
        )
        indices = np.arange(self.n, self.n + count * steps * sides).reshape(
            count, steps, sides
        )
        shifted = np.roll(indices, -1, axis=-1)
        faces = np.stack(
            (indices[:, :-1], indices[:, 1:], shifted[:, 1:], shifted[:, :-1]), axis=-1
        )
        self.faces.append(faces.reshape(-1, 4).astype(np.int32))
        self.positions.append(positions.reshape(-1, 3).astype(np.float32))
        self.uvs.append(np.repeat(uv.reshape(-1, 2), sides, axis=0).astype(np.float32))
        for reps, delta in zip(self.modes, deltas):
            reps.append(np.repeat(delta.reshape(-1, 3), sides, axis=0))
        self.groups.setdefault(group, []).extend(
            range(self.n, self.n + count * steps * sides)
        )
        self.n += count * steps * sides
        self.filament_count += count

    def finish(self, name, collection, rig, material):
        xyz = np.concatenate(self.positions)
        faces = np.concatenate(self.faces)
        me = bpy.data.meshes.new(name)
        me.from_pydata(xyz.tolist(), [], faces.tolist())
        me.materials.append(material)
        me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), dtype=np.bool_))
        uv = me.uv_layers.new(name="Asset UV")
        loop_vid = np.empty(len(me.loops), np.int32)
        me.loops.foreach_get("vertex_index", loop_vid)
        uv.data.foreach_set("uv", np.concatenate(self.uvs)[loop_vid].ravel())
        me.update()
        ob = bpy.data.objects.new(name, me)
        collection.objects.link(ob)
        ob.parent = rig
        armature = ob.modifiers.new("Wing bones", "ARMATURE")
        armature.object = rig
        for name, indices in self.groups.items():
            ob.vertex_groups.new(name=name).add(indices, 1.0, "REPLACE")
        add_shapes(ob, xyz, [np.concatenate(x) for x in self.modes])
        return ob


def _build_shafts(batch, g, grid, uv, stations, normal, length, side, layer):
    s = np.linspace(0.02, 0.988, 31)[None]
    t = np.zeros_like(s)
    radius = (0.00017 * (length / 0.06) ** 0.75) * ((1 - s) ** 1.18 + 0.02)
    center = _grid_sample(grid, stations, s, t) + (radius * 0.27)[..., None] * normal
    mapping = _grid_sample(uv, stations, s, t)
    delta = _displacements(g, normal, length, s, t, side, layer)
    batch.append(center, radius, mapping, delta, normal, g["key"], 7)


def _build_barbs(batch, g, grid, uv, stations, normal, length, side, layer, number):
    spacing = 3.1 if number == 0 else 2.5
    count = max(16, round(length * 1000 * spacing))
    rng = np.random.default_rng(1471 + 197 * g["i"] + 43 * number + 17 * layer + side)
    roots = np.linspace(0.10, 0.978, count)
    roots += rng.uniform(-0.0011, 0.0011, count)
    roots = np.tile(roots, 2)[:, None]
    handed = np.repeat([-1, 1], count)[:, None]
    arc = np.asarray((0.0, 0.21, 0.49, 0.76, 1))[None]
    variation = rng.uniform(-0.045, 0.035, size=(roots.shape[0], 1))
    across = handed * arc * (0.977 + variation)
    # The barb advances toward the tip as it leaves the rachis. Distal barbs shorten.
    edge = np.linalg.norm(grid[grid.shape[0] // 2, 0] - grid[grid.shape[0] // 2, -1])
    advance = np.clip(edge / length * 0.68, 0.054, 0.16)
    along = np.minimum(0.998, roots + arc * advance * (1 - roots**6) * (1 + variation))
    radius = (0.000038 * (length / 0.06) ** 0.44) * (1 - 0.86 * arc**0.68)
    radius = np.broadcast_to(radius, along.shape) * (1 + variation * 4)
    # Taper into the vane and expose each barb just enough to carry its own highlight.
    depth = 0.000028 + radius * 0.42 + 0.000011 * np.sin(roots * 116)
    center = _grid_sample(grid, stations, along, across) + depth[..., None] * normal
    mapping = _grid_sample(uv, stations, along, across)
    delta = _displacements(g, normal, length, along, across, side, layer)
    batch.append(center, radius, mapping, delta, normal, g["key"], 5)


def flight_flex_gains(t):
    """Give the first loaded stroke and braking flare distinct elastic responses."""
    _, launch, flare = feather_events(t)
    return 1 + 0.21 * launch + 0.14 * flare, 1 - 0.13 * launch + 0.24 * flare


def flight_flex_track():
    """Sample the same envelope used by the native feather shape keys."""
    first = math.floor((TO - 0.013) * FPS)
    last = math.ceil((TD + 0.116) * FPS)
    return {
        "start": first / FPS,
        "rate": FPS,
        "gains": [
            [round(value, 5) for value in flight_flex_gains(frame / FPS)]
            for frame in range(first, last + 1)
        ],
    }


def _response(t, delay):
    """Stroke-relative amplitudes, with delayed recovery after reversal."""
    _, _, deploy, phase, wave, fold = state(t - delay)
    q = math.tau * phase
    air = 0.87 * deploy
    bias = 0.11 * math.sin(math.tau * 1.21 * t) * (1 - deploy)
    bend, twist = flight_flex_gains(t)
    return (
        bias + bend * air * (0.84 * math.sin(q - 0.38) + 0.13 * math.sin(2 * q)),
        twist * air * (0.74 * math.cos(q - 0.84) - 0.14 * fold),
        air * 0.76 * math.sin(q - 0.93),
        air * (0.39 + 0.16 * math.sin(2 * q)),
        air * 0.38 * math.cos(2 * q + 0.4),
    )


def rebake_wing_flex(scene):
    """Refresh the two elastic response curves in the high-detail master."""
    names = (
        *VANE_OBJECTS,
        "Pennaceous barb geometry | wing tracts",
        "Tapered rachides | wing tracts",
    )
    for name in names:
        keys = scene.objects[name].data.shape_keys
        animation = keys.animation_data
        bag = animation.action.layers[0].strips[0].channelbag(animation.action_slot)
        for mode, channel in enumerate(SHAPE_NAMES[:2]):
            key = keys.key_blocks.get(channel)
            if key is None:
                continue
            curve = bag.fcurves.find(key.path_from_id("value"))
            for point in curve.keyframe_points:
                t = (point.co.x - 1) / FPS
                if flight_flex_gains(t)[mode] != 1:
                    point.co.y = _response(t, 0.0013)[mode]
            curve.update()


def add_shapes(ob, xyz, modes):
    ob.shape_key_add(name="Basis")
    start = math.floor((TO - 0.13) * FPS)
    end = math.ceil((TD + 0.17) * FPS)
    frames = sorted(set(range(0, 698, 8)) | set(range(start, end + 1)) | {696})
    samples = np.array([_response(f / FPS, 0.0013) for f in frames])
    for i, (name, delta) in enumerate(zip(SHAPE_NAMES, modes)):
        if np.max(abs(delta)) < 1e-10:
            continue
        key = ob.shape_key_add(name=name)
        key.slider_min = -1.2
        key.slider_max = 1.2
        key.data.foreach_set("co", np.ascontiguousarray(xyz + delta).ravel())
        for frame, value in zip(frames, samples[:, i]):
            key.value = float(value)
            key.keyframe_insert(
                data_path="value", frame=frame + 1, group="Feather dynamics"
            )
    action = ob.data.shape_keys.animation_data.action
    action.name = f"Feather dynamics | {ob.name}"
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for fcurve in bag.fcurves:
                    for key in fcurve.keyframe_points:
                        key.interpolation = "LINEAR"


def install_wing_detail(scene, rig):
    """Install production-density wing filaments into a dedicated collection."""
    _, guides = layout()
    guide_by_name = {g["key"]: g for g in guides}
    source = [
        next(ob for ob in rig.children if ob.name == name) for name in VANE_OBJECTS
    ]
    collection = bpy.data.collections.new(
        "07   Wing macro • shafts and individual barbs"
    )
    scene.collection.children.link(collection)
    barbs = _Filaments()
    shafts = _Filaments()
    feather_count = 0
    for number, ob in enumerate(source):
        xyz, uv = _samples(ob.data)
        modes = [np.zeros_like(xyz) for _ in SHAPE_NAMES]
        for (
            g,
            ids,
            grid,
            uv_grid,
            stations,
            normal,
            length,
            side,
            layer,
        ) in _feather_grids(ob, xyz, uv, guide_by_name):
            s, t = np.meshgrid(stations, TRANSVERSE, indexing="ij")
            for out, delta in zip(
                modes, _displacements(g, normal, length, s, t, side, layer)
            ):
                out[ids] = delta.reshape(-1, 3)
            _build_shafts(
                shafts, g, grid, uv_grid, stations, normal, length, side, layer
            )
            _build_barbs(
                barbs,
                g,
                grid,
                uv_grid,
                stations,
                normal,
                length,
                side,
                layer,
                0 if number < 2 else number,
            )
            feather_count += 1
        add_shapes(ob, xyz, modes)

    mat = source[0].data.materials[0]
    barb_obj = barbs.finish(
        "Pennaceous barb geometry | wing tracts", collection, rig, mat
    )
    shaft_obj = shafts.finish("Tapered rachides | wing tracts", collection, rig, mat)
    rig["Explicit wing barb count"] = barbs.filament_count
    rig["Explicit wing rachis count"] = shafts.filament_count
    rig["Wing filament dynamics"] = (
        "Shape-key timing follows the Woodland encounter action."
    )
    return {
        "collection": collection,
        "barbs": barb_obj,
        "shafts": shaft_obj,
        "surfaces": source,
        "feathers": feather_count,
        "barb_count": barbs.filament_count,
        "shaft_count": shafts.filament_count,
    }
