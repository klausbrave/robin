import {MathUtils, Matrix4, Mesh, PropertyBinding, Quaternion, Vector3} from 'three';

import {createPedalFlexion} from './pedal-flexion.js';

const radians = Math.PI / 180;
const smooth = MathUtils.smootherstep;
const digits = ['I', 'II', 'III', 'IV'];
// In digit order, relative to the grip already built into the asset.
// The two staggered feet meet the contour at different slopes.
const tuck = {
  L: {x:-.0053, clearance:.00284, pitch:[-56,56,42,51]},
  R: {x:-.0086, clearance:.00275, pitch:[-52,32,31,43]},
};
const sweep = [-16,31,13,2];
const reachPitch = [21,-17,-21,-18];
const spread = [0,6,0,-6];

// A small perching bird pushes off at long leg length, folds the lower leg
// forward under the belly, then opens the foot before its next grip. Work in
// the flight frame because the left/right bones have different local rolls.
export function createFlightLegs(model, attitude, overlay) {
  const node = name => model.getObjectByName(PropertyBinding.sanitizeNodeName(name)) ?? model.getObjectByName(name);
  const legs = ['L','R'].map((side,index) => ({
    sign: index ? -1 : 1, tuck: tuck[side],
    shin: node('Tibiotarsus.' + side), ankle: node('Tarsometatarsus.' + side), pad: node('Foot.' + side),
    digits: digits.map(digit => node('Digit ' + digit + '.' + side)),
  })).filter(leg => leg.shin && leg.ankle && leg.pad && leg.digits.every(Boolean));
  const body=node('Continuous contour surface'), chest=node('Thorax');
  const chestJoint=body?.skeleton?.bones.indexOf(chest);
  if(!Number.isInteger(chestJoint) || chestJoint<0)return ()=>{};
  const bindToChest=body.skeleton.boneInverses[chestJoint].clone().multiply(body.bindMatrix);
  const chestToFrame=new Matrix4();
  const bindRotation=bone=>{
    const i=body.skeleton.bones.indexOf(bone);
    if(i<0)throw Error('Missing grip joint '+bone.name);
    return new Quaternion().setFromRotationMatrix(body.skeleton.boneInverses[i].clone().invert()).normalize();
  };
  for(const leg of legs){
    leg.neutral=bindRotation(leg.pad);
    leg.local=leg.digits.map(b=>leg.neutral.clone().invert().multiply(bindRotation(b)));
  }
  // Each pad travels in its own sagittal plane. Intersect that plane
  // with a cross section of the animated belly, offset by the pad radius
  // and room for the opposed digit. Only six surface samples per frame.
  const {position,skinIndex,skinWeight}=body.geometry.attributes;
  for(const leg of legs){
    const {x}=leg.tuck;
    leg.strip=[.004,.0072,.0105].map(z=>{
      let index=-1,best=Infinity;
      for(let i=0;i<position.count;i++){
        if(position.getY(i)>.034||skinIndex.getX(i)!==chestJoint||skinWeight.getX(i)<.9999)continue;
        const d=(position.getX(i)-x)**2+(position.getZ(i)-z*leg.sign)**2;
        if(d<best){index=i;best=d;}
      }
      return {index,p:new Vector3()};
    });
    if(leg.strip.some(site=>site.index<0))return ()=>{};
  }
  const knee=new Vector3(),hock=new Vector3(),foot=new Vector3(),target=new Vector3();
  const inverseFrame=new Matrix4();
  const toeFlexion=createPedalFlexion(model,legs);
  let flexed=false;
  const pitch = new Vector3(), dorsal = new Vector3(), local = new Vector3(), rotation = new Quaternion();
  function rotate(bone, axis, degrees) {
    if (Math.abs(degrees) < .0001) return;
    bone.getWorldQuaternion(rotation).invert();
    overlay(bone,local.copy(axis).applyQuaternion(rotation),degrees*radians);
  }
  const targetQ=new Quaternion(),correction=new Quaternion();
  function seat(bone,goal,amount){
    if(amount<=0)return;
    correction.copy(bone.quaternion).invert().multiply(goal).normalize();
    const {x,y,z,w}=correction,sign=w<0?-1:1;
    const theta=2*Math.atan2(Math.hypot(x,y,z),Math.abs(w));
    if(theta>1e-7)overlay(bone,local.set(x*sign,y*sign,z*sign).normalize(),theta*amount);
  }
  function plant(leg,amount){
    // Foot targets in the clip are planted, but a residual rotation in
    // the original grip kept pulling the rear claw through the bark.
    // Return pad and digits to the contact frame while the hock yields.
    if(amount<=0)return;
    leg.pad.parent.getWorldQuaternion(targetQ).invert().multiply(attitude.getWorldQuaternion(rotation)).multiply(leg.neutral);
    seat(leg.pad,targetQ,amount);
    leg.digits.forEach((bone,i)=>seat(bone,leg.local[i],amount));
  }
  return function update(state, action, timing) {
    if(flexed){toeFlexion(1,0);toeFlexion(-1,0);flexed=false;}
    if (!state || !['launch','cruise','land'].includes(state.key) || !legs.length) return;
    const phaseTime = timing.clipStarts[action.getClip().name] + action.time - timing.takeoff;
    const sinceRelease = state.key === 'launch' ? phaseTime : 1;
    const toContact = state.key === 'land'
      ? (timing.touchdown ?? 4.925) - timing.clipStarts[action.getClip().name] - action.time : 1;
    if(toContact<=0){
      for(const leg of legs)plant(leg,1-smooth(-toContact,.052,.095));
      return;
    }
    if(sinceRelease<-.017)return;
    attitude.getWorldQuaternion(rotation);
    pitch.set(0,0,1).applyQuaternion(rotation);
    dorsal.set(0,1,0).applyQuaternion(rotation);
    const beat = 2*Math.PI*timing.hz*phaseTime;
    const powered = 1 - (state.glideWeight ?? 0);
    inverseFrame.copy(attitude.matrixWorld).invert();
    chest.updateWorldMatrix(true,false);
    chestToFrame.multiplyMatrices(inverseFrame,chest.matrixWorld).multiply(bindToChest);
    for (const leg of legs) {
      const lag = leg.sign > 0 ? .009 : 0;
      const gather = smooth(sinceRelease,.012+lag,.156+lag);
      const release = smooth(toContact,.032+lag,.115+lag);
      const folded = gather*release;
      // The hock leads the pad. A small differential in turns and a fraction
      // of a wingstroke of inertial lag keep the tucked chain compliant.
      const bearing = attitude.rotation.x*leg.sign;
      // Start opening around the pad before it leaves the wood. The
      // opposed toe must clear the forward-moving rail-relative arc.
      const off=smooth(sinceRelease,-.014+(leg.sign>0?.0012:0),.003)*(1-smooth(sinceRelease,.010,.048));
      if(sinceRelease<=0){
        plant(leg,1);
        toeFlexion(leg.sign,off*.31);flexed=true;
        for(const [i,digit] of leg.digits.entries())rotate(digit,pitch,off*reachPitch[i]);
        continue;
      }
      leg.shin.getWorldPosition(knee).applyMatrix4(inverseFrame);
      leg.ankle.getWorldPosition(hock).applyMatrix4(inverseFrame);
      leg.pad.getWorldPosition(foot).applyMatrix4(inverseFrame);
      for(const {index,p} of leg.strip){
        // The selected vertices have a single thorax weight. Apply morphs
        // first, then pose with this frame's thorax, before GPU skinning.
        Mesh.prototype.getVertexPosition.call(body,index,p);
        p.y-=leg.tuck.clearance;
        p.applyMatrix4(chestToFrame);
      }
      const pair=leg.sign*(foot.z-leg.strip[1].p.z)<0?0:1;
      const a=leg.strip[pair].p,b=leg.strip[pair+1].p;
      const span=b.z-a.z;
      target.lerpVectors(a,b,Math.abs(span)>1e-8?MathUtils.clamp((foot.z-a.z)/span,0,1):0);
      target.lerp(foot,1-folded);
      // Bring the pads ahead of the descending hocks, then let the original
      // perch-specific grip take over. The feet arrive several ms apart in
      // the reach, with both chains back on their contact tracks at touchdown.
      const reach = (1-smooth(toContact,.075+lag,.157+lag))*smooth(toContact,.012,.090+lag);
      target.x-=.0068*reach;
      target.y-=.0014*reach;
      // Sagittal two-link IK preserves both link lengths and the authored
      // lateral spread. This also spans the two different flight clip crops.
      const upper=Math.hypot(hock.x-knee.x,hock.y-knee.y),lower=Math.hypot(foot.x-hock.x,foot.y-hock.y);
      const dx=target.x-knee.x,dy=target.y-knee.y;
      const length=MathUtils.clamp(Math.hypot(dx,dy),Math.abs(upper-lower)+1e-7,upper+lower-1e-7);
      const angle=Math.atan2(dy,dx);
      const upperAngle=angle+Math.acos(MathUtils.clamp((length*length+upper*upper-lower*lower)/(2*length*upper),-1,1));
      const lowerAngle=Math.atan2(dy-upper*Math.sin(upperAngle),dx-upper*Math.cos(upperAngle));
      const wrap=(a)=>Math.atan2(Math.sin(a),Math.cos(a))/radians;
      const shin=wrap(upperAngle-Math.atan2(hock.y-knee.y,hock.x-knee.x));
      const ankle=wrap(lowerAngle-Math.atan2(foot.y-hock.y,foot.x-hock.x));
      // Cancel the extra shank rotation. The flight clip already pitches
      // the foot forward, so swing it back before aligning individual toes.
      const pad=folded*(150 - .5*bearing + powered*0.6*Math.sin(beat-1.45)) - 13*reach;
      rotate(leg.shin,pitch,shin);
      rotate(leg.ankle,pitch,ankle-shin);
      rotate(leg.pad,pitch,pad-ankle);
      // Relax the perch curl and trail all four digits aft. The hallux
      // rotates from the opposite side. Restore the grip before contact.
      const trail = smooth(sinceRelease,.026+lag,.142+lag)*smooth(toContact,.060+lag,.113+lag);
      // Keep the claws extended through the last 15 ms of descent.
      // Zero closure velocity at full opening, positive closure speed at
      // first contact. Rail friction stops the residual rotation there.
      const catchUp=MathUtils.clamp(toContact/.023,0,1);
      const open = catchUp*(2-catchUp)*(1-smooth(toContact,.04+lag,.093+lag));
      plant(leg,1-smooth(toContact,.015,.057));
      toeFlexion(leg.sign,trail+.31*off+.16*open);flexed=true;
      for (const [i,bone] of leg.digits.entries()) {
        rotate(bone,pitch,leg.tuck.pitch[i]*trail + reachPitch[i]*(open+off));
        rotate(bone,dorsal,sweep[i]*trail + spread[i]*open);
      }
    }
  };
}
