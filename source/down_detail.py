"""Plumulaceous feather study with rooted guide motion and explicit barbules."""

import math
from random import Random

import bpy
import numpy as np
from mathutils import Vector

MM = 0.001
FRAME_COUNT = 72


def material(name, colour, roughness, sheen=0.0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*colour, 1.0)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = mat.diffuse_color
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Sheen Weight"].default_value = sheen
    return mat


class Filaments:
    """Tapered strands with vertex-coincident barb and barbule roots."""

    def __init__(self):
        self.points = []
        self.faces = []
        self.groups = []
        self.slots = []

    def tube(self, path, radius, slot, branch, sides=5):
        start = len(self.points)
        reference = Vector((0, 1, 0))
        for index, point in enumerate(path):
            direction = (
                path[min(index + 1, len(path) - 1)] - path[max(0, index - 1)]
            ).normalized()
            if abs(direction.dot(reference)) > 0.96:
                reference = Vector((1, 0, 0))
            normal = reference.cross(direction).normalized()
            cross = direction.cross(normal)
            ratio = index / (len(path) - 1)
            width = radius * (0.95 * (1 - ratio) ** 0.72 + 0.025)
            for side in range(sides):
                angle = math.tau * side / sides
                position = point + width * (
                    normal * math.cos(angle) + cross * math.sin(angle)
                )
                self.points.append(tuple(position))
                self.groups.append(branch)
                if index:
                    a = start + sides * (index - 1) + side
                    b = start + sides * (index - 1) + (side + 1) % sides
                    self.faces.append((a, b, b + sides, a + sides))
                    self.slots.append(slot)

    def create(self, collection, name, materials):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(
            [tuple(c * MM for c in p) for p in self.points], [], self.faces
        )
        mesh.update()
        for mat in materials:
            mesh.materials.append(mat)
        mesh.polygons.foreach_set("material_index", self.slots)
        mesh.polygons.foreach_set("use_smooth", [True] * len(self.faces))
        obj = bpy.data.objects.new(name, mesh)
        collection.objects.link(obj)
        return obj


def guide_path(root, direction, length, turn, wave):
    """One soft curving rachis branch, expressed in millimetres."""
    sideways = direction.cross(Vector((0.05, 0.1, 1.0))).normalized()
    vertical = Vector((0, 0, 1.0))

    def point(t):
        return (
            root
            + direction * (length * (t - 0.11 * t**3))
            + sideways * (turn * t**2 + wave * math.sin(math.pi * t) * t)
            + vertical * (length * 0.47 * math.sin(math.pi * t * 0.72))
        )

    return point


def plumule(collection, origin, index, mats, magnitude, count, rng):
    """Build one downy feather with loosely branching, uncoupled barbules."""
    geometry = Filaments()
    root = Vector(origin)
    rachis = Vector((rng.uniform(-0.24, 0.11), rng.uniform(-0.18, 0.18), 1.0))
    stem_height = magnitude * rng.uniform(0.72, 1.17)
    stem = [root + rachis * (stem_height * i / 9) for i in range(10)]
    geometry.tube(stem, 0.067 * magnitude, 0, -1, sides=6)

    branch_phase = []
    branch_roots = []
    for branch in range(count):
        fraction = branch / (count - 1)
        angle = branch * 2.399963 + rng.uniform(-0.18, 0.18) + index * 0.13
        pitch = rng.uniform(0.03, 0.7) + 0.49 * fraction
        direction = Vector(
            (math.cos(angle), math.sin(angle) * 0.80, pitch)
        ).normalized()
        length = magnitude * rng.uniform(2.25, 5.0) * (1 - 0.18 * fraction)
        base = root + rachis * (stem_height * (0.64 + 0.34 * fraction))
        branch_roots.append(base)
        branch_phase.append(math.cos(angle + 0.65) * 0.56 + rng.uniform(-0.40, 0.4))
        path = guide_path(
            base, direction, length, rng.uniform(-0.8, 0.8), rng.uniform(-0.56, 0.56)
        )
        geometry.tube(
            [path(i / 13) for i in range(14)],
            rng.uniform(0.023, 0.042),
            1 if branch % 3 else 2,
            branch,
            sides=5,
        )
        for i in range(5, 28):
            u = i / 31.0 + rng.uniform(-0.008, 0.008)
            attachment = path(u)
            along = (path(u + 0.01) - path(u - 0.01)).normalized()
            perpendicular = along.cross(Vector((0.11, 0.23, 1.0))).normalized()
            for side in (-1, 1):
                length_mod = (0.55 + 0.53 * math.sin(math.pi * u)) * (1 - 0.34 * u)
                length = rng.uniform(0.30, 1.04) * magnitude * length_mod
                outward = (
                    along * (0.39 + 0.23 * u)
                    + perpendicular * (side * rng.uniform(0.48, 0.96))
                    + Vector((0, 0, rng.uniform(-0.26, 0.66)))
                ).normalized()
                scatter = rng.uniform(-0.22, 0.34)
                fine = [
                    attachment
                    + outward * length * t
                    + Vector((0.035, scatter * t**2, 0.24 * t**2)) * length
                    for t in (0.0, 0.29, 0.65, 1.0)
                ]
                geometry.tube(
                    fine,
                    rng.uniform(0.010, 0.0165),
                    1 + (i + branch) % 3,
                    branch,
                    sides=4,
                )

    obj = geometry.create(collection, f"Plumule {index + 1:02d}", mats)
    obj["Barbs"] = count
    obj["Barbules"] = count * 46

    points = np.asarray(geometry.points, dtype=np.float32)
    ids = np.asarray(geometry.groups, dtype=np.int32)
    is_barb = ids >= 0
    relative = points - np.asarray(root, dtype=np.float32)
    height = np.maximum(relative[:, 2], 0.0)
    fixed = np.clip(height / (1.45 * magnitude), 0.0, 1.0)
    distance = np.linalg.norm(relative, axis=1)
    influence = fixed**1.7 * (distance / magnitude) ** 1.18
    branch_bases = np.asarray(branch_roots, dtype=np.float32)
    phase = np.asarray(branch_phase, dtype=np.float32)[ids[is_barb]]
    reach = np.linalg.norm(points[is_barb] - branch_bases[ids[is_barb]], axis=1)
    branch_influence = np.clip(reach / 0.55, 0.0, 1.0)
    stiffness = np.ones(len(points), np.float32)
    stiffness[is_barb] += phase * 0.26 * branch_influence
    bend = influence * stiffness
    atlas = {
        "Gust along the plumules": np.column_stack(
            (0.49 * bend, 0.073 * bend, -0.29 * bend - 0.14 * relative[:, 0] * fixed)
        ),
        "Rebound through free branches": np.column_stack(
            (
                -0.31 * bend,
                -0.036 * bend,
                0.062 * bend + 0.13 * relative[:, 0] * fixed,
            )
        ),
    }

    fine_flex = np.zeros(len(points), dtype=np.float32)
    fine_flex[is_barb] = phase * reach**1.47 * branch_influence * fixed[is_barb]
    atlas["Barb and barbule spread"] = np.column_stack(
        (fine_flex * 0.11, fine_flex * 0.17, fine_flex * 0.09)
    )

    obj.shape_key_add(name="Rest")
    keys = {}
    for name, delta in atlas.items():
        key = obj.shape_key_add(name=name)
        key.slider_min = -1.0
        key.slider_max = 1.0
        key.data.foreach_set("co", ((points + delta) * MM).ravel())
        keys[name] = key

    # The same passing pulse reaches neighbouring follicles at successively later times.
    delay = 0.019 * (root.x + 8.0) + rng.uniform(-0.026, 0.045)
    for frame in range(1, FRAME_COUNT + 1):
        t = (frame - 1) / (FRAME_COUNT - 1)
        pulse = math.exp(-(((t - 0.31 - delay) / 0.134) ** 2))
        rebound = 0.68 * math.exp(-(((t - 0.53 - delay) / 0.095) ** 2))
        quiet = min(1.0, 8.0 * t, 8.0 * (1.0 - t))
        fine = quiet * (0.09 + 0.41 * pulse + 0.33 * rebound)
        values = (
            quiet * pulse,
            quiet * rebound,
            fine * math.sin(16.0 * math.pi * (t - delay) + 1.2),
        )
        for key, value in zip(keys.values(), values):
            key.value = value
            key.keyframe_insert(data_path="value", frame=frame)
    return obj


def surface_height(x, y):
    return -0.026 * (x - 0.6) ** 2 - 0.104 * (y + 0.8) ** 2 + 0.07 * math.sin(x * 0.55)


def root_surface(collection):
    mesh = bpy.data.meshes.new("Curved feather-bearing skin")
    ny, nx = 44, 86
    coords = []
    quads = []
    for j in range(ny + 1):
        y = -16 + j / ny * 35
        for i in range(nx + 1):
            x = -28 + i / nx * 56
            coords.append((x * MM, y * MM, surface_height(x, y) * MM))
            if i and j:
                end = j * (nx + 1) + i
                quads.append((end - nx - 2, end - nx - 1, end, end - 1))
    mesh.from_pydata(coords, [], quads)
    mesh.update()
    mat = material("Skin | mottled warm slate", (0.101, 0.069, 0.046), 0.68)
    tree = mat.node_tree
    shader = tree.nodes.get("Principled BSDF")
    coordinates = tree.nodes.new("ShaderNodeTexCoord")
    mottled = tree.nodes.new("ShaderNodeTexNoise")
    mottled.inputs["Scale"].default_value = 42
    tex = tree.nodes.new("ShaderNodeValToRGB")
    tex.color_ramp.elements[0].position = 0.15
    tex.color_ramp.elements[0].color = (0.032, 0.017, 0.012, 1)
    tex.color_ramp.elements[1].position = 0.84
    tex.color_ramp.elements[1].color = (0.176, 0.117, 0.079, 1)
    fine = tree.nodes.new("ShaderNodeTexNoise")
    fine.inputs["Scale"].default_value = 255
    fine.inputs["Detail"].default_value = 2
    bump = tree.nodes.new("ShaderNodeBump")
    bump.inputs["Distance"].default_value = 0.00016
    bump.inputs["Strength"].default_value = 0.23
    tree.links.new(coordinates.outputs["Generated"], mottled.inputs["Vector"])
    tree.links.new(coordinates.outputs["Generated"], fine.inputs["Vector"])
    tree.links.new(mottled.outputs["Fac"], tex.inputs["Fac"])
    tree.links.new(tex.outputs["Color"], shader.inputs["Base Color"])
    tree.links.new(fine.outputs["Fac"], bump.inputs["Height"])
    tree.links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    mesh.materials.append(mat)
    mesh.polygons.foreach_set("use_smooth", [True] * len(quads))
    obj = bpy.data.objects.new("Root surface", mesh)
    collection.objects.link(obj)


def point_at(obj, target):
    obj.rotation_euler = (
        (Vector(target) * MM - obj.location).to_track_quat("-Z", "Y").to_euler()
    )


def light(collection, name, pos, target, size, power, colour):
    data = bpy.data.lights.new(name, "AREA")
    data.shape = "DISK"
    data.size = size * MM
    data.energy = power
    data.color = colour
    obj = bpy.data.objects.new(name, data)
    collection.objects.link(obj)
    obj.location = Vector(pos) * MM
    point_at(obj, target)


def create_down_scene():
    """Return the isolated 72-frame macro study for the assembly script."""
    scene = bpy.data.scenes.new("Down | gust across the follicles")
    feathers = bpy.data.collections.new("Rooted feathers")
    scene.collection.children.link(feathers)
    stage = bpy.data.collections.new("Down study | macro setup")
    scene.collection.children.link(stage)
    scene.frame_start = 1
    scene.frame_end = FRAME_COUNT
    scene.render.fps = 24
    scene.render.resolution_x = 1440
    scene.render.resolution_y = 864
    scene.render.resolution_percentage = 100
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 20
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    scene.render.use_motion_blur = False
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"

    world = bpy.data.worlds.new("Down study | deep green")
    world.use_nodes = True
    sky = world.node_tree.nodes.get("Background")
    sky.inputs["Color"].default_value = (0.019, 0.043, 0.037, 1.0)
    sky.inputs["Strength"].default_value = 0.88
    scene.world = world
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.length_unit = "MILLIMETERS"
    scene["Study"] = (
        "Exposed branching down-like plumules. Rooted shape-key flex from a travelling pulse."
    )
    scene["Geometry"] = (
        "Tapered cross-sections. Actual rachises, barbs, and loose unhooked barbules."
    )

    mats = (
        material("Down | stem", (0.223, 0.137, 0.076), 0.52, 0.16),
        material("Down | buff", (0.480, 0.367, 0.237), 0.43, 0.22),
        material("Down | pale straw", (0.654, 0.517, 0.331), 0.53, 0.27),
        material("Down | warm grey", (0.311, 0.244, 0.182), 0.54, 0.18),
    )
    rng = Random(181204)
    for index, (x, y, scale, branches) in enumerate(
        [
            (-7.6, 1.7, 0.86, 21),
            (-5.15, -0.2, 1.05, 25),
            (-2.4, 1.6, 0.90, 21),
            (-0.35, -1.35, 1.23, 29),
            (2.3, 0.95, 0.85, 21),
            (4.5, -0.9, 1.05, 25),
            (6.9, 1.8, 0.90, 21),
        ]
    ):
        plumule(
            feathers,
            (x, y, surface_height(x, y) - 0.025),
            index,
            mats,
            scale,
            branches,
            rng,
        )
    root_surface(stage)

    camera_data = bpy.data.cameras.new("Down study | 100 mm macro")
    camera_data.type = "ORTHO"
    camera_data.ortho_scale = 0.029
    camera_data.clip_start = 0.001
    camera_data.clip_end = 1.0
    camera = bpy.data.objects.new("Camera | down macro", camera_data)
    stage.objects.link(camera)
    camera.location = Vector((3.9, -38.0, 12.4)) * MM
    point_at(camera, (1.4, 0.0, 2.85))
    scene.camera = camera

    light(
        stage, "Large soft key", (-13, -19, 22), (0, 0, 1), 24, 39e-3, (1.0, 0.88, 0.69)
    )
    light(
        stage,
        "Warm separating rim",
        (14, 11, 17),
        (1, 0, 3),
        12,
        34e-3,
        (1.0, 0.76, 0.44),
    )
    light(stage, "Cool fill", (-8, 1, 9), (0, 0, 1), 20, 7e-3, (0.65, 0.84, 1.0))

    for t, label in [
        (1, "Rest"),
        (21, "Gust reaches left follicles"),
        (34, "Right follicles catch up"),
        (51, "Rebound"),
        (72, "Rest"),
    ]:
        scene.timeline_markers.new(label, frame=t)
    scene.frame_set(1)
    return scene
