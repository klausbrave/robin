import {MathUtils} from 'three';
import cues from './sunwing-cues.json' with {type:'json'};
const {smootherstep:ease}=MathUtils;
// Seconds from the start of the crouch. At 1.027 s of the original flight
// the first bend and the loaded part of the wingbeat coincide. Keep moving
// through it, then let the bird glide across the clearing in ordinary light.
export const timing=[
  [-1,-1],[0,0],[.84,.2583333333],[1.55,.624],[2.15,.916],
  [2.44,1.002],[2.86,1.019],[3.39,1.0248],[3.94,1.02938],
  [4.53,1.0344],[4.92,1.042],[5.25,1.091],[5.73,1.334],
  [6.68,1.923],[7.55,2.504],[8.42,3.081],[9.39,3.744],
  [10.43,4.456],[11.38,5.045],[11.86,5.246],[12.43,5.385],
  [13,5.5356370876],[14,6.2273037543],[17,9.2273037543]
];
// Cubic interpolation with a weighted harmonic slope on each monotone
// run. Tangents vanish at the extrema so the lens cannot overshoot the rail.
export function interpolate(rows,c=1,clock=false){
  const slope=i=>(rows[i][c]-rows[i-1][c])/(rows[i][0]-rows[i-1][0]);
  const m=rows.map(([t],i)=>{
    if(i===0||i===rows.length-1)return 0;
    if(clock&&i===1)return slope(2);
    if(clock&&i===rows.length-2)return 1;
    const a=slope(i),b=slope(i+1);
    if(a*b<=0)return 0;
    const h=t-rows[i-1][0],k=rows[i+1][0]-t;
    return (3*(h+k))/((h+2*k)/a+(2*h+k)/b);
  });
  return t=>{
    if(t<=rows[0][0])return rows[0][c];
    let i=1;
    while(i<rows.length-1&&t>rows[i][0])i++;
    const a=rows[i-1],b=rows[i];
    if(t>=b[0])return b[c];
    const h=b[0]-a[0],u=(t-a[0])/h;
    return a[c]+(b[c]-a[c])*u*u*(3-2*u)+h*u*(1-u)*(m[i-1]*(1-u)-m[i]*u);
  };
}
const rig=interpolate(timing,1,true);

export const clock=t=>t<=0?t:t>=14?6.2273037543+t-14:rig(t);

// Aim in world space. The camera dives once, keeping the sun fixed while
// the bird crosses it. The last six seconds stay above the lower branches.
const knots=[
 // sec   az      el    roll   range   offset from chest (mm)
 [-.40, -.18,  .11,   0,    .183, 14,-15,0],
 [0,    -.18,  .11,   0,    .188, 14,-15,0],
 [ .48, -.139, .147, .01,   .304,  7, -8,0],
 [1.13, -.052, .116, .062,  .393,  1,  1,0],
 [1.59, -.105,-.096, .16,   .410,  3,  3,0],
 [2.07, -.153,-.491, .382,  .398,  7,  4,0],
 [2.52, -.145,-.788, .598,  .362, 10,  4,-2],
 [3.04, -.083,-.915, .722,  .321, 10,  5,-3],
 [3.62,  .044,-.941, .832,  .287, 10,  5,-3],
 [4.25,  .25, -.856,1.021,  .284, 10,  5, 1],
 [4.86,  .393,-.708,1.037,  .324, 10,  4, 3],
 [5.32,  .393,-.453, .768,  .393, 10,  2, 3],
 [5.91,  .293,-.053, .316,  .429,  4, -2, 0],
 [6.59,  .241, .145, .064,  .408, -8,  2, 0],
 [7.82,  .461, .358,-.026,  .448,-12,  3, 0],
 [9.09,  .606, .382,-.068,  .506, -6,  4, 0],
 [10.08, .413, .244,-.038,  .470,  8,  3, 0],
 [10.94, .146, .079, .007,  .401,  9,  4, 0],
 [11.65,-.115, .028, .022,  .363, 10,  5, 0],
 [12.27,-.292, .112, .013,  .346, 11,  5, 0],
 [13,   -.41,  .186, 0,     .332,  9,  3, 0],
 [13.6, -.34,  .18,  0,     .200, 10,-10, 0]
];
const curves=knots[0].slice(1).map((_,i)=>interpolate(knots,i+1));
export function cameraRail(t){
  const [az,el,roll,dist,x,y,z]=curves.map(sample=>sample(t));
  const {sunrise,fan,sunset,lift}=cues;
  const glint=ease(t,sunrise-lift,fan-lift-.74)*(1-ease(t,fan-lift+.86,sunset-lift));
  const room=ease(t,2.61,3.83)*(1-ease(t,4.4,5.32));
  return {az,el,roll,dist,x,y,z,glint,room};
}
