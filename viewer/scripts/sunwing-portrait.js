import {approach as approachAt,arrival,lift} from './sunwing-cut.js';
import {focusOnCoat} from './macro-focus.js';
import {MathUtils,Vector3} from 'three';

const {smootherstep:ease,lerp}=MathUtils;
const V=Vector3;
const mm=(x,y,z)=>new V(.001*x,.001*y,.001*z);
export const direction=(a,b)=>new V(Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b));
// The camera follows one curve in millimetres across the rounded bib,
// the leading edge of the wing and the nape. The two end poses are
// blended into moving targets on the bones. Inside the curve, value,
// velocity AND acceleration agree on either side of every mark.
const stations=[
 // time   x     y     z    az    el    arm   roll
 [4.55, -37.5, 77.2,  1.4, -.48, .161, 21,   -.006],
 [5.10, -37.2, 76.7,  2.4, -.56, .143, 21.1, -.011],
 [5.67, -34.1, 68.6,  6.4, -.72, .109, 20.6, -.016],
 [6.21, -30.4, 58.6,  9.1, -.83, .08,  18.3, -.021],
 [6.73, -26.6, 50.6, 11.6, -.81, .062, 14.8, -.022],
 [7.27, -21.4, 45.3, 13.8, -.69, .076, 11.8, -.018],
 [7.82, -14.3, 44.7, 18.2, -.51, .094, 13.1, -.005],
 [8.38,  -5.6, 48.9, 20.8, -.29, .124, 14.7,  .011],
 [8.97,   3.7, 53.1, 22.2, -.06, .179, 13.2,  .027],
 [9.48,  10.1, 57.5, 22.7,  .19, .268, 11.7,  .038],
 [9.93,  10.6, 63.6, 19.6,  .39, .363, 13.4,  .039],
 [10.4,   5.1, 70.1, 15.9,  .53, .453, 15.4,  .027],
 [10.88, -2.4, 76.3, 13.0,  .56, .498, 15.8,  .017],
 [11.29, -8.5, 80.3, 11.7,  .47, .463, 16.7,  .011],
 [11.88,-12.8, 81.6, 10.5,  .21, .32,  17.3,  .004],
 [12.45,-14.1, 81.1, 10.3, -.04, .17,  17.9,  0],
 [13.00,-14.5, 80.6, 10.2, -.18, .11,  18.2,  0],
];

export function curve(rows,k){
  const n=rows.length,diagonal=new Float64Array(n),rhs=new Float64Array(n);
  const width=i=>rows[i+1][0]-rows[i][0];
  const slope=i=>(rows[i+1][k]-rows[i][k])/width(i);
  for(let i=1;i<n-1;i++){
    const a=width(i-1),b=width(i);
    const div=2*(a+b)-a*diagonal[i-1];
    diagonal[i]=b/div;
    rhs[i]=(6*(slope(i)-slope(i-1))-a*rhs[i-1])/div;
  }
  for(let i=n-2;i>0;i--)rhs[i]-=diagonal[i]*rhs[i+1];
  return t=>{
    if(t<=rows[0][0])return rows[0][k];
    if(t>=rows[n-1][0])return rows[n-1][k];
    let i=0;while(t>rows[i+1][0])i++;
    const h=width(i),u=(t-rows[i][0])/h,v=1-u;
    return v*rows[i][k]+u*rows[i+1][k]+h*h*((v*v*v-v)*rhs[i]+(u*u*u-u)*rhs[i+1])/6;
  };
}
const track=stations[0].slice(1).map((_,i)=>curve(stations,i+1));

// Constant speed in the middle with cosine acceleration at either end.
// Applied to log distance, this gives a steady change in image size.
export function travel(t,start,end,edge=.28){
  const u=MathUtils.clamp((t-start)/(end-start),0,1);
  const shoulder=x=>.5*(x-Math.sin(Math.PI*x/edge)*edge/Math.PI)/(1-edge);
  if(u<edge)return shoulder(u);
  if(u>1-edge)return 1-shoulder(1-u);
  return (u-.5*edge)/(1-edge);
}

export function portraitPath(t,{target,eye,bill,pos,rail}){
  const e=(a,b)=>ease(t,a,b);
  const [x,y,z,a,b,length,roll]=track.map(f=>f(t));
  // Climb the upper side of the folded wrist and let the rows of
  // overlapping coverts lead the eye towards the nape.
  const mantle=e(7.23,9.20)*(1-e(9.53,10.90));
  const close=travel(t,-.14,2.62,.31);
  const swing=travel(t,2.76,4.92,.36),arc=4*swing*(1-swing);
  const orbit=e(2.08,5.16),drop=e(4.66,5.94);
  const widen=travel(t,10.91,lift-.05,.34);
  const point=eye.clone().add(mm(-.065,.15,.0));
  const ratio=Math.pow(109/9.46,1-close);
  target.copy(point).lerp(pos.clone().add(mm(-2,56,5)),.671*(ratio-1)/(109/9.46-1));
  target.lerp(bill.clone().add(mm(-1.74,-.29,.04)),swing)
    .add(mm(-1.66*arc,1.04*arc,3.28*arc));
  let dist=(9.46+11.54*swing)*ratio;
  let az=-.207+.223*travel(t,-.18,2.39)-.53*orbit;
  let el=.103-.082*close+.14*orbit+.232*arc;
  target.lerp(mm(x-5.1*mantle,y+5.9*mantle,z-.92*mantle).add(pos),drop);
  az=lerp(az,a+.13*mantle,drop);el=lerp(el,b-.145*mantle,drop);
  dist=lerp(dist,length+3.3*mantle,drop);
  const base=pos.clone().add(mm(rail.x,59+rail.y,rail.z));
  const near=dist;
  dist*=Math.pow(1000*rail.dist/near,widen);
  // Frame the crown until we have room to include the whole torso.
  target.lerp(base,(dist-near)/(1000*rail.dist-near));
  az=lerp(az,rail.az,widen);el=lerp(el,rail.el,widen);
  const aperture=lerp(lerp(.021,.0118,close),.020,swing);
  return {arm:direction(az,el),dist:dist*.001,roll:lerp(roll*drop,rail.roll,widen),
    focus:focusOnCoat(t,.001*dist),aperture:aperture*(1-widen),
    power:lerp(lerp(136,105,close)+27*swing,118,drop)+6*widen,
    angle:7+16*drop-16*widen};
}

// Follow both feet on approach, hold the nearest digit through contact,
// then ease up to a portrait. The point on the wood is never animated.
export function touchdown(t,{target,feet,eye,pos,rail}){
  const e=(a,b)=>ease(t,a,b);
  const move=travel(t,approachAt,arrival-.06,.395),detail=e(arrival-.42,arrival+.86);
  const approachZoom=travel(t,arrival-1.28,arrival+.22,.272);
  const near=feet.L.getWorldPosition(new V()),far=feet.R.getWorldPosition(new V());
  const joint=near.lerp(far,.47-.434*detail);
  const grip=joint.add(mm(-4.36+2.24*detail,-2.40-2.47*detail,1.42));
  const back=e(arrival+.92,arrival+2.88),lookUp=e(arrival+1.05,arrival+2.93);
  const shoulder=pos.clone().add(mm(13,40.4,1));
  target.lerp(grip,move);
  target.y-=.018*move*(1-e(arrival-.47,arrival+.09));
  const hold=eye.clone().lerp(shoulder,.883);
  target.lerp(hold,lookUp);
  const arm=direction(rail.az,rail.el).lerp(direction(-.603+.669*detail,.24-.036*detail),move).normalize();
  arm.lerp(direction(-.32,.17),back).normalize();
  const approach=rail.dist*Math.pow((.119-.089*detail)/rail.dist,approachZoom);
  const dist=approach*Math.pow(.196/approach,back);
  return {arm,dist,roll:rail.roll*(1-move),
    focus:focusOnCoat(t,dist),
    aperture:.012*move+.006*back,
    power:lerp(lerp(119-38*rail.glint,150,move),131,back),
    angle:7+16*move*(1-back)};
}
