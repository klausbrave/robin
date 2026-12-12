import {createCheekTextures} from './cheek-plumage.js';
import { createMacroLens } from './macro-lens.js';
import { createClearance } from './camera-clearance.js';
import { loadFieldModel } from './model-delivery.js';
import {makeBank} from './live-bank.js';
import { createLiveSun } from './live-sun.js';
import { solarTable } from './solar-table.js';
import { finishBill } from './bill-finish.js';
import { articulateOralFolds } from './courtship-mouth.js';
import { addBarkGrowth } from './bark-growth.js';
import {toeOcclusion} from './foot-shadow.js';
import {finishLegs} from './leg-finish.js';
import {courtshipFactory} from './courtship-stage.js';
import {lightFeathers,trailCamera} from './woodland-light.js';
import { createFlightCircuit, prepareFlightStroke, expediteReturn } from './flight-circuit.js';
import * as THREE from 'three';
import { attachCameraKeys, updateOrbit } from './camera-keys.js';
import { createFlightShutter } from './flight-shutter.js';
import { streamlineSkinning } from './feather-skinning.js';
import { smoothFlightTracks } from './stroke-interpolation.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import {shoulderVisibility,registerShoulderVisibility} from './shoulder-visibility.js';
import {daylight,fitDaylight} from './grove-field.js';
import { addHabitat, RAIL_AXIS } from './scene-environment.js';
import { correctWingSurface } from './wing-surface.js';
import { createFeatherGuides } from './feather-guides.js';
import { createRespiration } from './respiration.js';
import { buildWingFlex } from './wing-flex.js';
import { createGlideWings } from './glide-wings.js';
import { planGlides, sampleGlide } from './cruise-glides.js';
import { createFlightLegs } from './flight-legs.js';
import { createFlightBody } from './flight-body.js';
import { createFieldBehavior } from './field-behavior.js';
import { refinePlumageAppearance } from './plumage-appearance.js';
import { createShoulderRuffle } from './shoulder-ruffle.js';
import { createVentralRuffle } from './ventral-ruffle.js';
import { createMacroDetail } from './macro-detail.js';
import { createEyeOptics } from './eye-optics.js';
import { fitSky, skyVisibilityData } from './sky-visibility.js';
import { createVaneMicrostructure } from './vane-microstructure.js';
import { createPlumageSettings, featherTract, NATURAL, TRACTS } from './plumage-settings.js';

const assetURL = (name) => `${import.meta.env.BASE_URL}assets/${name}`;
const WORLD_UP = new THREE.Vector3(0, 1, 0);
import {shapePerch,nextHop,returnDistance} from './willow.js';
const CAMERA_CLOSE = 0.00235;
const CAMERA_FAR = 1.65;
const AIRBORNE_REFRAME_SECONDS = 0.19;
export const FLIGHT_PLAYBACK_SPEED = 0.32;
const SLOW_FLIGHT_FACTOR = 0.18 / FLIGHT_PLAYBACK_SPEED;
const SLOW_GROUND_FACTOR = 0.4;
const CLIP_NAMES = {
  idle: 'Perch and call',
  look: 'Look around',
  blink: 'Blink',
  hop: 'Perch hop',
  launch: 'Take-off',
  wingbeats: 'Wingbeats in place',
  land: 'Braking and alighting',
};
const COMMANDS = {
  'perch and call': 'idle',
  'look around': 'look',
  'perch hop': 'hop',
  'take-off': 'takeoff',
  launch: 'takeoff',
  'wingbeats in place': 'wingbeats',
  'braking and alighting': 'land',
};



function ease(t) {
  return t * t * (3 - 2 * t);
}

// The in-place exercise shares the flight's contact poses. Compress travel
// beyond the few millimetres used by planted toes, only while airborne.
function compactTravel(value, free, range) {
  const beyond = Math.max(0, Math.abs(value) - free);
  return beyond ? Math.sign(value) * (free + range * Math.tanh(beyond / range)) : value;
}

function compactOffset(v) {
  v.x = compactTravel(v.x, 0.014, 0.017);
  v.z = compactTravel(v.z, 0.014, 0.017);
  v.y = compactTravel(v.y, 0.014, 0.078);
  return v;
}

function configureClip(clip, poseDuration = clip.duration) {
  // Play authored skeletal motion separately from travel so transitions can
  // hold the bird on its new perch without an animation-root snap.
  const track = clip.tracks.find((candidate) => candidate.name === 'Motion.position');
  const pose = new THREE.AnimationClip(
    clip.name, poseDuration, clip.tracks.filter((candidate) => (
      candidate !== track && candidate.name !== 'Mandible.quaternion'
    )),
  );
  const position = track?.createInterpolant(new Float32Array(3));
  return {
    pose, duration: clip.duration,
    delta(time, out) {
      if (position) out.fromArray(position.evaluate(time));
      else out.set(0, 0, 0);
      return out;
    },
  };
}

function locateNode(root, name) {
  const sanitized = THREE.PropertyBinding.sanitizeNodeName(name);
  return root.getObjectByName(sanitized) ?? root.getObjectByName(name);
}

function fencePortrait(model, hop) {
  if (!hop) return null;
  const names = ['Thorax','Tail','Head','Tibiotarsus.L','Tibiotarsus.R'];
  const [body,tail,head,...shins] = names.map(name => locateNode(model,name));
  if (![body,tail,head,...shins].every(Boolean)) return null;
  const sample = new THREE.AnimationMixer(model);
  const crouch = sample.clipAction(hop);
  crouch.play();
  crouch.time = Math.min(26/120,hop.duration);
  sample.update(0);
  model.updateMatrixWorld(true);
  const legs=shins.map((shin,i)=>{
    const side=i?'R':'L',tarsus=locateNode(model,'Tarsometatarsus.'+side),foot=locateNode(model,'Foot.'+side);
    return {shin,tarsus,foot,matrices:[shin,tarsus,foot].map(b=>b.matrixWorld.clone())};
  });
  const pivot = shins[0].getWorldPosition(new THREE.Vector3()).lerp(shins[1].getWorldPosition(new THREE.Vector3()),.5);
  const axis = new THREE.Vector3(0,0,1);
  function setWorld(bone,world) {
    const local=bone.parent.matrixWorld.clone().invert().multiply(world);
    local.decompose(bone.position,bone.quaternion,bone.scale);
    bone.updateMatrixWorld(true);
  }
  function pitch(bone, radians, centre) {
    const transform=new THREE.Matrix4().makeTranslation(...centre.toArray())
      .multiply(new THREE.Matrix4().makeRotationAxis(axis,radians))
      .multiply(new THREE.Matrix4().makeTranslation(-centre.x,-centre.y,-centre.z));
    setWorld(bone,transform.multiply(bone.matrixWorld));
  }
  pitch(body,.365,pivot);
  setWorld(body,new THREE.Matrix4().makeTranslation(0,-.0068,0).multiply(body.matrixWorld));
  // Solve the two rigid limb segments back to the sampled planted ankle.
  // The digit skeleton inherits the original foot transform through this pose.
  for (const {shin,tarsus,foot,matrices} of legs) {
    const [oldK,oldH,ankle]=matrices.map(m=>new THREE.Vector3().setFromMatrixPosition(m));
    const k=shin.getWorldPosition(new THREE.Vector3());
    const delta=ankle.clone().sub(k),length=delta.length(),along=delta.normalize();
    const upper=oldK.distanceTo(oldH),lower=oldH.distanceTo(ankle);
    const projected=(upper*upper-lower*lower+length*length)/(2*length);
    const pole=oldH.clone().sub(oldK);
    pole.addScaledVector(along,-pole.dot(along)).normalize();
    const h=k.clone().addScaledVector(along,projected).addScaledVector(pole,Math.sqrt(Math.max(0,upper*upper-projected*projected)));
    function place(bone,matrix,origin,oldAim,newAim){
      const p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();
      matrix.decompose(p,q,s);
      q.premultiply(new THREE.Quaternion().setFromUnitVectors(oldAim.normalize(),newAim.normalize()));
      setWorld(bone,new THREE.Matrix4().compose(origin,q,s));
    }
    place(shin,matrices[0],k,oldH.clone().sub(oldK),h.clone().sub(k));
    place(tarsus,matrices[1],h,ankle.clone().sub(oldH),ankle.clone().sub(h));
    setWorld(foot,matrices[2]);
  }
  // A small upward cant leaves the primaries overlapping the tail base.
  // Save the steeper tail flick for an actual change of stance.
  pitch(tail,-.055,tail.getWorldPosition(new THREE.Vector3()));
  pitch(head,-.255,head.getWorldPosition(new THREE.Vector3()));
  const changes = new Map();
  for (const bone of [body,tail,head,...legs.flatMap(leg=>[leg.shin,leg.tarsus,leg.foot])]) {
    changes.set(bone.name+'.position',bone.position.toArray());
    changes.set(bone.name+'.quaternion',bone.quaternion.toArray());
  }
  const tracks = hop.tracks.filter(t=>t.name!=='Mandible.quaternion').map(t=>{
    const constant=t.clone();
    constant.times=new Float32Array([0]);
    constant.values=new Float32Array(changes.get(t.name) ?? t.createInterpolant().evaluate(crouch.time));
    return constant;
  });
  sample.stopAllAction();
  sample.uncacheRoot(model);
  model.updateMatrixWorld(true);
  return {pose:new THREE.AnimationClip('Fence portrait',1,tracks),duration:1};
}

function portraitRump(model) {
  const surfaces=[];
  let from=0, target=0, amount=0, elapsed=0, duration=0;
  model.traverse(mesh=>{
    if (!mesh.isSkinnedMesh || !/^(Continuous_contour_surface|Tail_junction|Contour_feather_barbs|Contour_relief|Ventral_contour)/.test(mesh.name)) return;
    if(mesh.geometry.boundingBox?.max.x<.033) return;
    const {position,skinIndex,skinWeight}=mesh.geometry.attributes;
    const tail=mesh.skeleton.bones.findIndex(b=>b.name==='Tail');
    const body=mesh.skeleton.bones.findIndex(b=>b.name==='Thorax');
    if(tail<0||body<0)return;
    const indices=skinIndex.clone(),weights=skinWeight.clone(),folded=position.clone();
    const affected=[];
    for(let i=0;i<position.count;i++){
      const aft=position.getX(i), side=Math.abs(position.getZ(i));
      const deck=.04656-.208*(aft-.032)-.035*side;
      const gain=THREE.MathUtils.smoothstep(aft,.033,.048)
        *(1-THREE.MathUtils.smoothstep(side,.011,.018))
        *(1-THREE.MathUtils.smoothstep(Math.abs(position.getY(i)-deck),.012,.019));
      if(gain<=0)continue;
      affected.push(i);
      // With the tail cocked, long rump coverts compress onto the feather
      // deck. Their neutral extended volume otherwise forms a triangular web.
      const compact=THREE.MathUtils.smoothstep(aft,.032,.049)*gain;
      const x=aft-(aft-.031)*.64*compact, z=position.getZ(i)*(1-.48*compact);
      const surface=.04656-.208*(x-.032)-.035*Math.abs(z);
      // Retain some separation between the two sides of the tail and between
      // stacked coverts. Apply the same compression to the supporting skin.
      const loft=position.getY(i)-deck;
      folded.setXYZ(i,x,THREE.MathUtils.lerp(position.getY(i),surface+.42*loft,compact),z);
      let bodySlot=-1,tailSlot=-1,unused=-1;
      for(let n=0;n<4;n++){
        if(!skinWeight.getComponent(i,n))unused=n;
        else if(skinIndex.getComponent(i,n)===body)bodySlot=n;
        else if(skinIndex.getComponent(i,n)===tail)tailSlot=n;
      }
      if(bodySlot<0)continue;
      if(tailSlot<0)tailSlot=unused;
      if(tailSlot<0)continue;
      const transfer=skinWeight.getComponent(i,bodySlot)*gain;
      weights.setComponent(i,bodySlot,skinWeight.getComponent(i,bodySlot)-transfer);
      indices.setComponent(i,tailSlot,tail);
      weights.setComponent(i,tailSlot,skinWeight.getComponent(i,tailSlot)+transfer);
    }
    if(affected.length) surfaces.push({geometry:mesh.geometry,position,folded,skinIndex,skinWeight,indices,weights,
      workingPosition:position.clone(),workingWeights:skinWeight.clone(),affected});
  });
  function apply(value){
    if(value===amount)return;
    amount=value;
    for(const s of surfaces){
      const mid=value>0 && value<1;
      if(mid){
        for(const i of s.affected){
          for(let c=0;c<3;c++)s.workingPosition.setComponent(i,c,THREE.MathUtils.lerp(s.position.getComponent(i,c),s.folded.getComponent(i,c),value));
          for(let c=0;c<4;c++)s.workingWeights.setComponent(i,c,THREE.MathUtils.lerp(s.skinWeight.getComponent(i,c),s.weights.getComponent(i,c),value));
        }
        s.workingPosition.needsUpdate=s.workingWeights.needsUpdate=true;
      }
      s.geometry.setAttribute('position',mid?s.workingPosition:value?s.folded:s.position);
      s.geometry.setAttribute('skinIndex',value?s.indices:s.skinIndex);
      s.geometry.setAttribute('skinWeight',mid?s.workingWeights:value?s.weights:s.skinWeight);
    }
  }
  return {
    to(enabled,seconds){
      if(target===Number(enabled))return;
      from=amount;target=Number(enabled); elapsed=0;duration=seconds;
      if(!seconds)apply(target);
    },
    update(dt){
      if(amount===target)return;
      elapsed=Math.min(duration,elapsed+dt);
      apply(THREE.MathUtils.lerp(from,target,ease(elapsed/duration)));
    },
  };
}

function jawOpening(clip, neutral) {
  const track = clip?.tracks.find((candidate) => candidate.name === 'Mandible.quaternion');
  if (!track) return null;
  const candidate = new THREE.Quaternion();
  const result = neutral.clone();
  let maximum = 0;
  for (let i = 0; i < track.values.length; i += 4) {
    candidate.fromArray(track.values, i);
    const angle = neutral.angleTo(candidate);
    if (angle > maximum) {
      maximum = angle;
      result.copy(candidate);
    }
  }
  return result;
}

// Probe each wide flight at native refresh. Two consecutive six-frame
// windows must each miss at least two refreshes and include a ~30 Hz gap.
function createFlightPresentationClock() {
  const period = 1000 / 30;
  let previous = null, deadline = null;
  let samples = 0, misses = 0, longest = 0, previousSlow = false;
  return function shouldPresent(time, wideFlight) {
    if (!wideFlight || (previous !== null && time <= previous)) {
      previous = deadline = null;
      samples = misses = longest = 0;
      previousSlow = false;
      return true;
    }
    const gap = previous === null ? 0 : time - previous;
    previous = time;
    if (deadline !== null) {
      // rAF timestamps are rounded. Carry phase through a late callback.
      const ahead = time + .75 - deadline;
      if (ahead < 0) return false;
      deadline += (1 + Math.floor(ahead / period)) * period;
    } else if (gap > 0) {
      samples++;
      if (gap > 25) misses++;
      longest = Math.max(longest, gap);
      if (samples === 6) {
        const slow = misses >= 2 && longest > 32;
        if (previousSlow && slow) deadline = time + period;
        previousSlow = slow;
        samples = misses = longest = 0;
      }
    }
    return true;
  };
}

/** Create a Three.js robin scene. Behaviour methods return false until ready. */
export function createBirdScene(container, {
  plumage = createPlumageSettings(),
  cinema = null,
  onReady = () => {},
  onLoadProgress,
  onPrepare,
  onInterruption=()=>{},
  onError = () => {},
  onAnimationStart = () => {},
  onAnimationEnd = () => {},
} = {}) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch (error) {
    queueMicrotask(() => onError(error));
    return { play: () => false, stop() {}, lookAt() {}, zoomBy() {}, orbitBy() {}, resetView() {}, setGape() {}, setVoiceClock() {}, setStudyOpen() {}, setSlowMotion() {}, dispose() {} };
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  const macroLens=cinema?null:createMacroLens(renderer);
  const stillPixelRatio=Math.min(window.devicePixelRatio || 1, 1.8);
  renderer.setPixelRatio(stillPixelRatio);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-label', 'Interactive three dimensional European robin');
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  container.append(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(39, 1, 0.001, 40);
  const controls = new OrbitControls(camera, canvas);
  const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = motionPreference.matches;
  controls.enableDamping = !reducedMotion;
  controls.dampingFactor = 0.12;
  controls.enablePan = false;
  controls.minDistance = CAMERA_CLOSE;
  controls.maxDistance = CAMERA_FAR;
  controls.minPolarAngle = 0.19;
  controls.maxPolarAngle = 2.34;
  controls.rotateSpeed = 0.66;
  controls.zoomSpeed = 0.76;

  let disposed = false,refineMaps,interactive=false;
  // In the narrow layout the controls can fill the screen. Retain the
  // last picture, and let the observer wake the idle rig when it re-enters.
  // Explicit flight, courtship and offline film clocks remain independent.
  let inView=true,resting=false;
  const visibility=!cinema&&typeof IntersectionObserver==='function' ? new IntersectionObserver(entries=>{
    inView=entries[entries.length-1].isIntersecting;
    if(inView&&resting&&!disposed&&!studyClosePromise){
      resting=false;
      lastTime=0;
      request=requestAnimationFrame(draw);
    }
  },{rootMargin:'32px 0px'}):null;
  visibility?.observe(container);
  const { key, fence, updateFeatherLight, setWind, groveStats, solar:groveLight, disposeBackdrop } = addHabitat(scene, renderer, assetURL, () => disposed, {willow:!cinema});
  const actor = new THREE.Group();
  actor.name = 'Robin movement';
  const attitude = new THREE.Group();
  attitude.name = 'Robin pitch and bank';
  actor.add(attitude);
  scene.add(actor);

  const clips = new Map();
  const trackFlight=trailCamera();
  let makePair,pair,pairClock,pairWarmup,waitingForPair=false,firstPairFrame,flightPaused=false,followPath=true;
  let flightFactor=1, advanceFrames=0, guided=false;
  const mainPass={};
  // A paused flight still accepts drag, keyboard, follow and scroll input.
  // Once the camera stops, keep the existing picture. Allow the second
  // exposure the solar field needs after a step or a detail replacement.
  const heldEye=new THREE.Vector3(),heldTarget=new THREE.Vector3();
  let heldRoll=0,heldLight=0,heldDraws=0;
  function refreshHeld(){heldDraws=0;}
  function refreshMaps(){
    refreshHeld();
    if(pairClock)pair?.invalidate();
  }
  function keepHeldPicture(){
    const roll=flightView.bank?.roll||0,light=flightView.bank?.light||0;
    // Ignore only the subpixel tail of orbit damping. Measure from the
    // last *drawn* viewpoint so small deliberate movements accumulate.
    if(heldEye.distanceToSquared(camera.position)>1e-16||
       heldTarget.distanceToSquared(controls.target)>1e-16||
       Math.abs(roll-heldRoll)>1e-5||Math.abs(light-heldLight)>1e-5||awaitingPicture){
      refreshHeld();
    }
    if(heldDraws>=2)return true;
    heldDraws++;
    heldEye.copy(camera.position);heldTarget.copy(controls.target);heldRoll=roll;heldLight=light;
    return false;
  }
  const origin=new THREE.Vector3();
  function setPair(clock,bank,onOrbit){
    if(!clock){
      if(!pairClock)return;
      pairClock=null;
      firstPairFrame?.();firstPairFrame=null;
      pair.show(false);
      setWideFlightDetail(false);
      actor.visible=fence.visible=true;
      controls.enabled=true;
      lastTime=0;
      return;
    }
    if(!makePair)throw Error('The robin has not finished loading.');
    if(flightView)resetPerch();
    if(wingStudy)closeWingStudy();
    setWideFlightDetail(false);
    setPortraitRump?.to(false,0);
    setPortraitRump?.update(1);
    if(!pair)pair=makePair({scene,renderer,canvas,clips,bank,onOrbit,setWideFlightDetail,macroLens});
    actor.visible=fence.visible=false;
    controls.enabled=false;
    pair.show(true);
    pairClock=clock;
    lastTime=0;
    // The two individually pigmented birds use additional programs.
    // Link those in parallel and only start the sound clock on a real frame.
    if(!pairWarmup){
      waitingForPair=true;
      performance.mark('pair-start');
      pairWarmup=macroLens.compile(scene,camera).catch(()=>performance.mark('pair-compile-fallback')).finally(()=>{
        waitingForPair=false;
        performance.mark('pair-materials-ready');
      });
    }
    firstPairFrame?.();
    return new Promise(resolve=>{firstPairFrame=resolve;});
  }
  function resetPerch(){
    flightPaused=false;motionQueue=undefined;
    if(!flightView)return;
    const command=inProgress.command;
    glideWings?.restore();
    actor.position.copy(heldOrigin);
    actor.rotation.set(0,0,0);
    attitude.position.set(0,0,0);attitude.rotation.set(0,0,0);
    exitFlightView();
    controls.enabled=true;
    inProgress=null;
    startPose('idle',{loop:true,fade:0});
    mixer.update(0);
    setWideFlightDetail(false);
    onAnimationEnd(command);
  }
  const eyeNodes = {};
  const feet = {};
  const detailTarget = new THREE.Vector3();
  let clearance;
  function mountedCamera(){
    detailTarget.copy(controls.target);
    if(!clearance)return camera;
    // The rig was refreshed alongside this frame's steering target.
    const mounted=clearance.solve(camera,controls.target,detailTarget);
    if(flightView?.bank?.roll){
      mounted.rotateZ(flightView.bank.roll);
      mounted.updateMatrixWorld();
    }
    return mounted;
  }
  let eyeOptics, vaneMicrostructure, disposeTransmission, restoreBill, restoreMouth, restoreLegs, trackToes;
  const pickRay = new THREE.Raycaster(), cursor = new THREE.Vector2(), patchVertex = new THREE.Vector3();
  const surfaceBias = new THREE.Vector3(), viewAxis = new THREE.Vector3();
  let surfaceDistance = .1;
  const toeTargets = {},toePoint=new THREE.Vector3();
  let surfaceHit;
  function recordCursor(event) {
    const rect=canvas.getBoundingClientRect();
    cursor.set(2*(event.clientX-rect.left)/rect.width-1,1-2*(event.clientY-rect.top)/rect.height);
  }
  canvas.addEventListener('pointermove',recordCursor);
  canvas.addEventListener('pointerdown',recordCursor);
  canvas.addEventListener('wheel',recordCursor,{passive:true,capture:true});
  const contourTargets = {};
  const wingNodes = {};
  const studyBones = {};
  const studyRoot = new THREE.Vector3();
  const studyTip = new THREE.Vector3();
  const studyChord = new THREE.Vector3();
  const studyNormal = new THREE.Vector3();
  const studyDirection = new THREE.Vector3();
  const overlays = new Map();
  const offset = new THREE.Vector3();
  const target = new THREE.Vector3(0.008, 0.041, 0);
  const followed = target.clone();
  const previous = target.clone();
  const jointRotation = new THREE.Quaternion();
  const heldOrigin = new THREE.Vector3();
  const billAnchor = new THREE.Vector3(-0.036, 0.077, 0);
  const headPitchAxis = new THREE.Vector3(0, 0, 1);

  let mixer, action, fieldBehavior, bird, head, mandible, openJaw, featherGuides, respiration, wingFlex, glideWings, flightTiming;
  let macroDetail,sky,daylightField;
  const shoulder=shoulderVisibility().catch(error=>{
    if(cinema)throw error;
    console.warn('Using dynamic shadows on the shoulder',error);
    return null;
  });
  const irradiance=daylight().catch(error=>{
    if(cinema)throw error;
    console.warn('Falling back to the sky and ground fill',error);
    return null;
  });
  let lastExposure=-1;
  let plantedBlend, flightShutter, updateFlightLegs, updateShoulderRuffle, ventralRuffle;
  const legOrigins=new Map();
  let flightBody;
  let voiceClock, setPortraitRump;
  const texturedSurfaces=new Map(), clayMaterials=new Map();
  const liftingSurfaces=[];
  const flightShadowDetails=[];
  const distantFringes=[];
  const flightDetailMeshes=[];
  let usedFlightShadows=false;
  let ruffleTime=Infinity;
  let perchedLoft=1;
  let inProgress, motionQueue, shot, zoomTween, flightView;
  let slowMotion = false;
  let wingStudy,liveSun,hopSign=1;
  const skyResponse=skyVisibilityData().catch(error=>{
    // On a slow or interrupted download retain the direct light path.
    console.warn('Falling back to direct feather lighting',error);return null;
  });
  const cheeks=cinema?null:createCheekTextures(true);
  const solarResponse=cinema?null:solarTable().catch(error=>{
    // Retain the fitted two-dimensional response on a network failure.
    console.warn('Using the compact feather response',error);
    return null;
  });
  let focus = 'body', visibleSide = 'L';
  let gape = 0, currentGape = 0;
  let request = 0, lastTime = 0;
  let studyClosePromise, resolveStudyClose;
  let lostGraphics,resolveGraphics,awaitingPicture=false;
  function contextLost(event){
    event.preventDefault();
    if(disposed||lostGraphics)return;
    cancelAnimationFrame(request);
    lostGraphics=new Promise(r=>{resolveGraphics=r;});
    if(!awaitingPicture)onInterruption(true);
    awaitingPicture=true;
  }
  function contextRestored(){
    if(disposed||!lostGraphics)return;
    // Three recreates its GL state first. Rebuild dynamic lighting on
    // the next picture before revealing the canvas again.
    eyeOptics?.invalidate?.();
    liveSun?.invalidate();
    pair?.invalidate();
    refreshHeld();
    renderer.shadowMap.needsUpdate=true;
    resolveGraphics();
    lostGraphics=resolveGraphics=undefined;
    if(interactive&&!studyClosePromise){
      cancelAnimationFrame(request);
      resting=false;
      lastTime=0;
      request=requestAnimationFrame(draw);
    }
  }
  function confirmPicture(){
    if(awaitingPicture&&!lostGraphics&&!renderer.getContext().isContextLost()){
      awaitingPicture=false;
      onInterruption(false);
    }
  }
  if(!cinema){
    canvas.addEventListener('webglcontextlost',contextLost);
    canvas.addEventListener('webglcontextrestored',contextRestored);
  }

  // The modal movie and the live feather renderer share the display GPU.
  // Hold the current mixer, camera and motion clocks while the film covers it.
  function setStudyOpen(open) {
    if (disposed || open === Boolean(studyClosePromise)) return;
    if (open) {
      studyClosePromise = new Promise(resolve => { resolveStudyClose = resolve; });
      cancelAnimationFrame(request);
      return;
    }
    resolveStudyClose();
    studyClosePromise = resolveStudyClose = undefined;
    resting=false;
    lastTime = 0;
    request = requestAnimationFrame(draw);
  }

  async function waitForStudyClose() {
    while (studyClosePromise) await studyClosePromise;
  }

  function setWideFlightDetail(active) {
    if(active===usedFlightShadows) return;
    for(const mesh of flightShadowDetails) mesh.castShadow=!active;
    for(const mesh of distantFringes) mesh.visible=!active;
    for(const {geometry,flying,rest} of flightDetailMeshes) geometry.setIndex(active?flying:rest);
    usedFlightShadows=active;
  }

  function setFlightResolution(flying) {
    // A Retina canvas can quadruple fragment work. Keep the flight exposure
    // pass within its frame budget; restore native inspection detail on landing.
    const area=Math.max(1,container.clientWidth*container.clientHeight);
    const ratio=flying && !cinema ? Math.min(stillPixelRatio,Math.sqrt(700000/area)) : stillPixelRatio;
    if(Math.abs(renderer.getPixelRatio()-ratio)>.001) renderer.setPixelRatio(ratio);
  }

  function sizeCamera() {
    refreshHeld();
    const width = container.clientWidth || 1;
    const height = container.clientHeight || 1;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    setFlightResolution(Boolean(flightView && !flightPaused));
    renderer.setSize(width, height, false);
    if (wingStudy?.sun&&wingStudy.distance){
      const d=solarDistance();
      if(shot)shot.direction.setLength(d);
      else camera.position.sub(controls.target).multiplyScalar(d/wingStudy.distance).add(controls.target);
      wingStudy.distance=d;
    }
    if (flightView) {
      flightView.distance = airborneDistance();
      if (flightView.prep > 0) shot?.direction.setLength(flightView.distance);
    }
  }

  function solarDistance(){
    // Leave the phase and orbit controls clear of the outer primaries.
    const room=THREE.MathUtils.smootherstep(container.clientHeight,345,660);
    return Math.max(.344,THREE.MathUtils.lerp(.465,.345,room),.335/camera.aspect);
  }

  function bodyDirection() {
    // A more frontal three-quarter view keeps the tail in frame on narrow screens.
    const narrow = THREE.MathUtils.clamp((1.23 - camera.aspect) / 0.46, 0, 1);
    return new THREE.Vector3(-0.43 - 0.31 * narrow, 0.123, 0.91 - 0.21 * narrow).normalize();
  }

  function bodyDistance() {
    return 0.187 * Math.max(1, 0.94 / camera.aspect);
  }

  function airborneDistance() {
    return .355 * Math.max(1, 1.06 / camera.aspect);
  }

  camera.position.copy(target).addScaledVector(bodyDirection(), bodyDistance());
  controls.target.copy(target);
  controls.update();
  const resize = new ResizeObserver(sizeCamera);
  resize.observe(container);
  sizeCamera();
  camera.position.copy(target).addScaledVector(bodyDirection(), bodyDistance());
  controls.update();

  function startPose(key, { loop = false, fade = 0.085, speed = 1 } = {}) {
    const clip = clips.get(key);
    if (!clip) return false;
    if (key==='portrait' && !setPortraitRump) setPortraitRump=portraitRump(bird);
    setPortraitRump?.to(key==='portrait',reducedMotion ? 0 : fade);
    const next = mixer.clipAction(clip.pose);
    if (action !== next && (key==='portrait'||action?.getClip().name==='Fence portrait')) {
      plantedBlend=undefined;
      if (fade>0) {
        bird.updateWorldMatrix(true,true);
        const feet=['L','R'].map(side=>{
          const shin=locateNode(bird,'Tibiotarsus.'+side),foot=locateNode(bird,'Foot.'+side);
          return {shin,foot,position:foot.getWorldPosition(new THREE.Vector3()),rotation:foot.getWorldQuaternion(new THREE.Quaternion())};
        });
        plantedBlend={feet,remaining:fade};
      }
    }
    if (action && action !== next) {
      if (fade > 0) action.fadeOut(fade);
      else action.stop();
    }
    next.reset();
    next.enabled = true;
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    // Use the first planted pose as the base. The source loop contains its
    // own periodic turns, body sway, tail and lids, all driven separately now.
    next.setEffectiveTimeScale(key === 'idle' ? 0 : speed);
    next.setEffectiveWeight(1);
    next.clampWhenFinished = !loop;
    next.paused = key === 'idle' && reducedMotion;
    if (action && action !== next && fade > 0) next.fadeIn(fade);
    next.play();
    action = next;
    return true;
  }

  function run(key, command, speed, compact = false) {
    const clip = clips.get(key);
    if (!clip) return false;
    inProgress = {
      key, command, compact, elapsed: 0, speed,
      start: actor.position.clone(), yaw: actor.rotation.y, duration: clip.duration,
    };
    if (key === 'hop') {
      const origin = actor.position.dot(RAIL_AXIS);
      const length = clip.delta(clip.duration, offset).dot(RAIL_AXIS);
      const hop=nextHop(origin,hopSign);
      hopSign=hop.direction;
      inProgress.hopCorrection = hop.travel-length;
    }
    if (key === 'land' && compact) inProgress.endOffset = clip.delta(clip.duration, new THREE.Vector3());
    return startPose(key, { speed, fade: key === 'land' ? 0.018 : 0.085 });
  }

  function overlay(bone, axis, angle) {
    if (!bone) return;
    if (!overlays.has(bone)) overlays.set(bone, bone.quaternion.clone());
    jointRotation.setFromAxisAngle(axis, angle);
    bone.quaternion.multiply(jointRotation);
  }

  function holdPlantedBlend(dt) {
    if (!plantedBlend) return;
    plantedBlend.remaining-=dt;
    if (plantedBlend.remaining<=0) { plantedBlend=undefined; return; }
    for (const {shin,foot,position,rotation} of plantedBlend.feet) {
      const actual=shin.parent.worldToLocal(foot.getWorldPosition(new THREE.Vector3()));
      const wanted=shin.parent.worldToLocal(position.clone());
      legOrigins.set(shin,shin.position.clone());
      shin.position.add(wanted.sub(actual));
      overlays.set(foot,foot.quaternion.clone());
      foot.quaternion.copy(foot.parent.getWorldQuaternion(new THREE.Quaternion()).invert()).multiply(rotation);
    }
  }

  function isFlying() {
    return ['launch', 'cruise', 'land'].includes(inProgress?.key);
  }

  function motionRate() {
    if(isFlying())return flightFactor*(slowMotion ? SLOW_FLIGHT_FACTOR : 1);
    return slowMotion ? SLOW_GROUND_FACTOR : 1;
  }

  function readyForCommand(name, options) {
    const speed = THREE.MathUtils.clamp(Number(options.speed) || 1, 0.18, 1.75);
    if (name === 'idle') {
      inProgress = null;
      motionQueue = undefined;
      if (action?.getClip().name === 'Fence portrait') cameraShot('body',true);
      startPose('idle', { loop: true });
    } else if (name === 'portrait') {
      if (!startPose('portrait',{loop:true,fade:reducedMotion?0:.22})) return false;
      inProgress=null;
      focus='body';
      visibleSide='L';
      controls.minDistance=focusMinDistance();
      const distance=.194*Math.max(1,1.19/camera.aspect);
      moveCameraTo(new THREE.Vector3(-.154,.093,1).normalize().multiplyScalar(distance),.38);
    } else if (['flight', 'takeoff', 'land', 'wingbeats'].includes(name)) {
      flightPaused=false;
      heldOrigin.copy(actor.position);
      enterFlightView(name);
      run('launch', name, speed, name === 'wingbeats');
    } else if (name === 'look' && !clips.has('look')) {
      inProgress = { key: 'scan', command: name, elapsed: 0, speed, duration: 1.43 };
    } else if (!run(name, name, speed)) return false;
    onAnimationStart(name);
    return true;
  }

  function play(name, options = {}) {
    if (!mixer || disposed || typeof name !== 'string') return false;
    const lower = name.toLowerCase().trim();
    const command = COMMANDS[lower] ?? lower;
    if (!['idle', 'portrait', 'look', 'blink', 'hop', 'flight', 'takeoff', 'wingbeats', 'land'].includes(command)) return false;
    if (wingStudy) closeWingStudy();
    if (isFlying()) {
      if (command === 'land') {
        motionQueue = undefined;
        inProgress.command = 'land';
        expediteLanding();
        onAnimationStart('land');
        return true;
      }
      if (['flight', 'takeoff'].includes(command)) return false;
      motionQueue = { command, options };
      return 'queued';
    }
    // Grounded face actions have no travel to settle first. Start a requested
    // glance or blink immediately so the short lid sweep can be seen on cue.
    if (['look', 'blink', 'scan'].includes(inProgress?.key) && ['look', 'blink'].includes(command)) {
      motionQueue = undefined;
      return readyForCommand(command, options);
    }
    if (inProgress && (command !== 'idle' || inProgress.key === 'hop')) {
      motionQueue = { command, options };
      return 'queued';
    }
    return readyForCommand(command, options);
  }

  function stop() {
    motionQueue = undefined;
    if (isFlying()) {
      expediteLanding();
      return;
    }
    if (inProgress?.key === 'hop') return;
    if (inProgress) endBehaviour(inProgress.command);
  }

  function expediteLanding() {
    // Finish the current arc without teleporting or changing its turn radius.
    // Remember the chosen speed for the flare, reach and touchdown.
    flightPaused = false;
    expediteReturn(inProgress, action, motionRate());
  }

  function prepareStroke(dt) {
    if (dt > 0 && inProgress?.key === 'cruise' && !inProgress.compact) {
      prepareFlightStroke(inProgress, action, dt, flightTiming.hz);
    }
  }

  function beginCruise(state) {
    const launch = clips.get('launch');
    const land = clips.get('land');
    const { hz, clipStarts } = flightTiming;
    const lastLaunch = clipStarts[CLIP_NAMES.launch] + launch.duration;
    const toLandingPose = clipStarts[CLIP_NAMES.land] - lastLaunch;
    const nominal = state.compact ? 0.72 : state.command === 'land' ? 2.35 : 4.70;
    // Both transfer points occur at matching points in the authored stroke.
    const duration = toLandingPose + Math.round((nominal - toLandingPose) * hz) / hz;
    const startPhase = THREE.MathUtils.euclideanModulo(lastLaunch - clipStarts[CLIP_NAMES.wingbeats], 1 / hz);
    inProgress = { ...state, key: 'cruise', elapsed: 0, duration };
    if (!state.compact) {
      const initialPhase = (clipStarts[CLIP_NAMES.wingbeats] + startPhase - flightTiming.takeoff) * hz;
      inProgress.initialPhase = initialPhase;
      inProgress.strokeHz = hz;
      inProgress.strokePhase = THREE.MathUtils.euclideanModulo(initialPhase, 1);
      inProgress.glides = planGlides(duration, hz, initialPhase);
    }
    sampleGlide(inProgress);
    startPose('wingbeats', { loop: true, speed: state.speed, fade: Math.min(.018, .006 / state.speed) });
    action.time = startPhase;
    const landingShift = land.delta(land.duration, new THREE.Vector3());
    if (state.compact) {
      inProgress.start = actor.position.clone();
      inProgress.approach = compactOffset(landingShift.negate()).add(heldOrigin);
      return;
    }
    const landingDistance = cinema ? -.105 : returnDistance(heldOrigin.dot(RAIL_AXIS));
    const approach = heldOrigin.clone().addScaledVector(RAIL_AXIS, landingDistance).sub(landingShift);
    const sample = 1 / 120;
    const derivative = (clip, earlier, later) => clip.delta(later, new THREE.Vector3())
      .sub(clip.delta(earlier, new THREE.Vector3())).multiplyScalar(1 / (later - earlier));
    const fromLaunch = derivative(launch, launch.duration - sample, launch.duration);
    const toLanding = derivative(land, 0, sample);
    const curve = createFlightCircuit(actor.position, approach, fromLaunch, toLanding, duration);
    inProgress.curve = curve;
    inProgress.length = curve.getLength();
    inProgress.alongPath = curve.alongPath;
    curve.sample(inProgress, actor.position);
  }

  function endBehaviour(command) {
    inProgress = null;
    if (flightView) exitFlightView();
    startPose('idle', { loop: true, fade: 0.14 });
    onAnimationEnd(command);
    if (motionQueue) {
      const { command: queued, options } = motionQueue;
      motionQueue = undefined;
      if (!inProgress) readyForCommand(queued, options);
    }
  }

  function advance(dt) {
    if (!inProgress) return;
    const state = inProgress;
    state.elapsed = Math.min(state.elapsed + dt * state.speed, state.duration);
    if (state.duration - state.elapsed < 1e-10) state.elapsed = state.duration;
    const u = state.elapsed / state.duration;
    if (state.key === 'cruise') {
      sampleGlide(state);
      const blend = ease(Math.min(1, state.elapsed / 0.12)) * ease(Math.min(1, (state.duration - state.elapsed) / 0.12));
      const strokeTime = flightTiming.clipStarts[CLIP_NAMES.wingbeats] + action.time - flightTiming.takeoff;
      // Weight support peaks near mid-downstroke. A stroke-scale displacement
      // below 1.2 mm gives a small vertical response whose acceleration is in phase.
      attitude.position.y = -0.00115 * Math.sin(strokeTime * flightTiming.hz * 2 * Math.PI) * blend * (1 - state.glideWeight);
      if (state.compact) {
        actor.position.lerpVectors(state.start, state.approach, ease(u));
        actor.position.y += 0.016 * Math.sin(Math.PI * u) ** 2;
      } else {
        state.curve.sample(state, actor.position);
        actor.rotation.y = state.heading;
        // Roll around the pitched long axis, through the thorax rather than
        // the perch origin. Otherwise a bank swings the bird sideways by 4 cm.
        attitude.rotation.set(state.bank, 0, -.79 * state.climb * blend, 'ZXY');
        const heave = attitude.position.y;
        attitude.position.set(0, -.049, 0).applyQuaternion(attitude.quaternion);
        attitude.position.y += .049 + heave;
      }
      if (u === 1) {
        attitude.rotation.set(0, 0, 0, 'XYZ');
        attitude.position.set(0, 0, 0);
        actor.rotation.y = 0;
        const speed = state.returnSpeed ?? state.speed;
        action.setEffectiveTimeScale(speed);
        run('land', state.command, speed, state.compact);
      }
      return;
    }
    if (state.key === 'scan') {
      // Fallback for earlier GLBs that do not yet contain the authored eye clips.
      overlay(head, WORLD_UP, 0.25 * Math.sin(u * Math.PI * 2) * Math.sin(u * Math.PI));
    } else {
      clips.get(state.key).delta(state.elapsed, offset).applyAxisAngle(WORLD_UP, state.yaw);
      if (state.key === 'hop') {
        // Move between clear grips during the airborne interval.
        // Reversing the whole clip also reverses the planted-foot compensation.
        const across = THREE.MathUtils.smoothstep(state.elapsed, 0.25, 0.25 + 19 / 120);
        const signedDistance = offset.dot(RAIL_AXIS) + state.hopCorrection * across;
        offset.set(signedDistance * RAIL_AXIS.x, offset.y, signedDistance * RAIL_AXIS.z);
      }
      if (state.compact) {
        if (state.endOffset) offset.sub(state.endOffset);
        actor.position.copy(heldOrigin).add(compactOffset(offset));
      } else actor.position.copy(state.start).add(offset);
    }
    if (u < 1) return;
    if (state.key === 'launch') beginCruise(state);
    else {
      if (state.key === 'land') actor.position.y = 0;
      endBehaviour(state.command);
    }
  }

  function visualTarget(out) {
    if (wingStudy) {
      if(wingStudy.sun)return out.copy(actor.position).add(offset.set(.002,camera.aspect<1.1?.088:.072,.001));
      const { shoulder, primary } = studyBones[visibleSide];
      shoulder.getWorldPosition(studyRoot);
      primary.localToWorld(studyTip.set(0, 0.057, 0));
      return out.copy(studyRoot).lerp(studyTip, 0.54).add(offset.set(0.008, 0, 0));
    }
    if (flightView) {
      // Follow travel without a lag that can leave the bird outside the frame
      // during the first fast cruise segment. The target sits above the torso
      // to cover the tips in the upstroke.
      return out.copy(actor.position).add(offset.set(0, 0.059, 0));
    }
    if (focus === 'bill' && head) return head.localToWorld(out.copy(billAnchor));
    if (focus === 'surface' && surfaceHit) {
      const {object,face,barycoord}=surfaceHit;
      out.copy(object.getVertexPosition(face.a,patchVertex)).multiplyScalar(barycoord.x);
      out.addScaledVector(object.getVertexPosition(face.b,patchVertex),barycoord.y);
      out.addScaledVector(object.getVertexPosition(face.c,patchVertex),barycoord.z);
      object.localToWorld(out);
      return out.addScaledVector(surfaceBias,THREE.MathUtils.smoothstep(controls.getDistance(),.014,surfaceDistance));
    }
    if (focus === 'foot' && feet[visibleSide]) {
      feet[visibleSide].getWorldPosition(out);
      out.add(offset.set(-.0055, -.0006, 0).applyQuaternion(attitude.getWorldQuaternion(jointRotation)));
      // Above the first loaded joint of digit III. At full view retain
      // all four toes. At scale centre the dorsal plate instead of bark.
      const site=toeTargets[visibleSide];
      if(site){
        site.m.getVertexPosition(site.i,toePoint);
        site.m.localToWorld(toePoint);
        out.lerp(toePoint,1-THREE.MathUtils.smoothstep(controls.getDistance(),.009,.025));
      }
      return out;
    }
    const patch=contourTargets[focus]?.[visibleSide];
    if (patch) {
      // Track the actual skinned patch in the fence portrait and during a
      // head turn. An offset in perch coordinates can drift onto the perch.
      patch.surface.getVertexPosition(patch.index,out);
      return patch.surface.localToWorld(out);
    }
    if (focus === 'breath') {
      return attitude.localToWorld(out.set(-0.026, 0.054, visibleSide === 'L' ? 0.007 : -0.007));
    }
    if (focus === 'ruffle') return attitude.localToWorld(out.set(-.012, .042, 0));
    if (focus === 'breast') return attitude.localToWorld(out.set(-.018, .042, -.0002));
    if (focus==='cheek' || focus==='shoulder') {
      const cheek=focus==='cheek';
      const bone=(cheek?eyeNodes:wingNodes)[visibleSide];
      if(bone){
        bone.getWorldPosition(out);
        attitude.getWorldQuaternion(jointRotation);
        offset.set(cheek?.008:.024,cheek?-.003:.002,(visibleSide==='L'?1:-1)*.002);
        return out.add(offset.applyQuaternion(jointRotation));
      }
    }
    const nodes = focus === 'eye' ? eyeNodes : wingNodes;
    if (focus === 'eye' && nodes[visibleSide]) {
      return nodes[visibleSide].getWorldPosition(out);
    }
    if (focus === 'wing' && nodes[visibleSide]) {
      nodes[visibleSide].getWorldPosition(out);
      attitude.getWorldQuaternion(jointRotation);
      offset.set(0.023, -0.006, visibleSide === 'L' ? 0.005 : -0.005);
      return out.add(offset.applyQuaternion(jointRotation));
    }
    if(action?.getClip().name==='Fence portrait')
      return out.copy(actor.position).add(offset.set(.014,.037,0));
    return out.copy(actor.position).add(offset.set(0.008, 0.041, 0));
  }

  function moveCameraTo(direction, duration) {
    shot = undefined;
    zoomTween = undefined;
    if (reducedMotion) {
      visualTarget(followed);
      controls.target.copy(followed);
      camera.position.copy(followed).add(direction);
      controls.update();
      return;
    }
    shot = {
      elapsed: 0, duration, from: controls.target.clone(), fromCamera: camera.position.clone(), direction,
    };
    if(wingStudy){
      // The two wing views face almost opposite directions. Use the short
      // great-circle arc so the transfer never cuts through the bird.
      const from=camera.position.clone().sub(controls.target);
      shot.orbit={
        source:from.clone().normalize(),radius:from.length(),
        turn:new THREE.Quaternion().setFromUnitVectors(from.normalize(),direction.clone().normalize()),
      };
    }
  }

  function focusMinDistance() {
    if (wingStudy) return .010;
    if (['body','ruffle','breast'].includes(focus)) return .056;
    return CAMERA_CLOSE;
  }

  function enterFlightView(name) {
    const returnDirection = shot?.direction.clone() ?? camera.position.clone().sub(controls.target);
    const direction = returnDirection.clone().normalize();
    const prep = reducedMotion ? 0 : AIRBORNE_REFRAME_SECONDS;
    const distance = airborneDistance();
    direction.y = THREE.MathUtils.clamp(direction.y, 0.14, 0.56);
    const bank=!cinema&&!reducedMotion&&(name==='takeoff'||name==='flight')?makeBank():null;
    flightView = { returnDirection, prep, distance, interval: 0, residual: 0,bank };
    if(bank)controls.maxPolarAngle=Math.PI-.12;
    setFlightResolution(true);
    controls.enabled = reducedMotion;
    moveCameraTo(direction.normalize().multiplyScalar(distance), AIRBORNE_REFRAME_SECONDS);
  }

  function exitFlightView() {
    flightPaused=false;advanceFrames=0;fence.visible=true;
    const { returnDirection } = flightView;
    flightView = undefined;
    controls.maxPolarAngle=2.34;
    setFlightResolution(false);
    controls.minDistance = focusMinDistance();
    moveCameraTo(returnDirection, 0.27);
  }

  function cameraShot(name, reset, inspection=false) {
    focus = ['eye','wing','bill','breath','breast','feathers','crown','cheek','shoulder','ruffle','foot'].includes(name) ? name : 'body';
    const currentDirection = flightView?.returnDirection.clone() ?? shot?.direction.clone() ?? camera.position.clone().sub(controls.target);
    if (reset) visibleSide = 'R';
    else {
      attitude.getWorldQuaternion(jointRotation).invert();
      visibleSide = currentDirection.applyQuaternion(jointRotation).z < 0 ? 'R' : 'L';
    }
    const direction = bodyDirection();
    let distance = bodyDistance();
    if(inspection && focus==='body')direction.set(-.10,.065,visibleSide==='L'?1:-1).normalize();
    if (focus === 'ruffle') direction.set(-1.10, -.13, .95).normalize();
    if (focus === 'breast') {
      direction.set(-1,.045,-.155).normalize();
      distance=.162*Math.max(1,.70/camera.aspect);
    }
    if (focus === 'eye') {
      direction.set(-.33, .10, visibleSide === 'L' ? 1 : -1).normalize();
      distance = .0117*Math.max(1,.80/camera.aspect);
    }
    if (focus === 'foot') {
      direction.set(-.42, .49, visibleSide === 'L' ? 1 : -1).normalize();
      distance = .026*Math.max(1,.83/camera.aspect);
    }
    if (focus === 'wing') {
      direction.set(0.05, 0.55, visibleSide === 'L' ? 1 : -1).normalize();
      distance = 0.126;
    }
    if(focus==='cheek' || focus==='shoulder'){
      direction.set(-.10,.065,visibleSide==='L'?1:-1).normalize();
      distance=(focus==='cheek'?.049:.039)*Math.max(1,.83/camera.aspect);
    }
    if (focus === 'breath') {
      direction.set(-0.47, 0.09, visibleSide === 'L' ? 1 : -1).normalize();
      distance = 0.107 * Math.max(1, 0.83 / camera.aspect);
    }
    if (focus === 'feathers') {
      direction.set(-0.56, 0.06, visibleSide === 'L' ? 1 : -1).normalize();
      distance = 0.032 * Math.max(1, 0.83 / camera.aspect);
    }
    if (focus === 'crown') {
      direction.set(-.24,.48,visibleSide === 'L' ? 1 : -1).normalize();
      distance=.031*Math.max(1,.83/camera.aspect);
    }
    if (focus === 'bill') {
      direction.set(-0.46, 0.12, visibleSide === 'L' ? 1 : -1).normalize();
      distance = 0.024 * Math.max(1, 0.94 / camera.aspect);
    }
    if(inspection && focus!=='body')distance=(focus==='shoulder'?.039:focus==='crown'?.022:.025)*Math.max(1,.70/camera.aspect);
    if (!reset && !flightView) direction.applyQuaternion(attitude.getWorldQuaternion(jointRotation));
    direction.y = Math.max(focus === 'body' || focus === 'ruffle' ? -0.18 : 0.05, direction.y);
    direction.normalize().multiplyScalar(distance);
    if (flightView) {
      flightView.returnDirection = direction;
      return;
    }
    controls.minDistance = focusMinDistance();
    moveCameraTo(direction, 0.4);
  }

  // A manual seek also evaluates the mixer between animation ticks.
  // Remove previous local offsets first or a cached track can pick up the
  // last frame's pose when the user changes direction with the slider.
  function restoreOverlays(){
    for(const [bone,value] of overlays)bone.quaternion.copy(value);
    overlays.clear();
    for(const [bone,value] of legOrigins)bone.position.copy(value);
    legOrigins.clear();
  }

  function seekWingStudy(phase) {
    if (!wingStudy) return;
    restoreOverlays();
    wingStudy.phase=phase;
    action.time = wingFlex.studyTime(THREE.MathUtils.clamp(phase, 0, 1));
    mixer.update(0);
    wingFlex.update(action);
  }

  function showWingStudySide(side) {
    if (!wingStudy) return;
    wingStudy.sun=side==='sun';
    if(wingStudy.sun){
      studyDirection.set(.1874,-.8468,.4977).setLength(solarDistance());
      wingStudy.distance=studyDirection.length();
      moveCameraTo(studyDirection.clone(),.52);
      return;
    }
    const { shoulder, primary, alula, secondary } = studyBones[visibleSide];
    shoulder.getWorldPosition(studyRoot);
    primary.localToWorld(studyTip.set(0, 0.057, 0)).sub(studyRoot);
    secondary.getWorldPosition(studyChord).sub(alula.getWorldPosition(studyNormal));
    studyNormal.crossVectors(studyTip, studyChord).normalize();
    // Each side of the rig has opposite handedness, even at the top of the stroke.
    if ((visibleSide === 'R') !== (side === 'under')) studyNormal.negate();
    studyDirection.copy(studyNormal).addScaledVector(studyTip.normalize(), 0.22);
    studyDirection.setLength(0.225 * Math.max(1, 0.98 / camera.aspect));
    moveCameraTo(studyDirection.clone(), 0.34);
  }

  function openWingStudy(phase) {
    if (!mixer || inProgress || wingStudy || !clips.has('wingbeats')) return false;
    restoreOverlays();
    cameraShot('wing', false);
    if (Object.values(studyBones[visibleSide]).some(bone => !bone)) return false;
    // The paused stroke is an in-flight pose. Let the thorax, neck and
    // folded legs follow the very same source time as the primaries.
    wingStudy = { origin: actor.position.clone(),yaw:actor.rotation.y,
      movement:{key:'cruise',duration:1,elapsed:.5} };
    actor.rotation.y=.97;
    actor.position.y += 0.145;
    fence.visible = false;
    controls.minDistance = focusMinDistance();
    controls.maxPolarAngle = Math.PI - 0.12;
    startPose('wingbeats', { fade: 0 });
    action.paused = true;
    seekWingStudy(Number.isFinite(phase) ? phase : wingFlex.firstPhase);
    showWingStudySide('upper');
    return true;
  }

  function closeWingStudy() {
    if (!wingStudy) return;
    restoreOverlays();
    actor.position.copy(wingStudy.origin);
    actor.rotation.y=wingStudy.yaw;
    wingStudy = undefined;
    fence.visible = true;
    controls.maxPolarAngle = 2.34;
    startPose('idle', { loop: true, fade: 0 });
    cameraShot('wing', false);
  }

  function zoomBy(step) {
    if (!Number.isFinite(step) || step === 0) return;
    if (flightView?.prep > 0) return;
    shot = undefined;
    if(flightView){flightView.manualDolly=true;controls.minDistance=.012;}
    const length = controls.getDistance();
    const end = THREE.MathUtils.clamp(
      (zoomTween?.end ?? length) * 0.78 ** step, controls.minDistance, CAMERA_FAR,
    );
    if (reducedMotion) {
      offset.copy(camera.position).sub(controls.target).setLength(end);
      camera.position.copy(controls.target).add(offset);
      controls.update();
    } else zoomTween = { start: length, end, elapsed: 0 };
  }

  function orbitBy(horizontal, vertical) {
    const x = Number(horizontal) || 0;
    const y = Number(vertical) || 0;
    if ((!x && !y) || flightView?.prep > 0) return;
    shot = undefined;
    zoomTween = undefined;
    if(flightView)flightView.manualOrbit=true;
    const angle = new THREE.Spherical().setFromVector3(offset.copy(camera.position).sub(controls.target));
    angle.theta -= x * Math.PI / 18;
    angle.phi = THREE.MathUtils.clamp(
      angle.phi + y * Math.PI / 24, controls.minPolarAngle, controls.maxPolarAngle,
    );
    camera.position.copy(controls.target).add(offset.setFromSpherical(angle));
    controls.update();
  }

  const strafe = new THREE.Vector3();
  const cameraKeys = attachCameraKeys(container, canvas, (forward, right, up, seconds) => {
    if (flightView?.prep > 0 || studyClosePromise) return;
    shot = undefined;
    zoomTween = undefined;
    const distance = controls.getDistance();
    const step = 1.15 * seconds;
    if (forward) {
      if (flightView) {
        flightView.manualDolly = true;
        controls.minDistance = .080;
      }
      const next = THREE.MathUtils.clamp(distance * Math.exp(-forward * step), controls.minDistance, controls.maxDistance);
      offset.subVectors(camera.position, controls.target).setLength(next);
      camera.position.copy(controls.target).add(offset);
    }
    strafe.set(1, 0, 0).applyQuaternion(camera.quaternion).multiplyScalar(right);
    strafe.addScaledVector(WORLD_UP, up).multiplyScalar(distance * step);
    controls.target.add(strafe);
    camera.position.add(strafe);
  });

  controls.addEventListener('start', () => {
    if(flightView)flightView.manualOrbit=true;
    if (flightView?.prep > 0) return;
    shot = undefined;
    zoomTween = undefined;
    visualTarget(followed);
  });

  function pickAt(ndc,view){
    if(!clearance)return;
    pickRay.setFromCamera(ndc,view);
    return clearance.pick(pickRay.ray,view.near);
  }

  function inspectPoint(x,y){
    if(!clearance||flightView||pairClock||wingStudy||!canvas.clientWidth)return false;
    const r=canvas.getBoundingClientRect();
    cursor.set((x-r.left)*2/r.width-1,1-(y-r.top)*2/r.height);
    const view=clearance.lens;
    const hit=pickAt(cursor,view);
    if(!hit)return false;
    const direction=view.getWorldDirection(new THREE.Vector3()).negate();
    const next=focus==='surface' && controls.getDistance()<.017?.0044:.011;
    focus='surface';surfaceHit=hit;surfaceBias.set(0,0,0);
    controls.minDistance=focusMinDistance();
    moveCameraTo(direction.multiplyScalar(next),.42);
    return true;
  }

  function updateCamera(dt,orbitSeconds,held=false) {
    cameraKeys.update();
    if(bird&&!held){bird.updateWorldMatrix(true,false);bird.updateMatrixWorld(true);}
    // At ordinary distances orbit the whole bird. Moving in with the wheel
    // or pinch transfers the pivot to the actual posed surface under the
    // pointer. A feather behind the focus point would otherwise clip through
    // the camera before its small branches could fill the view.
    if(focus==='surface' && !flightView && controls.getDistance()>.18) {
      focus='body';surfaceHit=undefined;controls.minDistance=focusMinDistance();
    } else if(!flightView && !wingStudy && !shot && (focus==='body'||focus==='ruffle'||focus==='breast') && controls.getDistance()<.102){
      // Use the real camera from the previous exposure. A single wheel
      // or pinch event can already have crossed the skin in control space.
      let hit=pickAt(cursor,clearance?.lens);
      if(!hit)hit=pickAt({x:0,y:0},clearance?.lens);
      if(hit?.barycoord){
        focus='surface';surfaceHit=hit;
        camera.getWorldDirection(viewAxis);
        surfaceDistance=Math.max(.0141,patchVertex.subVectors(hit.point,camera.position).dot(viewAxis));
        followed.copy(camera.position).addScaledVector(viewAxis,surfaceDistance);
        surfaceBias.subVectors(followed,hit.point);
        controls.target.copy(followed);
        controls.minDistance=focusMinDistance();
        zoomTween=undefined;
      }
    }
    visualTarget(target);
    const path=flightView?.bank;
    if(path && flightView.prep===0 && guided && !reducedMotion && !inProgress.returnSpeed &&
      followPath && !flightView.manualOrbit && !flightView.manualDolly && !zoomTween && !shot){
      // A deliberate Follow request should bring the camera back even
      // when the bird itself is being held in the middle of a stroke.
      path.follow(camera,controls.target,actor.position,eyeNodes,feet,flightPaused&&!flightView.rejoin?0:dt);
      followed.copy(target);
      controls.enabled=true;
      controls.minDistance=.008;
      updateOrbit(controls,orbitSeconds);
      return;
    }
    path?.release(dt);
    if (shot) {
      shot.elapsed = reducedMotion ? shot.duration : Math.min(shot.duration, shot.elapsed + dt);
      const u = ease(shot.elapsed / shot.duration);
      offset.copy(target).add(shot.direction);
      controls.target.copy(shot.from).lerp(target, u);
      if(shot.orbit){
        const {source,radius,turn}=shot.orbit;
        offset.copy(source).applyQuaternion(jointRotation.identity().slerp(turn,u));
        camera.position.copy(controls.target).addScaledVector(offset,THREE.MathUtils.lerp(radius,shot.direction.length(),u));
      }else camera.position.copy(shot.fromCamera).lerp(offset, u);
      followed.copy(target);
      if (shot.elapsed === shot.duration) shot = undefined;
    } else {
      previous.copy(followed);
      // During extreme inspection even a millisecond of camera lag makes
      // a moving feather slide underneath the lens. Follow its own triangle.
      if(flightView || reducedMotion)followed.copy(target);
      else {
        const follow=1-THREE.MathUtils.smoothstep(controls.getDistance(),.014,.026);
        followed.lerp(target,1-(1-follow)*Math.exp(-dt*17));
      }
      offset.copy(followed).sub(previous);
      controls.target.add(offset);
      camera.position.add(offset);
    }
    if (zoomTween) {
      zoomTween.elapsed = reducedMotion ? 0.22 : Math.min(0.22, zoomTween.elapsed + dt);
      const distance = THREE.MathUtils.lerp(zoomTween.start, zoomTween.end, ease(zoomTween.elapsed / 0.22));
      offset.copy(camera.position).sub(controls.target).setLength(distance);
      camera.position.copy(controls.target).add(offset);
      if (zoomTween.elapsed === 0.22) zoomTween = undefined;
    }
    if (flightView?.prep === 0) {
      if(followPath && !zoomTween && !flightPaused)trackFlight(camera,controls,actor,inProgress,flightView,dt);
      controls.minDistance = flightView.manualDolly || flightView.manualOrbit ? .008 : flightView.distance;
      controls.enabled = true;
    }
    updateOrbit(controls,orbitSeconds);
  }

  function updateMotionPreference(event) {
    reducedMotion = event.matches;
    controls.enableDamping = !reducedMotion;
    if (action && !inProgress) action.paused = Boolean(wingStudy) || reducedMotion;
    if (reducedMotion && flightView) flightView.prep = 0;
  }

  motionPreference.addEventListener('change', updateMotionPreference);
  const shouldPresentFlight = createFlightPresentationClock();
  let deferredExposure = 0;

  function draw(time, filmStep) {
    if (disposed) return;
    if(lostGraphics||(!cinema&&!interactive))return;
    if(!awaitingPicture&&!cinema&&!inView&&!pairClock&&!flightView&&!inProgress){
      resting=true;
      return;
    }
    resting=false;
    // Orbit is driven by a person's hand. It must keep wall time even
    // when the wingbeat clock slows, stops or advances a single frame.
    const orbitSeconds=(time-(lastTime||time))/1000;
    let dt = filmStep?.delta ?? Math.min(0.075, orbitSeconds);
    liveSun?.restore();
    if(pairClock){
      if(waitingForPair){request=requestAnimationFrame(draw);return;}
      liveSun?.update(camera,actor,0,null,false,false);
      lastTime=time;
      const t=pairClock(time);
      setWind(t);
      updateFeatherLight(false,camera.position,origin,origin,false,plumage.light);
      vaneMicrostructure?.update(.2);
      pair.draw(t,camera.aspect);
      confirmPicture();
      if(firstPairFrame){
        performance.mark('pair-rendered');
        firstPairFrame();firstPairFrame=null;
      }
      request=requestAnimationFrame(draw);
      return;
    }
    // Inspect a stroke in rig time. A step always advances exactly one source
    // frame, including at the slowest presentation speed.
    const stepping=Boolean(flightView && flightPaused && advanceFrames);
    if(stepping){
      advanceFrames--;
      flightView.prep=0;
      if(shot){shot.elapsed=shot.duration;}
      dt=1/(120*motionRate()*inProgress.speed);
    }
    if(flightView && flightPaused && !stepping){
      lastTime=time;
      updateCamera(dt,orbitSeconds,true);
      // Pause during the initial pullback must still allow an orbit
      // once the camera has arrived, even with the rig clock frozen.
      if(flightView.prep>0&&!shot){flightView.prep=0;controls.enabled=true;}
      if(keepHeldPicture()){
        request=requestAnimationFrame(draw);
        return;
      }
      const view=mountedCamera();
      updateFeatherLight(false,view.position,detailTarget,actor.position,false,plumage.light);
      liveSun?.update(view,actor,mixer?.time??0,null,isFlying(),true,flightView.bank);
      daylightField?.update(liveSun?.glint??0,false);
      eyeOptics?.update(view,mixer?.time??0);
      macroLens?.prepare(view,Infinity);
      renderer.render(scene,view);
      Object.assign(mainPass,renderer.info.render);
      macroLens?.finish();
      flightShutter?.expose(view,0,false);
      confirmPicture();
      request=requestAnimationFrame(draw);
      return;
    }
    if(stepping)refreshHeld();
    if (flightView && dt>0 && !stepping && !cinema) {
      // Filter occasional missed refreshes instead of jumping half a stroke in
      // one paint. Carry the difference forward over the following frames.
      const clock=flightView;
      clock.interval=clock.interval ? THREE.MathUtils.lerp(clock.interval,dt,.24) : dt;
      const budget=dt+clock.residual;
      dt=THREE.MathUtils.clamp(clock.interval+.18*(budget-clock.interval),.001,1/26);
      clock.residual=THREE.MathUtils.clamp(budget-dt,-.030,.030);
    }
    lastTime = time;
    if (mixer) {
      const previewTime = flightView ? Math.min(dt, flightView.prep) : 0;
      if (flightView) flightView.prep -= previewTime;
      glideWings?.restore();
      restoreOverlays();
      const prepMotionTime = previewTime * motionRate();
      let poseTime = 0;
      let remaining = dt - previewTime;
      const bank=flightView?.bank;
      if(bank && guided && !reducedMotion && !stepping && !inProgress.returnSpeed && remaining>0){
        remaining=bank.step(remaining)/(motionRate()*inProgress.speed);
      }
      while (remaining > 1e-10) {
        // Re-evaluate at clip boundaries: a queued hop can start on the same
        // frame that a landing ends. The rig and travel use the same clock.
        const rate = motionRate();
        const atBoundary = inProgress ? (inProgress.duration - inProgress.elapsed) / (inProgress.speed * rate) : remaining;
        const step = Math.min(remaining, atBoundary);
        const motionStep = step * rate;
        prepareStroke(motionStep);
        mixer.update(motionStep);
        if(bank&&isFlying())bank.advance(motionStep*inProgress.speed);
        advance(motionStep);
        poseTime += motionStep;
        remaining -= step;
      }
      const birdTime = prepMotionTime + poseTime;
      holdPlantedBlend(poseTime);
      glideWings?.settleTorso(action, inProgress?.glideWeight, overlays);
      const voice = voiceClock?.() ?? null;
      const stance = fieldBehavior?.(poseTime, voice, reducedMotion || Boolean(wingStudy), focus, inProgress, filmStep?.frame.bearing);
      const flightPose=wingStudy?.movement??inProgress;
      flightBody?.update(flightPose,action,flightTiming,mixer.time,reducedMotion,Boolean(wingStudy),stance);
      setPortraitRump?.update(poseTime);
      if (voice?.nod && !isFlying() && !wingStudy) overlay(head, headPitchAxis, voice.nod);
      currentGape = voice ? voice.jaw : THREE.MathUtils.lerp(currentGape, voiceClock ? 0 : gape, 1 - Math.exp(-dt * 42));
      if (mandible && openJaw && currentGape > 0.0005) {
        overlays.set(mandible, mandible.quaternion.clone());
        mandible.quaternion.slerp(openJaw, currentGape);
      }
      respiration?.update(dt, voice ?? (voiceClock ? null : gape), reducedMotion, birdTime);
      updateFlightLegs?.(flightPose,action,flightTiming);
      ruffleTime+=birdTime;
      const airborne = isFlying() || Boolean(wingStudy);
      perchedLoft = wingStudy?0:THREE.MathUtils.damp(perchedLoft, airborne ? 0 : 1, airborne ? 7 : 4, birdTime);
      const {shoulder, belly}=plumage.tracts;
      updateShoulderRuffle(ruffleTime, perchedLoft, shoulder.loft/100, shoulder.response/100);
      ventralRuffle?.update(ruffleTime, perchedLoft, belly.loft/100, belly.response/100);
      for (const tract of liftingSurfaces) {
        const t=ruffleTime-tract.delay;
        let ruffle=0;
        if (t>0 && t<1.44) {
          const lift=THREE.MathUtils.smoothstep(t,0,.25)*(1-THREE.MathUtils.smoothstep(t,.36,1.44));
          ruffle=lift*(1+.09*Math.sin((t-.25)*18)*Math.exp(-3*Math.max(0,t-.25)));
        }
        // Body expansion changes the pitch of the vanes slightly. The
        // explicitly triggered shake travels from the crown to the flanks.
        const passive=reducedMotion || airborne ? 0 :
          Math.max(0,tract.weights[tract.chest] ?? 0)*tract.breathResponse
          + (tract.weights[tract.throat] ?? 0)*tract.voiceResponse;
        const resting = tract.restLift * perchedLoft * tract.groom.loft/100 + passive;
        const travel = tract.ventral ? .10 : 1.06-resting;
        tract.weights[tract.lift] = resting+travel*Math.min(1,ruffle)*tract.groom.response/100;
      }
      wingFlex.update(action, inProgress);
      glideWings?.update(action, inProgress?.glideWeight, inProgress?.glideProgress, attitude.rotation.x);
      if(inProgress?.glideWeight)wingFlex.updateGlide();
      if(cinema){
        if (!filmStep.render) return;
        actor.updateWorldMatrix(true,true);
        cinema.compose({camera, actor, attitude, bird, eyes:eyeNodes, feet, focusAt:visualTarget,
          target:controls.target, state:inProgress, plumage, frame:filmStep.frame});
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
      } else updateCamera(dt,orbitSeconds);
    }
    const wide = Boolean(flightView && !wingStudy && camera.position.distanceTo(controls.target) > .29);
    if (!cinema && !shouldPresentFlight(time, wide && isFlying() && !reducedMotion && !flightPaused)) {
      // The simulation and camera have advanced. Accumulate their elapsed time
      // for the next exposure against the previous actually rendered palette.
      deferredExposure += dt;
      request = window.requestAnimationFrame(draw);
      return;
    }
    featherGuides?.update(visibleSide);
    const view=mountedCamera();
    setWind(mixer?.time??0);
    // Final view for optical detail.
    updateFeatherLight(!cinema&&(focus === 'feathers' || focus === 'crown' || focus === 'foot') && !flightView, view.position, detailTarget, actor.position, Boolean(wingStudy),plumage.light);
    if(cinema)cinema.light({key,scene,camera:view,renderer});
    else liveSun?.update(view,actor,mixer?.time??0,wingStudy,flightView&&isFlying(),flightPaused,flightView?.bank);
    daylightField?.update(cinema?.glint??liveSun?.glint??0,Boolean(wingStudy));
    // A sparse film seek can move the actor by metres between exposures.
    // updateWorldMatrix alone doesn't refresh attached inverse bind matrices
    // in SkinnedMesh. Update them before sampling any candidate follicles.
    if(bird&&!clearance){bird.updateWorldMatrix(true,false);bird.updateMatrixWorld(true);}
    sky?.update();
    // A sparse proof, seek or cut has no preceding exposure to fade from.
    const cut=cinema&&Math.abs(filmStep.frame.screenTime-lastExposure)>.045;
    macroDetail?.update(view,detailTarget,cut?1:dt,focus==='surface'?surfaceHit:null);
    vaneMicrostructure?.update(view.position.distanceTo(detailTarget));
    // A close-up can be the first rendered frame. The reflection probe
    // temporarily pauses shadow updates, but PCF needs a real comparison
    // texture even on that first pass, before the main camera has run.
    if (!key.shadow.map && renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate=true;
    eyeOptics?.update(view, mixer?.time ?? 0);
    // Bring the near clip forward for the wider flight framing. At 40 cm the
    // original 1 mm near plane quantized neighbouring vane depths together.
    const near = Math.min(.075, Math.max(.00045, view.position.distanceTo(detailTarget) * .19 - .012));
    if (!clearance && Math.abs(near-view.near) > .00001) {
      view.near=near;
      view.updateProjectionMatrix();
    }
    // At the wide flight framing the contour shell and flight vanes resolve the
    // shadow. The tiny overlying facial and body feather lips occupy fractions
    // of a shadow texel and otherwise write unstable pin-sized occlusions.
    // The finite rail leaves the telephoto focal area during the first
    // straight. Omit it before a tracking bank can reveal the back of the set.
    if(flightView)fence.visible=!inProgress?.curve ||
      inProgress.elapsed<.17 || inProgress.duration-inProgress.elapsed<.18;
    trackToes?.();
    setWideFlightDetail(wide && !flightPaused && !cinema);
    macroLens?.prepare(view,wingStudy || flightView ? Infinity : clearance?.state.working??Infinity);
    cinema?.prepare?.(view);
    renderer.render(scene, view);
    confirmPicture();
    Object.assign(mainPass,renderer.info.render);
    macroLens?.finish();
    // Sparse proof stills may jump over many simulated ticks. Their old
    // palette is not a one-frame motion vector. Never smear a new still
    // using the last rendered pose from a different instant in the shot.
    if(cinema){
      const screen=filmStep.frame.screenTime;
      if(!cinema.prepare&&screen-lastExposure>1.01/60)flightShutter?.expose(view,0,false);
      lastExposure=screen;
    }
    if(!cinema?.prepare)flightShutter?.expose(view, dt + deferredExposure, !filmStep?.frame?.physicalShutter && isFlying() && !wingStudy && !reducedMotion && !flightPaused);
    deferredExposure = 0;
    if(cinema) cinema.finish({renderer,camera,eyeOptics,macroDetail});
    else request = requestAnimationFrame(draw);
  }

  // A sequence of large geometry jobs in one promise can block scrolling,
  // keyboard travel and the notebook link long after the transfer finishes.
  // Offer the event loop a turn between batches, without sleeping on a timer.
  let sliceStart=0;
  async function checkpoint(){
    if(cinema)return;
    if(performance.now()-sliceStart>14){
      if(globalThis.scheduler?.yield)await globalThis.scheduler.yield();
      else await new Promise(done=>setTimeout(done,0));
      sliceStart=performance.now();
    }
    if(studyClosePromise)await waitForStudyClose();
    if(lostGraphics)await lostGraphics;
    if(disposed){
      if(bird&&!bird.parent)disposeTree(bird);
      throw Error('Viewer closed during preparation');
    }
  }
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loadFieldModel(loader,assetURL('robin.glb'),import.meta.env.VITE_ROBIN_EDITION,onLoadProgress).then(async ({ scene: model, animations,refine }) => {
    refineMaps=refine;
    if (studyClosePromise) await waitForStudyClose();
    const [slab,skyData,lightData,wingData]=await Promise.all([solarResponse,skyResponse,irradiance,shoulder]);
    if (disposed) {
      slab?.dispose();
      disposeTree(model);
      return;
    }
    bird = model;
    performance.mark('shape-start');
    restoreLegs=finishLegs(bird);
    restoreBill=finishBill(bird);
    correctWingSurface(bird);
    await checkpoint();
    await refinePlumageAppearance(bird,cheeks??undefined,cinema?null:checkpoint);
    await checkpoint();
    updateShoulderRuffle = createShoulderRuffle(bird);
    await checkpoint();
    ventralRuffle = createVentralRuffle(bird);
    await checkpoint();
    // Build moving shoulder coverts before chaining skinning and keratin
    // shaders. They are hidden when folded, including in the paired take.
    performance.mark('wing-start');
    const wingBuild=buildWingFlex(bird,animations);
    let step=wingBuild.next();
    while(!step.done){await checkpoint();step=wingBuild.next();}
    wingFlex=step.value;
    await checkpoint();
    streamlineSkinning(bird);
    attitude.add(bird);
    for (const side of ['L','R']) {
      eyeNodes[side] = locateNode(bird, `Globe.${side}`) ?? locateNode(bird, `Blink.${side}`);
      feet[side] = locateNode(bird, `Foot.${side}`);
    }
    performance.mark('sky-start');
    sky=fitSky(bird,skyData);
    registerShoulderVisibility(bird,wingData);
    vaneMicrostructure = createVaneMicrostructure(bird,plumage);
    disposeTransmission=lightFeathers(bird);
    // All shape keys must be installed before cloning shared buffers.
    await checkpoint();
    flightBody = createFlightBody(bird,attitude,overlay,legOrigins);
    await checkpoint();
    updateFlightLegs = createFlightLegs(bird,attitude,overlay);
    trackToes=toeOcclusion(bird,fence);
    if(!cinema){
      // Three computes a complete skinned pose on the CPU the first time
      // an object needs a sorting centre, even when frustum culling is off.
      // Opaque parts use the depth buffer. Their rest centre is sufficient
      // for the front-to-back optimisation, in both perch and pair scenes.
      // Keep transparent layers, custom picking and camera bounds separate.
      bird.traverse(part=>{
        if(!part.isSkinnedMesh||!part.geometry.boundingSphere||part.boundingSphere)return;
        if(Array.isArray(part.material)||part.material.transparent||part.material.transmission>0)return;
        part.boundingSphere=part.geometry.boundingSphere.clone();
      });
    }
    makePair = courtshipFactory(bird);
    restoreMouth=articulateOralFolds(bird);
    eyeOptics = createEyeOptics(bird,renderer,scene,eyeNodes,cinema?512:256);
    await checkpoint();
    performance.mark('surface-start');
    if(!cinema)clearance=createClearance(bird);
    if(!cinema)liveSun=createLiveSun(bird,scene,renderer,key,slab);
    bird.traverse(m=>{
      if(!m.isSkinnedMesh||m.geometry.userData.pedalSurface!=='skin')return;
      const chart=m.geometry.attributes.podotheca;
      for(const [side,id] of [['L',3],['R',-3]]){
        let score=Infinity;
        for(let i=0;i<chart.count;i++){
          if(chart.getW(i)!==id)continue;
          const d=(chart.getZ(i)-.314)**2+.01*(1-chart.getX(i));
          if(d<score){toeTargets[side]={m,i};score=d;}
        }
      }
    });
    const surface=locateNode(bird,'Continuous contour surface');
    if (surface?.isSkinnedMesh) {
      const positions=surface.geometry.attributes.position;
      const point=new THREE.Vector3();
      for (const [name,x,y,z] of [['crown',-.019,.083,.012],['feathers',-.019,.036,.015]]) {
        contourTargets[name]={};
        for (const [side,sign] of [['L',1],['R',-1]]) {
          const aim=new THREE.Vector3(x,y,sign*z);
          let best=Infinity,index=0;
          for(let i=0;i<positions.count;i++){
            const distance=point.fromBufferAttribute(positions,i).distanceToSquared(aim);
            if(distance<best){best=distance;index=i;}
          }
          contourTargets[name][side]={surface,index};
        }
      }
    }
    bird.traverse((object) => {
      if (!object.isMesh) return;
      texturedSurfaces.set(object,object.material);
      // The alternate topology references the same positions, skin weights,
      // colours, UVs and shape keys. It is used only after the camera pulls back.
      const detail=object.userData.flightDetail;
      if(detail && object.geometry.index){
        let src;
        if(Uint8Array.fromBase64)src=Uint8Array.fromBase64(detail.indices);
        else{
          const raw=atob(detail.indices);
          src=new Uint8Array(raw.length);
          for(let i=0;i<raw.length;i++)src[i]=raw.charCodeAt(i);
        }
        const indices=new Uint32Array(detail.count);
        MeshoptDecoder.decodeIndexBuffer(new Uint8Array(indices.buffer),indices.length,4,src);
        flightDetailMeshes.push({geometry:object.geometry,rest:object.geometry.index,
          flying:new THREE.BufferAttribute(indices,1)});
      }
      const morph=object.morphTargetDictionary;
      if (morph && 'Contour feather lift' in morph) {
        const cranial=object.name.includes('crown'), breast=object.name.includes('breast');
        liftingSurfaces.push({
          groom:plumage.tracts[featherTract(object.name)]??NATURAL,
          ventral: object === ventralRuffle?.mesh || Boolean(object.userData.midlineFeathers),
          weights:object.morphTargetInfluences, lift:morph['Contour feather lift'],
          chest:morph['Sternal breathing'], throat:morph['Vocal throat'],
          delay: cranial ? 0 : breast ? .085 : .16,
          restLift: cranial ? .23 : breast ? .34 : .29,
          breathResponse: cranial ? .012 : breast ? .10 : .05,
          voiceResponse: cranial ? .024 : breast ? .095 : .015,
        });
      }
      // The fine ventral ribbons are narrower than a shadow-map texel. In the
      // macro view their crossings would otherwise flicker as harsh dark dots.
      // At the widest flight framing these subordinate barb and orbital layers
      // fall below a display pixel. The overlying contour-relief feathers keep
      // their actual shape, colour and silhouette throughout the flight.
      if (/^(Orbital_coverts|Facial_plumage|Contour_feather_barbs_and_loose_fringes|Ventral_contour_.*barbs_and_loose_fringes)/.test(object.name)) {
        distantFringes.push(object);
      }
      const fineBarbs = object.name.includes('barbs_and_loose_fringes');
      // The tightly packed head vanes already carry variation in their pigment.
      // Their sub-texel lips should not stamp a second, jagged outline on each other.
      const faceVanes = object.name.startsWith('Facial_plumage') || object.name==='Face_|_rictal_bristles';
      object.castShadow = !fineBarbs && !faceVanes;
      object.receiveShadow = !fineBarbs;
      if(object.castShadow && /^(Contour_relief|Contour_feather_barbs|Orbital_coverts|Ventral_contour|Lores_|Periocular_|Bill_.*lingual)/.test(object.name)) flightShadowDetails.push(object);
      if (object.isSkinnedMesh) object.frustumCulled = false;
    });
    await checkpoint();
    performance.mark('stroke-start');
    featherGuides = createFeatherGuides(bird,scene);
    respiration = createRespiration(bird);
    glideWings = createGlideWings(bird);
    macroDetail = createMacroDetail(bird,plumage,renderer);
    flightShutter = createFlightShutter(renderer,scene,bird);
    flightTiming = bird.userData.wingTiming ?? {
      hz: 14.65, takeoff: 3.675,
      clipStarts: { [CLIP_NAMES.launch]: 410 / 120, [CLIP_NAMES.wingbeats]: 472 / 120, [CLIP_NAMES.land]: 548 / 120 },
    };
    mixer = new THREE.AnimationMixer(bird);
    for (const [key, name] of Object.entries(CLIP_NAMES)) {
      const clip = animations.find((item) => item.name === name);
      if (clip) {
        // The 120 Hz crop is almost six wingbeats long. End at an exact
        // whole stroke so repeated playback cannot accumulate phase slip.
        const cycles = Math.max(1, Math.floor(clip.duration * flightTiming.hz));
        const span = key === 'wingbeats' ? Math.min(clip.duration, cycles / flightTiming.hz) : clip.duration;
        if (['launch','wingbeats','land'].includes(key)) smoothFlightTracks(clip);
        const motion = configureClip(clip, span);
        clips.set(key, motion);
      }
    }
    head = locateNode(bird, 'Head');
    if (head) {
      head.worldToLocal(attitude.localToWorld(billAnchor));
      headPitchAxis.applyQuaternion(head.getWorldQuaternion(jointRotation).invert());
    }
    mandible = locateNode(bird, 'Mandible');
    for (const side of ['L', 'R']) {
      wingNodes[side] = locateNode(bird, `Wing.${side}`);
      studyBones[side] = {
        shoulder: wingNodes[side],
        primary: locateNode(bird, `P07.${side}`),
        secondary: locateNode(bird, `S06.${side}`),
        alula: locateNode(bird, `Alula.${side}`),
      };
    }
    if (mandible) openJaw = jawOpening(animations.find((item) => item.name === CLIP_NAMES.idle), mandible.quaternion);
    if (!clips.has('idle') || !clips.has('launch') || !clips.has('land') || !clips.has('wingbeats')) {
      onError(new Error('The robin file is missing its required motion clips.'));
      return;
    }
    const portrait=fencePortrait(bird, animations.find(clip=>clip.name===CLIP_NAMES.hop));
    if (portrait) clips.set('portrait', portrait);
    fieldBehavior = createFieldBehavior(bird, attitude, overlay, mixer.clipAction(clips.get('idle').pose),
      portrait && mixer.clipAction(portrait.pose), clips.get('blink')?.pose);
    startPose('idle', { loop: true, fade: 0 });
    cinema?.setup({renderer,scene,bird,camera});
    const grip=fence.getObjectByName('Fence | split grip rail');
    if(!cinema){
      shapePerch(grip,{interactive:true});
      for(const piece of fence.children)piece.visible=piece===grip;
    }
    addBarkGrowth(grip);
    daylightField=fitDaylight(bird,grip,lightData,cinema?.bounce,groveLight);
    visualTarget(followed);
    cameraShot('body', true);
    if(!cinema)onPrepare?.();
    await checkpoint();
    performance.mark('materials-start');
    if (studyClosePromise) await waitForStudyClose();
    if (disposed) return;
    if(cheeks)await cheeks.ready;
    if(lostGraphics)await lostGraphics;
    if(disposed)return;
    if(cinema)await flightShutter.prepare();
    if(cinema)await renderer.compileAsync(scene,camera);
    else await macroLens.compile(scene,camera);
    performance.mark('materials-ready');
    if(lostGraphics)await lostGraphics;
    if (studyClosePromise) await waitForStudyClose();
    if(disposed) return;
    // Only the perch needs to be ready for the first draw. Start compiling
    // the velocity pass after it is visible. Flight can run without blur
    // while a slower driver links the optional program.
    if(!cinema){
      macroLens.prepare(camera,Infinity);
      renderer.render(scene,camera);
      macroLens.finish();
      confirmPicture();
      performance.mark('perch-rendered');
      interactive=true;
    }
    onReady({
      canRuffle: liftingSurfaces.length>0,
      clips: animations.map((clip) => clip.name),
      eyeControls: Boolean(locateNode(bird, 'Globe.L') && clips.has('blink') && clips.has('look')),
      responsiveSurfaces: respiration.surfaces,
    });
    if(!cinema&&!studyClosePromise)request=requestAnimationFrame(draw);
    if(!cinema)requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(disposed)return;
      cheeks?.start(refreshMaps);
      refineMaps?.start(refreshMaps);
      flightShutter.prepare().catch(()=>performance.mark('unavailable-shutter'));
    }));
  }).catch(error => {
    if (!disposed) onError(error instanceof Error ? error : new Error('The robin model could not load.'));
  });

  function clayFor(material) {
    if(!clayMaterials.has(material.side)) {
      clayMaterials.set(material.side,new THREE.MeshStandardMaterial({
        color:0xb4afa5,roughness:.9,side:material.side,
      }));
    }
    return clayMaterials.get(material.side);
  }
  function setClayView(show) {
    refreshHeld();
    macroDetail?.setClay(show);
    for (const [mesh,original] of texturedSurfaces) {
      mesh.material=show?(Array.isArray(original)?original.map(clayFor):clayFor(original)):original;
    }
  }
  return {
    play,
    stop,
    // Offline film control. Advance the real rig even on frames excluded from a proof.
    frame: cinema ? (frame,delta,render=true) => {
      if(flightView)flightView.prep=0;
      focus=frame.focus || 'body';
      visibleSide='L';
      draw(1000*(frame.time+1),{frame,delta,render});
    } : undefined,
    setPair, resetPerch,
    setFraming(mode){pair?.setMode(mode);},
    pauseFlight(pause){
      refreshHeld();
      flightPaused=Boolean(flightView && pause);
      if(!flightPaused){
        if(flightView)flightView.rejoin=false;
        advanceFrames=0;
      }
      setFlightResolution(Boolean(flightView && !flightPaused));
      if(flightPaused)setWideFlightDetail(false);
    },
    stepFlight(){if(flightView && flightPaused)advanceFrames++;},
    setFlightRate(rate){
      guided=rate==='sunwing';
      flightFactor=guided?1:THREE.MathUtils.clamp(Number(rate)||1,.2,3.125);
    },
    followFlight(on){
      refreshHeld();
      followPath=on;
      if(flightView){
        flightView.manualDolly=false;flightView.manualOrbit=false;flightView.locked=false;
        flightView.rejoin=flightPaused&&on;
      }
    },
    snapshot(measure=false){
      const state=flightView?inProgress:null;
      return {
        lens:measure&&clearance?{...clearance.state,aperture:macroLens?.active,focusKey:focus,anchor:focus==='surface'?surfaceHit?.object.name:undefined}:undefined,
        time:mixer?.time??0, flight:state&&{key:state.key,elapsed:state.elapsed,duration:state.duration,
          paused:flightPaused,tracking:followPath&&!flightView.manualOrbit&&!flightView.manualDolly,
          glide:state.glideWeight??0,hz:state.strokeHz??flightTiming?.hz,
          tips:measure?featherGuides?.boundsInView(clearance?.lens??camera):undefined,
          phase:THREE.MathUtils.euclideanModulo(((flightBody?.state.sourceTime??0)-flightTiming.takeoff)*flightTiming.hz,1),
          lift:Math.max(flightBody?.state.drive??0,flightBody?.state.flare??0),
          directedTime:flightView.bank?.display,light:liveSun?.glint??0,
          rate:guided&&flightView.bank&&!state.returnSpeed?flightView.bank.rate:motionRate()*state.speed,
          speed:state.airspeed,bank:attitude.rotation.x,position:actor.position.toArray()},
        pair:pairClock?pair.diagnostics():null,
        grove:measure?groveStats:undefined,
        sunlight:measure?liveSun?.stats:undefined,
        render:{...(state&&mainPass.calls?mainPass:renderer.info.render),...renderer.info.memory},
      };
    },
    setSlowMotion(enabled) { slowMotion = Boolean(enabled); },
    orbitBy,inspectPoint,
    lookAt: (name) => cameraShot(name, false),
    zoomBy,
    resetView: () => cameraShot('body', true),
    openWingStudy,
    closeWingStudy,
    seekWingStudy,
    showWingStudySide,
    setClayView,
    setStudyOpen,
    ruffle: () => { ruffleTime=0; },
    inspectTract(id,frame){cameraShot(frame==='body'?'body':TRACTS[id].focus,false,true);},
    plumageChanged(id){refreshHeld();macroDetail?.groomChanged(id);vaneMicrostructure?.sync();},
    inspectPlumage(){
      const view=clearance?.lens??camera;
      const height=2*(clearance?.state.focus||controls.getDistance())*Math.tan(THREE.MathUtils.degToRad(view.getEffectiveFOV()/2));
      return {pixelsPerMM:canvas.clientHeight/(height*1000),feathers:macroDetail?.inspect().feathers};
    },
    setFeatherGuides: (show) => { refreshHeld();if(featherGuides)featherGuides.active=show; },
    setGape: (value) => { gape = THREE.MathUtils.clamp(Number(value) || 0, 0, 1); },
    setVoiceClock: (provider) => { voiceClock = typeof provider === 'function' ? provider : undefined; },
    dispose() {
      disposed = true;
      firstPairFrame?.();firstPairFrame=null;
      cheeks?.dispose();
      refineMaps?.dispose();
      resolveStudyClose?.();
      studyClosePromise = resolveStudyClose = undefined;
      cancelAnimationFrame(request);
      resize.disconnect();
      visibility?.disconnect();
      canvas.removeEventListener('webglcontextlost',contextLost);
      canvas.removeEventListener('webglcontextrestored',contextRestored);
      resolveGraphics?.();
      motionPreference.removeEventListener('change', updateMotionPreference);
      cameraKeys.dispose();
      mixer?.stopAllAction();
      controls.dispose();
      canvas.removeEventListener('pointermove',recordCursor);
      canvas.removeEventListener('pointerdown',recordCursor);
      canvas.removeEventListener('wheel',recordCursor,true);
      featherGuides?.dispose();
      daylightField?.dispose();cinema?.dispose();
      macroDetail?.dispose();
      macroLens?.dispose();
      pair?.dispose();
      setClayView(false);
      liveSun?.dispose();
      eyeOptics?.dispose();
      vaneMicrostructure?.dispose();
      sky?.dispose();
      flightShutter?.dispose();
      for(const material of clayMaterials.values()) material.dispose();
      restoreLegs?.();
      restoreMouth?.();
      restoreBill?.();
      disposeTree(scene);
      if (scene.background?.isTexture) scene.background.dispose();
      scene.environment?.dispose();
      disposeTransmission?.();
      disposeBackdrop();
      key.shadow.map?.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}

function disposeTree(root) {
  const resources = new Set();
  root.traverse((object) => {
    if (!object.isMesh && !object.isPoints) return;
    resources.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!material) continue;
      resources.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
    }
  });
  resources.forEach((resource) => resource?.dispose());
}
