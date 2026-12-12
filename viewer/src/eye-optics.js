import {
  Color, CubeCamera, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, MathUtils,
  Matrix3, Vector3, WebGLCubeRenderTarget,
} from 'three';
import {reflectedWoodland} from './understory.js';
import {makeReflectedGrove} from './eye-grove.js';
import {featherSocket} from './orbital-fringe.js';
import {shadeLids, pupilRadiusMM, corneaUniforms, refractedIris, tearFilm} from './eye-surfaces.js';

// Preserve the bind axes of each layer separately. Horizontal points towards
// the ear, vertical towards the crown and the final axis out of the socket.
function anchorFrame(node, basis) {
  const bind = new Matrix3().setFromMatrix4(node.matrixWorld).invert().multiply(basis);
  const frame = new Matrix3();
  return {
    value: frame,
    update() {
      node.updateWorldMatrix(true,false);
      frame.setFromMatrix4(node.matrixWorld).multiply(bind);
    },
  };
}

export function createEyeOptics(model, renderer, scene, globes, size=256) {
  const eyes = Object.entries(globes).filter(([,bone])=>bone).map(([side,bone])=>({
    side, bone, center:bone.getWorldPosition(new Vector3()), axis:new Vector3(),
    tangent:new Vector3(), up:new Vector3(), surfaces:[],
  }));
  if (!eyes.length) return;
  const point = new Vector3();
  let plumagePigment;
  shadeLids(model);
  model.traverse(mesh=>{
    if (mesh.material?.name==='Contour relief | keratin vanes') plumagePigment=mesh.material.map;
  });
  model.traverse(mesh=>{
    if (!mesh.isSkinnedMesh) return;
    const name = mesh.material?.name ?? '';
    if (name.startsWith('Periocular coverts | palpebral fold')) {
      const eye = eyes.find(e=>name.endsWith('.'+e.side));
      if (eye) eye.fringe=featherSocket(mesh,eye.bone,plumagePigment);
    }
    if (!/^Eye \| (brown iris stroma|pupil aperture|dark peripheral globe)$/.test(name)) return;
    mesh.getVertexPosition(0,point);
    mesh.localToWorld(point);
    const closest=eyes.reduce((a,b)=>point.distanceToSquared(a.center)<point.distanceToSquared(b.center)?a:b);
    closest.surfaces.push(mesh);
  });

  // A separate probe is taken only on the camera-facing side. Retain
  // more than one reflected sample per eyelid pixel in the film close-up.
  const closeSize=size>=512||!globalThis.matchMedia?.('(pointer:coarse)')?.matches?1024:640;
  const probeSize=size>=512?1024:(renderer.getPixelRatio?.()??1)>1.7?256:384;
  const cube = new WebGLCubeRenderTarget(probeSize,{
    type:HalfFloatType, generateMipmaps:true, minFilter:LinearMipmapLinearFilter, magFilter:LinearFilter,
  });
  const probe = new CubeCamera(.003,32,cube);
  const probeAt = new Vector3(Infinity,Infinity,Infinity);
  const key = scene.children.find(light=>light.isDirectionalLight && light.castShadow);
  const rim = scene.children.find(light=>light.isDirectionalLight && !light.castShadow && light.intensity>0);
  const daylightDirection = new Vector3(-.71,.69,.17).normalize();
  const rimDirection = new Vector3();
  const daylightStrength = {value:1};
  const rimStrength = {value:0};
  const skylight = {value:null}, skylightWeight = {value:0};
  const keyColour = {value:key?.color ?? new Color(0xffeed4)};
  const rimColour = {value:rim?.color ?? new Color(0xffdd9e)};
  let woodland,grove;
  let previousEnvironment, previousTime, captures=0;

  for (const eye of eyes) {
    const iris = eye.surfaces.find(s=>s.material.map);
    const pupil = eye.surfaces.find(s=>s.material.name.endsWith('aperture'));
    const membrane = model.getObjectByName('Nictitating'+eye.side);
    // Older rigs keep their original GLB materials if a layer is missing.
    if (!iris || !pupil || !membrane || !eye.fringe?.rim) continue;
    membrane.updateWorldMatrix(true,false);
    const normal = new Vector3(0,1,0).transformDirection(eye.bone.matrixWorld);
    const horizontal = new Vector3(1,0,0).transformDirection(model.matrixWorld);
    horizontal.addScaledVector(normal,-normal.dot(horizontal)).normalize();
    const up = new Vector3(0,1,0).transformDirection(model.matrixWorld);
    up.addScaledVector(normal,-normal.dot(up)).addScaledVector(horizontal,-horizontal.dot(up)).normalize();
    const basis = new Matrix3().set(
      horizontal.x,up.x,normal.x, horizontal.y,up.y,normal.y, horizontal.z,up.z,normal.z,
    );
    eye.socket = anchorFrame(eye.bone.parent,basis);
    eye.veil = anchorFrame(membrane,basis);
    eye.localTangent = horizontal.transformDirection(eye.bone.matrixWorld.clone().invert());
    eye.strength = {value:0};
    eye.pupil = {value:1.35};
    const pigment = iris.material.map, mat = pupil.material.clone();
    mat.name = 'Cornea and recessed iris · '+eye.bone.name;
    mat.color.setRGB(1,1,1);
    mat.clearcoat = 0;
    mat.roughness = .12;
    mat.specularIntensity = .35;
    eye.material=mat;
    mat.customProgramCacheKey = ()=>'robin-corneal-refraction-4';
    mat.onBeforeCompile = shader=>{
      Object.assign(shader.uniforms,{
        corneaHabitat:{value:cube.texture}, irisPigment:{value:pigment}, eyeCenter:{value:eye.center},
        irisAxis:{value:eye.axis}, irisTangent:{value:eye.tangent}, irisUp:{value:eye.up},
        probeWeight:eye.strength, pupilRadius:eye.pupil, lidContour:{value:eye.fringe.rim},
        socketFrame:eye.socket, veilFrame:eye.veil, daylightDirection:{value:daylightDirection}, daylightStrength,
        rimDirection:{value:rimDirection}, rimStrength, keyColour, rimColour, skylight, skylightWeight,
      });
      shader.vertexShader='varying vec3 eyeWorldPoint;\n'+shader.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\neyeWorldPoint=(modelMatrix*vec4(transformed,1.0)).xyz;');
      shader.fragmentShader = corneaUniforms+shader.fragmentShader
        .replace('#include <map_fragment>',refractedIris)
        .replace('#include <opaque_fragment>',tearFilm);
    };
    for (const surface of eye.surfaces) surface.material = mat;
  }

  function update(camera, time=0) {
    let closest=Infinity, nearest;
    camera.updateMatrixWorld();
    // The habitat may finish loading after this bird. Borrow its texture,
    // including subsequent changes, without a second download or probe.
    if (!woodland?.parent) woodland=scene.getObjectByName('Defocused woodland');
    skylight.value=woodland?.material?.uniforms?.canopy?.value ?? null;
    skylightWeight.value=skylight.value ? 1 : 0;
    const dt = previousTime === undefined ? -1 : time-previousTime;
    previousTime = time;
    if (key) {
      key.getWorldPosition(daylightDirection).sub(key.target.getWorldPosition(point)).normalize();
      daylightStrength.value = key.visible ? MathUtils.clamp(key.intensity/2.4,0,2.5) : 0;
    }
    if (rim) {
      rim.getWorldPosition(rimDirection).sub(rim.target.getWorldPosition(point)).normalize();
      rimStrength.value = rim.visible ? MathUtils.clamp(rim.intensity/2.4,0,2.5) : 0;
    }
    for (const eye of eyes) {
      if (!eye.socket) continue;
      eye.bone.getWorldPosition(eye.center);
      eye.axis.set(0,1,0).transformDirection(eye.bone.matrixWorld);
      eye.tangent.copy(eye.localTangent).transformDirection(eye.bone.matrixWorld);
      eye.up.crossVectors(eye.axis,eye.tangent).normalize();
      eye.socket.update();
      eye.veil.update();
      const sky = scene.environmentIntensity * (.44 + .32*eye.axis.y);
      const sun = daylightStrength.value * Math.max(0,eye.axis.dot(daylightDirection));
      const fill = rimStrength.value * Math.max(0,eye.axis.dot(rimDirection));
      eye.pupil.value = pupilRadiusMM(eye.pupil.value,sky+.79*sun+.56*fill,dt);
      const d = eye.center.distanceTo(camera.position);
      if (eye.fringe.tips) eye.fringe.tips.visible=d<.071;
      point.copy(eye.center).project(camera);
      if (d<closest && Math.abs(point.x)<1.16 && Math.abs(point.y)<1.16 && Math.abs(point.z)<=1) {
        closest=d;
        nearest=eye;
      }
      eye.strength.value = scene.environment ? 1-MathUtils.smoothstep(d,.095,.15) : 0;
    }
    if (!nearest || closest>.15 || !scene.environment) return;
    if(size<512){
      const side=cube.width;
      const next=closest<.032?closeSize:closest>.076?probeSize:side;
      if(next!==side){
        cube.setSize(next,next);
        previousEnvironment=undefined;
      }
    }
    if (previousEnvironment===scene.environment && probeAt.distanceToSquared(nearest.center)<.005**2) return;
    const backdrop=woodland, bg=scene.background, rotation=scene.backgroundRotation.clone();
    const visible=model.visible, auto=renderer.shadowMap.autoUpdate, showBackdrop=backdrop?.visible;
    // Resolve the same trees unblurred at the eye. Include the real fence
    // in the close probe and reuse the filtered environment further away.
    const canopy=reflectedWoodland(scene);
    grove??=makeReflectedGrove();
    try {
      scene.add(grove.tree);
      if(canopy)scene.add(canopy);
      model.visible=false;
      if (backdrop) backdrop.visible=false;
      renderer.shadowMap.autoUpdate=false;
      scene.background=scene.environment;
      scene.backgroundRotation.copy(scene.environmentRotation);
      probe.position.copy(nearest.center);
      probe.update(renderer,scene);
      probeAt.copy(nearest.center);
      previousEnvironment=scene.environment;
      captures++;
    } finally {
      canopy?.removeFromParent();
      grove.tree.removeFromParent();
      scene.background=bg;
      scene.backgroundRotation.copy(rotation);
      model.visible=visible;
      if (backdrop) backdrop.visible=showBackdrop;
      renderer.shadowMap.autoUpdate=auto;
    }
  }
  return {
    update,
    // The centre can be unchanged even though the previous cube was lost.
    invalidate() { previousEnvironment=undefined;probeAt.set(Infinity,Infinity,Infinity); },
    dispose() {
      cube.dispose();grove?.dispose();
      for (const eye of eyes) {
        eye.fringe?.rim?.dispose();
        eye.material?.dispose();
      }
    },
    get captures() { return captures; },
  };
}
