import { MathUtils, PropertyBinding } from 'three';
import { driveShafts } from './shaft-constraint.js';
import { fitFlightVanes } from './flight-vanes.js';
import { bindShoulderLattice } from './shoulder-lattice.js';
import {mantleFringe} from './mantle-fringe.js';
import { createWingJunction } from './wing-junction.js';

const BEND = 'Flight feather bend';
const TWIST = 'Flight feather twist';
const FIRST_PHASE = 0.18;
const STUDY_CLIP = 'Wingbeats in place';

// The pre-timing GLB can still be opened for matched comparisons.
const fallback = {
  hz: 14.65, takeoff: 3.675, touchdown: 4.925,
  clipStarts: { [STUDY_CLIP]: 472 / 120, 'Take-off': 410 / 120, 'Braking and alighting': 548 / 120 },
};

// Scripted captures and geometry tests consume the same construction steps
// synchronously. The viewer can service input between the heavier phases.
export function createWingFlex(model,animations=[]){
  const work=buildWingFlex(model,animations);
  let step;
  do step=work.next();while(!step.done);
  return step.value;
}

export function* buildWingFlex(model, animations=[]) {
  const continuous = fitFlightVanes(model);
  yield;
  const constrain = driveShafts(model,animations);
  yield;
  const mantle = continuous && bindShoulderLattice(model);
  if(mantle)mantleFringe(model);
  yield;
  const junction = createWingJunction(model);
  const { hz, takeoff, touchdown, clipStarts, loadTransfer } = model.userData.wingTiming ?? fallback;
  const surfaces = [];
  const foldedVanes = [];
  const foldedPlumage = [];
  const foldedBone = model.getObjectByName(PropertyBinding.sanitizeNodeName('Folded scapulars.L'));
  model.traverse(object => {
    // Archived actors can still carry a compact-only shoulder.
    if (object.isMesh && !object.geometry.userData.mantleRegistered && !object.userData.supersededByRemiges && /^(Folded_wing_|Folded_scapulars_)/.test(object.name)) foldedPlumage.push(object);
    const targets = object.morphTargetDictionary;
    if (targets && 'Folded remiges unfurl' in targets) {
      foldedVanes.push([object.morphTargetInfluences, targets['Folded remiges unfurl']]);
    }
    if (!targets || !(BEND in targets) || !(TWIST in targets)) return;
    surfaces.push([object.morphTargetInfluences, targets[BEND], targets[TWIST]]);
  });

  const clipStart = clipStarts[STUDY_CLIP];
  const cycle = Math.ceil((clipStart - takeoff) * hz) / hz;
  const studyStart = takeoff + cycle - clipStart;

  return {
    firstPhase: FIRST_PHASE,
    updateGlide(){if(mantle)mantle();constrain();},
    studyTime(phase) { return studyStart + phase / hz; },
    update(action, movement) {
      if(mantle)mantle();
      junction?.update(movement?.glideWeight);
      // Match the continuously evaluated Blender driver between baked clip samples.
      if (foldedBone) {
        // At the authored folded scale (.005) the entire folded wing is buried.
        // Drawing its tiny overlapping surfaces here wastes depth precision.
        for(const mesh of foldedPlumage) mesh.visible=foldedBone.scale.x>.009;
        let unfurl = MathUtils.clamp((0.96 - foldedBone.scale.x) / 0.80, 0, 1);
        const source = clipStarts[action?.getClip().name];
        if(continuous){
          // Steer the long feathers separately from the shoulder coverts.
          // The same guides retain full length throughout this motion.
          const t=Number.isFinite(source)?source+action.time:-1;
          const clip=action?.getClip().name;
          if(clip==='Take-off')unfurl=MathUtils.smootherstep(t,takeoff-.081,takeoff-.038);
          else if(clip==='Braking and alighting')unfurl=1-MathUtils.smootherstep(t,touchdown+.042,touchdown+.097);
          else unfurl=MathUtils.smootherstep(1-foldedBone.scale.x,.08,.97);
        }
        for (const [weights, index] of foldedVanes) weights[index] = unfurl;
      }
      const start = clipStarts[action?.getClip().name];
      let bend = 0;
      let twist = 0;
      if (Number.isFinite(start)) {
        const sourceTime = start + action.time;
        // The three shared shaft/vane meshes cover both wings. Apply a common
        // elastic response here, leaving left/right trim to the shoulder bones.
        const turning = movement?.key === 'cruise' && Number.isFinite(movement.loadFactor);
        const support = turning ? MathUtils.clamp(movement.loadFactor - 1, -.2, .75) : 0;
        const t = sourceTime - .0013 - .00105 * support;
        const phase = MathUtils.euclideanModulo((t - takeoff) * hz, 1);
        const stroke = phase * Math.PI * 2;
        const extent = MathUtils.smoothstep(t, takeoff - 0.082, takeoff + 0.006)
          * (1 - MathUtils.smoothstep(t, touchdown + 0.012, touchdown + 0.125));
        const fold = phase <= 0.46 ? 0 : Math.sin(Math.PI * (phase - 0.46) / 0.54) ** 1.27;
        bend = 0.87 * extent * (0.84 * Math.sin(stroke - 0.38) + 0.13 * Math.sin(2 * stroke));
        twist = 0.87 * extent * (0.74 * Math.cos(stroke - 0.84) - 0.14 * fold);
        if (loadTransfer) {
          const sample = (sourceTime - loadTransfer.start) * loadTransfer.rate;
          const index = Math.floor(sample);
          const a = loadTransfer.gains[index];
          const b = loadTransfer.gains[index + 1];
          if (a && b) {
            bend *= MathUtils.lerp(a[0], b[0], sample - index);
            twist *= MathUtils.lerp(a[1], b[1], sample - index);
          }
        }
        if (turning) {
          const set = MathUtils.smootherstep(movement.elapsed, 0, .11)
            * MathUtils.smootherstep(movement.duration - movement.elapsed, 0, .14);
          const cadence = movement.strokeHz / hz - 1;
          const attack = Math.max(0, Math.sin(stroke - .22));
          bend *= 1 + set * (support * (.19 + .14 * attack) + 1.45 * cadence);
          twist *= 1 + set * (support * (.11 + .17 * fold) + .75 * cadence);
        }
      }
      for (const [weights, bendIndex, twistIndex] of surfaces) {
        weights[bendIndex] = bend;
        weights[twistIndex] = twist;
      }
      constrain();
    },
  };
}
