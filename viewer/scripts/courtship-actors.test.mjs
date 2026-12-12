import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Group, PerspectiveCamera, Vector3} from 'three';
import {beatAt,frameCourtship} from '../src/courtship-stage.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {createCourtshipActors} from '../src/courtship-actors.js';
import {interpolateVoice} from '../src/voice-playback.js';

const src = file => new URL('../public/assets/' + file, import.meta.url);
const mm = v => v.toArray().map(n => Math.abs(n) < 1e-7 ? 0 : +(n * 1000).toFixed(3));

// Use the shipped mesh and the actual exported rig. The test never samples
// textures, so only the image decoding API needs a placeholder in Node.
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({width:1, height:1, close() {}});
const bytes = await readFile(src('robin.glb'));
const {scene, animations} = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '',
);
const bank = JSON.parse(await readFile(src('repertoire/motion.json'), 'utf8'));
const clips = new Map([['blink', {pose:animations.find(clip => clip.name === 'Blink')}]]);
const root = new Group(), male = clone(scene), female = clone(scene);
const actors = createCourtshipActors({root, male, female, clips, bank});
const sample = actors.sample;
const larva = root.getObjectByName('Caterpillar · single folded larva');

test('screen directions, cuts, song and independent armatures', () => {
  assert.notEqual(male.getObjectByName('Head'), female.getObjectByName('Head'));
  for (const t of [0, 1.99, 4.9, 6, 7, 11.999, 12, 21.2, 32]) {
    const p = sample(t);
    assert.ok(p.leftBill.x > p.leftEye.x && p.rightBill.x < p.rightEye.x);
    assert.equal(male.parent.visible, t < 6 || t >= 12);
    assert.equal(female.parent.visible, t >= 6);
  }
  for (let frame = 0; frame < 840; frame++) {
    const t = frame / 200;
    assert.ok(Math.abs(sample(t + .7).rightJaw - interpolateVoice(bank, 'profile_song', t).jaw) < 1e-8);
  }
  const lid = male.getObjectByName('NictitatingL');
  sample(0);
  const rest = lid.quaternion.clone().invert();
  const p = sample(.30);
  assert.ok(p.rightBlink > .95 && p.leftBlink === 0);
  assert.ok(rest.multiply(lid.quaternion).w < 0);
});

test('three moss contacts, transfer between two bills, silent swallow and common final gaze', t => {
  for (const time of [7.32, 7.63, 9.67, 9.94, 10.13, 29.39, 29.83]) {
    assert.deepEqual(mm(sample(time).leftBill), [1, 25, 12]);
  }
  assert.equal(sample(11.9).food, null);
  const before = sample(17.999999);
  assert.equal(before.owner, 'male');
  const held = before.food.clone();
  const p = sample(18);
  assert.equal(p.owner, 'female');
  assert.deepEqual(mm(p.food), [0,64,0]);
  assert.ok(held.distanceTo(p.food) < 1e-7);
  assert.equal(root.children.filter(c => c === larva).length, 1);
  assert.deepEqual(mm(p.leftGrip), [-1.4,64,1.8]);
  assert.deepEqual(mm(p.rightGrip), [1.4,64,-1.8]);
  assert.ok(Math.abs(p.leftBill.x - p.rightBill.x) < .0005);
  assert.ok(p.leftBill.z - p.rightBill.z > .0035);
  t.diagnostic('Tip separation in depth and profile: ' + p.leftBill.distanceTo(p.rightBill) * 1000 + ' mm');
  assert.equal(sample(19.18).owner, null);
  assert.ok(sample(19.18).swallow > .9);
  assert.equal(larva.visible, false);
  const last = sample(31.9);
  assert.ok(last.leftBill.y < last.leftEye.y && last.rightBill.y < last.rightEye.y);
});

test('both keratin surfaces physically engage the larva, including both birds at transfer', t => {
  const getShell = (model, upper) => {
    const name = upper ? 'Bill_|_upper_rhamphotheca_and_palate_1' : 'Bill_|_lower_rhamphotheca_and_oral_floor_1';
    const mesh = model.getObjectByName(name);
    const pos = mesh.geometry.attributes.position;
    const ids = [];
    for (let i=0; i<pos.count; i++) {
      if (Math.abs(pos.getX(i) + .0448) < .0004) ids.push(i);
    }
    assert.ok(ids.length);
    return {mesh, ids};
  };
  const shells = [male, female].map(model => [getShell(model, true), getShell(model, false)]);
  const v = new Vector3(), centre = new Vector3();
  let depth = Infinity;
  for (const time of [12.3,14.65,15.6,17,18,18.4]) {
    sample(time);
    root.updateMatrixWorld(true);
    for (const side of time===18 ? [0,1] : [time<18 ? 0 : 1]) {
      const start = (side ? 72 : 48) * 26; // u=±.2 ring on the moving mesh
      const points = larva.geometry.attributes.position;
      centre.setScalar(0);
      for (let j=0; j<26; j++) centre.add(v.fromBufferAttribute(points,start+j));
      centre.divideScalar(26);
      const radius = v.fromBufferAttribute(points,start).distanceTo(centre);
      larva.localToWorld(centre);
      for (const {mesh,ids} of shells[side]) {
        let nearest = Infinity;
        for (const i of ids) {
          mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
          nearest = Math.min(nearest, v.distanceTo(centre));
        }
        depth = Math.min(depth, radius - nearest);
      }
    }
  }
  t.diagnostic('Shallowest overlap inside the soft grip: ' + depth * 1000 + ' mm');
  assert.ok(depth > .00012);
});

test('perch lock, hop, and cervical extension on both real skeletons over 32 s', t => {
  let maxDrift = 0, maxRise = 0, maxShift = 0, peakTime = 0;
  const markers = ['Digit_IL', 'Digit_IIIL', 'Digit_IR', 'Digit_IIIR'];
  const ends = model => markers.map(name => model.getObjectByName(name).localToWorld(new Vector3(0,.011,0)));
  sample(0);
  const left = ends(female), right = ends(male);
  const neck = male.getObjectByName('Head').position.clone();
  for (let i = 0; i <= 32 * 120; i++) {
    const at = i / 120;
    const p = sample(at);
    assert.ok(Number.isFinite(p.leftEye.x + p.leftBill.y + p.rightEye.z + p.rightBill.x));
    const airborne = at > 14.56 && at < 14.75;
    if (p.food) assert.ok(larva.visible);
    for (const [k, foot] of ends(female).entries()) maxDrift = Math.max(maxDrift, foot.distanceTo(left[k]));
    for (const [k, foot] of ends(male).entries()) {
      if (airborne) {maxRise = Math.max(maxRise, foot.y - right[k].y); continue;}
      if (at >= 12 && at <= 14.56) foot.x -= .062;
      maxDrift = Math.max(maxDrift, foot.distanceTo(right[k]));
    }
    const shift = Math.max(...[female,male].map(model=>model.getObjectByName('Head').position.distanceTo(neck)));
    if (shift > maxShift) {maxShift = shift; peakTime = at;}
  }
  t.diagnostic(JSON.stringify({maxDriftMM: 1000*maxDrift, maxRiseMM:1000*maxRise, maxNeckShiftMM:1000*maxShift, peakTime}));
  assert.ok(maxDrift < .000005 && maxRise > .044 && maxShift < .008);
});

test('takeoff and landing maintain forward and vertical thorax velocity through toe contact', () => {
  const dt = 1e-6, chest = t => sample(t).rightChest.clone();
  for (const t of [14.56, 14.75]) {
    const before = chest(t).sub(chest(t - dt)).divideScalar(dt);
    const after = chest(t + dt).sub(chest(t)).divideScalar(dt);
    assert.ok(before.distanceTo(after) < .001);
    assert.ok(after.x < -.27 && Math.abs(after.y) > .91);
  }
});

test('both fans fit inside the closing shot across aspect ratios', t => {
  const camera = new PerspectiveCamera(24, 1, .008, 40);
  const orbit = {target: new Vector3(), update(){camera.lookAt(this.target); camera.updateMatrixWorld();}};
  const point = new Vector3();
  const fans = [male, female].map(model => model.getObjectByName('Rectrices'));
  let extent = 0;
  for (const time of [30.2, 30.5, 31, 31.56, 31.8, 32]) {
    sample(time);
    root.updateMatrixWorld(true);
    for (const aspect of [368/363, 991/669, 16/9]) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      frameCourtship(camera, orbit, time, beatAt(time), 'cut');
      for (const fan of fans) {
        for (let i = 0; i < fan.geometry.attributes.position.count; i++) {
          fan.localToWorld(fan.getVertexPosition(i, point)).project(camera);
          extent = Math.max(extent, Math.abs(point.x), Math.abs(point.y));
        }
      }
    }
  }
  t.diagnostic('Closing tail extent ' + extent.toFixed(4));
  assert(extent > .7 && extent < .96, 'Largest projected coordinate ' + extent);
});

test('seeking through actions is repeatable', () => {
  const serialize = t => {
    const p = sample(t);
    return JSON.stringify([p, ...[male,female].map(model => {
      const values = [];
      model.traverse(o => {
        if (o.isBone) values.push(...o.position.toArray(), ...o.quaternion.toArray());
        if (o.morphTargetInfluences) values.push(...o.morphTargetInfluences);
      });
      return values;
    })]);
  };
  for (const t of [14.64, 1.94, 15.5684, 18, 19.01, 29.47]) {
    const a = serialize(t);
    sample(3.3); sample(26.85);
    assert.ok(a === serialize(t));
  }
  actors.dispose();
  assert.equal(root.children.length,0);
});
