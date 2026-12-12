import { weathering } from './bark-grain.js';
import {createUnderstory,apertureGLSL} from './understory.js';
import { woodlandTexture } from './woodland-light.js';
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { addFenceTimbers } from './fence-timber.js';
import { createEndGrainMaterial } from './end-grain.js';

// The flight and foot clips were authored around this horizontal branch axis.
export const RAIL_AXIS = new THREE.Vector3(-0.51, 0, -1).normalize();

// Prepare the two willow maps and the forest while the five rig ranges are
// arriving. The sampler and colour space must be final before initTexture.
// Decoding is optional. A late or cancelled task leaves Three's usual
// first-use upload in charge, including after a context restoration.
export async function primeHabitatTexture(renderer, texture, isDisposed) {
  const image=texture.image;
  if(image?.decode){
    try{await image.decode();}catch{return;}
  }
  if(isDisposed()||renderer.info.render.frame||renderer.getContext().isContextLost())return;
  renderer.initTexture(texture);
}

export function addHabitat(scene, renderer, assetURL, isDisposed, {willow=false}={}) {
  const loader = new THREE.TextureLoader();
  const apply = (file, done) => loader.load(
    assetURL(file),
    (texture) => {
      if (isDisposed()) texture.dispose();
      else {
        done(texture);
        if(willow)void primeHabitatTexture(renderer,texture,isDisposed);
      }
    },
    undefined,
    () => {},
  );
  scene.background = new THREE.Color('#82919b');
  const grove=createUnderstory(scene);
  let backdrop,wind=0;
  scene.onBeforeRender=(renderer,scene,camera,target)=>{
    if(!backdrop)return;
    // Exclude reflection probes and the shutter's velocity layer.
    if(target?.isSunwingPlate&&target.retainGrove)return;
    if((target&&!target.isSunwingPlate&&!target.isMacroPlate) || !camera.layers.isEnabled(0)){
      grove.uniforms.groveRadius.value=0;
      return;
    }
    grove.prepare(renderer,camera,wind);
  };
  apply('forest.jpg', (texture) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    backdrop = makeCanopyBackdrop(texture,grove);
    scene.add(backdrop);
  });

  const envLoader = new HDRLoader();
  scene.environmentIntensity = 0.65;
  envLoader.load(assetURL('forest.hdr'), (texture) => {
    if (isDisposed()) {
      texture.dispose();
      return;
    }
    texture.mapping = THREE.EquirectangularReflectionMapping;
    scene.environment = texture;
    scene.environmentRotation.y = -0.64;
    if(willow)void primeHabitatTexture(renderer,texture,isDisposed);
  }, undefined, () => {});

  const key = new THREE.DirectionalLight(0xffeed4, 2.36);
  key.position.set(-0.74, 0.93, 0.54);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  const perchShadow = { left: -0.155, right: 0.155, top: 0.15, bottom: -0.15, near: 0.25, far: 1.88 };
  const macroShadow = { left: -0.043, right: 0.043, top: 0.043, bottom: -0.043, near: 0.12, far: 0.35 };
  Object.assign(key.shadow.camera, perchShadow);
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.intensity = 0.74;
  key.shadow.normalBias = 0.00009;
  key.shadow.bias = -0.000075;
  scene.add(key, key.target);
  const fill = new THREE.HemisphereLight(0xe0edff, 0xac987f, .86);
  const rim = new THREE.DirectionalLight(0xffdd9e, 3.1);
  rim.position.set(-.63, .82, -1);
  const studyFill = new THREE.DirectionalLight(0xe4ecfb, 0);
  fill.name='Woodland sky and ground';
  key.name='Sunlight through the canopy';
  rim.name='Canopy bounce';
  studyFill.name='Inspection light';
  scene.add(fill, rim, studyFill, studyFill.target);

  // Keep the daylight direction fixed while the shadow camera follows the bird.
  // In the close-up, light skims the surface to reveal the overlapping edges.
  const daylightOffset = key.position.clone();
  const cameraDirection = new THREE.Vector3();
  const horizontal = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  let macro = false;
  function updateFeatherLight(enabled, cameraPosition, focalPoint, subjectPosition, inspectWing, light) {
    if (macro !== enabled) {
      macro = enabled;
      Object.assign(key.shadow.camera, macro ? macroShadow : perchShadow);
      key.shadow.camera.updateProjectionMatrix();
      key.shadow.normalBias = macro ? 0.00012 : 0.00009;
      key.shadow.bias = macro ? -0.00022 : -0.000075;
      fill.intensity = macro ? 0.96 : .86;
      rim.intensity = macro ? 2.05 : 3.1;
      scene.environmentIntensity = macro ? 0.59 : 0.65;
      key.color.set(macro ? 0xfff1e5 : 0xffeed4);
    }
    // Broad sun and shade pools are stationary in the same world as the
    // woodland. At the nest the birds keep their soft key through every cut.
    const x=subjectPosition.x+.68*subjectPosition.y*.63;
    const z=subjectPosition.z+.68*subjectPosition.y;
    const field=.55*Math.sin(3.87*x+Math.sin(3.4*z))+.28*Math.sin(9*x+7*z)+.17*Math.sin(27*x+12*z);
    const gap=THREE.MathUtils.smoothstep(field,-.25,.51);
    const cover=THREE.MathUtils.smoothstep(Math.hypot(x,z),.22,1.06)*(1-gap);
    key.intensity=(macro?2.66:2.10)*(1-.32*cover)*(light?light.power/100:1);
    rim.intensity=macro?2.05:3.67*(1-.56*cover);
    if (macro) {
      cameraDirection.subVectors(cameraPosition, focalPoint).normalize();
      horizontal.crossVectors(cameraDirection, up).normalize();
      key.target.position.copy(focalPoint);
      key.position.copy(cameraDirection).multiplyScalar(0.57).addScaledVector(horizontal, 0.76)
        .addScaledVector(up, 0.48).setLength(0.235).add(focalPoint);
    } else {
      key.target.position.copy(subjectPosition).addScaledVector(up, 0.047);
      key.position.copy(key.target.position).add(daylightOffset);
    }
    if (light?.angle) key.position.sub(key.target.position)
      .applyAxisAngle(up, THREE.MathUtils.degToRad(light.angle)).add(key.target.position);
    if (inspectWing) {
      const below = -cameraDirection.subVectors(cameraPosition, focalPoint).normalize().y;
      studyFill.intensity = 0.52 + 1.13 * THREE.MathUtils.smoothstep(below, 0, 0.45);
      studyFill.target.position.copy(focalPoint);
      studyFill.position.copy(cameraPosition).addScaledVector(up, 0.075);
    } else {
      studyFill.intensity = 0;
    }
  }

  const fence = new THREE.Group();
  fence.name = 'Weathered split-rail fence';
  // Local positive X runs along the upper rail.
  fence.rotation.y = Math.atan2(-RAIL_AXIS.z, RAIL_AXIS.x);
  scene.add(fence);
  const wood = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#9c9a8e'),
    roughness: 0.87,
    metalness: 0,
    normalScale: new THREE.Vector2(0.65, 0.65),
  });
  // A continuous willow has no cut ends. Only construct the fence and
  // request its twelve end-grain maps when a shot actually uses them.
  const materials=[wood];
  weathering(wood);
  if(willow){
    const rail=new THREE.Mesh(new THREE.BufferGeometry(),[wood]);
    rail.name='Fence | split grip rail';
    rail.castShadow=rail.receiveShadow=true;
    fence.add(rail);
  }else{
    const woodShadow=wood.clone();
    woodShadow.color.set('#8d8977');
    const postWood=woodShadow.clone();
    weathering(woodShadow);
    weathering(postWood,true);
    const cuts=[0,1,2,3].map(variant=>createEndGrainMaterial(renderer,variant));
    cuts[0].vertexColors=true;
    materials.push(woodShadow,postWood);
    addFenceTimbers(fence,wood,woodShadow,cuts,postWood);
  }
  apply('bark.webp', (texture) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = Math.min(12, renderer.capabilities.getMaxAnisotropy());
    for(const m of materials){m.map=texture;m.needsUpdate=true;}
  });
  apply('bark-normal.webp', (texture) => {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = Math.min(12, renderer.capabilities.getMaxAnisotropy());
    for(const m of materials){m.normalMap=texture;m.needsUpdate=true;}
  });

  return { key, fence, updateFeatherLight, groveStats:grove.stats,
    solar:grove.solar,setWind(seconds){wind=seconds;},disposeBackdrop: () => {
    grove.dispose();
    backdrop?.material.uniforms.panorama.value.dispose();
    backdrop?.material.uniforms.canopy.value.dispose();
  }};
}

function makeCanopyBackdrop(texture,grove) {
  const material = new THREE.ShaderMaterial({
    toneMapped: false,
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { ...grove.uniforms, panorama: { value: texture }, canopy: {value:woodlandTexture()} },
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      ${apertureGLSL}
      uniform sampler2D panorama, canopy;
      varying vec3 ray;
      float canopyHash(vec3 p) {
        p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
      }
      float canopyNoise(vec3 p) {
        vec3 n=floor(p), f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(mix(canopyHash(n),canopyHash(n+vec3(1,0,0)),f.x),
                       mix(canopyHash(n+vec3(0,1,0)),canopyHash(n+vec3(1,1,0)),f.x),f.y),
                   mix(mix(canopyHash(n+vec3(0,0,1)),canopyHash(n+vec3(1,0,1)),f.x),
                       mix(canopyHash(n+vec3(0,1,1)),canopyHash(n+vec3(1,1,1)),f.x),f.y),f.z);
      }
      void main() {
        vec3 d = normalize(ray);
        vec2 uv = vec2(atan(d.z, d.x) * .159154943 + .61, asin(clamp(d.y, -1., 1.)) * .318309886 + .46);
        vec2 at = vec2(fract(uv.x), clamp(uv.y, .05, .95));
        // The supplied panorama was photographed through an out-of-focus
        // lens. Keep the tonal structure of the trees and bright sky holes.
        vec3 forest = textureLod(panorama, at, 1.55).rgb;
        vec3 veil = textureLod(panorama, at, 3.4).rgb;
        float light = dot(forest,vec3(.2126,.7152,.0722));
        float sun = smoothstep(.065,.44,light);
        float shade = canopyNoise(d*3.2+vec3(.23,2.51,.7));
        vec3 leaves = mix(vec3(.31,.58,.46),vec3(.82,.92,.36),shade);
        vec3 distant = (.73*forest+.27*veil)*mix(leaves,vec3(.93,.98,.96),sun)
                     + vec3(.014,.026,.020) + vec3(.020,.025,.009)*shade;
        distant = mix(distant, vec3(.28,.38,.40), .045+.085*shade);
        // The first layer follows the twenty-metre sky. The second is on
        // a nearer cylinder, so a lateral flight reveals a moving understory.
        vec3 origin = cameraPosition/9.4;
        vec3 dir = normalize(d - cameraPosition/20.);
        float p = dot(origin,dir);
        vec3 v = normalize(origin+dir*(sqrt(max(.001,1.-dot(origin,origin)+p*p))-p));
        vec2 uv2 = vec2(atan(v.z,v.x)*.159154943+.388,asin(clamp(v.y,-1.,1.))*.318309886+.495);
        vec3 foliage = textureLod(canopy,uv2,1.05).rgb;
        vec3 distantLight = mix(distant,vec3(.36,.30,.15),.36);
        vec3 background = foliage*(.80+.5*distantLight)+.18*distantLight;
        background=throughLeaves(background*vec3(.93,1.055,.97));
        gl_FragColor = vec4(background, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(20, 42, 28), material);
  sphere.name = 'Defocused woodland';
  sphere.renderOrder = -3;
  return sphere;
}
