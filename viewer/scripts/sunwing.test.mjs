import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Group,MeshStandardMaterial,ShaderLib,Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {finishBill} from '../src/bill-finish.js';
import {articulateOralFolds} from '../src/courtship-mouth.js';
import {barkRelief,weathering} from '../src/bark-grain.js';
import {addFenceTimbers} from '../src/fence-timber.js';
import {addBarkGrowth} from '../src/bark-growth.js';
import {shapePerch} from './sunwing-perch.js';

test('bill normals survive submillimetre edits, and both tips stay registered',async()=>{
  globalThis.self=globalThis;
  globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
  const data=await readFile(new URL('../public/assets/robin.glb',import.meta.url));
  const {scene}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
  const old=new Map();
  scene.traverse(mesh=>{
    if(mesh.isSkinnedMesh&&/^(Bill_\||Face_\|)/.test(mesh.name))
      old.set(mesh,{material:mesh.material,geometry:mesh.geometry});
  });
  const restore=finishBill(scene),mouth=articulateOralFolds(scene);
  let tips=0,checked=0;
  for(const [mesh,before] of old){
    if(mesh.name.includes('lingual'))continue;
    const attrs=mesh.geometry.attributes;
    for(const a of Object.values(attrs))assert(a.array.every(Number.isFinite));
    const v=new Vector3();
    for(const key of ['normal','tangent']){
      const a=attrs[key];
      if(!a)continue;
      for(let i=0;i<a.count;i++)assert(Math.abs(v.fromBufferAttribute(a,i).length()-1)<.0001);
    }
    checked++;
    if(mesh.name.includes('bristles')){
      for(let i=0;i<attrs.skinIndex.count;i++)assert.equal(mesh.skeleton.bones[attrs.skinIndex.getX(i)].name,'Head');
      continue;
    }
    for(const key of ['skinIndex','skinWeight'])assert.deepEqual(attrs[key].array,before.geometry.attributes[key].array);
    if(!mesh.material.name.endsWith('keratin'))continue;
    let longest=0;
    for(let i=0;i<attrs.position.count;i++)if(attrs.position.getX(i)<attrs.position.getX(longest))longest=i;
    const tip=v.fromBufferAttribute(attrs.position,longest);
    assert.deepEqual(tip,new Vector3().fromBufferAttribute(before.geometry.attributes.position,longest));
    const shader={...ShaderLib.physical};
    mesh.material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader,/roughnessFactor=finishHorn/);
    assert.match(shader.fragmentShader,/nostrilRim/);
    tips++;
  }
  assert.equal(tips,2);assert.equal(checked,6);
  mouth();restore();
  for(const [mesh,before] of old){
    assert.equal(mesh.material,before.material);assert.equal(mesh.geometry,before.geometry);
  }
});

test('willow ridges fade under the launch and landing sweeps',()=>{
  let peak=0;
  for(let j=-260;j<290;j++){
    const x=j/1000;
    for(let a=-3;a<3;a+=.14){
      const d=Math.abs(barkRelief(x,a));
      peak=Math.max(peak,d);
      if(Math.min(Math.abs(x),Math.abs(x+.105))<.014)assert(d<.00003);
    }
  }
  assert(peak>.00024 && peak<.00032);
  const m=new MeshStandardMaterial(),shader={...ShaderLib.standard};
  weathering(m);m.onBeforeCompile(shader);
  assert.match(shader.vertexShader,/timberPoint=position/);
  assert.match(shader.fragmentShader,/float barkHeight/);
  assert.match(shader.fragmentShader,/#include <opaque_fragment>/);
});

for(const film of [false,true])test((film?'film':'viewer')+' bark has finite geometry, repeatable growth and two clear grips',()=>{
  const fence=new Group(),mat=new MeshStandardMaterial();
  addFenceTimbers(fence,mat,mat,Array(4).fill(mat));
  const rail=fence.getObjectByName('Fence | split grip rail');
  if(film)shapePerch(rail);
  for(const a of Object.values(rail.geometry.attributes))assert(a.array.every(Number.isFinite));
  const mesh=addBarkGrowth(rail),p=mesh.geometry.attributes.position;
  assert(p.count>10000);
  for(let i=0;i<p.count;i++){
    const x=p.getX(i);
    assert(Math.min(Math.abs(x),Math.abs(x+.105))>.013);
  }
  for(const a of Object.values(mesh.geometry.attributes))assert(a.array.every(Number.isFinite));
  const again=addBarkGrowth(rail);
  assert.equal(rail.children.length,1);
  assert.deepEqual(again.geometry.attributes.position.array,p.array);
});
