import {fps,durationFrames,lift,approach,arrival,song,whistle,rigTime,ruffle,focusRole} from './sunwing-cut.js';
import {watch} from './sunwing-watch.js';
import {shapePerch} from './sunwing-perch.js';
import * as T from 'three';
import {createBirdScene} from '../src/scene.js';
import {createPlumageSettings,SUNWING} from '../src/plumage-settings.js';
import {interpolateVoice} from '../src/voice-playback.js';
import {createSunwingLight} from '../src/sunwing-light.js';
import {solarTable} from '../src/solar-table.js';
import {portraitPath,touchdown,direction} from './sunwing-portrait.js';
import {cameraRail} from './sunwing-rail.js';
import {solarRig,keyDirection} from '../src/solar-rig.js';
import {createLens} from './sunwing-lens.js';

const [bank,slab]=await Promise.all([fetch('/assets/repertoire/motion.json').then(r=>r.json()),solarTable()]);
const V=T.Vector3, {smootherstep:ease,clamp}=T.MathUtils;
const sun=keyDirection.clone();
const v=(x,y,z)=>new V(x,y,z).multiplyScalar(.001);
const plumage=createPlumageSettings(SUNWING);
plumage.macroBudget=72;

const _light={direction:sun,strength:0,glint:0,time:0,center:new V()};
let sunlight,lens,ctx,stage,voice,rigIndex=-1,stats={};
const cinema={
  get glint(){return _light.glint;},
  get bounce(){return window.cine?.bounce??.74;},
  setup({renderer,scene,bird}){
    ctx={renderer,scene,bird,aim:solarRig(scene,scene.getObjectByName('Sunlight through the canopy'))};
    // The same grip rail crosses the frame. Leave the distant uprights
    // and lower rail outside this camera's cropped section of the set.
    const grip=scene.getObjectByName('Fence | split grip rail');
    shapePerch(grip);
    grip.parent.children.forEach(o=>{o.visible=o===grip;});
    sunlight=createSunwingLight(bird,{size:1792,layers:4,taps:12,detailed:true,slab});
    sunlight.uniforms.swDebug.value=window.cine?.inspect||0;
    lens=createLens(renderer);
  },
  compose({camera,actor,attitude,bird,eyes,feet,focusAt,target,state,frame}){
    const t=frame.time, pos=actor.position;
    const eye=eyes.L.getWorldPosition(new V()),bill=new V();
    if(frame.focus==='bill')focusAt(bill);
    const anchor=pos.clone().add(v(0,59,0));
    const flightT=t-lift,rail=cameraRail(flightT);
    const kicker=rail.glint;
    const e=(a,b)=>ease(flightT,a,b);
    camera.fov=39;
    _light.glint=kicker;
    _light.strength=.235+.534*e(.08,1.77)*(1-e(12.4,13.66))+.231*kicker;
    _light.canopy=1;_light.beam=1.08+1.06*kicker;
    _light.time=rigTime(t);_light.center.copy(anchor);
    const key=frame.focus;
    target.copy(anchor).add(v(rail.x,rail.y,rail.z));
    // Shift along the rolled image vertical as the upper primaries open.
    // A world-Y nudge goes almost straight down the lens on the low pass.
    const room=rail.room;
    const up=new V(0,1,0).applyAxisAngle(new V(0,0,1),rail.roll)
      .applyAxisAngle(new V(1,0,0),-rail.el).applyAxisAngle(new V(0,1,0),rail.az);
    target.addScaledVector(up,-.009*room);
    const args={target,bill,eye,feet,pos,rail};
    const shot=t<lift ? portraitPath(t,args) : t>=approach ? touchdown(t,args) :
      {arm:direction(rail.az,rail.el),dist:rail.dist,roll:rail.roll,focus:rail.dist,
       aperture:0,power:119-38*kicker,angle:7};
    const {arm,dist,roll}=shot;
    camera.position.copy(target).addScaledVector(arm,dist);
    camera.up.set(0,1,0);
    camera.lookAt(target);
    camera.rotateZ(roll);
    Object.assign(plumage.light,{power:shot.power,angle:shot.angle});
    _light.focus=shot.focus;
    _light.target=target;_light.eye=camera.position;
    _light.reach=dist;
    _light.aperture=shot.aperture*(window.cine?.iris??1);
    stats={ankle:feet.L.getWorldPosition(new V()).toArray(),footFar:feet.R.getWorldPosition(new V()).toArray(),t:frame.screenTime,dist,camera:camera.position.toArray(),target:target.toArray(),depth:_light.focus,yaw:actor.rotation.y,eye:eye.toArray(),glint:kicker,angle:Math.acos(clamp(-arm.dot(sun),-1,1)),focus:key};
  },
  light({key,scene,camera,renderer}){
    ctx.aim(_light);
    sunlight.update(_light,renderer);
    lens.illuminate(scene,camera,_light);
    renderer.toneMappingExposure=1.04-.21*_light.glint;
  },
  prepare(camera){lens.prepare(camera,_light);},
  finish({renderer,camera,eyeOptics,macroDetail}){
    stats.radianceSamples=lens.develop(camera,_light,ctx.scene);
    stats.probe=eyeOptics.captures;
    stats.macro=macroDetail.inspect();
  },
  dispose(){sunlight?.dispose();lens?.dispose();}
};
const create=()=>new Promise((resolve,reject)=>{
  stage=createBirdScene(document.querySelector('main'),{plumage,cinema,onReady:resolve,onError:reject});
});
await create();
while(!ctx.scene.environment||!ctx.scene.getObjectByName('Defocused woodland'))await new Promise(r=>setTimeout(r,50));
stage.setVoiceClock(()=>voice);
const canvas=ctx.renderer.domElement;
// At 60 Hz even a small shutter angle spans a substantial part of a
// passerine wing stroke. Step through it in chronological order. Keep an
// odd count and record the central exposure for the camera and sound tracks.
// A later worker must integrate the same substeps on the way to its chunk.
const temporal=2*Math.floor((clamp(Math.round(window.cine?.flightRays||1),1,97)-1)/2)+1;
const closeTimes=2*Math.floor((clamp(Math.round(window.cine?.macroTimes||1),1,31)-1)/2)+1;
const shutterFraction=clamp(window.cine?.shutter??.26,.04,.99);
let previousTick=-1,exposureStats,exposureState;
function advancePicture(index,show,screenTime){
  const flight=index>=lift*fps+6&&index<=arrival*fps+31;
  // At a discrete command keep both adjacent centre ticks exact. Otherwise
  // the number of shutter samples changes how long the first action runs.
  const launch=index-lift*fps,shake=index-Math.round(ruffle*fps);
  const event=index===0||launch===0||launch===1||shake===-1||shake===0;
  const samples=event?1:flight?temporal:closeTimes;
  const midpoint=(samples-1)/2;
  let center;
  for(let i=0;i<samples;i++){
    const offset=(i-midpoint)*(flight?shutterFraction:(window.cine?.nearShutter??.115))/samples;
    _light.shutter=samples>1?{count:samples,index:i}:null;
    step(index+offset,show,screenTime+offset/fps);
    if(i===midpoint){
      if(show){
        exposureStats=stats;
        exposureStats.shutterSamples=samples;
        exposureState=stage.snapshot(true);
        center=exposureState.flight;
      }else if(index%2===0)center=stage.snapshot(false).flight;
    }
  }
  return center;
}
function step(index,show,screenTime){
  const t=index/fps;
  const focus=focusRole(t);
  if(index===Math.round(ruffle*fps))stage.ruffle();
  if(index===lift*fps+1)stage.play('flight',{speed:1});
  voice=t>=song&&t<song+3.18?interpolateVoice(bank,'breeding_song',t-song):
    t>=whistle&&t<whistle+.82?interpolateVoice(bank,'contact',t-whistle):null;
  const delta=previousTick<0?1/fps:rigTime(t)-rigTime(previousTick/fps);
  previousTick=index;
  stage.frame({time:t,screenTime,focus,bearing:watch(t),physicalShutter:Boolean(_light.shutter)},delta,show);
}
window.film={
  render:async(index,quality)=>{
    if(index<=rigIndex)throw Error('The film clock must advance.');
    const track=[];
    while(rigIndex<index){
      rigIndex++;
      const f=advancePicture(rigIndex,rigIndex===index,rigIndex/fps);
      if(rigIndex%2===0){
        track.push({time:rigIndex/fps,phase:f?.phase??0,glide:f?.glide??0,weight:f?.lift??0});
      }
    }
    const snap=exposureState;
    stats=exposureStats;
    const jpg=await new Promise(resolve=>canvas.toBlob(resolve,window.cine?.format==='png'?'image/png':'image/jpeg',quality));
    if(!jpg)throw Error('Film encoder returned an empty image');
    const result=await fetch('/__proof/'+index,{method:'POST',headers:{'X-Film':window.renderKey},body:jpg});
    if(!result.ok)throw Error('Film receiver failed');
    return {stats,flight:snap.flight,track,calls:snap.render.calls};
  },
  durationFrames,dimensions:[canvas.width,canvas.height]
};
