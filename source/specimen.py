"""Prepare a lightweight derivative of the CC BY 4.0 DK03 micro-CT skull in native mm."""

import sys
from pathlib import Path
import bpy, numpy as np

args = sys.argv[sys.argv.index("--") + 1 :]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.stl_import(filepath=args[0])
o = bpy.context.object
mod = o.modifiers.new("Preserve major osteological landmarks", "DECIMATE")
mod.ratio = 0.049
bpy.ops.object.modifier_apply(modifier=mod.name)
me = o.data
me.calc_loop_triangles()
v = np.empty(len(me.vertices) * 3, dtype=np.float32)
me.vertices.foreach_get("co", v)
f = np.empty(len(me.loop_triangles) * 3, dtype=np.int32)
me.loop_triangles.foreach_get("vertices", f)
np.savez_compressed(args[1], v=v.reshape(-1, 3), f=f.reshape(-1, 3))
print("Prepared DK03", len(me.vertices), len(me.loop_triangles))
