"""Fine pennaceous barb relief in a coordinate system attached to each vane."""

import bpy
import numpy as np


def grain_normals():
    existing = bpy.data.images.get("Contour vanes | barb normals")
    if existing is not None:
        return existing
    # Eight fields with different barb counts, inclinations and small breaks.
    # Distances in the height field are millimetres. A representative contour
    # vane is about seven millimetres long. Geometry supplies the free edges.
    width, length = 224, 384
    y, x = np.mgrid[0:length, 0:width]
    across = (x + .5) / width * 3.2 - 1.6
    along = (y + .5) / length * 1.24 - .08
    data = np.ones((2 * length, 4 * width, 4), np.float32)
    for variant in range(8):
        rng = np.random.default_rng(11792 + variant)
        spine = .055 * np.sin(3.8 * along + rng.uniform(-2, 2))
        lateral = across - spine
        reach = np.sqrt(lateral ** 2 + .003) - .055
        inclination = rng.uniform(.18, .29)
        wave = along - inclination * reach * (1.06 - .30 * along) - .03 * reach ** 2
        left = lateral < 0
        count = np.where(left, rng.uniform(39, 57), rng.uniform(39, 57))
        phase = count * wave + .24 * np.sin(14 * wave + variant)
        phase += .17 * np.sin(17 * along + 3.1 * lateral + variant)
        # Each barb tapers and fades at a different distance from the rachis.
        strength = .80 + .20 * np.sin(6 * lateral - 29 * wave + variant)
        ridges = (.5 + .5 * np.cos(2 * np.pi * phase)) ** 1.6
        height = .009 * ridges * strength
        height += .014 * np.exp(-(lateral / (.035 + .025 * (1 - along))) ** 2)
        dy, dx = np.gradient(height, 7.0 * 1.24 / length, 1.45 * 3.2 / width)
        normals = np.stack((-dx, -dy, np.ones_like(dx)), axis=2)
        normals /= np.linalg.norm(normals, axis=2, keepdims=True)
        row, col = divmod(variant, 4)
        data[row*length:(row+1)*length,col*width:(col+1)*width,:3] = normals * .5 + .5
    image = bpy.data.images.new("Contour vanes | barb normals", width*4, length*2, alpha=False)
    image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(data.ravel())
    image.update()
    image.file_format = "PNG"
    image.pack()
    return image


def install_vane_grain(obj, material, vane_coords, strength=.84):
    mesh = obj.data
    across, length, variant = np.asarray(vane_coords, dtype=np.float32).T
    coords = np.column_stack((
        ((variant % 4) + np.clip((across + 1.6)/3.2, .01, .99)) / 4,
        ((variant // 4) + np.clip((length + .08)/1.24, .01, .99)) / 2,
    ))
    loop_indices = np.empty(len(mesh.loops), dtype=np.int32)
    mesh.loops.foreach_get("vertex_index", loop_indices)
    layer = mesh.uv_layers.new(name="Individual vane")
    layer.data.foreach_set("uv", coords[loop_indices].astype(np.float32).ravel())
    # Preserve the first UV set for the species markings and UV-mapped atlas.
    mesh.uv_layers.active_index = 0
    mesh.uv_layers[0].active_render = True
    tree = material.node_tree
    if tree.nodes.get("Vane grain coordinates"):
        return
    # The registered high-resolution image already contains photographed
    # barbs. Reuse its filtered pigment on the physical feathers so a second
    # grain direction cannot cut sideways across the newly modeled vanes.
    pigment = next(node for node in tree.nodes if node.type == "TEX_IMAGE")
    filtered = bpy.data.images.get("Ventral feather | guide-root pigment")
    if filtered:
        pigment.image = filtered
    uv = tree.nodes.new("ShaderNodeUVMap")
    uv.name = "Vane grain coordinates"
    uv.uv_map = layer.name
    texture = tree.nodes.new("ShaderNodeTexImage")
    texture.image = grain_normals()
    normal = tree.nodes.new("ShaderNodeNormalMap")
    normal.uv_map = layer.name
    normal.inputs["Strength"].default_value = strength
    shader = tree.nodes.get("Principled BSDF")
    shader.inputs["Roughness"].default_value = .83
    shader.inputs["Sheen Weight"].default_value = .18
    shader.inputs["Sheen Roughness"].default_value = .76
    shader.inputs["Sheen Tint"].default_value = (.72, .70, .65, 1)
    tree.links.new(uv.outputs["UV"], texture.inputs["Vector"])
    tree.links.new(texture.outputs["Color"], normal.inputs["Color"])
    tree.links.new(normal.outputs["Normal"], shader.inputs["Normal"])
