import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene,ShaderLib,Group,Mesh,MeshStandardMaterial} from 'three';
import {readRig} from '../quality/sunwing-lab/rig.mjs';
import {createShoulderRuffle} from '../src/shoulder-ruffle.js';
import {registerShoulderVisibility} from '../src/shoulder-visibility.js';
import {covertCoordinates,covertFamily} from '../src/covert-chart.js';
import {registerCoverts} from '../src/flight-coverts.js';
import {createWingFlex} from '../src/wing-flex.js';
import {volume,daylightTexture,fitDaylight} from '../src/grove-field.js';
import {createUnderstory,reflectedWoodland} from '../src/understory.js';

test('barb centres stay ordered and reversible on both webs at low and high density',()=>{
  for(const tile of [0,6,18,34,70,72,91,136,170,196]){
    for(const hand of [-1,1])for(const density of [40,100,170]){
      const {lane,at}=covertFamily(tile,hand,density);
      for(let j=0;j<=10;j++){
        const x=hand*j/10;
        let last=-Infinity;
        for(let k=0;k<=140;k++){
          const t=k/140,ord=lane(x,t);
          assert(ord>last,'two barbs cross');
          assert(Math.abs(at(ord,x)-t)<1e-5);
          last=ord;
        }
      }
    }
  }
});

test('the portable mesh, the free margin and the cached light all use the same vertices',async t=>{
  const {scene,animations}=await readRig();
  const move=createShoulderRuffle(scene);
  const light=await readFile(new URL('../src/shoulder-visibility.bin',import.meta.url));
  registerShoulderVisibility(scene,light);
  let vertices=0;
  for(const [part,total,joined] of [['scapulars',60,4192],['coverts',54,3783]]){
    const m=scene.getObjectByName('Folded_wing_|_overlapping_'+part);
    const {attributes:a,index,userData}=m.geometry;
    assert.deepEqual(userData.joined,{webs:total,faces:joined});
    assert.equal(a.shoulderVisibility.count,a.position.count);
    assert.equal(a.shoulderVisibility.itemSize,4);
    vertices+=a.position.count;
    assert(index.array.every(i=>i<a.position.count));
    const tile=i=>covertCoordinates(a.uv.getX(i),a.uv.getY(i))[2];
    for(let k=index.count-3*joined;k<index.count;k+=3){
      const [i,j,h]=index.array.subarray(k,k+3);
      assert(i!==j&&j!==h&&i!==h);
      assert.equal(tile(i),tile(j));assert.equal(tile(i),tile(h));
      assert(Math.sign(a.position.getZ(i))===Math.sign(a.position.getZ(h)));
    }
    move(.48,1);assert(m.morphTargetInfluences[0]>.76);
    move(2,0);assert.equal(m.morphTargetInfluences[0],0);
  }
  assert.equal(light.length,vertices*4);
  assert(light.some((v,i)=>i%4===0&&Math.abs(v-light[i+3])>40));
  createWingFlex(scene,animations);
  const m=scene.getObjectByName('Folded_scapulars_|_mantle_fringe');
  const sheet=m.parent;
  assert.equal(m.skeleton,sheet.skeleton);
  assert.equal(m.morphTargetInfluences,sheet.morphTargetInfluences);
  const g=m.geometry;
  assert(g.attributes.mantle.count===g.attributes.position.count);
  assert(g.morphAttributes.position.every(a=>a.array.every(Number.isFinite)));
  for(let i=0;i<g.attributes.skinWeight.count;i++){
    let w=0;for(let j=0;j<4;j++)w+=g.attributes.skinWeight.getComponent(i,j);
    assert(Math.abs(w-1)<1e-5);
  }
  registerCoverts(scene);
  for(const [part,first,n] of [['Greater_coverts',76,38],['Open_wing_|_ventral_greater_and_median_coverts',114,76]]){
    const chart=scene.getObjectByName(part).geometry.attributes.covertChart;
    const ids=new Set();
    for(let i=0;i<chart.count;i++){
      assert(Math.abs(chart.getX(i))<=1.0001);
      assert(chart.getY(i)>=0&&chart.getY(i)<=1);
      ids.add(chart.getZ(i));
    }
    assert.equal(ids.size,n);assert.equal(Math.min(...ids),first);assert.equal(Math.max(...ids),first+n-1);
  }
  t.diagnostic(vertices+' vertices, 114 folded webs and 114 labelled flight coverts');
});

test('the eye borrows the woodland without adding it to the beauty pass',()=>{
  const scene=new Scene(),grove=createUnderstory(scene);
  const mesh=reflectedWoodland(scene);
  assert.deepEqual(mesh.geometry.userData.stats,grove.stats);
  assert.equal(mesh.parent,null);
  assert.equal(grove.stats.trees,50);
  assert.equal(grove.stats.leaves,23830);
  scene.add(mesh);grove.dispose();
  assert.equal(mesh.parent,null);
  assert.equal(reflectedWoodland(scene),undefined);
});

test('nested light volumes are non-overlapping and have six filtered lobes apiece',async()=>{
  const bytes=await readFile(new URL('../src/woodland.bin',import.meta.url));
  const tex=daylightTexture(bytes),[w,h,d]=volume;
  assert.deepEqual([tex.image.width,tex.image.height,tex.image.depth],[w*2,h,d*6]);
  assert.throws(()=>daylightTexture(bytes.subarray(1)),/Incomplete/);
  let horizons=[];
  for(let field=0;field<2;field++){
    const energy=[];
    for(let dir=0;dir<6;dir++){
      let sum=0;
      for(let k=0;k<h*d;k++)for(let i=0;i<w;i++){
        const j=4*(2*w*(dir*h*d+k)+field*w+i);
        sum+=1.25*(bytes[j+1]/255)**2;
      }
      energy.push(sum/(w*h*d));
    }
    assert(energy.every(v=>v>.001&&v<1.25));
    assert(energy[2]>energy[3]*2,'ground unexpectedly brighter than the sky');
    horizons.push(energy);
  }
  assert.notDeepEqual(horizons[0],horizons[1]);
  const bird=new Group(),m=new Mesh(undefined,new MeshStandardMaterial());
  bird.add(m);
  const field=fitDaylight(bird,null,tex);
  const shader={...ShaderLib.standard,uniforms:{}};
  m.material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader,/wdSample\(wdPosition,wdNormal\)/);
  field.update(1,false);assert(shader.uniforms.wdShadow.value<.26);
  field.update(0,false);assert.equal(shader.uniforms.wdShadow.value,1);
  field.dispose();m.material.dispose();m.geometry.dispose();
});
