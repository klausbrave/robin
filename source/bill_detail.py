"""Articulated European robin bill. Parametric sections are measured in mm.

Adult outline and pigmentation follow the Aranzadi ageing plates (Blasco-Zumeta
and Heinze, species sheet 10990) and the Natural History Museum's adult robin
photographs. The geometry fits the original bill registration and jaw pivot.
The oral surfaces and recessed nares are anatomical reconstructions.
"""

import math
import random

import bmesh
import bpy
import numpy as np

from anatomy import surface, surface_normal
from morphology import OY, MM, uv_at
from scene_tools import Batch, V, material


ARANZADI = "https://www.blascozumeta.com/specie_files/10990_ENG_Erithacus_rubecula_aranzadi.pdf"
NHM = "https://www.nhm.ac.uk/discover/robin-erithacus-rubecula.html"
SPECIMEN_MEASUREMENTS = "https://www.benthamopenarchives.com/contents/pdf/TOOENIJ/TOOENIJ-8-39.pdf#page=2"
SINGING_REFERENCE = "https://commons.wikimedia.org/wiki/File:European_Robin_(erithacus_rubecula)_singing.jpg"
SINGING_PROFILE = "https://www.pexels.com/photo/european-robin-on-wood-18370111/"
UPPER_NAME = "Bill | upper rhamphotheca and palate"
LOWER_NAME = "Bill | lower rhamphotheca and oral floor"
TONGUE_NAME = "Bill | lingual surface"
COMMISSURE_NAME = "Bill | oral commissures and pharyngeal recess"

# Columns give axial fraction, half width, gape midline, upper and lower crown
# depth. The first stations are buried in the feather-line registration.
SECTIONS = np.array([
    (0.000, 2.82, 77.03, 2.44, 1.16),
    (0.120, 2.56, 77.09, 2.28, 1.08),
    (0.300, 2.13, 77.14, 1.92, 0.89),
    (0.470, 1.74, 77.16, 1.56, 0.69),
    (0.640, 1.30, 77.15, 1.13, 0.52),
    (0.800, 0.86, 77.11, 0.71, 0.36),
    (0.910, 0.48, 77.04, 0.39, 0.24),
    (0.973, 0.20, 76.96, 0.19, 0.13),
    (0.995, 0.06, 76.92, 0.07, 0.04),
])

# Original slot 4 also carries fourteen disconnected rictal bristle meshes.
OLD_HORN = "Bill | melanised rhamphotheca"
OLD_BILL_MATERIALS = {
    OLD_HORN,
    "Mandible | worn horn",
    "Gape and nares",
    "Bill | tomial edge",
}


def remove_original_bill(face):
    if face.data.users > 1:
        face.data = face.data.copy()
    slots = {mat.name: i for i, mat in enumerate(face.data.materials) if mat}
    old_slots = {slots[name] for name in OLD_BILL_MATERIALS & slots.keys()}
    horn = slots.get(OLD_HORN)
    mesh = bmesh.new()
    mesh.from_mesh(face.data)
    remaining = set(mesh.faces)
    discarded = []
    while remaining:
        first = remaining.pop()
        island = [first]
        for member in island:
            for edge in member.edges:
                for neighbour in edge.link_faces:
                    if neighbour in remaining:
                        remaining.remove(neighbour)
                        island.append(neighbour)
        is_bristle = len(island) == 12 and all(f.material_index == horn for f in island)
        if not is_bristle:
            discarded.extend(f for f in island if f.material_index in old_slots)
    bmesh.ops.delete(mesh, geom=discarded, context="FACES")
    mesh.to_mesh(face.data)
    mesh.free()
    face.data.update()
    face.name = "Face | legacy eye detail and rictal bristles" if any(
        polygon.material_index < 4 for polygon in face.data.polygons
    ) else "Face | rictal bristles"


def sample_sections(samples):
    """Monotone cubic interpolation of the authored cross sections."""
    stations = SECTIONS[:, 0]
    values = SECTIONS[:, 1:]
    widths = np.diff(stations)
    secants = np.diff(values, axis=0) / widths[:, None]
    tangents = np.zeros_like(values)
    tangents[[0, -1]] = secants[[0, -1]]
    for i in range(1, len(stations) - 1):
        left, right = secants[i - 1:i + 1]
        same_sign = left * right > 0
        a = (2 * widths[i] + widths[i - 1]) / 3
        b = (widths[i] + 2 * widths[i - 1]) / 3
        tangents[i, same_sign] = (a + b) / (a / left[same_sign] + b / right[same_sign])
    index = np.clip(np.searchsorted(stations, samples) - 1, 0, len(widths) - 1)
    interval = widths[index, None]
    t = (samples[:, None] - stations[index, None]) / interval
    return (
        (2 * t ** 3 - 3 * t ** 2 + 1) * values[index]
        + (t ** 3 - 2 * t ** 2 + t) * tangents[index] * interval
        + (-2 * t ** 3 + 3 * t ** 2) * values[index + 1]
        + (t ** 3 - t ** 2) * tangents[index + 1] * interval
    )


def naris_distance(axial, arch):
    # Signed slope of each slightly asymmetric nostril in curved surface space.
    a = axial - 0.382
    b = axial - 0.389
    near = (a / 0.052) ** 2 + ((arch - 0.208 - 0.37 * a) / 0.051) ** 2
    far = (b / 0.049) ** 2 + ((1 - arch - 0.214 - 0.36 * b) / 0.048) ** 2
    return np.sqrt(np.minimum(near, far))


def packed_texture(name, rgb, non_color=False):
    height, width, _ = rgb.shape
    image = bpy.data.images.new(name, width=width, height=height, alpha=False)
    image.colorspace_settings.name = "Non-Color" if non_color else "sRGB"
    rgba = np.ones((height, width, 4), dtype=np.float32)
    rgba[:, :, :3] = rgb
    image.pixels.foreach_set(np.clip(rgba, 0, 1).ravel())
    image.update()
    image.file_format = "PNG"
    image.pack()
    return image


def horn_material(upper):
    # Texture UVs follow the horn surface, with finer relief down its growth axis.
    width, height = 256, 1024
    u = np.linspace(0, 1, width)[None, :]
    v = np.linspace(0, 1, height)[:, None]
    rng = np.random.default_rng(4237 if upper else 7493)
    long_grain = sum(
        np.cos(math.tau * (rate * u + drift * v) + phase) / math.sqrt(rate)
        for rate, drift, phase in zip((11, 27, 46, 71, 99), (0.2, -0.42, 1.13, -0.7, 1.53), rng.uniform(0, math.tau, 5))
    )
    growth = np.cos(math.tau * (9 * v + 0.56 * np.sin(math.pi * u)))
    mottling = np.sin(math.tau * (2.47 * v + 1.21 * u)) * np.sin(math.tau * (1.91 * u - 0.73 * v))
    wear = sum(
        amount * np.cos(math.tau * (around * u + axis * v) + phase)
        for amount, around, axis, phase in (
            (0.38, 4.6, 3.8, 1.3), (0.24, -6.2, 6.4, 0.5),
            (0.15, 9.7, 9.1, 2.4), (0.12, -15.3, 10.9, 4.1),
            (0.06, 18.7, 21.2, 3.6), (0.05, -21.9, 31.4, 2.3),
        )
    )
    fine = rng.normal(0, 1, (height, width))
    rim = np.exp(-np.minimum(u, 1.0 - u) ** 2 / 0.028 ** 2) * (1 - 0.62 * v)
    base = np.exp(-((v - 0.08) / 0.18) ** 2)
    tip = np.exp(-((v - 0.93) / 0.16) ** 2)
    colour = np.array([0.194, 0.197, 0.194] if upper else [0.214, 0.196, 0.171])
    colour = colour + (0.009 * growth + 0.025 * long_grain + 0.014 * mottling + 0.004 * fine)[:, :, None]
    light_wear = np.clip(wear - 0.19, 0, 1) * (0.75 if upper else 0.45)
    colour += light_wear[:, :, None] * np.array([0.121, 0.126, 0.120])
    colour = colour + rim[:, :, None] * np.array([0.031, 0.026, 0.017])
    colour = colour + base[:, :, None] * np.array([0.013, 0.008, 0.004])
    colour = colour - 0.025 * tip[:, :, None]
    if upper:
        q = naris_distance(v, u)
        lumen = np.clip(1 - q ** 2, 0, 1) ** 0.45
        humid_rim = np.exp(-((q - 1.04) / 0.28) ** 2)
        colour = colour + 0.018 * humid_rim[:, :, None]
        colour = colour * (1 - 0.83 * lumen[:, :, None])
    # Finer detail is appearance only. The macro narial relief lives in the mesh.
    relief = 0.07 * long_grain + 0.011 * growth + 0.004 * fine
    dv, du = np.gradient(relief)
    normal = np.stack([-du * 4.0, -dv * 3.0, np.ones_like(du)], axis=2)
    normal /= np.linalg.norm(normal, axis=2)[:, :, None]
    tag = "Upper" if upper else "Lower"
    mat = material(f"Bill | {tag.lower()} keratin", (0.043, 0.034, 0.027), 0.63 if upper else 0.61, 1.49)
    tree = mat.node_tree
    shader = tree.nodes.get("Principled BSDF")
    shader.inputs["Specular IOR Level"].default_value = 0.39
    pigment = tree.nodes.new("ShaderNodeTexImage")
    pigment.image = packed_texture(f"Bill | {tag} keratin reflectance", colour)
    pigment.extension = "EXTEND"
    pigment.location = (-560, 180)
    texture = tree.nodes.new("ShaderNodeTexImage")
    texture.image = packed_texture(f"Bill | {tag} keratin microrelief", normal * 0.5 + 0.5, non_color=True)
    texture.extension = "EXTEND"
    texture.location = (-560, -80)
    tangent = tree.nodes.new("ShaderNodeNormalMap")
    tangent.uv_map = "Asset UV"
    tangent.inputs["Strength"].default_value = 0.58
    tangent.location = (-290, -90)
    # In the supplied adult profile the culmen catches a broken sky reflection.
    # The side walls remain dark and locally dull beside the recessed naris.
    ridge = np.exp(-((u - 0.5) / 0.19) ** 2)
    polish = ridge * (0.096 if upper else 0.048) + 0.14 * light_wear
    rough = np.clip((0.48 if upper else 0.54) - polish + .043 * wear + .016 * long_grain,
                    .25, .64)
    roughness = tree.nodes.new("ShaderNodeTexImage")
    roughness.image = packed_texture(
        f"Bill | {tag} keratin roughness", np.repeat(rough[:, :, None], 3, axis=2), non_color=True
    )
    roughness.extension = "EXTEND"
    roughness.location = (-560, -400)
    tree.links.new(pigment.outputs["Color"], shader.inputs["Base Color"])
    tree.links.new(roughness.outputs["Color"], shader.inputs["Roughness"])
    tree.links.new(texture.outputs["Color"], tangent.inputs["Color"])
    tree.links.new(tangent.outputs["Normal"], shader.inputs["Normal"])
    return mat


def finish_closed(batch, name, collection, mats, rig):
    obj = batch.finish(name, collection, mats, rig)
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(mesh, faces=list(mesh.faces))
    # The buried cross section is concave. Ear clipping stays within its rim.
    bmesh.ops.triangulate(
        mesh,
        faces=[face for face in mesh.faces if len(face.verts) > 4],
        ngon_method="EAR_CLIP",
    )
    mesh.to_mesh(obj.data)
    mesh.free()
    obj.data.update()
    return obj


def connect_sections(batch, rings, tip, outer_count, inside_slot=1):
    count = len(rings[0])
    for before, after in zip(rings, rings[1:]):
        for j in range(count):
            k = (j + 1) % count
            slot = inside_slot if j >= outer_count else 0
            batch.face(before[j], before[k], after[k], after[j], slot=slot)
    batch.face(*reversed(rings[0]), slot=inside_slot)
    for j in range(count):
        k = (j + 1) % count
        slot = inside_slot if j >= outer_count else 0
        batch.face(tip, rings[-1][j], rings[-1][k], slot=slot)


def shell(collection, rig, upper, horn, oral):
    batch = Batch()
    direction = 1 if upper else -1
    joint = "Head" if upper else "Mandible"
    length = 14.86 if upper else 14.65
    depth_index = 2 if upper else 3
    arch_steps = 72 if upper else 40
    oral_steps = 24
    axial = np.unique(np.r_[np.linspace(0, 0.995, 125 if upper else 85), SECTIONS[:, 0]])
    arches = np.linspace(0, 1, arch_steps + 1)
    nares = naris_distance(axial[:, None], arches[None, :]) if upper else None
    rings = []
    for i, (t, section) in enumerate(zip(axial, sample_sections(axial))):
        width, gape = section[:2]
        x = -31.28 - length * t
        crown = section[depth_index]
        edge = gape + direction * (0.035 + 0.011 * t)
        ring = []
        for j, u in enumerate(arches):
            theta = u * math.pi
            s, c = math.sin(theta), math.cos(theta)
            # Turn the cutting rim a fraction into the oral cavity and retain
            # a gently downcurved upper tip in side elevation.
            r = 0.0
            if upper:
                q = nares[i, j]
                r = -0.198 * math.exp(-(q / 0.78) ** 3) + 0.024 * math.exp(-((q - 1.12) / 0.24) ** 2)
            y = width * c + r * c
            z = edge + direction * (crown * s ** 0.90 + r * s)
            ring.append(batch.v((x, y, z), joint, (u, t)))
        for j in range(1, oral_steps):
            theta = math.pi * (1 - j / oral_steps)
            u = theta / math.pi
            s = math.sin(theta)
            # The palate and floor are continuous with the cutting margins.
            inset = crown * ((0.40 if upper else 0.28) * s ** 1.25 - 0.075 * math.sin(math.pi * s))
            ring.append(batch.v((x, width * math.cos(theta), edge + direction * inset), joint, (u, t)))
        rings.append(ring)
    tip = batch.v((-31.28 - length, 0, 76.914 + direction * (0.058 if upper else 0.050)), joint, (0.5, 1))
    connect_sections(batch, rings, tip, arch_steps)
    obj = finish_closed(batch, UPPER_NAME if upper else LOWER_NAME, collection, [horn, oral], rig)
    obj["Length (mm), including buried attachment"] = length
    return obj


def tongue(collection, rig):
    batch = Batch()
    bone = "Mandible"
    x_start, x_end = -31.95, -43.95
    samples = np.linspace(0, 1, 29)
    positions = x_start + samples * (x_end - x_start)
    axial = (-31.28 - positions) / 14.65
    section = sample_sections(axial)
    cut = section[:, 1] - (0.035 + 0.011 * axial)
    crown = section[:, 3]
    depth = crown * (0.17 - 0.10 * samples)
    centerline = cut - 0.28 * crown + 0.52 * depth
    rings = []
    for i, t in enumerate(samples[:-1]):
        width = 1.01 * (1 - t) ** 0.66 + 0.01
        row = []
        for j in range(24):
            theta = math.tau * j / 24
            point = (
                positions[i],
                width * math.cos(theta),
                centerline[i] + depth[i] * math.sin(theta),
            )
            row.append(batch.v(point, bone, (j / 24, t)))
        rings.append(row)
    tip = batch.v((x_end, 0, centerline[-1]), bone, (0.5, 1))
    connect_sections(batch, rings, tip, 24, inside_slot=0)
    tissue = material("Bill | subdued lingual tissue", (0.059, 0.030, 0.023), 0.35, 1.39)
    return finish_closed(batch, TONGUE_NAME, collection, [tissue], rig)


def oral_commissures(collection, rig):
    """Join the lips at the rictus and guide the lower margin with the jaw."""
    batch = Batch()
    rows = []
    for across in np.linspace(-1, 1, 73):
        lateral = abs(across)
        x = np.interp(lateral, (0, 0.25, 0.49, 0.65, 0.83, 1),
                      (-37.32, -37.48, -37.59, -36.94, -36.14, -35.10))
        corner = np.clip((lateral - 0.57) / 0.43, 0, 1)
        taper = 1 - corner * corner * (3 - 2 * corner)
        y = 4.6 * across
        z_mid = 77.148 + 0.058 * lateral ** 2
        row = []
        for height in np.linspace(0, 1, 17):
            recess = math.sin(math.pi * height)
            point = (
                x + 0.30 * taper * recess,
                y,
                z_mid + (0.14 - 0.28 * height) * max(taper, 0.02),
            )
            lower = height * taper
            weights = {"Head": 1 - lower, "Mandible": lower}
            row.append(batch.v(point, weights, ((across + 1) / 2, height)))
        rows.append(row)
    batch.grid(rows, reverse=True)

    width, height = 256, 128
    u = abs(np.linspace(-1, 1, width))[None, :]
    v = np.linspace(0, 1, height)[:, None]
    margin = np.exp(-((np.minimum(v, 1 - v)) / 0.27) ** 2)
    edge = np.clip((u - 0.50) / 0.40, 0, 1)
    fold = (margin * 0.54 + 0.46) * edge
    grain = np.random.default_rng(379).normal(0, 0.007, (height, width))
    colour = np.array([0.108, 0.062, 0.047]) + grain[:, :, None]
    colour += fold[:, :, None] * np.array([0.29, 0.158, 0.079])
    lip = np.exp(-((v - 0.92) / 0.17) ** 2) * np.exp(-((u - 0.61) / 0.17) ** 2)
    colour += lip[:, :, None] * np.array([0.18, 0.092, 0.041])
    lining = material("Bill | shadowed oral corner and soft rictal edge", (0.014, 0.007, 0.005), 0.74, 1.39)
    tree = lining.node_tree
    image = tree.nodes.new("ShaderNodeTexImage")
    image.image = packed_texture("Bill | rictal skin reflectance", colour)
    shader = tree.nodes.get("Principled BSDF")
    shader.inputs["Specular IOR Level"].default_value = 0.19
    tree.links.new(image.outputs["Color"], shader.inputs["Base Color"])
    lining_obj = batch.finish(COMMISSURE_NAME, collection, [lining], rig)
    lining_obj["Call reference (frontal)"] = SINGING_REFERENCE
    lining_obj["Call reference (side)"] = SINGING_PROFILE
    return lining_obj


def bill_root_plumage(scene, rig):
    """Short nasal and chin feathers curve across the bases of the horn sheaths."""
    name = "Lores | nasal and chin feather tips"
    if name in scene.objects:
        return
    mesh = Batch()
    rng = random.Random(93055)
    for upper in (True, False):
        for _ in range(142 if upper else 105):
            side = rng.choice((-1,1))
            angle = side * (math.pi - rng.uniform(.009, .37))
            z = rng.uniform(78.72,80.48) if upper else rng.uniform(74.35,76.06)
            row = OY - z / MM
            base = surface(row,angle)
            normal = surface_normal(row,angle)
            flow = V((-.97,side*rng.uniform(-.24,.20), -.55 if upper else -.18)).normalized()
            transverse = flow.cross(normal).normalized()
            length = rng.uniform(.68,1.62) * (1.16 if abs(base.y)<1.5 else .82)
            fan = rng.uniform(.095,.22)
            for j in (-2,-1,0,1,2):
                curve = rng.uniform(-.08,.08)
                strand_length = length * (1-.11*abs(j)) * rng.uniform(.87,1.05)
                rows = []
                for t in (0,.36,.72,1):
                    p = base + flow*(strand_length*t)
                    p += transverse*(fan*j*(.28+.55*t) + curve*t*t)
                    p += normal*(-.055+.19*t-.055*t*t)
                    width = (.021 if j == 0 else .012)*(.9+.22*math.sin(t*math.pi))*(1-.94*t)
                    jaw = .27*(1-abs(base.y)/9)*t if not upper else 0
                    weights = {"Head":1-jaw,"Mandible":jaw} if jaw else "Head"
                    rows.append([mesh.v(p + transverse*(sign*width),weights,
                                        uv_at(row+t*1.6,angle+sign*.0007)) for sign in (-1,1)])
                mesh.grid(rows,reverse=flow.cross(transverse).dot(normal)>0)
    shell = scene.objects["Continuous contour surface"]
    mesh.finish(name,shell.users_collection[0],[shell.data.materials[0]],rig)


def install_bill_detail(scene, rig):
    """Replace the original bill geometry and retain its native animation bindings."""
    bill_root_plumage(scene,rig)
    names = (UPPER_NAME, LOWER_NAME, TONGUE_NAME)
    if all(name in scene.objects for name in (*names, COMMISSURE_NAME)):
        return tuple(scene.objects[name] for name in names)
    if all(name in scene.objects for name in names):
        upper, lower, lingual = (scene.objects[name] for name in names)
        oral_commissures(upper.users_collection[0], rig)
        return upper, lower, lingual
    face = next(obj for obj in scene.objects if obj.name.startswith("Face |") and obj.parent == rig)
    collection = face.users_collection[0]
    palate = material("Bill | moist palatal epithelium", (0.025, 0.013, 0.010), 0.36, 1.41)
    floor = material("Bill | moist oral floor", (0.035, 0.018, 0.014), 0.34, 1.41)
    upper = shell(collection, rig, True, horn_material(True), palate)
    lower = shell(collection, rig, False, horn_material(False), floor)
    lingual = tongue(collection, rig)
    oral_commissures(collection, rig)
    remove_original_bill(face)
    for obj in (upper, lower):
        obj["Adult plumage and bill reference"] = ARANZADI
        obj["Live appearance reference"] = NHM
    upper["Bill morphometry reference"] = SPECIMEN_MEASUREMENTS
    upper["Nares"] = "Two separately shaped topographic recesses. Dark centres are embedded in the reflectance map."
    return upper, lower, lingual
