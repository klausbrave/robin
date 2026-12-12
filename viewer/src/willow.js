import {barkRelief} from './bark-grain.js';
import {BufferGeometry,DoubleSide,Float32BufferAttribute,MathUtils} from 'three';

// The grip and the return are 105 mm apart on a 10 mm radius twig.
// Preserve those two cylinders, allowing the rest of the willow to knot
// and taper. Keep the original material and its skinned toe shadow field.
export const gripStep=.035;
export const grips=Object.freeze([0,-gripStep,-2*gripStep,-3*gripStep]);
export function gripDistance(x) {
  return Math.min(...grips.map(y=>Math.abs(y-x)));
}
export function nextHop(x,sign) {
  const i=MathUtils.clamp(Math.round(-x/gripStep),0,grips.length-1);
  const direction=i===0?1:i===grips.length-1?-1:sign;
  return {direction,travel:grips[i+direction]-x};
}
export function returnDistance(x) {
  return (x<grips.at(-1)/2?0:grips.at(-1))-x;
}
export function shapePerch(rail,{interactive=false}={}){
  // Two more bare sections allow a short series of hops in the viewer.
  const {smoothstep}=MathUtils, {sin,cos,abs,PI}=Math;
  let seed=610;
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
  function point(x,a){
    const gap=interactive?gripDistance(x):Math.min(abs(x),abs(x+.105));
    const free=smoothstep(gap,.014,.031);
    const bend=Math.max(0,x-.016)+Math.min(0,x+.129);
    const lobe=sin(5*a+17*x)+.63*cos(9*a+14*x)+.46*sin(24*a+40*x);
    const scale=.01+free*(.0006*lobe+.0012*sin(x*64)+.00025*sin(a*13+310*x));
    const detail=barkRelief(x,a)*(interactive?smoothstep(gap,.014,.018):1);
    const r=scale+abs(bend)*.047+detail;
    const y=-.01-.63*abs(bend)**1.52+free*.0017*sin(x*47);
    return [x,y+r*cos(a),r*sin(a)-.33*bend+free*.0022*cos(39*x)];
  }
  const p=[],uv=[],col=[],idx=[];
  function vertex(pt,x,y,c){
    p.push(...pt);uv.push(x,y);col.push(...c);
    return p.length/3-1;
  }
  function geometry(){
    const g=new BufferGeometry();
    for(const [name,val,stride] of [['position',p,3],['uv',uv,2],['color',col,3]])
      g.setAttribute(name,new Float32BufferAttribute(val,stride));
    g.setIndex(idx);g.computeVertexNormals();
    return g;
  }
  const steps=800, sides=112, row=sides+1;
  for(let i=0;i<=steps;i++){
    const t=(i/steps-.5)*2,x=.19*t+.66*t**3;
    for(let j=0;j<=sides;j++){
      const a=(j/sides-.5)*2*PI;
      const grain=.8+.14*sin(a*11+x*56)+.06*cos(a*27-120*x)+.19*random();
      const shade=grain*(.84+.19*cos(a));
      const k=vertex(point(x,a),.42+.089*a+.0024*sin(a*4+15*x),.44+x/.105,[shade,.99*shade,.94*shade]);
      if(i&&j)idx.push(k-row-1,k-row,k-1,k-1,k-row,k);
    }
  }
  rail.geometry.dispose();rail.geometry=geometry();rail.geometry.addGroup(0,idx.length,0);
  if(interactive)rail.geometry.userData.hopGrips=true;
  const bark=rail.material[0];
  bark.vertexColors=true;bark.side=DoubleSide;bark.needsUpdate=true;
}
