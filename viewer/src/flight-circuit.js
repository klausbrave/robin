import { MathUtils, Vector3 } from 'three';

const { clamp, lerp, smootherstep: ease } = MathUtils;
const DEG = Math.PI / 180;
const GRAVITY = 9.80665;
const N = 1024;

// Integrate a yaw rate with a smooth roll-in, steady middle and roll-out.
// Wind up in reverse at the back of the circuit, then roll out towards home.
function bend(u, a, b, ramp) {
  const x = clamp((u - a) / (b - a), 0, 1);
  const half = Math.min(x, 1 - x);
  const k = Math.min(half / ramp, 1);
  const angle = (ramp * (k ** 3 - .5 * k ** 4) + Math.max(half - ramp, 0)) / (1 - ramp);
  return x < .5 ? angle : 1 - angle;
}

// The velocity profile is authored in metres and bird seconds. The shorter
// Land demonstration uses a shallower double bend with much less travel.
function velocity(u, entry, exit, short) {
  if (short) {
    const h = -180 * bend(u, .012, .495, .33) - 180 * bend(u, .505, .988, .33);
    const v = entry + (2.58 - entry) * ease(u, 0, .215) + (exit - 2.58) * ease(u, .76, 1);
    return [-v * Math.cos(h * DEG), v * Math.sin(h * DEG)];
  }
  const h = -215 * bend(u, .066, .410, .323)
           + 64 * bend(u, .334, .650, .340)
          - 209 * bend(u, .588, .943, .353);
  const v = entry + (4.5 - entry) * ease(u, 0, .11) - .53 * ease(u, .09, .24)
    + 1.37 * ease(u, .25, .47) - 1.39 * ease(u, .54, .73) + (exit - 3.95) * ease(u, .88, 1);
  return [-v * Math.cos(h * DEG), v * Math.sin(h * DEG)];
}

// The two height changes let the bird lose height gradually on the fast
// crossing and on final. The quintic end terms preserve both GLB velocities.
function height(u, start, end, v0, v1, duration, short) {
  const w = 1 - u;
  const arch = short ? .26 * (ease(u, 0, .48) - ease(u, .48, 1))
    : .68 * ease(u, 0, .305) - .57 * ease(u, .27, .58)
    + .31 * ease(u, .52, .724) - .42 * ease(u, .66, 1);
  return lerp(start.y, end.y, ease(u, 0, 1)) + arch
    + duration * (v0.y * u * (1 + 3*u) * w**3 - v1.y * w * (1 + 3*w) * u**3);
}

// Integrate once per departure. Correct the residual displacements smoothly
// across the whole path. The correction vanishes in velocity and acceleration
// at both boundaries, including when departing from the other end of the rail.
export function createFlightCircuit(start, end, v0, v1, duration) {
  const short = duration < 3;
  const dt = duration / N;
  const points = [start.clone()];
  const distances = new Float64Array(N+1);
  const headings = new Float64Array(N+1);
  const speeds = new Float64Array(N+1);
  const slopes = new Float64Array(N+1);
  const banks = new Float64Array(N+1);
  const loads = new Float64Array(N+1);
  const entry = Math.hypot(v0.x, v0.z), exit = Math.hypot(v1.x, v1.z);
  let px = v0.x, pz = v0.z;
  for (let i=1; i<=N; i++) {
    const u = i / N, last = points[i-1];
    const [vx, vz] = velocity(u, entry, exit, short);
    points.push(new Vector3(last.x + .5 * (px + vx) * dt, height(u,start,end,v0,v1,duration,short),
      last.z + .5 * (pz + vz) * dt));
    px = vx;
    pz = vz;
  }
  const correction = end.clone().sub(points[N]);
  for (let i=1; i<=N; i++) {
    points[i].addScaledVector(correction, ease(i, 0, N));
    distances[i] = distances[i-1] + points[i].distanceTo(points[i-1]);
  }
  const diff = new Vector3();
  for (let i=0; i<=N; i++) {
    const v = i===0 ? v0 : i===N ? v1 : diff.subVectors(points[i+1], points[i-1]).divideScalar(2*dt);
    speeds[i] = Math.hypot(v.x, v.z);
    slopes[i] = v.y;
    const yaw = Math.atan2(v.z, -v.x);
    const previous = i ? headings[i-1] : 0;
    headings[i] = previous + Math.atan2(Math.sin(yaw-previous), Math.cos(yaw-previous));
  }
  // Turn towards the resultant of weight and trajectory acceleration.
  // This is a coordinated-turn approximation, not an estimate of muscle force.
  loads[0] = loads[N] = 1;
  for (let i=1; i<N; i++) {
    const lateral = speeds[i] * (headings[i+1] - headings[i-1]) / (2 * dt);
    const vertical = GRAVITY + (slopes[i+1] - slopes[i-1]) / (2 * dt);
    banks[i] = Math.atan2(lateral, vertical);
    loads[i] = Math.hypot(lateral, vertical) / GRAVITY;
  }
  function read(array, index) {
    const f = clamp(index, 0, N), i = Math.min(Math.floor(f), N-1);
    return lerp(array[i], array[i+1], f-i);
  }
  function point(index, out) {
    const i = Math.min(Math.floor(index), N-1);
    return out.lerpVectors(points[i], points[i+1], index-i);
  }
  return {
    getLength: () => distances[N],
    alongPath: t => read(distances, t/dt) / distances[N],
    getPointAt(distance, out = new Vector3()) {
      const target = clamp(distance, 0, 1) * distances[N];
      let lo = 0, hi = N;
      while (hi-lo > 1) {
        const mid = (lo+hi) >> 1;
        if (distances[mid] > target) hi = mid;
        else lo = mid;
      }
      return point(lo + (target - distances[lo]) / (distances[hi] - distances[lo]), out);
    },
    sample(state, out) {
      const k = clamp(state.elapsed / dt, 0, N);
      const horizontal = read(speeds, k);
      const vertical = read(slopes, k) + (state.glideVerticalSpeed ?? 0);
      state.heading = read(headings, k);
      state.turnRate = (read(headings, k+1) - read(headings, k-1)) / (2*dt);
      state.bank = read(banks, k);
      state.rollRate = (read(banks, k+1) - read(banks, k-1)) / (2*dt);
      state.loadFactor = read(loads, k);
      state.climb = Math.atan2(vertical, horizontal);
      state.airspeed = Math.hypot(horizontal, vertical);
      point(k, out);
      out.y += state.glideOffsetY ?? 0;
    },
  };
}

// Time remains in seconds of the authored 14.65 Hz clip. Vary the pace of
// successive strokes and the fraction spent on recovery independently. Both
// corrections and their derivatives vanish at the launch and landing cuts.
export function strokeSeconds(t, duration, hz, initialPhase) {
  const u = clamp(t / duration, 0, 1);
  const window = ease(u, 0, .14) * (1 - ease(u, .86, 1));
  const variation = (.045 * Math.sin(5*Math.PI*u) - .022 * Math.sin(16*Math.PI*u)
    + .0065 * Math.sin(42*Math.PI*u)) * Math.min(1, duration/4.7);
  const cycles = t*hz + variation*window;
  const recovery = .012 * Math.sin(11*Math.PI*u) * Math.sin(Math.PI*(cycles+initialPhase))**2;
  return (cycles + recovery*window) / hz;
}

export function prepareFlightStroke(state, action, dt, hz) {
  const t = Math.min(state.elapsed + dt * state.speed, state.duration);
  const sample = seconds => strokeSeconds(seconds, state.duration, hz, state.initialPhase);
  const source = sample(t);
  // The animation mixer will advance by dt exactly once. Setting the mean
  // rate over this frame avoids phase drift at any refresh or playback speed.
  action.setEffectiveTimeScale((source - sample(state.elapsed)) / dt);
  state.strokeSeconds = source;
  const half = .5/hz;
  state.strokeHz = hz * (sample(t+half) - sample(t-half)) / (2*half);
  state.strokePhase = MathUtils.euclideanModulo(state.initialPhase + source*hz, 1);
}

export function expediteReturn(state, action, rate) {
  if (state.key === 'land' || state.returnSpeed != null) return;
  state.returnSpeed = state.speed;
  // At 1x the viewer may already be applying a large rate multiplier.
  state.speed = Math.min(1.75, Math.max(state.speed * 1.65, 1/rate));
  action.setEffectiveTimeScale(state.speed);
}
