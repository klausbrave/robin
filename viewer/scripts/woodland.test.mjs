import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  Bone,BufferGeometry,Float32BufferAttribute,Group,Matrix4,MeshStandardMaterial,PerspectiveCamera,Scene,
  ShaderLib,Skeleton,SkinnedMesh,Uint16BufferAttribute,Vector3,DataUtils,
} from 'three';
import {growWoodland} from '../src/understory.js';
import {makeTransportTable,lightFeathers} from '../src/woodland-light.js';
import {createFlightShutter} from '../src/flight-shutter.js';
import optical from '../src/feather-light.json' with {type:'json'};

test('saved angular transmission redistributes energy without creating light',()=>{
  const table=makeTransportTable();
  const {width,height,rgba16}=optical;
  assert.equal(table.image.width,width);
  assert.equal(table.image.height,height);
  assert.equal(table.image.data.length,width*height*4);
  const data=Array.from(table.image.data,DataUtils.fromHalfFloat);
  for(let i=0;i<data.length;i+=4){
    const [r,g,b,straight]=data.slice(i,i+4);
    assert(r<=1 && r>=g && g>=b && b>=straight && straight>=0);
    if(i>=4*width)assert(r<data[i-4*width]);
    if(i%(4*width))assert(r>data[i-4]);
    for(let j=i;j<i+4;j++)assert(Math.abs(data[j]-rgba16[j]/65535)<.0005);
  }
  table.dispose();
});

test('a remex receives the table and the table is released with its owner',()=>{
  const model=new Group();
  const mesh=new SkinnedMesh(new BufferGeometry(),new MeshStandardMaterial());
  mesh.name='Primaries';
  mesh.material.name='Remiges | individual adult vane pigment';
  model.add(mesh);
  const dispose=lightFeathers(model);
  const shader={...ShaderLib.standard,uniforms:{}};
  mesh.material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader,/texture2D\(remexTransmission/);
  let released=false;
  shader.uniforms.remexTransmission.value.addEventListener('dispose',()=>{released=true;});
  dispose();
  assert(released);
});

test('woodland grows reproducibly in world space with a bounded triangle count',t=>{
  const a=growWoodland(),b=growWoodland();
  assert.deepEqual(a.attributes.position.array,b.attributes.position.array);
  const {position,color,plant}=a.attributes;
  for(const attr of [position,color,plant]){
    assert.equal(attr.count,position.count);
    assert(attr.array.every(Number.isFinite));
  }
  assert(a.index.array.every(i=>i<position.count));
  assert(a.index.count/3<100000);
  assert(a.userData.stats.leaves>20000);
  a.computeBoundingBox();
  assert(a.boundingBox.max.z>8 && a.boundingBox.min.z< -10);
  assert(a.boundingBox.min.y< -1.5 && a.boundingBox.max.y>4);
  t.diagnostic(JSON.stringify({...a.userData.stats,triangles:a.index.count/3}));
  a.dispose();b.dispose();
});

test('a moving camera locked to a rigid wing contributes zero shutter velocity',async()=>{
  const actor=new Group(),scene=new Scene(),camera=new PerspectiveCamera(39,992/669,.001,40);
  const g=new BufferGeometry(),bone=new Bone();
  g.setAttribute('position',new Float32BufferAttribute([.01,.04,0],3));
  g.setAttribute('skinWeight',new Float32BufferAttribute([1,0,0,0],4));
  g.setAttribute('skinIndex',new Uint16BufferAttribute([0,0,0,0],4));
  const wing=new SkinnedMesh(g,new MeshStandardMaterial());
  wing.name='Primaries';
  actor.add(wing,bone);scene.add(actor);
  wing.bind(new Skeleton([bone]));
  let velocity;
  const renderer={
    compileAsync:async batch=>{velocity=batch.children[0].material;},
    getDrawingBufferSize:size=>size.set(992,669),
  };
  const shutter=createFlightShutter(renderer,scene,actor);
  await shutter.prepare();
  function travel(x){
    actor.position.set(x,.15,0);camera.position.set(x,.15,.355);
    scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);wing.skeleton.update();
  }
  travel(1.83);
  shutter.expose(camera,1/60,true);
  const p=velocity.uniforms;
  const then=new Vector3(.01,.04,0)
    .applyMatrix4(new Matrix4().fromArray(p.previousBones.value.image.data))
    .applyMatrix4(p.previousMVP.value);
  travel(1.83+4.2*.32/60);
  const now=wing.localToWorld(wing.getVertexPosition(0,new Vector3())).project(camera);
  assert(Math.abs(now.x-then.x)*496<.001);
  assert(Math.abs(now.y-then.y)*334.5<.001);
  assert.doesNotMatch(velocity.vertexShader,/previousMVP\s*\*\s*bindMatrixInverse/);
  shutter.dispose();wing.skeleton.dispose();g.dispose();wing.material.dispose();
});
