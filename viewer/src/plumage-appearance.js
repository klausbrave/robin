import { ShaderChunk, Vector3 } from 'three';
import { finishCheekPlumage } from './cheek-plumage.js';
import { finishShoulderPlumage } from './shoulder-plumage.js';
import { installContourFilaments } from './contour-filaments.js';

const SUPPORT_CELL = 0.0018;
const MINIMUM_RELIEF = 0.000055;

function cellKey(x, y, z) {
  return (x * 512 + y) * 512 + z;
}

function contourSupport(geometry) {
  const positions = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  const cells = new Map();
  const point = new Vector3();
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i);
    const key = cellKey(Math.floor(point.x / SUPPORT_CELL), Math.floor(point.y / SUPPORT_CELL), Math.floor(point.z / SUPPORT_CELL));
    let indices = cells.get(key);
    if (!indices) cells.set(key, indices = []);
    indices.push(i);
  }
  return { cells, positions, normals, neighbours:new Map() };
}

function nearestContour(point, support, sample) {
  const x = Math.floor(point.x / SUPPORT_CELL);
  const y = Math.floor(point.y / SUPPORT_CELL);
  const z = Math.floor(point.z / SUPPORT_CELL);
  // Thousands of adjacent roots fall into the same spatial cell. Keep the
  // candidate order identical so an equidistant pair always resolves the
  // same way as the exhaustive 27-cell search.
  const key=cellKey(x,y,z);
  let neighbours=support.neighbours.get(key);
  if(!neighbours){
    neighbours=[];
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(let dz=-1;dz<=1;dz++){
      const ids=support.cells.get(cellKey(x+dx,y+dy,z+dz));
      if(ids)for(const i of ids)neighbours.push(i);
    }
    support.neighbours.set(key,neighbours);
  }
  let minimum=Infinity,nearest=-1;
  for(const i of neighbours){
    const d=sample.fromBufferAttribute(support.positions,i).distanceToSquared(point);
    if(d<minimum){minimum=d;nearest=i;}
  }
  return nearest;
}

function settleContour(mesh, support, relief, smoothing) {
  const positions = mesh.geometry.getAttribute('position');
  const normals = mesh.geometry.getAttribute('normal');
  const point = new Vector3();
  const sample = new Vector3();
  const normal = new Vector3();
  const shellNormal = new Vector3();
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i);
    const nearest = nearestContour(point, support, sample);
    if (nearest < 0) continue;
    sample.fromBufferAttribute(support.positions, nearest);
    shellNormal.fromBufferAttribute(support.normals, nearest).normalize();
    const height = sample.sub(point).dot(shellNormal) * -1;
    const excess = Math.max(0, height - MINIMUM_RELIEF);
    point.addScaledVector(shellNormal, -excess * (1 - relief));
    normal.fromBufferAttribute(normals, i).lerp(shellNormal, smoothing).normalize();
    positions.setXYZ(i, point.x, point.y, point.z);
    normals.setXYZ(i, normal.x, normal.y, normal.z);
  }
  positions.needsUpdate = true;
  normals.needsUpdate = true;
  // Derive the vane tangent frame from the corrected normals and the atlas.
  mesh.geometry.deleteAttribute('tangent');
  mesh.geometry.computeBoundingSphere();
}

function featherFinish(mesh, { pigment, normal, roughness, reflection }) {
  const material = mesh.material.clone();
  if (pigment) {
    const [r, g, b] = pigment;
    material.color.r *= r;
    material.color.g *= g;
    material.color.b *= b;
  }
  if (normal) material.normalScale.multiplyScalar(normal);
  if (roughness) material.roughness = roughness;
  if (material.isMeshPhysicalMaterial) material.specularIntensity *= reflection ?? 0.56;
  mesh.material = material;
}

function contourPigment(mesh, mipBias, details, shell = false, portrait = false) {
  const material = mesh.material.clone();
  if (portrait && material.isMeshPhysicalMaterial) {
    // Broad grazing-angle reflection from the closely laid outer barb layer.
    material.sheen = 0.60;
    material.sheenRoughness = 0.52;
    material.sheenColor.setRGB(0.55, 0.60, 0.65);
  }
  material.onBeforeCompile = (shader) => {
    if (details) {
      shader.uniforms.barbs = { value: details };
      shader.fragmentShader = 'uniform sampler2D barbs;\n' + shader.fragmentShader;
    }
    // Finish the registered pigment independently of the former scanned barb shadows.
    const map = ShaderChunk.map_fragment.replace(
      'texture2D( map, vMapUv )', `texture2D( map, vMapUv, ${mipBias.toFixed(2)} )`,
    ).replace('diffuseColor *= sampledDiffuseColor;', `
      ${portrait ? '' : `vec3 original = sampledDiffuseColor.rgb;
      float carotenoid = smoothstep(.038, .14, original.r - original.g)
        * smoothstep(.066, .21, original.r - original.b);
      float head = 1.0 - smoothstep(.21, .43, vMapUv.y);
      float tone = dot(original, vec3(.2126,.7152,.0722));
      vec3 neutral = mix(original, vec3(tone), .17 + .12 * head)
        * mix(vec3(.94,1.02,1.10), vec3(.84,1.04,1.23), head);
      sampledDiffuseColor.rgb = mix(neutral, original, carotenoid);`}
      ${details ? `float barbule = texture2D(barbs, vMapUv).r - .5;
        sampledDiffuseColor.rgb *= 1.0 + ${portrait ? ".10" : ".31"} * barbule;` : ''}
      diffuseColor *= sampledDiffuseColor;
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', map);
    if (shell || details) {
      const ventral = `
        float tract = (1.0 - smoothstep(.15, .29, abs(vNormalMapUv.x - .5)))
          * smoothstep(.24, .36, vNormalMapUv.y);
        float cranial = 1.0 - smoothstep(.25, .43, vNormalMapUv.y);
        mapN.xy *= normalScale * ${portrait ? ".76" : "mix(.52, .26, max(tract, cranial))"};
      `;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `${shell ? ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', ventral) : ShaderChunk.normal_fragment_maps}
        #ifdef USE_MAP
          ${details ? `vec3 featherX = dFdx(-vViewPosition);
            vec3 featherY = dFdy(-vViewPosition);
            vec3 featherA = cross(featherY, normal);
            vec3 featherB = cross(normal, featherX);
            float featherDet = dot(featherX, featherA) * faceDirection;
            float featherRelief = ${portrait ? ".000009" : ".000027"} * barbule;
            vec3 featherGradient = sign(featherDet) * (dFdx(featherRelief) * featherA + dFdy(featherRelief) * featherB);
            normal = normalize(max(abs(featherDet), 1.e-12) * normal - featherGradient);` : ''}
        #endif
        `,
      );
    }
  };
  material.customProgramCacheKey = () => `robin-contour-pigment-${mipBias}-${Boolean(details)}-${shell}-${portrait}`;
  mesh.material = material;
}

/** Seat the contour feathers against the body and preserve tract-specific scattering. */
export async function refinePlumageAppearance(model,cheeks,checkpoint) {
  // The woodland probe contains the broad sky and canopy seen in the
  // cornea. The two studio directionals have no angular extent; let them
  // contribute a small glint across the continuous wet optical surface.
  const cornea = new Set();
  model.traverse(part => {
    const material = part.material;
    if (!/^Eye \| (brown iris stroma|pupil aperture|dark peripheral globe)$/.test(material?.name) || cornea.has(material)) return;
    cornea.add(material);
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `
        #include <lights_fragment_end>
        reflectedLight.directSpecular *= .24;
        #ifdef USE_CLEARCOAT
          clearcoatSpecularDirect *= .24;
        #endif
      `);
    };
    material.customProgramCacheKey = () => 'robin-daylight-cornea';
  });
  const shell = model.getObjectByName('Continuous_contour_surface');
  const portrait = Boolean(model.userData.portraitPlumage);
  const vanes = model.getObjectByName('Ventral_contour_|_overlapping_vanes');
  const face = model.children.flatMap(node => node.children).find(node => node.name.startsWith('Facial_plumage'))
    ?? model.getObjectByName('Facial_plumage_|_crown,_cheek_and_lores');
  const fringes = model.getObjectByName('Ventral_contour_|_barbs_and_loose_fringes');
  if (shell && vanes && fringes) {
    const support = contourSupport(shell.geometry);
    settleContour(vanes, support, 0.21, 0.76);
    if(checkpoint)await checkpoint();
    if (face) {
      settleContour(face, support, 0.20, 0.73);
      const colours = face.geometry.getAttribute('color');
      if (colours) {
        for (let i = 0; i < colours.count; i++) {
          const tint = 0.72 + 0.28 * colours.getX(i);
          colours.setXYZ(i, tint, tint, tint);
        }
        colours.needsUpdate = true;
      }
    }
    settleContour(fringes, support, 0.81, 0.42);
    if(checkpoint)await checkpoint();

    featherFinish(vanes, { normal: 0.58, roughness: 0.88, reflection: 0.70 });
    featherFinish(fringes, { roughness: 0.88, reflection: 0.56 });
    const coat = await installContourFilaments(model, shell, { microrelief: !portrait, checkpoint });
    contourPigment(shell, portrait ? 0.24 : 1.35, coat?.barbules, true, portrait);
    contourPigment(vanes, portrait ? 0.16 : 1.12, coat?.barbules, false, portrait);
    if (face) contourPigment(face, portrait ? 0.16 : 1.06, coat?.barbules, false, portrait);
    if (coat) contourPigment(coat.mesh, portrait ? 0.36 : 1.30, undefined, false, portrait);
  }

  model.traverse((mesh) => {
    if (!mesh.isSkinnedMesh || !mesh.material?.isMeshStandardMaterial) return;
    const { name } = mesh.material;
    if (name === 'Remiges | individual adult vane pigment') {
      featherFinish(mesh, { pigment: [0.66, 0.68, 0.57], normal: 0.86, roughness: 0.83 });
    } else if (name === 'Primary median coverts | warm roots and soft tips') {
      featherFinish(mesh, { pigment: [0.66, 0.70, 0.61], normal: 0.76, roughness: 0.84 });
    } else if (name === 'Upperwing and rectrices | registered keratin' && mesh.name !== 'Rectrices') {
      featherFinish(mesh, { pigment: [0.65, 0.69, 0.60], normal: 0.72, roughness: 0.81 });
    } else if (name === 'Folded wing | registered individual feather pigment') {
      featherFinish(mesh, { pigment: [0.84, 0.89, 0.82], normal: 0.81, roughness: 0.81 });
    } else if (name === 'Flight feather shafts | registered keratin') {
      featherFinish(mesh, { pigment: [0.72, 0.73, 0.66], roughness: 0.82 });
    }
  });

  // At macro magnification, the pigment photographed beneath the feathers
  // contains a second set of barbs with a different orientation. As their
  // image texels become visible, blend to the same low-pass pigment used by
  // the physical vanes. This retains the colour boundary at the brow.
  let tractPigment;
  model.traverse(mesh=>{
    if(mesh.material?.name==='Contour relief | keratin vanes') tractPigment=mesh.material.map;
  });
  if(!tractPigment)return;
  const undercoat=/^(Continuous_contour_surface|Contour_feather_barbs|Facial_plumage|Ventral_contour|Orbital_coverts)/;
  const adjusted=new Set();
  model.traverse(mesh=>{
    const mat=mesh.material;
    if(!undercoat.test(mesh.name) || !mat?.map || mat.map===tractPigment || adjusted.has(mat))return;
    adjusted.add(mat);
    const prepare=mat.onBeforeCompile.bind(mat);
    const priorKey=mat.customProgramCacheKey();
    mat.onBeforeCompile=(shader,renderer)=>{
      prepare(shader,renderer);
      shader.uniforms.tractPigment={value:tractPigment};
      shader.fragmentShader='uniform sampler2D tractPigment;\n'+shader.fragmentShader
        .replace('#include <map_fragment>', ShaderChunk.map_fragment)
        .replace('diffuseColor *= sampledDiffuseColor;', `
          vec2 atlasSize = vec2(textureSize(map,0));
          float footprint = max(length(dFdx(vMapUv)*atlasSize),length(dFdy(vMapUv)*atlasSize));
          float blend = .82 * (1.0 - smoothstep(1.8,10.0,footprint));
          sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb,texture2D(tractPigment,vMapUv).rgb,blend);
          diffuseColor *= sampledDiffuseColor;`);
    };
    mat.customProgramCacheKey=()=>priorKey+'-filtered-undercoat';
    mat.needsUpdate=true;
  });
  finishShoulderPlumage(model);
  finishCheekPlumage(model,cheeks);
}
