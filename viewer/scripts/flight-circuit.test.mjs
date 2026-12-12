import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { AnimationClip, AnimationMixer, Group, MathUtils, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createFlightCircuit, expediteReturn, prepareFlightStroke, strokeSeconds } from '../src/flight-circuit.js';
import { planGlides, sampleGlide } from '../src/cruise-glides.js';
import { createFlightBody } from '../src/flight-body.js';
import { createFlightLegs } from '../src/flight-legs.js';
import { smoothFlightTracks } from '../src/stroke-interpolation.js';
import { createWingFlex } from '../src/wing-flex.js';
import { createGlideWings } from '../src/glide-wings.js';

const hz = 14.65;
const phase = 4.540416666666667;
const duration = nominal => .65 + Math.round((nominal-.65)*hz)/hz;
const {radToDeg, euclideanModulo} = MathUtils;
const rail = new Vector3(-.51,0,-1).normalize();

test('Land accelerates the return once even at the original 0.32× presentation speed', () => {
  for (const rate of [.25, 1, 3.125]) {
    const state = {key:'cruise', speed:.32};
    let scale;
    const action = {setEffectiveTimeScale(v) {scale=v;}};
    expediteReturn(state, action, rate);
    assert.equal(state.speed,scale);
    assert.equal(state.returnSpeed,.32);
    assert.ok(state.speed>.32 && state.speed*rate<=1.66);
    const first=state.speed;
    expediteReturn(state, action, rate);
    assert.equal(state.speed,first);
  }
});

test('stroke clock keeps wing, shoulder and landing phase independent of display cadence', t => {
  let min=Infinity, max=0;
  for (const nominal of [4.70,2.35]) {
    for (const fps of [24,30,60,120]) {
      const state={elapsed:0, speed:.32, initialPhase:phase, duration:duration(nominal)};
      let scale, time=0;
      const action={setEffectiveTimeScale(v){scale=v;}};
      while(state.elapsed<state.duration-1e-10){
        if(state.elapsed>1.2)state.speed=1;
        const dt=Math.min(1/fps, (state.duration-state.elapsed)/state.speed);
        prepareFlightStroke(state,action,dt,hz);
        state.elapsed+=dt*state.speed;
        time+=dt*scale;
        assert.ok(Math.abs(time-strokeSeconds(state.elapsed,state.duration,hz,phase))<1e-10);
        min=Math.min(min,state.strokeHz);
        max=Math.max(max,state.strokeHz);
      }
      assert.ok(Math.abs(time-state.duration)<1e-10);
      assert.ok(Math.abs(state.strokePhase-.06291666666666)<1e-9, 'landing clip starts at matching phase');
    }
  }
  assert.ok(min>=14.1 && max<=15.5 && max-min>.8);
  t.diagnostic('Cycle-averaged stroke frequency '+min.toFixed(2)+'–'+max.toFixed(2)+' Hz');
});

test('production GLB departure, turns, braking and planted toes', async t => {
  globalThis.self=globalThis;
  globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
  const bytes=await readFile(new URL('../public/assets/robin.glb',import.meta.url));
  const {scene:bird, animations}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  const timing=bird.userData.wingTiming;
  const node=name=>bird.getObjectByName(name);
  const mixer=new AnimationMixer(bird);
  const attitude=new Group().add(bird);
  const overlays=new Map(), origins=new Map(), rotation=new Quaternion();
  const overlay=(bone,axis,radians)=>{
    if(!overlays.has(bone))overlays.set(bone,bone.quaternion.clone());
    bone.quaternion.multiply(rotation.setFromAxisAngle(axis,radians));
  };
  const body=createFlightBody(bird,attitude,overlay,origins);
  const legs=createFlightLegs(bird,attitude,overlay);
  const flex=createWingFlex(bird), glide=createGlideWings(bird);
  function reset(){
    glide.restore();
    for(const [bone,q] of overlays)bone.quaternion.copy(q);
    for(const [bone,p] of origins)bone.position.copy(p);
    overlays.clear();
    origins.clear();
  }
  function clip(name){
    const original=animations.find(a=>a.name===name);
    smoothFlightTracks(original);
    const travel=original.tracks.find(track=>track.name==='Motion.position').createInterpolant();
    const motion=t=>new Vector3().fromArray(travel.evaluate(t));
    const span=name==='Wingbeats in place'?Math.floor(original.duration*hz)/hz:original.duration;
    const pose=new AnimationClip(name,span,original.tracks.filter(track=>track.name!=='Motion.position'));
    return {motion,pose,action:mixer.clipAction(pose)};
  }
  const launch=clip('Take-off'), cruise=clip('Wingbeats in place'), land=clip('Braking and alighting');
  const start=launch.motion(launch.pose.duration), end=land.motion(land.pose.duration);
  const launchSpeed=start.clone().sub(launch.motion(launch.pose.duration-1/120)).multiplyScalar(120);
  const approachSpeed=land.motion(1/120).sub(land.motion(0)).multiplyScalar(120);
  const at=new Vector3();
  await t.test('route matches both authored velocities, reverses bank and clears the rail',()=>{
    for(const nominal of [2.35,4.7])for(const distance of [-.105,.26]){
      const span=duration(nominal), approach=rail.clone().multiplyScalar(distance).sub(end);
      const curve=createFlightCircuit(start,approach,launchSpeed,approachSpeed,span);
      const point=seconds=>curve.getPointAt(curve.alongPath(seconds));
      assert.ok(point(0).distanceTo(start)<1e-8);
      assert.ok(point(span).distanceTo(approach)<1e-8);
      const dt=span/1024;
      assert.ok(point(dt).sub(start).divideScalar(dt).distanceTo(launchSpeed)<.001);
      assert.ok(approach.clone().sub(point(span-dt)).divideScalar(dt).distanceTo(approachSpeed)<.001);
      const state={glides:planGlides(span,hz,phase)};
      let previous=0, bankMin=0, bankMax=0;
      for(let i=0;i<=1024;i++){
        state.elapsed=dt*i;
        state.strokeSeconds=strokeSeconds(state.elapsed,span,hz,phase);
        sampleGlide(state);
        curve.sample(state,at);
        assert.ok(Math.abs(state.heading-previous)<.023,'continuous heading');
        assert.ok(state.airspeed>2.25 && state.airspeed<5);
        assert.ok(state.loadFactor>.75 && state.loadFactor<1.85);
        assert.ok(at.y>.03);
        // The support runs on a diagonal through the launch point. A low
        // approach far to one side of the fence still has ample clearance.
        const railDistance=at.clone().addScaledVector(rail,-at.dot(rail)).length();
        assert.ok(railDistance>.17,'curve clears the rail by more than a wing and post radius');
        bankMin=Math.min(bankMin,radToDeg(state.bank));
        bankMax=Math.max(bankMax,radToDeg(state.bank));
        previous=state.heading;
      }
      assert.ok(Math.abs(previous+2*Math.PI)<1e-8);
      assert.ok(bankMin<-48 && bankMin>-65);
      if(nominal===4.7){
        assert.ok(curve.getLength()>18.9 && bankMax>29);
        t.diagnostic('Full circuit '+curve.getLength().toFixed(2)+' m, bank '+bankMin.toFixed(1)+'° to '+bankMax.toFixed(1)+'°');
      }
    }
  });

  const span=duration(4.7);
  const route=createFlightCircuit(start,rail.clone().multiplyScalar(-.105).sub(end),launchSpeed,approachSpeed,span);
  const state={key:'cruise',duration:span,initialPhase:phase,speed:1,glides:planGlides(span,hz,phase)};
  const slot=cruise.pose.duration;
  const offset=euclideanModulo(timing.clipStarts['Take-off']+launch.pose.duration-timing.clipStarts[cruise.pose.name],1/hz);
  cruise.action.play();
  function pose(elapsed){
    reset();
    state.elapsed=elapsed-1e-6;
    prepareFlightStroke(state,cruise.action,1e-6,hz);
    state.elapsed=elapsed;
    sampleGlide(state);
    route.sample(state,at);
    attitude.rotation.set(state.bank,0,-.79*state.climb,'ZXY');
    cruise.action.time=euclideanModulo(offset+state.strokeSeconds,slot);
    mixer.update(0);
    glide.settleTorso(cruise.action,state.glideWeight,overlays);
    body.update(state,cruise.action,timing,elapsed);
    legs(state,cruise.action,timing);
    flex.update(cruise.action,state);
    glide.update(cruise.action,state.glideWeight,state.glideProgress,state.bank);
    attitude.updateMatrixWorld(true);
  }
  await t.test('gaze and tucked legs no longer snap when the repeating source wraps',()=>{
    const eyeTrack=cruise.pose.tracks.find(tr=>tr.name==='GlobeL.quaternion').createInterpolant();
    const raw=t=>new Quaternion().fromArray(eyeTrack.evaluate(t)).normalize();
    const old=radToDeg(raw(0).angleTo(raw(slot)));
    assert.ok(old>18);
    let jump=0, padJump=0, wraps=0;
    for(let edge=slot-offset;edge<span;edge+=slot){
      let lo=0,hi=span;
      for(let i=0;i<40;i++){
        const mid=(lo+hi)/2;
        if(strokeSeconds(mid,span,hz,phase)<edge)lo=mid;
        else hi=mid;
      }
      pose(lo-1e-6);
      const baseline=['L','R'].map(s=>[node('Globe'+s).quaternion.clone().normalize(),
        node('Foot'+s).getWorldPosition(new Vector3())]);
      pose(hi+1e-6);
      for(const [i,s] of ['L','R'].entries()){
        jump=Math.max(jump,radToDeg(baseline[i][0].angleTo(node('Globe'+s).quaternion.clone().normalize())));
        padJump=Math.max(padJump,baseline[i][1].distanceTo(node('Foot'+s).getWorldPosition(new Vector3()))*1000);
      }
      wraps++;
    }
    t.diagnostic(wraps+' wraps, source eye jump '+old.toFixed(2)+'°, corrected '+jump.toFixed(5)+'°, max pad delta '+padJump.toFixed(4)+' mm');
    assert.ok(jump<.01 && padJump<.12);
  });
  await t.test('powered stroke loads the outer arm and sweeps both hands in on recovery',()=>{
    const samples=[];
    for(let i=0;i<58;i++){
      pose(.93+i/720);
      const wings=['L','R'].map(s=>{
        const tip=node('P07'+s).localToWorld(new Vector3(0,.057,0));
        return attitude.worldToLocal(tip);
      });
      samples.push({phase:state.strokePhase, span:Math.abs(wings[0].z-wings[1].z), left:wings[0].y,right:wings[1].y});
      assert.ok(state.bank<-.8 && state.glideWeight===0);
    }
    const atPhase=p=>samples.reduce((a,b)=>Math.abs(a.phase-p)<Math.abs(b.phase-p)?a:b);
    const ratio=atPhase(.73).span/atPhase(.23).span;
    const excursion=key=>1000*(Math.max(...samples.map(s=>s[key]))-Math.min(...samples.map(s=>s[key])));
    t.diagnostic('P07 left/right excursion '+excursion('left').toFixed(1)+' / '+excursion('right').toFixed(1)+' mm, midstroke span ratio '+ratio.toFixed(3));
    assert.ok(ratio>.25 && ratio<.5);
    assert.ok(excursion('left')>excursion('right')+2);
  });
  await t.test('pads advance ahead of the hocks and remain planted through compression',()=>{
    reset();
    cruise.action.stop();
    land.action.play();
    attitude.rotation.set(0,0,0);
    const contact=timing.touchdown-timing.clipStarts[land.pose.name];
    const pads=[];
    let drift=0;
    for(let i=-12;i<=38;i++){
      reset();
      const at=contact+i/120;
      land.action.time=at;
      mixer.update(0);
      const movement={key:'land',elapsed:at,duration:land.pose.duration};
      body.update(movement,land.action,timing,at);
      legs(movement,land.action,timing);
      for(const [j,s] of ['L','R'].entries()){
        const pad=node('Foot'+s).getWorldPosition(new Vector3());
        if(i===-12)assert.ok(pad.x<-.003,'pads reach forward');
        pad.add(land.motion(at)).sub(end);
        if(i===0)pads.push(pad);
        if(i>0)drift=Math.max(drift,pad.distanceTo(pads[j])*1000);
      }
    }
    t.diagnostic('Maximum pad drift after contact '+drift.toFixed(4)+' mm');
    assert.ok(drift<.02);
  });
});
