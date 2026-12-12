import {BufferGeometry, Float32BufferAttribute, MathUtils, Vector3} from 'three';

import {constrainShafts} from './shaft-constraint.js';
import {refineFlightGrid} from './flight-grid.js';

// Full shaft lengths in mm, in the order used by source/morphology.py.
export const flightLengths={
  P:[56.5,58,59,60.5,64,64.5,63,59.5,50.5,25],
  S:[55,54,53,51.5,49,47,43.5,35.5,24],
  R:[62,63,63,63.5,63.5,62],
};
const {sin,cos,PI,sqrt,abs,max,min,exp}=Math;
const {clamp,smoothstep:smooth,lerp}=MathUtils;
const bell=(x,a,w)=>exp(-(((x-a)/w)**2));
const mm=(a,i)=>new Vector3().fromBufferAttribute(a,i).multiplyScalar(1000);
export function flightCoordinates(uv,i,tail=false){
  const x=(uv.getX(i)*(tail?4:8))%1,y=((1-uv.getY(i))*(tail?3:5))%1;
  return [clamp((x-.5)*(tail?2/.92:224/106),-1,1),clamp(tail?(y-.04)/.92:(160*y-3)/154,0,1)];
}

// In the folded wing the webs nest on one continuous convex envelope.
// Solve arclength along each lane. At a given (x,y) each successive
// sheet sits a fraction of a millimetre below its dorsal neighbour.
// Dimensions are artistic fits to the flank, not quill diameter data.
function foldedArc(tag,index,side,L,seed){
  const primary=tag==='P';
  const lane=primary?index:-index-1;
  const x0=primary?2.75+index*.71:-1.53+index*1.02;
  const zOf=(x,y)=>{
    const d=y+.39*x-56.;
    return 21.32-.00486*(x-15)**2-.021*d*d+.041*d-.243*lane
      -1.82*(1-smooth(x,16,31))-3.02*smooth(d,.74,5.8)*(1-smooth(x,23,42))
      -4.98*smooth(d,5.2,11.8)*(1-smooth(x,21,36));
  };
  const point=x=>{
    const rank=primary?lane:-1.28-.638*index;
    const y=60.65-.511*x-rank*(1.22-.016*x)
      +1.14*sin(PI*(x-x0)/(L*.93))+.096*sin(seed)*smooth(x,8,46);
    return new Vector3(x,y,side*zOf(x,y));
  };
  const n=96, path=[point(x0)], step=L/n;
  for(let i=1;i<=n;i++){
    const a=path[i-1];let dx=step;
    for(let j=0;j<5;j++)dx*=step/point(a.x+dx).distanceTo(a);
    path.push(point(a.x+dx));
  }
  return (t,width,height,axial)=>{
    const w=clamp(t,0,1)*n,j=min(n-1,Math.floor(w));
    const a=path[j],b=path[j+1],p=a.clone().lerp(b,w-j);
    // Project transverse distances onto the local tangent of the stack.
    // Soft edges turn inward. Do not flatten the exposed lips.
    const tangent=b.clone().sub(a).normalize();
    const edge=new Vector3(tangent.y,-tangent.x,0).normalize();
    const roll=smooth(abs(width),.4,6.7);
    const h=clamp(height,-.5,.6)*.105+.038*(1-roll)-.05*roll;
    const turn=(primary?.675:.758)-.205*smooth(t,.52,1);
    p.addScaledVector(tangent,axial).addScaledVector(edge,width*turn*(1-.06*roll));
    p.z=side*(zOf(p.x,p.y)+h);
    return p;
  };
}

function unrolledGuides(mesh){
  const g=mesh.geometry,{position,uv,skinIndex}=g.attributes;
  const tail=mesh.name==='Rectrices';
  const delta=g.morphAttributes.position?.[mesh.morphTargetDictionary?.['Folded remiges unfurl']];
  const entries=new Map();
  for(let i=0;i<position.count;i++){
    const joint=skinIndex.getX(i),id=mesh.skeleton.bones[joint].name;
    const [u,t]=flightCoordinates(uv,i,tail);
    if(abs(u)>.016)continue;
    const p=mm(position,i);if(delta)p.add(mm(delta,i));
    if(!entries.has(id))entries.set(id,[]);
    entries.get(id).push({p,t});
  }
  const result=new Map();
  for(const [id,points] of entries){
    const tag=id[0],index=Number(id.slice(1,3))-1,side=id.endsWith('L')?1:-1;
    const L=flightLengths[tag][index],seed=1.442+index*8.637+side*1.074+(tag==='S'?3:0);
    const lookup=points.sort((a,b)=>a.t-b.t);
    if(!L||lookup.length<10)throw Error('Incomplete feather chart '+id);
    function center(t){
      let j=1;while(j<lookup.length-1&&lookup[j].t<t)j++;
      const a=lookup[j-1],b=lookup[j];
      return a.p.clone().lerp(b.p,clamp((t-a.t)/max(1e-7,b.t-a.t),0,1));
    }
    const close=tail?null:foldedArc(tag,index,side,L,seed);
    // Reparameterise the shaped centreline to the specimen length. Apply
    // this to the web AND the thin shaft, including the two short P10s.
    function shape(p,t){
      const c=center(t),axis=center(min(1,t+.005)).sub(center(max(0,t-.005))).normalize();
      const normal=tail?new Vector3(0,1,side*.21):new Vector3(0,.29,side);
      normal.addScaledVector(axis,-normal.dot(axis)).normalize();
      const edge=new Vector3().crossVectors(axis,normal).multiplyScalar(side).normalize();
      const relative=p.sub(c);
      let w=relative.dot(edge),h=relative.dot(normal),axial=relative.dot(axis);
      const outer=tag==='P'?smooth(index,2,6):0,free=smooth(t,.53,.99);
      const onset=.625+.057*sin(seed*1.31);
      const clip=smooth(t,onset,onset+.146);
      const narrow=w<0;
      // Stagger the shoulders of the two webs. Tight outer slots open late.
      // The short leading P10 retains the measured length of the specimen.
      if(tail){
        const a=index/5;
        const lift=.72*sin(seed+.47)+.76*(1-a);
        c.y+=t*t*(lift+.47*cos(seed)*free);
        c.z+=side*(.31*sin(seed)*t*t+1.74*a*a*free);
        c.x+=(.44*sin(seed)+.5-.90*a*a)*t*t*t;
        const nick=bell(t,.879+.071*cos(seed),.015+.006*sin(seed));
        w*=1-free*(.154+.086*sin(seed))-(narrow?.116:.036)*clip
          -.129*nick*smooth(abs(w),1.81,4.51)+.025*free*sin(62*t+seed);
        c.addScaledVector(edge,.41*sin(seed*2.7)*t*free);
        h+=.13*sin(seed)*w*free;
        axial-=abs(w)*(.41+.25*sin(seed)+.25*(narrow?1:0))*free;
      }else{
        const trimmed=narrow?.155+.23*outer:.075+.14*outer;
        const slit=bell(t,.716+.131*sin(seed),.014+.005*cos(seed));
        const irregular=(.028*sin(seed+35*t)+.018*sin(86*t-2*seed))*clip;
        const bite=slit*max(0,(abs(w)-2.05)*.31)*(.10+.11*outer);
        const split=bell(t,.84+.077*sin(seed),.009)*smooth(abs(w),3.05,5.62);
        w*=1-(trimmed+.048*sin(seed))*clip-.091*free+1.21*irregular-1.17*bite-.163*split;
        axial-=abs(w)*free*(narrow?.62+.26*cos(seed):.235+.31*sin(seed));
        h+=w*(.075*sin(seed)+.038*sin(16*t+seed))*free;
        // The tip can curl around the last quarter of the shaft without
        // shifting the root. Carry this bend into the solid rachis too.
        const tip=free*t;
        c.addScaledVector(edge,(.87*sin(seed)+.31*cos(2*seed))*tip);
        c.addScaledVector(normal,(.81*cos(seed*1.4)-.32*outer)*tip);
      }
      return {c,axis,edge,normal,w,h,axial};
    }
    const arc=lookup.map(({p,t})=>shape(p.clone(),t).c);
    const arclength=arc.slice(1).reduce((length,p,j)=>length+p.distanceTo(arc[j]),0);
    const scale=L/arclength;
    function vertex(p,t){
      const {c,axis,edge,normal,w,h,axial}=shape(p,t);
      const open=c.sub(arc[0]).multiplyScalar(scale).add(arc[0])
        .addScaledVector(axis,axial).addScaledVector(edge,w).addScaledVector(normal,h);
      return {open,rest:close?close(t,w,h,axial):open};
    }
    result.set(id,{L,vertex,center});
  }
  return result;
}

// Derive normals at both endpoints of the fold. The shader recovers the
// current tangent frame from the deformed web instead of using rest tangents.
function install(mesh,guides){
  const g=mesh.geometry,{position,skinIndex,uv}=g.attributes;
  const tail=mesh.name==='Rectrices',shaft=mesh.name.startsWith('Flight_feather_shafts');
  const idx=mesh.morphTargetDictionary?.['Folded remiges unfurl'];
  const delta=g.morphAttributes.position?.[idx];
  const openBuffer=position.clone(), atlas=new Float32BufferAttribute(new Float32Array(position.count*4),4);
  for(let i=0;i<position.count;i++){
    const name=mesh.skeleton.bones[skinIndex.getX(i)].name;
    const guide=guides.get(name);
    if(!guide)throw Error('Missing guide '+name);
    const [u,t]=flightCoordinates(uv,i,tail);
    const id=Number(name.slice(1,3))+(tail?19:name.startsWith('S')?10:0)+(name.endsWith('L')?0:25);
    atlas.setXYZW(i,u,t,id,name.endsWith('L')?u:-u);
    const p=mm(position,i);
    if(delta)p.add(mm(delta,i));
    if(shaft)p.lerp(guide.center(t),.08+.56*smooth(t,.59,.99));
    const {open,rest}=guide.vertex(p,t);
    open.multiplyScalar(.001);
    if(!tail)rest.multiplyScalar(.001);
    position.setXYZ(i,rest.x,rest.y,rest.z);
    openBuffer.setXYZ(i,open.x,open.y,open.z);
    if(delta)delta.setXYZ(i,open.x-rest.x,open.y-rest.y,open.z-rest.z);
  }
  g.setAttribute('flightChart',atlas);
  position.needsUpdate=true;
  g.deleteAttribute('tangent');
  g.deleteAttribute('normal');
  g.computeVertexNormals();
  if(delta){
    const expanded=new BufferGeometry();
    expanded.setAttribute('position',openBuffer);
    expanded.setIndex(g.index);
    expanded.computeVertexNormals();
    const n=g.attributes.normal.array;
    g.morphAttributes.normal=g.morphAttributes.position.map((m,j)=>{
      const data=new Float32Array(n.length);
      if(j===idx)for(let i=0;i<n.length;i++)data[i]=expanded.attributes.normal.array[i]-n[i];
      return new Float32BufferAttribute(data,3);
    });
    delta.needsUpdate=true;
  }
  g.computeBoundingBox();g.computeBoundingSphere();
  g.userData.continuousFlightVanes=true;
}

export function fitFlightVanes(model){
  const p=model.getObjectByName('Primaries'),s=model.getObjectByName('Secondaries_and_tertials');
  const tail=model.getObjectByName('Rectrices');
  const shafts=model.getObjectByName('Flight_feather_shafts_|_primaries_and_secondaries');
  const replacement=model.getObjectByName('Folded_wing_|_exposed_remex_vanes');
  if(!p||!s||!tail||!shafts||!replacement)return false;
  if(!p.geometry.userData.continuousFlightVanes){
    refineFlightGrid(p.geometry);refineFlightGrid(s.geometry);
    const strips=new Map([...unrolledGuides(p),...unrolledGuides(s)]);
    install(p,strips);install(s,strips);install(shafts,strips);
    install(tail,unrolledGuides(tail));
    constrainShafts(p,s,shafts);
    // The archived file stores both flex poses at unit weight. A second
    // perched actor can be cloned before there is a first animation tick.
    for(const mesh of [p,s,shafts]){
      for(const label of ['Flight feather bend','Flight feather twist','Folded remiges unfurl']){
        const i=mesh.morphTargetDictionary[label];if(i!=null)mesh.morphTargetInfluences[i]=0;
      }
    }
  }
  replacement.visible=false;
  replacement.userData.supersededByRemiges=true;
  return true;
}
