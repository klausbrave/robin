// Build the real, post-groom vane layers and surrounding solid stops.
// The GPU study receives numeric geometry and masks only, in millimetres.
import {createVentralRuffle} from '../src/ventral-ruffle.js';
import {follicles} from '../src/macro-feathers.js';
import {vaneCoordinates} from '../src/macro-surface.js';
import {readRig} from '../quality/sunwing-lab/rig.mjs';
import {Matrix4,MathUtils,Vector3} from 'three';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const dir=process.env.BED_DIR||'../output/Sunwing-Lab/visibility';
const {scene}=await readRig();
const ruffle=createVentralRuffle(scene);
const main=[],stops=[];
scene.updateMatrixWorld(true);
scene.traverse(o=>{
  if(!o.isSkinnedMesh)return;
  if(/^Contour_relief|^Orbital_coverts/.test(o.name))main.push(o);
  if(/^(Continuous_contour|Eye_globe|Bill_.*rhamphotheca|Periocular_)/.test(o.name))stops.push(o);
});
const vertexCount=o=>o.geometry.attributes.position.count;
const q=main.reduce((x,o)=>x+vertexCount(o),0);
const layers=main.concat(stops),n=layers.reduce((x,o)=>x+vertexCount(o),0);
const indices=layers.reduce((x,o)=>x+o.geometry.index.count,0);
const base=new Float32Array(n*8),joints=new Float32Array(n*5*3),faces=new Uint32Array(indices);
const work=new Vector3(),normal=new Vector3(),outside=new Vector3();
const shell=scene.getObjectByName('Continuous_contour_surface').geometry.attributes;
const grid=new Int32Array(145*111).fill(-1);
for(let i=0;i<shell.position.count;i++)grid[Math.round(shell.uv.getX(i)*144)+145*Math.round(shell.uv.getY(i)*110)]=i;
assert(!grid.includes(-1));
const poses=process.env.BED_TEST?[
  {loft:1.9,age:.481},{loft:1.9,age:.90},{loft:1.0,age:.52},
  {loft:1.0,age:1.09},{loft:.78,age:9},{loft:1.45,age:.75}
]:[
  {loft:0,age:9},{loft:.52,age:9},{loft:1,age:9},{loft:1.9,age:9},
  ...[.17,.30,.42,.56,.70,.83,.98,1.16,1.38,1.61].map(age=>({loft:1.9,age})),
  {loft:1,age:.34},{loft:1,age:.68},{loft:1,age:.96},{loft:1,age:1.23},
];
const weights=new Float32Array(poses.length*layers.length*5);
const records=[];
const S=MathUtils.smoothstep;
for(const [i,p] of poses.entries()){
  // Clear any residual carried over by a preceding ruffle.
  ruffle.update(50,0,0,0);ruffle.update(p.age,1,p.loft,p.loft>1?1.25:1);
  const row=main.map((o,j)=>{
    const belly=o.name.includes('breast'),head=o.name.includes('crown'),D=o.morphTargetDictionary;
    const native=D?.['Contour feather lift'];
    const base=(belly?.34:head?.23:.29)*(belly?p.loft:head?(p.loft>1?1.22:p.loft):Math.min(p.loft,1));
    const t=p.age-(belly?.085:head?0:.16);
    const rise=S(t,0,.25)*(1-S(t,.36,1.44));
    const wave=rise*(1+.09*Math.sin((t-.25)*18)*Math.exp(-3*Math.max(0,t-.25)));
    const lift=base+(belly?.10:1.06-base)*Math.min(1,wave)*(belly&&p.loft>1?1.25:head&&p.loft>1?1.2:1);
    const arr=[native==null?0:lift];
    for(let k=0;k<4;k++)arr.push(o.morphTargetInfluences?.[D?.['Ventral ruffle '+(k+1)]]??0);
    weights.set(arr,(i*layers.length+j)*5);
    return arr;
  });
  p.weights=row;
}
if(process.env.BED_TEST){
  await writeFile(join(dir,'holdout.json'),JSON.stringify({poses,groups:layers.length}));
  await writeFile(join(dir,'holdout.bin'),Buffer.from(weights.buffer));
  process.exit(0);
}
let vertex=0,triangle=0,tufts=0;
const bounds=[],owner=new Float32Array(n);
for(const [layer,o] of layers.entries()){
  const g=o.geometry,{position,normal:N,uv1,uv}=g.attributes,I=g.index.array;
  assert(o.matrixWorld.equals(new Matrix4()),'Expected the bind frame on '+o.name);
  const D=o.morphTargetDictionary;
  const morph=['Contour feather lift',...Array.from({length:4},(_,k)=>'Ventral ruffle '+(k+1))]
    .map(k=>g.morphAttributes.position?.[D?.[k]]);
  const solid=layer>=main.length;
  if(!solid){
    const iter=follicles(o,o.material);let r;do{r=iter.next()}while(!r.done);
    for(const f of r.value){
      tufts++;
      for(const k of f.faces)for(let c=0;c<3;c++)owner[vertex+I[k+c]]=tufts;
    }
    records.push({name:o.name,start:vertex,count:position.count,group:layer,
      hash:createHash('sha256').update(Buffer.from(position.array.buffer,position.array.byteOffset,position.array.byteLength)).digest('hex')});
  }
  for(let i=0;i<position.count;i++){
    const v=vertex+i;
    work.fromBufferAttribute(position,i).multiplyScalar(1000).toArray(base,v*8);
    let throughput=0;
    if(!solid){
      const u=uv.getX(i),s=uv.getY(i);
      const ref=grid[Math.round(144*(u-Math.floor(u)))+145*Math.round(110*MathUtils.clamp(s,0,1))];
      outside.fromBufferAttribute(shell.normal,ref).normalize();
      normal.fromBufferAttribute(N,i).normalize();
      if(normal.dot(outside)<0)normal.negate();
      normal.lerp(outside,.70).normalize().toArray(base,v*8+3);
      const [x,y]=vaneCoordinates(uv1.getX(i),uv1.getY(i));
      const fringe=Math.max(S(Math.abs(x),.14,.88),S(y,.55,1.02));
      throughput=.23+.53*fringe;
      if(!owner[v])owner[v]=++tufts;
      for(let k=0;k<morph.length;k++)
        if(morph[k])work.fromBufferAttribute(morph[k],i).multiplyScalar(1000).toArray(joints,15*v+3*k);
    }
    base[v*8+6]=owner[v];base[v*8+7]=throughput;
  }
  for(let i=0;i<I.length;i++)faces[triangle++]=vertex+I[i];
  vertex+=position.count;bounds.push(vertex);
}
assert(vertex===n&&triangle===indices&&base.every(Number.isFinite)&&joints.every(Number.isFinite));
const raw=Buffer.concat([new Uint32Array([0x57494e47,2,n,q,indices/3,layers.length,poses.length,...bounds]),weights,base,joints,faces].map(a=>Buffer.from(a.buffer)));
const buffer=gzipSync(raw,{level:3});
const info={count:q,vertices:n,facets:indices/3,tufts,bytes:raw.length,sha256:createHash('sha256').update(raw).digest('hex'),records,poses};
await mkdir(dir,{recursive:true});
await writeFile(join(dir,'bed.bin.gz'),buffer);
await writeFile(join(dir,'bed.json'),JSON.stringify(info,null,2));
console.log(info.count,'donor vertices,',n,'total vertices,',info.facets,'triangles',tufts,'tufts',info.poses.length,'postures,',Math.round(buffer.length/1024),'KiB');
