import {
  BufferGeometry, Color, Float32BufferAttribute, MathUtils, MeshPhysicalMaterial, PropertyBinding,
  SkinnedMesh, Uint16BufferAttribute, Uint8BufferAttribute, Vector3,
} from 'three';
import { makeBarbuleMap } from './barbule-map.js';

const COLUMNS = 145;
const ROWS = 111;
const STATIONS = [0, 0.48, 1];
const smooth = (a, b, x) => MathUtils.smoothstep(x, a, b);

function bindSurface(shell) {
  const geometry = shell.geometry;
  const uv = geometry.getAttribute('uv');
  const grid = new Int32Array(COLUMNS * ROWS).fill(-1);
  for (let i = 0; i < uv.count; i++) {
    const column = Math.round(uv.getX(i) * (COLUMNS - 1));
    const row = Math.round(uv.getY(i) * (ROWS - 1));
    grid[row * COLUMNS + column] = i;
  }
  if (grid.includes(-1)) return null;
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const bone = geometry.getAttribute('skinIndex');
  const weight = geometry.getAttribute('skinWeight');
  const morphs = geometry.morphAttributes.position ?? [];
  return { grid, position, normal, bone, weight, morphs };
}

function coordinates(surface, u, v, hit) {
  const x = (u - Math.floor(u)) * (COLUMNS - 1);
  const y = MathUtils.clamp(v, 0, 0.99999) * (ROWS - 1);
  const col = Math.floor(x);
  const row = Math.floor(y);
  const id = row * COLUMNS + col;
  const a = x - col;
  const b = y - row;
  hit.index[0] = surface.grid[id];
  hit.index[1] = surface.grid[id + 1];
  hit.index[2] = surface.grid[id + COLUMNS];
  hit.index[3] = surface.grid[id + COLUMNS + 1];
  hit.weight[0] = (1 - a) * (1 - b);
  hit.weight[1] = a * (1 - b);
  hit.weight[2] = (1 - a) * b;
  hit.weight[3] = a * b;
  return hit;
}

function interpolate(attribute, hit, result) {
  let x = 0, y = 0, z = 0;
  for (let k = 0; k < 4; k++) {
    const i = hit.index[k];
    const w = hit.weight[k];
    x += attribute.getX(i) * w;
    y += attribute.getY(i) * w;
    z += attribute.getZ(i) * w;
  }
  return result.set(x, y, z);
}

function depositSkin(surface, hit, joints, weights, resultBones, resultWeights) {
  joints.clear();
  for (let corner = 0; corner < 4; corner++) {
    const index = hit.index[corner];
    for (let axis = 0; axis < 4; axis++) {
      const w = surface.weight.getComponent(index, axis) * hit.weight[corner];
      if (w < 0.00001) continue;
      const id = surface.bone.getComponent(index, axis);
      joints.set(id, w + (joints.get(id) ?? 0));
    }
  }
  weights.length = 0;
  for (const pair of joints) weights.push(pair);
  weights.sort((a, b) => b[1] - a[1]);
  const count = Math.min(4, weights.length);
  let sum = 0;
  for (let i = 0; i < count; i++) sum += weights[i][1];
  for (let i = 0; i < 4; i++) {
    resultBones[i] = weights[i]?.[0] ?? 0;
    resultWeights[i] = (weights[i]?.[1] ?? 0) / sum;
  }
}

function featherDirection(point, normal, eyes, tangent, radial, head) {
  const side = point.z < 0 ? -1 : 1;
  const eye = eyes[side < 0 ? 0 : 1];
  const lowerFace = 1 - smooth(0.066, 0.083, point.y);
  const aroundFront = 1 - smooth(-0.93, -0.17, normal.x);
  const crossover=.0019*Math.sin(190*point.y)+.0011*Math.sin(430*point.y+.7);
  const bib=(1-smooth(-.19,.24,normal.x))*(1-smooth(.0771,.0803,point.y));
  const lateral=side+bib*(2*smooth(-.0065,.0065,point.z-crossover)-1-side);
  tangent.set(0.87, -0.19 - lowerFace * 0.49, lateral * (0.12 + 0.30 * aroundFront));
  if (head > 0.15 && eye) {
    radial.subVectors(point, eye);
    const near = 1 - smooth(0.0034, 0.0104, radial.length());
    radial.addScaledVector(normal, -radial.dot(normal)).normalize();
    tangent.addScaledVector(radial, near * 0.64);
  }
  if (point.y < 0.067) {
    tangent.lerp(radial.set(0.45, -0.84, lateral * (0.07 + 0.34 * aroundFront)), 1 - head);
  }
  return tangent.addScaledVector(normal, -normal.dot(tangent)).normalize();
}

function closeToExposedSkin(point, eyes) {
  if (point.x < -0.0324 && Math.abs(point.z) < 0.0048 && Math.abs(point.y - 0.0774) < 0.0027) return true;
  return eyes.some(eye => eye && point.distanceToSquared(eye) < 0.0000129);
}

function randomSequence() {
  let state = 408738123;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

async function contourGeometry(surface, eyes, barbules, checkpoint) {
  const random = randomSequence();
  const position = [], normal = [], uv = [], colours = [], skin = [], weight = [], indices = [];
  const morph = surface.morphs.map(() => []);
  const hit = { index: new Uint32Array(4), weight: new Float64Array(4) };
  const root = new Vector3(), up = new Vector3(), flow = new Vector3(), across = new Vector3();
  const radial = new Vector3(), station = new Vector3(), stationNormal = new Vector3(), moved = new Vector3();
  const du = new Vector3(), dv = new Vector3(), scratch = new Vector3();
  const joints = new Map(), weights = [], bindIndices = [], bindWeights = [];
  const pitch = 0.00134;

  let section=0;
  for (let row = 2; row < ROWS - 2; row += 1.48) {
    if(checkpoint&&++section%15===0)await checkpoint();
    const v = (row + 0.13 + random() * 0.74) / (ROWS - 1);
    let perimeter = 0;
    for (let i = 0; i <= 24; i++) {
      const p = interpolate(surface.position, coordinates(surface, i / 24, v, hit), scratch);
      if (i) perimeter += p.distanceTo(station);
      station.copy(p);
    }
    const count = Math.ceil(perimeter / pitch);
    for (let col = 0; col < count; col++) {
      const u = (col + random() * 0.9 + 0.08) / count;
      const vv = v + (random() - 0.5) * 0.0074;
      coordinates(surface, u, vv, hit);
      interpolate(surface.position, hit, root);
      if (closeToExposedSkin(root, eyes)) continue;
      interpolate(surface.normal, hit, up).normalize();
      const head = smooth(0.062, 0.075, root.y);
      const belly = (1 - smooth(0.029, 0.055, root.y)) * (1 - smooth(-0.15, 0.76, up.x));
      if (root.x > 0.001 && root.y > 0.058 && Math.abs(root.z) > 0.012 && random() > 0.72) continue;
      featherDirection(root, up, eyes, flow, radial, head);
      if (flow.lengthSq() < 0.5) continue;
      across.crossVectors(up, flow).normalize();
      interpolate(surface.position, coordinates(surface, u + 0.001, vv, hit), du);
      interpolate(surface.position, coordinates(surface, u - 0.001, vv, hit), scratch);
      du.sub(scratch).multiplyScalar(500);
      interpolate(surface.position, coordinates(surface, u, vv + 0.001, hit), dv);
      interpolate(surface.position, coordinates(surface, u, vv - 0.001, hit), scratch);
      dv.sub(scratch).multiplyScalar(500);
      const a = du.dot(du), b = du.dot(dv), c = dv.dot(dv);
      const determinant = a * c - b * b;
      if (determinant < 1e-9) continue;
      const outside = dot => (c * du.dot(dot) - b * dv.dot(dot)) / determinant;
      const down = dot => (a * dv.dot(dot) - b * du.dot(dot)) / determinant;
      const flowU = outside(flow), flowV = down(flow);
      const crossU = outside(across), crossV = down(across);
      const countInBundle = 3 + Math.floor(random() * (3.1 + belly));
      const swirl = (random() - 0.5) * (0.00062 + belly * 0.00025);
      const bundlePitch = 0.00036 + 0.00018 * random();
      const twice = countInBundle - 1;
      for (let branch = 0; branch < countInBundle; branch++) {
        const drift = (branch / twice - 0.5) * bundlePitch + (random() - 0.5) * 0.00012;
        const long = random();
        const length = (0.00071 + long * 0.00112 + belly * 0.00064) * (1.13 - head * 0.26);
        const crown = head * smooth(0.22, 0.81, up.y);
        const lift = (0.00011 + random() * 0.00024 + belly * 0.00030 + crown * 0.00012)
          * (long > 0.9 ? 1.59 : 1);
        const width = (0.000018 + random() * 0.000024) * (1 + 0.37 * belly);
        const tint = 0.72 + random() * 0.24;
        const jitter = (random() - 0.5) * 0.00026;
        const s0 = vv + drift * crossV + jitter * flowV;
        const u0 = u + drift * crossU + jitter * flowU;
        coordinates(surface, u0 + length * flowU + swirl * crossU, s0 + length * flowV + swirl * crossV, hit);
        interpolate(surface.position, hit, scratch);
        if (closeToExposedSkin(scratch, eyes)) continue;
        const spanU = length * flowU, spanV = length * flowV;
        if (barbules) for (const filament of [-1, 0, 1]) {
          const side = filament * (0.000045 + random() * 0.000046);
          const bias = 0.38 + random() * 0.64;
          barbules.trail(u0 + side * crossU, s0 + side * crossV, spanU * bias, spanV * bias,
            0.000065 * crossU, 0.000065 * crossV, swirl * crossU, swirl * crossV, 30 + random() * 46);
        }
        const first = position.length / 3;
        for (const t of STATIONS) {
          const swept = swirl * t * t + drift * t * 0.35;
          const cv = MathUtils.clamp(s0 + t * length * flowV + swept * crossV, 0.001, 0.999);
          const cu = u0 + t * length * flowU + swept * crossU;
          coordinates(surface, cu, cv, hit);
          interpolate(surface.position, hit, station);
          interpolate(surface.normal, hit, stationNormal).normalize();
          depositSkin(surface, hit, joints, weights, bindIndices, bindWeights);
          const loft = -0.000069 + lift * Math.sin(t * 1.76) + 0.000055 * belly * t;
          station.addScaledVector(stationNormal, loft);
          const halfWidth = width * (1 - 0.94 * t ** 1.55);
          const value = Math.round(255 * Math.min(1, tint + 0.24 * t));
          for (const edge of [-1, 1]) {
            moved.copy(station).addScaledVector(across, halfWidth * edge);
            position.push(moved.x, moved.y, moved.z);
            scratch.copy(stationNormal).addScaledVector(across, edge * (0.18 + 0.13 * t)).normalize();
            normal.push(scratch.x, scratch.y, scratch.z);
            uv.push(cu - Math.floor(cu), cv);
            colours.push(value, value, value);
            skin.push(...bindIndices);
            weight.push(...bindWeights);
          }
          for (let i = 0; i < morph.length; i++) {
            interpolate(surface.morphs[i], hit, moved);
            morph[i].push(moved.x, moved.y, moved.z, moved.x, moved.y, moved.z);
          }
        }
        for (let i = first; i < first + 2 * (STATIONS.length - 1); i += 2) indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
      }
    }
  }
  if(checkpoint)await checkpoint();
  const geometry = new BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setAttribute('color', new Uint8BufferAttribute(colours, 3, true));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(skin, 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(weight, 4));
  geometry.morphAttributes.position = morph.map(values => new Float32BufferAttribute(values, 3));
  geometry.morphTargetsRelative = true;
  geometry.computeBoundingSphere();
  return geometry;
}

/** Grow close-lying barb bundles and a short loose outline from the bind coat. */
export async function installContourFilaments(model, shell, { microrelief = false, checkpoint } = {}) {
  const surface = bindSurface(shell);
  if (!surface) return null;
  model.updateMatrixWorld(true);
  const eyes = ['R', 'L'].map(side => {
    const eye = model.getObjectByName(PropertyBinding.sanitizeNodeName(`Globe.${side}`));
    return eye && shell.worldToLocal(eye.getWorldPosition(new Vector3()));
  });
  const barbules = microrelief ? makeBarbuleMap() : null;
  const geometry = await contourGeometry(surface, eyes, barbules,checkpoint);
  const material = new MeshPhysicalMaterial({
    map: shell.material.map,
    roughness: 0.91,
    specularIntensity: 0.14,
    sheen: 0.21,
    sheenRoughness: 0.82,
    sheenColor: new Color(0xb9aa8b),
    vertexColors: true,
  });
  const mesh = new SkinnedMesh(geometry, material);
  mesh.name = 'Contour_feather_barbs_and_loose_fringes';
  mesh.position.copy(shell.position);
  mesh.quaternion.copy(shell.quaternion);
  mesh.scale.copy(shell.scale);
  mesh.frustumCulled = false;
  mesh.morphTargetDictionary = { ...shell.morphTargetDictionary };
  shell.parent.add(mesh);
  mesh.bind(shell.skeleton, shell.bindMatrix);
  return { mesh, barbules: barbules?.finish() };
}
