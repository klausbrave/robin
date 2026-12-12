import {MathUtils,Vector3} from 'three';

const {smoothstep:S}=MathUtils;
const {abs,sin,sqrt,floor}=Math;
const V=Vector3;
export const fanStride=12;

// Short, loose underfeathers fill the spaces between contour feathers.
// Store a barycentric follicle and a tangent in the actual skin triangle.
// A rigid transform, vocal swelling or head turn then moves the whole fan.
export function growDown(geometry){
  const {position,normal}=geometry.attributes,I=geometry.index.array;
  const a=new V(),b=new V(),c=new V(),u=new V(),v=new V(),m=new V(),p=new V();
  const na=new V(),nb=new V(),nc=new V(),n=new V(),flow=new V(),radial=new V();
  const patches=new Map();
  let state=13168529;
  const rand=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296);
  for(let i=0;i<I.length;i+=3){
    const A=I[i],B=I[i+1],C=I[i+2];
    a.fromBufferAttribute(position,A).multiplyScalar(1000);
    b.fromBufferAttribute(position,B).multiplyScalar(1000);
    c.fromBufferAttribute(position,C).multiplyScalar(1000);
    u.subVectors(b,a);v.subVectors(c,a);
    const area=m.crossVectors(u,v).length()*.5;
    if(area<.00035||area>2.5)continue;
    const uu=u.dot(u),uv=u.dot(v),vv=v.dot(v),det=uu*vv-uv*uv;
    if(det<1.e-8)continue;
    na.fromBufferAttribute(normal,A);nb.fromBufferAttribute(normal,B);nc.fromBufferAttribute(normal,C);
    const face=S(a.y,62,73)*(1-S(a.x,-14,1)),mask=face*(1-S(a.x,-33,-25));
    const bib=(1-S(a.x,-28,4))*(1-face);
    const count=floor(area*(3.4+6.7*bib+11.4*face+27.0*mask)+rand());
    for(let j=0;j<count;j++){
      const w=sqrt(rand()),d=w*rand(),e=w-d;
      p.copy(a).addScaledVector(u,d).addScaledVector(v,e);
      n.copy(na).multiplyScalar(1-w).addScaledVector(nb,d).addScaledVector(nc,e).normalize();
      const side=p.z>0?1:-1;
      radial.set(p.x+23.21453,p.y-78.68870,p.z-side*11.61413);
      const radius=radial.length();
      if(radius<3.13)continue;
      const eye=1-S(radius,3.55,8.9);
      const beak=(1-S(p.x,-35.7,-31.3))*(1-S(abs(p.z),1.4,6.5))*(1-S(abs(p.y-77.3),1.3,5.6));
      if(beak>.92&&abs(p.z)<1.69&&p.y>75.96&&p.y<79.18)continue;
      // A short second population crosses the longer filaments on the
      // changing flow around the forehead and nostril. Keep it close to
      // the skin so the exposed tips still sweep away from the bill.
      const cross=mask>.04&&rand()<.27*mask;
      const low=1-S(p.y,63,81);
      const front=1-S(n.x,-.92,-.14);
      const lateral=2*S(p.z+.81*sin(p.y*.45)+.34*sin(.74*p.x),-3.5,3.5)-1;
      const brow=S(p.y,77.88,81.3);
      flow.set(.79-.52*low,(.385*brow-.25)-low*.58,lateral*(.10+.32*front));
      if(eye>.001){
        radial.addScaledVector(n,-radial.dot(n)).normalize();
        flow.lerp(radial,.76*eye);
      }
      if(beak>.01){
        // Short nasal coverts keep clear of the lips and the nostril.
        flow.lerp(m.set(-.12,MathUtils.clamp((77.2-p.y)*.36,-.79,.78),side*.34),beak*.57);
      }
      flow.addScaledVector(n,-n.dot(flow));
      if(flow.lengthSq()<.0008)continue;
      const curl=.21*sin(.64*p.y-.41*p.z+.283*p.x)+.10*sin(.94*p.z-.64*p.x);
      flow.normalize().applyAxisAngle(n,cross?(rand()-.5)*6.283:curl+(.30+.22*bib)*(rand()-.5));
      // Solve for an in-plane direction in the posed triangle's basis.
      const x=flow.dot(u),y=flow.dot(v);
      let s=(x*vv-y*uv)/det,t=(y*uu-x*uv)/det;
      const mag=Math.sqrt(s*s+t*t);if(mag<1.e-5)continue;
      s/=mag;t/=mag;
      const length=(cross?.65:1)*(1.56+.84*bib-.54*face)*(.62+.81*rand())*(1-.41*eye)*(1-.31*beak);
      const loft=(cross?.56:1)*(.72+.54*bib-.26*face)*(.45+.63*rand())*(1-.51*eye)*(1-.34*beak);
      const pitch=(.85+.3*rand())*(1-.16*face);
      const key=(floor(a.x/3.7)+25)*2048+(floor(a.y/3.7)+2)*64+floor(a.z/3.7)+16;
      let patch=patches.get(key);
      if(!patch){patch={ref:A,values:[]};patches.set(key,patch);}
      patch.values.push(A,B,C,rand()*91.571,d,e,s,t,length,loft,pitch,rand());
    }
  }
  const out=[];
  for(const patch of patches.values()){
    const {ref,values}=patch;
    out.push({ref,groups:new Float32Array(values)});
  }
  return out;
}
