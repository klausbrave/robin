"""Continuous rump skin and feathered overlap at the rectrix roots."""

from dataclasses import dataclass
import math
import random

import bpy
import numpy as np

from body_groom_detail import filament, packed_atlas
from feathers import layout
from folded_plumage import MESH_NAMES
from morphology import MM, OX, OY, profile, smooth
from scene_tools import Batch, V
from wing_detail import TRANSVERSE, _feather_grids, _samples

COLLECTION = "02 | Rump and tail coverts"
NAMES = ("Tail junction | upper coverts", "Tail junction | undertail coverts")
SPECIES = "https://www.oiseaux.net/en/oiseaux/european.robin.html"
ROWS = {
    1: ((39.0, 6.3, 8, 9.2, 1.88), (44.7, 7.5, 7, 11.7, 1.99),
        (49.8, 7.5, 6, 13.2, 2.14), (54.0, 7.0, 5, 15.2, 2.09)),
    -1: ((28.5, 10.0, 6, 11.8, 2.56), (36.2, 9.0, 7, 14.8, 2.31),
         (44.2, 7.6, 6, 16.6, 2.23), (51.0, 5.8, 5, 18.8, 2.02)),
}
ATLAS_TILES = 8
TILE = 144
PADDING = TILE / 32


class Rump:
    """Height profiles on the two sides of the posterior body envelope."""

    def __init__(self):
        py = np.linspace(230, 680, 451)
        front, rear, widths = np.array([profile(p) for p in py]).T
        theta = np.linspace(0, math.pi / 2, 181)
        c = np.cos(theta)
        transverse_shape = np.sin(theta) * (
            1 - 0.49 * np.array([smooth(0.05, 1, value) for value in c])
        )
        z = (OY - py) * MM
        self.z = z
        self.sections = []
        for y in np.linspace(0, 16, 65):
            a = np.interp(np.clip(y / widths, 0, 1), transverse_shape, theta)
            x = ((rear + front + (rear - front) * np.cos(a)) * 0.5 - OX) * MM
            apex = int(np.argmax(x))
            self.sections.append((x, a, apex))

    def location(self, x, y, side):
        index = min(abs(y) * 4, len(self.sections) - 1)
        i = int(index)
        a = self._height(i, x, side)
        b = self._height(min(i + 1, len(self.sections) - 1), x, side)
        blend = index - i
        height, bend, aft = [lo + (hi - lo) * blend for lo, hi in zip(a, b)]
        return height, math.copysign(bend, y), aft

    def _height(self, index, x, side):
        aft, theta, apex = self.sections[index]
        if side > 0:
            branch = slice(0, apex + 1)
        else:
            branch = slice(None, apex - 1 if apex else None, -1)
        return (
            np.interp(x, aft[branch], self.z[branch]),
            np.interp(x, aft[branch], theta[branch]),
            aft[apex],
        )

    def registered_uv(self, x, y, side):
        """Continue the original rump image into the freely overlapping part."""
        transverse = np.minimum(np.abs(y) * 4, len(self.sections) - 1)
        first = transverse.astype(int)
        last = np.minimum(first + 1, len(self.sections) - 1)
        fraction = transverse - first
        limits = np.array([aft[apex] for aft, _, apex in self.sections])
        end = limits[first] * (1 - fraction) + limits[last] * fraction
        start = end - 12.3
        # Near the tip the live surface no longer has a source to project onto.
        # Keep a positive grain rate all the way through the distal tips.
        after = np.maximum(0, x - start)
        rate = (end - 1.2 - start - 3.4) / (72.0 - start - 3.4)
        projected_x = x - after + rate * after - (1 - rate) * 3.4 * np.expm1(-after / 3.4)
        height = np.zeros_like(x)
        azimuth = np.zeros_like(x)
        for indices, blend in ((first, 1 - fraction), (last, fraction)):
            for index in np.unique(indices):
                mask = indices == index
                z, angle, _ = self._height(index, projected_x[mask], side)
                height[mask] += z * blend[mask]
                azimuth[mask] += angle * blend[mask]
        u = np.copysign(azimuth, y) / math.tau
        v = 1 - (OY - height / MM - 20) / 682
        return u, v


def rectrix_plane(x, y):
    # Interpolate between the central and lateral rectrix decks in the
    # rest rig. World motion comes from the actual Tail and rectrix bones.
    return 46.56 - 0.208 * (x - 32.0) - 0.035 * abs(y)


def rump_weight(x, y, z):
    return (
        0.87 * smooth(37.0, 59.2, x)
        * (1 - smooth(9.5, 18.5, abs(z - rectrix_plane(x, y))))
        * (1 - smooth(10.5, 16.0, abs(y)))
    )


def fit_skin(shell):
    """Transfer only posterior Thorax weight, preserving all other groups."""
    parent = shell.vertex_groups.get("Thorax")
    tail = shell.vertex_groups.get("Tail") or shell.vertex_groups.new(name="Tail")
    for vertex in shell.data.vertices:
        x, y, z = vertex.co * 1000
        if x <= 37.0:
            continue
        amount = rump_weight(x, y, z)
        if amount < 0.001:
            continue
        weights = {group.group: group.weight for group in vertex.groups}
        weight = weights.get(parent.index, 0) * amount
        if weight < 0.0001:
            continue
        parent.add([vertex.index], weights[parent.index] - weight, 'REPLACE')
        tail.add([vertex.index], weights.get(tail.index, 0) + weight, 'REPLACE')


def blend_clip(body, deck, side):
    # A compact smooth maximum for the upper surface and minimum below.
    separation = side * (body - deck)
    width = 1.1
    rounding = max(0., width - abs(separation))
    return (max(body, deck) if side > 0 else min(body, deck)) + side * rounding**2 / (4 * width)


@dataclass
class Covert:
    side: int
    x: float
    y: float
    length: float
    width: float
    spread: float
    rise: float
    taper: float
    hue: float
    layer: int

    def planform(self, t, vane):
        shape = np.maximum(0.0, np.sin(math.pi * t**0.84))**0.56
        y = self.y + self.spread * t**1.18 + self.width * shape * vane
        x = self.x + self.length * t - self.taper * shape * abs(vane)**1.53
        return x, y, shape

    def sample(self, rump, index, t, vane, lift=0.0):
        x, y, shape = self.planform(t, vane)
        body, _, aft = rump.location(x, y, self.side)
        deck = rectrix_plane(x, y)
        clearance = (0.82 if self.side > 0 else 1.48) + self.layer * 0.09
        deck += self.side * clearance
        z = blend_clip(body, deck, self.side)
        z += (deck - z) * smooth(aft - 2.4, aft + 4.75, x)
        # The central rectrices ride above the laterals. Each covering web
        # leans outward into the neighbouring web as the deck narrows.
        bank = .27 * math.tanh(y / 2.8) + .11 * math.sin(1.8 * index)
        ridge = shape * (1.9 * self.rise * (1 - .8 * min(1., abs(vane)) ** 1.55) - bank * vane)
        rooted = 1.20 - 0.19 * self.layer if self.side > 0 else 0.96 - 0.13 * self.layer
        relief = ridge * smooth(0.24, 0.63, t) + lift
        relief += (.53 + .15 * math.sin(index)) * smooth(.44, .92, t)
        relief -= rooted * (1 - smooth(0.11, 0.66, t))
        if self.side > 0 and self.layer < 2:
            relief -= 0.35 * smooth(4.5, 8.8, abs(y)) * (1 - smooth(0.62, 0.96, t))
        z += self.side * relief
        tail = rump_weight(x, y, z)
        tail += (0.96 - tail) * smooth(57.0, 67.0, x)
        number = min(6, 1 + int(abs(self.y) * 0.43 + 0.15))
        feather = f"R{number:02d}.{'L' if self.y < 0 else 'R'}"
        fan = tail * (0.11 + 0.045 * self.layer) * smooth(51, 67, x)
        weights = {
            key: value for key, value in (("Thorax", 1 - tail), ("Tail", tail - fan), (feather, fan))
            if value >= 0.0001
        }
        total = sum(weights.values())
        weights = {key: value / total for key, value in weights.items()}
        normal = V((0.16, 0.10 * math.tanh(y / 5), self.side)).normalized()
        return V((x, y, z)), normal, weights, tile_uv(index, t, vane)


def coverts():
    rng = random.Random(53177)
    for side, rows in ROWS.items():
        for layer, (x, span, count, length, width) in enumerate(rows):
            for i in range(count):
                across = 2 * (i + 0.50 + rng.uniform(-0.18, 0.18)) / count - 1
                y = span * across
                yield Covert(
                    side, x + rng.uniform(-1.60, 1.26) - 0.89 * abs(across),
                    y, rng.uniform(0.87, 1.13) * length,
                    rng.uniform(0.86, 1.17) * width,
                    y * rng.uniform(0.02, 0.11) + rng.uniform(-0.4, 0.4),
                    rng.uniform(0.23, 0.54), rng.uniform(0.35, 0.79),
                    rng.uniform(0.938, 1.061), layer,
                )


def tile_uv(index, t, vane):
    margin = PADDING / TILE
    extent = 1 - 2 * margin
    u = margin + extent * (min(1., max(-1., vane)) + 1) * 0.5
    v = margin + extent * t
    return (index % ATLAS_TILES + u) / ATLAS_TILES, (index // ATLAS_TILES + v) / ATLAS_TILES


def registered_colour(source, u, v):
    """Filter the original image at the same wrapped azimuth as the body."""
    height, width = source.shape[:2]
    x = np.remainder(u, 1) * width - 0.5
    y = np.clip(v * height - 0.5, 0, height - 1)
    lo_x, lo_y = np.floor(x).astype(int), np.floor(y).astype(int)
    hi_y = np.minimum(lo_y + 1, height - 1)
    dx, dy = (x - lo_x)[..., None], (y - lo_y)[..., None]
    a, b = lo_x % width, (lo_x + 1) % width
    bottom = source[lo_y, a, :3] * (1 - dx) + source[lo_y, b, :3] * dx
    top = source[hi_y, a, :3] * (1 - dx) + source[hi_y, b, :3] * dx
    return bottom * (1 - dy) + top * dy


def pigment(substrate, rump, guides):
    finish = substrate.copy()
    finish.name = "Tail coverts | calibrated contour pigment"
    shader = finish.node_tree.nodes.get("Principled BSDF")
    texture = shader.inputs["Base Color"].links[0].from_node
    if texture.type == "GROUP":
        texture = texture.inputs["Registered reflectance"].links[0].from_node
    source = texture.image
    w, h = source.size
    pixels = np.empty((h, w, 4), np.float32)
    source.pixels.foreach_get(pixels.ravel())
    atlas = np.ones((ATLAS_TILES * TILE, ATLAS_TILES * TILE, 4), np.float32)
    axes = np.clip((np.arange(TILE) + 0.5 - PADDING) / (TILE - 2 * PADDING), 0, 1)
    vane, t = axes[None, :] * 2 - 1, axes[:, None]
    across = np.abs(vane)
    for index, guide in enumerate(guides):
        x_mm, y_mm, _ = guide.planform(t, vane)
        u, v = rump.registered_uv(x_mm, y_mm, guide.side)
        source_color = registered_colour(pixels, u, v)
        distal = np.clip((x_mm - 46) / 22, 0, 1)
        if guide.side < 0:
            # Bring the distal crissum toward the nearby lighter flank.
            paler = registered_colour(pixels, u + np.copysign(0.044, y_mm), v - 0.021)
            source_color += (paler - source_color) * (0.37 * distal[..., None])
        else:
            aft = np.clip((x_mm - 55.0) / 16.5, 0, 1)
            aft = aft * aft * (3 - 2 * aft)
            source_color *= 1 - aft[..., None] * np.array((0.112, 0.084, 0.052))
        warp = 0.021 * np.sin(8.4 * t + 2.2 * vane + index)
        barbs = 0.072 * np.sin(math.tau * (27.5 * (t + warp) - 3.8 * across**0.89))
        tip_streaks = 0.046 * np.sin(math.tau * (8.9 * vane + 0.23 * np.cos(10 * t + index)))
        shaft = 0.067 * np.exp(-((vane - 0.018) / 0.055)**2) * np.sin(math.pi * t)
        edge = 0.050 * across**3 * t**1.3
        modulation = 1 + distal * (barbs + tip_streaks + shaft + edge + 0.22 * (guide.hue - 1))
        x, y = index % ATLAS_TILES * TILE, index // ATLAS_TILES * TILE
        atlas[y:y+TILE, x:x+TILE, :3] = np.clip(source_color * modulation[..., None], 0, 1)
    texture.image = packed_atlas("Tail coverts | individually placed feather atlas", atlas, source)
    shader.inputs["Roughness"].default_value = 0.72
    shader.inputs["Specular IOR Level"].default_value = 0.16
    for node in finish.node_tree.nodes:
        if node.type == "BUMP":
            node.inputs["Strength"].default_value = 0.10
            if node.inputs["Height"].links:
                previous = node.inputs["Height"].links[0].from_node
                if previous.type == "TEX_IMAGE":
                    previous.image = texture.image
    return finish


def add_covert(batch, rump, guide, index, portable):
    rows = []
    for t in (0.09, 0.22, 0.35, 0.49, 0.63, 0.76, 0.86, 0.93, 0.975):
        row = []
        for across in (-1., -0.77, -0.40, 0., 0.40, 0.77, 1.):
            point, _, weight, uv = guide.sample(rump, index, t, across)
            row.append(batch.v(point, weight, uv))
        rows.append(row)
    batch.grid(rows, reverse=guide.side > 0)
    for t, row in ((0, rows[0]), (1, rows[-1])):
        point, _, weight, uv = guide.sample(rump, index, t, 0.)
        tip = batch.v(point, weight, uv)
        flip = (t == 1) == (guide.side > 0)
        for a, b in zip(row, row[1:]):
            batch.face(tip, b if flip else a, a if flip else b)
    rng = random.Random(20457 + 64 * index)
    count = 4 if portable else 8
    for side in (-1, 1):
        for i in range(count):
            n = (i + rng.uniform(.05, .93)) / count
            start = 0.55 + 0.36 * n
            reach = rng.uniform(0.025, 0.076)
            width = rng.uniform(0.018, 0.032)
            spread = rng.uniform(0.23, 0.46)
            raised = rng.uniform(0.016, 0.19)
            samples = [
                guide.sample(rump, index, start + reach * u,
                             side * (0.80 + spread * u**1.23), raised * u**1.7 - 0.025)
                for u in (0., 0.33, 0.67, 1.)
            ]
            filament(batch, samples, width, portable)
    return 2 * count


def rectrix_finish(wing):
    """Register pigmentation and vane normals separately on the twelve rectrices."""
    finish = wing.data.materials[0].copy()
    finish.name = "Rectrices | olive brown webs and worn margins"
    tree = finish.node_tree
    shader = tree.nodes.get("Principled BSDF")
    pigment = shader.inputs["Base Color"].links[0].from_node
    if pigment.type == "GROUP":
        pigment = pigment.inputs["Registered reflectance"].links[0].from_node
    normal = next(node for node in tree.nodes if node.type == "NORMAL_MAP"
                  and node.inputs["Color"].is_linked)
    relief = normal.inputs["Color"].links[0].from_node
    size = 192
    values = np.ones((size*3, size*4, 4), np.float32)
    normals = np.ones_like(values)
    axis = np.clip(((np.arange(size)+.5)/size-.04)/.92, 0, 1)
    across, t = axis[None,:]*2-1, axis[:,None]
    for i in range(12):
        outer = (i % 6)/5
        pigment_shift = .016*math.sin(1.6*i)
        ridge = np.cos(math.tau*((57+.47*i)*t - 7.2*abs(across)**1.13
                                + .19*np.sin(9*t+.42*i)))
        shaft = np.exp(-(across/(.026+.027*(1-t)))**2)
        # Only the outer web is edged with worn buff. A lighter distal shaft
        # and narrow opposing edge remain separately readable in silhouette.
        outer_edge = np.exp(-((across-.92)/(.13+.08*outer))**2)
        inner_edge = np.exp(-((across+.94)/.105)**2)
        margin = (.02+.24*outer_edge+.080*inner_edge)*(.18+.82*t)
        value = pigment_shift + .014*ridge + .041*shaft + margin
        base = np.array((.332,.323,.281)) + .014*outer
        row, col = divmod(i,4)
        slot = np.s_[row*size:(row+1)*size,col*size:(col+1)*size,:3]
        values[slot] = np.clip(base + value[...,None]*np.array((1.,.99,.91)),0,1)
        dy, dx = np.gradient(.005*ridge+.029*shaft, 42/size, 7/size)
        n = np.stack((-dx,-dy,np.ones_like(dx)),axis=-1)
        normals[slot] = .5+.5*n/np.linalg.norm(n,axis=-1,keepdims=True)
    pigment.image = packed_atlas("Rectrix vane reflectance", values, pigment.image)
    relief.image = packed_atlas("Rectrix barb and rachis normals", normals, relief.image)
    return finish


def shape_rectrix_deck(tail, wing):
    """Form a shallow overlapping fan with a shaft-following UV on every web."""
    xyz, uv = _samples(tail.data)
    delta = np.zeros_like(xyz)
    guide_lookup = {g["key"]: g for g in layout()[1] if g["tract"] == "R"}
    for g, ids, grid, _, stations, _, _, side, _ in _feather_grids(tail, xyz, uv, guide_lookup):
        s = stations[:, None]
        across = TRANSVERSE[None, :]
        outer = g["i"] / 5
        # Keep the quill and the coverts' sliding root registration in place.
        free = np.clip((s - .22) / .72, 0, 1)
        free = free * free * (3 - 2 * free)
        cap = np.maximum(0, np.sin(math.pi * s)) ** .56
        local = np.zeros_like(grid)
        local[:, :, 1] = side * free * (2.0 * outer ** 1.17 + .22 * math.sin(1.75 * g["i"] + side))
        crown = .99 - 2.5 * outer ** 1.25
        curl = .48 * (1 - abs(across) ** 1.64) + across * side * (.25 + .18 * outer)
        local[:, :, 2] = free * (crown + cap * curl + .16 * np.sin(4.2 * s + .87 * g["i"]))
        delta[ids] = local.reshape(-1, 3) * .001
        tile = (0 if side < 0 else 6) + g["i"]
        # The lateral margin faces the exterior on both halves of the fan.
        u = (tile%4 + .04 + .46*(1 + across*side))/4
        v = (tile//4 + .04 + .92*s)/3
        uv[ids, 0] = np.broadcast_to(u, grid.shape[:2]).ravel()
        uv[ids, 1] = np.broadcast_to(v, grid.shape[:2]).ravel()
    tail.data.vertices.foreach_set("co", (xyz + delta).ravel())
    loop_vertices = np.empty(len(tail.data.loops), dtype=np.int32)
    tail.data.loops.foreach_get("vertex_index", loop_vertices)
    tail.data.uv_layers.active.data.foreach_set("uv", uv[loop_vertices].ravel())
    tail.data.materials.clear()
    tail.data.materials.append(rectrix_finish(wing))
    tail.data.update()


def install_tail_junction(scene, rig, portable=False):
    """Fit the continuous rump skin and install upper and under coverts."""
    if all(name in scene.objects for name in NAMES):
        return tuple(scene.objects[name] for name in NAMES)
    folded = scene.objects.get(MESH_NAMES[2])
    if folded:
        shape_rectrix_deck(scene.objects["Rectrices"], folded)
    shell = scene.objects["Continuous contour surface"]
    fit_skin(shell)
    rump = Rump()
    guides = tuple(coverts())
    material = pigment(shell.data.materials[0], rump, guides)
    collection = bpy.data.collections.new(COLLECTION)
    scene.collection.children.link(collection)
    batches = (Batch(), Batch())
    vane_count, barb_count = [0, 0], [0, 0]
    for index, guide in enumerate(guides):
        tract = int(guide.side < 0)
        barb_count[tract] += add_covert(batches[tract], rump, guide, index, portable)
        vane_count[tract] += 1
    objects = tuple(batch.finish(name, collection, [material], rig) for batch, name in zip(batches, NAMES))
    for obj, vanes, barbs in zip(objects, vane_count, barb_count):
        obj["Individual vanes"] = vanes
        obj["Feather edge filaments"] = barbs
        obj["Registration"] = "Aft contour shell → Tail → matching rectrix on individual distal tips"
        obj["Species reference"] = SPECIES
    return objects
