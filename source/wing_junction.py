"""Anchor the proximal wing and layer scapular and axillary feathers across its root."""

import math
import random

import numpy as np

from anatomy import body_weights
from feathers import MANTLE as MANTLE_STATIONS, mantle_layout, mantle_point, web_name
from morphology import MM, OX, OY, place, profile, smooth, theta_at, uv_at
from scene_tools import Batch, V


MANTLE = "Scapular and lesser-covert mantle"
DORSAL = "Open wing | dorsal marginal and lesser coverts"
SCAPULARS = "Wing junction | scapular bridge feathers"
AXILLARIES = "Wing junction | axillary coverts"
REFERENCE = "https://jcsites.juniata.edu/faculty/yohn/birdlab.htm"
FEATHER_REFERENCE = "https://academy.allaboutbirds.org/feathers-article/"
MARKER = "Shoulder articulation and body attachment"
PAD_STATIONS = np.asarray(MANTLE_STATIONS).T


def bilateral_weights(u, v, side, root=True):
    i, j = min(7, int(8 * u)), min(1, int(2 * v))
    a, b = 8 * u - i, 2 * v - j
    q00, q10 = web_name(i, j, side), web_name(i + 1, j, side)
    q01, q11 = web_name(i, j + 1, side), web_name(i + 1, j + 1, side)
    body = .88 * (1 - smooth(.00, .25, u)) if root else 0.0
    if body > 0:
        # A triangle within the control patch leaves a fourth slot for Thorax.
        # This keeps native and portable four-influence skinning equivalent.
        if a + b <= 1:
            weight = {q00: 1 - a - b, q10: a, q01: b}
        else:
            weight = {q11: a + b - 1, q01: 1 - a, q10: 1 - b}
        weight = {key: w * (1 - body) for key, w in weight.items()}
        weight["Thorax"] = body
        return weight
    return {q00: (1 - a) * (1 - b), q10: a * (1 - b), q01: (1 - a) * b, q11: a * b}


def cross_fade(anchors, wing, alpha):
    if isinstance(anchors, str):
        anchors = {anchors: 1.0}
    grouped = {key: w * (1 - alpha) for key, w in anchors.items()}
    for key, w in wing.items():
        grouped[key] = grouped.get(key, 0.0) + alpha * w
    ordered = sorted(grouped.items(), key=lambda pair: -pair[1])[:4]
    total = sum(w for _, w in ordered)
    return {key: w / total for key, w in ordered if w > .0001}


def root_rebind(obj):
    """Rebind the mantle lattice inside its first two wing segments only."""
    if obj.get(MARKER):
        return 0
    mesh = obj.data
    changed = 0
    # The existing chord weights recover the exact location even on a cambered
    # dorsal feather, where reading v from the bind height would be ambiguous.
    chord = [(int(group.name.split(".")[1]) - 1) / 2 for group in obj.vertex_groups]
    pools = {}
    for vert in mesh.vertices:
        p = vert.co * 1000
        u = (p.x / MM + OX - 390) / 628
        if not -.0001 <= u < .25:
            continue
        u = max(0, u)
        sf = -1 if p.y < 0 else 1
        v = min(1, max(0, sum(chord[group.group] * group.weight for group in vert.groups)))
        for index in tuple(group.group for group in vert.groups):
            obj.vertex_groups[index].remove([vert.index])
        for name, weight in bilateral_weights(u, v, sf).items():
            if weight > .0001:
                pools.setdefault(name, []).append((vert.index, weight))
        changed += 1
    for name, samples in pools.items():
        group = obj.vertex_groups.get(name) or obj.vertex_groups.new(name=name)
        for index, value in samples:
            group.add([index], value, "REPLACE")
    obj[MARKER] = "The proximal quarter is anchored into the thorax; the binding grades into the existing wing controls."
    return changed


def bury_forward_mantle_edge(obj):
    """Carry the exposed edge inside the shoulder when the mantle unfolds."""
    opened = obj.data.shape_keys.key_blocks["Deployed open-wing contours"]
    values = np.empty(len(opened.data) * 3, dtype=np.float32)
    opened.data.foreach_get("co", values)
    patch = values.reshape(2, 81, 25, 3)
    for i in range(7):
        span = 1 - smooth(.012, .075, i / 80)
        for j in range(25):
            v = j / 24
            chord = smooth(.09, .29, v) * (1 - smooth(.60, .82, v))
            inward = .0024 * span * chord
            patch[0, i, j, 1] += inward
            patch[1, i, j, 1] -= inward
    opened.data.foreach_set("co", values)
    obj.data.update()


def body_site(v, side, top):
    x = 5.8 - 18.8 * v
    z = (66.8 + 2.58 * math.sin(math.pi * v)) if top else (62.7 - 1.5 * math.sin(math.pi * v))
    py = OY - z / MM
    theta = theta_at(x / MM + OX, py, side)
    p = V(place(py, theta))
    return p, body_weights(p)


def lateral_site(point, side):
    py = OY - point.z / MM
    px = point.x / MM + OX
    front, rear, _ = profile(py)
    theta = theta_at(min(rear - .02, max(front + .02, px)), py, side)
    y = abs(place(py, theta)[1])
    return px, py, y, uv_at(py, theta)


def rest_position(p, side, rise):
    px, py, body, _ = lateral_site(p, side)
    y = max(.1, body - .66)
    if rise > 0:
        # A narrow ring of overlapping coverts crosses the folded skin join.
        # Its distal ends settle onto the existing folded feather envelope.
        u = (px - 390) / 628
        if 0 <= u <= .36:
            low = np.interp(u, PAD_STATIONS[0], PAD_STATIONS[1])
            high = np.interp(u, PAD_STATIONS[0], PAD_STATIONS[2])
            v = (py - low) / (high - low)
            mix = smooth(0, .033, u) * smooth(0, .10, v) * (1 - smooth(.78, 1, v))
            if mix > 0:
                wing, _ = mantle_point(u, v, side)
                cloth = abs(wing.y) - 2.15 + .12 * math.sin(math.pi * u) * math.sin(math.pi * v)
                y = max(y, y + mix * (cloth - y))
        y -= .20 * rise
        p.y = y * side
    else:
        p.y = side * min(abs(p.y), y)
    return p


def vane_rows(top):
    if top:
        return ((13, .10, .83, .111, .24), (13, .08, .86, .144, .36))
    return ((11, .18, .85, .069, .19), (9, .15, .88, .105, .26))


def junction_vanes(batch, deployed, top, portable):
    rng = random.Random(82107 if top else 82189)
    count = 0
    axial = np.linspace(0, 1, 10 if portable else 16)
    for sf in (-1, 1):
        for layer, (units, first, last, reach, lift) in enumerate(vane_rows(top)):
            for stripe in np.linspace(first, last, units):
                v0 = stripe + rng.uniform(-.023, .023)
                tip_u = reach + rng.uniform(-.014, .026)
                width = rng.uniform(.041, .065)
                bias = rng.uniform(-.034, .038)
                crowning = rng.uniform(.83, 1.11) * lift
                field = []
                for distance in axial:
                    taper = .045 + .955 * math.sin(math.pi * (.19 + .81 * distance)) ** .59
                    join = smooth(.04, .98, distance)
                    row = []
                    for lateral in (-1.0, -.68, -.35, 0, .35, .68, 1.0):
                        v = max(.015, min(.986, v0 + bias * distance + width * lateral * taper * (.88 if lateral < 0 else 1)))
                        root, anchor = body_site(v, sf, top)
                        tip, _ = mantle_point(tip_u, v, sf)
                        tip.z += .38 if top else -.91
                        tip.y += sf * (.28 if top else -.45)
                        y = root.lerp(tip, join)
                        blend = cross_fade(anchor, bilateral_weights(tip_u, v, sf), smooth(.13, 1, distance))
                        # The first part starts under the coat. Each plume exits
                        # with a softly cambered tip that rides its wing segment.
                        bell = math.sin(math.pi * distance) * (1 - .60 * lateral * lateral)
                        y.y += sf * (-.62 * (1 - distance) + .10 * bell)
                        y.z += (1 if top else -1) * (crowning * bell + .08 * distance)
                        # Per-point registration preserves the texel density as
                        # the feather grows away from the body instead of using
                        # a single root colour for the whole blade.
                        painted = y.copy()
                        painted.z = max(painted.z, 64.8 if top else 63.5)
                        _, _, _, pigment = lateral_site(painted, sf)
                        raised = 0.0
                        if top and layer == 0:
                            raised = 1.12 * smooth(.17, .52, distance) * (1 - smooth(.80, 1.02, distance))
                            raised *= .89 + .11 * bell
                        closed = rest_position(y - V((0, sf * (1.20 + .43 * distance), .20 if top else -.26)), sf, raised)
                        deployed.append(tuple(y * .001))
                        row.append(batch.v(closed, blend, pigment))
                    field.append(row)
                batch.grid(field, reverse=(sf < 0) != top)
                count += 1
    return count


def let_feathers_open(obj, rig, coords):
    obj.shape_key_add(name="Basis")
    key = obj.shape_key_add(name="Wing root opens and releases")
    key.data.foreach_set("co", np.asarray(coords, dtype=np.float32).ravel())
    _, guides = mantle_layout()
    witness = next(g for g in guides if g["key"] == web_name(8, 0, -1))
    rest = rig.pose.bones[witness["key"]].bone.matrix_local.to_quaternion()
    delta = (rest.inverted() @ (witness["b"] - witness["a"])) * .001
    axis = max(range(3), key=lambda index: abs(delta[index]))
    driver = key.driver_add("value").driver
    driver.type = "SCRIPTED"
    position = driver.variables.new()
    position.name = "unfold"
    position.type = "SINGLE_PROP"
    position.targets[0].id = rig
    position.targets[0].data_path = f'pose.bones["{witness["key"]}"].location[{axis}]'
    driver.expression = f"min(max((unfold / {delta[axis]:.10f} - .10) / .57, 0), 1)"


def install_wing_junction(scene, rig, portable=False):
    """Add root skinning and soft overlap after the existing wing treatments."""
    if SCAPULARS in scene.objects and AXILLARIES in scene.objects:
        return scene.objects[SCAPULARS], scene.objects[AXILLARIES]
    mantle = scene.objects[MANTLE]
    root_rebind(mantle)
    bury_forward_mantle_edge(mantle)
    root_rebind(scene.objects[DORSAL])
    pigment = scene.objects["Continuous contour surface"].data.materials[0].copy()
    pigment.name = "Wing junction | soft contour grain"
    for node in pigment.node_tree.nodes:
        if node.type == "BUMP":
            node.inputs["Distance"].default_value *= .32
    collection = mantle.users_collection[0]
    output = []
    for name, top in ((SCAPULARS, True), (AXILLARIES, False)):
        batch, opened = Batch(), []
        count = junction_vanes(batch, opened, top, portable)
        obj = batch.finish(name, collection, [pigment], rig)
        let_feathers_open(obj, rig, opened)
        obj["Feathers"] = count
        obj["Avian scapular and axillary reference"] = REFERENCE
        obj["Feather overlap reference"] = FEATHER_REFERENCE
        output.append(obj)
    return tuple(output)
