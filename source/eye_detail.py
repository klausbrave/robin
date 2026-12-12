"""Independent globe rotation, iris detail and nictitating membranes for the robin."""

import math

import bmesh
import bpy
import numpy as np

from anatomy import eye as anatomical_eye
from orbital_plumage import socket
from feathers import name_side
from morphology import smooth
from motion import Curves, FPS, blink, make_action, orient
from scene_tools import Batch, SCALE, V, Y, Z, bone_def, material, rot

STUDY_DURATION = 6.0
GAZE_EVENTS = [
    (0.34, 0.060, (-8.5, -3.1), (3.0, -1.4)),
    (0.96, 0.068, (10.4, 3.5), (-5.9, 1.1)),
    (1.69, 0.052, (2.2, -7.0), (6.6, -4.8)),
    (2.44, 0.074, (-10.5, 0.9), (8.0, 3.1)),
    (3.16, 0.059, (7.1, 6.0), (-9.2, 2.5)),
    (4.16, 0.060, (-8.2, -4.9), (4.0, -4.0)),
    (5.11, 0.062, (8.4, 2.0), (-5.1, 4.0)),
    (5.74, 0.067, (0.0, 0.0), (0.0, 0.0)),
]
MASTER_RANGES = [0, 0, 2.30, 3.42, 3.93, 4.57]
RADIUS = 2.74


def eye(side):
    center, normal, horizontal, up = anatomical_eye(side)
    return center - normal * 1.49, normal, horizontal, up


def eye_bones(rig):
    if bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    collection = rig.data.collections.get("Face")
    bpy.ops.object.mode_set(mode="EDIT")
    for side in (-1, 1):
        suffix = name_side(side)
        center, normal, horizontal, up = eye(side)
        for label, direction in [
            ("Globe", normal),
            ("Nictitating", up),
            ("Lower lid", horizontal),
        ]:
            bone = rig.data.edit_bones.new(label + suffix)
            bone.head = center * SCALE
            bone.tail = (center + direction * 2.4) * SCALE
            bone.parent = rig.data.edit_bones["Head"]
            collection.assign(bone)
    bpy.ops.object.mode_set(mode="OBJECT")
    for bone in rig.pose.bones:
        if bone.name.startswith(("Globe.", "Nictitating.", "Lower lid.")):
            bone.rotation_mode = "QUATERNION"
            bone["Display"] = (
                "Local rotation around the globe centre. Independent of the head."
            )


def remove_original_eyes():
    face = next(obj for obj in bpy.data.objects if obj.name.startswith("Face |"))
    mesh = bmesh.new()
    mesh.from_mesh(face.data)
    obsolete = [f for f in mesh.faces if f.material_index in (0, 1, 2, 3)]
    bmesh.ops.delete(mesh, geom=obsolete, context="FACES")
    mesh.to_mesh(face.data)
    mesh.free()
    face.data.update()
    face.name = "Face | bill, gape, nares and rictal bristles"


def iris_texture():
    # A constructed radial pigment map with circumferential crypts and a darker limbus.
    w, h = 768, 256
    rng = np.random.default_rng(1998)
    angle = np.arange(w) / w * math.tau
    radial = np.linspace(0, 1, h)[:, None]
    fibres = sum(
        rng.uniform(0.08, 0.2)
        * np.cos(wave * angle + radial * rng.uniform(1.2, 4.6) + rng.uniform(0, 6.28))
        for wave in (44, 63, 89, 115, 137, 191)
    )
    ridges = 0.26 * np.sin(radial * 19 + 1.23 * np.sin(angle * 19))
    collar = 0.20 * np.exp(-(((radial - 0.31) / 0.091) ** 2))
    limbus = 0.47 * np.clip((radial - 0.78) / 0.22, 0, 1) ** 1.55
    detail = np.clip(
        0.79 + fibres + ridges + collar - limbus + rng.normal(0, 0.04, (h, w)),
        0.32,
        1.4,
    )
    base = np.array([0.131, 0.055, 0.023])
    rgb = base[None, None, :] * detail[:, :, None]
    image = bpy.data.images.new(
        "Iris | radial stroma and limbus", width=w, height=h, alpha=True
    )
    rgba = np.concatenate((rgb, np.ones((h, w, 1))), axis=-1)
    image.pixels.foreach_set(rgba.astype(np.float32).ravel())
    image.update()
    image.pack()
    return image


def eye_materials():
    iris = material("Eye | brown iris stroma", (0.08, 0.034, 0.015), 0.19, 1.376)
    texture = iris.node_tree.nodes.new("ShaderNodeTexImage")
    texture.image = iris_texture()
    texture.location = (-400, 200)
    principled = iris.node_tree.nodes.get("Principled BSDF")
    iris.node_tree.links.new(texture.outputs["Color"], principled.inputs["Base Color"])
    aperture = material("Eye | pupil aperture", (0.0017, 0.0013, 0.00105), 0.19, 1.376)
    limbus = material(
        "Eye | dark peripheral globe", (0.015, 0.0085, 0.005), 0.19, 1.376
    )
    for mat in (iris, aperture, limbus):
        shader = mat.node_tree.nodes.get("Principled BSDF")
        shader.inputs["Specular IOR Level"].default_value = 0.16
        shader.inputs["Coat Weight"].default_value = 0.09
        shader.inputs["Coat Roughness"].default_value = 0.10
        shader.inputs["Coat IOR"].default_value = 1.376
    orbital = material("Eye | orbital skin", (0.043, 0.022, 0.012), 0.73)
    inner_rim = material("Eye | tear margin", (0.059, 0.028, 0.016), 0.34)
    membrane = material("Eye | nictitating membrane", (0.105, 0.103, 0.096), 0.35, 1.38)
    shader = membrane.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Subsurface Weight"].default_value = 0.12
    shader.inputs["Subsurface Scale"].default_value = 0.00011
    shader.inputs["Alpha"].default_value = 0.39
    membrane.surface_render_method = "DITHERED"
    edge = material("Eye | nictitans leading edge", (0.186, 0.163, 0.133), 0.49)
    edge.node_tree.nodes.get("Principled BSDF").inputs["Alpha"].default_value = 0.53
    edge.surface_render_method = "DITHERED"
    eyelid = material("Eye | lower palpebral skin", (0.099, 0.052, 0.028), 0.58)
    return iris, aperture, limbus, orbital, inner_rim, membrane, edge, eyelid


def globe(collection, rig, side, materials):
    center, n, h, u = eye(side)
    suffix = name_side(side)
    batch = Batch()
    # Preserve the 4.8 mm adult iris diameter on the 5.48 mm model globe.
    pupil_edge = math.radians(33.7)
    iris_edge = math.asin(2.4 / RADIUS)

    for a, b, count, slot in (
        (0, pupil_edge, 14, 1),
        (pupil_edge, iris_edge, 23, 0),
        (iris_edge, math.pi, 37, 2),
    ):
        rings = []
        for j in range(count + 1):
            fraction = j / count
            phi = a + (b - a) * fraction
            r = RADIUS + 0.056 * math.exp(-((phi / 0.89) ** 4))
            row = []
            for k in range(97):
                angle = math.tau * k / 96
                ray = n * math.cos(phi) + (
                    h * math.cos(angle) + u * math.sin(angle)
                ) * math.sin(phi)
                row.append(
                    batch.v(center + ray * r, "Globe" + suffix, (k / 96, fraction))
                )
            rings.append(row)
        batch.grid(rings, slot, reverse=h.cross(u).dot(n) > 0)
    obj = batch.finish("Eye globe" + suffix, collection, materials, rig)
    obj["Visible iris diameter (mm)"] = 4.8
    obj["Optics"] = (
        "Procedural iris pigment and a coated optical surface. Corneal IOR 1.376."
    )
    return obj


def eyelids(collection, rig, side, materials):
    center, n, h, u = eye(side)
    suffix = name_side(side)
    orbital, wet, membrane, edge, lid = materials
    socket(collection, rig, side, (center, n, h, u), orbital, wet)
    # A spherical cap rotating nasally to temporally around the vertical axis.
    veil = Batch()
    rows = []
    for k in range(48):
        longitude = math.radians(-102 if k == 47 else -282 + 179.24 * k / 46)
        row = []
        for j in range(35):
            v = j / 34
            latitude = math.pi * (v - 0.5)
            psi = longitude + math.radians(26 * math.sin(math.pi * v) ** 1.75 + 8 * (v - .5))
            ray = (n * math.cos(psi) + h * math.sin(psi)) * math.cos(
                latitude
            ) + u * math.sin(latitude)
            row.append(
                veil.v(
                    center + ray * (2.818 + 0.014 * math.sin(j / 34 * math.pi)),
                    "Nictitating" + suffix,
                    (v, k / 47),
                )
            )
        rows.append(row)
    veil.grid(rows[:-1], 0, reverse=h.cross(u).dot(n) < 0)
    veil.grid(rows[-2:], 1, reverse=h.cross(u).dot(n) < 0)
    veil.finish(
        "Third eyelid | nasal sweep" + suffix, collection, [membrane, edge], rig
    )
    lower = Batch()
    bands = []
    for k in range(25):
        ph = math.radians(-217 + 153 * k / 24)
        row = []
        for j in range(37):
            angle = math.pi * j / 36
            ray = h * math.cos(angle) + (
                n * math.cos(ph) + u * math.sin(ph)
            ) * math.sin(angle)
            row.append(
                lower.v(center + ray * 2.862, "Lower lid" + suffix, (j / 36, k / 24))
            )
        bands.append(row)
    lower.grid(bands, 0, reverse=h.cross(n).dot(u) > 0)
    lower.finish("Lower eyelid | vertical rise" + suffix, collection, [lid], rig)


def gaze_values(t, side):
    previous = (0.0, 0.0)
    index = 2 if side == -1 else 3
    latency = 0.008 if side == 1 else 0.0
    for row in GAZE_EVENTS:
        onset, width = row[:2]
        onset += latency
        if t < onset + width:
            weight = smooth(onset, onset + width, t)
            a, b = row[index]
            return previous[0] + (a - previous[0]) * weight, previous[1] + (
                b - previous[1]
            ) * weight
        previous = row[index]
    return previous


def pulse(t, start, close, dwell, release):
    return smooth(start, start + close, t) * (
        1 - smooth(start + close + dwell, start + close + dwell + release, t)
    )


def eye_pose(t, side, mode="native"):
    if mode == "blink":
        return 0.0, 0.0, pulse(t, 0.11, 0.058, 0.012, 0.070), 0.0
    yaw, pitch = gaze_values(t, side)
    if mode == "study":
        membrane = max(pulse(t, s, 0.054, 0.014, 0.071) for s in (1.47, 3.53, 5.25))
        lid = (
            max(pulse(t, 3.55, 0.13, 0.04, 0.22), pulse(t, 5.28, 0.13, 0.05, 0.24))
            * 0.48
        )
        return yaw, pitch, membrane, lid
    return yaw, pitch, blink(t), 0.0


def bone_quaternions(rig, t, mode):
    for side in (-1, 1):
        suffix = name_side(side)
        center, n, h, u = eye(side)
        yaw, pitch, membrane, lid = eye_pose(t, side, mode)
        eye_sign = 1 if u.cross(n).dot(h) > 0 else -1
        lid_sign = 1 if h.cross(n).dot(u) > 0 else -1
        for bone, delta in [
            ("Globe" + suffix, rot(u, eye_sign * yaw) @ rot(h, lid_sign * pitch)),
            ("Nictitating" + suffix, rot(u, eye_sign * 188.0 * membrane)),
            ("Lower lid" + suffix, rot(h, lid_sign * 83.0 * lid)),
        ]:
            rest = rig.data.bones[bone].matrix_local.to_quaternion()
            yield bone, orient(rest, delta)


def existing_action_gaze(rig):
    for action in list(bpy.data.actions):
        if (
            action.name[:2] not in ("00", "01", "02", "03", "04", "05")
            or " • " not in action.name
        ):
            continue
        start = MASTER_RANGES[int(action.name[:2])]
        count = round(action.frame_end)
        data = Curves()
        for f in range(count):
            for bone, quat in bone_quaternions(rig, start + f / FPS, "native"):
                data.add(bone, "rotation_quaternion", quat)
        target = action.layers[0].strips[0].channelbag(action.slots[0])
        for (bone, prop), values in data.val.items():
            for idx, row in enumerate(np.asarray(values).T):
                if (
                    np.ptp(row) < 1e-6
                    and abs(row[0] - (1.0 if idx == 0 else 0.0)) < 1e-6
                ):
                    continue
                curve = target.fcurves.new(
                    f'pose.bones["{bone}"].{prop}', index=idx, group_name=bone
                )
                curve.keyframe_points.add(count)
                curve.keyframe_points.foreach_set(
                    "co", np.column_stack((np.arange(1, count + 1), row)).ravel()
                )
                for k in curve.keyframe_points:
                    k.interpolation = "LINEAR"
                curve.update()


def eye_action(rig, name, duration, mode):
    data = Curves()
    for f in range(round(duration * FPS) + 1):
        t = f / FPS
        for bone, q in bone_quaternions(rig, t, mode):
            data.add(bone, "rotation_quaternion", q)
        if mode in ("study", "look"):
            swing = (
                3.1 * smooth(2.1, 2.43, t)
                - 6.2 * smooth(3.41, 3.75, t)
                + 3.1 * smooth(5.2, 5.6, t)
            )
            tip = (
                1.0 * math.sin(t * 4.0)
                + 1.7 * smooth(1.85, 2.16, t)
                - 2.0 * smooth(4.8, 5.05, t)
            )
            frame = rig.data.bones["Head"].matrix_local.to_quaternion()
            data.add(
                "Head",
                "rotation_quaternion",
                orient(frame, rot(Z, swing) @ rot(Y, tip)),
            )
    return make_action(rig, name, data, 0, round(FPS * duration))


def install_eyes(scene, rig):
    eye_bones(rig)
    remove_original_eyes()
    collection = bpy.data.collections.new("02   Robin • ocular detail")
    scene.collection.children.link(collection)
    mats = eye_materials()
    for side in (-1, 1):
        globe(collection, rig, side, mats[:3])
        eyelids(collection, rig, side, mats[3:])
    existing_action_gaze(rig)
    eye_action(rig, "06 • Look around", 5.97, "look")
    eye_action(rig, "07 • Blink", 0.32, "blink")
    return rig


def clone_animated_bird(source, rig, name):
    scene = bpy.data.scenes.new(name)
    for light in (o for o in source.objects if o.type == "LIGHT"):
        lamp = light.copy()
        lamp.animation_data_clear()
        scene.collection.objects.link(lamp)
    duplicate = rig.copy()
    duplicate.name = name + " | pose rig"
    duplicate.animation_data_clear()
    scene.collection.objects.link(duplicate)
    from mathutils import Matrix

    for bone in duplicate.pose.bones:
        bone.matrix_basis = Matrix.Identity(4)
    for child in rig.children:
        if (
            child.type != "MESH"
            or child.hide_render
            or child.name.startswith(("DK03", "Pennaceous barb", "Tapered rachides"))
        ):
            continue
        obj = child.copy()
        scene.collection.objects.link(obj)
        obj.parent = duplicate
        for modifier in obj.modifiers:
            if modifier.type == "ARMATURE" and modifier.object == rig:
                modifier.object = duplicate
    return scene, duplicate


def make_eye_scene(source, rig):
    from feather_macro import studio

    scene, subject = clone_animated_bird(source, rig, "05 | Eye motion")
    stage = studio("Eye lighting", (-23, -8, 79), (-0.21, -1, 0.12), 24.5, 721)
    for ob in list(scene.objects):
        if ob.type == "LIGHT":
            bpy.data.objects.remove(ob, do_unlink=True)
    for ob in list(stage.objects):
        scene.collection.objects.link(ob)
        if ob.type == "LIGHT":
            ob.data.energy *= 0.72
    fill = bpy.data.lights.new("Eye study | frontal bounce", "AREA")
    fill.energy = 0.007
    fill.shape = "DISK"
    fill.size = 0.022
    bounce = bpy.data.objects.new(fill.name, fill)
    scene.collection.objects.link(bounce)
    center, n, h, u = eye(-1)
    bounce.location = (center + 18 * n - 8 * u + 6 * h) * SCALE
    bounce.rotation_euler = (
        (center * SCALE - bounce.location).to_track_quat("-Z", "Y").to_euler()
    )
    scene.world = stage.world
    scene.camera = stage.camera
    bpy.data.scenes.remove(stage)
    action, slot = eye_action(subject, "08 • Ocular close-up", STUDY_DURATION, "study")
    subject.animation_data_create()
    subject.animation_data.action = action
    subject.animation_data.action_slot = slot
    e, n, h, u = eye(-1)
    camera = scene.camera
    scene.render.fps = 120
    scene.frame_end = round(FPS * STUDY_DURATION) + 1
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 12
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 800
    scene.render.use_motion_blur = False
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.length_unit = "MILLIMETERS"
    direction = (n - h * 0.11 + u * 0.08).normalized()
    for t, width, off in [
        (0, 27, -4),
        (2.60, 27, -4),
        (3.53, 12.8, -0.4),
        (6, 12.8, -0.4),
    ]:
        f = 1 + FPS * t
        target = e + n * 1.6 + h * off - u * 0.45
        camera.location = (target + direction * 32) * SCALE
        camera.rotation_euler = (-direction).to_track_quat("-Z", "Y").to_euler()
        camera.keyframe_insert("location", frame=f)
        camera.keyframe_insert("rotation_euler", frame=f)
        camera.data.ortho_scale = width * SCALE
        camera.data.keyframe_insert("ortho_scale", frame=f)
    for t, label in [
        (0, "Head held still"),
        (0.34, "First gaze shift"),
        (1.47, "Nasal membrane"),
        (3.53, "Iris macro"),
        (5.25, "Separate membrane and lower lid"),
    ]:
        scene.timeline_markers.new(label, frame=1 + round(t * FPS))
    scene.frame_set(1)
    scene["Behavior"] = (
        "Independent lateral globe saccades and a nasal-to-temporal third eyelid sweep. Authored timing."
    )
    return scene
