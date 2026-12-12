"""Stage authentic recordings against an independently animated robin bill."""

import json
import hashlib
import math
import wave
from pathlib import Path

import bpy
import numpy as np
from anatomy import eye
from eye_detail import bone_quaternions
from breathing import voice_shapes
from mathutils import Matrix, Vector
from motion import orient, rot

ROOT = Path(__file__).resolve().parents[1]
REPERTOIRE = ROOT / "assets" / "repertoire" / "manifest.json"
MOTION_BANK = ROOT / "viewer" / "public" / "assets" / "repertoire" / "motion.json"
SCENE_NAME = "Voice | European robin repertoire"
VIDEO_FPS = 24
GAPE_RATE = 120
PRE_ROLL = 18
NEXT_CALL_GAP = 21
MM = 0.001
REFERENCE_GAPE = 14.5
GAPE_DEGREES = {
    "breeding_song": 19.0,
    "autumn_song": 17.0,
    "winter_song": 16.0,
    "night_song": 18.0,
    "subsong": 9.2,
    "tick": 9.5,
    "contact": 10.4,
    "alarm": 16.2,
    "flight": 10.5,
}


def read_recordings(manifest=None):
    """Resolve the voice manifest, including a fallback for old project copies."""
    manifest = REPERTOIRE if manifest is None else Path(manifest)
    if manifest.is_file():
        records = json.loads(manifest.read_text(encoding="utf-8"))
        if isinstance(records, dict):
            records = records["recordings"]
        return [
            {
                **entry,
                "path": manifest.parent / entry["file"],
            }
            for entry in records
        ]
    return [
        {
            "id": "contact",
            "name": "Contact call",
            "type": "Call",
            "path": ROOT / "assets" / "Woodland contact call.wav",
        }
    ]


def read_phrase_bank():
    try:
        bank = json.loads(MOTION_BANK.read_text(encoding="utf-8"))
        if bank["rate"] > 0 and bank["scale"] > 0:
            return bank
    except (OSError, TypeError, ValueError, KeyError):
        pass
    return None


def sample_phrase(bank, entry, duration):
    """Accept a shared track only when it belongs to the exact audio take."""
    if not bank:
        return None
    track = bank.get("tracks", {}).get(entry["id"])
    if not track or track.get("sha256") != hashlib.sha256(entry["path"].read_bytes()).hexdigest():
        return None
    try:
        channels = np.asarray(track["samples"], dtype=float).reshape(-1, 4) / bank["scale"]
    except (TypeError, ValueError, KeyError):
        return None
    if not len(channels) or abs(track.get("duration", 0) - duration) > .010:
        return None
    target = np.arange(math.ceil(duration * GAPE_RATE)) / GAPE_RATE
    source = np.arange(len(channels)) / bank["rate"]
    return np.column_stack([np.interp(target, source, channel) for channel in channels.T])


def vocal_envelope(path):
    """Return a syllable activity curve in 120 Hz samples and the recording length."""
    with wave.open(str(path), "rb") as recording:
        rate = recording.getframerate()
        samples = recording.getnframes()
        if recording.getsampwidth() != 2:
            raise ValueError(f"{path.name} must use 16-bit PCM.")
        data = np.frombuffer(recording.readframes(samples), "<i2").astype(np.float64)
        audio = data.reshape(-1, recording.getnchannels()).mean(axis=1) / 32768.0
    if not len(audio):
        raise ValueError(f"{path.name} is empty.")
    seconds = len(audio) / rate
    steps = math.ceil(seconds * GAPE_RATE) + 1
    length = 2 * int(rate * 0.010) + 1
    padded = np.pad(audio, length // 2)
    centers = np.minimum(
        np.rint(np.arange(steps) * rate / GAPE_RATE).astype(int), len(audio) - 1
    )
    slices = np.lib.stride_tricks.sliding_window_view(padded, length)[centers]
    power = np.abs(np.fft.rfft(slices * np.hanning(length), axis=1)) ** 2
    frequencies = np.fft.rfftfreq(length, d=1 / rate)
    bird_band = (frequencies >= 1550) & (frequencies <= 11200)
    noise_by_frequency = np.quantile(power, 0.34, axis=0)
    in_band = np.maximum(power[:, bird_band] - noise_by_frequency[bird_band] * 2.5, 0)
    rms = np.sqrt(np.sum(in_band, axis=1))
    upper = np.quantile(rms, 0.985)
    if upper < 1e-10:
        return np.zeros(steps), seconds
    floor = max(np.quantile(rms, 0.40) * 2.2, upper * 0.085)
    drive = np.clip((rms - floor) / max(upper - floor, upper * 0.5), 0, 1)
    drive = drive**0.62
    # A fast attack catches ticks. A 24 ms relaxation keeps their openings visible on 24 fps playback.
    leak = math.exp(-1 / (GAPE_RATE * 0.024))
    result = np.zeros(steps + 7)
    for i, value in enumerate(np.pad(drive, (0, len(result) - steps)), start=0):
        result[i] = max(value, result[i - 1] * leak if i else 0)
    result[-1] = 0.0
    return result, seconds


def is_rig_descendant(obj, rig):
    current = obj.parent
    while current is not None:
        if current == rig:
            return True
        current = current.parent
    return False


def duplicate_character(scene, original, rig):
    """Share static mesh data while isolating every stage's pose and shape keys."""
    collection = bpy.data.collections.new("Voice | posed performer")
    scene.collection.children.link(collection)
    copies = {rig: rig.copy()}
    for obj in original.objects:
        if (
            obj.type in {"MESH", "CURVES"}
            and not obj.hide_render
            and is_rig_descendant(obj, rig)
            and not obj.name.startswith(
                ("DK03", "Pennaceous barb geometry", "Tapered rachides")
            )
        ):
            duplicate = obj.copy()
            if getattr(obj.data, "shape_keys", None):
                duplicate.data = obj.data.copy()
                duplicate.data.shape_keys.animation_data_clear()
                for shape in duplicate.data.shape_keys.key_blocks:
                    if shape != duplicate.data.shape_keys.reference_key:
                        shape.value = 0.0
            copies[obj] = duplicate
    for source, obj in copies.items():
        obj.name = "Voice | " + source.name
        obj.animation_data_clear()
        collection.objects.link(obj)
        obj.parent = copies.get(source.parent)
        for modifier in obj.modifiers:
            if modifier.type == "ARMATURE":
                modifier.object = copies.get(modifier.object, modifier.object)
    performance = copies[rig]
    pose = performance.pose
    for bone in pose.bones:
        bone.matrix_basis = Matrix.Identity(4)
        bone.rotation_mode = "QUATERNION"
    return performance


def frame_markers(scene, recordings):
    editor = scene.sequence_editor_create()
    markers = []
    bank = read_phrase_bank()
    start = scene.frame_start + PRE_ROLL
    for index, entry in enumerate(recordings, 1):
        envelope, duration = vocal_envelope(entry["path"])
        phrasing = sample_phrase(bank, entry, duration)
        finish = start + math.ceil(duration * VIDEO_FPS)
        name = entry["name"]
        item = editor.strips.new_sound(
            f"{index:02d} · {name}", str(entry["path"]), channel=1, frame_start=start
        )
        # Blender rounds a WAV's strip duration to whole frames.
        item.frame_final_end = finish
        item.sound.pack()
        scene.timeline_markers.new(f"{index:02d}  {name}", frame=start)
        markers.append(
            {
                **{k: v for k, v in entry.items() if k != "path"},
                "start_frame": start,
                "end_frame_exclusive": finish,
                "audio_seconds": duration,
                "strip": item.name,
                "envelope": envelope,
                "phrasing": phrasing,
                "motion": "Shared recording phase tracks" if phrasing is not None else "Spectral envelope",
            }
        )
        start = finish + NEXT_CALL_GAP
    scene.frame_end = start - 1
    scene["Recordings"] = json.dumps(
        [{k: v for k, v in item.items() if k not in ("envelope", "phrasing")} for item in markers],
        ensure_ascii=False,
        indent=2,
    )
    return markers


def animate_voice(scene, performance, tracks):
    total_frames = (scene.frame_end - scene.frame_start) * GAPE_RATE // VIDEO_FPS + 1
    activity = np.zeros(total_frames)
    gape_limits = np.zeros(total_frames)
    volume = np.full((total_frames, 2), np.nan)
    nod = np.zeros(total_frames)
    for item in tracks:
        start = (item["start_frame"] - scene.frame_start) * GAPE_RATE // VIDEO_FPS
        phrasing = item.get("phrasing")
        if phrasing is not None:
            channels = phrasing[: total_frames - start]
            finish = start + len(channels)
            activity[start:finish] = channels[:, 0]
            gape_limits[start:finish] = REFERENCE_GAPE
            volume[start:finish] = channels[:, (2, 1)]
            nod[start:finish] = np.degrees(channels[:, 3])
            # A clipped recording can end mid-note. Let the bill settle
            # during the inter-recording gap, without extending its sound.
            return_count = min(total_frames - finish, round(.10 * GAPE_RATE))
            if return_count:
                decay = np.exp(-np.arange(1, return_count + 1) / GAPE_RATE / .032)
                activity[finish:finish + return_count] = channels[-1, 0] * decay
                gape_limits[finish:finish + return_count] = REFERENCE_GAPE
        else:
            envelope = item["envelope"][: total_frames - start]
            finish = start + len(envelope)
            activity[start:finish] = envelope
            nominal = 18.0 if item.get("type", "").lower() == "song" else 13.0
            gape_limits[start:finish] = GAPE_DEGREES.get(item["id"], nominal)
            nod[start:finish] = .85 * envelope
    pose = performance.pose.bones
    rest = {
        bone.name: bone.matrix_local.to_quaternion() for bone in performance.data.bones
    }
    horizontal = Vector((0, 1, 0))
    vertical = Vector((0, 0, 1))
    pose["Mandible"].rotation_mode = "QUATERNION"
    for i, amp in enumerate(activity):
        frame = scene.frame_start + i * VIDEO_FPS / GAPE_RATE
        mandible = pose["Mandible"]
        mandible.rotation_quaternion = orient(
            rest["Mandible"], rot(horizontal, -amp * gape_limits[i])
        )
        mandible.keyframe_insert(
            "rotation_quaternion", frame=frame, group="Recorded syllables"
        )
        if i % 5 == 0:
            time = i / GAPE_RATE
            pose["Head"].rotation_quaternion = orient(
                rest["Head"],
                rot(vertical, 1.8 * math.sin(time * 1.23))
                @ rot(horizontal, 0.9 * math.sin(time * 3.1) + nod[i]),
            )
            pose["Head"].keyframe_insert(
                "rotation_quaternion", frame=frame, group="Listening pose"
            )
    for index, item in enumerate(tracks):
        # Blink between clips and during a quiet window if a longer recording allows it.
        closed_at = item["start_frame"] - 6
        if index == 0:
            closed_at = item["start_frame"] - 9
        if "Nictitating.L" in pose:
            # Share the same nasal sweep as the eye study, with silence around each clip.
            for sample in range(29):
                t = 0.07 + sample / GAPE_RATE
                at = closed_at + (t - 0.18) * VIDEO_FPS
                for name, quaternion in bone_quaternions(performance, t, "blink"):
                    if not name.startswith("Nictitating"):
                        continue
                    pose[name].rotation_quaternion = quaternion
                    pose[name].keyframe_insert(
                        "rotation_quaternion", frame=at, group="Nictitating blinks"
                    )
        else:
            for side, suffix in ((-1, ".L"), (1, ".R")):
                name = "Blink" + suffix
                if name not in pose:
                    continue
                _, outward, tangent, up = eye(side)
                sign = 1 if tangent.cross(outward).dot(up) > 0 else -1
                for shift, weight in ((-2, 0), (0, 1), (1, 1), (3, 0)):
                    pose[name].rotation_quaternion = orient(
                        rest[name], rot(tangent, sign * 136 * weight)
                    )
                    pose[name].keyframe_insert(
                        "rotation_quaternion", frame=closed_at + shift, group="Blinks"
                    )
    voice_shapes(scene, activity, GAPE_RATE, phrase_volume=volume)
    performance.animation_data.action.name = "Voice | syllable-synchronised performance"


def camera_lighting(scene, source):
    scene.world = source.world
    studio = bpy.data.collections.new("Voice | quiet woodland framing")
    scene.collection.children.link(studio)
    camera = bpy.data.cameras.new(studio.name)
    camera.type = "ORTHO"
    camera.ortho_scale = 0.067
    camera.clip_start = 0.001
    view = bpy.data.objects.new(camera.name, camera)
    studio.objects.link(view)
    view.location = Vector((-67, -140, 98)) * MM
    target = Vector((-22.5, -3.5, 72)) * MM
    view.rotation_euler = (target - view.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = view
    plate_image = bpy.data.images.get("Forest canopy bokeh.jpg")
    if plate_image:
        background = bpy.data.meshes.new("Voice | canopy plate")
        background.from_pydata(
            [
                (-0.043, -0.030, 0),
                (0.043, -0.030, 0),
                (0.043, 0.030, 0),
                (-0.043, 0.030, 0),
            ],
            [],
            [(0, 1, 2, 3)],
        )
        uvs = background.uv_layers.new()
        for uv, coords in zip(
            uvs.data, ((0.04, 0.36), (0.78, 0.36), (0.78, 0.78), (0.04, 0.78))
        ):
            uv.uv = coords
        material = bpy.data.materials.new("Voice | soft forest backdrop")
        material.use_nodes = True
        nodes = material.node_tree.nodes
        links = material.node_tree.links
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = plate_image
        emission = nodes.new("ShaderNodeEmission")
        emission.inputs["Strength"].default_value = 0.49
        links.new(tex.outputs["Color"], emission.inputs["Color"])
        links.new(emission.outputs[0], nodes["Material Output"].inputs["Surface"])
        background.materials.append(material)
        plate = bpy.data.objects.new(background.name, background)
        studio.objects.link(plate)
        plate.rotation_euler = view.rotation_euler
        plate.location = view.location + view.rotation_euler.to_matrix() @ Vector(
            (0, 0, -0.46)
        )

    # Broad reflections define the eye while angled fill reveals the dark bill.
    for name, position, size, power, tint in [
        ("Warm canopy key", (-61, -83, 141), 87, 0.32, (1.0, 0.89, 0.72)),
        ("Cool leaf fill", (19, -79, 61), 61, 0.070, (0.68, 0.83, 1.0)),
        ("Crown rim", (4, 38, 125), 48, 0.17, (1.0, 0.75, 0.44)),
    ]:
        area = bpy.data.lights.new("Voice | " + name, "AREA")
        area.shape = "DISK"
        area.size = size * MM
        area.energy = power
        area.color = tint
        light = bpy.data.objects.new(area.name, area)
        studio.objects.link(light)
        light.location = Vector(position) * MM
        light.rotation_euler = (
            (target - light.location).to_track_quat("-Z", "Y").to_euler()
        )


def install_voice_scenes(study_scene, rig, manifest=None):
    """Add the acoustic repertoire as one native scene with packed sound strips."""
    recordings = read_recordings(manifest)
    if not recordings:
        raise ValueError("The robin repertoire is empty.")
    scene = bpy.data.scenes.new(SCENE_NAME)
    scene.frame_start = 1
    scene.render.fps = VIDEO_FPS
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 800
    scene.render.resolution_percentage = 100
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 24
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.use_sequencer = False
    scene.render.use_compositing = False
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.use_audio = True
    scene.sync_mode = "AUDIO_SYNC"
    scene["Description"] = (
        "Each timeline marker starts a recording. Open the Video Sequencer to inspect or mute its audio. "
        "The bill, throat and sternum follow phrasing from the recordings. Their geometric amplitudes are authored."
    )
    performance = duplicate_character(scene, study_scene, rig)
    camera_lighting(scene, study_scene)
    tracks = frame_markers(scene, recordings)
    animate_voice(scene, performance, tracks)
    scene.frame_set(scene.frame_start)
    return [scene]


def render_voice(scene, frame_dir):
    """Write numbered video frames. The packed audio is mixed separately."""
    frame_dir = Path(frame_dir)
    frame_dir.mkdir(parents=True, exist_ok=True)
    for frame in range(scene.frame_start, scene.frame_end + 1):
        target = frame_dir / f"{frame - scene.frame_start:04d}.png"
        if target.is_file():
            continue
        scene.frame_set(frame)
        scene.render.filepath = str(target)
        bpy.ops.render.render(write_still=True, scene=scene.name)


def mixdown_voice(scene, filepath):
    """Export the scene's actual sequencer mix for muxing beside rendered frames."""
    window = bpy.context.window
    previous = window.scene
    window.scene = scene
    try:
        bpy.ops.sound.mixdown(
            filepath=str(filepath),
            container="WAV",
            codec="PCM",
            channels="MONO",
            format="S16",
            mixrate=48000,
        )
    finally:
        window.scene = previous
