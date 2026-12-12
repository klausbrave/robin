"""Build Sunwing's stereo mix from local CC0 takes and procedural Foley.

Run with Python 3, NumPy and SciPy. The optional flight.json lives beside the
output WAV. All cue times are absolute seconds on the film timeline.
"""
import argparse
import os
import json
from pathlib import Path
import wave

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt


ROOT = Path(__file__).resolve().parents[2]
ROBIN = ROOT / 'viewer/public/assets/repertoire'
FIELD = ROOT / 'assets/ambience'
OUT = Path(os.environ.get('FILM_DIR', ROOT / 'output/Sunwing')).resolve()
RATE = 48_000
CUES = json.loads(Path(__file__).with_name('sunwing-cues.json').read_text())
SECONDS = CUES["duration"]
N = round(SECONDS * RATE)
SONG, WHISTLE, SHAKE = (CUES[k] for k in ("song", "whistle", "ruffle"))
FLIGHT_IN, TOUCHDOWN = CUES["lift"], CUES["arrival"]
RELEASE, FLIGHT_OUT = FLIGHT_IN + .84, TOUCHDOWN + 1


def gain(db):
    return 10 ** (db / 20)


def rms(y):
    return np.sqrt(np.mean(y*y))


def level(y, db):
    return gain(db) * y / max(rms(y), 1e-10)


def read(path):
    rate, data = wavfile.read(path)
    if rate != RATE or data.dtype not in (np.int16, np.int32):
        raise ValueError(f'Expected integer 48 kHz PCM in {path}')
    return data.astype(float) / (np.iinfo(data.dtype).max + 1)


def band(y, low, high):
    return sosfilt(butter(2, [low, high], fs=RATE, btype='bandpass', output='sos'), y, axis=0)


def ease(x):
    u = np.clip(x, 0, 1)
    return u*u*(3 - 2*u)


def envelope(t, length, attack, release):
    return ease(t/attack)*ease((length-t)/release)


def place(mix, start, y):
    i = round(start*RATE)
    if i < 0 or i + len(y) > N:
        raise ValueError(f'Cue exceeds timeline at {start:.4f} s')
    mix[i:i+len(y)] += y


def pan(y, position):
    return y[:, None] * np.sqrt([1-position, 1+position])


def atmosphere():
    # Two takes of woodland. The long equal-power crossfade uses distinct
    # audio on each side so that no gust has to repeat in this take.
    t = np.arange(N)/RATE
    a = read(FIELD/'leaves-a.wav')[round(.35*RATE):]
    b = read(FIELD/'leaves-b.wav')[round(.52*RATE):]
    assert len(a) + len(b) > N
    join = N - len(b)
    cross = ease((np.arange(N)-join)/(len(a)-join))
    air = np.zeros((N, 2))
    air[:len(a)] = a * np.sqrt(1-cross[:len(a), None])
    air[join:] += b * np.sqrt(cross[join:, None])
    leaves = band(air, 162, 9100)
    bed = level(leaves + .37*band(leaves, 460, 2950), -34.5)
    bed += level(band(air, 83, 300), -48.5)
    # Keep the woodland audible on small speakers. Make room for the two
    # narrow-band robin calls and pull it back a little during closest flight.
    curve = np.interp(t, [0, 1.7, SONG, SONG+1.4, SONG+2.9, 7.8, 10.3,
                           12.78, 14, 15.3, 16.8, 18.1, 20.8, 23.5, 25.6,
                           TOUCHDOWN, 27.8, WHISTLE, SECONDS],
                          [.3, .55, -1.1, -2, -2, .1, 1.1,
                           1, -.55, -1.5, -2.2, -1, .1, .25, -.8,
                           -1, .55, -1.3, -1])
    return bed * gain(curve)[:, None]


def voice(mix):
    song = read(ROBIN/'breeding_song.wav')
    call = read(ROBIN/'contact.wav')[:round(.820*RATE)]
    assert song.shape == (152640,) and call.shape == (39360,)
    # Ride the quieter middle phrases very gently. Neither take is resampled.
    t = np.arange(len(song))/RATE
    song = song * gain(np.interp(t, [0, .35, 1.1, 1.28, 2.12, 2.24, 3.18],
                                    [.9, -.9, -.65, 1.5, 1.5, -.85, -.85]))
    song *= ease((2.898-t)/.125)  # Fade the incidental click after the final note.
    place(mix, SONG, pan(song, -.045))
    # Drop the distant background call after the first descending whistle.
    call *= gain(-4.6) * ease((.585 - np.arange(len(call))/RATE)/.080)
    place(mix, WHISTLE, pan(call, .04))


def ruffle(mix):
    dry = read(FIELD/'dry-leaf.wav').mean(axis=1)
    rng = np.random.default_rng(8120)
    # Separate little brushes under a short central shake and the slower
    # relaxation. All four brushes are tied to the onset of the same pose.
    for start, src, seconds, db, position in [
        (SHAKE+.035, 2.29, .375, -40, -.075),
        (SHAKE+.319, 3.19, .604, -36.2, .060),
        (SHAKE+.953, .84, .545, -39.2, .095),
        (SHAKE+1.348, 2.65, .243, -44.5, -.035),
    ]:
        n = round(seconds*RATE)
        t = np.arange(n)/RATE
        cut = dry[round(src*RATE):round(src*RATE)+n]
        rub = band(cut, 690, 7450)
        brush = band(rng.standard_normal(n), 620, 2500)
        knots = np.arange(0, seconds+.025, .025)
        grain = np.interp(t, knots, rng.uniform(.09, 1, len(knots)))
        gesture = (level(brush*grain, -20) + level(rub, -23)) * envelope(t, seconds, seconds*.22, seconds*.43)
        place(mix, start, pan(level(np.tanh(gesture*1.8), db), position))


def flight_data(path, landing):
    if not path.is_file():
        times = np.arange(round(FLIGHT_IN*30), round(FLIGHT_OUT*30)+1)/30
        elapsed = np.interp(times, [FLIGHT_IN,RELEASE,landing,FLIGHT_OUT], [0,31/120,5.535637,6.227304])
        phases = ((elapsed-31/120)*14.65) % 1
        weights = ease((elapsed-.18)/.08)*ease((landing+.21-times)/.25)
        glides = np.zeros_like(times)
        for onset, span in [(2.35, .3413), (3.09, .4096)]:
            glides += envelope(elapsed-onset, span, .063, .063)
        return times, phases, glides, weights, 'Provisional clock, rerun after exporting flight.json'
    rows = json.loads(path.read_text())
    values = np.array([[row[k] for k in ('time','phase','glide','weight')] for row in rows], float)
    if len(rows) != round(SECONDS*30) or not np.isfinite(values).all():
        raise ValueError('Expected one finite flight sample per 1/30 second')
    times, phases, glides, weights = values.T
    if not np.allclose(times, np.arange(len(rows))/30, rtol=0, atol=.0001):
        raise ValueError('Expected 30 Hz flight samples starting at film time zero')
    if np.any((values[:, 1:]<0) | (values[:, 1:]>1)):
        raise ValueError('Flight sample outside normalized channel range')
    if max(weights) <= 0:
        raise ValueError('Wingbeat weight is zero throughout the flight')
    return times, phases, glides, weights, f'Exported flight.json, {len(rows)} samples'


def wings(mix, data):
    times, phases, glides, weights, label = data
    i = max(0, round(times[0]*RATE))
    j = min(N, round(times[-1]*RATE)+1)
    t = np.arange(i, j)/RATE
    # Wrapped phase always moves forward. Interpolating the raw values near
    # 1 -> 0 would play the whole stroke backwards across one frame.
    delta = np.diff(phases)
    delta = np.where(np.abs(delta)<1e-5, 0, np.mod(delta, 1))
    cycles = np.r_[phases[0], phases[0]+np.cumsum(delta)]
    phase = np.interp(t, times, cycles)
    amplitude = np.interp(t, times, weights) * (1-np.interp(t, times, glides))
    # Lift and acoustic pressure are different. At push-off the wing is
    # already displacing air in the first stroke, ahead of full body lift.
    first = ease((t-RELEASE+.19)/.13)*ease((RELEASE+.24-t)/.19)
    amplitude = np.maximum(amplitude, .37*first)
    amplitude *= envelope(t-times[0], times[-1]-times[0], .025, .035)
    amplitude *= ease((t-FLIGHT_IN)/.035)*ease((FLIGHT_OUT-t)/.045)
    if max(amplitude)<.001:
        raise ValueError('No powered wingbeats within flight interval')
    rng = np.random.default_rng(4431)
    # A stochastic envelope per stroke and small differences between the two
    # sides preserve the downstroke impulse without a repeated sample.
    beats = np.arange(-1, np.ceil(phase[-1])+2)
    energy = np.interp(phase-.22, beats, rng.uniform(.69,1.26,len(beats)))
    brightness = np.interp(phase-.68, beats, rng.uniform(.57,1.30,len(beats)))
    # The microphone follows the camera. Reduce the pressure and the
    # brightest frequencies as a single stroke stretches in slow motion.
    perspective = np.interp(t, [FLIGHT_IN, RELEASE, 14.9, 16.6, 18.0, 19.4, 21.6,
                                23.6, 25.55, TOUCHDOWN+.4, FLIGHT_OUT],
                              [1.4, 4.8, 1.2, .3, .8, .1, -1.8, -.8, 3.9, 1.7, -.2])
    stretch = 1-ease((np.interp(t, times, np.gradient(cycles, times))-.2)/5.2)
    amplitude *= energy*gain(perspective-1.6*stretch)
    pressure = np.zeros((len(t),2))
    def carrier(lo, hi, db):
        noise = rng.standard_normal(len(t))
        return level(band(noise, lo, hi), db)
    for side in (-1,1):
        beat = phase + .014*side
        # A broad pressure rise, brighter leading edge, and much quieter
        # recovery. The pressure peaks stay fixed to the sampled stroke phase.
        down = .5+.5*np.cos(2*np.pi*(beat-.218))
        up = .5+.5*np.cos(2*np.pi*(beat-.714))
        body = carrier(295, 1040, -40.0)
        tips = carrier(1120, 3650, -45.5)
        fine = carrier(3400, 6650, -49)
        air = body*(.10+down**2.4+.12*up**4)
        air += tips*(.09+.82*down**3+.76*up**5*brightness)*(1-.32*stretch)
        air += fine*(down**3+.45*up)*brightness*(1-.62*stretch)
        pressure += pan(air*amplitude, side*.30)
    mix[i:j] += pressure
    print(f'{label}. Wing Foley {20*np.log10(rms(pressure)):.2f} dBFS RMS over the supplied timeline.')


def grip(mix, landing):
    twig = read(FIELD/'twig.wav').mean(axis=1)
    def tap(start):
        y = twig[round(start*RATE):round(start*RATE)+4800]
        t = np.arange(len(y))/RATE
        return level(band(y, 340, 4300)*envelope(t,.100,.002,.054), -30)
    foot = tap(.691)
    second = tap(1.879)
    foot[635:] += .26*second[:-635]
    foot = np.tanh(foot*2)
    peak = np.argmax(np.abs(foot))
    place(mix, landing-peak/RATE, pan(foot * gain(-20.8)/abs(foot[peak]), .06))


def export(mix, landing, label):
    t = np.arange(N)/RATE
    mix *= gain(2.6)*envelope(t,SECONDS,.12,.49)[:, None]
    peak = np.max(abs(mix))
    if not np.isfinite(peak) or peak > .95:
        raise ValueError(f'Invalid output or insufficient headroom, peak {peak}')
    samples = np.rint(mix.ravel()*(1<<23)).astype('<i4')
    OUT.mkdir(parents=True, exist_ok=True)
    with wave.open(str(OUT/'audio.wav'),'wb') as out:
        out.setparams((2,3,RATE,N,'NONE','not compressed'))
        out.writeframes(samples.view('u1').reshape(-1,4)[:,:3].tobytes())
    print(f'{N} stereo frames, 48 kHz PCM24. Sample peak {20*np.log10(peak):.2f} dBFS.')
    (OUT/'Audio credits.md').write_text(f"""# Sunwing · Sound

The {SECONDS:.3f}-second stereo soundtrack uses local recordings released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

| Film time | Recording or treatment |
| --- | --- |
| {SONG:.3f}–{SONG+3.18:.3f} s | European robin song by [Imogen Jones](https://www.inaturalist.org/observations/269917496), Thornbury, England, 11 April 2025. Uses all of `breeding_song.wav`, originally 0.92–4.10 s. |
| Throughout | [Quiet winter woods wind Dec 18 2024](https://freesound.org/people/kvgarlic/sounds/781681/) by kvgarlic. Two sections of stereo woodland air, filtered and crossfaded. |
| {SHAKE+.035:.3f}–{SHAKE+1.591:.3f} s | Short sections of [Dry Leaf Rustling](https://freesound.org/people/ChristopherJngs/sounds/829372/) by ChristopherJngs, mixed with filtered noise for feather movement. |
| {FLIGHT_IN:.1f}–{FLIGHT_OUT:.1f} s | Synthesized wing sounds shaped by the downstroke, recovery and glide. {label} |
| {landing:.6f} s | Two softened taps from [Few small branches snapping](https://freesound.org/people/Bini_trns/sounds/354103/) by Bini_trns. The stronger impact peaks at foot contact. |
| {WHISTLE:.3f}–{WHISTLE+.820:.3f} s | First descending whistle from [XC700239](https://xeno-canto.org/700239) by Pietro Maiorana. Uses 0.000–0.820 s of `contact.wav`, fading the background after the whistle. |

Both robin excerpts retain their original timing and pitch. The two recordings come from different occasions. The wing, feather and foot sounds are designed Foley.

Rebuild from the project root with NumPy and SciPy installed. Set `FILM_DIR` to the directory with `flight.json` to match this cut.

```sh
python3 viewer/scripts/sunwing-audio.py --landing {landing:.8f}
```
""")


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--landing',type=float,default=TOUCHDOWN,help='Time of first wood contact in film seconds')
    args=parser.parse_args()
    data=flight_data(OUT/'flight.json',args.landing)
    mix=atmosphere()
    voice(mix)
    ruffle(mix)
    wings(mix,data)
    grip(mix,args.landing)
    export(mix,args.landing,data[-1])


if __name__ == '__main__':
    main()
