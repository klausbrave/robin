import {barkRelief} from '../src/bark-grain.js';
import {underside} from '../quality/sunwing-lab/underside.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {AnimationClip, AnimationMixer, Group, MathUtils, Matrix4, Quaternion, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {createFlightCircuit, prepareFlightStroke} from '../src/flight-circuit.js';
import {planGlides, sampleGlide} from '../src/cruise-glides.js';
import {createGlideWings} from '../src/glide-wings.js';
import {createFlightBody} from '../src/flight-body.js';
import {createFlightLegs} from '../src/flight-legs.js';
import {finishLegs} from '../src/leg-finish.js';
import {smoothFlightTracks} from '../src/stroke-interpolation.js';

const point=()=>new Vector3();
const {euclideanModulo:mod}=MathUtils;
const parts=['pad','toe','claw'];

test('flight feet stay tucked under the posed abdomen, extend for landing and hold the perch', async t=>{
  globalThis.self=globalThis;
  globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
  const bytes=await readFile(new URL('../public/assets/robin.glb',import.meta.url));
  const {scene:bird,animations}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  const att=new Group().add(bird), mixer=new AnimationMixer(bird);
  const original=new Map(), origins=new Map(), q=new Quaternion();
  function overlay(bone,axis,angle) {
    if(!original.has(bone))original.set(bone,bone.quaternion.clone());
    bone.quaternion.multiply(q.setFromAxisAngle(axis,angle));
  }
  const timing=bird.userData.wingTiming,{hz,clipStarts}=timing;
  t.after(finishLegs(bird));
  const body=createFlightBody(bird,att,overlay,origins);
  const legs=createFlightLegs(bird,att,overlay), glide=createGlideWings(bird);
  const surface=bird.getObjectByName('Continuous_contour_surface'),chest=bird.getObjectByName('Thorax');
  const belly=underside(surface);
  const rest=surface.skeleton.boneInverses[surface.skeleton.bones.indexOf(chest)].clone().invert();
  const feet=[];
  const counts={pad:0,toe:0,claw:0};
  const groups=[];
  bird.traverse(mesh=>{
    if(!mesh.isSkinnedMesh || !mesh.visible || !mesh.name.startsWith('Hindlimbs_'))return;
    const {skinIndex}=mesh.geometry.attributes;
    const labels=Array.from({length:skinIndex.count},(_,i)=>{
      const bone=mesh.skeleton.bones[skinIndex.getX(i)].name;
      assert.match(bone,/^(Foot|Digit_[IV]+)[LR]$/);
      const type=bone.startsWith('Foot')?'pad':mesh.material.name.includes('Unguis')?'claw':'toe';
      counts[type]++;
      const label=type+' '+bone;
      if(!groups.includes(label))groups.push(label);
      return {bone,type,group:groups.indexOf(label)};
    });
    feet.push({mesh,labels,plant:new Float64Array(3*labels.length)});
  });
  for(const side of ['L','R']){
    assert.ok(groups.includes('pad Foot'+side),'Missing pad on '+side);
    for(const digit of ['I','II','III','IV'])for(const part of ['toe','claw']){
      const label=part+' Digit_'+digit+side;
      assert.ok(groups.includes(label),'Missing vertices for '+label);
    }
  }
  function clip(name) {
    const source=animations.find(a=>a.name===name);
    smoothFlightTracks(source);
    const path=source.tracks.find(track=>track.name==='Motion.position').createInterpolant();
    const motion=time=>point().fromArray(path.evaluate(time));
    const duration=name==='Wingbeats in place'?Math.floor(source.duration*hz)/hz:source.duration;
    const track=new AnimationClip(name,duration,source.tracks.filter(a=>a.name!=='Motion.position'));
    return {motion,duration,action:mixer.clipAction(track),start:clipStarts[name]};
  }
  const launch=clip('Take-off'),cruise=clip('Wingbeats in place'),land=clip('Braking and alighting');
  const release=timing.takeoff-launch.start, contact=timing.touchdown-land.start;
  const last=launch.start+launch.duration,delta=land.start-last;
  const flightSpan=nominal=>delta+Math.round((nominal-delta)*hz)/hz;
  const duration=flightSpan(4.7),compactDuration=flightSpan(.72);
  const offset=mod(last-cruise.start,1/hz),initialPhase=(cruise.start+offset-timing.takeoff)*hz;
  const exit=launch.motion(launch.duration), home=land.motion(land.duration);
  const route=createFlightCircuit(exit,new Vector3(.51,0,1).setLength(.105).sub(home),
    exit.clone().sub(launch.motion(launch.duration-1/120)).multiplyScalar(120),
    land.motion(1/120).sub(land.motion(0)).multiplyScalar(120),duration);
  const glides=planGlides(duration,hz,initialPhase);
  const frame=new Matrix4(), transform=new Matrix4(), p=point(), world=point(), prior=point();
  let previous;
  // Rigid travel and heading cancel in the thorax frame. Restore the travel
  // track separately to check whether the skin slides on the stationary rail.
  const along=new Vector3(.51,0,1).normalize(),across=new Vector3(along.z,0,-along.x);
  function measure(key,elapsed,compact=false,contactProbe=false) {
    glide.restore();
    for(const [bone,rotation] of original)bone.quaternion.copy(rotation);
    for(const [bone,position] of origins)bone.position.copy(position);
    original.clear();origins.clear();
    const take={launch,cruise,land}[key], {action}=take;
    if(previous!==action){previous?.stop();action.play();previous=action;}
    const state={key,elapsed,duration:take.duration,compact};
    action.time=elapsed;
    att.rotation.set(0,0,0);
    if(compact) {
      // Wingbeats in place loops the source clip at constant rate, with no
      // route steering, bank or planned glide. Travel is a rigid translation.
      state.duration=compactDuration;
      action.time=mod(offset+elapsed,cruise.duration);
      sampleGlide(state);
    }else if(key==='cruise') {
      Object.assign(state,{speed:1,duration,initialPhase,glides,elapsed:elapsed-1e-6});
      prepareFlightStroke(state,action,1e-6,hz);
      state.elapsed=elapsed;sampleGlide(state);route.sample(state,p);
      action.time=mod(offset+state.strokeSeconds,cruise.duration);
      const blend=MathUtils.smoothstep(Math.min(elapsed,duration-elapsed),0,.12);
      att.rotation.set(state.bank,0,-.79*state.climb*blend,'ZXY');
    }
    mixer.update(0);
    glide.settleTorso(action,state.glideWeight,original);
    body.update(state,action,timing,elapsed);
    legs(state,action,timing);
    att.updateMatrixWorld(true);
    frame.copy(chest.matrixWorld).invert().premultiply(rest);
    belly.update(frame);
    const row={key:compact?'compact':key,elapsed,bank:state.bank??0,glide:state.glideWeight??0,pad:-Infinity,toe:-Infinity,claw:-Infinity,
      which:{},miss:0,drift:{pad:0,toe:0,claw:0},min:groups.map(()=>Infinity),max:groups.map(()=>-Infinity)};
    const toRail=contactProbe?(key==='land'?land.motion(elapsed).sub(home):launch.motion(elapsed).sub(launch.motion(0))):null;
    row.grip=Infinity;
    const travel=key==='land'&&elapsed>=contact?land.motion(elapsed).sub(home):null;
    for(const {mesh,labels,plant} of feet){
      transform.multiplyMatrices(frame,mesh.matrixWorld);
      for(let i=0;i<labels.length;i++){
        const {bone,type,group}=labels[i];
        mesh.getVertexPosition(i,p);
        if(toRail){
          world.copy(p).applyMatrix4(mesh.matrixWorld).add(toRail).multiplyScalar(1000);
          const x=world.dot(across),y=world.y+10;
          const a=Math.atan2(x,y),z=-world.dot(along)-(key==='land'?105:0);
          const gap=Math.hypot(x,y)-10-1000*barkRelief(.001*z,a);
          if(gap<row.grip){row.grip=gap;row.who=[type,bone,i];}
        }
        if(travel){
          world.copy(p).applyMatrix4(mesh.matrixWorld).add(travel).multiplyScalar(1000);
          if(elapsed===contact)world.toArray(plant,3*i);
          else row.drift[type]=Math.max(row.drift[type],world.distanceTo(prior.fromArray(plant,3*i)));
        }
        p.applyMatrix4(transform).multiplyScalar(1000);
        const d=belly.depth(p);
        if(!Number.isFinite(d)){row.miss++;continue;}
        row.min[group]=Math.min(row.min[group],d);
        row.max[group]=Math.max(row.max[group],d);
        if(d>row[type]){
          row[type]=d;
          row.which[type]=bone;
        }
      }
    }
    return row;
  }
  const departure=[],flight=[],compact=[],arrival=[];
  // Include the transitions at half the 120 Hz source interval. A rapidly
  // uncurling claw can catch the belly between consecutive authored poses.
  for(let i=0;release+i/240<launch.duration;i++)departure.push(measure('launch',release+i/240));
  // Sample across stroke phases instead of strobing near the wingbeat frequency.
  for(let i=0;i<163;i++)flight.push(measure('cruise',(i+.5+.3*Math.sin(2.4*i))*duration/163));
  for(let i=0;i/120<compactDuration;i++)compact.push(measure('cruise',i/120,true));
  for(let i=-Math.floor(contact*240);i<=72;i+=i<0?1:2)arrival.push(measure('land',contact+i/240));
  const rows=[...departure,...flight,...compact,...arrival];
  const drift=Object.fromEntries(parts.map(k=>[k,Math.max(...arrival.map(r=>r.drift[k]))]));
  t.diagnostic(`${rows.length} poses, vertices per pose ${JSON.stringify(counts)}, max grip drift `+
    parts.map(k=>k+' '+drift[k].toFixed(4)+' mm').join(', '));
  const phases={
    'gathered':departure.filter(r=>r.elapsed>=release+.175),
    'powered':flight.filter(r=>Math.abs(r.bank)<.3&&r.glide===0),
    'glide':flight.filter(r=>r.glide>.8),
    'positive bank':flight.filter(r=>r.bank>.4),
    'negative bank':flight.filter(r=>r.bank<-.8),
    compact,
    'braking':arrival.filter(r=>r.elapsed<=contact-.16)
  };
  const worst=(poses,part)=>poses.reduce((a,b)=>a[part]>b[part]?a:b);
  const minimum=r=>Math.min(...r.min);
  const location=r=>r.key+' '+r.elapsed.toFixed(3)+' s';
  const closest=poses=>poses.reduce((a,b)=>minimum(a)<minimum(b)?a:b);
  const clearance=row=>`${groups[row.min.indexOf(minimum(row))]} ${minimum(row).toFixed(3)} mm at ${location(row)}`;
  const peak=(poses,part)=>{
    const row=worst(poses,part);
    return `${part} ${row[part].toFixed(2)} mm (${row.which[part]} at ${row.key} ${row.elapsed.toFixed(3)} s)`;
  };
  // Distances to the opaque core, positive below the bird. Loose feather
  // tips can overlap the feet even at a small positive clearance.
  t.diagnostic('Clearance in mm, minimum then maximum pad / toe / claw');
  for(const [label,poses] of Object.entries(phases)){
    assert.ok(poses.length,'Missing '+label);
    t.diagnostic(label+' '+minimum(closest(poses)).toFixed(3)+' to '+parts.map(k=>worst(poses,k)[k].toFixed(2)).join(' / '));
  }
  t.diagnostic('Launch min '+clearance(closest(departure))+', alighting min '+clearance(closest(arrival)));
  const tucked=[...phases.gathered,...flight,...compact,...phases.braking];
  const limits={pad:5,toe:7,claw:8};
  let detailed=process.env.FLIGHT_FEET_DETAIL==='1';
  try{
    for(const r of rows)assert.equal(r.miss,0,`Unmeasurable vertices at ${location(r)}`);
    const deepest=closest(rows);
    assert.ok(minimum(deepest)>=0,'Foot pierces abdomen '+clearance(deepest));
    for(const part of parts){
      assert.ok(worst(tucked,part)[part]<limits[part],peak(tucked,part));
      assert.ok(departure[0][part]>25,'Extension at release '+part);
      assert.ok(arrival.find(r=>r.elapsed===contact)[part]>25,'Extension at contact '+part);
    }
    assert.ok(drift.pad<.02&&drift.toe<.02&&drift.claw<.02,`Grip drift exceeds normal post-contact flexion ${JSON.stringify(drift)} mm`);
    const sweep=[];
    for(const key of ['launch','land']){
      const epoch=key==='launch'?release:contact;
      for(let tick=-28;tick<=28;tick++){
        const {grip,who}=measure(key,epoch+tick/960,false,true);
        sweep.push({key,tick,grip,who});
        if(process.env.GRIP_SCAN&&grip<.2)t.diagnostic([key,tick,grip.toFixed(4),...who].join(' '));
      }
    }
    const worstGrip=sweep.reduce((a,b)=>a.grip<b.grip?a:b);
    t.diagnostic('Closest willow clearance at 960 Hz '+JSON.stringify(worstGrip));
    assert(worstGrip.grip>=-.008,'Interference during contact transition '+JSON.stringify(worstGrip));
  }catch(error){
    detailed=!process.env.GRIP_SCAN;
    throw error;
  }finally{
    if(detailed)for(const [i,label] of groups.entries()){
      const lo=tucked.reduce((a,b)=>a.min[i]<b.min[i]?a:b);
      const hi=tucked.reduce((a,b)=>a.max[i]>b.max[i]?a:b);
      t.diagnostic(`Tucked ${label} mm ${lo.min[i].toFixed(2)} at ${location(lo)} to ${hi.max[i].toFixed(2)} at ${location(hi)}`);
    }
  }
});
