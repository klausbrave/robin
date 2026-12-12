"""Two orthographic photographs of the included decimated micro-CT surface."""

import bpy, math
from pathlib import Path
from mathutils import Matrix, Vector as V

s = bpy.context.scene
ob = next(o for o in s.objects if o.name.startswith("DK03"))
for item in s.objects:
    if item.type in {"MESH", "LIGHT"}:
        item.hide_render = True
ob.hide_render = False
ob.hide_set(False)
for face in ob.data.polygons:
    face.use_smooth = True
s.frame_set(1)
deps = bpy.context.evaluated_depsgraph_get()
evaluated = ob.evaluated_get(deps)
co = [evaluated.matrix_world @ v.co for v in evaluated.data.vertices]
center = V([(min(v[i] for v in co) + max(v[i] for v in co)) / 2 for i in range(3)])
w = bpy.data.worlds.new("Osteology studio")
w.use_nodes = True
s.world = w
b = w.node_tree.nodes.get("Background")
b.inputs[0].default_value = (0.075, 0.094, 0.088, 1)
b.inputs[1].default_value = 0.7


def aim(o):
    o.rotation_euler = (center - o.location).to_track_quat("-Z", "Y").to_euler()


for name, offset, power, size in [
    ("window", (-0.023, -0.035, 0.043), 0.125, 0.032),
    ("fill", (0.015, 0.032, 0.015), 0.055, 0.041),
    ("edge", (0.027, 0.03, 0.041), 0.085, 0.021),
]:
    data = bpy.data.lights.new(name, "AREA")
    data.energy = power * 0.55
    data.shape = "DISK"
    data.size = size
    o = bpy.data.objects.new(name, data)
    s.collection.objects.link(o)
    o.location = center + V(offset)
    aim(o)
camdata = bpy.data.cameras.new("Museum plate")
cam = bpy.data.objects.new("Skull camera", camdata)
s.collection.objects.link(cam)
s.camera = cam
camdata.type = "ORTHO"
camdata.ortho_scale = 0.041
camdata.clip_start = 0.001
s.render.engine = "CYCLES"
s.cycles.device = "CPU"
s.cycles.samples = 20
s.cycles.use_denoising = True
s.cycles.max_bounces = 4
s.render.use_sequencer = False
s.render.resolution_x = 960
s.render.resolution_y = 600
s.render.resolution_percentage = 100
for i, xyz in enumerate([(0, -0.08, 0.006), (-0.023, -0.012, 0.080)]):
    cam.location = center + V(xyz)
    back = V(xyz).normalized()
    right = (V((1, 0, 0)) - back * back.x).normalized()
    up = back.cross(right)
    cam.rotation_euler = Matrix((right, up, back)).transposed().to_euler()
    s.render.filepath = "/tmp/robin-study/skull%d.png" % i
    bpy.ops.render.render(write_still=True)
