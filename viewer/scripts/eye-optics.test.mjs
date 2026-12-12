import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {
  DirectionalLight, Group, Object3D, PerspectiveCamera, Scene, ShaderLib, Texture, Vector3,
} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {createEyeOptics} from '../src/eye-optics.js';
import {pupilRadiusMM} from '../src/eye-surfaces.js';

// Exercise the actual rig and shader bindings in Node. Pixel rendering and
// colour inspection are separate from these geometry and lifetime checks.
globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
const bytes=await readFile(new URL('../public/assets/robin.glb',import.meta.url));
const {scene:template}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  .parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
const scene=new Scene(),camera=new PerspectiveCamera(24,1,.008,40);
const key=new DirectionalLight(0xffeed4,2.36),rim=new DirectionalLight(0xffdd9e,3.1);
key.castShadow=true;
key.position.set(-.74,.93,.54);
rim.position.set(-.63,.82,-1);
scene.add(key,rim,key.target,rim.target);
camera.position.set(0,.07,.38);
camera.lookAt(0,.07,0);
function makeBird(sign) {
  const model=clone(template),pivot=new Group();
  model.traverse(o=>{if(o.material?.name.startsWith('Eye |'))o.material=o.material.clone();});
  pivot.position.x=sign*.055;
  pivot.rotation.y=sign<0?Math.PI:0;
  scene.add(pivot);
  pivot.add(model);
  pivot.updateMatrixWorld(true);
  const L=model.getObjectByName('GlobeL'),R=model.getObjectByName('GlobeR');
  const optics=createEyeOptics(model,{},scene,{L,R});
  const surfaces=new Map();
  model.traverse(m=>{
    const name=m.material?.name;
    if(!name?.startsWith('Cornea and recessed iris'))return;
    const id=name.endsWith('L')?'L':'R';
    if(surfaces.has(id)) {
      assert.equal(surfaces.get(id).material,m.material);
      surfaces.get(id).parts++;
    }else{
      const shader={...ShaderLib.physical,uniforms:{}};
      m.material.onBeforeCompile(shader);
      surfaces.set(id,{material:m.material,shader,parts:1});
    }
  });
  optics.update(camera,0);
  return {optics,model,L,R,surfaces};
}
const pair=[makeBird(-1),makeBird(1)];

test('the paired robins have four independent refracting eyes on the same daylight',()=>{
  const mats=new Set();
  for(const bird of pair)for(const side of ['L','R']){
    const {shader,parts,material}=bird.surfaces.get(side);
    mats.add(material);
    assert.equal(parts,3);
    const u=shader.uniforms;
    assert.ok(u.irisPigment.value.isTexture);
    assert.equal(u.skylightWeight.value,0);
    assert.ok(u.eyeCenter.value.distanceTo(bird[side].getWorldPosition(new Vector3()))<1e-8);
    assert.ok(u.daylightDirection.value.distanceTo(key.position.clone().normalize())<1e-8);
    assert.ok(u.rimDirection.value.distanceTo(rim.position.clone().normalize())<1e-8);
    assert.match(shader.fragmentShader,/textureGrad\(irisPigment/);
    assert.match(shader.fragmentShader,/corneaGlint\(keyCos/);
    assert.match(shader.fragmentShader,/corneaGlint\(rimCos/);
  }
  assert.equal(mats.size,4);
});

test('orbit, independent gaze and blink leave the world light and the socket in place',()=>{
  for(const [i,bird] of pair.entries()){
    const side=i?'L':'R';
    const u=bird.surfaces.get(side).shader.uniforms;
    const socket=u.socketFrame.value.clone(),iris=u.irisAxis.value.clone();
    const lid=u.veilFrame.value.clone(),direction=u.daylightDirection.value.clone();
    assert.ok(iris.z>.9);
    camera.position.set(.25,.14,-.18);
    camera.lookAt(0,.07,0);
    bird[side].rotateX(.13);
    bird.model.getObjectByName('Nictitating'+side).rotateZ(.65);
    bird.optics.update(camera,.13);
    assert.ok(iris.angleTo(u.irisAxis.value)>.12);
    assert.ok(!lid.equals(u.veilFrame.value));
    assert.ok(socket.equals(u.socketFrame.value));
    assert.ok(direction.equals(u.daylightDirection.value));
    assert.equal(bird.optics.captures,0);
  }
});

test('the delayed woodland is shared and survives bird disposal',()=>{
  const forest=new Object3D(),canopy=new Texture();
  forest.name='Defocused woodland';
  forest.material={uniforms:{canopy:{value:canopy}}};
  scene.add(forest);
  let disposed=0;
  canopy.addEventListener('dispose',()=>assert.fail('The bird disposed the shared canopy'));
  for(const bird of pair){
    bird.optics.update(camera,.29);
    for(const {material,shader} of bird.surfaces.values()){
      const u=shader.uniforms;
      assert.equal(u.skylight.value,canopy);
      assert.equal(u.skylightWeight.value,1);
      material.addEventListener('dispose',()=>disposed++);
    }
    bird.optics.dispose();
  }
  assert.equal(disposed,4);
});

test('the pupil stays in range and adapts at the same rate across frame rates',()=>{
  assert.equal(pupilRadiusMM(1.4,3,-1),1.15);
  assert.equal(pupilRadiusMM(1.4,-1,-1),1.46);
  const a=pupilRadiusMM(1.46,1,.1);
  const b=pupilRadiusMM(pupilRadiusMM(1.46,1,.05),1,.05);
  assert.ok(Math.abs(a-b)<1e-12);
  assert.ok(1.46-a>pupilRadiusMM(1.15,0,.1)-1.15);
});
