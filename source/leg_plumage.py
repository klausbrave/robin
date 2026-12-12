"""Overlap the lower belly coat with the articulated feathered tibial roots."""

from dataclasses import dataclass
import math
import random

import bpy
import numpy as np

from anatomy import legs
from feathers import name_side
from leg_skin import FORWARD, fillet, local_weights
from morphology import MM, OX, OY, place, profile, smooth, theta_at, uv_at
from scene_tools import Batch, material


NAME = "Leg plumage | feathered shank roots"
BODY = "Continuous contour surface"
ADULT_REFERENCE = "https://www.nhm.ac.uk/discover/robin-erithacus-rubecula.html"
FLIGHT_REFERENCE = "https://www.birdforum.net/gallery/robin-at-take-off.257013/"
LENGTH_ROWS = (0.0, .13, .29, .47, .64, .78, .88, .96, 1.0)
SPAN = (-1.0, -.69, -.29, .0, .31, .74, 1.0)
TILE = 42
TILE_COLUMNS = 8


def intersects_coat(point):
    """Evaluate the lateral surface of the authored torso in bind space."""
    py = OY - point.z / MM
    px = point.x / MM + OX
    front, back, _ = profile(py)
    if not front <= px <= back or py > 702:
        return False
    side = -1 if point.y < 0 else 1
    lateral = place(py, theta_at(px, py, side))[1]
    return abs(point.y) < abs(lateral)


def root_colour(body, point, side):
    px = point.x / MM + OX
    py = min(681.0, max(589.0, OY - point.z / MM))
    front, back, _ = profile(py)
    theta = theta_at(min(back - .15, max(front + .15, px)), py, side)
    u, v = uv_at(py, theta)
    sy, sx = body.shape[:2]
    x = min(sx - 5, max(4, round(u * (sx - 1))))
    y = min(sy - 5, max(4, round(v * (sy - 1))))
    return np.median(body[y-4:y+5, x-4:x+5, :3], axis=(0, 1))


@dataclass
class Blade:
    root: float
    tip: float
    around: float
    sweep: float
    half_width: float
    loft: float
    lip: float
    body_fan: bool


class Shank:
    def __init__(self, side):
        self.side = side
        self.suffix = name_side(side)
        knee, self.hock, foot = legs(side)
        self.upper = (self.hock - knee).length
        self.lower = (foot - self.hock).length
        self.tibial = (self.hock - knee).normalized()
        self.tarsal = (foot - self.hock).normalized()

    def support(self, s, theta):
        center, down = fillet(s, self.hock, self.tibial, self.tarsal)
        front = (FORWARD - down * FORWARD.dot(down)).normalized()
        lateral = down.cross(front).normalized()
        fore, across = math.cos(theta), math.sin(theta)
        radial = front * fore + lateral * across
        tangent = -front * across + lateral * fore
        radius = 1.03 + 1.02 * (1 - smooth(-self.upper, -4.3, s)) ** 1.26
        lower_mix = smooth(-2.3, 2.6, s)
        radius += (0.99 - radius) * lower_mix
        joint = .12 * math.exp(-((s + .31) / 1.63) ** 2)
        skin = center + front * (fore * (radius + joint))
        skin += lateral * (across * (radius * (.89 - .065 * lower_mix) + .63 * joint))
        return skin, radial, tangent, down

    def exit(self, theta):
        low, high = -self.upper + .2, .26
        for _ in range(14):
            mid = .5 * (low + high)
            skin, radial, _, _ = self.support(mid, theta)
            if intersects_coat(skin + radial * .31):
                low = mid
            else:
                high = mid
        return min(-.69, .5 * (low + high))

    def feather_weights(self, s, t, body_fan):
        skin = local_weights(s, self.lower, self.suffix)
        if isinstance(skin, str):
            skin = {skin: 1.0}
        blend = smooth(.04, .86, t) * (.91 if body_fan else 1.0)
        return {"Thorax": 1 - blend, **{bone: blend * value for bone, value in skin.items()}}


def placements(shank):
    rng = random.Random(71309 + shank.side * 247)
    layers = ((11, 3.12, .39, .70), (13, 2.29, .33, .50), (14, 1.42, .21, .37))
    for row, (count, stride, bulk, width) in enumerate(layers):
        for i in range(count):
            theta = math.tau * (i + (row * .37)) / count + rng.uniform(-.19, .19)
            rear = .5 - .5 * math.cos(theta)
            coat = shank.exit(theta)
            length = stride * rng.uniform(.72, 1.22)
            # The opposite side is shorter and lighter, with a broken medial edge.
            drift = rng.uniform(-.89, .34) + .23 * rear
            cap = -2.88 + .23 * math.cos(theta) + .22 * drift
            tip = min(cap, coat - .28 + (.18 + .13 * (row > 0)) * length + drift)
            root = tip - length
            yield Blade(root, tip, theta, rng.uniform(-.30, .36),
                        width * rng.uniform(.75, 1.34), bulk * rng.uniform(.66, 1.15),
                        rng.uniform(.041, .13), row == 0)


def texture_uv(index, t, across):
    t = (2 + (TILE - 4) * t) / TILE
    c = (2 + (TILE - 4) * (.5 + .5 * across)) / TILE
    return (index % TILE_COLUMNS + c, index // TILE_COLUMNS + t)


def paint_tiles(body, geometry):
    rows = math.ceil(len(geometry) / TILE_COLUMNS)
    rgba = np.ones((rows*TILE, TILE_COLUMNS*TILE, 4), dtype=np.float32)
    rgba[:, :, :3] = .37
    axis = np.clip((np.arange(TILE) + .5 - 2) / (TILE - 4), 0, 1)
    t = axis[:, None]
    c = 2 * axis[None, :] - 1
    rng = np.random.default_rng(651)
    for idx, (shank, blade) in enumerate(geometry):
        skin, radial, _, _ = shank.support(blade.root, blade.around)
        base = root_colour(body, skin + radial * blade.loft, shank.side)
        # This downward-facing tract shares the umber shadow of the belly.
        base *= rng.uniform(.33, .45) * np.array((1.06, 1.0, .86))
        vane = .011 * np.sin(math.tau * (10.7 * t - 1.77 * abs(c) ** 1.34) + idx * .87)
        across = -.019 * c * c + .013 * np.exp(-((c + .22) / .35) ** 2)
        worn = rng.uniform(.005, .039) * t ** 2.7
        tone = vane + across + worn - .017 * np.exp(-7*t) + rng.normal(0, .004, (TILE, TILE))
        x, y = idx % TILE_COLUMNS * TILE, idx // TILE_COLUMNS * TILE
        rgba[y:y+TILE, x:x+TILE, :3] = np.clip(base + tone[:, :, None], 0, 1)
    im = bpy.data.images.new("Leg plumage | individual belly pigments", rgba.shape[1], rgba.shape[0], alpha=False)
    im.pixels.foreach_set(rgba.ravel())
    im.update()
    im.file_format = "PNG"
    im.pack()
    finish = material("Leg plumage | soft belly and tibial feathers", (.24, .20, .15), .81, 1.51, sheen=.032)
    tree = finish.node_tree
    bsdf = tree.nodes.get("Principled BSDF")
    bsdf.inputs["Specular IOR Level"].default_value = .13
    tex = tree.nodes.new("ShaderNodeTexImage")
    tex.image = im
    tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return finish, rows


def belly_root(point, shank, radial, c, index):
    """Find a planted root on the flank above the shank exit."""
    result = point.copy()
    outer = max(0.0, radial.y * shank.side)
    result.z += 2.43 + 1.31 * outer + .38 * math.sin(index * 1.7)
    result.x += radial.x * (1.17 + .27 * math.sin(index)) + .32 * c
    py = OY - result.z / MM
    x = result.x / MM + OX
    fore, back, _ = profile(py)
    theta = theta_at(min(back - .1, max(fore + .1, x)), py, shank.side)
    lateral = abs(place(py, theta)[1])
    result.y = shank.side * min(abs(point.y) + 3.20 * outer, max(.2, lateral - .84))
    return result


def vane(batch, shank, blade, index, columns, portable):
    grid = []
    stem, n, tangent, _ = shank.support(blade.root, blade.around)
    roots = {c: belly_root(stem + n * .18 + tangent * (c * blade.half_width * .82), shank, n, c, index) for c in SPAN}
    for t in LENGTH_ROWS if portable else np.linspace(0, 1, 14):
        row = []
        rho = math.sin(math.pi * (.11 + .89 * t))
        width = blade.half_width * (.018 + .982 * rho ** .78)
        spread = blade.around + blade.sweep * t ** 1.25
        s = blade.root + (blade.tip - blade.root) * t
        for c in SPAN:
            skew = .28 * c * abs(c) * math.sin(math.pi * t) + .30 * c*c * smooth(.65, 1, t)
            point, radial, across, _ = shank.support(s - skew, spread)
            profile = (1 - t) ** 1.65 * blade.loft + blade.lip
            # The seeding point sits inside existing plumage. Where a leaf
            # emerges its basal loft disappears gradually toward a pointed tip.
            ramp = -.31 * (1 - smooth(.00, .33, t))
            camber = .11 * rho * (1 - .90*c*c)
            point += radial * (profile + ramp + camber - .11*c*c)
            point += across * (c * width * (.82 if c < 0 else 1.10))
            if blade.body_fan:
                point = roots[c].lerp(point, smooth(.14, .83, t))
            else:
                inset = 1 - smooth(.07, .56, t)
                point.z += 1.08 * inset
                point -= radial * (.54 * inset)
            point.y -= shank.side * (1.16 * (1 - smooth(.38, .93, t)))
            u, v = texture_uv(index, t, c)
            row.append(batch.v(point, shank.feather_weights(s, t, blade.body_fan), (u / TILE_COLUMNS, v / columns)))
        grid.append(row)
    batch.grid(grid, reverse=False)


def install_leg_plumage(scene, rig, portable=False):
    """Build a soft appendage rooted in the belly and following the existing leg bones."""
    existing = scene.objects.get(NAME)
    if existing is not None:
        return existing
    torso = scene.objects[BODY]
    mat = torso.data.materials[0]
    image = next(node.image for node in mat.node_tree.nodes if node.type == "TEX_IMAGE" and node.image.colorspace_settings.name == "sRGB")
    sx, sy = image.size
    rgba = np.empty((sy, sx, 4), dtype=np.float32)
    image.pixels.foreach_get(rgba.ravel())
    guides = tuple((shank, blade) for shank in (Shank(-1), Shank(1)) for blade in placements(shank))
    pigment, rows = paint_tiles(rgba, guides)
    batch = Batch()
    for index, (shank, guide) in enumerate(guides):
        vane(batch, shank, guide, index, rows, portable)
    obj = batch.finish(NAME, torso.users_collection[0], [pigment], rig)
    obj["Individual contour feathers"] = len(guides)
    obj["Adult perched reference"] = ADULT_REFERENCE
    obj["Extension reference"] = FLIGHT_REFERENCE
    obj["Skinning"] = "Roots follow the torso; feather tips match the continuous blended skin of the hock."
    return obj
