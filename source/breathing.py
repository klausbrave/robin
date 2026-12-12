"""Surface deformation for quiet ventilation and the singing throat.

Both masks operate on the same bind-space coordinates for the skin and its groom.
Amplitudes are visual reconstruction parameters, in millimetres.
"""
from math import tau

import numpy as np

CHEST = "Sternal breathing"
THROAT = "Vocal throat"
PHASE_HZ = 1.02


def volume_modes(metres):
    p = metres * 1000
    x, y, z = p.T
    lower_body = np.exp(-((z - 41.0) / 18.0) ** 2 - ((x + 10.0) / 33.0) ** 2)
    front = np.exp(-((x + 28.0) / 20.0) ** 2)
    sides = np.clip(y / 15.0, -1.0, 1.0)
    lower_body *= np.clip((z - 23.0) / 8.0, 0, 1)
    chest = lower_body[:, None] * np.column_stack(
        (-0.70 * front, 0.65 * sides, np.full_like(z, -0.64))
    )
    neck = np.exp(-((z - 67.5) / 8.6) ** 2 - ((x + 27.0) / 11.2) ** 2)
    neck *= np.clip((77.6 - z) / 4.3, 0, 1)
    throat = neck[:, None] * np.column_stack(
        (-1.50 * np.ones_like(x), .93 * sides, -.44 * np.ones_like(z))
    )
    return chest * .001, throat * .001


def install_volume_modes(scene, rig, groom, portable=False):
    source = [
        o for o in rig.children
        if o.type == "MESH" and o.name.startswith(
            ("Continuous contour surface", "Contour groom |")
        )
    ] + list(groom)
    for obj in source:
        coords = np.empty(len(obj.data.vertices) * 3, dtype=np.float32)
        obj.data.vertices.foreach_get("co", coords)
        coords = coords.reshape(-1, 3)
        if obj.data.shape_keys is None:
            obj.shape_key_add(name="Basis")
        for label, displacement in zip((CHEST, THROAT), volume_modes(coords)):
            key = obj.shape_key_add(name=label)
            key.data.foreach_set("co", (coords+displacement).astype(np.float32).ravel())
            key.slider_min = -.30 if label==CHEST else 0.
            key.slider_max = 1.0
            key.value = 0.
        obj["Body deformation"] = "Bind-space sternum/lateral chest displacement and separate vocal throat expansion."
    if not portable:
        from scene_tools import ASSETS
        envelope = np.load(ASSETS / "Gape envelope.npy")
        animate_volumes(source, envelope, scene.frame_start, scene.frame_end, 120, peak=.56)
    return source


def voice_shapes(scene, activity, sample_rate, phrase_volume=None):
    meshes = [
        o for o in scene.objects if o.type=="MESH" and o.data.shape_keys
        and CHEST in o.data.shape_keys.key_blocks
    ]
    animate_volumes(meshes, activity, scene.frame_start, scene.frame_end, scene.render.fps,
                    sample_rate, phrase_volume=phrase_volume)


def animate_volumes(meshes, activity, first, last, fps, sample_rate=120, peak=1., phrase_volume=None):
    if not meshes:
        return
    frame = np.arange(first, last+1, dtype=float)
    t = (frame-first)/fps
    drive = np.interp(t,np.arange(len(activity))/sample_rate,activity,right=0.)
    fast = phase = 0.
    coast = []
    recurrence = np.exp(-1/fps/.073)
    for amp in drive:
        fast = max(float(amp), fast*recurrence)
        phase += (PHASE_HZ+.58*fast)*tau/fps
        quiet = (.47-.47*np.cos(phase))*(1.-.77*fast)-.19*fast
        coast.append((quiet, peak*fast))
    samples = np.column_stack((frame,np.asarray(coast)))
    if phrase_volume is not None:
        cue_time = np.arange(len(phrase_volume)) / sample_rate
        use_cue = np.isfinite(phrase_volume[:, 0])
        for column in range(2):
            fallback = samples[:, column + 1]
            desired = np.interp(t, cue_time, np.nan_to_num(phrase_volume[:, column]))
            weight = np.interp(t, cue_time, use_cue)
            samples[:, column + 1] = desired + fallback * (1 - weight)
    for obj in meshes:
        shape_keys = obj.data.shape_keys
        action = bpy_action(shape_keys, f"{obj.name} | respiratory motion")
        for column,label in ((1,CHEST),(2,THROAT)):
            curve=action.fcurves.new(f'key_blocks["{label}"].value')
            curve.keyframe_points.add(len(samples))
            curve.keyframe_points.foreach_set("co",samples[:,(0,column)].astype(np.float32).ravel())
            for key in curve.keyframe_points:
                key.interpolation="LINEAR"
            curve.update()


def bpy_action(keys, name):
    import bpy
    action = bpy.data.actions.new(name)
    slot = action.slots.new(id_type="KEY",name="Surface volumes")
    layer = action.layers.new("Chest and throat")
    strip = layer.strips.new(type="KEYFRAME")
    channel = strip.channelbag(slot,ensure=True)
    keys.animation_data_create()
    keys.animation_data.action = action
    keys.animation_data.action_slot = slot
    return channel
