import {MathUtils, Vector3} from 'three';
import {interpolateVoice} from './voice-playback.js';

const {smootherstep: ease, clamp, lerp} = MathUtils;
export const mm = (x, y, z) => new Vector3(x * .001, y * .001, z * .001);
const pulse = (t, a, b, c, d) => ease(t, a, b) * (1 - ease(t, c, d));
const moss = mm(1, 25, 12);
const release = 14.56, landing = 14.75, push = .026, distance = 62;
const flight = landing - release, gravity = 9806.65; // mm/s²
// These points sit inside the tomial edges. The tips project a little beyond
// the larva on different sides of it, so the two bills can overlap in profile.
export const gripOffset = mm(1.4, 0, -1.8);
const maleGrip = mm(0, 64, 0).add(gripOffset), femaleGrip = mm(0, 64, 0).sub(gripOffset);
const carry = .50;

// Shot times refer to Seconds/Film, including its revised transfer at 18.00.
// Each row specifies absolute time, pitch down, yaw and head cant in degrees.
// Make one rapid correction, then hold the bearing as the trunk catches up.
const maleLooks = [
  [0, -3, 12, 3], [.26, -3, 12, 3], [.35, -5, 1, 0],
  [.50, -5, 1, 0], [.73, -13, 2, -1], [2.05, -14, 2, -1],
  [2.18, -10, 4, 1], [2.44, -14, 4, 1], [4.61, -13, 3, 0],
  [4.96, -3, 7, 1], [5.43, -3, 7, 1], [5.55, 15, -6, -4],
  [12, 1, 6, 3], [12.56, 1, 6, 3], [12.65, -3, -4, -2],
  [13.41, -3, -4, -2], [13.49, 9, 1, 2], [14.3, 9, 1, 2],
  [14.5, 4, 1, 1], [14.60, -2, 0, 0], [14.75, 4, 0, 0],
  [14.91, 2, 1, 0], [15.31, 2, 1, 0], [15.41, 4, -6, 6],
  [15.93, 4, -6, 6], [16.06, 0, 3, -1], [16.65, 0, 3, -1],
  [16.79, 8, -2, 1], [17.42, 8, -2, 1], [17.91, 12, -2, -2],
  [18.08, 12, -2, -2], [18.46, -3, 5, 2], [19.58, -3, 5, 2],
  [19.71, 4, 0, -3], [21.93, 4, 0, -3], [22.05, 1, 2, 2],
  [22.92, 1, 2, 2], [23.09, 3, 14, -15], [24.81, 3, 14, -15],
  [25.01, -3, -3, 1], [26.25, -3, -3, 1], [26.39, 5, 4, 4],
  [27.25, 5, 4, 4], [27.4, 9, 11, -4], [28.87, 9, 11, -4],
  [29.01, 19, 19, 3], [29.9, 19, 19, 3], [30.06, 29, 25, 4],
  [31.17, 29, 25, 4], [31.31, 31, 21, -2],
];
const femaleLooks = [
  [0, 1, -5, -2], [6, 23, -8, 3], [6.27, 40, -12, 3],
  [6.46, 46, -8, 3], [6.69, 37, -9, 3], [7, 42, -9, 3],
  [7.32, 54, -8, 3], [7.64, 54, -8, 3], [7.97, 44, -5, -3],
  [8.18, 44, -5, -3], [8.31, 26, -9, -4], [8.72, 26, -9, -4],
  [8.83, 31, -12, 3], [9.13, 31, -12, 3], [9.67, 54, -8, 3],
  [10.13, 54, -8, 3], [10.53, 29, -10, 3], [10.68, 29, -10, 3],
  [10.81, 1, -11, -5], [11.53, 1, -11, -5], [11.79, -5, 2, 0],
  [12.53, -5, 2, 0], [12.66, 4, -10, 5], [13.28, 4, -10, 5],
  [13.36, 0, 0, 0], [14.55, 0, 0, 0], [14.68, -10, -4, -3],
  [14.89, -3, -2, -1], [15.52, -12, -2, -1], [16.17, -8, -2, -1],
  [16.31, -4, 3, 4], [16.81, -4, 3, 4], [16.93, -8, -4, -1],
  [17.36, -6, -2, -1], [17.91, -3, -2, 1], [18.09, -3, -2, 1],
  [18.4, 2, -5, 4], [18.55, 2, -5, 4], [18.77, -11, -3, -2],
  [18.88, -8, -3, -1], [19.03, -19, -1, 0], [19.18, -17, -1, 0],
  [19.41, -6, -3, 0], [19.72, 1, -3, 0], [21.91, 1, -3, 0],
  [22.08, 3, 0, 2], [22.41, 3, 0, 2], [22.51, -4, 0, 7],
  [23.31, -4, 0, 7], [23.43, -6, -6, -5], [24.73, -6, -6, -5],
  [24.89, 0, -4, 1], [25.72, 0, -4, 1], [25.85, 13, -17, 6],
  [26.9, 13, -17, 6], [27.06, 26, -12, 3], [28.24, 26, -12, 3],
  [28.37, 33, -7, 4], [28.89, 33, -7, 4], [29.39, 54, -8, 3],
  [29.83, 54, -8, 3], [30.27, 47, -10, 0], [30.45, 50, -11, 1],
  [30.79, 32, -16, -3], [31.43, 32, -16, -3], [31.56, 28, -22, 4],
];
const femaleBlinks = [6.34, 7.24, 8.26, 9.53, 10.75, 13.33, 16.24, 18.98, 22.47, 25.79, 29.33, 30.63];
const maleBlinks = [.30, 2.17, 5.47, 12.60, 15.36, 16.73, 19.64, 23.01, 26.31, 28.96, 31.22];

function look(t, keys) {
  let i = 0;
  while (i + 1 < keys.length && t >= keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1] ?? a;
  const turn = a === b ? 0 : ease(t, a[0], b[0]);
  const lead = a === b ? 0 : ease(t + .022, a[0], b[0]) - turn;
  return {
    pitch: lerp(a[1], b[1], turn), yaw: lerp(a[2], b[2], turn), roll: lerp(a[3], b[3], turn),
    eyeYaw: lead * (b[2] - a[2]) * .65, eyePitch: lead * (b[1] - a[1]) * .45,
  };
}

// Centres of the first pressure pulses from the seeded feather foley in
// Seconds/Film/audio/build.py. Their slight irregularity breaks up the shiver.
const solicitation = [15.4762, 15.5684, 15.6596, 15.7368, 15.8015];
const shiver = [20.1308, 20.2144, 20.3023, 20.3818, 20.4619, 20.5342];
const feathers = [4.7473, 4.8107, 4.8663, 4.9163, 4.9554, 31.5375, 31.594, 31.6462];
function strokes(t, peaks, width) {
  let lift = 0;
  for (const peak of peaks) {
    const u = (t - peak) / width;
    if (Math.abs(u) < 1) lift = Math.max(lift, (1 + Math.cos(Math.PI * u)) * .5);
  }
  return lift;
}

// During push and impact the toes hold the twig. Integrate a short impulse at
// either end of the free parabola, preserving velocity through both contacts.
function hopLoad(t, hop) {
  const compression = 8.45;
  const halfStep = distance * push / (2 * (flight + push));
  const lift = gravity * flight * push / 4;
  const contact = Math.max(release - t, t - landing);
  if (contact <= 0) return {x: halfStep * (2 * hop - 1), y: lift - compression};
  const load = (1 - Math.min(1, contact / push)) ** 2;
  const crouch = pulse(t, 14.30, release - push, landing + push, 14.98);
  return {x: (t < release ? -1 : 1) * halfStep * load, y: lift * load - compression * crouch};
}

export function courtshipPose(t, female, bank) {
  const tuck = female ? pulse(t, 7.00, 7.32, 7.64, 7.97) + pulse(t, 9.25, 9.67, 10.13, 10.53)
    + pulse(t, 28.90, 29.39, 29.83, 30.28) : 0;
  const nest = female ? .84 * pulse(t, 5.8, 6.39, 6.95, 7.32) + pulse(t, 6.95, 7.32, 7.64, 8.43)
    + pulse(t, 9.06, 9.67, 10.13, 10.82) + pulse(t, 28.56, 29.39, 29.84, 31.03) : 0;
  const beg = female ? pulse(t, 14.82, 15.4, 18.1, 18.62) : 0;
  const offer = pulse(t, 16.16, 17.18, 18.07, 18.50);
  const contact = pulse(t, 17.35, 17.92, 18.08, 18.41);
  const inspect = female ? pulse(t, 21.95, 22.55, 23.55, 24.89) : 0;
  const voice = !female && t >= .70 && t <= 4.90 ? interpolateVoice(bank, 'profile_song', t - .70) : null;
  const singing = female ? 0 : pulse(t, .44, .73, 4.71, 5.0);
  const transfer = ease(t, 17.86, 17.97);
  const gulp = .35 * ease(t, 18.55, 18.77) + .65 * ease(t, 18.89, 19.10);
  const flutter = female ? pulse(t, 15.44, 15.51, 15.74, 15.82) + .61 * pulse(t, 20.10, 20.2, 20.48, 20.6) : 0;
  const settle = female ? 0 : pulse(t, 4.72, 4.8, 4.88, 4.97) + .67 * pulse(t, 31.515, 31.56, 31.61, 31.675);
  const hop = female ? 0 : clamp((t - release) / (landing - release), 0, 1);
  const free = 4 * hop * (1 - hop);
  const squat = female ? 0 : pulse(t, 14.30, 14.522, 14.526, release)
    + .95 * pulse(t, landing, landing + .036, landing + .055, 14.98);
  const load = female ? {x:0, y:0} : hopLoad(t, hop);
  const x = female ? -55 : t < 12 ? 55 : 117 - distance * hop;
  const hopHeight = gravity * flight ** 2 / 8 * free;
  const breath = .5 + .5 * Math.sin(2 * Math.PI * (t * (female ? .995 : 1.075) + (female ? .47 : .04)) + .21 * Math.sin(2 * t));
  const blinkAt = (female ? femaleBlinks : maleBlinks).find(at => Math.abs(t - at) < .061);
  const blink = blinkAt === undefined ? 0 : clamp((t - blinkAt + .052) / .112, 0, 1);
  const swallow = female ? .52 * pulse(t, 18.77, 18.84, 18.87, 18.99)
    + .98 * pulse(t, 19.01, 19.15, 19.19, 19.39) : 0;
  const jaw = female
    ? .35 * pulse(t, 5.88, 6, 9.92, 10.11) + .29 * pulse(t, 9.90, 9.98, 10, 10.14)
      + .26 * flutter + .85 * pulse(t, 17.31, 17.84, 17.86, 17.97)
      + transfer * (carry * (1 - gulp) + .25 * pulse(t, 18.55, 18.68, 18.74, 18.84)
        + .49 * pulse(t, 18.86, 18.98, 19.04, 19.18)) + .14 * tuck * ease(t, 26, 27)
    : voice?.jaw ?? carry * pulse(t, 11.78, 12, 18.1, 18.23) + .29 * pulse(t, 18.005, 18.06, 18.08, 18.22);
  const lookAt = look(t, female ? femaleLooks : maleLooks);
  lookAt.pitch += (voice?.nod ?? 0) * 180 / Math.PI;
  const down = ease(t, female ? 25.80 : 28.87, female ? 27 : 30.04) * (1 - nest);
  return {
    ...lookAt,
    x, hop, hopHeight, free, blink, jaw: clamp(jaw, 0, 1), flutter, settle, gulp, swallow,
    wing: female
      ? flutter * (strokes(t, solicitation, .045) + strokes(t, shiver, .042))
      : settle * strokes(t, feathers, .032),
    chest: voice?.chest ?? .67 * breath, throat: voice?.throat ?? swallow,
    body: mm(-1.2 - 3.8 * nest - 1.3 * offer - 3.6 * inspect + load.x - 1.15 * down,
      44.7 + .26 * breath + 1.3 * singing - 6.5 * nest - 7.2 * beg + load.y
        - 2.2 * inspect - .49 * settle - 2.7 * down,
      -3.9 * nest + .66 * Math.sin(.91 * t) + .19 * flutter * Math.sin(41 * t)),
    tilt: -2.5 - 3.2 * singing + 35.5 * nest + 9 * offer + 7 * contact
      + 7.5 * inspect + 7.7 * squat - 3 * free + 2 * settle + 8.5 * down,
    bank: .75 * Math.sin(1.14 * t) + 3.4 * nest,
    turn: -9 * nest + .95 * Math.sin(t * .7 + (female ? .93 : 0)),
    reach: 2.3 * offer + 2.5 * inspect + 1.1 * singing + .74 * free,
    tail: 9 * settle + 7 * beg + 4 * flutter - 5 * free + 5.7 * squat
      + (female ? 6 * pulse(t, 12.68, 12.8, 12.82, 13.12) : 6 * pulse(t, 15.27, 15.39, 15.4, 15.72)),
    grip: contact > 0, target: nest ? moss : female ? femaleGrip : maleGrip,
    lock: Math.max(tuck, contact),
  };
}
