import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { AnimationMixer, Group, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createFieldBehavior, createFieldTimeline } from '../src/field-behavior.js';
import { createFlightBody } from '../src/flight-body.js';

test('a scan is independent of display cadence and does not reset at the old clip boundary', () => {
  const regular = createFieldTimeline(), skipped = createFieldTimeline();
  let large, hold, flick, blink, previous = 0, duration = 0, count = 0;
  for (let i = 1; i <= 120 * 60; i++) {
    const pose = regular(1 / 120);
    assert.ok(Math.abs(pose.yaw) < 30 && Math.abs(pose.pitch) < 21);
    assert.ok(Math.abs(pose.balance) <= 1 && Math.abs(pose.eyeYaw) < 10);
    if (i % 9 === 0) {
      const reference = skipped(9 / 120);
      for (const key of ['yaw', 'pitch', 'roll', 'eyeYaw', 'load', 'balance', 'wing', 'tail']) {
        assert.ok(Math.abs(pose[key] - reference[key]) < 1e-8, key);
      }
    }
    if (pose.turns !== previous) {
      if (duration > 2.75) hold = true;
      if (duration < .32) large = true;
      duration = 0;
      previous = pose.turns;
      count++;
    }
    if (pose.wing > .6) flick = true;
    if (pose.blink > .4 && pose.blink < .6) blink = true;
    duration += 1 / 120;
  }
  assert.ok(hold && large && blink && flick && count > 25);
  const repeat = createFieldTimeline();
  const first = { ...repeat(1.11) };
  assert.notEqual(first.yaw, repeat(12.10).yaw);
});

test('song holds gaze across a brief silence and scanning resumes afterward', () => {
  const sample = createFieldTimeline();
  sample(1.32);
  const turn = sample(.01, true).turns;
  for (let frame = 0; frame < 240; frame++) {
    const p = sample(1 / 60, frame < 100 || frame > 110);
    assert.equal(p.turns, turn);
    if (frame > 60) assert.ok(Math.abs(p.pitch) < 4 && Math.abs(p.load) < .08);
  }
  for (let frame = 0; frame < 60; frame++) sample(1 / 60);
  assert.ok(sample(0).turns > turn);
});

async function loadRig() {
  // Decode the production skeleton, mesh, skinning and clips in Node. Images
  // have no role in the numerical checks, so no canvas or DOM is required.
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });
  const bytes = await readFile(new URL('../public/assets/robin.glb', import.meta.url));
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '',
  );
}

function distalVertices(bird) {
  const tips = new Map(), point = new Vector3(), base = new Vector3();
  bird.traverse(mesh => {
    if (!mesh.isSkinnedMesh || !mesh.name.startsWith('Hindlimbs')) return;
    const indices = mesh.geometry.attributes.skinIndex;
    for (let i = 0; i < indices.count; i++) {
      const bone = mesh.skeleton.bones[indices.getX(i)];
      if (!bone.name.startsWith('Digit_')) continue;
      mesh.localToWorld(mesh.getVertexPosition(i, point));
      const distance = point.distanceTo(bone.getWorldPosition(base));
      if ((tips.get(bone)?.distance ?? 0) < distance) {
        tips.set(bone, { mesh, i, distance, anchor: point.clone() });
      }
    }
  });
  assert.equal(tips.size, 8, 'one distal vertex on each of eight digits');
  return [...tips.values()];
}

test('real GLB keeps toes fixed, folds both hocks, sweeps mirrored lids and releases manual actions', async t => {
  const { scene: bird, animations } = await loadRig();
  const attitude = new Group().add(bird);
  const mixer = new AnimationMixer(bird);
  const clip = name => animations.find(c => c.name === name);
  const bone = name => bird.getObjectByName(name);
  const idle = mixer.clipAction(clip('Perch and call')).setEffectiveTimeScale(0).play();
  const overlays = new Map(), origins = new Map(), rotation = new Quaternion();
  const overlay = (joint, axis, radians) => {
    if (!overlays.has(joint)) overlays.set(joint, joint.quaternion.clone());
    joint.quaternion.multiply(rotation.setFromAxisAngle(axis, radians));
  };
  const behavior = createFieldBehavior(bird, attitude, overlay, idle, null, clip('Blink'));
  const body = createFlightBody(bird, attitude, overlay, origins);
  const lids = ['L', 'R'].map(side => bone('Nictitating' + side));
  const hocks = ['L', 'R'].map(side => bone('Tarsometatarsus' + side));
  const rest = lids.map(l => l.quaternion.clone().invert());
  const point = new Vector3();
  function step(still = false) {
    for (const [joint, q] of overlays) joint.quaternion.copy(q);
    for (const [joint, p] of origins) joint.position.copy(p);
    overlays.clear();
    origins.clear();
    mixer.update(1 / 120);
    const stance = behavior(1 / 120, null, still, 'body', null);
    body.update(null, idle, {}, mixer.time, still, false, stance);
    attitude.updateMatrixWorld(true);
  }
  step();
  const tips = distalVertices(bird);
  const first = hocks.map(h => h.getWorldPosition(new Vector3()));
  let drift = 0, sweep = 0;
  const flex = [0, 0];
  for (let frame = 0; frame < 30 * 120; frame++) {
    step();
    for (const { mesh, i, anchor } of tips) {
      mesh.localToWorld(mesh.getVertexPosition(i, point));
      drift = Math.max(drift, point.distanceTo(anchor) * 1000);
    }
    for (let i = 0; i < 2; i++) {
      flex[i] = Math.max(flex[i], hocks[i].getWorldPosition(point).distanceTo(first[i]) * 1000);
    }
    const angles = lids.map((l, i) => {
      rotation.copy(l.quaternion).premultiply(rest[i]);
      return 2 * Math.atan2(rotation.y, rotation.w);
    });
    assert.ok(Math.abs(angles[0] + angles[1]) < .0001);
    sweep = Math.max(sweep, angles[0] * 180 / Math.PI);
  }
  t.diagnostic(JSON.stringify({ maxDriftMM: drift, hockTravelMM: flex, membraneDegrees: sweep }));
  assert.ok(drift < .005 && flex.every(mm => mm > 1) && sweep > 180);
  step(true);
  const still = bone('Head').matrixWorld.clone();
  for (let i = 0; i < 90; i++) step(true);
  assert.ok(still.equals(bone('Head').matrixWorld));
  idle.stop();
  mixer.clipAction(clip('Look around')).play();
  mixer.update(.5);
  overlays.clear();
  assert.equal(behavior(1 / 60, null, false, 'body', { key: 'look' }), undefined);
  assert.equal(overlays.size, 0);
});
