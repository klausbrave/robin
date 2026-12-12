"""Rigid feather frames for folded and deployed wings, paired coverts and a fanning tail."""

from math import sin, cos, pi, sqrt
import random
from scene_tools import *
from morphology import PRIMARIES, SECONDARIES, RECTRICES, smooth

SHOULDER = V((-9, 11.5, 64))
TAIL = V((32, 0, 46))


def name_side(side):
    return ".L" if side < 0 else ".R"


def mirrored(v, side):
    return V((v[0], v[1] * side, v[2]))


def layout():
    bones = []
    guides = []
    for side in (-1, 1):
        sf = name_side(side)
        sh = mirrored(SHOULDER, side)
        bones.append(
            bone_def(
                "Wing" + sf, sh, sh + V((1, side * 8, 0)), "Thorax", "Wing controls"
            )
        )
        for tract, lengths in [("P", PRIMARIES), ("S", SECONDARIES)]:
            for i, L in enumerate(lengths):
                u = i / (len(lengths) - 1)
                if tract == "P":
                    closed = (-10.1 + 5 * u, 20.1 + 1.0 * u, 60.8 + 0.7 * u)
                    cd = (0.900 + 0.035 * u, -0.14 - 0.09 * u, -0.43 + 0.032 * u)
                    opened = (
                        -10.5 - 2.6 * sin(pi * u),
                        43.3 + 30.0 * u,
                        62.7 + 1.15 * sin(pi * u),
                    )
                    lateral = 0.46 + 0.36 * u
                    od = (sqrt(1 - lateral * lateral), lateral, -0.052)
                    wid = 5.45 + 0.77 * sin(pi * u) - 1.20 * smooth(0.77, 1.0, u)
                    layer = -0.70 * u
                else:
                    closed = (-8.4 + 20.0 * u, 20.7 - 1.5 * u, 61.4 + 3.7 * u)
                    cd = (0.91 - 0.055 * u, -0.135 + 0.065 * u, -0.38 - 0.09 * u)
                    opened = (
                        -8.7 + 8.9 * sin(pi * u) - 0.8 * u,
                        42.7 - 29.4 * u,
                        62.8 + 1.8 * sin(pi * u),
                    )
                    lateral = 0.41 - 0.43 * u
                    od = (sqrt(1 - lateral * lateral), lateral, -0.115)
                    wid = 6.40 + 0.81 * u
                    layer = 0.55 + 0.42 * u
                a = mirrored((closed[0], closed[1] - 6.8, closed[2] - 3.7), side)
                b = mirrored(opened, side)
                dc = mirrored(cd, side).normalized()
                do = mirrored(od, side).normalized()
                nc = mirrored((0, 1, 0.29), side)
                no = mirrored((0.031, 0.082 * (1 - u), 1.0), side)
                qc = feather_basis(dc, nc)
                qo = feather_basis(do, no)
                key = "%s%02d%s" % (tract, i + 1, sf)
                bones.append(
                    bone_def(key, a, a + dc * L, "Wing" + sf, "Flight feathers" + sf)
                )
                guides.append(
                    dict(
                        key=key,
                        a=a,
                        b=b,
                        qc=qc,
                        qo=qo,
                        L=L,
                        w=wid,
                        layer=layer,
                        side=side,
                        tract=tract,
                        i=i,
                    )
                )
        # Alula independent from hand primaries.
        a = mirrored((-8, 14.4, 60.0), side)
        b = mirrored((-14, 42.4, 64), side)
        qc = feather_basis(
            mirrored((0.92, -0.03, -0.37), side), mirrored((0, 1, 0.35), side)
        )
        qo = feather_basis(mirrored((0.41, 0.90, 0.05), side), Z)
        key = "Alula" + sf
        bones.append(bone_def(key, a, a + qc @ Y * 18, "Wing" + sf, "Wing controls"))
        guides.append(
            dict(
                key=key,
                a=a,
                b=b,
                qc=qc,
                qo=qo,
                L=17,
                w=3.1,
                layer=2.5,
                side=side,
                tract="A",
                i=0,
            )
        )
    bones.append(
        bone_def("Tail", TAIL, TAIL + V((14, 0, -2)), "Thorax", "Wing controls")
    )
    for side in (-1, 1):
        sf = name_side(side)
        for i, L in enumerate(RECTRICES):
            u = i / 5
            a = TAIL + V((u * 1.7, side * (0.68 + u * 3.0), 0.65 - 0.78 * u))
            dc = V((0.977, side * (0.012 + u * 0.11), -0.205 - 0.013 * u)).normalized()
            do = V(
                (cos(0.47 * u + 0.025), side * sin(0.47 * u + 0.025), -0.10)
            ).normalized()
            qc = feather_basis(dc, V((0, side * 0.26 * u, 1)))
            qo = feather_basis(do, Z)
            k = "R%02d%s" % (i + 1, sf)
            bones.append(bone_def(k, a, a + dc * L, "Tail", "Rectrices"))
            guides.append(
                dict(
                    key=k,
                    a=a,
                    b=a,
                    qc=qc,
                    qo=qo,
                    L=L,
                    w=4.35,
                    layer=0,
                    side=side,
                    tract="R",
                    i=i,
                )
            )
    return bones, guides


def vane(
    mesh,
    g,
    start,
    length,
    width,
    tile,
    seed,
    offset=0.0,
    lateral=0.0,
    angle=0.0,
    curvature=1.0,
    narrow=0.78,
):
    r = random.Random(seed)
    q = g["qc"] @ rot(Z, angle)
    w, d, n = q @ X, q @ Y, q @ Z
    a = g["a"] + d * start + n * offset + w * lateral
    transverse = (-1, -0.91, -0.62, -0.25, -0.035, 0, 0.035, 0.25, 0.62, 0.91, 1)
    rows = []
    scar = [
        (r.uniform(0.49, 0.93), r.choice((-1, 1)), r.uniform(0.13, 0.38))
        for _ in range(3)
    ]
    segments = 32 if length > 25 else 19
    leading = g["side"] * (-1 if g["tract"] == "R" else 1)
    # A pennaceous vane stays broad down its shaft. The outer few millimetres
    # close in a local arc. A length-wide sine taper would leave long slits
    # through the distal half of every pair of deployed remiges.
    remex = tile == 0 and g["tract"] in ("P", "S")
    if remex:
        cap = width * (1.14 if g["tract"] == "P" else 0.81)
        root_fraction = 0.22
    elif g["tract"] == "R":
        cap = width * 1.0
        root_fraction = 0.23
    else:
        cap = width * 0.80
        root_fraction = 0.28
    cap *= 0.89 + 0.18 * r.random()
    for j in range(segments + 1):
        # Sample the distal cap densely while preserving the measured tip.
        linear = j / segments
        s = 1.0 - (1.0 - linear) ** 1.36
        tip_distance = min(1.0, (1.0 - s) * length / cap)
        tip_arc = sqrt(max(0.0, tip_distance * (2.0 - tip_distance)))
        root = 0.06 + 0.94 * smooth(0.0, root_fraction, s) ** 0.55
        shape = max(0.012, root * tip_arc * (1.0 - 0.10 * smooth(0.43, 0.89, s)))
        center = (
            a
            + d * (s * length)
            + n * (curvature * sin(pi * s))
            + w * (0.48 * sin(pi * s) * sin(seed))
        )
        row = []
        for t in transverse:
            leading_web = t * leading > 0
            factor = narrow if leading_web else 1.16
            if remex and g["tract"] == "P" and 4 <= g["i"] <= 8 and leading_web:
                # The outer primaries show discrete web emargination, which
                # leaves the P1–P4 vane shoulders broad and overlapping.
                notch = 0.63 + 0.025 * (g["i"] - 4)
                factor *= 1.0 - 0.15 * smooth(notch, notch + 0.075, s)
            bite = 0.0
            if abs(t) > 0.65:
                for cent, edge, strength in scar:
                    if t * edge > 0:
                        bite += (
                            0.42
                            * strength
                            * max(0, 1 - abs(s - cent) / 0.031)
                            * abs(t) ** 4
                        )
            spread = width * shape * t * factor * (1 - bite)
            p = (
                center
                + w * spread
                + n * (0.28 * (1 - abs(t)) - 0.39 * t * t) * shape
                + d * (abs(t) * 0.27 * shape)
            )
            row.append(
                mesh.v(
                    p,
                    g["key"],
                    ((tile + 0.012 + 0.976 * (t + 1) / 2) / 4, 0.003 + s * 0.994),
                )
            )
        rows.append(row)
    mesh.grid(rows)


def build_feathers(guides, rig, collection, mat):
    batches = {
        k: Batch()
        for k in [
            "Primaries",
            "Secondaries and tertials",
            "Greater coverts",
            "Median and lesser coverts",
            "Alulae",
            "Rectrices",
        ]
    }
    for g in guides:
        tr = g["tract"]
        i = g["i"]
        if tr == "M":
            continue
        seed = 103 * i + (0 if g["side"] < 0 else 97)
        L = g["L"]
        w = g["w"]
        if tr == "R":
            vane(batches["Rectrices"], g, 0, L, w, 2, seed, curvature=0.85, narrow=0.88)
            continue
        if tr == "A":
            for j in range(3):
                vane(
                    batches["Alulae"],
                    g,
                    j * 0.85,
                    L - j * 2.8,
                    w,
                    1,
                    seed + j,
                    offset=1.5 + j * 0.3,
                    angle=g["side"] * (j - 1) * 8,
                )
            continue
        vane(
            batches["Primaries" if tr == "P" else "Secondaries and tertials"],
            g,
            0,
            L,
            w,
            0,
            seed,
            offset=g["layer"] * 0.35,
            curvature=2.65 if tr == "P" else 2.2,
        )
        vane(
            batches["Greater coverts"],
            g,
            -0.5,
            L * (0.58 if tr == "P" else 0.68),
            w * 1.04,
            1,
            seed + 13,
            offset=g["layer"] * 0.35 + 1.35,
            curvature=2.0,
            narrow=0.88,
        )
        for j in range(2):
            vane(
                batches["Median and lesser coverts"],
                g,
                -1.4 - j * 0.65,
                L * (0.44 - 0.14 * j),
                w * (1.07 - 0.07 * j),
                3,
                seed + 31 + j,
                offset=2.45 + j * 0.64,
                curvature=1.65,
                narrow=0.94,
            )
    for k, b in batches.items():
        b.finish(k, collection, [mat], rig)


# Outer scapular and lesser-covert mantle. The same skinned surface laminates onto
# the folded flight feathers and unfolds across the proximal wing in flight.
MANTLE = [
    (0, 291, 312),
    (0.04, 265, 360),
    (0.105, 248, 390),
    (0.20, 242, 420),
    (0.32, 252, 452),
    (0.46, 279, 488),
    (0.60, 323, 516),
    (0.74, 400, 565),
    (0.85, 465, 590),
    (0.94, 541, 606),
    (1, 607, 611),
]


def mantle_point(u, v, side):
    from morphology import profile, theta_at, place, MM, OX, OY, smooth
    import numpy as np

    xpix = 390 + u * 628
    yy = (
        np.interp(u, [a[0] for a in MANTLE], [a[1] for a in MANTLE]) * (1 - v)
        + np.interp(u, [a[0] for a in MANTLE], [a[2] for a in MANTLE]) * v
    )
    a, b, _ = profile(yy)
    under = (
        abs(
            place(
                yy,
                theta_at(xpix, yy, 1),
            )[1]
        )
        if a < xpix < b
        else 0.0
    )
    # Crown of the coverts projects clear of the remiges; edges nest into the mantle.
    base = max(under - 0.32, (20.5 - 12.7 * smooth(0.38, 1, u)) * smooth(0.40, 0.66, u))
    outer = max(base + 1.8, 22.0 + 2.4 * sin(pi * u) - 11.65 * smooth(0.4, 1, u))
    z = (OY - yy) * MM
    y = base + (outer - base) * (max(0, sin(pi * v)) ** 0.64) * (
        max(0, sin(pi * u)) ** 0.40
    )
    return V(((xpix - OX) * MM, side * y, z)), (xpix / 1536, 1 - yy / 1024)


def web_name(i, j, side):
    return "Covert mantle %02d.%d%s" % (i + 1, j + 1, name_side(side))


def mantle_layout():
    bones = []
    guides = []
    for side in (-1, 1):
        sf = name_side(side)
        for i in range(9):
            u = i / 8
            for j in range(3):
                v = j / 2
                p, _ = mantle_point(u, v, side)
                key = web_name(i, j, side)
                # The propatagium bows forward from the shoulder to the
                # carpus. Beyond it the manus sweeps gently aft toward P10.
                leading_x = (
                    -9.0,
                    -12.3,
                    -15.6,
                    -17.4,
                    -17.8,
                    -17.0,
                    -15.2,
                    -12.7,
                    -9.5,
                )[i]
                chord = (15.0, 22.0, 28.3, 32.0, 32.8, 30.4, 25.8, 19.9, 11.2)[i]
                target = V(
                    (
                        leading_x + chord * (1 - v),
                        side * (10.2 + 68.6 * u + (0.65 + 1.2 * u) * v),
                        64.7 + 0.95 * sin(pi * u) + 2.0 * sin(pi * v) - 0.40 * v,
                    )
                )
                qc = feather_basis((1, 0, -0.44), (0, side, 0.16))
                bones.append(
                    bone_def(
                        key, p, p + qc @ Y * 3.1, "Wing" + sf, "Covert mantle" + sf
                    )
                )
                guides.append(
                    dict(
                        key=key,
                        a=p,
                        b=target,
                        qc=qc,
                        qo=qc,
                        side=side,
                        tract="M",
                        L=3.1,
                        w=1,
                        layer=1,
                        i=i,
                    )
                )
    return bones, guides


def build_mantle(rig, collection, mat):
    b = Batch()
    for side in (-1, 1):
        rows = []
        for i in range(81):
            u = i / 80
            row = []
            ui = min(7, int(u * 8))
            fu = u * 8 - ui
            for j in range(25):
                v = j / 24
                vi = min(1, int(v * 2))
                fv = v * 2 - vi
                p, uv = mantle_point(u, v, side)
                weights = {
                    web_name(ui, vi, side): (1 - fu) * (1 - fv),
                    web_name(ui + 1, vi, side): fu * (1 - fv),
                    web_name(ui, vi + 1, side): (1 - fu) * fv,
                    web_name(ui + 1, vi + 1, side): fu * fv,
                }
                row.append(b.v(p, weights, uv))
            rows.append(row)
        b.grid(rows, reverse=side > 0)
    b.finish("Scapular and lesser-covert mantle", collection, [mat], rig)


def closed_mantle_bones():
    result = []
    for s in (-1, 1):
        p = V((-6, 10 * s, 57))
        result.append(
            bone_def(
                "Folded scapulars" + name_side(s),
                p,
                p + V((8, 0, -2)),
                "Thorax",
                "Wing controls",
            )
        )
    return result


def closed_mantle(rig, collection, material):
    """Lateral-reference surface for the densely stacked scapulars of the perched pose."""
    mesh = Batch()
    for side in (-1, 1):
        rows = []
        for i in range(81):
            u = i / 80
            row = []
            for j in range(25):
                v = j / 24
                point, uv = mantle_point(u, v, side)
                # The small lamination gap keeps the two appearances stable when viewed obliquely.
                point.y += side * (0.22 + 0.22 * sin(pi * u) * sin(pi * v))
                row.append(mesh.v(point, "Folded scapulars" + name_side(side), uv))
            rows.append(row)
        mesh.grid(rows, reverse=side > 0)
    mesh.finish("Folded scapulars | lateral registration", collection, [material], rig)
