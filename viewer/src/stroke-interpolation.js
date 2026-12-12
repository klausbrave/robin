import { CubicInterpolant, InterpolateLinear, InterpolateSmooth } from 'three';

class UnitQuaternionSpline extends CubicInterpolant {
  interpolate_(interval, start, time, end) {
    const q=super.interpolate_(interval,start,time,end);
    const length=Math.hypot(q[0],q[1],q[2],q[3]);
    for(let i=0;i<4;i++)q[i]/=length;
    return q;
  }
}

// The 120 Hz bake has about eight sample poses per stroke. Restore a
// continuous tangent between these poses on the moving feather controls.
export function smoothFlightTracks(clip) {
  for(const track of clip.tracks){
    if(track.times.length<4 || track.getInterpolation()!==InterpolateLinear ||
      !/^(Wing|[PS][0-9]|Alula|Covert_mantle)/i.test(track.name)) continue;
    if(track.name.endsWith('.position')) track.setInterpolation(InterpolateSmooth);
    if(!track.name.endsWith('.quaternion')) continue;
    const q=track.values;
    for(let i=4;i<q.length;i+=4){
      const dot=q[i]*q[i-4]+q[i+1]*q[i-3]+q[i+2]*q[i-2]+q[i+3]*q[i-1];
      if(dot<0)for(let j=0;j<4;j++)q[i+j]*=-1;
    }
    track.createInterpolant=result=>new UnitQuaternionSpline(track.times,q,4,result);
  }
}
