import { MathUtils, Quaternion, Vector3 } from 'three';

// The exported rig represents hand and forearm sweep through the moving roots
// of primaries, secondaries, alulae and a three-row lattice of coverts per wing.
// Sample both sides of the recovery stroke at equal extension. This preserves
// those registrations while averaging out some of the tips' inertial flex.
export function createGlideWings(bird) {
  const timing = bird.userData.wingTiming;
  const transforms = [], morphs = [], torso = [];
  const vector = new Vector3(), rotation = new Quaternion(), tailOffset = new Quaternion();
  let clip, active = false;

  function register(source) {
    clip = source;
    transforms.length = morphs.length = torso.length = 0;
    const hz = timing?.hz ?? 14.65;
    const origin = timing?.takeoff ?? 3.675;
    const start = timing?.clipStarts?.[clip.name] ?? 472 / 120;
    const cycleStart = origin + Math.ceil((start - origin) * hz) / hz - start;
    const t = phase => cycleStart + phase / hz;
    for (const track of clip.tracks) {
      const [name, property] = track.name.split('.');
      const node = bird.getObjectByName(name);
      if (!node) continue;
      const sample = track.createInterpolant();
      if ((name === 'Thorax' || name === 'Head') && property === 'quaternion') {
        // The cruise bake has a small thoracic stroke pitch and a cervical
        // counter-pitch. Retain their mean flight attitude during a glide.
        const raised = new Quaternion().fromArray(sample.evaluate(t(0)));
        const lowered = new Quaternion().fromArray(sample.evaluate(t(.46)));
        torso.push({bone:node, steady:raised.slerp(lowered,.5)});
        continue;
      }
      if (property === 'morphTargetInfluences') {
        const targets = node.morphTargetDictionary ?? {};
        for (const [key, slot] of Object.entries(targets)) {
          if (!/^(Flight feather (bend|twist)|Deployed (open-wing contours|covert clearance)|Wing root opens and releases)$/.test(key)) continue;
          const average = (a, b) => .5 * (sample.evaluate(t(a))[slot] + sample.evaluate(t(b))[slot]);
          let tight = average(.60,.86), loose = average(.54,.92);
          // A loaded vane bows slightly and washes out towards the tip during
          // a hold. The alternating bend/twist authored for flapping drops out.
          if (key === 'Flight feather bend') { tight = .045; loose = .13; }
          if (key === 'Flight feather twist') { tight = -.06; loose = -.14; }
          morphs.push({ weights:node.morphTargetInfluences, slot, tight, loose, original:0 });
        }
        continue;
      }
      const tail = name === 'Tail' && property === 'quaternion';
      const wingControl = /^(Wing|[PS]\d{2}|Alula|Covert_mantle_\d+\d)[LR]$/.test(name);
      if (!wingControl && !tail) continue;
      if (property !== 'position' && property !== 'quaternion' && property !== 'scale') continue;
      const value = node[property], quaternion = property === 'quaternion';
      const at = phase => value.clone().fromArray(sample.evaluate(t(phase)));
      function mean(a,b) {
        const first = at(a), second = at(b);
        return quaternion ? first.slerp(second,.5) : first.lerp(second,.5);
      }
      // Elevation at the shoulder is controlled independently from wrist
      // retraction. Both wings remain slightly raised above the back.
      const shoulder = /^Wing[LR]$/.test(name);
      const tight = shoulder ? at(.274) : mean(.60,.86);
      const loose = shoulder ? at(.230) : mean(.54,.92);
      transforms.push({value, original:value.clone(), tight, loose, quaternion,
        side:tail ? 0 : name.endsWith('L') ? 1 : -1, tailSource:tail ? sample : null});
    }
  }

  return {
    settleTorso(action, weight, overlays) {
      if (!(weight > 0) || action?.getClip().name !== 'Wingbeats in place') return;
      if (clip !== action.getClip()) register(action.getClip());
      for (const {bone, steady} of torso) {
        if (!overlays.has(bone)) overlays.set(bone,bone.quaternion.clone());
        bone.quaternion.slerp(steady,weight);
      }
    },
    restore() {
      if (!active) return;
      for (const b of transforms) b.value.copy(b.original);
      for (const m of morphs) m.weights[m.slot] = m.original;
      active = false;
    },
    update(action, weight, progress, bank) {
      if (!(weight > 0) || action?.getClip().name !== 'Wingbeats in place') return;
      if (clip !== action.getClip()) register(action.getClip());
      active = true;
      const spread = .26 + .28 * Math.sin(Math.PI * MathUtils.clamp(progress,0,1));
      const differential = .29 * MathUtils.clamp(bank/.58,-1,1);
      for (const b of transforms) {
        b.original.copy(b.value);
        const trim = MathUtils.clamp(spread - differential*b.side,0,1);
        if (b.quaternion) {
          rotation.slerpQuaternions(b.tight,b.loose,trim);
          if (b.tailSource) {
            // Preserve the balance correction already applied by the trunk
            // solver while taking the wingbeat oscillation out of the tail.
            tailOffset.fromArray(b.tailSource.evaluate(action.time)).invert().multiply(b.value);
            rotation.multiply(tailOffset);
          }
          b.value.slerp(rotation,weight);
        } else {
          b.value.lerp(vector.lerpVectors(b.tight,b.loose,trim),weight);
        }
      }
      for (const m of morphs) {
        m.original = m.weights[m.slot];
        m.weights[m.slot] = MathUtils.lerp(m.original,MathUtils.lerp(m.tight,m.loose,spread),weight);
      }
    },
  };
}
