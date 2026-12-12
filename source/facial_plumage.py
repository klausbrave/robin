"""Short pennaceous head feathers laid against the European robin's cranial contours."""

import math
import random

import bpy

from anatomy import body_weights, surface, surface_normal
from eye_detail import eye
from morphology import smooth, uv_at
from scene_tools import Batch, V, material

EYES = tuple(eye(side) for side in (-1, 1))


def cheek_coordinates(p):
    center, normal, horizontal, up = EYES[int(p.y > 0)]
    offset = p - center
    x, y = offset.dot(horizontal), offset.dot(up)
    # Feather tracts reach farther behind the eye than forward over the narrow lores.
    radius = math.hypot(x / (19.0 if x > 0 else 10.3), (y + 0.8) / (10.9 if y < 0 else 9.5))
    extent = (1 - smooth(0.64, 1.24, radius)) * smooth(-12.0, -4.0, offset.dot(normal))
    return extent, x, y, horizontal, up


# Local tangent angles in degrees sampled from the reference at 3 mm intervals.
# Columns run caudally from x=-3 mm. Rows run from y=-9 mm toward the crown.
# The orbital keep-out is handled separately when each vane is laid down.
CHEEK_TANGENTS = (
    (-80, -67, -48, -22, -41, -51, -41),
    (-75, -66, -49, -40, -39, -19, -39),
    (-64, -69, -12, -10, -17, -19, -3),
    (6, 8, 26, 1, -1, -1, 1),
    (43, 34, 17, 21, 23, 19, 15),
    (43, 32, 27, 29, 24, 24, 15),
)


def cheek_slope(x, y):
    # The orange mask streams around the lower orbital rim. The grey
    # auriculars turn back and up beneath the descending edge of the crown.
    grey = smooth(0.0, 5.5, x) * smooth(-2.5, 2.8, y + 0.24*x)
    analytic = -0.44 + 0.94 * grey + 0.21*smooth(-3.3, 1.4, y)
    col = min(6., max(0., (x+3.)/3.))
    row = min(5., max(0., (y+9.)/3.))
    i, j = min(5, int(col)), min(4, int(row))
    u, v = smooth(0., 1., col-i), smooth(0., 1., row-j)
    lower = (1.-u)*CHEEK_TANGENTS[j][i] + u*CHEEK_TANGENTS[j][i+1]
    upper = (1.-u)*CHEEK_TANGENTS[j+1][i] + u*CHEEK_TANGENTS[j+1][i+1]
    observed = math.radians((1.-v)*lower + v*upper)
    # Near the orbital rim a photograph measures the lid boundary as well as
    # feather growth. Let the curved orbital guide dominate that small area.
    confidence = .78*smooth(2.9, 5.4, math.hypot(x, y))
    return math.tan((1.-confidence)*math.atan(analytic) + confidence*observed)


def clear(p):
    # The globe, accessible membrane, lids and orbital margin all lie inside this sphere.
    if any((p - e[0]).length < 3.25 for e in EYES):
        return False
    # Elliptical exclusion around the bill base, including when the mandible opens.
    return p.x > -32.0 or (p.y / 5.0) ** 2 + ((p.z - 77.0) / 2.80) ** 2 > 1.0


def guide_sites(portable):
    rng = random.Random(14290)
    occupied = {}
    spacing = 1.19 if portable else 1.05
    for _ in range(18500):
        py = rng.uniform(22.5, 344.0)
        t = rng.uniform(-math.pi, math.pi)
        p = surface(py, t)
        z = p.z
        # Lower lores and throat meet the independently groomed ventral tract.
        front = smooth(-0.5, -0.98, math.cos(t))
        dorsal = smooth(0.25, 0.91, math.cos(t))
        # Follow the curved dorsal tract down the back of the neck. Restrict its
        # lowermost part to the midline, clear of both folded scapular covers.
        cutoff = 70.2 + 8.3 * front - 11.0 * dorsal
        if p.z < 65 and abs(p.y) > 12.4:
            continue
        if z < cutoff or not clear(p) or rng.random() > smooth(cutoff, cutoff + 2.6, z):
            continue
        cell = tuple(math.floor(c / spacing) for c in p)
        if any(
            (p - q).length_squared < spacing**2
            for x in (-1, 0, 1)
            for y in (-1, 0, 1)
            for zoff in (-1, 0, 1)
            for q in occupied.get((cell[0] + x, cell[1] + y, cell[2] + zoff), ())
        ):
            continue
        occupied.setdefault(cell, []).append(p)
        yield py, t, p


def make_guides(portable):
    rng = random.Random(8801)
    result = []
    for py, t, p in guide_sites(portable):
        n = surface_normal(py, t)
        lat = 1 if p.y > 0 else -1
        ocular, on, oh, ou = EYES[1 if lat > 0 else 0]
        rel = p - ocular
        # Forehead fairs caudally across the crown; auriculars fan around the orbit.
        flow = V(
            (
                1.18,
                lat
                * (
                    0.21
                    + 0.50 * smooth(-0.45, -0.99, n.x)
                    + 0.15 * math.sin(0.20 * p.z + 0.15 * p.x)
                ),
                -0.19 - 0.47 * smooth(83.0, 73.4, p.z),
            )
        )
        if rel.length < 10.0:
            radial = oh * rel.dot(oh) + ou * rel.dot(ou)
            radial.normalize()
            vicinity = 1 - smooth(3.1, 10.0, rel.length)
            if p.x < ocular.x - 0.9:
                # Short lores fan upwards/downwards beside the commissure.
                flow += radial * (0.92 * vicinity)
            else:
                flow += radial * (0.72 * vicinity)
        if n.x < -0.75:
            flow.z += 0.67 if p.z > 80.0 else -0.56
        cheek, x, y, horizontal, up = cheek_coordinates(p)
        if cheek:
            flow = flow.lerp(horizontal + up*cheek_slope(x, y), cheek * 0.81)
        flow += V(
            (
                rng.uniform(-0.09, 0.09),
                rng.uniform(-0.16, 0.16),
                rng.uniform(-0.14, 0.14),
            )
        )
        d = (flow - n * flow.dot(n)).normalized()
        w = n.cross(d).normalized()
        if w.length < 0.5:
            continue
        du = (surface(py, t + 0.007) - surface(py, t - 0.007)) / 0.014
        dv = (surface(py + 0.28, t) - surface(py - 0.28, t)) / 0.56
        a, b, c = du.dot(du), du.dot(dv), dv.dot(dv)
        den = a * c - b * b
        if den < 0.00001:
            continue

        def param(v):
            h, k = du.dot(v), dv.dot(v)
            return ((a * k - b * h) / den, (c * h - b * k) / den)

        near = smooth(3.0, 8.0, rel.length)
        tract = smooth(-17, 16, p.x) * smooth(0.1, 0.85, n.z)
        length = rng.uniform(3.05, 4.78) * (0.48 + 0.52 * near) * (1 + 0.37 * tract)
        width = rng.uniform(0.46, 0.81) * (0.56 + 0.44 * near) * (1 + 0.24 * tract)
        if n.z > 0.55:
            length *= 1.16
        lift = rng.uniform(0.23, 0.35) * (0.62 + 0.38 * near) * (1 + 0.20 * tract)
        # These overlapping proximal webs form the undercoat beneath the
        # smaller relief feathers. Only occasional distal ends break through.
        width *= 1.0 - 0.40 * cheek
        length *= 1.0 - 0.25 * cheek
        lift *= 1.0 - 0.46 * cheek
        dp, wp = param(d), param(w)

        def location(
            s,
            u,
            raised,
            py=py,
            t=t,
            length=length,
            dp=dp,
            wp=wp,
            width=width,
            lift=lift,
        ):
            y = max(20.5, min(420.0, py + dp[0] * length * s + wp[0] * width * u))
            phi = t + dp[1] * length * s + wp[1] * width * u
            height = (
                -0.19
                + lift * smooth(0.06, 0.86, s)
                + 0.078 * (1 - u * u) * math.sin(math.pi * s)
                + raised
            )
            return surface(y, phi) + surface_normal(y, phi) * height, uv_at(y, phi)

        if not all(
            clear(location(s, u, 0.0)[0])
            for s in (0.15, 0.43, 0.72, 0.90, 1)
            for u in (-0.77, 0, 0.77)
        ):
            continue
        result.append((location, rng.randrange(100000)))
    return result


def layered_material():
    """Registered albedo multiplied by a subtle self-shadow across each vane."""
    base = bpy.data.objects["Continuous contour surface"].data.materials[0]
    source = next(
        node.image
        for node in base.node_tree.nodes
        if node.type == "TEX_IMAGE" and node.image
    )
    mat = material(
        "Cranial contour | layered pennaceous vanes",
        (0.24, 0.15, 0.08),
        0.76,
        1.55,
        sheen=0.022,
    )
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = source
    color = nodes.new("ShaderNodeVertexColor")
    color.layer_name = "Vane shading"
    multiply = nodes.new("ShaderNodeMix")
    multiply.data_type = "RGBA"
    multiply.blend_type = "MULTIPLY"
    multiply.inputs[0].default_value = 1.0
    links.new(texture.outputs["Color"], multiply.inputs[6])
    links.new(color.outputs["Color"], multiply.inputs[7])
    shader = nodes.get("Principled BSDF")
    shader.inputs["Specular IOR Level"].default_value = 0.17
    links.new(multiply.outputs[2], shader.inputs["Base Color"])
    return mat


def build(rig, collection, portable=False):
    """Build the skinned crown, auricular and dorsal neck tract, in millimetres."""
    guides = make_guides(portable)
    batch = Batch()
    shading = []
    feathers = 0
    lobes = 0
    for loc, seed in guides:
        rng = random.Random(seed)
        # A common curved distal margin breaks into several fused barb groups.
        # Keeping them connected eliminates freestanding strand highlights at camera distance.
        steps = 10 if portable else 14
        cols = [-1 + 2 * j / steps for j in range(steps + 1)]
        asym = rng.uniform(-0.12, 0.12)
        tint = rng.uniform(0.91, 1.04)
        roll = rng.uniform(-0.052, 0.052)
        ends = [
            min(
                1.0,
                0.99
                - 0.32 * abs(v) ** 1.62
                + asym * v
                - (rng.uniform(0.032, 0.085) if j % 2 else rng.uniform(0.0, 0.018)),
            )
            for j, v in enumerate(cols)
        ]
        rows = []
        for s, w in [
            (0.0, 0.17),
            (0.21, 0.68),
            (0.46, 0.96),
            (0.68, 1.0),
            (0.86, 0.74),
            (1.0, 0.51),
        ]:
            row = []
            for j, v in enumerate(cols):
                f = s * ends[j]
                offset = v * w + asym * 0.30 * math.sin(math.pi * s)
                relief = (0.052 * (1 - v * v) + roll * v) * math.sin(math.pi * s)
                q, uv = loc(f, offset, relief)
                value = tint * (
                    0.77
                    + 0.22 * smooth(0.18, 0.81, s)
                    - 0.092 * abs(v) ** 1.6
                    + 0.045 * v * math.sin(s * math.pi)
                )
                row.append((q, uv, value))
            rows.append(row)
        # A turned-under lip gives the free margin an occlusion cue smaller than a barb bundle.
        last = []
        for j, v in enumerate(cols):
            q, uv = loc(ends[j] - 0.017, v * 0.51, -0.035)
            last.append((q, uv, tint * (0.73 + 0.09 * (1 - abs(v)))))
        rows.append(last)
        if not all(clear(q) for row in rows for q, uv, value in row):
            continue
        grid = []
        for row in rows:
            grid.append([batch.v(q, body_weights(q), uv) for q, uv, value in row])
            shading.extend(value for _, _, value in row)
        batch.grid(grid, reverse=True)
        feathers += 1
        lobes += steps // 2
    ob = batch.finish(
        "Facial plumage | crown, cheek and lores", collection, [layered_material()], rig
    )
    attribute = ob.data.color_attributes.new(
        name="Vane shading", type="BYTE_COLOR", domain="POINT"
    )
    import numpy as np

    rgb = np.ones((len(shading), 4), dtype=np.float32)
    rgb[:, :3] = np.asarray(shading, dtype=np.float32)[:, None]
    attribute.data.foreach_set("color", rgb.ravel())
    ob.data.color_attributes.active_color = attribute
    ob["Contour feathers"] = feathers
    ob["Fused distal barb groups"] = lobes
    ob["Free distal barbs"] = 0
    ob["Eye exclusion radius (mm)"] = 3.25
    return ob
