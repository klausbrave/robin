"""Overlapping body feathers, measured in millimetres on the rig's bind surface.

Swept barb groups branch from both sides of a narrow zipped vane. Their roots
share an edge with the vane; their distal lengths curve into separate tapered
tips. Soft undercuts remain visible when the albedo is removed.
"""

import itertools
from bisect import bisect_left
from collections import defaultdict
from math import cos, floor, pi, sin
from random import Random

import numpy as np
from contour_filaments import groom_finish, tangent_field
from eye_detail import eye
from facial_plumage import cheek_coordinates, cheek_slope, clear
from mathutils.bvhtree import BVHTree
from morphology import clamp, smooth
from scene_tools import Batch


class BindSurface:
    """Look up the shell's position, smooth normal, UV and actual rig weights."""

    def __init__(self, shell):
        mesh = shell.data
        mesh.calc_loop_triangles()
        self.points = [v.co * 1000 for v in mesh.vertices]
        self.normals = [v.normal.copy() for v in mesh.vertices]
        self.tris = [tuple(tri.vertices) for tri in mesh.loop_triangles]
        self.tree = BVHTree.FromPolygons(self.points, self.tris, all_triangles=True)
        loops = mesh.uv_layers.active.data
        self.uvs = [
            tuple(loops[i].uv.copy() for i in tri.loops) for tri in mesh.loop_triangles
        ]
        names = [g.name for g in shell.vertex_groups]
        self.weights = [
            {names[g.group]: g.weight for g in v.groups} for v in mesh.vertices
        ]
        self.weights_equal = []
        self.edges = []
        self.areas = []
        total = 0.0
        for i, j, k in self.tris:
            u = self.points[j] - self.points[i]
            v = self.points[k] - self.points[i]
            a, b, c = u.dot(u), u.dot(v), v.dot(v)
            det = a * c - b * b
            self.edges.append((u, v, a, b, c, 1 / det if det > 1e-14 else 0))
            self.weights_equal.append(
                self.weights[i] == self.weights[j] == self.weights[k]
            )
            total += u.cross(v).length * 0.5
            self.areas.append(total)

    def random_site(self, rng):
        tri = bisect_left(self.areas, rng.random() * self.areas[-1])
        i, j, k = self.tris[tri]
        u, v = rng.random(), rng.random()
        if u + v > 1:
            u, v = 1 - u, 1 - v
        p = self.points[i] * (1 - u - v) + self.points[j] * u + self.points[k] * v
        n = self.normals[i] * (1 - u - v) + self.normals[j] * u + self.normals[k] * v
        return p, n.normalized()

    def hit(self, guess):
        p, _, tri, _ = self.tree.find_nearest(guess)
        i, j, k = self.tris[tri]
        u, v, a, b, c, inv = self.edges[tri]
        r = p - self.points[i]
        h, l = r.dot(u), r.dot(v)
        wb = clamp((c * h - b * l) * inv)
        wc = clamp((a * l - b * h) * inv, 0, 1 - wb)
        wa = 1 - wb - wc
        n = (
            wa * self.normals[i] + wb * self.normals[j] + wc * self.normals[k]
        ).normalized()
        uv0, uv1, uv2 = self.uvs[tri]
        uv = (
            wa * uv0.x + wb * uv1.x + wc * uv2.x,
            wa * uv0.y + wb * uv1.y + wc * uv2.y,
        )
        if self.weights_equal[tri]:
            weights = self.weights[i]
        else:
            weights = {}
            for index, f in ((i, wa), (j, wb), (k, wc)):
                for name, value in self.weights[index].items():
                    weights[name] = weights.get(name, 0) + f * value
        if len(weights) == 1:
            weights = next(iter(weights))
        else:
            weights = {k: v for k, v in weights.items() if v >= 0.0001}
            total = sum(weights.values())
            weights = {k: v / total for k, v in weights.items()}
        return p, n, weights, uv


def sites(skin, rng, eyes, portable):
    # Variable-radius dart throwing in world space avoids UV seams, rows and
    # inflated density at the poles. Tract spacing varies slowly within a patch.
    cells = defaultdict(list)
    cell_size = 2.72
    for _ in range(round(skin.areas[-1] * 2.2)):
        p, n = skin.random_site(rng)
        if not clear(p):
            continue
        head = smooth(65, 82, p.z)
        near = min((p - e).length for e in eyes)
        radius = (1.88 - 0.75 * head) * (0.80 + 0.20 * smooth(3.6, 9.8, near))
        radius *= 0.93 if not portable else 1.0
        radius *= 0.97 + 0.06 * sin(0.17 * p.x + 0.12 * p.z) * sin(
            0.10 * p.y - 0.06 * p.z
        )
        cell = tuple(floor(c / cell_size) for c in p)
        cx, cy, cz = cell
        if any(
            (p - other).length_squared < (0.5 * (radius + old_radius)) ** 2
            for x in range(cx - 1, cx + 2)
            for y in range(cy - 1, cy + 2)
            for z in range(cz - 1, cz + 2)
            for other, old_radius in cells.get((x, y, z), ())
        ):
            continue
        cells[cell].append((p, radius))
        yield p, n, head, near


def bib_extent(p):
    """Continuous transition from the gular and breast tracts into the flank."""
    return smooth(-6.0, -24.0, p.x) * smooth(29.5, 44.0, p.z) * smooth(79.5, 71.0, p.z)


def bib_infill(skin, eyes, occupied, portable):
    """Smaller follicles grow between the longer outer bib feathers."""
    rng = Random(911729)
    size = 1.44
    cells = defaultdict(list)
    for p in occupied:
        cells[tuple(floor(c / size) for c in p)].append(p)
    for _ in range(round(skin.areas[-1] * 1.65)):
        p, n = skin.random_site(rng)
        amount = bib_extent(p)
        if amount < 0.12 or rng.random() > amount or not clear(p):
            continue
        spacing = (1.32 if portable else 1.23) - 0.19 * amount
        cell = tuple(floor(c / size) for c in p)
        cx, cy, cz = cell
        if any(
            (p - q).length_squared < spacing**2
            for x in range(cx - 1, cx + 2)
            for y in range(cy - 1, cy + 2)
            for z in range(cz - 1, cz + 2)
            for q in cells.get((x, y, z), ())
        ):
            continue
        cells[cell].append(p)
        yield p, n, smooth(65, 82, p.z), min((p - eye).length for eye in eyes)


def build_feather(
    batch, colours, raised, vane_coords, skin, p, n, head, near, flow, rng, infill
):
    across = flow.cross(n).normalized()
    flank = smooth(69, 43, p.z) * smooth(0.18, -0.46, n.z)
    back = smooth(-0.1, 0.65, n.z) * smooth(-15, 14, p.x)
    orbital = 0.54 + 0.46 * smooth(3.1, 9.0, near)
    bib = bib_extent(p)
    cheek = cheek_coordinates(p)[0] if head > 0.05 else 0.0
    # Adjacent feathers sit at similar angles within loose tracts. Local
    # variation interrupts their parting lines over the bib and the flanks.
    wave = sin(0.28 * p.x + 0.16 * p.z + 0.11 * p.y) + 0.5 * sin(
        0.37 * p.y - 0.22 * p.z
    )
    length = (
        rng.uniform(0.86, 1.24)
        * (6.41 - 2.61 * head + 1.97 * flank + 1.63 * back)
        * orbital
    )
    width = (
        rng.uniform(0.76, 1.23)
        * (1.27 - 0.71 * head + 0.33 * flank + 0.49 * back)
        * orbital
    )
    relief = (
        rng.uniform(0.73, 1.30)
        * (1.10 - 0.47 * head + 0.57 * flank + 0.21 * wave)
        * orbital
    )
    # The gular tract has a shorter nap, and the smaller interleaved
    # feathers partly fill the trough beneath the larger feather tips.
    clearance_length, clearance_width = length, width
    length *= (1.0 - 0.17 * bib) * (0.76 if infill else 1.0)
    width *= (1.0 - 0.27 * bib) * (0.79 if infill else 1.0)
    relief *= (1.0 - 0.16 * bib) * (0.79 if infill else 1.0)
    length *= 1.0 - 0.29 * cheek
    width *= 1.0 - 0.56 * cheek
    relief *= 1.0 - 0.61 * cheek
    if infill:
        clearance_length, clearance_width = length, width
    camber = width * rng.uniform(0.11, 0.20)
    twist = width * (rng.uniform(-0.24, 0.24) + 0.08 * wave)
    drift = width * (0.26 * wave + rng.uniform(-0.39, 0.39))
    tint = rng.uniform(0.88, 1.0)
    variant = (floor(13 * p.x) + 127 * floor(11 * p.y) + 31 * floor(19 * p.z)) % 8
    # A change in follicle pitch propagates outwards along each vane. Whole
    # tufts rise together; individual tips change elevation and yaw by
    # different amounts. The root remains fixed throughout the action.
    spread_angle = rng.uniform(0.10, 0.22) * (0.82 + 0.18 * wave) * (1 + 0.25 * flank)
    yaw = rng.uniform(-0.15, 0.15) + 0.08 * wave
    if not all(
        clear(
            skin.hit(p + clearance_length * s * flow + clearance_width * u * across)[0]
        )
        for s, u in ((0.42, 0), (0.69, -0.85), (0.69, 0.85), (0.95, 0))
    ):
        return 0
    _, _, _, uv_root = skin.hit(p)

    def vertex(s, u, rise=0.0):
        # u is the actual offset in units of the maximum half-width.
        # Project the guide onto the curved skin before adding normal loft.
        # This also handles a feather crossing the dorsal UV seam.
        surface, up, weight, uv = skin.hit(
            p + s * length * flow + (u * width + drift * s * s) * across
        )
        t = clamp(s)
        arch = sin(pi * (0.93 * t) ** 0.83)
        height = (
            -0.30 + 0.18 * cheek
            + relief * smooth(0.13, 0.89, t)
            - 0.15 * bib * relief * smooth(0.72, 1.0, t)
            - 0.17 * cheek * relief * smooth(0.72, 1.0, t)
            + camber * arch * (1.0 - u * u)
            + twist * u * smooth(0.24, 0.96, t)
            + rise
        )
        pos = surface + up * height
        uv = (uv[0] + round(uv_root[0] - uv[0]), uv[1])
        # A feather retains some of the pigment at its follicle; colour
        # boundaries follow the tips rather than cutting across every vane.
        uv = (0.20 * uv_root[0] + 0.80 * uv[0], 0.20 * uv_root[1] + 0.80 * uv[1])
        root_darkening = 0.22 - 0.065 * bib - 0.081 * cheek
        value = clamp(
            tint * (1.0 - root_darkening * (1.0 - smooth(0.16, 0.78, t))), 0.58, 1.0
        )
        arc = s * length * smooth(0.015, 0.42, s)
        angle = spread_angle * (1.0 + 0.085 * u)
        delta = (
            up * (arc * sin(angle))
            - flow * (arc * (1.0 - cos(angle)))
            + across * (arc * yaw * angle)
        )
        raised.append(tuple((pos + delta) * 0.001))
        vane_coords.append((u, s, variant))
        colours.append((value, value, value, 1))
        return batch.v(pos, weight, uv)

    # The most visible part of a body feather is often its brushes of distal
    # barbs. A narrow central zipped web supports them. Bundles unzip along
    # BOTH sides, arc over the next feather and end at separate, fine points.
    # Roots are tucked; a broad, uniformly lit oval never caps the plume.
    def radius(f):
        return max(0.0, sin(pi * clamp(f) ** 0.83)) ** 0.73

    count = 8 if head < 0.6 else 7
    stations = [0.02 + (i / count) ** 0.93 * 0.92 for i in range(count + 1)]
    rows = []
    for s in stations:
        web = radius(s) * (0.32 - 0.18 * s + 0.14 * back + cheek * (0.38 - 0.12 * s))
        rows.append(
            [
                vertex(
                    s + 0.045 * abs(v) * sin(pi * s),
                    v * web,
                    (-0.11 + 0.19 * cheek) * relief * (1.0 - abs(v)),
                )
                for v in (-1.0, 0.0, 1.0)
            ]
        )
    batch.grid(rows)
    apex = vertex(1.01, rng.uniform(-0.055, 0.055), -0.052 * relief)
    batch.face(rows[-1][0], rows[-1][1], apex)
    batch.face(rows[-1][1], rows[-1][2], apex)
    for i, (a, b) in enumerate(itertools.pairwise(stations)):
        for side, edge in ((-1, 0), (1, -1)):
            base = 0.49 * a + 0.51 * b
            base_radius = radius(base)
            joined = (0.32 - 0.18 * base + 0.14 * back + cheek * (0.38 - 0.12 * base)) * base_radius
            # Basal barbs extend furthest, while the terminal fans coalesce
            # near the tip. Tighter dorsal vanes close most of these gaps.
            reach = (0.30 + 0.135 * flank + 0.06 * head) * rng.uniform(0.83, 1.22)
            reach *= sin(pi * (0.13 + 0.83 * base)) ** 0.68
            # Barbs on the throat comb more nearly parallel to the shaft;
            # the outer groups turn back into the feather's rounded crown.
            reach *= 1.0 + 0.35 * bib
            reach *= 1.0 + 0.16 * cheek
            extent = rng.uniform(0.89, 1.16) * base_radius
            extent *= 1.0 - bib * 0.19 * smooth(0.51, 0.95, base)
            lift = rng.uniform(-0.08, 0.16) * relief * (1.0 - 0.69 * cheek)
            roll = rng.uniform(-0.055, 0.055) * relief
            left, right = rows[i][edge], rows[i + 1][edge]
            progress = 0.62 - 0.12 * bib
            bend = progress * (1.29 - 0.29 * progress)
            u = (joined + (extent - joined) * bend) * side
            travel = reach * progress**1.17 + 0.045 * base_radius
            q = base + travel
            # This pair spans part of a finite bundle of adjacent barbs.
            # It narrows in lengthwise and crosswise directions, leaving
            # weaving free edges instead of right-angled clipped ends.
            half = (b - a) * (0.42 - 0.19 * progress + 0.085 * back)
            fan_width = 0.075 * (1.0 - progress) * base_radius
            lift_here = lift * progress**1.4
            l = vertex(q - half, u + side * fan_width, lift_here + roll * progress)
            r = vertex(q + half, u - side * fan_width, lift_here - roll * progress)
            if bib > 0.14:
                mouth = vertex(q, u, lift_here + 0.012)
                for tri in ((l, left, mouth), (mouth, left, right), (mouth, right, r)):
                    batch.face(*(tri if side < 0 else tri[::-1]))
            elif side < 0:
                batch.face(l, left, right, r)
            else:
                batch.face(left, l, r, right)
            left, right = l, r
            # Each terminal bunch grows into two gently diverging distal
            # filaments of unequal lengths. Neither end forms a squared card.
            apex_u = side * extent
            end = base + 0.047 * base_radius + reach
            tip1_s = end + rng.uniform(0.027, 0.085)
            tip1_u = apex_u + side * rng.uniform(0.008, 0.072)
            tip1_h = lift + relief * rng.uniform(0.015, 0.071)
            tip2_s = end + rng.uniform(0.018, 0.073)
            tip2_u = apex_u - side * rng.uniform(0.042, 0.125)
            tip2_h = lift + relief * rng.uniform(0.010, 0.076)
            if bib > 0.14:
                # Split each group *along its length*. Two long curved
                # pennaceous fingers interleave with the following row.
                # Roll their ends towards the coat, leaving a real air gap
                # partway along a barb rather than a row of standing spines.
                split = 0.65
                for j, (root_l, root_r, tip_s, tip_u, h) in enumerate(
                    (
                        (left, mouth, tip1_s, tip1_u, tip1_h),
                        (mouth, right, tip2_s, tip2_u, tip2_h),
                    )
                ):
                    rest = (j - 0.5) * half
                    drift_u = side * (0.075 + 0.125 * base_radius) * bib
                    s1 = q + rest + (tip_s - q - rest) * split
                    u1 = u + (tip_u - u) * 0.78 - drift_u * split**2
                    sag = bib * relief * (0.07 + 0.08 * base)
                    h1 = lift_here + (h - lift_here) * split - sag * split**2
                    r1 = half * (0.25 + 0.14 * (1.0 - base))
                    mid_l = vertex(s1 - r1, u1 + side * 0.014, h1 + 0.012)
                    mid_r = vertex(s1 + r1, u1 - side * 0.014, h1 - 0.005)
                    last = vertex(tip_s + 0.023 * bib, tip_u - drift_u, h - sag)
                    vertices = (mid_l, root_l, root_r, mid_r)
                    tip_face = (last, mid_l, mid_r)
                    if side > 0:
                        vertices, tip_face = vertices[::-1], tip_face[::-1]
                    batch.face(*vertices)
                    batch.face(*tip_face)
                continue
            mid = vertex(end - 0.022, apex_u - 0.035 * side, lift + 0.021)
            tip1 = vertex(
                tip1_s,
                tip1_u,
                tip1_h,
            )
            tip2 = vertex(
                tip2_s,
                tip2_u,
                tip2_h,
            )
            if side < 0:
                batch.face(tip1, left, mid)
                batch.face(mid, left, right)
                batch.face(tip2, mid, right)
            else:
                batch.face(left, tip1, mid)
                batch.face(left, mid, right)
                batch.face(mid, tip2, right)
    return 2 * count


class FeatherTract:
    def __init__(self, name):
        self.name = name
        self.batch = Batch()
        self.colours = []
        self.raised = []
        self.vane_coords = []
        self.feathers = 0
        self.bundles = 0

    def add(self, skin, p, n, head, near, flow, rng, infill=False):
        branches = build_feather(
            self.batch,
            self.colours,
            self.raised,
            self.vane_coords,
            skin,
            p,
            n,
            head,
            near,
            flow,
            rng,
            infill,
        )
        if branches:
            self.feathers += 1
            self.bundles += branches

    def finish(self, collection, rig, mat, *, live_reorientation=False):
        from vane_grain import install_vane_grain

        obj = self.batch.finish("Contour relief | " + self.name, collection, [mat], rig)
        attr = obj.data.color_attributes.new(
            name="Barb reflectance", type="BYTE_COLOR", domain="POINT"
        )
        attr.data.foreach_set(
            "color", np.asarray(self.colours, dtype=np.float32).ravel()
        )
        obj.data.color_attributes.active_color = attr
        install_vane_grain(obj, mat, self.vane_coords)
        obj.shape_key_add(name="Basis")
        lift = obj.shape_key_add(name="Contour feather lift", from_mix=False)
        lift.data.foreach_set("co", np.asarray(self.raised, dtype=np.float32).ravel())
        lift.value = 0.0
        obj["Contour feathers"] = self.feathers
        if not live_reorientation and self.name in ("breast and belly", "crown and cheek"):
            obj["breastFlowVersion"] = 2
        obj["Free distal vane groups"] = self.bundles
        obj["Loose terminal barb tips"] = 2 * self.bundles
        print(
            f"Contour relief | {self.name}: {self.feathers} feathers, {self.bundles} barb groups, "
            f"{len(self.batch.verts)} vertices",
            flush=True,
        )
        return obj


def install_contour_relief(scene, rig, portable=False):
    shell = scene.objects["Continuous contour surface"]
    skin = BindSurface(shell)
    eyes = tuple(eye(side)[0] for side in (-1, 1))
    scatter = Random(778293)
    shapes = Random(287383)
    face = FeatherTract("crown and cheek")
    ventral = FeatherTract("breast and belly")
    dorsal = FeatherTract("mantle and flank")
    occupied = []

    def plant(p, n, head, near, shapes, infill=False):
        flow = tangent_field(p, n, eyes, head, live_reorientation=portable)
        # Fan bib feathers down the sternum and sweep scapulars caudally.
        # A smooth perturbation breaks up alignment between adjacent tracts.
        if flow.length_squared < 0.5:
            return
        turn = (
            0.09 * sin(0.22 * p.z + 0.14 * p.y)
            + 0.12 * sin(0.13 * p.x + 0.18 * p.y)
            + shapes.uniform(-0.08, 0.08)
        )
        flow = (flow + flow.cross(n) * turn).normalized()
        if head > 0.05:
            cheek, x, y, horizontal, up = cheek_coordinates(p)
            local = horizontal + up * (cheek_slope(x, y) + 0.36*turn)
            local -= n * local.dot(n)
            flow = flow.lerp(local.normalized(), cheek * 0.88).normalized()
        # Place whole follicles in tracts. The root and its terminal barbs
        # share a region's lift response even when they cross the boundary.
        if p.z > 71.4 + 0.07 * p.x:
            tract = face
        elif n.x < -0.50 or n.z < -0.48 or (p.x < -8.5 and n.z < 0.31):
            tract = ventral
        else:
            tract = dorsal
        tract.add(skin, p, n, head, near, flow, shapes, infill)

    cheek_cells = defaultdict(list)
    pitch = 0.91

    def cell(p):
        return tuple(floor(c / pitch) for c in p)

    for p, n, head, near in sites(skin, scatter, eyes, portable):
        plant(p, n, head, near, shapes)
        if head > 0.05 and cheek_coordinates(p)[0] > 0:
            cheek_cells[cell(p)].append(p)
        if p.x < -4.0 and 27.0 < p.z < 82.0:
            occupied.append(p)
    smaller = Random(535801)
    for p, n, head, near in bib_infill(skin, eyes, occupied, portable):
        plant(p, n, head, near, smaller, infill=True)
    # Independent follicles keep all existing body tracts registered. The
    # small ear coverts pack tightly where the orange mask meets the grey.
    cheek_scatter, cheek_shapes = Random(293847), Random(774138)
    for _ in range(round(skin.areas[-1] * 6.2)):
        p, n = skin.random_site(cheek_scatter)
        if p.z < 66.0 or not clear(p):
            continue
        amount = cheek_coordinates(p)[0]
        if amount < 0.07 or cheek_scatter.random() > amount:
            continue
        near = min((p-e).length for e in eyes)
        if near < 5.0:
            continue
        spacing = (0.91 - 0.39 * amount) * (1.0 if portable else 0.92)
        x, y, z = cell(p)
        if any((p-other).length_squared < spacing**2
               for i in range(x-1,x+2) for j in range(y-1,y+2) for k in range(z-1,z+2)
               for other in cheek_cells.get((i,j,k), ())):
            continue
        cheek_cells[(x,y,z)].append(p)
        plant(p, n, smooth(65,82,p.z), near, cheek_shapes)
    mat = groom_finish(shell)
    mat.name = "Contour relief | keratin vanes"
    return [
        tract.finish(shell.users_collection[0], rig, mat, live_reorientation=portable)
        for tract in (face, ventral, dorsal)
    ]
