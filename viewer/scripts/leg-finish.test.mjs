import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {ShaderLib,Vector3,Group,Mesh,MeshStandardMaterial} from 'three';
import {toeOcclusion} from '../src/foot-shadow.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {finishLegs} from '../src/leg-finish.js';
import {barkRelief} from '../src/bark-grain.js';
import {createPedalFlexion} from '../src/pedal-flexion.js';

globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
const data=await readFile(new URL('../public/assets/robin.glb',import.meta.url));
const {scene}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  .parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
const old=new Map();
scene.traverse(m=>{
  if(/^(Tarsal integument|Leg skin [|]|Scutella [|]|Unguis)/.test(m.material?.name))
    old.set(m,{material:m.material,geometry:m.geometry,visible:m.visible});
});
const dispose=finishLegs(scene);
const [feet,oldRidges,claws,shank]=['Tarsal','Scutella','Unguis','Leg skin'].map(n=>
  [...old.keys()].find(m=>old.get(m).material.name.startsWith(n)));

test('the paired film clone uses the same footprint and skin as the viewer',()=>{
  const copy=clone(scene);
  assert.equal(oldRidges.visible,false);
  for(const m of [feet,claws,shank]){
    const mirrored=copy.getObjectByName(m.name);
    assert.notEqual(m.skeleton,mirrored.skeleton);
    assert.equal(m.geometry,mirrored.geometry);
    assert.equal(m.material,mirrored.material);
    const {attributes:g}=m.geometry;
    assert.equal(g.podotheca.count,g.position.count);
    for(const a of Object.values(g))assert.ok(a.array.every(Number.isFinite));
    // The new surface is denser. Check every influence against the original
    // skeleton and conserve the skin weights instead of comparing buffer sizes.
    const joints=new Set(old.get(m).geometry.attributes.skinIndex.array);
    for(let i=0;i<g.position.count;i++){
      let weight=0;
      for(let k=0;k<4;k++){
        const w=g.skinWeight.getComponent(i,k);
        if(w)assert.ok(joints.has(g.skinIndex.getComponent(i,k)));
        assert.ok(w>=0&&w<=1);weight+=w;
      }
      assert.ok(Math.abs(weight-1)<1e-6);
    }
    assert.equal(g.scuteLayer.count,g.position.count);
    assert.ok(g.position.count>old.get(m).geometry.attributes.position.count);
    const shader={...ShaderLib.physical};
    m.material.onBeforeCompile(shader);
    assert.match(shader.vertexShader,/vScute=podotheca/);
    assert.match(shader.fragmentShader,/dFdx\(surfaceMM\)/);
    assert.match(shader.fragmentShader,/roughnessFactor=hornRoughness/);
  }
});

test('opposed digits seat on the willow while the horn arches clear of both grip sites',t=>{
  const along=new Vector3(.51,0,1).normalize(),across=new Vector3(along.z,0,-along.x);
  const p=new Vector3();
  for(const [mesh,isHorn] of [[feet,false],[claws,true]]){
    const {position,podotheca:c}=mesh.geometry.attributes;
    const spans=new Map();
    for(let i=0;i<position.count;i++){
      const id=c.getW(i);
      if(!id)continue;
      p.fromBufferAttribute(position,i).multiplyScalar(1000);
      const z=p.dot(across),x=-p.dot(along),a=Math.atan2(z,p.y+10);
      const r=Math.hypot(z,p.y+10)-10;
      if(!spans.has(id))spans.set(id,{contact:[Infinity,Infinity],peak:0,opposed:0,underside:0});
      const span=spans.get(id);
      span.peak=Math.max(span.peak,r);
      span.opposed+=a;
      if(c.getX(i)<-.89)span.underside++;
      for(const [j,site] of [0,-105].entries()){
        const gap=r-1000*barkRelief((site+x)*.001,a);
        assert.ok(gap>=-.008,'Skin interpenetration at '+id+' / '+gap.toFixed(3)+' mm');
        if((isHorn&&c.getZ(i)>.96)||(!isHorn&&c.getZ(i)>.1))span.contact[j]=Math.min(span.contact[j],gap);
      }
    }
    assert.equal(spans.size,8);
    for(const [id,item] of spans){
      assert.equal(item.opposed>0,Math.abs(id)===(isHorn?7:1));
      assert.ok(item.underside>14);
      for(const gap of item.contact)assert.ok(gap<.082,'Unsupported digit '+id+' at '+gap+' mm');
      assert.ok(item.peak>(isHorn?.92:1.13));
    }
    t.diagnostic((isHorn?'Horn':'Pad')+' maximum gap at closest contact '+
      Math.max(...[...spans.values()].flatMap(v=>v.contact)).toFixed(3)+' mm');
  }
});

test('joint lips alter the real silhouette and each toe has its own span',()=>{
  for(const [mesh,count] of [[feet,96],[shank,38]]){
    assert.equal(mesh.geometry.userData.scuteCount,count);
    const a=mesh.geometry.attributes;
    const plate=new Map();
    for(let i=0;i<a.position.count;i++){
      if(a.podotheca.getX(i)<.999||!a.podotheca.getW(i))continue;
      const key=a.podotheca.getW(i);
      if(!plate.has(key))plate.set(key,[]);
      plate.get(key).push({p:new Vector3().fromBufferAttribute(a.position,i),lip:a.scuteLayer.getZ(i),valley:a.scuteLayer.getY(i)});
    }
    let lips=0;
    for(const rows of plate.values()){
      let reliefs=0;
      for(let i=1;i<rows.length-1;i++){
        if(rows[i].lip>.5){
          lips++;
          const center=rows[i-1].p.clone().lerp(rows[i+1].p,.5);
          if(center.distanceTo(rows[i].p)>.000012)reliefs++;
        }
      }
      assert.ok(reliefs>=4);
    }
    assert.ok(lips>=count*.67);
  }
});

test('the right and left distal joints can still flex independently in flight',()=>{
  const legs=['L','R'].map((side,i)=>({
    sign:i?-1:1,digits:['I','II','III','IV'].map(d=>scene.getObjectByName('Digit_'+d+side)),
  }));
  const flex=createPedalFlexion(scene,legs);
  for(const m of [feet,claws]){
    for(const a of m.geometry.morphAttributes.position)assert.ok(a.array.every(Number.isFinite));
    flex(1,.7);flex(-1,.12);
    assert.deepEqual(m.morphTargetInfluences,[.7,.12]);
    assert.ok(m.geometry.morphAttributes.position[0].array.some(n=>Math.abs(n)>.001));
  }
  flex(1,0);flex(-1,0);
});

test('all eight toe shadows lift with the bird and follow the landing site',()=>{
  const post=new Group(),rail=new Mesh();
  rail.material=[new MeshStandardMaterial()];
  rail.name='Fence | split grip rail';
  post.add(rail);
  const shift=scene.position.clone();
  const track=toeOcclusion(scene,post);
  const shader={...ShaderLib.standard,uniforms:{}};
  rail.material[0].onBeforeCompile(shader);
  const curve=shader.uniforms.gripCurve.value;
  assert.equal(curve.length,88);
  track();
  const original=curve.map(p=>p.clone());
  for(let i=0;i<curve.length;i+=11){
    assert(new Vector3().copy(original[i]).distanceTo(original[i+10])>8);
    assert(original[i].y<2);
    assert(original[i].w>.35&&original[i].w<.95);
  }
  for(const offset of [new Vector3(.015,.06,0),new Vector3(-.03,0,.004),new Vector3()]){
    scene.position.copy(shift).add(offset);
    track();
    for(const [i,p] of curve.entries()){
      assert(new Vector3().copy(p).distanceTo(new Vector3().copy(original[i]).addScaledVector(offset,1000))<.002);
      assert.ok(Math.abs(p.w-original[i].w)<.002);
    }
  }
  rail.geometry.dispose();rail.material[0].dispose();
});

test('disposal restores the loaded geometry and visibility',()=>{
  dispose();
  for(const [mesh,{material,geometry,visible}] of old){
    assert.equal(mesh.geometry,geometry);
    assert.equal(mesh.material,material);
    assert.equal(mesh.visible,visible);
  }
});
