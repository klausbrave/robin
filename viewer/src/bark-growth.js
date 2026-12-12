import {BufferGeometry,Color,DoubleSide,Float32BufferAttribute,Mesh,MeshStandardMaterial,Vector3} from 'three';

const {sin,cos,abs,min,max,PI}=Math;
const tau=PI*2;
const pigment=s=>s.split(' ').map(v=>new Color('#'+v));
const greens=pigment('525b25 5c6127 71782c 747f30 485422 748330 676c27 596729');
const lichens=pigment('6e755d 828366 70765f 738267 757d62 6d795a 878c72');
const scales=pigment('684625 664e38 876342 966947 755537 614329 9e815b 694c31');
import {gripDistance} from './willow.js';

// Both rails are lofted through successive cross sections. Follow actual
// connected longitudinal edges, interpolating even on the widely spaced
// sections of the live fence. All subsequent construction uses millimetres.
function barkSurface(geometry){
  const {position,normal}=geometry.attributes;
  const byX=new Map();
  for(let i=0;i<position.count;i++){
    const x=position.getX(i)*1000;
    if(x< -270||x>210)continue;
    if(!byX.has(x))byX.set(x,[]);
    byX.get(x).push(i);
  }
  const rings=[...byX.keys()].sort((a,b)=>a-b);
  const rows=rings.map(x=>byX.get(x));
  function section(x){
    let lo=0,hi=rings.length-1;
    while(hi-lo>1){
      const mid=(lo+hi)>>1;
      if(rings[mid]>x)hi=mid;
      else lo=mid;
    }
    return lo;
  }
  const p=new Vector3(),n=new Vector3(),v=new Vector3();
  return function locate(x,angle){
    if(!rings.length||x<rings[0]||x>=rings.at(-1))return;
    const i=section(x),t=(x-rings[i])/(rings[i+1]-rings[i]);
    const row=rows[i],other=rows[i+1];
    const target=new Vector3(0,cos(angle),sin(angle));
    let best=-1,edge;
    for(let j=1;j<min(row.length,other.length)-1;j++){
      p.fromBufferAttribute(position,row[j]).lerp(v.fromBufferAttribute(position,other[j]),t);
      if(p.y<-.0148)continue;
      n.fromBufferAttribute(normal,row[j]).lerp(v.fromBufferAttribute(normal,other[j]),t).normalize();
      const score=n.dot(target);
      if(score>best){best=score;edge=j;}
    }
    if(best<.61)return;
    const pitch=500*p.fromBufferAttribute(position,row[edge-1])
      .distanceTo(v.fromBufferAttribute(position,row[edge+1]));
    // Follow the two triangles in each cell, including the real drying
    // checks. Each stem and crust can meet the bark exactly at height zero.
    return (u,z,h)=>{
      const x0=x+u,lo=section(x0);
      const ax=(x0-rings[lo])/(rings[lo+1]-rings[lo]);
      const at=max(0,min(row.length-1.001,edge+z/max(.3,pitch)));
      const j=Math.floor(at),az=at-j;
      const low=ax+az<=1;
      const a=low?rows[lo][j]:rows[lo+1][j+1];
      const b=rows[lo][j+1],c=rows[lo+1][j];
      const wa=abs(1-ax-az),wb=low?az:1-ax,wc=low?ax:1-az;
      p.fromBufferAttribute(position,a).multiplyScalar(wa)
        .addScaledVector(v.fromBufferAttribute(position,b),wb)
        .addScaledVector(v.fromBufferAttribute(position,c),wc);
      n.fromBufferAttribute(normal,a).multiplyScalar(wa)
        .addScaledVector(v.fromBufferAttribute(normal,b),wb)
        .addScaledVector(v.fromBufferAttribute(normal,c),wc).normalize();
      return p.multiplyScalar(1000).addScaledVector(n,h);
    };
  };
}

export function addBarkGrowth(rail){
  const name='Willow · moss cushions, lichen and peeling bark';
  const old=rail.children.find(m=>m.name===name);
  if(old){old.removeFromParent();old.geometry.dispose();old.material.dispose();}
  const surface=barkSurface(rail.geometry);
  const clearance=rail.geometry.userData.hopGrips?x=>gripDistance(x/1000)*1000:x=>min(abs(x),abs(x+105));
  let state=0x813a9;
  const rnd=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
  const pick=a=>a[Math.floor(rnd()*a.length)];
  const pos=[],col=[],idx=[];
  function vertex(p,c,l){
    const i=pos.length/3;
    pos.push(.001*p.x,.001*p.y,.001*p.z);
    col.push(l*c.r,l*c.g,l*c.b);
    return i;
  }
  function strip(k,stride){
    idx.push(k-stride-1,k-1,k,k-stride-1,k,k-stride);
  }

  // A low irregular pad supports the whorls of minute curved leaves.
  function cushion(at,r){
    const c=pick(greens),phase=tau*rnd();
    for(let j=0;j<=4;j++)for(let k=0;k<=15;k++){
      const a=tau*k/15,t=j/4;
      const radius=r*t*(.91+.13*cos(3*a+phase)+.094*sin(5*a-phase));
      const h=r*(.34-.48*t*t+.044*sin(5*a)*t);
      const id=vertex(at(radius*cos(a),radius*.78*sin(a),h),c,.29+.24*rnd());
      if(j&&k)strip(id,16);
    }
    for(let j=0;j<12;j++){
      const a=tau*rnd(),d=Math.sqrt(rnd())*.91;
      const x=r*d*cos(a),z=.74*r*d*sin(a);
      const h=r*(.39+.27*rnd()-.27*d*d);
      const hue=j%3?c:pick(greens);
      const lean=.17+rnd()*.29;
      // The lateral leaves meet this inclined stem, rooted below the
      // cushion surface. Its ridge is narrower than the smallest leaf.
      for(let i=0;i<=2;i++){
        const y=(h*.68+.16)*i*.5-.16,w=.027*r;
        const u=x+y*lean*cos(a),v=z+y*lean*sin(a);
        vertex(at(u-w*sin(a),v+w*cos(a),y),hue,.33+.18*i);
        const k=vertex(at(u+w*sin(a),v-w*cos(a),y),hue,.28+.15*i);
        if(i)strip(k,2);
      }
      for(let i=0;i<8;i++){
        const az=a+i*2.39996,turn=(rnd()-.5)*.94;
        const lift=.56+.48*rnd();
        const f=i/8,span=(.32+.23*rnd())*r*(1.-.52*f);
        const w=r*(.044+.042*rnd());
        for(let k=0;k<=3;k++){
          const t=k/3,dir=az+t*turn;
          const y=h*(f*.61+t*.59)-.055*(1-t);
          const s=span*t*(1-.34*t);
          const u=x+s*cos(dir)+y*lean*cos(a),v=z+s*sin(dir)+y*lean*sin(a);
          const width=w*(.22+.78*sin(t*PI));
          const id=vertex(at(u-width*sin(dir),v+width*cos(dir),y),hue,lift*(.39+.65*t+.20*f));
          vertex(at(u+width*sin(dir),v-width*cos(dir),y+.061*r*sin(PI*t)),hue,lift*(.29+.46*t+.26*f));
          if(k)strip(id+1,2);
        }
      }
    }
  }
  // Broken drifts of crust along the grain. Each fragment has its own
  // shallow scalloped rim, with gaps between the small outlying flecks.
  function patch(at,r){
    const phase=tau*rnd(),tilt=(rnd()-.5)*.39;
    const count=8+Math.floor(rnd()*6);
    for(let i=0;i<count;i++){
      const c=pick(lichens),x=r*(1.94*rnd()-.97);
      const z=tilt*x+r*(.13*sin(phase+x*2.1)+(rnd()-.5)*.53);
      const reach=r*(.13+.62*rnd()**2),width=r*(.054+.12*rnd());
      const turn=tilt+(rnd()-.5)*1.13,crimp=tau*rnd(),light=.62+.28*rnd();
      for(let j=0;j<=5;j++)for(let k=-2;k<=2;k++){
        const t=j/5,s=k*.5;
        const u=reach*(t-.5+.068*sin(6*s+crimp));
        const w=width*s*(.28+.64*sin(t*PI)+.35*rnd());
        const v=w+width*.23*sin(6*t+crimp);
        const base=sin(t*PI)*(.93-.5*s*s);
        const h=-.039+base*(.11+.044*rnd())+.017*sin(9*s+4*t+crimp);
        const id=vertex(at(x+u*cos(turn)-v*sin(turn),z+u*sin(turn)+v*cos(turn),h),
          c,light*(.43+.35*base+.18*rnd()+.16*s*s));
        if(j&&k>-2)strip(id,5);
      }
    }
  }
  function peel(at,r){
    const c=pick(scales),tilt=(rnd()-.5)*.46,sgn=rnd()<.5?1:-1;
    const curl=.067+.108*rnd(),w=r*(.041+.088*rnd());
    for(let j=0;j<=8;j++)for(let k=-2;k<=2;k++){
      const t=j/8,s=k*.5;
      const u=r*(t-.5+.065*sin(s*5+tilt)*t);
      const v=tilt*u+w*s*(.35+.5*sin(PI*t)+.15*rnd());
      const h=-.12+r*curl*t*t+.051*cos(s*4+t*2.1)+.10*t*s*s;
      const id=vertex(at(sgn*u,v,h),c,(.38+.32*t)*(.69+.54*rnd())*(abs(k)===2?1.27:1));
      if(j&&k>-2)strip(id,5);
    }
  }
  function place(x,a,r,build){
    const safe=min(r,(clearance(x)-13.25)*.60);
    if(safe<.32)return;
    const at=surface(x,a);
    if(at)build(at,safe);
  }
  // The two exposed margins weather differently. Keep a bare stretch
  // beside one foot and let a seam of moss run behind the other.
  for(const [x,a,r] of [
    [-20.3,.24,1.73],[-18.1,.27,1.23],[-16.3,.19,.78],[-23.4,-.53,1.06],
    [16.4,-.84,1.02],[21.7,.41,1.39],[23.5,.48,.76],
    [-120.8,.05,1.42],[-124.6,-.82,.99],[-87.9,.74,1.44],[-85.3,.63,.92],
  ])place(x,a,r,cushion);
  for(const [x,a,r] of [
    [-19.2,.84,1.29],[-16.6,.78,.65],[-15.9,-.47,1.19],
    [16.1,1.22,.77],[20.1,.19,1.39],[22.5,.24,.58],[19.2,-1.11,1.07],
    [-123.3,.59,1.56],[-121,.62,.52],[-88,.12,1.51],[-84.7,.08,.88],
  ])place(x,a,r,patch);
  for(const [x,a,r] of [
    [-16.8,1.31,2.17],[-21.8,-.87,2.11],[17.6,.73,3.51],[19.3,-.25,1.85],
    [-119.8,.54,1.27],[-86,-.44,3.23],
  ])place(x,a,r,peel);
  for(let i=0;i<35;i++){
    const x=-229+rnd()*390,a=(rnd()-.5)*2.49;
    place(x,a,1.13+rnd()*1.47,cushion);
    if(i%2===0)place(x+2.61,a+.05,.83+rnd(),cushion);
    place(x+(rnd()-.5)*16,a+.18,.79+1.34*rnd(),patch);
  }
  for(let i=0;i<96;i++)place(-231+rnd()*396,(rnd()-.5)*3,1.7+4.18*rnd(),peel);
  if(!idx.length)return;
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new Float32BufferAttribute(col,3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat=new MeshStandardMaterial({vertexColors:true,side:DoubleSide,roughness:.86});
  const growth=new Mesh(geo,mat);
  growth.name=name;
  growth.receiveShadow=growth.castShadow=true;
  rail.add(growth);
  return growth;
}
