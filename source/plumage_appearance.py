"""Calibrate ventral feather relief and wing reflectance for native Blender."""

from mathutils.kdtree import KDTree

from contour_filaments import install_native_contour_filaments

MINIMUM_RELIEF = 0.000055
FINISHES = {
    "Remiges | individual adult vane pigment": ((0.66, 0.68, 0.57), 0.86, 0.83, 0.56),
    "Primary median coverts | warm roots and soft tips": ((0.66, 0.70, 0.61), 0.76, 0.84, 0.56),
    "Upperwing and rectrices | registered keratin": ((0.65, 0.69, 0.60), 0.72, 0.81, 0.56),
    "Folded wing | registered individual feather pigment": ((0.84, 0.89, 0.82), 0.81, 0.81, 0.56),
    "Flight feather shafts | registered keratin": ((0.72, 0.73, 0.66), 1.0, 0.82, 0.56),
}


def settle_contour(mesh, support, shell_normals, retention, smoothing):
    original_normals = [vertex.normal.copy() for vertex in mesh.vertices]
    normals = []
    for vertex, original in zip(mesh.vertices, original_normals):
        base, index, _ = support.find(vertex.co)
        direction = shell_normals[index]
        offset = max(0.0, (vertex.co - base).dot(direction) - MINIMUM_RELIEF)
        normals.append(original.lerp(direction, smoothing).normalized())
        vertex.co -= direction * (offset * (1 - retention))
    mesh.update()
    mesh.normals_split_custom_set_from_vertices(normals)


def finish(material, pigment, relief, roughness, reflection):
    calibrated = material.copy()
    tree = calibrated.node_tree
    shader = tree.nodes.get("Principled BSDF")
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Specular IOR Level"].default_value *= reflection
    for node in tree.nodes:
        if node.type in {"BUMP", "NORMAL_MAP"}:
            node.inputs["Strength"].default_value *= relief
    if pigment is not None:
        colour = shader.inputs["Base Color"]
        if colour.is_linked:
            multiply = tree.nodes.new("ShaderNodeMixRGB")
            multiply.blend_type = "MULTIPLY"
            multiply.label = "Adult wing feather reflectance"
            multiply.location = (shader.location.x - 220, shader.location.y + 125)
            multiply.inputs[0].default_value = 1
            multiply.inputs[2].default_value = (*pigment, 1)
            tree.links.new(colour.links[0].from_socket, multiply.inputs[1])
            tree.links.new(multiply.outputs[0], colour)
        else:
            source = colour.default_value
            colour.default_value = (*(source[i] * pigment[i] for i in range(3)), source[3])
    return calibrated


def smooth_range(tree, name, value, intervals, location):
    node = tree.nodes.new("ShaderNodeMapRange")
    node.label = name
    node.location = location
    node.interpolation_type = "SMOOTHSTEP"
    for axis, endpoint in zip(("From Min", "From Max", "To Min", "To Max"), intervals):
        node.inputs[axis].default_value = endpoint
    tree.links.new(value, node.inputs["Value"])
    return node.outputs["Result"]


def soften_ventral_microrelief(shell):
    material = shell.data.materials[0].copy()
    shell.data.materials[0] = material
    tree = material.node_tree
    bump = next((node for node in tree.nodes if node.type == "BUMP"), None)
    if bump is None:
        return
    coord = tree.nodes.new("ShaderNodeTexCoord")
    coord.location = (-1200, -350)
    split = tree.nodes.new("ShaderNodeSeparateXYZ")
    split.location = (-980, -350)
    tree.links.new(coord.outputs["UV"], split.inputs[0])
    azimuth = tree.nodes.new("ShaderNodeMath")
    azimuth.operation = "PINGPONG"
    azimuth.location = (-780, -350)
    azimuth.inputs[1].default_value = 0.5
    tree.links.new(split.outputs["X"], azimuth.inputs[0])
    lateral = smooth_range(tree, "Ventral contour tract", azimuth.outputs[0], (0.21, 0.35, 0, 1), (-600, -350))
    axial = smooth_range(tree, "Below the chin", split.outputs["Y"], (0.64, 0.76, 1, 0), (-600, -570))
    tract = tree.nodes.new("ShaderNodeMath")
    tract.operation = "MULTIPLY"
    tract.location = (-390, -370)
    tree.links.new(lateral, tract.inputs[0])
    tree.links.new(axial, tract.inputs[1])
    original = bump.inputs["Strength"].default_value
    relief = smooth_range(tree, "Ventral barb depth", tract.outputs[0], (0, 1, original, 0.47 * original), (-175, -370))
    tree.links.new(relief, bump.inputs["Strength"])


def refine_native_plumage(scene):
    """Adjust the bind coat before installing the breathing shape keys."""
    shell = scene.objects["Continuous contour surface"]
    support = KDTree(len(shell.data.vertices))
    normals = []
    for vertex in shell.data.vertices:
        support.insert(vertex.co, vertex.index)
        normals.append(vertex.normal.copy())
    support.balance()
    layers = (
        ("Ventral contour | overlapping vanes", 0.21, 0.76, 0.58, 0.70),
        ("Ventral contour | barbs and loose fringes", 0.81, 0.42, 1.0, 0.56),
    )
    for name, retention, smoothing, relief, reflection in layers:
        mesh = scene.objects[name].data
        settle_contour(mesh, support, normals, retention, smoothing)
        mesh.materials[0] = finish(mesh.materials[0], None, relief, 0.88, reflection)
    face = scene.objects.get("Facial plumage | crown, cheek and lores")
    if face is not None:
        settle_contour(face.data, support, normals, 0.20, 0.73)
        pigments = face.data.color_attributes.get("Vane shading")
        if pigments is not None:
            for color in pigments.data:
                value = .72 + .28 * color.color[0]
                color.color = (value, value, value, 1)
    soften_ventral_microrelief(shell)

    calibrated = {}
    for obj in scene.objects:
        if obj.type != "MESH" or obj.name == "Rectrices":
            continue
        for slot in obj.material_slots:
            source = slot.material
            if source is None or source.name not in FINISHES:
                continue
            if source.name not in calibrated:
                calibrated[source.name] = finish(source, *FINISHES[source.name])
            slot.material = calibrated[source.name]

    return install_native_contour_filaments(scene, shell)
