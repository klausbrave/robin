"""Kinematic performance, expressed in SI time and millimetres before Blender conversion."""

import math
import numpy as np
from scene_tools import *
from anatomy import THORAX, NECK, ALONG, legs, eye
from feathers import layout, mantle_layout, name_side
from morphology import smooth, clamp

FPS = 120
DURATION = 5.80
HOP = 2.55
AIR = 19 / 120
PUSH = 0.028
BRAKE = 0.028
G = 9806.65
VZ = G * AIR / 2
VH = 197.0
H_END = VH * (AIR + (PUSH + BRAKE) / 2)
TO = 3.675
TD = 4.925
LAND = 112.0
FREQ = 14.65
# P1–P5 carry a contiguous wing. P6–P9 control the distal fan. The
# reduced outermost P10 has less reach and makes room at the leading edge.
PRIMARY_FAN = (0.0, 0.0, 0.025, 0.06, 0.14, 0.29, 0.55, 0.81, 1.0, 1.0)
CLIP_SPECS = (
    ("01 • Perch and call", 0, 2.32, False),
    ("02 • Perch hop", 2.30, 3.01, False),
    ("03 • Take-off", 3.42, 3.92, False),
    ("04 • Wingbeats in place", 3.93, 4.34, True),
    ("05 • Braking and alighting", 4.57, 5.62, False),
)
FORWARD = V((-1, 0, 0))
ARRIVAL = ALONG * H_END + FORWARD * (11.1 + 3767 + 1.8) + Z * LAND


def hermite(x, rows):
    if x <= rows[0][0]:
        return rows[0][1]
    if x >= rows[-1][0]:
        return rows[-1][1]
    for (a, y0, v0), (b, y1, v1) in zip(rows, rows[1:]):
        if x <= b:
            h = b - a
            t = (x - a) / h
            return (
                (2 * t**3 - 3 * t * t + 1) * y0
                + (t**3 - 2 * t * t + t) * h * v0
                + (-2 * t**3 + 3 * t * t) * y1
                + (t**3 - t * t) * h * v1
            )


def perch_hop(t):
    u = t - HOP
    z0 = -7.4 + 0.5 * VZ * PUSH
    if u < -PUSH:
        return (0.0, -7.4 * smooth(HOP - 0.16, HOP - PUSH, t))
    if u < 0:
        s = (u + PUSH) / PUSH
        return 0.5 * VH * PUSH * s * s, -7.4 + 0.5 * VZ * PUSH * s * s
    if u <= AIR:
        return 0.5 * VH * PUSH + VH * u, z0 + VZ * u - 0.5 * G * u * u
    s = u - AIR
    if s < BRAKE:
        return VH * (PUSH / 2 + AIR) + VH * (s - s * s / (2 * BRAKE)), z0 - VZ * (
            s - s * s / (2 * BRAKE)
        )
    return H_END, (z0 - 0.5 * VZ * BRAKE) * (1 - smooth(BRAKE, 0.155, s))


def flight_path(t):
    u = t - TO
    d = TD - TO
    if u < -0.030:
        return 0.0, -8.75 * smooth(TO - 0.17, TO - 0.030, t)
    if u < 0:
        f = (u + 0.030) / 0.030
        return 11.10 * f * f, -8.75 + 12.90 * f * f
    if u <= d:
        x = hermite(
            u,
            [
                (0, 0, 740),
                (0.23, 535, 4200),
                (0.71, 2551, 4200),
                (1.05, 3635, 1650),
                (d, 3767, 120),
            ],
        )
        z = hermite(
            u,
            [
                (0, 4.15, 860),
                (0.23, 116, 260),
                (0.71, 157, 15),
                (1.05, 128, -110),
                (d, LAND, -180),
            ],
        )
        return 11.1 + x, z
    f = u - d
    if f < 0.030:
        return 11.1 + 3767 + 120 * (f - f * f / 0.060), LAND - 180 * (f - f * f / 0.060)
    return 11.1 + 3768.8, LAND - 2.7 * (1 - smooth(0.030, 0.15, f))


def state(t):
    h, z = perch_hop(t)
    dx, dz = flight_path(t)
    root = ALONG * h + Z * (z + dz) + FORWARD * dx
    airborne = smooth(TO - 0.005, TO + 0.125, t) * (1 - smooth(TD - 0.17, TD + 0.03, t))
    wing = smooth(TO - 0.082, TO + 0.006, t) * (1 - smooth(TD + 0.012, TD + 0.125, t))
    phase = ((t - TO) * FREQ) % 1.0
    down = phase <= 0.46
    u = phase / 0.46 if down else (phase - 0.46) / 0.54
    wave = math.cos(math.pi * u) * (1 if down else -1)
    fold = 0 if down else math.sin(math.pi * u) ** 1.27
    return root, airborne, wing, phase, wave, fold


def feather_response(total):
    """Base-excited torsional oscillators. Solve at 960 Hz, return 120 Hz angle offsets."""
    sub = 8
    dt = 1 / (FPS * sub)
    times = np.arange((total - 1) * sub + 1) * dt
    drive = []
    for t in times:
        _, _, dep, _, wave, _ = state(t)
        angle = (9 + 36 * wave) * dep
        if TO - 0.082 < t < TO:
            angle = 45 * dep
        angle += 13 * smooth(TD - 0.11, TD, t) * (1 - smooth(TD, TD + 0.10, t))
        drive.append(math.radians(angle))
    accel = np.gradient(np.gradient(drive, dt), dt)
    result = {}
    for tract, hz, damping in [("P", 39.0, 0.58), ("S", 51.0, 0.70)]:
        omega = math.tau * hz
        q = 0.0
        v = 0.0
        out = []
        for i, base_acc in enumerate(accel):
            v += (-base_acc - 2 * damping * omega * v - omega * omega * q) * dt
            q += v * dt
            if i % sub == 0:
                out.append(math.degrees(q))
        result[tract] = out
    return result


def feather_events(t):
    """Envelope for launch and flare, timed against the existing contacts."""
    # Contact timing is authored for this performance. The launch sequence
    # follows Provini et al. (2012, doi:10.1242/jeb.074484), and the braking
    # sequence follows Berg & Biewener (2010, doi:10.1242/jeb.038109).
    preparation = smooth(TO - 0.070, TO - 0.031, t) * (
        1 - smooth(TO - 0.014, TO + 0.004, t)
    )
    launch_load = smooth(TO - 0.005, TO + 0.013, t) * (
        1 - smooth(TO + 0.026, TO + 0.067, t)
    )
    flare = smooth(TD - 0.176, TD - 0.072, t) * (
        1 - smooth(TD + 0.028, TD + 0.112, t)
    )
    return preparation, launch_load, flare


def primary_flare(t, index):
    """The outer remiges fan toward the tip, then close from the wrist out."""
    position = index / (len(PRIMARY_FAN) - 1)
    opened = smooth(TD - 0.108 - 0.049 * position, TD - 0.059 - 0.038 * position, t)
    closed = smooth(TD + 0.011 + 0.020 * position, TD + 0.068 + 0.038 * position, t)
    return opened * (1 - closed)


def delayed_angle(samples, f, delay):
    sample = max(0, f - FPS * delay)
    earlier = int(sample)
    low = samples[earlier]
    high = samples[min(earlier + 1, f)]
    return low + (sample - earlier) * (high - low)


def flight_feather_channels(rest, guide, f, deploy, fold, events, elastic):
    key, tract, side = guide["key"], guide["tract"], guide["side"]
    preparation, launch_load, flare = events
    t = f / FPS
    extension = deploy * (1 - fold * (0.79 - 0.24 * preparation - 0.25 * flare))
    frame = guide["qc"].slerp(guide["qo"], extension)
    if tract == "A" and (launch_load or flare):
        # Independent high-incidence alula movement follows free magpie descents
        # in Lee et al. (2015, doi:10.1038/srep09914). The alula root stays at the wrist.
        pitch = deploy * (16.0 * flare - 7.0 * launch_load)
        frame = frame @ rot(X, pitch) @ rot(Z, side * 3.2 * deploy * flare)
    rotation = frame @ guide["qc"].inverted()
    if tract in ("P", "S"):
        samples = elastic[tract]
        event = max(launch_load, flare)
        angle = samples[f]
        if tract == "P":
            index = guide["i"]
            outer = PRIMARY_FAN[index]
            part = primary_flare(t, index) if outer else 0
            # Distal primaries have partially independent coupling to the wing
            # skeleton in pigeons (Hieronymus 2016, doi:10.1111/joa.12511).
            if event or part:
                # Positive yaw fans toward the leading edge on both wings.
                yaw = deploy * (9.1 * outer * part - (0.25 + 2.0 * outer) * launch_load)
                twist = deploy * outer * (2.35 * part + 0.65 * launch_load)
                rotation = (
                    rot(Z, side * yaw)
                    @ frame
                    @ rot(Y, side * twist)
                    @ guide["qc"].inverted()
                )
                # Longer and freer tips lag the shoulder; the innermost row
                # remains a load-bearing, overlapping surface on takeoff.
                lagged = delayed_angle(samples, f, 0.002 + 0.005 * outer)
                angle += event * (0.67 * lagged - angle)
                angle += (1.3 + 1.8 * outer) * launch_load + 0.9 * outer * part
        elif event:
            angle += event * (0.70 * delayed_angle(samples, f, 0.0015) - angle)
        reference_length = 64.5 if tract == "P" else 55.0
        flex = angle * (guide["L"] / reference_length) ** 1.3 * deploy
        rotation = rot(X, side * flex) @ rotation
    offset = (guide["b"] - guide["a"]) * extension + V(
        (
            0,
            side * 2.4 * math.sin(math.pi * extension),
            2.2 * math.sin(math.pi * extension),
        )
    )
    return orient(rest[key], rotation), rest[key].inverted() @ offset * SCALE


def orient(rest, delta):
    return rest.inverted() @ delta @ rest


def blink(t):
    for c in (0.90, 2.11, 3.12, 5.37):
        if abs(t - c) < 0.075:
            return smooth(c - 0.052, c - 0.008, t) * (
                1 - smooth(c + 0.006, c + 0.065, t)
            )
    return 0.0


def solve_hock(k, a, rest_k, rest_h, rest_a):
    shin = (rest_h - rest_k).length
    tars = (rest_a - rest_h).length
    dist = (a - k).length
    n = (a - k).normalized()
    d = clamp(dist, abs(shin - tars) + 0.001, shin + tars - 0.001)
    along = (shin * shin - tars * tars + d * d) / (2 * d)
    pole = X - n * n.dot(X)
    pole.normalize()
    return k + n * along + pole * math.sqrt(max(0.0, shin * shin - along * along))


def knee_yield(knee, foot, reach):
    """Let the concealed knee travel slightly as the leg reaches extension."""
    span = foot - knee
    distance = span.length
    # Round the approach to full reach to avoid the sharp change of angle at
    # a straight two-link chain. The foot target stays fixed during this yield.
    limit = reach - 2.0
    blend = 3.2
    progress = clamp((distance - (limit - blend)) / (2 * blend))
    slide = blend * progress * progress + max(0, distance - (limit + blend))
    return span.normalized() * slide


def leg_channels(rest, side, thor_q, bodyofs, foot, air):
    sf = name_side(side)
    k0, h0, a0 = legs(side)
    k = THORAX + bodyofs + thor_q @ (k0 - THORAX)
    shift = knee_yield(k, foot, (h0 - k0).length + (a0 - h0).length)
    k += shift
    hk = solve_hock(k, foot, k0, h0, a0)
    sq = (h0 - k0).rotation_difference(hk - k)
    tq = (a0 - h0).rotation_difference(foot - hk)
    sk = "Tibiotarsus" + sf
    ta = "Tarsometatarsus" + sf
    ft = "Foot" + sf
    pos_h = k + sq @ (h0 - k0)
    pos_a = pos_h + tq @ (a0 - h0)
    return [
        (sk, "location", rest[sk].inverted() @ (thor_q.inverted() @ shift) * SCALE),
        (sk, "rotation_quaternion", orient(rest[sk], thor_q.inverted() @ sq)),
        (ta, "rotation_quaternion", orient(rest[ta], sq.inverted() @ tq)),
        (ft, "rotation_quaternion", orient(rest[ft], tq.inverted() @ rot(Y, 38 * air))),
        (
            ft,
            "location",
            rest[ft].inverted() @ (tq.inverted() @ (foot - pos_a)) * SCALE,
        ),
    ]


def refine_contacts(rest, lut):
    """Sample the hock IK at 960 Hz where the leg approaches full extension."""
    zones = (
        (HOP - PUSH - 0.012, HOP, V((0, 0, 0))),
        (HOP + AIR, HOP + AIR + BRAKE + 0.012, ALONG * H_END),
        (TO - 0.045, TO, ALONG * H_END),
        (TD, TD + 0.045, ARRIVAL),
    )
    for lo, hi, anchor in zones:
        for tick in range(math.ceil(lo * FPS * 8), math.floor(hi * FPS * 8) + 1):
            frame = tick / 8
            if frame.is_integer():
                continue
            n = int(frame)
            alpha = frame - n

            def sample(bone, prop):
                vals = lut.val[bone, prop]
                return V(vals[n]).lerp(V(vals[n + 1]), alpha)

            root = sample("Motion", "location") / SCALE
            bodyofs = rest["Thorax"] @ sample("Thorax", "location") / SCALE
            local = Quaternion(sample("Thorax", "rotation_quaternion")).normalized()
            thor = rest["Thorax"] @ local @ rest["Thorax"].inverted()
            air = state(frame / FPS)[1]
            for side in (-1, 1):
                target = legs(side)[2] + anchor - root
                for bone, prop, value in leg_channels(
                    rest, side, thor, bodyofs, target, air
                ):
                    key = (bone, prop)
                    if (
                        prop == "rotation_quaternion"
                        and value.dot(Quaternion(lut.val[key][n])) < 0
                    ):
                        value.negate()
                    lut.extra.setdefault(key, {})[frame] = list(value)


class Curves:
    def __init__(self):
        self.val = {}
        self.prev = {}
        self.extra = {}

    def add(self, bone, prop, val):
        key = (bone, prop)
        a = list(val)
        if prop == "rotation_quaternion":
            previous = self.prev.get(key)
            if previous is not None and sum(x * y for x, y in zip(previous, a)) < 0:
                a = [-x for x in a]
            self.prev[key] = a
        self.val.setdefault(key, []).append(a)


def dance(rig, guides, call):
    rest = {b.name: b.matrix_local.to_quaternion() for b in rig.data.bones}
    lut = Curves()
    total = round(DURATION * FPS) + 1
    elastic = feather_response(total)
    for f in range(total):
        t = f / FPS
        root, air, deploy, phase, wave, fold = state(t)
        events = feather_events(t)
        pitch = -22 * air - 5.2 * smooth(TO - 0.18, TO - 0.04, t) * (
            1 - smooth(TO - 0.03, TO + 0.09, t)
        )
        pitch += 3.2 * smooth(TD - 0.13, TD, t) * (1 - smooth(TD, TD + 0.18, t))
        pitch += 1.15 * math.sin(t * math.tau * 0.84) * (1 - air) + 1.35 * wave * air
        breath = 0.27 * math.sin(t * math.tau * 1.16) * (1 - air)
        thor_q = rot(Y, pitch)
        bodyofs = Z * breath
        lut.add("Motion", "location", root * SCALE)
        lut.add("Thorax", "location", rest["Thorax"].inverted() @ bodyofs * SCALE)
        lut.add("Thorax", "rotation_quaternion", orient(rest["Thorax"], thor_q))
        yaw = hermite(
            t,
            [
                (0, 5, 0),
                (0.36, 5, 0),
                (0.43, 19, 0),
                (0.89, 19, 0),
                (1.00, -13, 0),
                (1.59, -13, 0),
                (1.70, 8, 0),
                (2.25, 8, 0),
                (2.36, -8, 0),
                (2.95, -8, 0),
                (3.04, 13, 0),
                (3.45, 13, 0),
                (3.56, 0, 0),
                (4.93, 0, 0),
                (5.13, 7, 0),
                (5.36, 7, 0),
                (5.48, -11, 0),
                (6, -11, 0),
            ],
        )
        tilt = 3.2 * math.sin(t * 2.25) + 1.4 * math.sin(t * 6.3)
        hq = (
            rot(Z, yaw * (1 - air))
            @ rot(X, tilt * (1 - air))
            @ rot(Y, -pitch * 0.52 + (1 - air) * 1.3 * math.sin(t * 3.2))
        )
        lut.add("Head", "rotation_quaternion", orient(rest["Head"], hq))
        amp = float(np.interp(t, np.arange(len(call)) / FPS, call, right=0))
        lut.add(
            "Mandible",
            "rotation_quaternion",
            orient(rest["Mandible"], rot(Y, -14.5 * amp)),
        )
        tail_f = deploy * (
            0.32 + 0.57 * smooth(TD - 0.28, TD - 0.055, t)
        ) + 0.21 * math.sin(math.pi * clamp((t - HOP) / AIR))
        tail_q = rot(
            Y,
            -2.3 * math.sin(t * 5.1) * (1 - air)
            + 3.8 * air * math.cos(phase * math.tau - 0.55)
            + 6 * tail_f,
        )
        lut.add("Tail", "rotation_quaternion", orient(rest["Tail"], tail_q))
        for g in guides:
            key = g["key"]
            tr = g["tract"]
            if tr == "R":
                q = g["qc"].slerp(g["qo"], tail_f) @ g["qc"].inverted()
                lut.add(key, "rotation_quaternion", orient(rest[key], q))
            else:
                rotation, location = flight_feather_channels(
                    rest, g, f, deploy, fold, events, elastic
                )
                lut.add(key, "rotation_quaternion", rotation)
                lut.add(key, "location", location)
        for s in (-1, 1):
            sf = name_side(s)
            wing = "Wing" + sf
            lid = "Blink" + sf
            thickness = 1.0 - 0.995 * smooth(0.006, 0.31, deploy)
            lut.add("Folded scapulars" + sf, "scale", (thickness,) * 3)
            angle = (9 + 36 * wave) * deploy
            if TO - 0.082 < t < TO:
                angle = 45 * deploy
            angle += 13 * smooth(TD - 0.11, TD, t) * (1 - smooth(TD, TD + 0.10, t))
            wq = rot(X, s * angle) @ rot(Y, -5.0 * deploy * math.sin(phase * math.tau))
            lut.add(wing, "rotation_quaternion", orient(rest[wing], wq))
            e, n, h, up = eye(s)
            sgn = 1 if h.cross(n).dot(up) > 0 else -1
            lut.add(
                lid,
                "rotation_quaternion",
                orient(rest[lid], rot(h, sgn * 148 * blink(t))),
            )
            a0 = legs(s)[2]
            # Hindlimbs stay on the perch until toe-off; toes reach the arriving perch before load transfer.
            if t < HOP:
                foot = a0 - root
            elif t < HOP + AIR:
                u = (t - HOP) / AIR
                comp = ALONG * (H_END * smooth(0, 1, u)) - ALONG * perch_hop(t)[0]
                foot = (
                    a0
                    + comp
                    + Z * (3.4 * math.sin(math.pi * u) - (-7.4 + 0.5 * VZ * PUSH))
                )
            elif t < TO:
                foot = a0 + ALONG * H_END - root
            elif t < TD:
                lift = smooth(TO, TO + 0.115, t) * (1 - smooth(TD - 0.12, TD, t))
                departure = a0 - ALONG * 0 - FORWARD * 11.1 - Z * 4.15
                approach = a0 + FORWARD * (-10 * (1 - smooth(TD - 0.16, TD, t)) + 1.8)
                foot = (
                    departure.lerp(approach, smooth(TO + 0.05, TD - 0.105, t))
                    + V((13, s * 0.2, 24)) * lift
                )
            else:
                foot = a0 + ARRIVAL - root
            for key, prop, value in leg_channels(rest, s, thor_q, bodyofs, foot, air):
                lut.add(key, prop, value)
            for digit in ("I", "II", "III", "IV"):
                key = "Digit " + digit + sf
                opening = air * (1 if digit == "I" else -1)
                lut.add(
                    key,
                    "rotation_quaternion",
                    orient(rest[key], rot(ALONG, opening * 23)),
                )
    refine_contacts(rest, lut)
    return lut


def write_action_curves(bag, lut, begin, end, freeze=False):
    N = end - begin + 1
    standard_frames = np.arange(1, N + 1, dtype=np.float32)
    for (bone, prop), allvals in lut.val.items():
        vals = np.array(allvals[begin : end + 1], dtype=np.float64)
        frame = standard_frames
        extras = [
            (time - begin + 1, val)
            for time, val in lut.extra.get((bone, prop), {}).items()
            if begin < time < end
        ]
        if extras:
            extra_times, extra_values = zip(*extras)
            frame = np.concatenate((frame, np.asarray(extra_times, dtype=np.float32)))
            vals = np.concatenate((vals, np.asarray(extra_values, dtype=np.float64)))
            order = np.argsort(frame)
            frame = frame[order]
            vals = vals[order]
        if bone == "Motion" and prop == "location":
            if freeze:
                vals[:] = 0
            elif begin:
                vals -= vals[0].copy()
        for idx, row in enumerate(vals.T):
            default = (
                1
                if prop == "scale" or (prop == "rotation_quaternion" and idx == 0)
                else 0
            )
            eps = 1.5e-7 if prop == "location" else 1.0e-6
            if np.max(abs(row - default)) < eps:
                continue
            d = np.diff(row) / np.diff(frame)
            keep = np.r_[True, abs(np.diff(d)) > eps, True]
            values = np.column_stack((frame[keep], row[keep])).astype(np.float32)
            fc = bag.fcurves.new(
                'pose.bones["' + bone + '"].' + prop, index=idx, group_name=bone
            )
            keys = fc.keyframe_points
            keys.add(len(values))
            keys.foreach_set("co", values.ravel())
            for key in keys:
                key.interpolation = "LINEAR"
            fc.update()


def make_action(rig, name, lut, begin, end, freeze=False):
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    slot = action.slots.new(id_type="OBJECT", name=rig.name)
    strip = action.layers.new("Performance").strips.new(type="KEYFRAME")
    bag = strip.channelbag(slot, ensure=True)
    write_action_curves(bag, lut, begin, end, freeze)
    action.use_frame_range = True
    action.frame_start = 1
    action.frame_end = end - begin + 1
    return action, slot


def install(rig, guides, call):
    curves = dance(rig, guides, call)
    last = round(DURATION * FPS)
    action, slot = make_action(rig, "00 • Woodland encounter", curves, 0, last)
    rig.animation_data_create()
    rig.animation_data.action = action
    rig.animation_data.action_slot = slot
    for name, a, b, freeze in CLIP_SPECS:
        make_action(rig, name, curves, round(a * FPS), round(b * FPS), freeze)
    return action


def replace_baked_channels(specs, lut):
    """Replace the authored channels present in the supplied curve set."""
    actions = [
        (bpy.data.actions[name], round(a * FPS), round(b * FPS)) for name, a, b in specs
    ]
    bags = [
        (action.layers[0].strips[0].channelbag(action.slots[0]), a, b)
        for action, a, b in actions
    ]
    paths = {f'pose.bones["{key}"].{prop}' for key, prop in lut.val}
    for bag, a, b in bags:
        for curve in tuple(bag.fcurves):
            if curve.data_path in paths:
                bag.fcurves.remove(curve)
        write_action_curves(bag, lut, a, b)
    return tuple(action for action, _, _ in actions)


def rebake_flight_feathers(rig):
    """Refresh flight-event feather channels in a master with baked actions."""
    _, flight_guides = layout()
    _, mantle_guides = mantle_layout()
    guides = [guide for guide in flight_guides if guide["tract"] in ("A", "P", "S")]
    guides.extend(mantle_guides)
    rest = {
        guide["key"]: rig.data.bones[guide["key"]].matrix_local.to_quaternion()
        for guide in guides
    }
    specs = [("00 • Woodland encounter", 0, DURATION)]
    specs.extend(
        (name, a, b)
        for name, a, b, _ in CLIP_SPECS
        if name.startswith(("03 •", "05 •"))
    )
    last = round(DURATION * FPS)
    elastic = feather_response(last + 1)
    lut = Curves()
    for f in range(last + 1):
        t = f / FPS
        _, _, deploy, _, _, fold = state(t)
        events = feather_events(t)
        for guide in guides:
            rotation, location = flight_feather_channels(
                rest, guide, f, deploy, fold, events, elastic
            )
            lut.add(guide["key"], "rotation_quaternion", rotation)
            lut.add(guide["key"], "location", location)
    return replace_baked_channels(specs, lut)


def rebake_leg_reach(rig):
    """Keep the perch contact targets and refresh only the shank-to-foot chain."""
    full = dance(rig, (), np.zeros(1))
    legs_only = Curves()
    for key, values in full.val.items():
        if key[0].startswith(("Tibiotarsus.", "Tarsometatarsus.", "Foot.")):
            legs_only.val[key] = values
            if key in full.extra:
                legs_only.extra[key] = full.extra[key]
    specs = [("00 • Woodland encounter", 0, DURATION)]
    specs.extend((name, a, b) for name, a, b, _ in CLIP_SPECS)
    return replace_baked_channels(specs, legs_only)
