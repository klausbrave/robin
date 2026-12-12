import {createTrunkSupport, loadOffset} from './trunk-support.js';
import {BufferAttribute, MathUtils, PropertyBinding, Quaternion, Vector3} from 'three';

const S = MathUtils.smootherstep;
const clamp = MathUtils.clamp;
const rad = Math.PI/180;
const contourName = 'Flight body contour';

// Metres in the GLB bind frame: the beak faces -X, dorsal is +Y, left is +Z.
// Depict the pectoral outline and the lower abdominal covering independently
// of respiration. The dorsal shoulder bridge and head remain on the skeleton.
function contourOffset(x,y,z,out) {
  const low=1-S(y,.027,.054), collar=1-S(y,.058,.068);
  const belly=S(x,-.037,-.013)*(1-S(x,.036,.061))*low;
  const flank=S(x,-.038,-.012)*(1-S(x,.028,.054))*(1-S(y,.039,.061));
  const breast=(1-S(Math.abs(x+.028),.003,.026))*S(y,.023,.038)*collar;
  return out.set(.00115*belly-.00195*breast,.00365*belly+.00048*breast,
    clamp(z/.015,-1,1)*(-.00175*flank+.00036*breast));
}

function fitContour(mesh,offset,poseName) {
  const g=mesh.geometry,a=g.attributes.position, normal=g.attributes.normal;
  if(!a || (g.morphAttributes.position?.length && !g.morphTargetsRelative))return null;
  const d=new Vector3(),dx=new Vector3(),dy=new Vector3(),dz=new Vector3(),n=new Vector3(),after=new Vector3();
  // The production position stream is packed XYZ. Imported data with a
  // different layout still uses the normal Three.js attribute accessors.
  const xyz=!a.normalized&&!a.isInterleavedBufferAttribute&&a.itemSize===3&&a.array instanceof Float32Array ? a.array : null;
  const offsets=new Float32Array(a.count*3);
  const normals=g.morphAttributes.normal?.length ? new Float32Array(a.count*3) : null;
  const step=.00012;
  let peak=0;
  for(let i=0,j=0;i<a.count;i++,j+=3){
    const y=xyz?xyz[j+1]:a.getY(i);
    // Both displacement fields taper to zero above the collar and
    // outside the chest. Skip samples where the analytic result is zero.
    if(y>=.068)continue;
    const x=xyz?xyz[j]:a.getX(i);
    if(x<=-.055||x>=.062)continue;
    const z=xyz?xyz[j+2]:a.getZ(i);
    offset(x,y,z,d);
    const magnitude=d.lengthSq();if(magnitude<1e-14)continue;
    peak=Math.max(peak,magnitude);
    offsets[j]=d.x;offsets[j+1]=d.y;offsets[j+2]=d.z;
    if(normals){
      // First-order inverse transpose of the small displacement gradient.
      offset(x+step,y,z,dx).sub(d).divideScalar(step);
      offset(x,y+step,z,dy).sub(d).divideScalar(step);
      offset(x,y,z+step,dz).sub(d).divideScalar(step);
      n.fromBufferAttribute(normal,i);
      after.set(n.x-n.dot(dx),n.y-n.dot(dy),n.z-n.dot(dz)).normalize().sub(n);
      normals[j]=after.x;normals[j+1]=after.y;normals[j+2]=after.z;
    }
  }
  if(peak<.000035**2)return null;
  const targets=g.morphAttributes.position??=[];
  const slot=targets.length;
  g.morphTargetsRelative=true;
  const positions=new BufferAttribute(offsets,3);positions.name=poseName;targets.push(positions);
  if(normals){const a=new BufferAttribute(normals,3);a.name=poseName;g.morphAttributes.normal.push(a);}
  if(!mesh.morphTargetDictionary)mesh.updateMorphTargets();
  else{mesh.morphTargetDictionary[poseName]=slot;mesh.morphTargetInfluences[slot]=0;}
  return {weights:mesh.morphTargetInfluences,slot};
}

export function createFlightBody(model,attitude,overlay,origins) {
  const find=name=>model.getObjectByName(PropertyBinding.sanitizeNodeName(name))??model.getObjectByName(name);
  const chest=find('Thorax'),head=find('Head'),tail=find('Tail'),surface=find('Continuous contour surface');
  if(!chest||!head||!tail||!surface)return null;
  const shins=['L','R'].map(side=>({bone:find('Tibiotarsus.'+side),p:new Vector3(),q:new Quaternion()})).filter(x=>x.bone);
  const wings=['L','R'].map((side,i)=>({
    sign:i===0?1:-1, shoulder:find('Wing.'+side), eye:find('Globe.'+side),
    primaries:Array.from({length:10},(_,j)=>find('P'+String(j+1).padStart(2,'0')+'.'+side)),
    rectrices:Array.from({length:6},(_,j)=>find('R0'+(j+1)+'.'+side)),
  }));
  const up=new Vector3(0,1,0);
  const nonCyclic=new WeakMap();
  const support=createTrunkSupport(find,attitude,overlay,origins);
  const layers=[],loaded=[];
  model.traverse(mesh=>{
    if(!mesh.isSkinnedMesh || !/^(Continuous_contour_surface|Contour_relief|Contour_feather_barbs|Ventral_contour|Leg_plumage|Tail_junction|Wing_junction)/.test(mesh.name))return;
    const layer=fitContour(mesh,contourOffset,contourName);if(layer)layers.push(layer);
    if(support){const load=fitContour(mesh,loadOffset,'Postural load transfer');if(load)loaded.push(load);}
  });
  const positions=surface.geometry.attributes.position;
  const probes={},vertex=new Vector3();
  for(const [key,x,y,z] of [['breast',-.029,.045,.008],['abdomen',.005,.025,.002],['neck',-.027,.064,.006],['rump',.037,.048,.004],['flankL',.004,.038,.018],['flankR',.004,.038,-.018],['shoulderL',-.001,.060,.014],['shoulderR',-.001,.060,-.014]]){
    const target=new Vector3(x,y,z);let nearest=Infinity;
    for(let i=0;i<positions.count;i++){const d=vertex.fromBufferAttribute(positions,i).distanceToSquared(target);if(d<nearest){nearest=d;probes[key]=i;}}
  }
  const xAxis=new Vector3(),yAxis=new Vector3(),zAxis=new Vector3(),axis=new Vector3(),p=new Vector3();
  const frame=new Quaternion(),q=new Quaternion(),r=new Quaternion();
  const state={active:false,sourceTime:0,load:0,drive:0,flare:0,catch:0,bank:0,contour:0,neckReachMM:0,pitchRad:0};
  function turn(bone,worldAxis,angle){
    if(Math.abs(angle)<1e-7)return;
    bone.getWorldQuaternion(q).invert();overlay(bone,axis.copy(worldAxis).applyQuaternion(q),angle);
  }
  function remember(bone){if(!origins.has(bone))origins.set(bone,bone.position.clone());}
  function shift(bone,x,y,z){
    bone.getWorldPosition(p).addScaledVector(xAxis,x).addScaledVector(yAxis,y).addScaledVector(zAxis,z);
    remember(bone);bone.position.copy(bone.parent.worldToLocal(p));
  }
  function secureFoot(s,weight){
    if(weight<1e-6)return;
    const bone=s.bone;
    remember(bone);bone.position.lerp(bone.parent.worldToLocal(p.copy(s.p)),weight);
    bone.parent.getWorldQuaternion(r).invert().multiply(s.q);
    q.copy(bone.quaternion).invert().multiply(r);
    const sign=q.w<0?-1:1, angle=2*Math.acos(clamp(Math.abs(q.w),0,1));
    if(angle>1e-7)overlay(bone,axis.set(q.x*sign,q.y*sign,q.z*sign).normalize(),angle*weight);
  }
  function bodyAxes(){
    attitude.getWorldQuaternion(frame);
    xAxis.set(1,0,0).applyQuaternion(frame);yAxis.set(0,1,0).applyQuaternion(frame);zAxis.set(0,0,1).applyQuaternion(frame);
  }
  // The cropped five-stroke clip contains a single gaze change and traces of
  // the original leg extension. Its first and last eye rotations differ by up
  // to 18.8 degrees. Carry these channels once across the whole flight instead
  // of repeating them at every loop boundary. The original tracks are retained
  // for the compact demonstration and restored by the normal overlay pass.
  function travelTracks(movement,clip) {
    if(!nonCyclic.has(clip)){
      const tracks=[];
      for(const track of clip.tracks){
        if(!/^(Globe|Tibiotarsus|Tarsometatarsus|Foot)[LR]\.quaternion$/.test(track.name))continue;
        const bone=find(track.name.split('.')[0]);
        if(bone)tracks.push({bone,sample:track.createInterpolant(),gaze:track.name.startsWith('Globe')});
      }
      nonCyclic.set(clip,tracks);
    }
    const progress=movement.elapsed/movement.duration;
    const home=S(movement.elapsed,movement.duration-.55,movement.duration-.23);
    for(const {bone,sample,gaze} of nonCyclic.get(clip)){
      q.fromArray(sample.evaluate(clip.duration*(gaze?home:progress))).normalize();
      q.premultiply(r.copy(bone.quaternion).invert()).normalize();
      const sign=q.w<0?-1:1;
      const angle=2*Math.atan2(Math.hypot(q.x,q.y,q.z),Math.abs(q.w));
      if(angle>1e-7)overlay(bone,axis.set(sign*q.x,sign*q.y,sign*q.z).normalize(),angle);
    }
  }
  function steer(motion){
    const {bank,turnRate,rollRate,strokePhase:phase,airspeed,loadFactor}=motion;
    const envelope=S(motion.elapsed,0,.13)*S(motion.duration-motion.elapsed,0,.18);
    const powered=envelope*(1-motion.glideWeight);
    const wave=phase<.46?Math.cos(Math.PI*phase/.46):-Math.cos(Math.PI*(phase-.46)/.54);
    const loaded=phase<.46?Math.sin(Math.PI*phase/.46)**2:0;
    const recovery=phase<.46?0:Math.sin(Math.PI*(phase-.46)/.54)**2;
    const extra=clamp(loadFactor-1,-.18,.75);
    const fast=S(airspeed,3.4,4.8);
    const steer=clamp(.72*bank+.090*rollRate,-1,1);
    // The gaze holds briefly, then repositions towards the next tangent.
    // Apply the lead about world vertical after counter-rolling the head.
    const hold=(S(phase,.33,.67)-phase)*powered;
    const lead=turnRate*(.057*envelope+.045*hold);
    turn(head,up,lead);
    for(const {shoulder,eye,sign,rectrices} of wings){
      if(eye)turn(eye,up,.012*turnRate*envelope);
      if(shoulder){
        // Sweep the inside arm aft and reduce its excursion. At a reversal,
        // the differential anticipates the new banking direction. Rotating
        // the shoulder carries the registered coverts and primary roots.
        const lift=1.1+1.75*fast+3.7*extra;
        turn(shoulder,xAxis,rad*powered*wave*(3.35*steer-sign*lift));
        turn(shoulder,yAxis,rad*powered*(steer*(3.4+2.9*loaded)+sign*2.2*recovery));
        turn(shoulder,zAxis,rad*powered*(sign*steer*2.7*loaded-2.2*recovery));
      }
      const fan=envelope*(2.65*Math.abs(bank)+1.85*Math.abs(steer)+.95*extra);
      for(const [i,feather] of rectrices.entries())if(feather){
        turn(feather,yAxis,-sign*rad*fan*(i+.4)/5.4);
      }
    }
  }
  // As horizontal speed falls, lead with the wrist, then spread the
  // outer shafts into the braking stroke. The shoulder carries both the
  // leading edge and its smaller feathers. Each quill rotates at its root.
  // Angles and the timing of this trim are animation choices.
  function braking(toContact,beat){
    const braking=S(toContact,-.038,.082)*(1-S(toContact,.199,.357));
    const tailCatch=S(toContact,.061,.156)*(1-S(toContact,.239,.389));
    const rebound=S(toContact,-.31,-.175)*(1-S(toContact,-.124,-.041));
    if(rebound)turn(tail,zAxis,rad*2.43*rebound);
    if(braking+tailCatch<.0001)return;
    for(const {sign,shoulder,primaries,rectrices} of wings){
      const down=.5-.5*Math.cos(beat*1.0-.53+sign*.082);
      const lead=braking*(.45+.55*down);
      if(shoulder){
        turn(shoulder,yAxis,-sign*rad*lead*(11.4+sign*.84));
        turn(shoulder,xAxis,rad*braking*(.94+sign*1.25)*Math.sin(beat-.32));
      }
      for(const [j,primary] of primaries.entries())if(primary){
        const slot=S(j,.2,8.4);
        const distal=braking*slot*(.12+.88*down);
        turn(primary,yAxis,-sign*rad*distal*(12.6+.53*Math.sin(j*3.1)));
        turn(primary,xAxis,sign*rad*distal*(2.2+2.2*Math.sin(beat-j*.148)));
      }
      for(const [j,r] of rectrices.entries())if(r){
        const side=(j+.30)/5.30;
        turn(r,yAxis,-sign*rad*tailCatch*(7.2+.78*Math.sin(beat+.3)+sign*.45)*side);
        turn(r,zAxis,rad*tailCatch*(.79*Math.sin(beat-.47*side)-2.4*side*side));
      }
    }
  }
  function applyLoad(t,fixation=0){
    const roll=rad*2.3*t.balance,shiftM=t.shiftMM*.001;
    shift(chest,-.00086*t.brace,-.001*t.dropMM,shiftM);
    turn(chest,zAxis,t.pitchRad);turn(chest,xAxis,roll);
    // One rigid thorax carries both wing roots. Head, tail and ankles can
    // counter the torso while the lower breast changes its shape separately.
    shift(head,-.00055*t.brace,.00063*t.brace,-.33*shiftM);
    turn(head,zAxis,-(.71+.27*fixation)*t.pitchRad);turn(head,xAxis,-(.78+.2*fixation)*roll);
    turn(tail,zAxis,-.61*t.pitchRad);turn(tail,yAxis,-.49*roll);
  }
  return {surface,probes,state,transfer:support?.transfer,update(movement,action,timing,clock=0,still=false,study=false,stance){
    const stage=movement?.key, start=timing?.clipStarts?.[action?.getClip().name];
    if(!['launch','cruise','land'].includes(stage)||!Number.isFinite(start)){
      for(const l of layers)l.weights[l.slot]=0;
      if(state.active)Object.assign(state,{active:false,sourceTime:0,load:0,drive:0,flare:0,catch:0,bank:0,contour:0,neckReachMM:0,pitchRad:0});
      if(!support||!action||study){
        for(const l of loaded)l.weights[l.slot]=0;
        return;
      }
      bodyAxes();
      const t=support.sample(movement,action,timing,state,clock,still,1,stance);
      for(const l of loaded)l.weights[l.slot]=t.brace;
      applyLoad(t,stance?.weight);support.holdFeet();
      return;
    }
    const source=start+action.time;
    const traveling=stage==='cruise'&&Number.isFinite(movement.turnRate);
    if(traveling)travelTracks(movement,action.getClip());
    const since=stage==='launch'?source-timing.takeoff:2;
    const touchdown=timing.touchdown??4.925;
    const toContact=stage==='land'?touchdown-source:stage==='cruise'?(movement.duration-movement.elapsed)+touchdown-(timing.clipStarts['Braking and alighting']??548/120):2;
    const load=S(since,-.205,-.061)*(1-S(since,-.051,.072));
    const drive=S(since,-.025,.15)*S(toContact,.013,.27);
    const flare=(1-S(toContact,.087,.447))*S(toContact,-.164,-.030);
    const landingLoad=(1-S(toContact,-.049,.013))*S(toContact,-.211,-.078);
    const bank=attitude.rotation.x, beat=2*Math.PI*timing.hz*(source-timing.takeoff);
    const impulse=Math.sin(beat-.57)*(.78*drive+.31*flare)*(1-(movement.glideWeight??0));
    const pitch=rad*(7.1*load+7.2*drive-10.6*flare+3.0*landingLoad+.85*impulse);
    const contour=clamp(.30*load+.97*drive+.29*flare+.12*landingLoad+.05*impulse,0,1.10);
    const reach=.0057*drive+.0039*flare-.00142*load-.00112*landingLoad;
    Object.assign(state,{active:true,sourceTime:source,load,drive,flare,catch:landingLoad,bank,contour,neckReachMM:reach*1000,pitchRad:pitch});
    for(const l of layers)l.weights[l.slot]=contour;
    bodyAxes();
    const contact=clamp(1-S(since,.009,.118)*S(toContact,.005,.102),0,1);
    // The first launch tick still carries almost all of the seated
    // posture. Blend the same support through the clip handoff so the
    // nape and eye do not jump when the feet start to unload.
    const t=support?.sample(movement,action,timing,state,clock,still,contact,stance);
    if(t)for(const l of loaded)l.weights[l.slot]=t.brace;
    if(!support&&contact)for(const s of shins){s.bone.getWorldPosition(s.p);s.bone.getWorldQuaternion(s.q);}
    shift(chest,-.00175*load-.0012*drive+.00115*flare,-.00175*load+.00025*drive-.00150*landingLoad,.0008*bank*drive);
    turn(chest,zAxis,pitch);turn(chest,xAxis,.02*bank*drive);turn(chest,yAxis,.035*bank*drive);
    // The cervical articulation and tail base absorb a portion of whole-body
    // rotation. Keep the pectoral girdle on the same rigid frame as the wings.
    shift(head,-reach,-.00165*drive-.00085*load+.0018*flare,.0024*bank*drive);
    turn(head,zAxis,-.74*pitch-.43*attitude.rotation.z*drive);turn(head,xAxis,-.88*bank*drive);
    turn(tail,zAxis,rad*(-3.4*drive-4.0*flare+2.5*load)-.15*attitude.rotation.z*drive);
    turn(tail,yAxis,-.18*bank*drive);turn(tail,xAxis,-.26*bank*drive);
    if(t)applyLoad(t,stance?.weight);
    if(traveling)steer(movement);
    if(stage==='land'||traveling)braking(toContact,beat);
    if(support&&contact>1e-6)support.holdFeet(contact);
    else if(!support&&contact)for(const s of shins)secureFoot(s,contact);
  }};
}
