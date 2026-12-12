"""Feather-local pigment and reduced crown for the primary and secondary vanes."""

import math

import bpy
import numpy as np

from feathers import layout
from scene_tools import X, Z, material
from wing_detail import TRANSVERSE, _build_barbs, _build_shafts, _feather_grids, _grid_sample, _samples


REMIGES = ("Primaries", "Secondaries and tertials")
ADJOINING_COVERTS = ("Greater coverts",)
PRIMARY_MEDIANS = "Median and lesser coverts"
NATIVE_FILAMENTS = (
    ("Tapered rachides | wing tracts", _build_shafts),
    ("Pennaceous barb geometry | wing tracts", _build_barbs),
)
FINISH = "Remiges | individual adult vane pigment"
REFERENCE = "https://www.blascozumeta.com/specie_files/10990_ENG_Erithacus_rubecula_aranzadi.pdf#page=4"
TILE_COLUMNS = 8
TILE_ROWS = 5
TILE_WIDTH = 112
TILE_HEIGHT = 160
PAD = 3.0


def atlas_coordinates(tile, distance, transverse):
    x = (PAD + (transverse + 1) * 0.5 * (TILE_WIDTH - 2 * PAD)) / TILE_WIDTH
    y = (PAD + distance * (TILE_HEIGHT - 2 * PAD)) / TILE_HEIGHT
    return np.stack(np.broadcast_arrays((tile % TILE_COLUMNS + x) / TILE_COLUMNS,
                                        (tile // TILE_COLUMNS + y) / TILE_ROWS), axis=-1)


def packed_map(name, rgb, non_color=False):
    height, width, _ = rgb.shape
    rgba = np.ones((height, width, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(rgb, 0, 1)
    image = bpy.data.images.new(name, width, height, alpha=False)
    image.colorspace_settings.name = "Non-Color" if non_color else "sRGB"
    image.pixels.foreach_set(rgba.ravel())
    image.update()
    image.file_format = "PNG"
    image.pack()
    return image


def registered_rgb(image, uv, stations, axial, lateral):
    sample = _grid_sample(uv, stations, axial, lateral)
    sy, sx = image.shape[:2]
    x = np.clip(sample[:, :, 0] * sx - .5, 0, sx - 1.001)
    y = np.clip(sample[:, :, 1] * sy - .5, 0, sy - 1.001)
    ix, iy = x.astype(int), y.astype(int)
    fx, fy = (x - ix)[:, :, None], (y - iy)[:, :, None]
    upper = image[iy, ix] * (1 - fx) + image[iy, ix + 1] * fx
    lower = image[iy + 1, ix] * (1 - fx) + image[iy + 1, ix + 1] * fx
    return upper * (1 - fy) + lower * fy


def remex_atlases(guides, reference, registration):
    """Paint each vane without including a lighting direction or a specular highlight."""
    width, height = TILE_COLUMNS * TILE_WIDTH, TILE_ROWS * TILE_HEIGHT
    pigment = np.full((height, width, 3), .38, dtype=np.float32)
    microrelief = np.full((height, width, 3), (.5, .5, 1.0), dtype=np.float32)
    u, v = ((np.arange(n) + 0.5 - PAD) / (n - 2 * PAD) for n in (TILE_WIDTH, TILE_HEIGHT))
    s = np.clip(v, 0, 1)[:, None]
    t = (2 * np.clip(u, 0, 1) - 1)[None, :]
    for tile, g in enumerate(guides):
        i, side = g["i"], g["side"]
        rng = np.random.default_rng(7123 + 137 * i + (207 if g["tract"] == "S" else 0) + 8 * side)
        # Adult brown-grey vanes, modest olive margins and intermittent tip wear.
        core = np.array((.371, .322, .274) if g["tract"] == "P" else (.407, .354, .298))
        core += rng.uniform(-.024, .024) + .012 * math.sin(i * .87)
        narrow_web = t * side
        wedge = -.066 * np.maximum(0, narrow_web) ** .88
        wedge = wedge + .047 * np.exp(-((narrow_web + .48) / .42) ** 2) * (1 - .38 * s)
        amount = rng.uniform(.018, .036)
        contour = abs(t) ** 5 * (.33 + .67 * s)
        fine_edge = contour * (.79 + .21 * np.cos(math.tau * (2.34 * s + .28 * side)))
        mottling = .021 * np.sin(math.tau * (2.16 * s + .82 * t) + rng.uniform(0, 6))
        mottling *= np.sin(math.tau * (1.63 * t - 1.93 * s) + .56 * i)
        axis = t + side * .025 * np.sin(math.pi * s)
        spine = .031 * np.exp(-(axis / (.038 - .015 * s)) ** 2) * (1 - .82 * s ** 1.5)
        root = -.055 * np.exp(-s * 5.0)
        worn = rng.uniform(-.010, .026) * np.exp(-((s - .975) / .105) ** 4)
        broken = .4 + .6 * np.sin(7.0 * t + .8 * i + rng.uniform(-1, 1)) ** 2
        # The texture gives the barb field its fine grain. The visible thick
        # quill and large flex still belong to physical geometry.
        cleft = 55 * s - (2.5 + .30 * i / 9) * abs(t) ** 1.29 + side * (.2 * t)
        barb = np.sin(math.tau * cleft + rng.uniform(-.3, .3))
        fine = rng.normal(0, 1, (TILE_HEIGHT, TILE_WIDTH))
        grain = .009 * barb + .004 * fine
        shades = root + wedge + spine + mottling + worn * broken + grain
        rgb = core + shades[:, :, None] + amount * fine_edge[:, :, None] * np.array([1.0, .96, .76])
        primary_grain = registered_rgb(reference, *registration[g["key"]], s, t)
        # Retain low-amplitude colour variation from the prior registration.
        # Its bright contours do not enter the independently authored normal map.
        rgb = .76 * rgb + .24 * primary_grain
        relief = .021 * barb + .007 * fine
        dy, dx = np.gradient(relief)
        normal = np.stack((-1.8 * dx, -1.30 * dy, np.ones_like(dx)), axis=-1)
        normal /= np.linalg.norm(normal, axis=2)[:, :, None]
        row, col = divmod(tile, TILE_COLUMNS)
        patch = (slice(row * TILE_HEIGHT, (row + 1) * TILE_HEIGHT), slice(col * TILE_WIDTH, (col + 1) * TILE_WIDTH))
        pigment[patch] = rgb
        microrelief[patch] = normal * .5 + .5
    return (packed_map("Remiges | individual vane reflectance", pigment),
            packed_map("Remiges | independent barb relief", microrelief, non_color=True))


def remex_material(guides, reference, registration):
    pigment, microrelief = remex_atlases(guides, reference, registration)
    finish = material(FINISH, (.172, .138, .098), .77, 1.52, sheen=.047)
    tree = finish.node_tree
    shader = tree.nodes.get("Principled BSDF")
    shader.inputs["Specular IOR Level"].default_value = .13
    shader.inputs["Sheen Roughness"].default_value = .83
    shader.inputs["Sheen Tint"].default_value = (.71, .64, .52, 1)
    tex = tree.nodes.new("ShaderNodeTexImage")
    tex.image = pigment
    tex.location = (-620, 125)
    tex.extension = "EXTEND"
    tree.links.new(tex.outputs["Color"], shader.inputs["Base Color"])
    grain = tree.nodes.new("ShaderNodeTexImage")
    grain.image = microrelief
    grain.location = (-620, -145)
    grain.extension = "EXTEND"
    tangent = tree.nodes.new("ShaderNodeNormalMap")
    tangent.uv_map = "Asset UV"
    tangent.inputs["Strength"].default_value = .57
    tangent.location = (-325, -105)
    tree.links.new(grain.outputs["Color"], tangent.inputs["Color"])
    tree.links.new(tangent.outputs["Normal"], shader.inputs["Normal"])
    return finish


def vane_deformation(guide, grid, stations):
    q = guide["qc"]
    normal = np.asarray(q @ Z)
    side = np.asarray(q @ X)
    s = stations[:, None]
    t = TRANSVERSE[None, :]
    middle = .5 * (grid[:, 4] + grid[:, 5])
    transverse_relief = (grid - middle[:, None, :]) @ normal
    interior = np.sin(math.pi * s) ** .72
    # The smooth crown still sheds along the vane. A smaller axial arch and
    # transverse relief stop the surfaces reading as repeated raised ribs.
    camber = -.00040 * interior ** 1.50 - .48 * transverse_relief * interior
    rng = np.random.default_rng(83 + guide["i"] * 41 + 7 * guide["side"] + (790 if guide["tract"] == "S" else 0))
    tatter = np.zeros_like(t * s)
    if (guide["i"] + int(guide["tract"] == "S")) % 3 != 0:
        side_of_nick = rng.choice((-1, 1))
        dent = -.00019 * np.exp(-((s - rng.uniform(.85, .94)) / .022) ** 2)
        tatter = dent * np.maximum(0, t * side_of_nick) ** 6 * side_of_nick
    end_curl = rng.uniform(-.00012, .00010) * s ** 5 * t * abs(t)
    return (camber + end_curl)[:, :, None] * normal + tatter[:, :, None] * side


def shift_shape_keys(obj, offset):
    keys = obj.data.shape_keys
    if keys:
        coords = np.empty(len(obj.data.vertices) * 3, dtype=np.float32)
        for key in keys.key_blocks:
            key.data.foreach_get("co", coords)
            key.data.foreach_set("co", coords + offset.ravel())
    else:
        coords = np.empty(len(obj.data.vertices) * 3, dtype=np.float32)
        obj.data.vertices.foreach_get("co", coords)
        obj.data.vertices.foreach_set("co", coords + offset.ravel())
    obj.data.update()


class FilamentSamples:
    """Capture the authored tubes' sample positions without rebuilding their topology."""

    def __init__(self):
        self.positions = []
        self.uv = []
        self.ranges = []
        self.vertices = 0
        self.faces = 0

    def append(self, centers, radii, uv, deltas, normal, group, sides):
        count, steps = centers.shape[:2]
        end = self.vertices + count * steps * sides
        self.ranges.append((group, self.vertices, end - 1))
        self.vertices = end
        self.faces += count * (steps - 1) * sides
        self.positions.append(np.repeat(centers.reshape(-1, 3), sides, axis=0))
        self.uv.append(np.repeat(uv.reshape(-1, 2), sides, axis=0))


def apply_filaments(scene, finish, filaments):
    shade = finish.copy()
    shade.name = "Remiges | geometric shaft and barb pigment"
    tree = shade.node_tree
    for link in list(tree.nodes.get("Principled BSDF").inputs["Normal"].links):
        tree.links.remove(link)
    for (name, _), (before, after) in zip(NATIVE_FILAMENTS, filaments):
        obj = scene.objects.get(name)
        if obj is None or obj.get("Per-feather remex finish"):
            continue
        mesh = obj.data
        if before.vertices > len(mesh.vertices) or before.ranges != after.ranges:
            raise ValueError(f"Unexpected remex filament counts in {name}")
        for group, start, end in before.ranges:
            index = obj.vertex_groups[group].index
            if any(mesh.vertices[v].groups[0].group != index for v in (start, end)):
                raise ValueError(f"Unexpected remex filament ordering in {name}")
        offset = np.zeros((len(mesh.vertices), 3), dtype=np.float32)
        offset[:before.vertices] = np.concatenate(after.positions) - np.concatenate(before.positions)
        shift_shape_keys(obj, offset)
        _, uv = _samples(mesh)
        uv[:before.vertices] = np.concatenate(after.uv)
        indices = np.empty(len(mesh.loops), dtype=np.int32)
        mesh.loops.foreach_get("vertex_index", indices)
        mesh.uv_layers.active.data.foreach_set("uv", uv[indices].ravel())
        mesh.materials.append(shade)
        assignment = np.empty(len(mesh.polygons), dtype=np.int32)
        mesh.polygons.foreach_get("material_index", assignment)
        assignment[:before.faces] = len(mesh.materials) - 1
        mesh.polygons.foreach_set("material_index", assignment)
        obj["Per-feather remex finish"] = True


def blend_primary_medians(obj, finish, reference, guides, indexed):
    """Grade the long primary median tips into the neighbouring remiges."""
    mesh = obj.data
    positions, uv = _samples(mesh)
    shape = (TILE_ROWS * TILE_HEIGHT, TILE_COLUMNS * TILE_WIDTH, 4)
    pixels = np.empty(shape, dtype=np.float32)
    shade = finish.copy()
    shade.name = "Primary median coverts | warm roots and soft tips"
    tex = next(node for node in shade.node_tree.nodes if node.type == "TEX_IMAGE" and node.image.colorspace_settings.name == "sRGB")
    tex.image.pixels.foreach_get(pixels.ravel())
    u, v = ((np.arange(n) + 0.5 - PAD) / (n - 2 * PAD) for n in (TILE_WIDTH, TILE_HEIGHT))
    axial = np.clip(v, 0, 1)[:, None]
    across = 2 * np.clip(u, 0, 1)[None, :] - 1
    ramp = np.clip((axial - .27) / .57, 0, 1)
    boundary = np.zeros(len(mesh.vertices), dtype=bool)
    for guide, ids, _, original_uv, stations, _, _, _, layer in _feather_grids(obj, positions, uv, guides):
        if guide["tract"] != "P" or layer != 0:
            continue
        tile = indexed[guide["key"]][0]
        local = registered_rgb(reference, original_uv, stations, axial, across)
        row, col = divmod(tile, TILE_COLUMNS)
        patch = pixels[row*TILE_HEIGHT:(row+1)*TILE_HEIGHT, col*TILE_WIDTH:(col+1)*TILE_WIDTH, :3]
        # Stagger the blend slightly so it cannot form a straight band.
        shifted = np.clip(ramp + .055 * across + .022 * math.sin(guide["i"]), 0, 1)
        blend = .95 * shifted**2 * (3 - 2 * shifted)
        patch[:] = local * (1 - blend[:, :, None]) + patch * blend[:, :, None]
        boundary[ids] = True
        uv[ids] = atlas_coordinates(tile, stations[:, None], TRANSVERSE[None, :]).reshape(-1, 2)
    tex.image = packed_map("Primary median coverts | individual tip blend", pixels[:, :, :3])
    indices = np.empty(len(mesh.loops), dtype=np.int32)
    mesh.loops.foreach_get("vertex_index", indices)
    mesh.uv_layers.active.data.foreach_set("uv", uv[indices].ravel())
    mesh.materials.append(shade)
    first = np.empty(len(mesh.polygons), dtype=np.int32)
    mesh.polygons.foreach_get("loop_start", first)
    assignments = np.empty(len(mesh.polygons), dtype=np.int32)
    mesh.polygons.foreach_get("material_index", assignments)
    assignments[boundary[indices[first]]] = len(mesh.materials) - 1
    mesh.polygons.foreach_set("material_index", assignments)
    obj["Primary median tip pigment"] = True


def install_remex_finish(scene, rig, portable=False):
    """Give each adult remex distinct grain while preserving the existing rig and flex."""
    objects = tuple(scene.objects[name] for name in REMIGES)
    surfaces = (*objects, *(scene.objects[name] for name in ADJOINING_COVERTS))
    if all(obj.get("Per-feather remex finish") for obj in surfaces):
        return objects
    _, guides = layout()
    flight_guides = [g for g in guides if g["tract"] in ("P", "S")]
    indexed = {g["key"]: (i, g) for i, g in enumerate(flight_guides)}
    by_name = {key: info[1] for key, info in indexed.items()}
    registration = {}
    for obj in objects:
        xyz, uv = _samples(obj.data)
        for guide, _, _, local_uv, stations, *_ in _feather_grids(obj, xyz, uv, by_name):
            registration[guide["key"]] = local_uv, stations
    dorsal = scene.objects["Scapular and lesser-covert mantle"].data.materials[0]
    image = next(node.image for node in dorsal.node_tree.nodes if node.type == "TEX_IMAGE")
    sx, sy = image.size
    original = np.empty((sy, sx, 4), dtype=np.float32)
    image.pixels.foreach_get(original.ravel())
    finish = remex_material(flight_guides, original[:, :, :3], registration)
    native = not portable and any(scene.objects.get(name) for name, _ in NATIVE_FILAMENTS)
    filaments = [(FilamentSamples(), FilamentSamples()) for _ in NATIVE_FILAMENTS] if native else ()
    for cohort, obj in enumerate(surfaces):
        if obj.parent != rig:
            raise ValueError(f"Unexpected armature for {obj.name}")
        if obj.get("Per-feather remex finish"):
            continue
        xyz, old_uv = _samples(obj.data)
        uv = np.zeros_like(old_uv)
        offset = np.zeros_like(xyz)
        is_covert = obj.name in ADJOINING_COVERTS
        for guide, ids, lattice, previous_uv, stations, normal, length, side, layer in _feather_grids(obj, xyz, old_uv, by_name):
            # The companion upper covert row overlaps the remex roots.
            # Basing its reflectance on the same tract avoids a color break.
            axial = .105 + .74 * stations if is_covert else stations
            mapped = atlas_coordinates(indexed[guide["key"]][0], axial[:, None], TRANSVERSE[None, :])
            displacement = np.zeros_like(lattice) if is_covert else vane_deformation(guide, lattice, stations)
            uv[ids] = mapped.reshape(-1, 2)
            offset[ids] = displacement.reshape(-1, 3)
            for (_, build), (before, after) in zip(NATIVE_FILAMENTS, filaments):
                axes = (stations, normal, length, side, layer) + ((cohort if is_covert else 0,) if build == _build_barbs else ())
                build(before, guide, lattice, previous_uv, *axes)
                build(after, guide, lattice + displacement, mapped, *axes)
        if not is_covert:
            shift_shape_keys(obj, offset)
        indices = np.empty(len(obj.data.loops), dtype=np.int32)
        obj.data.loops.foreach_get("vertex_index", indices)
        obj.data.uv_layers.active.data.foreach_set("uv", uv[indices].ravel())
        obj.data.materials[0] = finish
        obj["Per-feather remex finish"] = True
        obj["Adult spread-wing plates"] = REFERENCE
    if native:
        apply_filaments(scene, finish, filaments)
    blend_primary_medians(scene.objects[PRIMARY_MEDIANS], finish, original[:, :, :3], by_name, indexed)
    return objects
