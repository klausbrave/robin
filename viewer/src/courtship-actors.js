import { Euler, Group, MathUtils, Quaternion, Vector3 } from 'three';
import { courtshipPose, mm } from './courtship-score.js';
import { createCaterpillar } from './courtship-grub.js';
import { articulateOralFolds } from './courtship-mouth.js';

const rad = Math.PI / 180;
const orientation = (pitch, yaw = 0, roll = 0) => new Quaternion().setFromEuler(
  new Euler(roll * rad, yaw * rad, pitch * rad, 'YZX'),
);
const vector = () => new Vector3();

// Each instance has its own bind frame, even if the two skinned meshes share
// buffers and textures. All controls are written from rest on every sample.
function rig(root, model, female, blinkClip) {
  const pivot = new Group();
  pivot.name = female ? 'Builder · left' : 'Carrier · right';
  root.add(pivot);
  pivot.add(model);
  pivot.updateWorldMatrix(true, true);

  const rootInv = pivot.getWorldQuaternion(new Quaternion()).invert();
  const joints = new Map(), surfaces = [];
  model.traverse(o => {
    if (o.isBone) {
      const q = o.getWorldQuaternion(new Quaternion()).premultiply(rootInv).normalize();
      joints.set(o.name, {
        bone: o, q, p: pivot.worldToLocal(o.getWorldPosition(vector())),
        local: o.quaternion.clone(), position: o.position.clone(),
      });
    }
    const dict = o.morphTargetDictionary;
    if (!dict || !('Sternal breathing' in dict || 'Vocal throat' in dict)) return;
    const weights = o.morphTargetInfluences;
    surfaces.push({ weights, rest: weights.slice(), chest: dict['Sternal breathing'], throat: dict['Vocal throat'] });
  });
  function get(name) {
    const joint = joints.get(name);
    if (!joint) throw new Error('Missing courtship control ' + name);
    return joint;
  }
  const chest = get('Thorax'), head = get('Head'), jaw = get('Mandible'), tail = get('Tail');
  const eye = get(female ? 'GlobeR' : 'GlobeL');
  // The hinge and the upper and lower horny tips are the original bill_detail.py
  // shell endpoints, measured in the head and jaw's own bind frames.
  const upperTip = mm(-46.14, 76.972, 0).sub(head.p).applyQuaternion(head.q.clone().invert());
  const lowerTip = mm(-45.93, 76.864, 0).sub(jaw.p).applyQuaternion(jaw.q.clone().invert());
  // A sharp tip alone cannot hold the food. Grip between the cutting edges
  // 1.25 mm further in, where there is still width to the bill.
  const upperRim = mm(-44.89, 77.08, 0).sub(head.p).applyQuaternion(head.q.clone().invert());
  const lowerRim = mm(-44.68, 76.99, 0).sub(jaw.p).applyQuaternion(jaw.q.clone().invert());
  const restoreMouth = articulateOralFolds(model);
  const sides = ['L', 'R'].map((side, i) => {
    const shin = get('Tibiotarsus' + side), hock = get('Tarsometatarsus' + side), foot = get('Foot' + side);
    const lid = get('Nictitating' + side);
    return {
      sign: i ? -1 : 1, shin, hock, foot, lid,
      globe: get('Globe' + side), wing: get('Wing' + side), coverts: get('Folded_scapulars' + side),
      sweep: blinkClip?.tracks.find(t => t.name === lid.bone.name + '.quaternion')?.createInterpolant(),
      digits: ['I', 'II', 'III', 'IV'].map(n => get('Digit_' + n + side)),
      feathers: Array.from({length: 6}, (_, n) => get('R0' + (n + 1) + side)),
      upper: hock.p.clone().sub(shin.p), lower: foot.p.clone().sub(hock.p),
    };
  });
  const frame = new Quaternion(), inverseParent = new Quaternion(), tmp = vector();
  const landmarks = {
    eye: vector(), chest: vector(), bill: vector(), hinge: vector(), grip: vector(),
    upper: vector(), lower: vector(),
  };
  function position(j, p) {
    j.bone.position.copy(j.bone.parent.worldToLocal(pivot.localToWorld(tmp.copy(p))));
  }
  function rotate(j, delta) {
    j.bone.parent.getWorldQuaternion(inverseParent).invert();
    j.bone.quaternion.copy(inverseParent).multiply(frame).multiply(delta).multiply(j.q).normalize();
  }
  function tip() {
    head.bone.localToWorld(landmarks.upper.copy(upperTip));
    jaw.bone.localToWorld(landmarks.lower.copy(lowerTip));
    return landmarks.bill.lerpVectors(landmarks.upper, landmarks.lower, .5);
  }
  function grip() {
    head.bone.localToWorld(landmarks.grip.copy(upperRim));
    return landmarks.grip.lerp(jaw.bone.localToWorld(tmp.copy(lowerRim)), .5);
  }

  function legs(side, p) {
    const {shin, hock, foot, upper, lower, digits, sign} = side;
    const knee = pivot.worldToLocal(shin.bone.getWorldPosition(vector()));
    const fold = p.free * p.free;
    const pad = foot.p.clone().add(mm((6 - 12 * p.hop) * fold, (9 + sign * .45) * fold, -1.2 * sign * fold));
    const axis = pad.clone().sub(knee);
    const d = axis.length(), a = upper.length(), b = lower.length();
    axis.normalize();
    const along = (a * a + d * d - b * b) / (2 * d);
    const pole = upper.clone().addScaledVector(axis, -axis.dot(upper)).normalize();
    const bent = pole.multiplyScalar(Math.sqrt(Math.max(0, a * a - along * along))).addScaledVector(axis, along);
    const align = (joint, src, dst) => rotate(joint, new Quaternion().setFromUnitVectors(src.clone().normalize(), dst.normalize()));
    const distal = pad.clone().sub(knee).sub(bent);
    align(shin, upper, bent);
    align(hock, lower, distal);
    const pitch = 15 * fold * (1 - 2.1 * p.hop);
    rotate(foot, orientation(pitch));
    // Hallux and forward toes flex towards each other while off the perch.
    for (const [i, digit] of digits.entries()) {
      rotate(digit, orientation(pitch + (i ? 1 : -1) * fold * 23));
    }
  }

  function pose(p, t) {
    pivot.visible = female ? t >= 6 : t < 6 || t >= 12;
    pivot.position.set(.001 * p.x, .001 * p.hopHeight, 0);
    pivot.rotation.y = female ? Math.PI : 0;
    pivot.getWorldQuaternion(frame).normalize();
    const torso = orientation(p.tilt, p.turn, p.bank);
    position(chest, p.body);
    rotate(chest, torso);
    const skull = orientation(p.pitch, p.yaw, p.roll);
    const neck = head.p.clone().sub(chest.p).applyQuaternion(torso).add(p.body);
    neck.x -= p.reach * .001;
    position(head, neck);
    rotate(head, skull);
    rotate(jaw, skull.clone().multiply(orientation(14.5 * p.jaw)));
    if (p.lock) {
      // Compute the visible tip after gape, then solve the last few mm at
      // the neck. The entire skull, feather roots and eyes move as one.
      const desired = root.localToWorld(p.target.clone());
      const contact = p.grip ? grip() : tip();
      const correction = pivot.worldToLocal(desired).sub(pivot.worldToLocal(contact.clone()));
      neck.addScaledVector(correction, p.lock);
      position(head, neck);
    }
    const tailQ = orientation(.71 * p.tilt + p.tail - 4, p.turn - 1.9 * p.bank, p.bank);
    rotate(tail, tailQ);
    for (const side of sides) {
      const {sign, wing, coverts, feathers, globe, sweep, lid} = side;
      legs(side, p);
      if (p.blink && p.blink < 1 && sweep) {
        lid.bone.quaternion.fromArray(sweep.evaluate(.11 + .14 * p.blink)).normalize();
      } else lid.bone.quaternion.copy(lid.local);
      rotate(globe, skull.clone().multiply(orientation(0, p.eyeYaw * (1 + sign * .12), sign * p.eyePitch)));
      const beat = p.wing * (1 + sign * .075);
      const droop = -5 * p.flutter + 6.5 * beat + .95 * p.settle;
      const open = -sign * (3.1 * p.flutter + 3.35 * beat + 2.2 * p.free);
      const swing = orientation(droop, open, -sign * beat * 2.6);
      rotate(wing, torso.clone().multiply(swing));
      // Scapulars are a sibling of the wing, not its child. Rotate around
      // the same anatomical shoulder to avoid a gap in the closed plumage.
      const shoulder = coverts.p.clone().sub(wing.p).applyQuaternion(swing)
        .add(wing.p).sub(chest.p).applyQuaternion(torso).add(p.body);
      position(coverts, shoulder);
      rotate(coverts, torso.clone().multiply(swing));
      for (const [i, feather] of feathers.entries()) {
        const spread = (i + 1) / 6 * (4.3 * p.free + 1.5 * p.flutter + 1.1 * p.settle);
        rotate(feather, tailQ.clone().multiply(orientation(0, -sign * spread)));
      }
    }
    for (const {weights, chest: breast, throat} of surfaces) {
      if (breast !== undefined) weights[breast] = p.chest;
      if (throat !== undefined) weights[throat] = p.throat;
    }
    tip();
    grip();
    eye.bone.getWorldPosition(landmarks.eye);
    jaw.bone.getWorldPosition(landmarks.hinge);
    chest.bone.getWorldPosition(landmarks.chest);
    landmarks.blink = 1 - Math.min(1, Math.abs(p.blink - .46) * 2.25);
    return landmarks;
  }

  function dispose() {
    restoreMouth();
    for (const {weights, rest, chest, throat} of surfaces) {
      if (chest !== undefined) weights[chest] = rest[chest];
      if (throat !== undefined) weights[throat] = rest[throat];
    }
    for (const {bone, local, position} of joints.values()) {
      bone.position.copy(position);
      bone.quaternion.copy(local);
    }
    pivot.remove(model);
    pivot.removeFromParent();
  }
  return {pose, dispose};
}

export function createCourtshipActors({root, male, female, clips, bank}) {
  if (male === female || male.getObjectByName('Head') === female.getObjectByName('Head')) {
    throw new Error('Courtship requires two independently cloned skeletons.');
  }
  const blink = clips?.get('blink')?.pose;
  const right = rig(root, male, false, blink);
  const left = rig(root, female, true, blink);
  const grub = createCaterpillar(root);
  function sample(time) {
    const t = MathUtils.clamp(time, 0, 32);
    const f = courtshipPose(t, true, bank), m = courtshipPose(t, false, bank);
    const a = left.pose(f, t), b = right.pose(m, t);
    const food = grub.sample(t, a, b, f.gulp);
    return {
      leftEye: a.eye, rightEye: b.eye, leftFocus: a.eye, rightFocus: b.eye,
      leftBill: a.bill, rightBill: b.bill, leftChest: a.chest, rightChest: b.chest,
      leftGrip: a.grip, rightGrip: b.grip,
      femaleTip: a.bill, maleTip: b.bill, leftBlink: a.blink, rightBlink: b.blink,
      leftJaw: f.jaw, rightJaw: m.jaw, flutter: f.flutter, settle: m.settle,
      // Positions of the two grip centres in the branch frame (millimetres).
      // The shared height follows the ballistics of the male's feet.
      pads:{left:t>=6?f.x:null,right:t<6||t>=12?m.x:null,height:m.hopHeight},
      swallow: f.swallow, food, owner: !food ? null : t < 18 ? 'male' : 'female',
    };
  }
  return {sample, dispose() { grub.dispose(); left.dispose(); right.dispose(); }};
}
