import {
  BufferGeometry, Float32BufferAttribute, MathUtils, Uint16BufferAttribute, Vector3,
} from 'three';
import {barkRelief} from './bark-grain.js';

// Work in mm in the bind frame of the willow. The same stations drive the
// cross-section, pressure pads, cornified surface, shadow samples and horn.
// Longitudinal ratios and keratin dimensions are fitted drawing controls.
const {sin,cos,PI,exp,pow,min,max}=Math;
const {lerp,smoothstep:smooth,clamp}=MathUtils;
const along=new Vector3(.51,0,1).normalize();
const cross=new Vector3(along.z,0,-along.x);
const up=new Vector3(0,1,0);
const at=(x,y,z)=>new Vector3().addScaledVector(cross,x).addScaledVector(along,z).addScaledVector(up,y);
const bell=(x,b,w)=>exp(-(((x-b)/w)**2));
const labels=['Foot','Digit_I','Digit_II','Digit_III','Digit_IV'];
const outline=[
  null,
  {arc:78,drift:-.39,claw:2.29,width:.76,joints:[.53,.89],plates:[0,.08,.18,.39,.468,.52,.594,.795,.853,.902,.955,1]},
  {arc:60,drift:4.13,claw:1.86,width:.66,joints:[.37,.69,.90],plates:[0,.079,.18,.318,.38,.45,.636,.703,.777,.865,.925,1]},
  {arc:83,drift:.18,claw:2.37,width:.75,joints:[.29,.565,.79,.916],plates:[0,.056,.113,.25,.302,.36,.51,.574,.639,.762,.826,.892,.941,1]},
  {arc:66,drift:-3.93,claw:1.93,width:.66,joints:[.24,.48,.69,.882],plates:[0,.069,.171,.229,.29,.416,.482,.553,.663,.723,.832,.888,.941,1]},
];
const shankPlates=[0,.085,.164,.235,.312,.392,.484,.553,.624,.691,.749,.801,.842,.874,.904,.929,.951,.971,.987,1];
// A shallow hollow, a broad crown and a thin overhanging distal lip.
// The penultimate sample carries the light when the foot turns.
const facets=[[0,0,1,0],[.046,.12,.78,0],[.102,.55,.17,0],[.198,.81,.02,.1],
  [.47,.91,0,.14],[.73,.92,0,.12],[.848,1,0,.42],[.918,.91,.02,1],[.965,.36,.44,.38]];

function builder(){
  const xyz=[],uv=[],joints=[],weights=[],chart=[],bend=[],layers=[],triangles=[];
  const geom=new BufferGeometry();
  function row(points,previous){
    const row=[];
    for(let i=0;i<points.length;i++){
      const {p,bones,c,fold=0,detail=[0,0,0,0]}=points[i];
      row.push(xyz.length/3);
      xyz.push(p.x*.001,p.y*.001,p.z*.001);
      uv.push(i/points.length,1-c[2]);
      chart.push(...c);bend.push(fold);layers.push(...detail);
      for(let k=0;k<4;k++){joints.push(bones[k]?.[0]??0);weights.push(bones[k]?.[1]??0)}
    }
    if(previous){
      for(let i=0;i<points.length;i++){
        const next=(i+1)%row.length;
        const a=previous[i],b=previous[next],c=row[i],d=row[next];
        if(previous.reverse)triangles.push(a,c,b,b,c,d);
        else triangles.push(a,b,c,b,d,c);
      }
      row.reverse=previous.reverse;
    }
    return row;
  }
  function sweep(samples,sides,point,reverse){
    let last;
    for(const sample of samples){
      last=row(Array.from({length:sides},(_,i)=>point(sample,2*PI*i/sides)),last);
      last.reverse=reverse;
    }
  }
  function build(){
    for(const [name,items,stride] of [['position',xyz,3],['uv',uv,2],['podotheca',chart,4],
      ['digitalBend',bend,1],['scuteLayer',layers,4],['skinWeight',weights,4]])
      geom.setAttribute(name,new Float32BufferAttribute(items,stride));
    geom.setAttribute('skinIndex',new Uint16BufferAttribute(joints,4));
    geom.setIndex(triangles);
    geom.computeVertexNormals();geom.computeBoundingBox();geom.computeBoundingSphere();
    return geom;
  }
  return {sweep,build};
}

function rows(edges){
  const samples=[];
  for(let i=0;i<edges.length-1;i++)
    for(const [f,h,groove,lip] of facets)samples.push({i,f,h,groove,lip,t:lerp(edges[i],edges[i+1],f)});
  samples.push({i:edges.length-2,f:1,h:0,groove:1,lip:0,t:1});
  return samples;
}
function scute(sample,angle,edges,seed,start=0){
  const front=cos(angle),side=sin(angle);
  const {i,f,h,groove,lip}=sample;
  const phase=seed+3.93*i+1.19*sin(1.6*i+seed);
  // Shared endpoints at successive plate boundaries. A small diagonal skew
  // and varying width avoid a stack of identical circular rings.
  const end=k=>{
    if(!k||k===edges.length-1)return edges[k];
    const span=min(edges[k]-edges[k-1],edges[k+1]-edges[k]);
    const a=seed+3.93*k+1.19*sin(1.6*k+seed);
    return edges[k]+span*(.163*sin(a)*side+.149*cos(a*2.26)-.228*front*front+.049*sin(4*angle+a));
  };
  const t=lerp(end(i),end(i+1),f);
  const border=front-.09+.23*sin(phase)+.117*cos(3*angle+.7*phase)-.08*sin(phase*2.9);
  const d=smooth(border,-.1,.31)*smooth(t,start,start+.038)*(1-smooth(t,.975,1));
  const wear=clamp(.56+.25*sin(phase*3.12)+.13*cos(phase+4*angle)+.08*sin(7*angle+phase),0,1);
  const strength=.79+.205*cos(phase*2.37)+.091*sin(phase+1.7*angle);
  const scale=h*d*strength;
  return {t,front,side,scale,height:scale*(.87+.17*wear+.20*lip),detail:[scale,groove*d*strength,lip*d*(.66+.53*wear),wear*d]};
}
function ringLocation(id,sign,t){
  const {arc,drift,joints}=outline[id];
  const back=id===1;
  // Preserve the opposed grip, but allow unequal angles and spreading
  // around the two sides of the twig, with straighter phalangeal spans.
  const phase=id*3.8+sign*.95;
  const width=drift+(id===3?.45*sign:.18*sin(phase));
  const z=sign*7.8+width*(.194+.806*t)+.23*sin(PI*t)*sin(phase+.91*t*PI);
  const a=(back?1:-1)*(4.0+(arc+2.8*sin(phase))*(t+.0125*sin(PI*t)*sin(phase+3.8*t)))*PI/180;
  const n=new Vector3().copy(up).multiplyScalar(cos(a)).addScaledVector(cross,sin(a));
  const joint=max(...joints.map(j=>bell(t,j,.05-.009*t)));
  const distal=bell(t,.936,.056);
  const widthAt=outline[id].width*(1-.410*t-.105*sin(PI*t))*(1+.31*joint+.24*distal);
  const depth=.629-.181*t+.083*joint+.090*distal-.108*sin(t*PI);
  const toePad=clamp(.94*joint+.81*distal+.64*bell(t,.068,.115),0,1);
  const clearance=.022+(.146+.054*cos(phase+t*19))*(1-toePad);
  const r=10+clearance+depth*.91;
  return {a,z,n,joint,distal,widthAt,depth,r,toePad,phase};
}

function digit(target,id,sign,bones,padBone){
  const edges=outline[id].plates;
  target.sweep(rows(edges),20,(sample,angle)=>{
    const sc=scute(sample,angle,edges,id*5.43+sign*.715);
    const {front,side,t,detail}=sc;
    const {a,z,n,joint,distal,widthAt,depth,r,toePad,phase}=ringLocation(id,sign,t);
    // A single bind mesh visits two grip positions. Seat the sole on the
    // upper envelope of the corresponding willow ridges at both sites.
    const surface=1000*max(barkRelief(-.001*z,a),barkRelief(-.105-.001*z,a));
    const cuticle=1-.36*smooth(t,.946,1);
    const lateral=side*cuticle*widthAt*(1+.067*front+.039*sc.scale+.04*sin(3*angle+t*13+phase));
    const pad=front<0?max(-.91,front*(1+.06*toePad)):front;
    const crown=(.059+.045*joint+.036*distal)*sc.height;
    // The flat part of a pad seats on the local grain. Leave air under
    // the interarticular bridges. Compress the folds beside the nail root.
    const rr=r+depth*pad*cuticle+crown+surface*(1-smooth(front,-.83,-.14));
    const p=along.clone().multiplyScalar(z+lateral).addScaledVector(n,rr);
    p.y-=10;
    // The base of each digit belongs to the pad as the distal joints
    // release. Keep the digit index first for the material-space chart.
    const blend=.93*(1-smooth(t,.008,.163));
    const links=blend?[[bones[0][0],1-blend],[padBone,blend]]:bones;
    return {p,bones:links,c:[front,side,sample.t,id*sign],detail,fold:joint};
  },id!==1);
}
function claw(target,id,sign,bones){
  const {a,z,phase}=ringLocation(id,sign,1);
  const back=id===1?1:-1;
  const length=outline[id].claw*(1+.051*sin(phase*1.32));
  const curve=t=>{
    const bend=clamp((t-.016)/.984,0,1);
    const angle=a+back*length*(1.33*t-.33*t*t-.078)/10.5;
    const r=10.59+1.71*t*(1-t)-.557*pow(bend,2.44);
    return at(r*sin(angle),r*cos(angle)-10,z+.132*t*t*sin(phase));
  };
  target.sweep(Array.from({length:25},(_,i)=>i/24),14,(t,angle)=>{
    const p=curve(t),tangent=curve(t+.0001).sub(curve(t-.0001)).normalize();
    const dorsal=tangent.clone().cross(along).normalize().multiplyScalar(-back);
    const lateral=dorsal.clone().cross(tangent).normalize().multiplyScalar(-back);
    const w=(id===3?.309:.285)*pow(1-t,.79)+.006;
    const crown=cos(angle),side=sin(angle);
    p.addScaledVector(dorsal,w*crown*(1.15+.15*crown)).addScaledVector(lateral,w*.71*side*(1-.132*crown));
    return {p,bones,c:[crown,side,t,sign*(6+id)],detail:[0,0,0,.5+.35*sin(phase)]};
  },id!==1);
}

function sole(target,sign,bones){
  target.sweep(Array.from({length:25},(_,i)=>PI*(i+.005)/24.01),32,(t,angle)=>{
    const x=sin(t)*cos(angle),z=sin(t)*sin(angle),top=-cos(t);
    const p=at(1.59*x+.26*smooth(top,0,1),1.005+.976*top,sign*7.8+1.45*z*(1-.11*x));
    const fold=.74*smooth(top,.28,.94);
    return {p,bones,c:[top,z,t/PI,0],fold};
  },true);
}
function leg(target,side,sign,bone){
  const k=bone('Tibiotarsus'+side),h=bone('Tarsometatarsus'+side),a=bone('Foot'+side);
  const upper=k.p.distanceTo(h.p),lower=h.p.distanceTo(a.p);
  const high=h.p.clone().sub(k.p).normalize(),low=a.p.clone().sub(h.p).normalize();
  function path(s){
    if(s< -3.10)return h.p.clone().addScaledVector(high,s);
    if(s>3.16)return h.p.clone().addScaledVector(low,s);
    const t=(s+3.1)/6.26;
    return h.p.clone().addScaledVector(high,-3.10*(1-t)**2).addScaledVector(low,3.16*t*t);
  }
  const edges=shankPlates;
  const stations=Array.from({length:53},(_,i)=>({t:-upper*(1-i/53)/lower,i:0,f:0,h:0,lip:0,groove:0}));
  target.sweep([...stations,...rows(edges)],24,(sample,angle)=>{
    const sc=scute(sample,angle,edges,6.26*sign,.034);
    const t=sample.t<0?sample.t:sc.t;
    const {front,side:lat,detail}=sc;
    const s=lower*t,center=path(s),tangent=path(s+.001).sub(path(s-.001)).normalize();
    const anterior=new Vector3(-1,0,0).addScaledVector(tangent,tangent.x).normalize();
    const outward=tangent.clone().cross(anterior);
    const q=clamp(t,0,1),hock=bell(s,.2,1.66),ankle=smooth(q,.841,1);
    const radius=lerp(1.03+.92*(1-smooth(s,-upper,-5)),.707+.264*(1-q)**2+.286*q**5.2,smooth(s,-2.3,2.7));
    const tendon=.088*(.5-.5*front)**3*(.39+.61*hock);
    const crown=sc.height*(.029+.087*smooth(q,.68,.956));
    const inset=1-.28*smooth(q,.967,1);
    const axial=(radius+.129*hock+.235*ankle+tendon+crown)*inset;
    const width=(radius*(.848+.029*cos(angle*3+s*.6))+.084*hock+.225*ankle+.042*sc.scale)*inset;
    const p=center.addScaledVector(anterior,front*axial).addScaledVector(outward,lat*width);
    const foot=.91*smooth(s,lower-1.75,lower),shin=(1-foot)*smooth(s,-3.1,3.16);
    const bones=[[a.index,foot],[h.index,shin],[k.index,max(0,1-foot-shin)]].sort((x,y)=>y[1]-x[1]);
    return {p,bones,c:[front,lat,(s+upper)/(lower+upper),sign*5],detail,fold:max(ankle,hock)};
  },false);
}

// Replace the mesh buffers, leaving all three named skinned meshes, joints,
// clips and material slots in place. No render object per scale or per digit.
export function pedalSurface(mesh,type){
  const target=builder();
  const lookup=new Map(mesh.skeleton.bones.map((b,i)=>[b.name,i]));
  const inverse=mesh.bindMatrix.clone().invert();
  const bone=name=>{
    const index=lookup.get(name);
    if(index===undefined)throw Error('Missing pedal joint '+name);
    const p=new Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[index].clone().invert()).applyMatrix4(inverse).multiplyScalar(1000);
    return {index,p};
  };
  for(const side of ['L','R']){
    const sign=side==='L'?1:-1;
    if(type==='leg'){leg(target,side,sign,bone);continue}
    if(type==='skin')sole(target,sign,[[bone('Foot'+side).index,1]]);
    for(let id=1;id<=4;id++){
      const influence=[[bone(labels[id]+side).index,1]];
      if(type==='skin')digit(target,id,sign,influence,bone('Foot'+side).index);
      else claw(target,id,sign,influence);
    }
  }
  const geometry=target.build();
  geometry.userData.pedalSurface=type;
  geometry.userData.scuteCount=type==='leg'?2*(shankPlates.length-1):type==='skin'?2*outline.slice(1).reduce((n,o)=>n+o.plates.length-1,0):0;
  return geometry;
}
