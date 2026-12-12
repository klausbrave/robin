import {branchFamily,chartScale,tileCode} from './barb-chart.js';
import {vaneCoordinates} from './macro-surface.js';

const {abs,floor,min,max}=Math;

// A compact spatial index in a *single connected vane*. At a gap, stop
// rather than moving the sample onto a neighbouring disjoint bundle. The
// three barycentric indices stay valid as the animated donor twists.
export function brushChart(f){
  const {geometry:g}=f.owner,uv=g.attributes.uv1,I=g.index.array;
  const tile=tileCode(uv.getX(f.ref),uv.getY(f.ref));
  const bins=Array.from({length:8*12},()=>[]);
  const bx=x=>min(7,max(0,floor((x+1.35)*(8/2.7))));
  const by=y=>min(11,max(0,floor(y*11)));
  const coords=new Map();
  const read=i=>{
    if(!coords.has(i))coords.set(i,vaneCoordinates(uv.getX(i),uv.getY(i)));
    return coords.get(i);
  };
  for(const i of f.faces){
    const a=I[i],b=I[i+1],c=I[i+2];
    const [x,y]=read(a),[p,q]=read(b),[r,s]=read(c);
    const ex=p-x,ey=q-y,dx=r-x,dy=s-y,D=ex*dy-dx*ey;
    if(abs(D)<1e-9)continue;
    const T={a,b,c,x,y,ex:ex/D,ey:ey/D,dx:dx/D,dy:dy/D};
    for(let v=by(min(y,q,s)),top=by(max(y,q,s));v<=top;v++)
      for(let u=bx(min(x,p,r)),right=bx(max(x,p,r));u<=right;u++)bins[v*8+u].push(T);
  }
  let tri,B,C;
  function contains(x,y){
    const list=bins[by(y)*8+bx(x)];
    for(let k=0;k<list.length;k++){
      const t=list[k],a=x-t.x,b=y-t.y;
      const v=a*t.dy-b*t.dx;if(v<-.000004)continue;
      const w=b*t.ex-a*t.ey;if(w<-.000004||v+w>1.000004)continue;
      tri=t;B=max(0,min(1,v));C=max(0,min(1-B,w));return true;
    }
    return false;
  }
  function append(out,i){
    // Float32 can losslessly carry two unsigned twelve-bit weights.
    // Reconstruct the third weight after decoding so they sum to one.
    const b=Math.round(B*4095),c=min(4095-b,Math.round(C*4095));
    out[i]=tri.a;out[i+1]=tri.b;out[i+2]=tri.c;out[i+3]=b*4096+c;
  }
  return {tile,contains,append};
}

export const guideStations=9;
export const curveStride=guideStations*4+4;
export function readWeights(size){
  const b=floor(size/4096)/4095,c=(size%4096)/4095;
  return [1-b-c,b,c];
}

// Follow a single level set outwards. Fine grooves taper into a loose fan
// past the last attached sample. Its tangent, displacement and shading use
// the last two *posed* anchors, even during a shake or a tight bank.
export function traceBarbs(f,density=100,inspect){
  const chart=brushChart(f),scale=chartScale(f.owner.name);
  const buffer=new Float32Array((6+Math.ceil(Math.max(16,scale*density*.01078)*2))*curveStride);
  let count=0;
  for(const side of [-1,1]){
    const family=branchFamily(chart.tile,side,scale,density);
    const from=Math.ceil(family.lane(0,.114)),to=floor(family.lane(0,.974));
    for(let id=from;id<=to;id++){
      const inVane=u=>chart.contains(side*u,family.at(id,u));
      const start=.009;
      if(!inVane(start))continue;
      let high=start+.041,low=start;
      while(high<1.33&&inVane(high)){low=high;high+=.041;}
      if(low<.062)continue;
      for(let j=0;j<5;j++){
        const u=(low+high)*.5;
        if(inVane(u))low=u;else high=u;
      }
      const end=low;
      const offset=count*curveStride;
      let attached=true;
      for(let k=0;k<guideStations;k++){
        const u=start+(end-start)*k/(guideStations-1);
        if(!inVane(u)){attached=false;break;}
        chart.append(buffer,offset+4*k);
      }
      if(!attached)continue;
      const flag=offset+4*guideStations;
      buffer[flag]=id;buffer[flag+1]=family.at(id,start);
      buffer[flag+2]=side*end;buffer[flag+3]=family.at(id,end);
      if(inspect)inspect(family,id,buffer,offset);
      count++;
    }
  }
  if(count*curveStride>buffer.length)throw Error('Barb allocation overflow');
  return buffer.slice(0,count*curveStride);
}
