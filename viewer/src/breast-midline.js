// The anterior UV meridian is U=.5. Work in metres on the actual shell so
// the feather direction is continuous even where its native side label flips.
import {Float32BufferAttribute, MathUtils, Vector3} from 'three';
import {reliefBuilder} from './macro-surface.js';

const S=MathUtils.smootherstep, clamp=MathUtils.clamp;
const V=Vector3;
const acrossSkin=new V(),oldFlow=new V(),newFlow=new V(),cross=new V();
const p=new V(),n=new V(),d=new V(),tmp=new V();

function surfaceChart(shell){
  const g=shell.geometry,attr=g.attributes,grid=new Int32Array(145*111).fill(-1);
  for(let i=0;i<attr.uv.count;i++){
    const c=Math.round(attr.uv.getX(i)*144),r=Math.round(attr.uv.getY(i)*110);
    if(c>=0&&c<=144&&r>=0&&r<=110)grid[r*145+c]=i;
  }
  if(grid.includes(-1))return null;
  function hit(u,v){
    const col=clamp(u*144,0,143.99999),row=clamp(v*110,0,109.99999);
    const c=Math.floor(col),r=Math.floor(row),x=col-c,y=row-r,k=r*145+c;
    const aa=grid[k],bb=grid[k+1],cc=grid[k+145],dd=grid[k+146];
    const ids=x+y<=1?[aa,bb,cc]:[dd,cc,bb],weights=x+y<=1?[1-x-y,x,y]:[x+y-1,1-x,1-y];
    function read(a,out){
      return out.set(a.getX(ids[0])*weights[0]+a.getX(ids[1])*weights[1]+a.getX(ids[2])*weights[2],
        a.getY(ids[0])*weights[0]+a.getY(ids[1])*weights[1]+a.getY(ids[2])*weights[2],
        a.getZ(ids[0])*weights[0]+a.getZ(ids[1])*weights[1]+a.getZ(ids[2])*weights[2]);
    }
    return {u,v,ids,weights,read,p:read(attr.position,new V()),n:read(attr.normal,new V()).normalize()};
  }
  function frame(u,v){
    const sample=hit(u,v),a=hit(u+.0003,v),b=hit(u,v+.0003);
    sample.du=a.p.sub(sample.p).divideScalar(.0003);
    sample.dv=b.p.sub(sample.p).divideScalar(.0003);
    return sample;
  }
  return {hit,frame};
}

function paramDirection(frame,t){
  const {du,dv}=frame,a=du.dot(du),b=du.dot(dv),c=dv.dot(dv);
  const det=Math.max(1e-15,a*c-b*b),x=t.dot(du),y=t.dot(dv);
  return [(c*x-b*y)/det,(a*y-b*x)/det];
}

function midline(z,y){return z-.00086*Math.sin(y*185+.14)-.00041*Math.sin(y*457+.7);}
function windowAt(p){
  return (1-S(Math.abs(midline(p.z,p.y)),.0034,.0128))*S(p.y,.017,.027)*(1-S(p.y,.0771,.0803))*(1-S(p.x,-.010,.010));
}
function targetSweep(root,seed){
  return .15*Math.sin(root.y*288+.46)+.12*Math.sin(root.y*633+root.z*193)+.105*Math.sin(seed*11.3);
}

// Reorient each original connected shaft, its branched vanes, its shading and
// its native lift delta as a single unit about its fixed follicle. Reprojection
// keeps its original loft above the curved breast, including at the free tips.
export function combBreastMidline(mesh,shell,feathers,owners){
  if(mesh.userData.breastFlowVersion>=2)return;
  const chart=surfaceChart(shell);if(!chart)return;
  const {position,normal,uv,tangent}=mesh.geometry.attributes;
  const morph=mesh.geometry.morphAttributes.position;
  const lift=morph[mesh.morphTargetDictionary['Contour feather lift']];
  const transforms=new Array(feathers.length);
  for(const g of feathers){
    const amount=windowAt(g.base);if(amount<.004)continue;
    const sample=chart.frame(uv.getX(g.rootIndex),uv.getY(g.rootIndex));
    if(Math.abs(sample.u-.5)>.21)continue;
    const up=sample.n;
    acrossSkin.set(0,0,1).addScaledVector(up,-up.z).normalize();
    oldFlow.copy(g.shaft).addScaledVector(up,-g.shaft.dot(up)).normalize();
    const z=oldFlow.dot(acrossSkin);
    newFlow.copy(oldFlow).addScaledVector(acrossSkin,-z).normalize().addScaledVector(acrossSkin,targetSweep(g.base,g.slot)).normalize();
    const rot=Math.atan2(cross.crossVectors(oldFlow,newFlow).dot(up),oldFlow.dot(newFlow))*amount;
    const angle=clamp(rot,-1.19,1.19);if(Math.abs(angle)<.018)continue;
    transforms[g.slot]={sample,angle};
    g.out.applyAxisAngle(up,angle);g.shaft.applyAxisAngle(up,angle);g.axis.copy(g.shaft).cross(g.out).normalize();
  }
  for(let i=0;i<position.count;i++){
    const slot=owners[i],change=transforms[slot];if(!change)continue;
    const root=feathers[slot].base, {sample,angle}=change,up=sample.n;
    p.fromBufferAttribute(position,i);
    d.subVectors(p,root).applyAxisAngle(up,angle).add(root).sub(p);
    const [du,dv]=paramDirection(sample,d);
    const u=uv.getX(i),v=uv.getY(i),old=chart.hit(u,v),after=chart.hit(u+du,v+dv);
    // Correct only for curvature. The tangent component already comes from
    // the rotation and the skin UV retains part of the follicle pigment.
    const snap=tmp.subVectors(after.p,old.p).sub(d).dot(after.n);
    p.add(d).addScaledVector(after.n,snap);
    position.setXYZ(i,p.x,p.y,p.z);uv.setXY(i,u+du*.8,v+dv*.8);
    n.fromBufferAttribute(normal,i).applyAxisAngle(up,angle);
    normal.setXYZ(i,n.x,n.y,n.z);
    if(tangent){n.fromBufferAttribute(tangent,i).applyAxisAngle(up,angle);tangent.setXYZ(i,n.x,n.y,n.z);}
    d.fromBufferAttribute(lift,i).applyAxisAngle(up,angle);lift.setXYZ(i,d.x,d.y,d.z);
  }
  for(const attr of [position,normal,uv,tangent,lift])if(attr)attr.needsUpdate=true;
  mesh.userData.legacyBreastCombed=transforms.filter(Boolean).length;
}

// Grow staggered transition vanes on the real shell. Each has a narrow cambered
// web and paired, swept, separately pointed barb bundles. No centre seam or
// special centre row is introduced by the sampling distribution.
export function addBreastMidline(original,shell){
  const chart=surfaceChart(shell);if(!chart)return null;
  const builder=reliefBuilder(shell),lift=[],shafts=[];
  let randomState=395891,plumes=0;
  const random=()=>{randomState=(Math.imul(1664525,randomState)+1013904223)>>>0;return randomState/4294967296;};
  const bins=new Map(),cell=.00185;
  for(let tries=0;tries<16000;tries++){
    const u=.5+(random()-.5)*.285,v=.09+random()*.89;
    const root=chart.frame(u,v),{p:origin,n:up}=root,amount=windowAt(origin);
    if(amount<.04||random()>amount*.89||up.x>.12)continue;
    const lateral=Math.abs(midline(origin.z,origin.y));
    const throat=S(origin.y,.057,.072);
    // The gular tract meets the mandible farther up on either side. Its
    // smallest feathers insert just below the gape and trail back onto the bib.
    const gape=(1-S(Math.abs(origin.z),.0018,.0037))*S(origin.y,.0769,.0783);
    if(random()<gape || origin.y>.0796)continue;
    const spacing=.00135-.00047*throat+.00060*S(lateral,.0008,.011)+.00028*(1-amount);
    const iy=Math.floor(origin.y/cell),iz=Math.floor(origin.z/cell);
    let near=false;
    for(let y=iy-1;y<=iy+1&&!near;y++)for(let z=iz-1;z<=iz+1&&!near;z++)
      near=(bins.get(y*2048+z)||[]).some(o=>o.distanceToSquared(origin)<spacing*spacing);
    if(near)continue;
    const key=iy*2048+iz;if(!bins.has(key))bins.set(key,[]);bins.get(key).push(origin);
    const seed=random()*37,lower=1-S(origin.y,.024,.040),youth=throat;
    const flow=new V(.34+.59*lower,-1+.32*lower,targetSweep(origin,seed)+(.10+.29*throat)*(random()-.5)+.11*throat*Math.sin(origin.y*520+origin.z*292));
    flow.addScaledVector(up,-flow.dot(up)).normalize();if(flow.lengthSq()<.8)continue;
    const lateralAxis=new V().crossVectors(flow,up).normalize();
    const [fu,fv]=paramDirection(root,flow),[wu,wv]=paramDirection(root,lateralAxis);
    const length=(.0041+.0027*random())*(1-.49*youth),width=(.00054+.00045*random())*(1-.27*youth);
    const loft=(.00067+.00052*random())*(1-.09*youth),drift=width*(random()-.5)*.47;
    const tile=Math.floor(random()*8),tint=.91+.085*random(),pitch=.13+.10*random();
    function vertex(s,w,camber=0){
      const x=length*s,z=w*width+drift*s*s,hit=chart.hit(u+fu*x+wu*z,v+fv*x+wv*z);
      const shaped=Math.max(0,Math.min(1,s)),height=-.00018+loft*S(shaped,.06,.83)+camber*.00010;
      const offset=new V().copy(hit.n).multiplyScalar(height);
      const normal=hit.n.clone().addScaledVector(lateralAxis,.14*w).addScaledVector(flow,-.055*(1-shaped)).normalize();
      const j=builder.vertex(hit,offset,normal,tint*(.93+.07*S(s,.14,.77)));
      const delta=new V().copy(hit.n).multiplyScalar(length*shaped*S(shaped,.02,.48)*pitch);
      lift.push(...delta);shafts.push((tile%4+(w+1.6)/3.2)/4,1-(Math.floor(tile/4)+(s+.08)/1.24)/2);
      return j;
    }
    const rows=[];
    for(let j=0;j<=8;j++){
      const s=.014+j*.114,breadth=Math.sin(Math.PI*s)**.69;
      rows.push([vertex(s,-.29*breadth,-.13),vertex(s,0,.38),vertex(s,.29*breadth,-.13)]);
    }
    for(let j=0;j<8;j++){
      const a=rows[j],b=rows[j+1],s=.014+j*.114;
      builder.quad(a[0],b[0],b[1],a[1]);builder.quad(a[1],b[1],b[2],a[2]);
      for(const sign of [-1,1]){
        const h=sign<0?0:2,span=Math.sin(Math.PI*(s+.045))**.7;
        const sweep=.12+.13*(1-s)+.035*random();
        const l=vertex(s+.050+sweep*.42,sign*.67*span,.16);
        const r=vertex(s+.110+sweep*.42,sign*.69*span,.11);
        builder.quad(a[h],b[h],r,l);
        const tip=vertex(Math.min(1.009,s+.09+sweep),sign*span*(.92+random()*.17),-.20);
        builder.quad(l,r,tip,tip);
      }
    }
    const tip=vertex(1.01,(random()-.5)*.08,-.22);
    builder.quad(...rows[8],tip);plumes++;
  }
  const mesh=builder.mesh('Contour_relief_|_breast_midline',original.material);if(!mesh)return null;
  const g=mesh.geometry,shape=new Float32BufferAttribute(lift,3);
  shape.name='Contour feather lift';g.morphAttributes.position.unshift(shape);
  g.setAttribute('uv1',new Float32BufferAttribute(shafts,2));
  mesh.updateMorphTargets();
  mesh.morphTargetDictionary={'Contour feather lift':0,'Sternal breathing':1,'Vocal throat':2};
  mesh.userData.breastFlowVersion=2;mesh.userData.midlineFeathers=plumes;
  mesh.userData.attachmentSamples.length=0;
  return mesh;
}
