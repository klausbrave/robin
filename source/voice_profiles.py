"""Bake source-aligned vocal motion for the browser repertoire.

Each edit has its own frequency band and foreground windows. One recording
has a matching film and a normalized trace of its projected bill-tip separation.
The others use acoustic estimates. Throat and sternum are authored rig fractions.
"""

import argparse
import hashlib
import json
import math
from pathlib import Path
import wave

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
RATE = 200
SCALE = 1000
# Vocal windows in excerpt seconds, analysis band in Hz, maximum rig gape,
# throat extension and available respiratory expansion. The alarm file
# includes a lower-pitched middle phrase whose attribution is uncertain.
PROFILES = {
    "profile_song": (((.33, 3.64),), (2210, 10400), 1., .91, .74),
    "breeding_song": (((0., 2.88),), (2950, 10400), 0.98, 0.94, 0.73),
    "tick": (((.14, .94), (2.77, 3.54)), (4600, 11700), 0.55, 0.48, 0.46),
    "contact": (((.145, .535), (1.64, 2.09)), (7050, 9400), 0.67, 0.64, 0.54),
    "alarm": (((.205, .57), (2.95, 3.78)), (5200, 11200), 0.81, 0.76, 0.59),
    "autumn_song": (((.31, 1.41), (1.44, 2.46)), (3150, 10200), 0.88, 0.76, 0.68),
    "winter_song": (((.412, 1.25),), (3420, 7350), 0.83, 0.75, 0.65),
    "subsong": (((.15, 1.70), (2.83, 3.96), (4.48, 5.61)), (3070, 8200), 0.51, 0.51, 0.49),
    "night_song": (((.18, 3.24),), (2750, 10800), 0.94, 0.86, 0.71),
    "flight": (((.251, .429),), (6430, 9450), 0.57, 0.51, 0.47),
    "juvenile": (((.235, .66), (3.29, 3.80)), (5150, 10500), 0.70, 0.62, 0.53),
}


def read_pcm(file):
    with wave.open(str(file), "rb") as reader:
        rate = reader.getframerate()
        if reader.getsampwidth() != 2 or reader.getnchannels() != 1:
            raise ValueError(f"{file.name} requires a mono PCM16 source")
        audio = np.frombuffer(reader.readframes(reader.getnframes()), "<i2") / 32768
    return audio, rate


def eased(x):
    u = np.clip(x, 0, 1)
    return u * u * (3 - 2 * u)


def smooth_response(samples, attack, release):
    current = 0.
    result = np.empty(len(samples))
    rise, fall = [1 - math.exp(-1 / (RATE * seconds)) for seconds in (attack, release)]
    for i, target in enumerate(samples):
        current += (target - current) * (rise if target > current else fall)
        result[i] = current
    return result


def spans(signal, gap):
    active = np.flatnonzero(signal)
    if not len(active):
        return []
    parts = np.split(active, np.flatnonzero(np.diff(active) > round(RATE * gap)) + 1)
    return [(int(er[0]), int(er[-1]) + 1) for er in parts]


def filtered(signal, seconds):
    """A symmetric blur preserves time registration during offline analysis."""
    sigma = seconds * RATE
    x = np.arange(-math.ceil(3 * sigma), math.ceil(3 * sigma) + 1)
    kernel = np.exp(-.5 * (x / sigma)**2)
    return np.convolve(signal, kernel / kernel.sum(), mode="same")


def film_trace(time):
    """Gail Hampshire's Robin Singing (CC BY 2.0). See reference/hampshire-bill.csv."""
    path = ROOT / "source/reference/hampshire-bill.csv"
    frame, ex, ey, ux, uy, lx, ly, blur = np.loadtxt(path, delimiter=",", skiprows=1).T
    if not np.array_equal(frame, np.arange(96)):
        raise ValueError("Expected the full 96-frame bill trace")
    # The first video timestamp is 47 ms after audio zero. Respect the source
    # presentation times, even during silent holds and the partly open ending.
    pts = .047 + (184 + frame) / 25 - 7.2
    radius = np.hypot(ux - ex, uy - ey)
    aperture = np.hypot(lx - ux, ly - uy) / radius
    closed = np.median(np.r_[aperture[:3], aperture[-9:]])
    gape = np.clip((aperture - closed) / (aperture.max() - closed), 0., 1.)
    gape[gape < .025] = 0
    # A blurred lower tip is a weaker constraint. Keep a fraction of the
    # adjacent estimates. Sharp observations retain their measured values.
    gape += blur * .24 * (np.convolve(gape, [.5, 0., .5], "same") - gape)
    # A projected line between eye and tip mixes yaw, pitch and perspective.
    # Use only a small component of its change as a local pitch cue.
    pitch = np.unwrap(np.arctan2(uy - ey, ux - ex))
    pitch -= np.median(pitch[15:70])
    weight = eased((time - .12) / .21) * eased((4.07 - time) / .36)
    nod = filtered(np.interp(time, pts, pitch) * weight, .038) * .24
    return np.interp(time, pts, gape), nod


def acoustic_features(audio, rate, time, windows, band, key):
    width = round(rate * .018) | 1
    padding = width // 2
    centers = np.minimum(len(audio), np.rint(time * rate)).astype(int)
    shape = np.lib.stride_tricks.sliding_window_view(np.pad(audio, (padding, padding + 1)), width)
    transform = np.fft.rfft(shape[centers] * np.hanning(width), axis=-1)
    frequency = np.fft.rfftfreq(width, 1 / rate)
    in_band = (frequency >= band[0]) & (frequency <= band[1])
    power = abs(transform[:, in_band])**2
    noise = np.quantile(power, .35, axis=0)
    clean = np.maximum(0., power - 2.7 * noise)
    energy = clean.sum(axis=1)
    burden = np.sqrt(energy)
    visible = np.zeros(len(time))
    for begin, finish in windows:
        visible = np.maximum(visible, eased((time - begin) / .019) * eased((finish - time) / .023))

    # A global loudness cutoff lost the soft rising whistles in the autumn
    # take and a whole run of quiet syllables in the middle of the subsong.
    # Require both level and signal above the spectral noise floor.
    is_song = "song" in key
    high = np.quantile(burden[visible > .6], .93)
    level = burden / max(high, 1e-8)
    snr = 10 * np.log10(1 + energy / max(noise.sum(), 1e-12))
    gate = eased((snr - 6) / 9)
    soft, full = (.020, .091) if is_song else (.067, .23)
    presence = eased((level - soft) / (full - soft)) * gate * visible
    strength = np.minimum(level, 1.)**.52 * presence
    # A soft spectral partition distinguishes whistles from low notes.
    # It measures the distribution of energy, never a syrinx-side assignment
    # or a claim that every dominant frequency is the fundamental.
    weights = eased((frequency[in_band] - 3250) / 4550)
    brightness = (clean @ weights) / np.maximum(energy, 1e-10)
    return presence, strength, brightness


def mouth_cues(time, key, presence, strength, brightness, max_jaw, max_throat):
    song = "song" in key
    if song:
        # Coarticulate through brief breaks. Higher-frequency passages can
        # use a wider aperture, as in the filmed 8.45–8.77 s passage.
        target = presence * (.175 + .45 * brightness) + strength * .26
        target = filtered(target, .015)
        # A note can hold the upper tract expanded even as its level falls.
        expansion = presence * (.71 - .19 * brightness) + .29 * strength
    else:
        # Broadband transients and short calls have little spectral context.
        target = .34 * presence + .66 * strength
        expansion = .52 * presence + .48 * strength
    # The filmed bird sometimes prepares an opening in the frame before a
    # loud whistle. The lead and ease are approximate for the other takes.
    lead = np.interp(time + (.035 if song else .014), time, target, right=0)
    release = .045 if song else .016 if key == "tick" else .028
    jaw = max_jaw * smooth_response(lead, .009, release)
    neck_lead = np.interp(time + .012, time, expansion, right=0)
    throat = max_throat * smooth_response(neck_lead, .013, .034 if key == "tick" else .055)
    if key == "profile_song":
        jaw, nod = film_trace(time)
        throat += .12 * (smooth_response(jaw, .021, .045) - throat)
    else:
        nod = None
    jaw[jaw < .012] = 0
    throat[throat < .014] = 0
    return jaw, throat, nod


def respiratory_cues(time, activity, notes, phrases, expansion, song):
    # Keep ordinary ventilation in long silent gaps. During a phrase integrate
    # relative vocal effort. A modeled inspiration during a gap replenishes a
    # fraction of that effort instead of punching an independent volume spike.
    quiet = .39 - .35 * np.cos(math.tau * 1.02 * time)
    chest = quiet.copy()
    nod = np.zeros(len(time))
    for begin, finish in phrases:
        t0, t1 = begin / RATE, finish / RATE
        effort = np.zeros(len(time))
        effort[begin:finish] = activity[begin:finish]
        refill = np.zeros(len(time))
        for (start, previous), (next_start, _) in zip(notes, notes[1:]):
            interval = (next_start - previous) / RATE
            if begin <= start and next_start < finish and .040 <= interval <= .145:
                pulse = np.sin(np.linspace(0, math.pi, next_start - previous))**2
                amount = min(.52 * effort[start:previous].sum(), .64 * len(pulse))
                refill[previous:next_start] = pulse * amount / pulse.sum()
        flow = np.cumsum(effort - refill)
        fraction = filtered(flow / max(flow[-1], 1e-8), .021)
        size = expansion * (.48 + .52 * eased((t1 - t0) / .85))
        breath = .27 + size * (.79 - .97 * fraction)
        support = eased((time - t0 + .149) / .139) * eased((t1 + .23 - time) / .21)
        chest += (breath - chest) * support
        # Looking along -X, a negative rotation about +Z raises the bill.
        postural = eased((time - t0 + .096) / .154) * eased((t1 + .157 - time) / .182)
        nod -= (.017 if song else .009) * postural
    return np.clip(chest, -.27, .96), nod


def derive(path, key):
    windows, band, max_jaw, max_throat, expansion = PROFILES[key]
    audio, rate = read_pcm(path)
    duration = len(audio) / rate
    time = np.arange(math.ceil(duration * RATE) + 1) / RATE
    presence, strength, brightness = acoustic_features(audio, rate, time, windows, band, key)
    jaw, throat, film_nod = mouth_cues(time, key, presence, strength, brightness, max_jaw, max_throat)
    activity = .54 * presence + .46 * strength
    notes = spans(activity > .18, .025)
    phrases = spans(activity > .18, .145 if key not in ("tick", "alarm") else .123)
    chest, nod = respiratory_cues(time, activity, notes, phrases, expansion, "song" in key)
    if film_nod is not None:
        nod = film_nod
    # Short vocal phrases can be clipped. Ease posture before the player
    # returns to the resting pose at the end of the file.
    nod *= eased(time / .05) * eased((duration - time) / .08)
    tracks = np.column_stack((jaw, throat, chest, nod))
    return {
        "duration": duration,
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "jawSource": "filmed-tip-separation" if film_nod is not None else "acoustic-estimate",
        "vocalWindows": windows,
        "syllables": [[round(time[a], 3), round(time[min(b, len(time) - 1)], 3)] for a, b in notes],
        "phraseCount": len(phrases),
        "samples": np.rint(tracks * SCALE).astype(int).ravel().tolist(),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=ROOT / "viewer/public/assets/repertoire/motion.json")
    options = parser.parse_args()
    repertoire = ROOT / "assets/repertoire"
    manifest = json.loads((repertoire / "manifest.json").read_text())
    records = {}
    for item in manifest:
        key = item["id"]
        source = repertoire / item["file"]
        mirror = ROOT / "viewer/public/assets/repertoire" / item["file"]
        if mirror.read_bytes() != source.read_bytes():
            raise ValueError(f"Browser recording differs from the motion source: {source.name}")
        result = derive(source, key)
        if abs(result["duration"] - item["duration"]) > .01:
            raise ValueError(f"Duration differs from the published manifest: {source.name}")
        records[key] = result
    options.out.write_text(json.dumps({"rate": RATE, "scale": SCALE, "tracks": records}, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
