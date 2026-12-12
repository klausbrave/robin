// Offline domain for the daylight cache. No moving bird is ever baked.
// Use the procedural tree generator, the same willow and the actual sky map.
import {BufferGeometry,FloatType,Mesh,MeshStandardMaterial} from 'three';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {readFile,writeFile} from 'node:fs/promises';
import {growWoodland} from '../src/understory.js';
import {keyDirection} from '../src/solar-rig.js';
import {shapePerch} from './sunwing-perch.js';

const raw=await readFile('public/assets/forest.hdr');
const env=new HDRLoader().setDataType(FloatType).parse(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length));
const rail=new Mesh(new BufferGeometry(),[new MeshStandardMaterial()]);
shapePerch(rail);
rail.geometry.rotateY(Math.atan2(1,-.51));
const trees=growWoodland(),branch=rail.geometry;
const count=trees.attributes.position.count+branch.attributes.position.count;
const data=new Float32Array(count*8);
const index=new Uint32Array(trees.index.count+branch.index.count);
let j=0,k=0;
for(const g of [trees,branch]){
  const {position:p,color:c,plant:q}=g.attributes;
  for(const x of g.index.array)index[k++]=j+x;
  for(let i=0;i<p.count;i++){
    const leaf=q&&q.getX(i)>-1;
    // The in-app foliage colours include a hand-authored illumination
    // term. Bound the albedo before tracing to avoid amplifying it.
    const w=q?(leaf?.70:.78):1;
    const coeff=q?[w,w,w]:[.203,.125,.084];
    data.set([p.getX(i),p.getY(i),p.getZ(i),
      ...[c.getX(i),c.getY(i),c.getZ(i)].map((v,b)=>Math.min(.68,coeff[b]*v)),
      j,q?(leaf?1:0):-1],8*j);
    j++;
  }
}
const binary=array=>Buffer.from(array.buffer,array.byteOffset,array.byteLength);
const out=Buffer.concat([binary(new Uint32Array([count,index.length,env.width,env.height])),
  binary(new Float32Array(keyDirection.toArray())),binary(data),binary(index),binary(env.data)]);
await writeFile(process.argv[2]??'woodland.scene',out);
console.log({count,triangles:index.length/3,trees:trees.userData.stats,
  sky:[env.width,env.height],towardSun:keyDirection.toArray(),bytes:out.length});
