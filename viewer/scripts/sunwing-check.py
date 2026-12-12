"""Cross-check the two finished prints against the recorded poses and the mix."""
from pathlib import Path
import json
import math
import os
import subprocess

import numpy as np


out = Path(os.environ.get("FILM_DIR", Path(__file__).resolve().parents[2] / "output/Sunwing")).resolve()


def read(name):
    return json.loads((out / (name + ".json")).read_text())


cues = json.loads(Path(__file__).with_name("sunwing-cues.json").read_text())
seconds = cues["duration"]
assert cues["fps"] == 60
sample_count = round(seconds * 48000)
touchdown = cues["arrival"]


def get_sound(path):
    data = subprocess.check_output(["ffmpeg", "-v", "error", "-i", out / path, "-vn",
                                    "-ar", "48000", "-ac", "2", "-f", "f32le", "-"])
    samples = np.frombuffer(data, "<f4").reshape(-1, 2)
    assert len(samples) >= sample_count
    return samples[:sample_count]


def verify_mix(name, mix):
    decoded = get_sound(name + ".mp4")
    assert np.isfinite(decoded).all()
    # Look for a shift around the start of the song, the landing and the whistle.
    # Use an actual correlation of the encoded audio with the 24-bit mix so
    # priming, a missing sample or a bad trim can be distinguished.
    result = {}
    for label, time in [("song", cues["song"]), ("grip", touchdown), ("whistle", cues["whistle"])]:
        i = round(48000 * time) - 1400
        a = mix[i:i+4800, :].mean(axis=1)
        b = decoded[i-1200:i+6000, :].mean(axis=1)
        lag = int(np.argmax(np.correlate(b, a, "valid")) - 1200)
        assert abs(lag) < 120, (name, label, lag)
        result[label + "OffsetSamples"] = lag
    result["samplePeakDBFS"] = round(20 * math.log10(float(abs(decoded).max())), 2)
    assert result["samplePeakDBFS"] < 0
    return result


frames = read("master")
track = read("flight")
assert len(frames) == round(seconds * 60) and len(track) == round(seconds * 30)
for i, f in enumerate(frames):
    assert abs(f["stats"]["t"] - i/60) < .000001
    if i % 2 == 0:
        rig = f["flight"] or {}
        sound = track[i//2]
        assert abs(sound["time"] - i/60) < .000001
        for field, key in [("phase", "phase"), ("weight", "lift"), ("glide", "glide")]:
            assert abs(sound[field] - rig.get(key, 0)) < .00001

# The camera stays macro for the entire eye-to-bill arc. The longer
# bill needs a greater working distance than the eye.
arc = [f["stats"] for f in frames[158:293]]
assert {f["focus"] for f in arc} == {"bill", "eye"}
distance = np.array([f["dist"] for f in arc])
depth = np.array([f["depth"] for f in arc])
offset = np.array([f["camera"] for f in arc]) - np.array([f["target"] for f in arc])
assert np.allclose(np.linalg.norm(offset, axis=1), distance, atol=1e-7)
assert np.min(np.diff(distance)) > -1e-8 and max(distance) < .0211 and min(depth) > .004
azimuth = np.degrees(np.unwrap(np.arctan2(offset[:, 0], offset[:, 2])))
elevation = np.degrees(np.arcsin(offset[:, 1] / distance))
assert max(np.diff(azimuth)) < 1e-6
assert azimuth[0] - azimuth[-1] > 28 and max(elevation) > 19 and elevation[-1] < 10
assert np.max(abs(np.diff(elevation))) < 1
assert np.max(abs(np.diff(azimuth))) < 1
assert np.max(np.abs(np.diff(distance))) < .0002
assert frames[412]["stats"]["focus"] == "feathers"
assert frames[559]["stats"]["focus"] == "shoulder"

flight = [f["flight"] for f in frames if f["flight"]]
assert {f["key"] for f in flight} == {"launch", "cruise", "land"}
assert frames[round(60 * touchdown)]["flight"]["key"] == "land"
assert abs(frames[round(60 * touchdown)]["flight"]["position"][1]) < .00001
assert frames[281]["stats"]["probe"] > 0
assert frames[141]["stats"]["focus"] == "eye"
assert frames[281]["stats"]["focus"] == "bill"
assert frames[1609]["stats"]["focus"] == "foot"

# The tracking interval ends with a deliberate move into the feet.
wide = [f["flight"] for f in frames[round(cues["lift"] * 60)+20:round(cues["approach"]*60)]]
assert all(wide)
glint = np.array([f["stats"]["glint"] for f in frames])
lit = np.flatnonzero(glint > .05)
bright = np.flatnonzero(glint > .99)
assert len(bright) >= 96
assert np.all(np.diff(lit) == 1) and np.all(np.diff(bright) == 1)
assert cues["sunrise"] < lit[0]/60 < bright[0]/60 < cues["fan"] < bright[-1]/60 < lit[-1]/60 < cues["sunset"]
assert not glint[:round(cues["sunrise"]*60)].any()
assert not glint[math.ceil(cues["sunset"]*60):].any()
path = [p["position"] for p in flight]
steps = [math.dist(a, b) for a, b in zip(path, path[1:])]
assert max(steps) < .09
stats = {
    "durationSeconds": len(frames) / 60,
    "rigSamples": len(frames),
    "flightAudioSamples": len(track),
    "travelMetres": round(sum(steps), 3),
    "perchSeparationMM": round(math.dist(path[0], path[-1]) * 1000, 2),
    "touchdownSeconds": touchdown,
    "eyeToBill": {
        "frames": len(arc),
        "startDistanceMM": round(distance[0] * 1000, 3),
        "endDistanceMM": round(distance[-1] * 1000, 3),
        "azimuthTravelDegrees": round(azimuth[-1] - azimuth[0], 2),
        "peakElevationDegrees": round(max(elevation), 2),
        "intermediateWideFrames": int(np.count_nonzero(distance > .0211))
    },
    "bank": {"firstLightSeconds": round(float(lit[0])/60, 3),
             "lastLightSeconds": round(float(lit[-1])/60, 3),
             "framesAtFullLight": len(bright), "contiguous": True},
    "primaryTips": {axis: round(max(f["tips"][axis] for f in wide), 5) for axis in ("x", "y")},
    "wingTipCropsDuringFlight": sum(max(f["tips"].values()) > 1 for f in wide),
    "maxMacroDetail": {key: max(f["stats"]["macro"]["feathers"][key] for f in frames)
                       for key in ("active", "barbs", "barbules")},
}
assert stats["wingTipCropsDuringFlight"] == 0
assert sum(1 for f in flight if f["glide"] > .85) > 1
assert stats["maxMacroDetail"]["barbules"] > 10000
assert abs(stats["perchSeparationMM"] - 105) < .2
mix = get_sound("audio.wav")
for name in ["Sunwing - X", "Sunwing - 60fps"]:
    stats[name] = verify_mix(name, mix)
print(json.dumps(stats, indent=2))
(out / "review").mkdir(exist_ok=True)
(out / "review" / "checks.json").write_text(json.dumps(stats, indent=2) + "\n")
