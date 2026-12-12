"""Mesh and rig assembly in measured millimetres; Blender data is stored in metres."""

import math
from pathlib import Path
import bpy
from mathutils import Vector, Matrix, Quaternion

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
V = Vector
Z = V((0, 0, 1))
Y = V((0, 1, 0))
X = V((1, 0, 0))
I = Quaternion((1, 0, 0, 0))
SCALE = 0.001


def coll(name):
    c = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(c)
    return c


def material(name, color, rough=0.55, ior=1.50, tex=None, sheen=0.0, bump=0.0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    m.use_nodes = True
    tree = m.node_tree
    bs = tree.nodes.get("Principled BSDF")
    for k, v in [
        ("Base Color", (*color, 1)),
        ("Roughness", rough),
        ("IOR", ior),
        ("Sheen Weight", sheen),
    ]:
        bs.inputs[k].default_value = v
    if tex:
        im = tree.nodes.new("ShaderNodeTexImage")
        im.image = bpy.data.images.load(str(ASSETS / tex), check_existing=True)
        im.location = (-500, 180)
        tree.links.new(im.outputs["Color"], bs.inputs["Base Color"])
        if bump:
            b = tree.nodes.new("ShaderNodeBump")
            b.inputs["Distance"].default_value = bump
            b.inputs["Strength"].default_value = 0.13
            b.location = (-180, -100)
            tree.links.new(im.outputs["Color"], b.inputs["Height"])
            tree.links.new(b.outputs[0], bs.inputs["Normal"])
    return m


class Batch:
    def __init__(self):
        self.verts = []
        self.faces = []
        self.uv = []
        self.weights = []
        self.slots = []

    def v(self, p, group=None, uv=(0.0, 0.0)):
        i = len(self.verts)
        self.verts.append(tuple(V(p) * SCALE))
        self.uv.append(uv)
        self.weights.append(group)
        return i

    def face(self, *ids, slot=0):
        self.faces.append(ids)
        self.slots.append(slot)

    def grid(self, grid, slot=0, reverse=False):
        for a, b in zip(grid, grid[1:]):
            for j in range(len(a) - 1):
                ids = (a[j], a[j + 1], b[j + 1], b[j])
                self.face(*(ids[::-1] if reverse else ids), slot=slot)

    def finish(self, name, collection, mats, rig=None):
        if not self.faces:
            return
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.verts, [], self.faces)
        me.materials.clear()
        for m in mats:
            me.materials.append(m)
        for p, idx in zip(me.polygons, self.slots):
            p.material_index = idx
            p.use_smooth = True
        uv = me.uv_layers.new(name="Asset UV")
        import numpy as np

        vi = np.empty(len(me.loops), dtype=np.int32)
        me.loops.foreach_get("vertex_index", vi)
        uv.data.foreach_set("uv", np.asarray(self.uv, dtype=np.float32)[vi].ravel())
        me.update()
        ob = bpy.data.objects.new(name, me)
        collection.objects.link(ob)
        if rig:
            ob.parent = rig
            mod = ob.modifiers.new("Avian skeleton", "ARMATURE")
            mod.object = rig
            groups = {}
            single = {}
            for i, w in enumerate(self.weights):
                if not w:
                    continue
                if isinstance(w, str):
                    single.setdefault(w, []).append(i)
                    continue
                for k, val in w.items():
                    if val < 0.0001:
                        continue
                    if k not in groups:
                        groups[k] = ob.vertex_groups.new(name=k)
                    groups[k].add([i], val, "REPLACE")
            for k, ids in single.items():
                if k not in groups:
                    groups[k] = ob.vertex_groups.new(name=k)
                groups[k].add(ids, 1.0, "REPLACE")
        return ob


def ellipsoid(batch, center, axes, radii, group, slot=0, segments=24, rings=14):
    c = V(center)
    a, b, d = [V(q) for q in axes]
    grid = []
    for i in range(rings + 1):
        t = -math.pi / 2 + math.pi * i / rings
        row = []
        for j in range(segments + 1):
            u = math.tau * j / segments
            p = (
                c
                + a * (radii[0] * math.cos(t) * math.cos(u))
                + b * (radii[1] * math.cos(t) * math.sin(u))
                + d * (radii[2] * math.sin(t))
            )
            row.append(batch.v(p, group, (j / segments, i / rings)))
        grid.append(row)
    batch.grid(grid, slot, reverse=a.cross(b).dot(d) < 0)


def tube(batch, pts, rads, group, slot=0, sides=9, ratio=1.0):
    pts = [V(p) for p in pts]
    grid = []
    previous = None
    for i, (p, r) in enumerate(zip(pts, rads)):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(0, i - 1)]).normalized()
        if previous is None:
            guide = Z if abs(d.z) < 0.9 else Y
            side = d.cross(guide).normalized()
        else:
            side = (previous - d * previous.dot(d)).normalized()
        cross = d.cross(side)
        previous = side
        row = []
        for j in range(sides + 1):
            a = math.tau * j / sides
            row.append(
                batch.v(
                    p + r * (side * math.cos(a) + cross * math.sin(a) * ratio),
                    group,
                    (j / sides, i / (len(pts) - 1)),
                )
            )
        grid.append(row)
    batch.grid(grid, slot)
    batch.face(*grid[0][:-1][::-1], slot=slot)
    batch.face(*grid[-1][:-1], slot=slot)


def feather_basis(direction, outward):
    d = V(direction).normalized()
    w = d.cross(V(outward)).normalized()
    n = w.cross(d).normalized()
    return Matrix((w, d, n)).transposed().to_quaternion()


def bone_def(name, a, b, parent, category):
    return (name, V(a), V(b), parent, category)


def create_rig(specs, collection):
    data = bpy.data.armatures.new("Erithacus rubecula • articulation")
    rig = bpy.data.objects.new("European Robin | Pose Rig", data)
    collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    for name, a, b, parent, cat in specs:
        e = data.edit_bones.new(name)
        e.head = a * SCALE
        e.tail = b * SCALE
        if parent:
            e.parent = data.edit_bones[parent]
        bc = data.collections.get(cat) or data.collections.new(cat)
        bc.assign(e)
    bpy.ops.object.mode_set(mode="OBJECT")
    rig.show_in_front = False
    data.display_type = "STICK"
    for p in rig.pose.bones:
        p.rotation_mode = "QUATERNION"
    return rig


def rot(axis, degrees):
    return Quaternion(axis, math.radians(degrees))


def look(camera, target):
    camera.rotation_euler = (
        (V(target) * SCALE - camera.location).to_track_quat("-Z", "Y").to_euler()
    )
