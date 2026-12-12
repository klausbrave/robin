import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { updateOrbit } from '../src/camera-keys.js';

function drag(damping = true) {
  const camera = new PerspectiveCamera(39, 1.4, .001, 40);
  camera.position.set(.08,.1,.28);
  const controls = new OrbitControls(camera);
  controls.enableDamping = damping;
  controls.dampingFactor = .12;
  controls.rotateLeft(.43);
  controls.rotateUp(.21);
  return controls;
}

test('orbit coasts to the same place at slow and fast refresh rates', () => {
  const reference = drag();
  for (let i=0;i<60;i++) reference.update();
  for (const hz of [6,9,15,24,30,60,90,120,144]) {
    const controls=drag();
    for (let i=0;i<hz;i++) updateOrbit(controls,1/hz);
    assert(controls.object.position.distanceTo(reference.object.position)<1e-12,`different position at ${hz} Hz`);
    assert.equal(controls.dampingFactor,.12);
  }
});

test('uneven frames preserve orbit time and leave subsequent input unchanged', () => {
  const reference=drag(), controls=drag();
  for(let i=0;i<30;i++)reference.update();
  for(const delta of [.01,.08,.155,.005,.2,.05]) updateOrbit(controls,delta);
  reference.rotateLeft(.15);
  controls.rotateLeft(.15);
  assert(controls.object.position.distanceTo(reference.object.position)<1e-12);
});

test('reduced motion and tab restoration leave no large orbit jump', () => {
  const still=drag(false);
  const before=still.object.position.clone();
  updateOrbit(still,.03);
  assert(still.object.position.distanceTo(before)<1e-12);
  const restored=drag(), reference=drag();
  updateOrbit(restored,30);
  for(let i=0;i<12;i++)reference.update();
  assert(restored.object.position.distanceTo(reference.object.position)<1e-12);
  assert.equal(restored.dampingFactor,.12);
});
