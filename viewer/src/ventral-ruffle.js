import { BufferAttribute, MathUtils, Vector3 } from 'three';
import {addBreastMidline,combBreastMidline} from './breast-midline.js';

const channels = 4;
const smooth = MathUtils.smootherstep;
const clamp = MathUtils.clamp;
const frac = n => n - Math.floor(n);
const hash = (x,y,z,seed) => frac(Math.sin(x*127.1+y*311.7+z*91.9+seed*47.57)*43758.5453);

// Return the curl and timing of the small tuft to which this follicle belongs.
// Off-axis distances and jittered centres keep adjacent tracts interlocking.
function tuftAt(root) {
  const x=root.x/.0081, y=root.y/.0092, z=root.z/.0074;
  let nearest=Infinity,cell;
  for(let a=Math.floor(x)-1;a<=Math.floor(x)+1;a++)for(let b=Math.floor(y)-1;b<=Math.floor(y)+1;b++)for(let c=Math.floor(z)-1;c<=Math.floor(z)+1;c++){
    const dx=x-a-.13-.74*hash(a,b,c,1),dy=y-b-.13-.74*hash(a,b,c,2),dz=z-c-.13-.74*hash(a,b,c,3);
    const d=dx*dx+dy*dy+dz*dz;
    if(d<nearest){nearest=d;cell=[a,b,c];}
  }
  const [a,b,c]=cell, depth=1-smooth(Math.sqrt(nearest),.28,.83);
  const individual=hash(root.x*1000,root.y*1000,root.z*1000,7);
  const sweep=clamp((.076-root.y)/.054,0,1);
  const phase=clamp(1.30*sweep+2.05*hash(a,b,c,4)-.22+.52*(individual-.5),0,3);
  const broad=hash(a,b,c,5);
  return {phase,angle:(11+depth*(13+21*broad)+5*individual)*Math.PI/180,
    roll:(hash(a,b,c,6)-.5)*.20+(individual-.5)*.12,individual};
}

function registerFeathers(geometry,lift) {
  const {position,uv1}=geometry.attributes,index=geometry.index.array;
  const parent=new Int32Array(position.count);
  for(let i=0;i<parent.length;i++)parent[i]=i;
  function root(i){
    while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}
    return i;
  }
  // Weld duplicate corner vertices used by split shading normals before
  // reading the mesh islands. All connected barbs then inherit one follicle.
  const corners=new Map();
  for(let i=0;i<position.count;i++){
    const x=Math.round(position.getX(i)*500000),y=Math.round(position.getY(i)*500000),z=Math.round(position.getZ(i)*500000);
    const key=(x*100000+y)*100000+z;
    const first=corners.get(key);
    if(first===undefined)corners.set(key,i);else parent[i]=first;
  }
  corners.clear();
  for(let i=0;i<index.length;i+=3){
    const first=root(index[i]);parent[root(index[i+1])]=first;parent[root(index[i+2])]=first;
  }
  const tracts=new Map(), along=new Float32Array(position.count);
  const point=new Vector3(),delta=new Vector3();
  for(let i=0;i<position.count;i++){
    const s=frac((1-uv1.getY(i))*2)*1.24-.08;
    along[i]=s;
    const id=root(i);parent[i]=id;
    let g=tracts.get(id);
    if(!g){g={base:new Vector3(),tip:new Vector3(),out:new Vector3(),nBase:0,nTip:0,rootS:Infinity,tipS:-Infinity};tracts.set(id,g);}
    point.fromBufferAttribute(position,i);
    if(s<.029){g.base.add(point);g.nBase++;if(s<g.rootS){g.rootS=s;g.rootIndex=i;}}
    if(s>.90){g.tip.add(point);g.out.add(delta.fromBufferAttribute(lift,i));g.nTip++;if(s>g.tipS){g.tipS=s;g.tipIndex=i;}}
  }
  const feathers=[];
  for(const [id,g] of tracts){
    if(!g.nBase||!g.nTip)continue;
    g.base.divideScalar(g.nBase);g.tip.divideScalar(g.nTip);g.out.normalize();
    g.shaft=g.tip.clone().sub(g.base).normalize();g.axis=g.shaft.clone().cross(g.out).normalize();
    if(g.axis.lengthSq()<.5)continue;
    g.tuft=tuftAt(g.base);
    // Long white belly vanes remain soft against the upper legs. Reduce
    // their rotation as a whole, retaining the span of each physical vane.
    const length=g.tip.distanceTo(g.base);
    const underside=smooth(.051-g.base.y,0,.024);
    const besideLeg=(1-smooth(Math.abs(g.base.x-.004),.004,.023))*underside;
    const limit=(.0059-.00165*underside-.00048*besideLeg)*(.88+.22*g.tuft.individual);
    const knee=limit*.69, travel=2*length*Math.sin(g.tuft.angle*.5);
    if(travel>knee){
      const soft=knee+(limit-knee)*(1-Math.exp(-(travel-knee)/(limit-knee)));
      g.tuft.angle=2*Math.asin(Math.min(1,soft/(2*length)));
    }
    g.slot=feathers.length;feathers.push(g);
  }
  // Roots have been resolved for every corner. Reuse the table for the
  // final feather slots instead of mapping another large typed array.
  for(let i=0;i<parent.length;i++)parent[i]=tracts.get(parent[i]).slot??-1;
  return {feathers,owners:parent,along};
}

// Register the authored vane-and-barb meshes in their bind pose. Four native
// morphs mix independent overlapping timing groups. The original respiratory
// and vocal channels still follow the same skin, including at each follicle.
export function createVentralRuffle(model) {
  const mesh=model.getObjectByName('Contour_relief_|_breast_and_belly');
  const shell=model.getObjectByName('Continuous_contour_surface');
  if(!mesh||!shell)return null;
  const collar=model.getObjectByName('Contour_relief_|_crown_and_cheek');
  if(collar&&!(collar.userData.breastFlowVersion>=2)){
    const lift=collar.morphTargetDictionary?.['Contour feather lift'];
    if(lift!=null){
      const {feathers,owners}=registerFeathers(collar.geometry,collar.geometry.morphAttributes.position[lift]);
      combBreastMidline(collar,shell,feathers,owners);
    }
  }
  const infill=addBreastMidline(mesh,shell);
  const original=registerRuffle(mesh,shell);
  if(!original)return null;
  const additional=infill&&registerRuffle(infill,shell);
  if(!additional)return original;
  const update=original.update;
  original.update=(...args)=>{update(...args);additional.update(...args);};
  return original;
}

function registerRuffle(mesh,shell) {
  const geometry=mesh?.geometry, index=mesh?.morphTargetDictionary?.['Contour feather lift'];
  if(index==null||!geometry.morphTargetsRelative||!geometry.attributes.uv1||!geometry.index)return null;
  const morphs=geometry.morphAttributes, {position,normal}=geometry.attributes;
  const {feathers,owners,along}=registerFeathers(geometry,morphs.position[index]);
  if(!feathers.length)return null;
  combBreastMidline(mesh,shell,feathers,owners);
  const native=morphs.position.length;
  if(!morphs.normal){
    const zero=new BufferAttribute(new Float32Array(position.count*3),3);
    morphs.normal=Array(native).fill(zero);
  }
  const shapes=[], normals=[];
  for(let i=0;i<channels;i++){
    shapes.push(new Float32Array(position.count*3));normals.push(new Float32Array(position.count*3));
  }
  const actual=new Vector3(),bend=new Vector3(),base=new Vector3(),bent=new Vector3();
  for(let i=0;i<position.count;i++){
    const g=feathers[owners[i]];if(!g)continue;
    const {phase,angle,roll}=g.tuft,s=along[i],rooted=smooth(s,.045,.69);
    if(rooted===0)continue;
    const pitch=angle*rooted,twist=roll*smooth(s,.32,1.02);
    actual.fromBufferAttribute(position,i);
    bend.copy(actual).sub(g.base).applyAxisAngle(g.shaft,twist).applyAxisAngle(g.axis,pitch).add(g.base).sub(actual);
    base.fromBufferAttribute(normal,i);
    bent.copy(base).applyAxisAngle(g.shaft,twist).applyAxisAngle(g.axis,pitch).sub(base);
    const lower=Math.floor(phase),upper=Math.min(3,lower+1),mix=phase-lower;
    function assign(slot,amount){
      if(amount<=0)return;
      const at=i*3,p=shapes[slot],n=normals[slot];
      p[at]=bend.x*amount;p[at+1]=bend.y*amount;p[at+2]=bend.z*amount;
      n[at]=bent.x*amount;n[at+1]=bent.y*amount;n[at+2]=bent.z*amount;
    }
    assign(lower,1-mix);if(upper!==lower)assign(upper,mix);
  }
  for(let i=0;i<channels;i++){
    const name='Ventral ruffle '+(i+1);
    const p=new BufferAttribute(shapes[i],3),n=new BufferAttribute(normals[i],3);
    p.name=n.name=name;morphs.position.push(p);morphs.normal.push(n);
    mesh.morphTargetDictionary[name]=native+i;mesh.morphTargetInfluences.push(0);
  }
  const {morphTargetInfluences:weights}=mesh;
  // A few repeatable native shaft indices are also used by the film camera.
  const representatives=new Map();
  for(const g of feathers){
    const p=g.base,side=p.z>=0?'L':'R';
    const region=p.x<-.014&&p.y>.042?'breast':p.y<.044?'belly':null;
    if(!region || Math.abs(p.z)<.004)continue;
    const key=region+side+Math.round(g.tuft.phase);
    const score=g.tuft.angle*(.5+Math.min(1,Math.abs(p.z)/.014));
    if(!representatives.has(key)||score>representatives.get(key).score)
      representatives.set(key,{region,side,root:g.rootIndex,tip:g.tipIndex,outward:g.out,phase:g.tuft.phase,score});
  }
  const residual=new Float32Array(channels);
  let previous=Infinity;
  return {mesh,samples:[...representatives.values()],featherCount:feathers.length,
    registeredVertices:owners.reduce((n,v)=>n+(v>=0),0),update(time,perched,loft=1,response=1){
    const rest=.16*loft, coverage=perched<.001?0:perched;
    if(time<previous){
      for(let k=0;k<channels;k++)residual[k]=Number.isFinite(previous)?Math.max(0,weights[native+k]-rest*perched):0;
    }
    previous=time;
    for(let k=0;k<channels;k++){
      const age=time-[.04,.16,.34,.51][k];
      const rise=smooth(age,0,[.25,.23,.29,.27][k]);
      const settle=1-smooth(age,[.32,.34,.36,.30][k],[.97,1.15,1.23,1.34][k]);
      const rebound=Number.isFinite(age)&&age>.29?.055*Math.sin(22*(age-.29))*Math.exp(-4.2*(age-.29)):0;
      const wave=rise*settle*(1+rebound);
      const carried=residual[k]*(1-smooth(time,0,.49))*(1-smooth(wave,0,1));
      weights[native+k]=coverage*(rest+.91*wave*response+carried);

    }
  }};
}
