import {BufferAttribute, MathUtils, Quaternion, Vector3} from 'three';
import {joinTips} from './shoulder-web.js';

// The folded-wing atlas contains one chart per physical feather. Its vertical
// coordinate runs from follicle to tip, including the separate marginal barbs.
export function createShoulderRuffle(model) {
  const surfaces = [];
  for (const kind of ['scapulars', 'coverts']) {
    const mesh = model.getObjectByName('Folded_wing_|_overlapping_' + kind);
    if (!mesh?.isSkinnedMesh || mesh.geometry.morphAttributes.position?.length) continue;
    const {geometry} = mesh;
    const {position, normal, uv} = geometry.attributes;
    // Some short underfeathers reuse a colour chart on both sides. Follow
    // triangle connectivity to get each physical web's own follicle.
    const parent = new Int32Array(position.count);
    for (let i=0;i<parent.length;i++)parent[i]=i;
    function component(i) {
      while (i !== parent[i]) {
        parent[i] = parent[parent[i]];
        i = parent[i];
      }
      return i;
    }
    const topology = geometry.index.array;
    for (let i = 0; i < topology.length; i += 3) {
      const root = component(topology[i]);
      parent[component(topology[i + 1])] = root;
      parent[component(topology[i + 2])] = root;
    }
    const along = new Float32Array(position.count);
    const patches = new Map();
    const point = new Vector3();
    for (let i = 0; i < position.count; i++) {
      const x = uv.getX(i) * 18;
      const y = (1 - uv.getY(i)) * 11;
      const span = y < 4 ? 2 : 1;
      const row = Math.floor(y / span) * span;
      const tile = row * 18 + Math.floor(x / span) * span;
      const pad = 3 / (336 * span);
      const t = MathUtils.clamp(((y - row) / span - pad) / (1 - 2 * pad), 0, 1);
      along[i] = t;
      const id = component(i);
      parent[i] = id;
      let patch = patches.get(id);
      if (!patch) {
        patch = {root: new Vector3(), tip: new Vector3(), min: Infinity, max: -Infinity,
          tile, side: Math.sign(position.getZ(i))};
        patches.set(id, patch);
      }
      if (t >= patch.min && t <= patch.max) continue;
      point.fromBufferAttribute(position, i);
      if (t < patch.min) { patch.min = t; patch.root.copy(point); }
      if (t > patch.max) { patch.max = t; patch.tip.copy(point); }
    }
    // The portable rig used ribbons for both raised bands and loose ends.
    // Their straight UV seams split across the angled barb chart. Retire
    // these faces only. Keep the intact webs and original vertex order so
    // each articulated fibre can inherit its own visibility coefficients.
    const counts=new Uint16Array(position.count);
    for(let i=0;i<topology.length;i+=3)counts[parent[topology[i]]]++;
    const kept=[];
    for(let i=0;i<topology.length;i+=3){
      const j=topology[i],id=parent[j],patch=patches.get(id);
      if((counts[id]===16||counts[id]===6)&&patch.max-patch.min<.30&&patch.min>.12)continue;
      kept.push(j,topology[i+1],topology[i+2]);
    }
    geometry.userData.retiredBarbFaces=(topology.length-kept.length)/3;
    geometry.userData.joined=joinTips(geometry,patches,parent,counts,kept);
    if(geometry.userData.retiredBarbFaces||geometry.userData.joined.faces)geometry.setIndex(kept);
    // A short barb can only belong to a shaft in its own atlas tile.
    // Keep the original insertion order for ties within each tile.
    const webs = new Map();
    for (const patch of patches.values()) {
      // Last chart is the registered inner shoulder bed. Its UVs address
      // the underlying skin and carry no longitudinal feather parameter.
      if (patch.tile === 197 || patch.min > .11 || patch.max < .86) continue;
      patch.shaft = patch.tip.clone().sub(patch.root);
      const outward = new Vector3(-.1, kind === 'scapulars' ? .93 : .58, patch.side);
      patch.axis = patch.shaft.clone().cross(outward).normalize();
      patch.angle = MathUtils.degToRad((kind === 'scapulars' ? 16 : 10) + 2 * Math.sin(patch.tile * 2.3));
      patch.web = patch;
      if (!webs.has(patch.tile)) webs.set(patch.tile, []);
      webs.get(patch.tile).push(patch);
    }
    // Detached edge barbs have only a short UV interval. Carry them with
    // the nearest shaft that uses their chart and lies on their side.
    for (const patch of patches.values()) {
      if (patch.web || patch.tile === 197) continue;
      const candidates = webs.get(patch.tile);
      if (!candidates) continue;
      let bestDistance = .007 ** 2;
      for (const web of candidates) {
        if (web.side !== patch.side) continue;
        const t = MathUtils.clamp((patch.min - web.min) / (web.max - web.min), 0, 1);
        point.copy(web.root).addScaledVector(web.shaft, t);
        const d = point.distanceToSquared(patch.root);
        if (d < bestDistance) { patch.web = web; bestDistance = d; }
      }
    }
    const offsets = new Float32Array(position.count * 3);
    const normals = new Float32Array(position.count * 3);
    const rotated = new Vector3(), turn = new Quaternion();
    for (let i = 0; i < position.count; i++) {
      const chart = patches.get(parent[i]).web;
      if (!chart) continue;
      const angle = chart.angle * MathUtils.smoothstep(along[i], .06, .70);
      turn.setFromAxisAngle(chart.axis, angle);
      point.fromBufferAttribute(position, i);
      rotated.copy(point).sub(chart.root).applyQuaternion(turn)
        .add(chart.root).sub(point).toArray(offsets, i * 3);
      point.fromBufferAttribute(normal, i);
      rotated.copy(point).applyQuaternion(turn).sub(point).toArray(normals, i * 3);
    }
    geometry.morphTargetsRelative = true;
    geometry.morphAttributes.position = [new BufferAttribute(offsets, 3)];
    geometry.morphAttributes.normal = [new BufferAttribute(normals, 3)];
    mesh.updateMorphTargets();
    surfaces.push({weights: mesh.morphTargetInfluences, delay: kind === 'scapulars' ? .10 : .17});
  }
  return (time, resting, loft=1, response=1) => {
    for (const {weights, delay} of surfaces) {
      const t = time - delay;
      const lift = t > 0 && t < 1.5
        ? MathUtils.smootherstep(t, 0, .28) * (1 - MathUtils.smootherstep(t, .39, 1.5)) : 0;
      // A short recoil travels through the shoulder after its vanes have risen.
      const recoil = lift ? lift * .08 * Math.sin(32 * t) : 0;
      const base=.13*resting*loft;
      weights[0] = base+((1-base)*lift+recoil)*response;
    }
  };
}
