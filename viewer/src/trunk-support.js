import {MathUtils, Quaternion, Vector3} from 'three';

const {clamp,smootherstep:smooth}=MathUtils;
const radians=Math.PI/180;

// Lower breast and abdominal plumage ride a single continuous surface. A
// supported crouch shortens its ventral depth, redistributing bulk outwards
// and towards the rump. The shoulder saddle and rigid skull receive no strain.
export function loadOffset(x,y,z,out){
  const zone=(1-smooth(y,.042,.063))*smooth(x,-.049,-.025)*(1-smooth(x,.027,.056));
  return out.set(zone*(x+.003)*.034,zone*(.052-y)*.088,zone*z*.063);
}

export function createTrunkSupport(find,attitude,overlay,origins) {
  const limbs=['L','R'].map(side=>({
    hip:find('Tibiotarsus.'+side),hock:find('Tarsometatarsus.'+side),pad:find('Foot.'+side),
    wing:find('Wing.'+side),tip:find('P07.'+side),eye:find('Globe.'+side),
    knee:new Vector3(),ankle:new Vector3(),target:new Vector3(),footQ:new Quaternion(),
    l1:0,l2:0,extension:0,
  }));
  if(limbs.some(l=>Object.values(l).some(v=>v==null)))return null;
  const transfer={stage:'perch',hockExtension:0,stroke:0,balance:0,brace:0,dropMM:0,shiftMM:0,pitchRad:0};
  const q=new Quaternion(),q1=new Quaternion(),q2=new Quaternion(),basis=new Quaternion();
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),pole=new Vector3(),goal=new Vector3(),knee=new Vector3(),ray=new Vector3();
  const clipCache=new WeakMap(),padTarget=new Vector3(),padRotation=new Quaternion();
  function readStroke(action,hz){
    const clip=action.getClip();
    if(!clipCache.has(clip)){
      clipCache.set(clip,limbs.map(l=>{
        const t=clip.tracks.find(track=>track.name===l.wing.name+'.quaternion');
        return t?.createInterpolant();
      }));
    }
    const tracks=clipCache.get(clip),half=.09/hz;
    // A centered sample must include the other side of a looping stroke.
    // Clamping to opposite one-sided differences at the seam produces an
    // instantaneous load change even with a perfectly repeating shoulder.
    const loop=clip.name==='Wingbeats in place';
    const lo=loop?MathUtils.euclideanModulo(action.time-half,clip.duration):Math.max(0,action.time-half);
    const hi=loop?MathUtils.euclideanModulo(action.time+half,clip.duration):Math.min(clip.duration,action.time+half);
    const interval=loop?2*half:hi-lo;
    if(interval<.00001)return 0;
    let stroke=0;
    for(let i=0;i<limbs.length;i++){
      const l=limbs[i],track=tracks[i];if(!track)continue;
      l.tip.localToWorld(a.set(0,.053,0));l.wing.worldToLocal(a).normalize();
      l.wing.parent.getWorldQuaternion(q);
      // Query the actual posed shoulder track on either side of THIS source
      // time. Both tips contribute, even when the action is slowed or scrubbed.
      q1.fromArray(track.evaluate(lo));q2.fromArray(track.evaluate(hi));
      b.copy(a).applyQuaternion(q1).applyQuaternion(q).applyQuaternion(basis);
      c.copy(a).applyQuaternion(q2).applyQuaternion(q).applyQuaternion(basis);
      const span=Math.abs((b.z+c.z)*.5);
      const down=(b.y-c.y)/(interval*hz*3.2);
      stroke+=clamp(down,-1,1)*smooth(span,.17,.72)*.5;
    }
    return stroke;
  }
  function align(bone,from,to){
    bone.getWorldQuaternion(q).invert();
    from.normalize().applyQuaternion(q);to.normalize().applyQuaternion(q);
    q1.setFromUnitVectors(from,to);
    const angle=2*Math.acos(clamp(q1.w,-1,1));
    if(angle>1e-7)overlay(bone,c.set(q1.x,q1.y,q1.z).normalize(),angle);
  }
  function holdFeet(weight=1){
    for(const l of limbs){
      l.pad.getWorldPosition(padTarget).lerp(l.target,weight);
      l.pad.getWorldQuaternion(padRotation).slerp(l.footQ,weight);
      l.hip.getWorldPosition(knee);ray.copy(padTarget).sub(knee);
      let distance=ray.length();if(distance<1e-6)continue;
      ray.multiplyScalar(1/distance);
      // Limit compensation to configurations at the reach limit. Compression
      // and extension come from the actual two-bone chain in all other poses.
      const reachable=clamp(distance,Math.abs(l.l1-l.l2)+.00002,l.l1+l.l2-.00002);
      if(Math.abs(reachable-distance)>1e-7){
        knee.addScaledVector(ray,distance-reachable);distance=reachable;
        if(!origins.has(l.hip))origins.set(l.hip,l.hip.position.clone());
        l.hip.position.copy(l.hip.parent.worldToLocal(a.copy(knee)));
      }
      l.hock.getWorldPosition(pole).lerp(l.ankle,weight).sub(knee);pole.addScaledVector(ray,-pole.dot(ray));
      if(pole.lengthSq()<1e-12)continue;
      const along=(l.l1*l.l1-l.l2*l.l2+distance*distance)/(2*distance);
      goal.copy(knee).addScaledVector(ray,along).addScaledVector(pole.normalize(),Math.sqrt(Math.max(0,l.l1*l.l1-along*along)));
      align(l.hip,l.hock.getWorldPosition(a).sub(knee),b.copy(goal).sub(knee));
      l.hock.getWorldPosition(goal);
      align(l.hock,l.pad.getWorldPosition(a).sub(goal),b.copy(padTarget).sub(goal));
      l.pad.getWorldQuaternion(q).invert().multiply(padRotation);
      // The imported poses are float32. acos(w) magnifies tiny unit-length
      // errors near a resting foot into a visible rotation at the claw tip.
      const sign=Math.sign(q.w)||1,angle=2*Math.atan2(Math.hypot(q.x,q.y,q.z),Math.abs(q.w));
      if(angle>1e-7)overlay(l.pad,c.set(q.x*sign,q.y*sign,q.z*sign).normalize(),angle);
    }
  }
  function sample(movement,action,timing,s,clock,still,contact,stance){
    attitude.getWorldQuaternion(basis).invert();
    for(const l of limbs){
      l.hip.getWorldPosition(l.knee);l.hock.getWorldPosition(l.ankle);
      l.pad.getWorldPosition(l.target);l.pad.getWorldQuaternion(l.footQ);
      l.l1=l.knee.distanceTo(l.ankle);l.l2=l.ankle.distanceTo(l.target);
      l.extension=l.knee.distanceTo(l.target)/(l.l1+l.l2);
    }
    const ext=(limbs[0].extension+limbs[1].extension)*.5;
    const yaw=limbs[0].eye.getWorldPosition(a).sub(limbs[1].eye.getWorldPosition(b)).normalize().applyQuaternion(basis).x;
    const portrait=action.getClip().name==='Fence portrait';
    const stage=movement?.key??(portrait?'portrait':'perch'),hop=stage==='hop',t=action.time;
    // During a scan the head leads the load transfer. Avoid an immediate
    // lateral trunk kick on a fast head turn. Explicit clips retain their
    // own balance component during the crossfade.
    const manual=1-(stance?.weight??0), inspection=stance?.load??0;
    const resting=still?0:manual*Math.tanh(1.6*Math.sin(.80*clock-.4)+.51*Math.sin(1.41*clock+.6));
    const observed=yaw*manual;
    const bias=clamp((stance?.balance??0)+.64*resting+1.13*observed+1.3*(limbs[1].extension-limbs[0].extension),-1,1);
    const crouch=clamp((.877-ext)/.168,-.42,1.24);
    const hopLoad=hop?smooth(t,.034,.164)*(1-smooth(t,.222,.266)):0;
    const catchLoad=hop?smooth(t,.388,.424)*(1-smooth(t,.455,.550)):0;
    const flightSupport=s.active?contact:1;
    const powered=1-(movement?.glideWeight??0);
    const wing=s.active&&powered>0?readStroke(action,timing.hz)*(.91*s.drive+.56*s.flare)*powered:0;
    const push=crouch*(hopLoad+.78*catchLoad+.67*s.load+.90*s.catch)
      +.27*s.catch*smooth(1-ext,.07,.21);
    const stretch=hop?smooth(t,.219,.255)*(1-smooth(t,.279,.374)):0;
    const travelSign=movement?.hopCorrection?1:-1;
    const hopSide=travelSign*(.93*hopLoad-.88*catchLoad+.38*stretch);
    const balance=flightSupport*bias*(1-.75*Math.min(1,hopLoad+catchLoad))+hopSide;
    const brace=.99*push+.82*wing-.32*stretch+flightSupport*(.065*Math.abs(bias)+.074*clamp(crouch,0,1)+.36*inspection);
    const pitch=radians*(4.5*push-3.0*stretch+1.95*wing+flightSupport*(.57*bias+.88*observed+5.2*inspection));
    const drop=2.95*push-1.02*stretch+.93*wing+(.24*Math.abs(bias)+2.85*inspection)*flightSupport;
    Object.assign(transfer,{stage,hockExtension:ext,stroke:wing,balance,brace,dropMM:drop,shiftMM:balance*1.66,pitchRad:pitch});
    return transfer;
  }
  return {transfer,sample,holdFeet};
}
