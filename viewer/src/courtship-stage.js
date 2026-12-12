import {createClearance} from './camera-clearance.js';
import {Group,MathUtils,PerspectiveCamera,Vector3} from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createCourtshipActors} from './courtship-actors.js';
import {createCourtshipNest} from './courtship-nest.js';
import {createEyeOptics} from './eye-optics.js';
import {dressRobin,portraits} from './courtship-plumage.js';

export const beats = [
  [0, 'A spring song'],[6,'One loose end'],[12,'Breakfast'],
  [377/24,'The handoff'],[525/24,'A second look'],[610/24,'Together'],
];
export const beatAt=t=>beats.findLastIndex(([start])=>t>=start);

// Capture the rest skeleton before the first mixer evaluation. Three's
// SkeletonUtils clones bones and weights while retaining shared GPU buffers.
export function courtshipFactory(model){
  const male=clone(model);
  function isolateEyes(bird){
    const variants=new Map();
    bird.traverse(o=>{
      if(!o.isMesh)return;
      o.frustumCulled=false;
      const m=o.material;
      if(/^(Eye \||Periocular coverts)/.test(m.name)){
        if(!variants.has(m))variants.set(m,m.clone());
        o.material=variants.get(m);
      }
      const fine=/^(Contour_relief|Contour_feather_barbs|Ventral_contour|Orbital_|Facial_|Lores_|Periocular|Third_eyelid)/.test(o.name);
      o.castShadow=!fine && !m.transparent;
      o.receiveShadow=!o.name.includes('barbs');
    });
    bird.updateMatrixWorld(true);
  }
  isolateEyes(male);
  return (options)=>{
    const female=clone(male);
    isolateEyes(female);
    return createStage({...options,male,female});
  };
}

function finish(model,scene,renderer,portrait){
  const restorePlumage=dressRobin(model,portrait);
  const eye=createEyeOptics(model,renderer,scene,{
    L:model.getObjectByName('GlobeL'),R:model.getObjectByName('GlobeR'),
  });
  const lifts=[];
  model.traverse(o=>{
    const w=o.morphTargetInfluences, d=o.morphTargetDictionary;
    if(!w || !d)return;
    for(const [name,index] of Object.entries(d)){
      if(name==='Contour feather lift'){
        const cheek=o.name.includes('crown_and_cheek');
        lifts.push({w,index,ready:cheek?portrait.cheek:portrait.body,response:cheek?.26:.45});
      }
      if(name.startsWith('Ventral ruffle'))
        lifts.push({w,index,ready:.05+.34*portrait.body,response:.42});
    }
    if(o.name.startsWith('Folded_wing_|_overlapping_')){
      const covert=o.name.endsWith('coverts');
      lifts.push({w,index:0,ready:portrait.shoulder*(covert?.82:1),response:covert?.49:.39});
    }
  });
  return {
    update(camera,t,amplitude){
      for(const {w,index,ready,response} of lifts)w[index]=ready+response*amplitude;
      eye?.update(camera,t);
    },
    invalidate(){eye?.invalidate();},
    dispose(){
      eye?.dispose();
      restorePlumage();
      const rigs = new Set();
      model.traverse(n=>{if(n.skeleton)rigs.add(n.skeleton);});
      for(const rig of rigs)rig.dispose();
    },
  };
}

const ease=MathUtils.smootherstep;
const pos=new Vector3(), dir=new Vector3();
export function frameCourtship(camera,orbit,t,beat,mode){
  // Lens designs in millimetres of horizontal and vertical coverage, fitted
  // independently so portrait windows keep both eyes inside the frame.
  let width,height,tilt,yaw;
  if(mode==='wide'){
    pos.set(t<6?.031:t<12?-.045:.017,.036,.02);
    width=t<12?.245:.408;height=.185;tilt=.2;yaw=-.075;
  }else if(beat===0){
    pos.set(.028,.069,0);
    width=.116;height=.081;tilt=.038;yaw=-.115;
  }else if(beat===1){
    pos.set(-.031,.035,.029);
    width=.157;height=.128;tilt=.39;yaw=-.22;
  }else if(beat===2){
    const a=ease(t,13.9,15.69);
    pos.set(.030-.03*a,.046,.002);
    width=.391-.061*a;height=.164;tilt=.147;yaw=.035;
  }else if(beat===3||beat===4){
    const u=ease(t,15.75,17.96)-ease(t,19.3,21.6);
    pos.set(0,.063-.002*u,0);
    width=.17-.048*u;height=.108-.035*u;tilt=.028;yaw=-.012;
  }else{
    const u=ease(t,26.8,30.2);
    // Re-centre as the pair turn toward the cup. Leave breathing room
    // beyond the flared tail on the right, including square viewports.
    pos.set(-.005+.007*u,.044-.012*u,.017+.014*u);
    width=.256+.076*u;height=.151+.070*u;tilt=.16+.16*u;yaw=.05;
  }
  const d=Math.max(height,width/camera.aspect)/(2*Math.tan(Math.PI*camera.fov/360));
  dir.set(yaw,tilt,1).setLength(d);
  orbit.target.copy(pos);
  camera.position.copy(pos).add(dir);
  orbit.update();
}

function createStage({male,female,scene,renderer,clips,bank,canvas,onOrbit,setWideFlightDetail,macroLens}){
  const root=new Group();
  root.name='What We Build Together';
  scene.add(root);
  const actors=createCourtshipActors({root,male,female,clips,bank});
  const left=finish(female,scene,renderer,portraits.sorrel);
  const right=finish(male,scene,renderer,portraits.bracken);
  const nest=createCourtshipNest(root);
  const camera=new PerspectiveCamera(24,1,.008,40);
  const orbit=new OrbitControls(camera,canvas);
  const guard=createClearance(male,female),aim=new Vector3();
  let view=camera;
  orbit.minDistance=.006;
  orbit.maxDistance=1.38;
  orbit.enableDamping=false;
  orbit.enablePan=false;
  orbit.rotateSpeed=.67;
  orbit.zoomSpeed=.8;
  const fringe=[];
  root.traverse(mesh=>{
    if(/^(Orbital_coverts|Facial_plumage|Contour_feather_barbs_and_loose_fringes|Ventral_contour_.*barbs_and_loose_fringes)/.test(mesh.name))fringe.push(mesh);
  });
  // All three rigs share vertex buffers and one index set. Select by focus distance.
  let dirty=2, width=0, height=0;
  orbit.addEventListener('change',()=>{dirty=2;});
  let mode='cut',sampleTime=-1,previous=-1,landmarks=null;
  orbit.addEventListener('start',()=>{mode='free';onOrbit();});
  function show(active){
    root.visible=active; orbit.enabled=active;
    if(active){mode='cut';previous=-1;dirty=2;}
  }
  return {
    root,show,
    invalidate(){dirty=2;left.invalidate();right.invalidate();},
    setMode(next){mode=next;dirty=2;},
    draw(t,aspect){
      if(width!==canvas.width||height!==canvas.height){
        dirty=2;width=canvas.width;height=canvas.height;
      }
      if(!dirty && t===sampleTime && aspect===camera.aspect)return;
      const beat=beatAt(t);
      if(camera.aspect!==aspect){
        camera.aspect=aspect;
        camera.updateProjectionMatrix();
      }
      if(mode==='free' && previous!==beat && (previous<2||beat<2)){
        mode='cut';onOrbit(false);
      }
      if(mode!=='free')frameCourtship(camera,orbit,t,beat,mode);else orbit.update();
      previous=beat;
      const wide=camera.position.distanceTo(orbit.target)>.48;
      setWideFlightDetail(wide);
      for(const mesh of fringe)mesh.visible=!wide;
      landmarks=actors.sample(t);
      nest.sample(t,landmarks);
      if(mode==='free'){
        root.updateMatrixWorld(true);
        view=guard.solve(camera,orbit.target,aim);
      }else view=camera;
      if(beat!==0)left.update(view,t,Math.max(landmarks.flutter,.35*landmarks.swallow));
      if(beat!==1)right.update(view,t,landmarks.settle);
      macroLens?.prepare(view,Infinity);
      renderer.render(scene,view);
      macroLens?.finish();
      sampleTime=t;
      dirty=Math.max(0,dirty-1);
    },
    diagnostics(){
      const points={};
      if(landmarks)for(const [k,p] of Object.entries(landmarks)){
        if(p?.isVector3)points[k]={mm:p.toArray().map(v=>v*1000),ndc:p.clone().project(view).toArray()};
        else points[k]=p;
      }
      return {mode,sampleTime,beat:previous,points,lens:mode==='free'?{...guard.state}:undefined};
    },
    dispose(){
      orbit.dispose();
      left.dispose();right.dispose();nest.dispose();actors.dispose();
      root.removeFromParent();
    },
  };
}
