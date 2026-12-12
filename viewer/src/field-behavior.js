import { MathUtils, Quaternion, Vector3 } from 'three';

const { clamp, lerp, smootherstep: smooth } = MathUtils;
const rad = Math.PI / 180;

// A glance can be a whole bout or one of several quick corrections on a
// single inspection. Times below are authored in bird seconds. See
// quality/Perched behavior.md for the short field sequences behind the model.
export function createFieldTimeline(seed = 0x45bda7) {
  // Draw on event boundaries only. A missed frame must never change the bird's
  // next decision, and repeatedly entering "Perch" mustn't replay the opening.
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const between = (min, max) => lerp(min, max, random());
  const neutral = {
    mode: 'watch', yaw: 0, pitch: 0, roll: 0, lean: 0, load: 0,
    eye: 0, elevation: 0, width: .08, hold: .55, blink: false, flick: false,
  };
  let from = neutral, to = neutral, elapsed = 0, turns = 0;
  let sinceBlink = 2, sinceFlick = 5, voiceHold = 0, voiceLevel = 0;
  const pose = {};

  function choose() {
    const side = random() < .5 ? -1 : 1;
    const pick = random();
    const tracking = from.mode === 'inspect';
    let mode, yaw, pitch, roll, hold;
    if (turns === 1) {
      mode = 'scan'; yaw = -19; pitch = -3; roll = 3; hold = .49;
    } else if (turns === 2 || (!tracking && from.mode !== 'refine' && pick < .28)) {
      mode = 'inspect'; yaw = side * between(6, 17); pitch = between(10, 17);
      roll = -side * between(4, 9); hold = between(.10, .31);
    } else if (tracking && (turns === 3 || pick < .77)) {
      mode = 'refine'; yaw = from.yaw + side * between(6, 12);
      pitch = from.pitch + between(-4, 3); roll = from.roll * between(.2, 1.25);
      hold = between(.42, 1.2);
    } else if (turns === 4 || pick > .63 || from.mode === 'refine') {
      mode = 'watch'; yaw = between(-9, 9); pitch = between(-8, 1);
      roll = between(-3, 3); hold = .86 + 2.96 * random() ** 1.7;
    } else {
      mode = 'scan'; yaw = side * between(14, 27); pitch = between(-7, 6);
      roll = side * between(-5, 6); hold = .27 + 1.6 * random() ** 2;
    }
    const amplitude = Math.hypot(yaw - from.yaw, pitch - from.pitch, roll - from.roll);
    const width = clamp(.054 + .00116 * amplitude + between(-.007, .009), .054, .121);
    const blink = sinceBlink > 1.15 && (turns === 2 || sinceBlink > 5 || random() < amplitude / 64);
    const flick = hold > .64 && sinceFlick > 4 && (turns === 4 || random() < .56);
    if (blink) sinceBlink = 0;
    if (flick) sinceFlick = 0;
    return {
      mode, yaw, pitch, roll, width, hold, blink, flick,
      lean: clamp(yaw / 36 + between(-.32, .32), -.92, .92),
      load: pitch > 6 ? between(.54, .92) : between(-.17, .17),
      eye: between(-3.5, 3.5), elevation: between(-2.7, 2.7),
      eyeCheck: hold > 1 ? side * between(2, 4) : 0,
      sweep: between(.088, .124), flickScale: between(.64, 1),
    };
  }

  return function advance(dt, voiced = false) {
    // Keep the current bearing across a phrase, including short gaps between
    // syllables. Finish a turn or blink already in progress before holding.
    voiceHold = voiced ? .29 : Math.max(0, voiceHold - dt);
    voiceLevel = MathUtils.damp(voiceLevel, voiceHold ? 1 : 0, voiceHold ? 8 : 4, dt);
    elapsed += dt;
    if (voiceHold) elapsed = Math.min(elapsed, to.width + to.hold);
    while (!voiceHold && elapsed >= to.width + to.hold) {
      const duration = to.width + to.hold;
      elapsed -= duration;
      sinceBlink += duration;
      sinceFlick += duration;
      turns++;
      from = to;
      to = choose();
    }

    const turn = smooth(elapsed, .019, to.width + .019);
    const eye = smooth(elapsed, 0, .041);
    const follow = smooth(elapsed, .045, Math.min(to.width + to.hold, to.width + .192));
    const shift = to.eyeCheck || 0;
    const search = elapsed - to.hold * .47;
    const check = shift * smooth(search, 0, .039) * (1 - smooth(search, .19, .241));
    const flickAt = elapsed - to.width - .21;
    const flick = to.flick ? to.flickScale * (1 - voiceLevel)
      * smooth(flickAt, 0, .084) * (1 - smooth(flickAt, .102, .359)) : 0;
    const settle = to.flick ? smooth(flickAt, .183, .32) * (1 - smooth(flickAt, .32, .43)) : 0;
    const down = lerp(from.load, to.load, follow);
    pose.mode = to.mode;
    pose.turns = turns;
    pose.yaw = lerp(from.yaw, to.yaw, turn) * (1 - .51 * voiceLevel);
    pose.pitch = lerp(from.pitch, to.pitch, turn) * (1 - .92 * voiceLevel) - 2.8 * voiceLevel;
    pose.roll = lerp(from.roll, to.roll, turn) * (1 - .74 * voiceLevel);
    pose.eyeYaw = lerp(from.eye, to.eye, eye) + check + (eye - turn) * clamp((to.yaw - from.yaw) * .2, -5, 5);
    pose.eyePitch = lerp(from.elevation, to.elevation, eye) + (eye - turn) * (to.pitch - from.pitch) * .19;
    pose.blink = to.blink ? clamp((elapsed - .007) / to.sweep, 0, 1) : 0;
    pose.balance = lerp(from.lean, to.lean, follow) * (1 - .6 * voiceLevel);
    pose.load = down * (1 - .96 * voiceLevel);
    pose.tail = 3 * pose.load + 12 * flick - 1.4 * settle;
    pose.wing = flick;
    return pose;
  };
}

function weight(action) {
  return action?.enabled && action.isScheduled() ? action.getEffectiveWeight() : 0;
}

export function createFieldBehavior(bird, attitude, overlay, idle, portrait, blinkClip) {
  const sample = createFieldTimeline();
  const head = bird.getObjectByName('Head'), tail = bird.getObjectByName('Tail');
  const sides = ['L', 'R'].map((side, index) => {
    const lid = bird.getObjectByName('Nictitating' + side);
    const sweep = blinkClip?.tracks.find(t => t.name === lid?.name + '.quaternion');
    return {
      sign: index ? -1 : 1, globe: bird.getObjectByName('Globe' + side),
      wing: bird.getObjectByName('Wing' + side), coverts: bird.getObjectByName('Folded_scapulars' + side),
      lid, sweep: sweep?.createInterpolant(),
      rest: lid?.quaternion.clone().invert(),
    };
  });
  const x = new Vector3(), y = new Vector3(), z = new Vector3(), axis = new Vector3();
  const frame = new Quaternion(), local = new Quaternion(), delta = new Quaternion();
  function turn(bone, worldAxis, degrees) {
    if (!bone || Math.abs(degrees) < .0001) return;
    bone.getWorldQuaternion(local).invert();
    overlay(bone, axis.copy(worldAxis).applyQuaternion(local), degrees * rad);
  }

  // Run after the mixer and before the support solver. Only loaded feet can
  // constrain posture. Hops have their own leg compression and ballistic arc.
  const stance = { weight: 0, balance: 0, load: 0 };
  let detail = 1;
  return function update(dt, voice, still, focus, movement, bearing) {
    if (still) return;
    const perch = weight(idle), fence = weight(portrait);
    const amount = Math.min(1, perch + fence);
    const hop = movement?.key === 'hop';
    if (!amount && !hop) return;
    attitude.getWorldQuaternion(frame);
    x.set(1, 0, 0).applyQuaternion(frame);
    y.set(0, 1, 0).applyQuaternion(frame);
    z.set(0, 0, 1).applyQuaternion(frame);
    if (hop) {
      const t = movement.elapsed;
      const direction = movement.hopCorrection ? 1 : -1;
      const aim = smooth(t, .038, .123) * (1 - smooth(t, .473, .621));
      const recover = smooth(t, .397, .469) * (1 - smooth(t, .469, .665));
      turn(head, y, 14 * direction * aim);
      turn(head, z, 6 * aim);
      turn(tail, y, -4 * direction * aim);
      turn(tail, z, 8 * recover);
    }
    if (!amount) return;
    let p = sample(dt, voice?.throat > .08);
    // Leave the more extreme pose and the macro views enough room to keep
    // the examiner's near eye or bill visible.
    detail = MathUtils.damp(detail, ['body', 'ruffle', 'foot'].includes(focus) ? 1 : .32, 10, dt);
    let gain = (perch + .63 * fence) * detail;
    if (bearing) {
      // Director poses specify actual angles in degrees. Continue sampling
      // the field timeline behind the shot so the next action stays in phase.
      const w = bearing.weight, directed = {};
      for (const key of ['yaw','pitch','roll','load','balance','wing','tail']) {
        directed[key] = lerp(p[key] * detail, bearing[key], w);
      }
      for (const key of ['eyeYaw','eyePitch']) directed[key] = lerp(p[key], bearing[key], w);
      // Both zero and one are open. Never interpolate through the membrane.
      directed.blink = w > .5 ? bearing.blink : p.blink;
      p = directed;
      gain = perch + .63 * fence;
    }
    turn(head, x, p.roll * gain);
    turn(head, z, p.pitch * gain);
    turn(head, y, p.yaw * gain);
    turn(tail, z, p.tail * gain);
    turn(tail, y, -3.6 * p.balance * gain);
    for (const { sign, globe, wing, coverts, lid, sweep, rest } of sides) {
      turn(globe, y, p.eyeYaw * amount * (1 + sign * .12));
      turn(globe, x, sign * p.eyePitch * amount);
      if (sweep && p.blink > 0 && p.blink < 1) {
        // The membrane's excursion exceeds 180°. Follow the source samples
        // continuously, never slerp directly to the fully closed pose.
        delta.fromArray(sweep.evaluate(.11 + .14 * p.blink)).premultiply(rest).normalize();
        // glTF can encode q or -q at any key. On this rig the sweep follows
        // each mirrored lid's local Y axis, so choose its continuous sign.
        if (Math.abs(delta.y) > 1e-5) {
          const w = delta.y * sign < 0 ? -delta.w : delta.w;
          overlay(lid, axis.set(0, sign, 0), 2 * Math.atan2(Math.abs(delta.y), w) * amount);
        }
      }
      const lift = p.wing * gain * (1 + .13 * sign);
      for (const bone of [wing, coverts]) {
        turn(bone, z, 2.3 * lift);
        turn(bone, y, -1.2 * sign * lift);
      }
    }
    stance.weight = amount;
    stance.balance = p.balance * gain;
    stance.load = p.load * gain;
    return stance;
  };
}
