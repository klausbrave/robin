import {BufferAttribute, BufferGeometry, Color, MathUtils, Mesh, MeshStandardMaterial, Vector3} from 'three';
import {gripOffset} from './courtship-score.js';

const {smootherstep: ease, lerp} = MathUtils;
const rings = 121, around = 26, tau = 2 * Math.PI;
const body = new Color('#9eaf41'), belly = new Color('#c6cd62'), line = new Color('#e6df8b');
const shell = new Color('#826132'), dot = new Color('#43381c');

// The soft central span runs across the mandibles. Both ends bend under
// gravity, while the short section between the two bites keeps its shape.
export function createCaterpillar(root) {
  const geometry = new BufferGeometry();
  const pigment = new Float32Array(rings * around * 3);
  const vertices = new BufferAttribute(new Float32Array(pigment.length), 3);
  const profile = [], indices = [];
  for (let i = 0; i < rings; i++) {
    const u = i / (rings - 1), head = ease(u, .898, .927);
    const segment = 12 * u + .075 * Math.sin(11 * u);
    const groove = ((1 + Math.cos(tau * segment)) * .5) ** 3;
    const cap = Math.sqrt(Math.max(0, 1 - Math.max(0, 1 - Math.min(u, 1 - u) * 14) ** 2));
    const radius = .00129 * cap * (.83 + .17 * Math.sin(u * Math.PI)) * (1 - .13 * groove);
    const row = [];
    for (let j = 0; j < around; j++) {
      const angle = tau * j / around;
      const x = Math.cos(angle), y = Math.sin(angle);
      const streak = Math.exp(-140 * (y - .14) ** 2);
      const spiracle = Math.exp(-35 * (segment % 1 - .52) ** 2 - 85 * (y + .23) ** 2);
      const colour = body.clone().lerp(belly, ease(-y, .1, .97)).lerp(line, .84 * streak)
        .lerp(dot, .94 * spiracle).lerp(shell, head)
        .multiplyScalar((1 - .25 * groove) * (.94 + .06 * Math.sin(j * 83 + i * 47)));
      const k = i * around + j, next = i * around + (j + 1) % around;
      colour.toArray(pigment, 3 * k);
      const leg = (u > .19 && u < .67 || u > .74 && u < .9) && y < -.66 && y > -.97
        ? .00035 * Math.exp(-24 * (segment % 1 - .43) ** 2) : 0;
      row.push({x: x * (radius + leg), y: y * (radius + leg)});
      if (i) indices.push(k - around, next - around, k, next - around, next, k);
    }
    profile.push(row);
  }
  geometry.setAttribute('position', vertices);
  geometry.setAttribute('color', new BufferAttribute(pigment, 3));
  geometry.setIndex(indices);
  const mesh = new Mesh(geometry, new MeshStandardMaterial({vertexColors:true, roughness:.56}));
  mesh.name = 'Caterpillar · single folded larva';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  root.add(mesh);
  const centres = Array.from({length:rings}, () => new Vector3());
  const axis = new Vector3(), side = new Vector3(), up = new Vector3(), v = new Vector3();
  const world = new Vector3();
  const vertical = new Vector3(0, 1, 0);
  function sample(t, left, right, swallow) {
    mesh.visible = t >= 12 && swallow < 1;
    if (!mesh.visible) return null;
    const carrier = t < 18 ? right : left;
    // At 18.00 the two contact points lie on this same larva, 3.6 mm
    // apart in depth. A single change of origin preserves the whole surface.
    const centre = mesh.position.copy(root.worldToLocal(v.copy(carrier.grip)))
      .addScaledVector(gripOffset, t < 18 ? -1 : 1);
    const mouth = root.worldToLocal(v.copy(left.hinge));
    centre.lerp(mouth, .86 * swallow);
    const curl = ease(t, 16.14, 16.56) * (1 - ease(t, 16.69, 17.23));
    const swing = Math.sin((t - 14.75) * 24) * ease(t, 14.55, 14.8) * (1 - ease(t, 14.8, 15.31));
    for (let i = 0; i < rings; i++) {
      const u = 2 * i / (rings - 1) - 1;
      const long = u > 0;
      const f = Math.max(0, (Math.abs(u) - .2) / .8);
      const end = long ? curl : .28 * curl;
      const wriggle = Math.sin(8 * t + u * 5) * f;
      // Keep the tangent continuous through each grasp and curl the short,
      // free end a little further under the carrier's bill.
      const x = -gripOffset.x * 1000 * u / .2 + (long ? 2.18 : -3.62) * f * f
        + f * f * (2.4 * swing + .73 * wriggle);
      const y = f ** 1.43 * (long ? -7.2 : -5.3) + f * f * (end * 5 + .87 * wriggle);
      const z = -gripOffset.z * 1000 * u / .2 * (1 - .32 * f * f);
      centres[i].set(lerp(x, -6 * u, swallow), y * (1 - swallow), z * (1 - swallow))
        .multiplyScalar(.001 * (1 - .73 * swallow));
    }
    for (let i = 0; i < rings; i++) {
      axis.subVectors(centres[Math.min(rings - 1, i + 1)], centres[Math.max(0, i - 1)]).normalize();
      side.crossVectors(vertical, axis).normalize();
      up.crossVectors(axis, side).normalize();
      const scale = 1 - .74 * swallow;
      for (let j = 0; j < around; j++) {
        const {x,y} = profile[i][j];
        v.copy(centres[i]).addScaledVector(side, x * scale).addScaledVector(up, y * scale);
        vertices.setXYZ(i * around + j, v.x, v.y, v.z);
      }
    }
    vertices.needsUpdate = true;
    geometry.computeVertexNormals();
    return root.localToWorld(world.copy(centre));
  }
  return {sample, dispose() { mesh.removeFromParent(); geometry.dispose(); mesh.material.dispose(); }};
}
