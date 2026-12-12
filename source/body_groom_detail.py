"""Rooted contour feather vanes and visible barb geometry on the ventral tracts.

The closed distal vane overlaps its neighbors. Open barbs at selected proximal
edges emerge between those vanes. All positions use the existing shell and UV
atlas, with the shell's cervical weights evaluated under each strand sample.
"""

from dataclasses import dataclass
import math
import random

import bpy
import numpy as np

from anatomy import body_weights, surface, surface_normal
from morphology import smooth, uv_at
from scene_tools import Batch


COLLECTION = "02 | Ventral contour plumage"
VANE_ROWS = (0.11, 0.23, 0.37, 0.51, 0.64, 0.75, 0.84, 0.91, 0.965)
FILAMENT_ROWS = (0.0, 0.33, 0.67, 1.0)
TRACT_BANDS = (
    (205, 0.91), (235, 1.06), (267, 1.18), (300, 1.29), (333, 1.39),
    (366, 1.43), (399, 1.50), (432, 1.52), (466, 1.56), (499, 1.60),
    (532, 1.57), (565, 1.46), (598, 1.32), (625, 1.23),
)


def blur_axis(pixels, radius, axis):
    padding = [(0, 0)] * pixels.ndim
    padding[axis] = (radius + 1, radius)
    sums = np.pad(pixels, padding, mode="edge").cumsum(axis=axis, dtype=np.float32)
    leading = [slice(None)] * pixels.ndim
    trailing = leading.copy()
    width = 2 * radius + 1
    leading[axis] = slice(width, None)
    trailing[axis] = slice(None, -width)
    return (sums[tuple(leading)] - sums[tuple(trailing)]) / width


def packed_atlas(name, pixels, source):
    height, width, _ = pixels.shape
    image = bpy.data.images.new(name, width, height, alpha=False)
    image.colorspace_settings.name = source.colorspace_settings.name
    image.pixels.foreach_set(np.ascontiguousarray(pixels).ravel())
    image.file_format = "PNG"
    image.pack()
    return image


def contour_atlases(material):
    """Retain the ocular and dorsal maps and reduce etched ventral detail."""
    texture = next(n for n in material.node_tree.nodes if n.type == "TEX_IMAGE" and n.image)
    source = texture.image
    width, height = source.size
    pixels = np.empty((height, width, 4), np.float32)
    source.pixels.foreach_get(pixels.ravel())
    low_pass = blur_axis(blur_axis(pixels, 7, 1), 6, 0)

    def falloff(first, last, position):
        t = np.clip((position - first) / (last - first), 0, 1)
        return t * t * (3 - 2 * t)

    azimuth = np.abs((np.arange(width, dtype=np.float32) + 0.5) / width - 0.5)
    image_row = 702 - 682 * (np.arange(height, dtype=np.float32) + 0.5) / height
    ventral = 1 - falloff(0.16, 0.30, azimuth)
    bands = falloff(171, 243, image_row) * (1 - falloff(646, 701, image_row))
    mask = 0.38 * bands[:, None, None] * ventral[None, :, None]
    softened = packed_atlas("Contour plumage | softened ventral tracts", pixels + mask * (low_pass - pixels), source)
    colour = blur_axis(blur_axis(low_pass, 8, 1), 7, 0)[::8, ::8].copy()
    tone = packed_atlas("Ventral feather | guide-root pigment", colour, source)
    return texture, softened, tone


@dataclass
class Guide:
    py: float
    theta: float
    length: float
    half_width: float
    flow: float
    lift: float
    camber: float
    roll: float
    uneven_edge: float
    colour_offset: float
    vertical_scale: float
    angular_scale: float
    angular_skew: float

    def sample(self, shaft, vane_offset, raised=0.0, spread=0.0):
        outline = max(0.0, math.sin(math.pi * shaft**0.79))
        width = self.half_width * outline**0.64
        edge = min(abs(vane_offset), 1.28)
        lateral = self.flow * shaft**1.32 + vane_offset * width + spread
        # The two vane halves end at slightly different points around the rachis.
        # The shared contour keeps each barb seated even on the oversized lofts.
        rounding = 0.15 * (1.0 - edge**2) + self.uneven_edge * vane_offset * outline
        shaft_travel = self.length * shaft + rounding * smooth(0.58, 1.0, shaft)
        theta = self.theta + lateral * self.angular_scale
        py = self.py + shaft_travel * self.vertical_scale + lateral * self.angular_skew
        p = surface(py, theta)
        n = surface_normal(py, theta)
        base = -0.49 + 0.58 * smooth(0.24, 0.64, shaft)
        distal = 0.81 * self.lift * smooth(0.31, 0.97, shaft)
        arch = 0.78 * self.camber * (1.0 - 0.85 * edge**2) * outline
        feather_roll = self.roll * vane_offset * outline * smooth(0.32, 0.96, shaft)
        edge_sink = 0.39 * edge**2.3 * outline
        height = base + distal + arch + feather_roll - edge_sink
        root_colour = self.py + self.length * self.vertical_scale * 0.34 + self.colour_offset
        colour_y = 0.23 * root_colour + 0.77 * py
        colour_theta = 0.19 * self.theta + 0.81 * theta
        return p + n * (height + raised), n, body_weights(p), uv_at(colour_y, colour_theta)


def ventral_guides():
    """Jitter evenly spaced transverse rows in physical tract coordinates."""
    placement = random.Random(78176)
    for row, (py, extent) in enumerate(TRACT_BANDS):
        transverse_speed = (surface(py, math.pi + 0.01) - surface(py, math.pi - 0.01)).length / 0.02
        count = max(5, round(2 * extent * transverse_speed / 3.06))
        for i in range(count):
            fraction = (i + (0.38 if row % 2 else 0.62) + placement.uniform(-0.24, 0.24)) / count
            angle = (fraction * 2 - 1) * extent
            # Drop some edge feathers so the planted layer fades into the base groom.
            if abs(angle) / extent > 0.83 and placement.random() < 0.29:
                continue
            place_y = py + placement.uniform(-8.1, 8.1)
            theta = math.pi + angle
            vertical = (surface(place_y + 0.4, theta) - surface(place_y - 0.4, theta)) / 0.8
            angular = (surface(place_y, theta + 0.009) - surface(place_y, theta - 0.009)) / 0.018
            along = vertical.normalized()
            skew = angular.dot(along)
            across = (angular - skew * along).length
            belly = smooth(240, 539, place_y)
            plume = smooth(430, 610, place_y)
            flank = smooth(0.35, 1.45, abs(angle))
            lower_chest = smooth(365, 509, place_y)
            yield Guide(
                place_y, theta,
                (4.9 + 3.3 * belly + 0.43 * flank) * placement.uniform(0.80, 1.12),
                (1.37 + 0.87 * belly + 0.18 * flank) * placement.uniform(0.81, 1.17),
                angle * (0.45 + 0.67 * belly) + placement.uniform(-0.79, 0.79),
                (0.12 + 0.39 * lower_chest + 0.35 * plume + 0.11 * flank) * placement.uniform(0.77, 1.25),
                (0.12 + 0.17 * lower_chest + 0.14 * belly + 0.09 * plume) * placement.uniform(0.76, 1.23),
                placement.uniform(-0.18, 0.18) * (0.60 + 0.40 * plume),
                placement.uniform(-0.35, 0.35), placement.uniform(-3.5, 3.5),
                1 / vertical.length, 1 / across, -skew / (across * vertical.length),
            )


def vane(batch, guide, portable):
    """An intact cambered vane with pointed end fans and softened side edges."""
    rows = []
    span_positions = (-1., -0.70, -0.34, 0., 0.34, 0.70, 1.) if portable else (
        -1., -0.74, -0.40, 0., 0.40, 0.74, 1.,
    )
    for shaft in VANE_ROWS:
        row = []
        for across in span_positions:
            p, _, weight, uv = guide.sample(shaft, across)
            row.append(batch.v(p, weight, uv))
        rows.append(row)
    batch.grid(rows, reverse=True)
    p, _, weight, uv = guide.sample(0., 0.)
    root = batch.v(p, weight, uv)
    p, _, weight, uv = guide.sample(1., 0.)
    tip = batch.v(p, weight, uv)
    for left, right in zip(rows[0], rows[0][1:]):
        batch.face(root, left, right)
    for left, right in zip(rows[-1], rows[-1][1:]):
        batch.face(left, tip, right)


def filament(batch, samples, width, portable):
    """Taper a flattened tube, or a tracked two-face cross-section for WebGL."""
    rows = []
    for i, (p, n, weight, uv) in enumerate(samples):
        d = (samples[min(i + 1, len(samples) - 1)][0] - samples[max(0, i - 1)][0]).normalized()
        cross = n.cross(d).normalized()
        top = d.cross(cross).normalized()
        radius = width * (1 - 0.91 * FILAMENT_ROWS[i])
        if portable:
            offsets = (-cross, 0.61 * top, cross)
        else:
            offsets = (cross, 0.74 * top, -cross, -0.62 * top)
        rows.append([batch.v(p + axis * radius, weight, uv) for axis in offsets])
    if portable:
        batch.grid(rows, reverse=True)
    else:
        for row, next_row in zip(rows, rows[1:]):
            for segment in range(4):
                adjacent = (segment + 1) % 4
                batch.face(row[segment], row[adjacent], next_row[adjacent], next_row[segment])


def barbs(batch, guide, rng, portable, covered):
    feather_edge = smooth(320, 548, guide.py)
    count = (4 if portable else 8) + round(3 * feather_edge)
    tips = 0
    loose_branches = 0
    for side in ((-1, 1) if covered else ()):
        side_count = count + rng.choice((-1, 0, 1))
        for i in range(side_count):
            shaft = 0.43 + 0.46 * (i + rng.uniform(0.12, 0.85)) / side_count
            reach = min(0.997 - shaft, rng.uniform(0.038, 0.098))
            edge = rng.uniform(0.69, 0.85)
            split = rng.uniform(0.15, 0.39)
            curl = rng.uniform(0.10, 0.32) * (0.64 + 0.36 * feather_edge)
            width = rng.uniform(0.019, 0.039)
            points = [
                guide.sample(
                    shaft + reach * q,
                    side * (edge + split * q**1.14),
                    -0.026 + curl * q**1.68,
                )
                for q in FILAMENT_ROWS
            ]
            filament(batch, points, width, portable)
            tips += 1
    belly = smooth(315, 568, guide.py)
    for i in range((2 if portable else 3) + round(3 * belly)):
        side = -1 if i % 2 else 1
        origin = rng.uniform(0.23, 0.58)
        reach = rng.uniform(0.25, min(0.53, 0.98 - origin))
        extent = side * rng.uniform(0.70, 1.15)
        outward = side * (0.33 + guide.half_width * (0.27 + 0.30 * belly))
        outward *= rng.uniform(0.51, 1.28)
        turn = rng.uniform(-0.48, 0.41)
        height = (0.17 + 0.78 * belly) * rng.uniform(0.47, 1.30)

        def fringe(q):
            return (
                origin + reach * q,
                extent * q + turn * math.sin(math.pi * q),
                -0.24 + height * q**1.44,
                outward * q**1.81,
            )

        filament(
            batch, [guide.sample(*fringe(q)) for q in FILAMENT_ROWS],
            rng.uniform(0.017, 0.036), portable,
        )
        loose_branches += 1
        if not portable:
            for q in FILAMENT_ROWS[1:3]:
                shaft, lateral, raised, spread = fringe(q)
                samples = [
                    guide.sample(
                        shaft + 0.137 * s, lateral + side * 0.26 * s,
                        raised + 0.33 * s**1.72, spread + side * 0.24 * s,
                    )
                    for s in FILAMENT_ROWS
                ]
                filament(batch, samples, rng.uniform(0.014, 0.030), portable)
                loose_branches += 1
    return tips, loose_branches


def split_tips(batch, guide, rng, portable):
    """Form fine, curved forks at individual feathers' visible distal ends."""
    soft = smooth(310, 553, guide.py)
    if rng.random() > 0.79 * soft:
        return 0
    siblings = (2 if portable else 4) + round((3 if portable else 5) * soft)
    spread = rng.uniform(0.34, 0.96) * (0.24 + 0.44 * soft)
    curl = rng.uniform(0.13, 0.46) * (0.56 + 0.44 * soft)
    built = 0
    for side in (-1, 1):
        for j in range(siblings):
            station = (j + rng.uniform(0.18, 0.84)) / siblings
            start = 0.79 + 0.13 * station
            reach = rng.uniform(0.15, 0.38) * (1.0 - 0.34 * station)
            length = min(0.996 - start, reach)
            fan = side * spread * (1.0 - 0.45 * station) * rng.uniform(0.70, 1.38)
            rise = curl * rng.uniform(0.66, 1.53) * (0.83 + 0.17 * station)
            fray = rng.uniform(-0.10, 0.20) * side

            def path(q):
                return (
                    start + length * q,
                    side * (0.31 + 0.25 * q**1.2),
                    rise * (1.15 * q**1.7 - 0.15 * q**4),
                    fan * q**1.4 + fray * math.sin(q * math.pi),
                )

            filament(batch, [guide.sample(*path(q)) for q in FILAMENT_ROWS],
                     rng.uniform(0.017, 0.034), portable)
            built += 1
    return built


def install_body_groom(scene, rig, portable=False):
    """Link the ventral plumage to the native or GLB-ready character scene."""
    existing = scene.collection.children.get(COLLECTION)
    if existing is not None:
        return [obj for obj in existing.objects if obj.parent == rig]

    shell = scene.objects["Continuous contour surface"]
    body_material = shell.data.materials[0]
    detail_texture, shell_atlas, guide_atlas = contour_atlases(body_material)
    tree = body_material.node_tree
    diffuse_links = [
        link.to_socket for link in detail_texture.outputs["Color"].links
        if link.to_node.type != "BUMP"
    ]
    colour_texture = tree.nodes.new("ShaderNodeTexImage")
    colour_texture.image = shell_atlas
    colour_texture.label = "Registered contour pigment"
    for target in diffuse_links:
        tree.links.new(colour_texture.outputs["Color"], target)
    groom_material = body_material.copy()
    groom_material.node_tree.nodes[colour_texture.name].image = guide_atlas
    groom_material.name = "Ventral feather keratin | registered contour colour"
    shader = groom_material.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Roughness"].default_value = 0.79
    shader.inputs["Specular IOR Level"].default_value = 0.10
    # Filament cross-sections provide normals at this scale. The shell's image
    # still provides coloration, including the orange-to-grey tract boundary.
    for link in list(shader.inputs["Normal"].links):
        groom_material.node_tree.links.remove(link)

    collection = bpy.data.collections.new(COLLECTION)
    scene.collection.children.link(collection)
    vanes = Batch()
    fibers = Batch()
    guide_count = vane_count = solid_count = open_count = split_count = 0
    for index, guide in enumerate(ventral_guides()):
        guide_count += 1
        rng = random.Random(50121 + 167 * index)
        # Most guides form a continuous cambered vane with a subtly open rim.
        # A few in the lower tracts are loose downy tufts between those vanes.
        flank_belly = smooth(342, 567, guide.py)
        coverage = (0.82 if portable else 0.88) - 0.06 * flank_belly
        covered = rng.random() < coverage
        if covered:
            vane(vanes, guide, portable)
            vane_count += 1
        pennaceous, plumulaceous = barbs(fibers, guide, rng, portable, covered)
        solid_count += pennaceous
        open_count += plumulaceous
        if covered:
            split_count += split_tips(fibers, guide, rng, portable)

    vane_material = body_material.copy()
    vane_material.name = "Contour vane | soft ventral edges"
    vane_shader = vane_material.node_tree.nodes.get("Principled BSDF")
    vane_shader.inputs["Roughness"].default_value = 0.84
    vane_shader.inputs["Specular IOR Level"].default_value = 0.12
    for bump in vane_material.node_tree.nodes:
        if bump.type == "BUMP":
            bump.inputs["Strength"].default_value *= 0.52
    vane_obj = vanes.finish("Ventral contour | overlapping vanes", collection, [vane_material], rig)
    strand_obj = fibers.finish("Ventral contour | barbs and loose fringes", collection, [groom_material], rig)
    vane_obj["Contour vanes"] = vane_count
    vane_obj["Structure"] = "Rounded cambered vanes with curved tips and softened feather rims."
    strand_obj["Feather guides"] = guide_count
    strand_obj["Pennaceous barbs"] = solid_count
    strand_obj["Loose barbs and barbules"] = open_count
    strand_obj["Split distal barbs"] = split_count
    strand_obj["Groom filaments"] = solid_count + open_count + split_count
    strand_obj["Morphology"] = "Surface-following contour feather barbs with intermittent exposed loose bases."
    return [vane_obj, strand_obj]
