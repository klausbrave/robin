"""Contour body, ocular apparatus, horny bill sheath, scutellate feet and skull."""

import math, random
import numpy as np
from scene_tools import *
from morphology import place, profile, theta_at, uv_at, smooth, clamp, MM, OX, OY
from feathers import name_side

THORAX = V((0, 0, 49))
NECK = V((-14, 0, 64))
JAW = V((-32.3, 0, 77.1))
ALONG = V((-0.51, 1, 0)).normalized()
ACROSS = V((ALONG.y, -ALONG.x, 0))


def surface(py, t):
    return V(place(py, t))


def surface_normal(py, t):
    a = surface(py, t + 0.007) - surface(py, t - 0.007)
    b = surface(min(py + 0.6, 702), t) - surface(max(py - 0.6, 20), t)
    return b.cross(a).normalized()


def body_weights(p):
    # A soft cervical transition becomes rigid at the orbit.
    f = smooth(60.5, 74.5, p.z - 0.24 * max(0, p.x + 12))
    if f < 0.001:
        return "Thorax"
    if f > 0.999:
        return "Head"
    return {"Head": f, "Thorax": 1 - f}


def eye(side):
    py = 143
    t = theta_at(285, py, side)
    p = surface(py, t)
    n = surface_normal(py, t)
    n = (n * 0.7 + V((-0.23, side * 0.96, 0.05)) * 0.3).normalized()
    h = (X - n * X.dot(n)).normalized()
    up = (Z - n * n.dot(Z) - h * h.dot(Z)).normalized()
    return p - n * 0.56, n, h, up


def legs(side):
    ankle = ALONG * side * 7.8 + Z * 0.88
    hock = ankle + V((8.0, side * 0.75, 23.0))
    knee = hock + V((-13.2, -side * 1.9, 16.7))
    return knee, hock, ankle


def bone_layout():
    b = [
        bone_def("Motion", (0, 0, 0), (0, 10, 0), None, "Body controls"),
        bone_def("Thorax", THORAX, THORAX + V((-13, 0, 10)), "Motion", "Body controls"),
        bone_def("Head", NECK, NECK + V((-11, 0, 14)), "Thorax", "Body controls"),
        bone_def("Mandible", JAW, JAW + V((-12, 0, 0)), "Head", "Body controls"),
    ]
    for s in (-1, 1):
        sf = name_side(s)
        e, n, h, u = eye(s)
        b.append(bone_def("Blink" + sf, e, e + h * 3, "Head", "Face"))
        k, hk, a = legs(s)
        b.extend(
            [
                bone_def("Tibiotarsus" + sf, k, hk, "Thorax", "Hindlimbs"),
                bone_def(
                    "Tarsometatarsus" + sf, hk, a, "Tibiotarsus" + sf, "Hindlimbs"
                ),
                bone_def(
                    "Foot" + sf, a, a - ACROSS * 6, "Tarsometatarsus" + sf, "Hindlimbs"
                ),
            ]
        )
        for digit in ("I", "II", "III", "IV"):
            d = 1 if digit == "I" else -1
            b.append(
                bone_def(
                    "Digit " + digit + sf,
                    a + ACROSS * d,
                    a
                    + ACROSS * d * 5
                    + ALONG * (("I", "II", "III", "IV").index(digit) - 1) * 0.7,
                    "Foot" + sf,
                    "Pedal digits",
                )
            )
    return b


def body(rig, col, mat):
    b = Batch()
    grid = []
    for k in range(111):
        f = k / 110
        py = 20 + 682 * f
        row = []
        for j in range(145):
            t = math.tau * j / 144
            p = surface(py, t)
            row.append(b.v(p, body_weights(p), (j / 144, 1 - f)))
        grid.append(row)
    b.grid(grid, reverse=True)
    b.face(*grid[0][:-1])
    b.face(*grid[-1][:-1][::-1])
    ob = b.finish("Continuous contour surface", col, [mat], rig)
    ob["Anatomy"] = (
        "Cervical weights graduate into the thorax. Orbital landmarks follow the cranium."
    )


def groom(rig, col, mat):
    rng = random.Random(412)
    g = Batch()
    for i in range(10500):
        py = rng.uniform(22, 698)
        t = rng.uniform(-math.pi, math.pi)
        p = surface(py, t)
        n = surface_normal(py, t)
        if rng.random() > max(0.10, profile(py)[2] / 220):
            continue
        if any((p - eye(s)[0]).length < 3.25 for s in (-1, 1)):
            continue
        if p.x < -34.5 and abs(p.z - 77) < 2.6:
            continue
        above = smooth(59, 85, p.z)
        front = clamp(-math.cos(t))
        guide = V((0.60 + above * 0.92, -0.14 * math.sin(t), -1.05 + above * 0.48))
        if n.z > 0.60:
            guide.x += 0.85
        if n.x < -0.60:
            guide.z -= 0.75
        d = (guide - n * guide.dot(n)).normalized()
        ac = d.cross(n).normalized()
        length = rng.uniform(1.0, 2.8) * (0.83 + 0.24 * (1 - above))
        width = rng.uniform(0.022, 0.062)
        height = rng.uniform(0.10, 0.38)
        if n.z < -0.42:
            height *= 1.65
        uv = uv_at(py, t)
        weight = body_weights(p)
        for strand in range(2 if rng.random() < 0.64 else 1):
            sideways = rng.uniform(-0.25, 0.25)
            a = p + ac * (strand * 0.11) - n * 0.046
            rows = []
            for f in (0.0, 0.40, 0.74, 1.0):
                q = (
                    a
                    + d * (f * length)
                    + ac * (sideways * f * f)
                    + n * (height * f**1.5)
                )
                v = width * (1 - f * 0.95)
                rows.append([g.v(q - ac * v, weight, uv), g.v(q + ac * v, weight, uv)])
            g.grid(rows)
    return g.finish("Contour groom | tapered distal barbs", col, [mat], rig)


def face(rig, col):
    orbital = material("Orbital rim | bare umber skin", (0.125, 0.069, 0.028), 0.54)
    iris = material("Iris | dark chestnut", (0.044, 0.021, 0.009), 0.26)
    pupil = material("Pupil and tear film", (0.0018, 0.0020, 0.0018), 0.095, 1.376)
    pupil.node_tree.nodes.get("Principled BSDF").inputs[
        "Coat Weight"
    ].default_value = 0.45
    lidmat = material("Lower eyelid | umber-grey", (0.151, 0.103, 0.068), 0.64)
    horn = material("Bill | melanised rhamphotheca", (0.030, 0.026, 0.024), 0.38, 1.55)
    lower = material("Mandible | worn horn", (0.053, 0.041, 0.030), 0.40, 1.55)
    gape = material("Gape and nares", (0.009, 0.0055, 0.004), 0.56)
    rim = material("Bill | tomial edge", (0.128, 0.083, 0.049), 0.43)
    mats = [orbital, iris, pupil, lidmat, horn, lower, gape, rim]
    b = Batch()
    for side in (-1, 1):
        sf = name_side(side)
        e, n, h, up = eye(side)
        # A physically shaded corneal cap and iris share one convex surface.
        R = 2.80
        rows = []
        for i in range(21):
            phi = (i / 20) * math.pi * 0.58
            row = []
            for j in range(65):
                a = math.tau * j / 64
                v = n * math.cos(phi) + math.sin(phi) * (
                    h * math.cos(a) + up * math.sin(a)
                )
                row.append(b.v(e + v * R, "Head", (j / 64, i / 20)))
            rows.append(row)
        for i in range(20):
            slot = 2 if i < 10 else 1
            b.grid(rows[i : i + 2], slot, reverse=h.cross(up).dot(n) > 0)
        pts = [
            e
            + (h * math.cos(j * math.tau / 72) + up * math.sin(j * math.tau / 72))
            * 2.86
            + n * 0.22
            for j in range(73)
        ]
        tube(
            b,
            pts,
            [0.19 + 0.045 * math.cos(j * math.tau / 72) for j in range(73)],
            "Head",
            0,
            8,
        )
        rows = []
        for j in range(22):
            phi = math.radians(-266 + 203 * j / 21)
            row = []
            for k in range(27):
                a = math.pi * k / 26
                v = h * math.cos(a) + (
                    n * math.cos(phi) + up * math.sin(phi)
                ) * math.sin(a)
                row.append(b.v(e + v * (R + 0.14), "Blink" + sf, (k / 26, j / 21)))
            rows.append(row)
        b.grid(rows, 3, reverse=h.cross(n).dot(up) > 0)
    for upper in (True, False):
        group = "Head" if upper else "Mandible"
        rowset = []
        for i in range(26):
            t = i / 25
            row = []
            w = 2.75 * (1 - t) ** 0.72 + 0.035
            z = (
                77.10
                + 0.12 * math.sin(t * math.pi)
                - 0.17 * t
                + (0.055 if upper else -0.055)
            )
            height = (2.12 if upper else 1.02) * max(0.012, (1 - t) ** 0.69)
            for j in range(25):
                ang = j * math.pi / 24
                row.append(
                    b.v(
                        (
                            -31.5 - 14.6 * t,
                            w * math.cos(ang),
                            z + (1 if upper else -1) * height * math.sin(ang),
                        ),
                        group,
                        (j / 24, t),
                    )
                )
            rowset.append(row)
        b.grid(rowset, 4 if upper else 5, reverse=not upper)
        for a, z in zip(rowset, rowset[1:]):
            b.face(a[0], a[-1], z[-1], z[0], slot=6)
        for s in (-1, 1):
            pts = [
                (
                    -32.0 - 13.7 * t,
                    s * (2.63 * (1 - t) ** 0.72 + 0.02),
                    77.07 - 0.17 * t + (0.075 if upper else -0.13),
                )
                for t in [k / 12 for k in range(13)]
            ]
            tube(b, pts, [0.093 * (1 - j / 14) for j in range(13)], group, 7, 5)
    for side in (-1, 1):
        n = V((-0.08, side * 0.86, 0.50)).normalized()
        h = V((1, 0, 0.03)).normalized()
        up = n.cross(h).normalized()
        ellipsoid(
            b,
            (-36.2, side * 1.85, 77.97),
            (h, up, n),
            (1.0, 0.31, 0.11),
            "Head",
            6,
            24,
            10,
        )
        rng = random.Random(37)
        for i in range(7):
            p = V(
                (
                    -33.8 + rng.uniform(-1, 2),
                    side * (2.5 + i * 0.27),
                    77.5 + rng.uniform(-0.75, 0.65),
                )
            )
            d = V(
                (
                    -rng.uniform(1.6, 3.7),
                    side * rng.uniform(0.3, 1.1),
                    rng.uniform(-0.75, 0.9),
                )
            )
            tube(b, [p, p + d * 0.55, p + d], [0.036, 0.024, 0.004], "Head", 4, 5)
    return b.finish("Face | eyes, motile lids, split bill and nares", col, mats, rig)


def feet(rig, col):
    b = Batch()
    skin = material("Tarsal integument | walnut", (0.172, 0.094, 0.053), 0.56)
    scale = material("Scutella | warm horn", (0.216, 0.127, 0.080), 0.54)
    claw = material("Unguis | dark horn", (0.070, 0.047, 0.033), 0.40, 1.55)
    for s in (-1, 1):
        sf = name_side(s)
        k, h, a = legs(s)
        tube(
            b,
            [k, k.lerp(h, 0.35), k.lerp(h, 0.68), h],
            [2.05, 1.63, 1.07, 1.03],
            "Tibiotarsus" + sf,
            0,
            12,
        )
        pts = []
        rr = []
        for j in range(112):
            t = j / 111
            p = h.lerp(a, t)
            r = 0.73 + 0.26 * (1 - t) ** 2 + 0.34 * t**6
            pts.append(p)
            rr.append(r * (1 + 0.038 * math.cos(t * math.tau * 17)))
        tube(b, pts, rr, "Tarsometatarsus" + sf, 0, 10, 0.89)
        for i in range(13):
            t = (i + 0.65) / 14
            c = h.lerp(a, t)
            r = 0.735 + 0.25 * (1 - t) ** 2 + 0.30 * t**6
            pts = []
            for j in range(10):
                angle = (j / 9 - 0.5) * 2.3
                pts.append(
                    c
                    + V(
                        (
                            -math.cos(angle) * r,
                            math.sin(angle) * r * 0.88,
                            -0.18 * math.cos(angle),
                        )
                    )
                )
            tube(
                b,
                pts,
                [0.055 + 0.045 * math.sin(j * math.pi / 9) for j in range(10)],
                "Tarsometatarsus" + sf,
                1,
                5,
            )
        ellipsoid(b, a, (X, Y, Z), (1.51, 1.31, 0.95), "Foot" + sf, 0, 18, 10)
        for idx, digit in enumerate(("I", "II", "III", "IV")):
            direction = 1 if idx == 0 else -1
            drift = (0.3, -3.9, 0, 3.7)[idx]
            span = (81, 68, 88, 68)[idx]
            ph = []
            rads = []
            group = "Digit " + digit + sf
            for j in range(47):
                t = j / 46
                ang = math.radians(4 + span * t)
                z = -10 + 10.65 * math.cos(ang)
                p = (
                    ALONG * (s * 7.8 + drift * (0.21 + 0.79 * t))
                    + ACROSS * (direction * 10.65 * math.sin(ang))
                    + Z * z
                )
                rad = (0.73 + 0.15 * math.sin(t * math.tau * 3) ** 4) * (1 - 0.56 * t)
                ph.append(p)
                rads.append(rad * (1 + 0.07 * math.cos(t * math.tau * 11)))
            tube(b, ph, rads, group, 0, 10, 0.79)
            for j in (9, 18, 27, 36):
                p = ph[j] + Z * (rads[j] * 0.64)
                tube(
                    b,
                    [
                        p - ALONG * rads[j] * 0.66,
                        p + Z * 0.06,
                        p + ALONG * rads[j] * 0.66,
                    ],
                    [0.046, 0.077, 0.046],
                    group,
                    1,
                    5,
                )
            end = ph[-1]
            cw = [end]
            cr = [0.33]
            tip_len = 2.0 if idx == 2 else 1.68
            for j in range(1, 10):
                f = j / 9
                ang = math.radians(4 + span) + f * tip_len / 10
                cw.append(
                    ALONG * (s * 7.8 + drift)
                    + ACROSS * (direction * (10.65 - 0.45 * f * f) * math.sin(ang))
                    + Z * (-10 + (10.65 - 0.45 * f * f) * math.cos(ang))
                )
                cr.append(0.33 * (1 - 0.97 * f))
            tube(b, cw, cr, group, 2, 8)
    return b.finish(
        "Hindlimbs | scutella, anisodactyl feet and claws",
        col,
        [skin, scale, claw],
        rig,
    )


def skull(rig, collection):
    path = ASSETS / "DK03 skull.npz"
    if not path.is_file():
        return
    data = np.load(path)
    v = data["v"]
    x = -(v[:, 2] - 36.15)
    z = v[:, 1] + 5.85
    angle = math.radians(-14)
    points = (
        np.stack(
            [
                -44.6 + x * math.cos(angle) - z * math.sin(angle),
                v[:, 0] + 0.28,
                77.1 + x * math.sin(angle) + z * math.cos(angle),
            ],
            axis=1,
        )
        * 0.001
    )
    me = bpy.data.meshes.new("DK03 • micro-CT surface")
    me.from_pydata(points.tolist(), [], data["f"][:, ::-1].tolist())
    me.update()
    for face in me.polygons:
        face.use_smooth = True
    ob = bpy.data.objects.new("DK03 | European robin skull • micro-CT", me)
    collection.objects.link(ob)
    mat = material("Museum specimen | bone", (0.56, 0.48, 0.35), 0.68)
    me.materials.append(mat)
    ob.parent = rig
    vg = ob.vertex_groups.new(name="Head")
    vg.add(list(range(len(points))), 1, "REPLACE")
    mo = ob.modifiers.new("Cranial registration", "ARMATURE")
    mo.object = rig
    ob["Specimen"] = (
        "DK03, Białowieża Forest, 2014. Mammal Research Institute, Polish Academy of Sciences; Dominika Koprowska collection."
    )
    ob["Source and licence"] = (
        "https://doi.org/10.48370/OFD/NZ9SXX • CC BY 4.0 • decimated and rigidly placed, native proportions."
    )
    ob.hide_render = True
    ob.hide_set(True)
