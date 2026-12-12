"""A continuous hock and podotheca on the existing hindlimb rig."""

import math

import bmesh
import bpy
import numpy as np

from anatomy import legs
from feathers import name_side
from morphology import smooth
from scene_tools import Batch, V

SOURCE = "Hindlimbs | scutella, anisodactyl feet and claws"
NAME = "Leg skin | continuous hock and tarsus"
COLLECTION = "02 | Hindlimb integument"
HISTOLOGY = "https://pmc.ncbi.nlm.nih.gov/articles/PMC11564575/"
UPPER_ARC = 3.10
LOWER_ARC = 3.16
FORWARD = V((-1, 0, 0))


def fillet(s, hock, shin, tarsus):
    """Round the hock axis with a tangent-matched quadratic."""
    if s <= -UPPER_ARC:
        return hock + shin * s, shin
    if s >= LOWER_ARC:
        return hock + tarsus * s, tarsus
    a = hock - shin * UPPER_ARC
    b = hock + tarsus * LOWER_ARC
    t = (s + UPPER_ARC) / (UPPER_ARC + LOWER_ARC)
    start = a.lerp(hock, t)
    end = hock.lerp(b, t)
    return start.lerp(end, t), (end - start).normalized()


def fade(a, b, value):
    normalized = np.clip((value - a) / (b - a), 0, 1)
    return normalized * normalized * (3 - 2 * normalized)


def scute_pattern(s, orientation, lower):
    """Soft, individually bounded anterior plates on the lower leg."""
    front = fade(0.14, 0.91, orientation)
    coverage = front * fade(1.42, 3.25, s) * (1 - fade(lower - 1.42, lower - 0.25, s))
    location = (s + 0.18 * (1 - orientation)**1.5 + 0.13 * np.sin(0.89 * s)) / 1.55
    phase = location - np.floor(location)
    crown = fade(0.065, 0.35, phase) * (1 - fade(0.69, 0.99, phase))
    return coverage, crown


def material_atlas(name, rgb, colorspace):
    h, w = rgb.shape[:2]
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = rgb
    atlas = bpy.data.images.new(name, w, h, alpha=False)
    atlas.colorspace_settings.name = colorspace
    atlas.pixels.foreach_set(rgba.ravel())
    atlas.update()
    atlas.file_format = "PNG"
    atlas.pack()
    return atlas


def scale_normals(relief, length):
    """Convert millimetre surface heights to the tangent frame of the atlas."""
    axial_pixels, angular_pixels = relief.shape
    circumference = math.tau * 0.95
    height = relief * 0.15
    across = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1))
    across *= angular_pixels / (2 * circumference)
    along = np.gradient(height, length / axial_pixels, axis=0)
    vectors = np.stack((-across, -along, np.ones_like(height)), axis=-1)
    normals = vectors / np.linalg.norm(vectors, axis=-1, keepdims=True)
    return 0.5 + 0.5 * normals


def skin_material(original, upper, lower):
    """Bake keratin color and relief on physical axial and angular coordinates."""
    finish = original.copy()
    finish.name = "Leg skin | keratin plate and reticulate relief"
    tree = finish.node_tree
    shader = tree.nodes.get("Principled BSDF")
    base = np.array(shader.inputs["Base Color"].default_value[:3])
    shader.inputs["Roughness"].default_value = 0.57
    shader.inputs["Specular IOR Level"].default_value = 0.26

    s = ((np.arange(512)[:, None] + 0.5) / 512) * (upper + lower) - upper
    theta = ((np.arange(288)[None, :] + 0.5) / 288) * math.tau + math.pi
    front = np.cos(theta)
    masks, crowns = scute_pattern(s, front, lower)
    side = 1 - masks * 0.84
    # Rounded cells at the hock and flanks, and softer longitudinal
    # reticula at the back of the lower leg.
    axial = s * 8.3 + 0.47 * np.sin(7 * theta + 0.42 * s)
    lateral = 13 * theta + 0.52 * np.sin(3.8 * s + 5 * theta)
    cells = (np.cos(axial + lateral) + np.cos(axial - lateral) + np.cos(2 * lateral)) / 3
    dimples = (0.5 + 0.5 * cells)**1.7
    flecks = np.sin(29 * theta - 13.7 * s) * np.cos(19 * s + 5 * theta)
    band = 0.08 * np.sin(1.1 * s + 2.30 * np.cos(theta)) + 0.035 * np.sin(6 * theta + 0.67 * s)
    chroma = base[None, None, :] * (1.02 + band + 0.25 * crowns * masks + 0.18 * side * dimples)[..., None]
    chroma *= 1 + (0.115 * fade(-5.5, -2.2, s) * (1 - fade(2.8, 7.0, s)))[..., None] * np.array((1.0, 0.35, 0.18))
    linear = np.clip(chroma + (0.006 * flecks * side)[..., None], 0, 1)
    srgb = np.where(linear <= 0.0031308, linear * 12.92, 1.055 * linear**(1 / 2.4) - 0.055)
    relief = np.clip(0.24 + 0.19 * side * dimples + 0.30 * masks * crowns + 0.041 * flecks, 0, 1)
    diffuse = tree.nodes.new("ShaderNodeTexImage")
    diffuse.image = material_atlas("Leg skin | pigmented scales", srgb, "sRGB")
    tree.links.new(diffuse.outputs["Color"], shader.inputs["Base Color"])
    normal_texture = tree.nodes.new("ShaderNodeTexImage")
    normal_texture.image = material_atlas("Leg skin | scale normals", scale_normals(relief, upper + lower), "Non-Color")
    normal = tree.nodes.new("ShaderNodeNormalMap")
    normal.inputs["Strength"].default_value = 0.78
    tree.links.new(normal_texture.outputs["Color"], normal.inputs["Color"])
    tree.links.new(normal.outputs["Normal"], shader.inputs["Normal"])
    return finish


def local_weights(s, lower, side):
    ankle = 0.91 * smooth(lower - 1.75, lower, s)
    low = (1 - ankle) * smooth(-UPPER_ARC, LOWER_ARC, s)
    high = 1 - ankle - low
    if high >= 0.9999:
        return "Tibiotarsus" + side
    if low >= 0.9999:
        return "Tarsometatarsus" + side
    weights = {
        key + side: value
        for key, value in (("Tibiotarsus", high), ("Tarsometatarsus", low), ("Foot", ankle))
        if value >= 0.0001
    }
    total = sum(weights.values())
    return {key: value / total for key, value in weights.items()}


def leg_mesh(batch, side, portable):
    knee, hock, ankle = legs(side)
    upper, lower = (hock - knee).length, (ankle - hock).length
    d_shin, d_tarsus = (hock - knee).normalized(), (ankle - hock).normalized()
    suffix = name_side(side)
    angular = 18 if portable else 26
    ends = (
        np.linspace(-upper, -UPPER_ARC, 34 if portable else 49, endpoint=False),
        np.linspace(-UPPER_ARC, LOWER_ARC, 24 if portable else 34, endpoint=False),
        np.linspace(LOWER_ARC, lower, 78 if portable else 125),
    )
    path = []
    for s in np.concatenate(ends):
        center, tangent = fillet(s, hock, d_shin, d_tarsus)
        front = (FORWARD - tangent * FORWARD.dot(tangent)).normalized()
        sideways = tangent.cross(front).normalized()
        pr = (s + upper) / (upper + lower)
        shank = 1.03 + 1.02 * (1 - smooth(-upper, -4.3, s))**1.26
        u = max(0.0, s) / lower
        stem = 0.72 + 0.27 * (1 - u)**2 + 0.30 * u**6
        lower_blend = smooth(-2.3, 2.6, s)
        radius = shank + (stem - shank) * lower_blend
        joint = 0.12 * math.exp(-((s + 0.31) / 1.63)**2)
        weights = local_weights(s, lower, suffix)
        ring = []
        for j in range(angular):
            angle = math.pi + math.tau * j / angular
            fore, transverse = math.cos(angle), math.sin(angle)
            coverage, crown = scute_pattern(s, fore, lower)
            plate = 0.082 * coverage * crown
            tendon = 0.072 * (1 - fore)**3 / 8 * math.exp(-((s - 1.3) / 4.7)**2)
            local = front * (fore * (radius + joint + plate + tendon))
            local += sideways * (transverse * (radius * (0.89 - 0.065 * lower_blend) + joint * 0.63))
            ring.append(batch.v(center + local, weights, (j / angular, pr)))
        path.append(ring)
    batch.grid([[*row, row[0]] for row in path])
    for center, vertices, s, reverse in ((knee, path[0], -upper, True), (ankle, path[-1], lower, False)):
        axial_uv = 0.001 if reverse else 0.999
        cap = batch.v(center, local_weights(s, lower, suffix), (0.5, axial_uv))
        for a, b in zip(vertices, (*vertices[1:], vertices[0])):
            batch.face(cap, b if reverse else a, a if reverse else b)
    return upper, lower


def fix_uv_seam(mesh):
    """Use one welded ring and split only the UV coordinates across its seam."""
    uvs = mesh.uv_layers.active.uv
    for polygon in mesh.polygons:
        ids = polygon.loop_indices
        if len(ids) == 4 and max(uvs[i].vector.x for i in ids) - min(uvs[i].vector.x for i in ids) > 0.5:
            for i in ids:
                if uvs[i].vector.x < 0.1:
                    uvs[i].vector.x = 1.0


def retain_feet(source):
    """Remove only the two old disconnected cylinders and their scutes."""
    legacy = {
        group.index for group in source.vertex_groups
        if group.name.startswith(("Tibiotarsus.", "Tarsometatarsus."))
    }
    mesh = bmesh.new()
    mesh.from_mesh(source.data)
    weights = mesh.verts.layers.deform.active
    old_legs = [
        vertex for vertex in mesh.verts
        if vertex[weights].keys() and all(group in legacy for group in vertex[weights].keys())
    ]
    bmesh.ops.delete(mesh, geom=old_legs, context='VERTS')
    mesh.to_mesh(source.data)
    mesh.free()
    source.data.update()


def install_leg_skin(scene, rig, portable=False):
    """Join the shank to the foot through a supple, skinned hock."""
    existing = scene.objects.get(NAME)
    if existing is not None:
        return existing
    source = scene.objects[SOURCE]
    batch = Batch()
    for side in (-1, 1):
        upper, lower = leg_mesh(batch, side, portable)
    material = skin_material(source.data.materials[0], upper, lower)
    collection = bpy.data.collections.new(COLLECTION)
    scene.collection.children.link(collection)
    obj = batch.finish(NAME, collection, [material], rig)
    fix_uv_seam(obj.data)
    retain_feet(source)
    obj["Joint"] = "Intertarsal articulation between tibiotarsus and tarsometatarsus"
    obj["Anatomy reference"] = HISTOLOGY
    obj["Skinning"] = "Tibiotarsus to tarsometatarsus around the continuous hock. Distal skin follows the existing foot pad."
    return obj
