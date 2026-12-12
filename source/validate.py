"""Measure the reopened rig, bind coverage, stance, feather lengths and deployed span."""

import sys, math, json
from pathlib import Path

base = Path(__file__).resolve().parent
sys.path.insert(0, str(base))
import bpy
from mathutils import Vector
import motion, anatomy, feathers

sc = bpy.context.scene
rig = bpy.data.objects["European Robin | Pose Rig"]
pb = rig.pose.bones


def settime(t):
    f = 1 + t * 120
    k = int(f)
    sc.frame_set(k, subframe=f - k)


def point(k, tail=False):
    return (rig.matrix_world @ (pb[k].tail if tail else pb[k].head)) * 1000


def scalar_checks():
    settime(0)
    ref = {s: point("Foot" + feathers.name_side(s)) for s in (-1, 1)}
    error = 0
    for a, b, ofs in [
        (0, motion.HOP - 0.004, Vector((0, 0, 0))),
        (
            motion.HOP + motion.AIR + 0.004,
            motion.TO - 0.004,
            anatomy.ALONG * motion.H_END,
        ),
        (motion.TD + 0.008, motion.DURATION, motion.ARRIVAL),
    ]:
        for i in range(43):
            settime(a + (b - a) * i / 42)
            for s in (-1, 1):
                error = max(
                    error, (point("Foot" + feathers.name_side(s)) - ref[s] - ofs).length
                )
    settime(motion.HOP)
    release = point("Motion")
    settime(motion.HOP + motion.AIR / 2)
    rise = point("Motion").z - release.z
    widths = []
    tips = []
    for i in range(81):
        settime(motion.TO + 0.32 + i / 1200)
        left = [point("P%02d.L" % (k + 1), True) for k in range(10)]
        right = [point("P%02d.R" % (k + 1), True) for k in range(10)]
        widths.append(max(p.y for p in right) - min(p.y for p in left))
        tips.append((point("P07.L", True) - point("Thorax")).z)
    return dict(
        max_planted_foot_drift_mm=round(error, 3),
        hop_apex_mm=round(rise, 3),
        analytic_hop_apex_mm=round(motion.G * motion.AIR**2 / 8, 3),
        min_wingtip_span_mm=round(min(widths), 2),
        max_wingtip_span_mm=round(max(widths), 2),
        primary_7_peak_to_peak_z_mm=round(max(tips) - min(tips), 2),
        hop_takeoff_velocity_m_s=round(motion.VZ / 1000, 4),
        hop_vertical_impulse_N_s=round(0.019 * motion.VZ / 1000, 5),
        mean_push_normal_force_N=round(
            0.019 * (9.80665 + motion.VZ / 1000 / motion.PUSH), 4
        ),
    )


def inventory():
    meshes = [
        o for o in rig.children if o.type == "MESH" and not o.name.startswith("DK03")
    ]
    groups = {b.name for b in rig.data.bones}
    missed = 0
    minsum = 9
    maxsum = 0
    for ob in meshes:
        names = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            total = sum(g.weight for g in v.groups if names[g.group] in groups)
            if total < 0.999:
                missed += 1
            minsum = min(minsum, total)
            maxsum = max(maxsum, total)
    return dict(
        bones=len(groups),
        render_meshes=len(meshes),
        surface_vertices=sum(len(o.data.vertices) for o in meshes),
        surface_triangles=sum(
            sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes
        ),
        unweighted_or_underweighted_vertices=missed,
        min_weight=round(minsum, 6),
        max_weight=round(maxsum, 6),
        missing_packed_images=[
            im.name
            for im in bpy.data.images
            if im.source == "FILE" and not im.packed_file
        ],
        actions=[
            a.name
            for a in bpy.data.actions
            if a.name.startswith(("00", "01", "02", "03", "04", "05"))
        ],
    )


result = {**inventory(), **scalar_checks()}
print("ROBIN_VALIDATION " + json.dumps(result, indent=2))
(base.parent / "renders").mkdir(exist_ok=True)
(base.parent / "renders" / "Rig measurements.json").write_text(
    json.dumps(result, indent=2) + "\n"
)
assert (
    not result["unweighted_or_underweighted_vertices"]
    and not result["missing_packed_images"]
)
assert (
    result["max_planted_foot_drift_mm"] < 0.65
    and abs(result["hop_apex_mm"] - result["analytic_hop_apex_mm"]) < 0.5
)
