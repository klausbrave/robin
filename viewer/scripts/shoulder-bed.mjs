// The visible face of each shoulder is an occluder for its neighbours.
// Keep material chart, deformation and active indices equal to the runtime.
// Fine strands interpolate these coefficients on the live folded vanes.
import {readRig} from '../quality/sunwing-lab/rig.mjs';
import {createShoulderRuffle} from '../src/shoulder-ruffle.js';
import {covertCoordinates} from '../src/covert-chart.js';
import {writeFile} from 'node:fs/promises';
import {Vector3} from 'three';
import assert from 'node:assert/strict';
const {scene}=await readRig();
createShoulderRuffle(scene);
const base=['scapulars','coverts'].map(key=>scene.getObjectByName('Folded_wing_|_overlapping_'+key));
const layers=base.concat([scene.getObjectByName('Continuous_contour_surface')]);
const poses=[0,.16,.56,1];
const count=m=>m.geometry.attributes.position.count;
const total=layers.reduce((a,m)=>a+count(m),0),q=base.reduce((a,m)=>a+count(m),0);
const index=new Uint32Array(layers.reduce((a,m)=>a+m.geometry.index.count,0));
const vec=new Float32Array(8*total),shape=new Float32Array(15*total),end=new Uint32Array(layers.length);
const weights=new Float32Array(poses.length*layers.length*5);
const point=new Vector3(),n=new Vector3(),shift=new Vector3();
const info=[];
let at=0,face=0,used=0;
for(const [layer,mesh] of layers.entries()){
  const g=mesh.geometry, {position,normal,uv}=g.attributes,solid=layer===2;
  const I=g.index.array,offset=at;
  const parent=Int32Array.from({length:position.count},(_,i)=>i);
  function root(i){while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;}
  const live=new Uint8Array(position.count);
  for(let i=0;i<I.length;i+=3){
    const a=root(I[i]);
    parent[root(I[i+1])]=a;parent[root(I[i+2])]=a;
    for(let r=i;r<i+3;r++){index[face++]=offset+I[r];live[I[r]]=1;}
  }
  for(let i=0;i<position.count;i++){
    point.fromBufferAttribute(position,i).multiplyScalar(1000);
    n.fromBufferAttribute(normal,i).normalize();
    if(!solid&&n.z*point.z<0)n.negate();
    const [x,t,tile]=solid?[0,0,0]:covertCoordinates(uv.getX(i),uv.getY(i));
    const transmission=solid?0:.085+.19*Math.max(0,Math.abs(x)-.53)+.078*t;
    vec.set([point.x,point.y,point.z,n.x,n.y,n.z,offset+root(i)+1,transmission],at*8);
    if(!solid)shift.fromBufferAttribute(g.morphAttributes.position[0],i).multiplyScalar(1000).toArray(shape,at*15);
    at++;
  }
  poses.forEach((v,j)=>{weights[(j*layers.length+layer)*5]=solid?0:v;});
  used+=live.reduce((a,x)=>a+x,0);
  end[layer]=at;
  if(!solid)info.push({name:mesh.name,offset,count:count(mesh),indices:I.length});
}
assert(at===total&&face===index.length&&vec.every(Number.isFinite)&&shape.every(Number.isFinite));
const header=new Uint32Array([0x57494e47,2,total,q,face/3,layers.length,poses.length]);
const buffer=Buffer.concat([header,end,weights,vec,shape,index].map(array=>Buffer.from(array.buffer)));
const filename=process.argv[2]??'shoulder.scene';
await writeFile(filename,buffer);
await writeFile(filename+'.json',JSON.stringify({q,poses,info,used,triangles:face/3},null,2));
console.log({q,total,used,faces:face/3,info});
