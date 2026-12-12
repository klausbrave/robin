"""Directional barb bundles for the skinned adult contour coat in Blender."""

import math
import random

import numpy as np

from anatomy import surface, surface_normal
from eye_detail import eye
from morphology import clamp, smooth, uv_at
from scene_tools import Batch, V, material

NAME = "Contour feather barbs and loose fringes"
STATIONS = (0.0, 0.39, 0.72, 1.0)


def exposed_skin(point, eyes):
    bill = point.x < -32.4 and abs(point.y) < 4.8 and abs(point.z - 77.4) < 2.7
    return bill or any((point - origin).length_squared < 12.9 for origin in eyes)


def tangent_field(point, normal, eyes, head, *, live_reorientation=False):
    side = 1 if point.y > 0 else -1
    front = 1 - smooth(-0.93, -0.17, normal.x)
    # At the sternum the two tracts ease into a predominantly downward flow.
    # A gently wandering crossing keeps neighbouring vanes over the centre.
    crossover = 1.9 * math.sin(point.z * 0.19) + 1.1 * math.sin(point.z * 0.43 + 0.7)
    bib = (1 - smooth(-0.19, 0.24, normal.x)) * (1 - smooth(77.1, 80.3, point.z))
    across = 2 * smooth(-6.5, 6.5, point.y + crossover) - 1
    # The viewer reorients these tracts around the root in breast-midline.js.
    # Keep the input mesh in the bind pose used to sample its sky visibility.
    lateral = side if live_reorientation else side + bib * (across - side)
    lower = 1 - smooth(66, 83, point.z)
    direction = V((0.87, lateral * (0.12 + 0.30 * front), -0.19 - lower * 0.49))
    if head > 0.15:
        radial = point - eyes[side > 0]
        near = 1 - smooth(3.4, 10.4, radial.length)
        radial -= normal * radial.dot(normal)
        direction += radial.normalized() * (near * 0.64)
    if point.z < 67:
        direction = direction.lerp(V((0.45, lateral * (0.07 + 0.34 * front), -0.84)), 1 - head)
    return (direction - normal * normal.dot(direction)).normalized()


def skin_grid(shell):
    names = [group.name for group in shell.vertex_groups]
    return [{names[g.group]: g.weight for g in vertex.groups} for vertex in shell.data.vertices]


def binding(grid, uv):
    x = clamp(uv[0] * 144, 0, 143.999)
    y = clamp((1 - uv[1]) * 110, 0, 109.999)
    j, i = int(x), int(y)
    u, v = x - j, y - i
    start = 145 * i + j
    weights = {}
    for offset, share in ((0, (1-u)*(1-v)), (1, u*(1-v)), (145, (1-u)*v), (146, u*v)):
        for name, weight in grid[start + offset].items():
            weights[name] = weights.get(name, 0.0) + weight * share
    return weights


def groom_finish(shell):
    tree = shell.data.materials[0].node_tree
    atlas = next((node.image for node in tree.nodes if node.label == "Registered contour pigment"), None)
    atlas = atlas or next(node.image for node in tree.nodes if node.type == "TEX_IMAGE" and node.image)
    finish = material("Contour barbs | directional keratin", (.25, .20, .13), .91, 1.51)
    tree = finish.node_tree
    pigment = tree.nodes.new("ShaderNodeTexImage")
    pigment.image = atlas
    pigment.interpolation = "Cubic"
    grain = tree.nodes.new("ShaderNodeVertexColor")
    grain.layer_name = "Barb reflectance"
    multiply = tree.nodes.new("ShaderNodeMixRGB")
    multiply.blend_type = "MULTIPLY"
    multiply.inputs[0].default_value = 1
    tree.links.new(pigment.outputs["Color"], multiply.inputs[1])
    tree.links.new(grain.outputs["Color"], multiply.inputs[2])
    shader = tree.nodes.get("Principled BSDF")
    shader.inputs["Specular IOR Level"].default_value = .14
    tree.links.new(multiply.outputs[0], shader.inputs["Base Color"])
    return finish


def install_native_contour_filaments(scene, shell):
    grid = skin_grid(shell)
    eyes = tuple(eye(side)[0] for side in (-1, 1))
    rng = random.Random(408738123)
    batch = Batch()
    shades = []
    for row in range(2, 88):
        py = 20 + 682 * (row + rng.uniform(.12, .86)) / 91
        circle = [surface(py, math.tau * c / 24) for c in range(25)]
        count = math.ceil(sum((a-b).length for a, b in zip(circle, circle[1:])) / 1.45)
        for col in range(count):
            theta = math.tau * (col + rng.uniform(.07, .98)) / count
            z = py + rng.uniform(-2.6, 2.6)
            root = surface(z, theta)
            if exposed_skin(root, eyes):
                continue
            normal = surface_normal(z, theta)
            head = smooth(62, 75, root.z)
            belly = (1 - smooth(29, 55, root.z)) * (1 - smooth(-.15, .76, normal.x))
            if root.x > 1 and root.z > 58 and abs(root.y) > 12 and rng.random() > .72:
                continue
            flow = tangent_field(root, normal, eyes, head)
            cross = flow.cross(normal).normalized()
            du = (surface(z, theta + .006) - surface(z, theta - .006)) / .012
            dv = (surface(z + .25, theta) - surface(z - .25, theta)) * 2
            a, b, c = du.dot(du), du.dot(dv), dv.dot(dv)
            determinant = a * c - b * b
            if determinant < 1e-6 or flow.length_squared < .5:
                continue

            def uv_delta(axis):
                x, y = du.dot(axis), dv.dot(axis)
                return (c*x - b*y) / determinant, (a*y - b*x) / determinant

            fu, fv = uv_delta(flow)
            cu, cv = uv_delta(cross)
            count_in_bundle = 3 + int(rng.random() * (3.1 + belly))
            sweep = rng.uniform(-.31, .31) * (1 + belly * .40)
            pitch = rng.uniform(.35, .55)
            for index in range(count_in_bundle):
                spread = (index / (count_in_bundle - 1) - .5) * pitch + rng.uniform(-.06, .06)
                length = (.71 + rng.random()*1.12 + belly*.64) * (1.13 - head*.26)
                crown = head * smooth(.22, .81, normal.z)
                lift = (.11 + rng.random()*.24 + belly*.30 + crown*.12) * (1.59 if rng.random() > .9 else 1)
                width = rng.uniform(.018, .042) * (1 + .37 * belly)
                tint = rng.uniform(.72, .96)
                jitter = rng.uniform(-.13, .13)
                t0 = theta + spread*cu + jitter*fu
                z0 = z + spread*cv + jitter*fv
                bent = sweep + spread*.35
                if exposed_skin(surface(z0 + length*fv + bent*cv, t0 + length*fu + bent*cu), eyes):
                    continue
                rows = []
                for t in STATIONS:
                    swept = sweep*t*t + spread*t*.35
                    py1 = clamp(z0 + t*length*fv + swept*cv, 20.2, 701.8)
                    theta1 = t0 + t*length*fu + swept*cu
                    p = surface(py1, theta1)
                    p += surface_normal(py1, theta1) * (-.069 + lift*math.sin(t*1.76) + .055*belly*t)
                    half = width * (1 - .94*t**1.55)
                    uv = uv_at(py1, theta1)
                    weights = binding(grid, uv)
                    rows.append([batch.v(p - cross*half, weights, uv), batch.v(p + cross*half, weights, uv)])
                    value = min(1.0, tint + .24*t)
                    shades.extend([(value, value, value, 1)] * 2)
                batch.grid(rows, reverse=False)
    rig = shell.parent
    obj = batch.finish(NAME, shell.users_collection[0], [groom_finish(shell)], rig)
    colours = obj.data.color_attributes.new(name="Barb reflectance", type="BYTE_COLOR", domain="POINT")
    colours.data.foreach_set("color", np.asarray(shades, dtype=np.float32).ravel())
    obj.data.color_attributes.active_color = colours
    obj["Individual barb ribbons"] = len(batch.verts) // (2 * len(STATIONS))
    obj["Structure"] = "Anatomically directed, skinned bands with varying lengths, taper and loft."
    return obj
