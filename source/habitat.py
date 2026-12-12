"""Photographed woodland illumination, willow bark and a continuous gripping surface."""

import math, random
from mathutils import noise
from scene_tools import *
from anatomy import ALONG, ACROSS
from morphology import smooth
from motion import state, ARRIVAL, DURATION, FPS, TO, TD


def setting(col, scene):
    world = bpy.data.worlds.new("Woodland • forest slope")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    n = nt.nodes
    ln = nt.links
    bg = n.get("Background")
    bg.inputs["Strength"].default_value = 0.44
    coord = n.new("ShaderNodeTexCoord")
    mapping = n.new("ShaderNodeMapping")
    mapping.inputs["Rotation"].default_value[2] = math.radians(83)
    ln.new(coord.outputs["Generated"], mapping.inputs["Vector"])
    env = n.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(str(ASSETS / "Forest slope.hdr"))
    ln.new(mapping.outputs["Vector"], env.inputs["Vector"])
    ln.new(env.outputs[0], bg.inputs[0])
    if (ASSETS / "Forest canopy bokeh.jpg").exists():
        plate = n.new("ShaderNodeTexImage")
        plate.image = bpy.data.images.load(str(ASSETS / "Forest canopy bokeh.jpg"))
        plate.extension = "EXTEND"
        crop = n.new("ShaderNodeMapping")
        crop.name = "Distant canopy framing"
        crop.inputs["Scale"].default_value = (0.17, 0.2267, 1)
        crop.inputs["Location"].default_value = (0.255, 0.4467, 0)
        ln.new(coord.outputs["Window"], crop.inputs[0])
        ln.new(crop.outputs[0], plate.inputs[0])
        back = n.new("ShaderNodeBackground")
        back.inputs[1].default_value = 0.87
        ln.new(plate.outputs[0], back.inputs[0])
        switch = n.new("ShaderNodeMixShader")
        lp = n.new("ShaderNodeLightPath")
        ln.new(lp.outputs["Is Camera Ray"], switch.inputs[0])
        ln.new(bg.outputs[0], switch.inputs[1])
        ln.new(back.outputs[0], switch.inputs[2])
        ln.new(switch.outputs[0], n.get("World Output").inputs[0])
    material_bark = material(
        "Willow | scanned bark", (0.12, 0.08, 0.044), 0.86, 1.45, "Willow bark.jpg"
    )
    nt = material_bark.node_tree
    im = nt.nodes.new("ShaderNodeTexImage")
    im.image = bpy.data.images.load(
        str(ASSETS / "Willow bark normal.jpg"), check_existing=True
    )
    im.image.colorspace_settings.name = "Non-Color"
    normal = nt.nodes.new("ShaderNodeNormalMap")
    normal.inputs["Strength"].default_value = 0.63
    nt.links.new(im.outputs[0], normal.inputs["Color"])
    nt.links.new(normal.outputs[0], nt.nodes.get("Principled BSDF").inputs["Normal"])
    lich = [
        material("Foliose lichen | " + x, c, 0.94)
        for x, c in [
            ("sage", (0.18, 0.208, 0.117)),
            ("ash", (0.233, 0.249, 0.18)),
            ("ochre", (0.25, 0.242, 0.074)),
        ]
    ]
    mossmat = [
        material("Bryophytes | " + x, c, 0.84)
        for x, c in [
            ("shadow", (0.042, 0.063, 0.018)),
            ("leaf tips", (0.113, 0.154, 0.039)),
        ]
    ]
    rng = random.Random(154)

    def surface(t, angle):
        distance = max(0, abs(t - 21) - 61)
        outer = 1 - math.exp(-distance * 0.025)
        center = (
            ALONG * t
            + ACROSS * (outer * (3.8 * math.sin(t * 0.018) + t * 0.025))
            + Z * (-10 + outer * (2.4 * math.sin(t * 0.021) - t * 0.085))
        )
        width = 10 + outer * (1.8 * math.sin(t * 0.027) - 0.011 * t)
        procedural = noise.noise_vector(
            V((math.cos(angle) * 1.65, math.sin(angle) * 1.65, t * 0.033))
        ).x
        radius = width + (0.12 + 0.68 * outer) * procedural
        return (
            center
            + ACROSS * (math.sin(angle) * radius)
            + Z * (math.cos(angle) * radius)
        )

    bark = Batch()
    grid = []
    for i in range(223):
        t = -262 + i * 2.55
        row = []
        for j in range(69):
            a = math.tau * j / 68
            row.append(bark.v(surface(t, a), uv=(j / 68 * 0.69, t / 115)))
        grid.append(row)
    bark.grid(grid, reverse=True)
    # Bud-bearing side shoot, with UVs following its growth axis.
    for stem, (st, ang) in enumerate([(-61, -0.63), (103, 1.05), (-104, -1.0)]):
        root = surface(st, ang)
        pts = [root]
        direction = (
            ALONG * (-1 if stem != 1 else 1) * 0.50
            + ACROSS * (-0.57 if stem == 0 else 0.52)
            + Z * 0.57
        )
        for i in range(1, 15):
            pts.append(
                root
                + direction * (i * 3.8)
                + ACROSS * (math.sin(i * 0.18) * 2.0)
                + Z * (0.018 * i * i)
            )
        tube(bark, pts, [2.55 * (1 - i / 15) + 0.24 for i in range(15)], None, 0, 12)
    buds = Batch()
    for idx, (st, ang) in enumerate([(-61, -0.63), (103, 1.05), (-104, -1.0)]):
        r0 = surface(st, ang)
        direction = (
            ALONG * (-1 if idx != 1 else 1) * 0.50
            + ACROSS * (-0.57 if idx == 0 else 0.52)
            + Z * 0.57
        )
        for t in (8, 12, 14):
            c = (
                r0
                + direction * (t * 3.8)
                + ACROSS * (math.sin(t * 0.18) * 2)
                + Z * (0.018 * t * t)
            )
            axis = (
                direction + Z * 0.5 + ACROSS * (0.55 if t == 12 else -0.35)
            ).normalized()
            side = axis.cross(ALONG).normalized()
            backvec = axis.cross(side)
            ellipsoid(
                buds,
                c + axis * 0.95,
                (side, backvec, axis),
                (0.79, 0.71, 1.83),
                None,
                0,
                12,
                8,
            )
    budmat = material("Willow | russet bud scales", (0.104, 0.053, 0.021), 0.59)
    budob = buds.finish("Willow | dormant buds", col, [budmat])
    wood = bark.finish("Willow | take-off perch", col, [material_bark])
    lichb = Batch()
    moss = Batch()
    for patch in range(86):
        t0 = rng.uniform(-169, 206)
        a0 = rng.uniform(-1.6, 1.6)
        for j in range(rng.randrange(5, 21)):
            t = t0 + rng.gauss(0, 2.4)
            a = a0 + rng.gauss(0, 0.2)
            p = surface(t, a)
            nr = (ACROSS * math.sin(a) + Z * math.cos(a)).normalized()
            side = nr.cross(ALONG).normalized()
            rad = rng.uniform(0.22, 1.42)
            N = rng.randrange(7, 12)
            phase = rng.random() * 6
            ids = []
            mid = lichb.v(p + nr * 0.15)
            for k in range(N):
                w = math.tau * k / N
                rr = rad * (
                    0.79 + 0.18 * math.cos(w * 3 + phase) + rng.uniform(-0.16, 0.16)
                )
                q = (
                    p
                    + ALONG * rr * math.cos(w)
                    + side * rr * math.sin(w)
                    + nr * rng.uniform(0.07, 0.23)
                )
                ids.append(lichb.v(q))
            slot = rng.choices([0, 1, 2], weights=[7, 5, 1])[0]
            for k in range(N):
                lichb.face(mid, ids[k], ids[(k + 1) % N], slot=slot)
    for patch in range(39):
        t0 = rng.uniform(-162, 194)
        a0 = rng.uniform(-1.19, 1.08)
        if abs(t0) < 13 and abs(a0) < 0.8:
            continue
        for j in range(rng.randrange(18, 77)):
            t = t0 + rng.gauss(0, 2.2)
            a = a0 + rng.gauss(0, 0.17)
            p = surface(t, a)
            n = ACROSS * math.sin(a) + Z * math.cos(a)
            h = rng.uniform(0.33, 1.75)
            d = n * h + ALONG * rng.uniform(-0.52, 0.52)
            v = ALONG * rng.uniform(0.050, 0.18)
            i0 = moss.v(p - v)
            i1 = moss.v(p + v)
            i2 = moss.v(p + d * 0.68 + v * 0.64)
            i3 = moss.v(p + d * 0.68 - v * 0.64)
            tip = moss.v(p + d + ACROSS * rng.uniform(-0.28, 0.28))
            moss.face(i0, i1, i2, i3, slot=0)
            moss.face(i2, tip, i3, slot=j % 2)
    lichob = lichb.finish("Willow | foliose lichen", col, lich)
    mossob = moss.finish("Willow | small moss cushions", col, mossmat)
    for ob in (wood, lichob, mossob, budob):
        duplicate = ob.copy()
        duplicate.name = ob.name.replace("take-off", "landing") + " • far perch"
        duplicate.location = ARRIVAL * SCALE
        col.objects.link(duplicate)


def camera_lighting(scene, col, animate=True):
    camera_data = bpy.data.cameras.new("85 mm woodland portrait")
    cam = bpy.data.objects.new("Camera | woodland encounter", camera_data)
    col.objects.link(cam)
    scene.camera = cam
    cam.data.lens = 88
    cam.data.clip_start = 0.006
    cam.data.clip_end = 100
    cam.data.dof.use_dof = True
    cam.data.dof.aperture_fstop = 32.0
    cam.data.dof.aperture_blades = 9
    cam.data.dof.focus_distance = 0.46
    crop = scene.world.node_tree.nodes.get("Distant canopy framing")
    if crop:
        drv = crop.inputs["Location"].driver_add("default_value", 0).driver
        v = drv.variables.new()
        v.name = "camera_x"
        v.type = "TRANSFORMS"
        v.targets[0].id = cam
        v.targets[0].transform_type = "LOC_X"
        v.targets[0].transform_space = "WORLD_SPACE"
        drv.expression = ".255+camera_x*.017"
    lights = []
    for name, ofs, energy, size, tint in [
        ("Canopy light", (-136, -168, 224), 0.70, 0.19, (1, 0.91, 0.77)),
        ("Cool sky", (-115, 82, 131), 0.26, 0.23, (0.77, 0.86, 1)),
        ("Ground bounce", (-55, -35, -83), 0.14, 0.19, (0.88, 0.83, 0.72)),
        ("Leaf-filtered rim", (104, 85, 155), 0.40, 0.175, (1, 0.88, 0.64)),
    ]:
        l = bpy.data.lights.new(name, "AREA")
        l.energy = energy
        l.shape = "DISK"
        l.size = size
        l.color = tint
        o = bpy.data.objects.new(name, l)
        col.objects.link(o)
        lights.append((o, V(ofs)))

    def pose(t):
        root, air, deploy, phase, wave, fold = state(t)
        transit = smooth(TO - 0.28, TO - 0.020, t) * (
            1 - smooth(TD + 0.015, TD + 0.35, t)
        )
        follow = root.copy()
        # Camera follows the lateral hop gently and tracks the free flight.
        if t < TO - 0.22:
            follow *= 0.65
            follow.z = root.z * 0.95
        elif t < TO:
            follow *= 0.65 + 0.35 * smooth(TO - 0.22, TO, t)
        offset = V((-188, -379, 99)).lerp(V((-272, -565, 209)), transit)
        target = V((10, 0, 45)).lerp(V((1.5, 0, 60)), transit) + follow
        cam.location = (target + offset) * SCALE
        look(cam, target)
        cam.data.dof.focus_distance = (
            cam.location - (root + V((-22, -12, 78))) * SCALE
        ).length
        for light, vec in lights:
            light.location = (root + vec) * SCALE
            look(light, root + V((0, 0, 46)))

    if animate:
        for f in sorted(
            set(range(1, round(DURATION * FPS) + 3, 3)) | {round(DURATION * FPS) + 1}
        ):
            pose((f - 1) / FPS)
            cam.keyframe_insert("location", frame=f)
            cam.keyframe_insert("rotation_euler", frame=f)
            cam.data.dof.keyframe_insert("focus_distance", frame=f)
            for light, _ in lights:
                light.keyframe_insert("location", frame=f)
                light.keyframe_insert("rotation_euler", frame=f)
    pose(0)
    return cam
