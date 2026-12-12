import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Group, Raycaster, ShaderLib, Vector3} from 'three';
import {createCourtshipNest} from '../src/courtship-nest.js';

const mm=(x,y,z)=>new Vector3(x*.001,y*.001,z*.001);
const parent=new Group();
const nest=createCourtshipNest(parent);
const root=parent.children[0];
const [bark,base,weave,spring,leaves,tuft]=root.children;
const drop=mm(1,25,12);
const ray=new Raycaster();

test('geometry, shader hooks and draw budget',t=>{
  let vertices=0,triangles=0;
  const materials=new Set();
  for(const mesh of root.children) {
    const g=mesh.geometry;
    const count=g.attributes.position.count;
    for(const v of [...Object.values(g.attributes),...(g.morphAttributes.position||[])]) {
      assert.equal(v.count,count);
      assert.ok(v.array.every(Number.isFinite));
    }
    assert.ok(g.index.array.every(i=>i<count));
    materials.add(mesh.material);
    vertices+=count;
    triangles+=g.index.count/3;
  }
  for(const material of materials) {
    const shader={...ShaderLib.standard};
    material.onBeforeCompile(shader);
    assert.match(shader.vertexShader,/v(Stem|Plant)=uv/);
    assert.match(shader.fragmentShader,/vec2 chart=/);
    if(material===bark.material) assert.match(shader.fragmentShader,/dFdx\(ribHeight\)/);
  }
  assert.equal(materials.size,2);
  assert.equal(root.children.length,6);
  assert.ok(triangles<350000);
  t.diagnostic(JSON.stringify({vertices,triangles}));
});

test('three perch positions match both pads and the toe arcs without hiding the feet',t=>{
  let maxError=0;
  for(const x of [-55,55,117])for(const side of [-1,1]){
    const centre=mm(x+3.54*side,-10,6.95*side);
    for(let angle=-75;angle<=75;angle+=15){
      const a=angle*Math.PI/180;
      const n=new Vector3(-.890835*Math.sin(a),Math.cos(a),.45433*Math.sin(a)).normalize();
      ray.set(centre.clone().addScaledVector(n,.013),n.negate());
      const [hit]=ray.intersectObject(bark);
      assert.ok(hit);
      maxError=Math.max(maxError,Math.abs(hit.distance*1000-3));
    }
    for(const pitch of [14,18,22]){
      const forward=new Vector3(0,Math.tan(pitch*Math.PI/180),1).normalize();
      ray.set(centre.clone().add(mm(0,10.88,0)).addScaledVector(forward,.16),forward.negate());
      const [hit]=ray.intersectObjects([bark,base,weave,leaves]);
      assert.ok(!hit||hit.distance>.16);
    }
  }
  t.diagnostic('Largest toe radius error in mm '+maxError.toFixed(4));
  assert.ok(maxError<.08);
});

test('the lined cup stays hollow and the fork sits below the centre',t=>{
  const centre=mm(-26,-8,49);
  let opening=0;
  for(const side of [-1,1]){
    ray.set(centre,new Vector3(side,0,0));
    opening+=ray.intersectObject(base)[0].distance*1000;
  }
  ray.set(centre,new Vector3(0,-1,0));
  const [floor]=ray.intersectObject(base);
  const [wood]=ray.intersectObject(bark);
  assert.ok(opening>60&&opening<70);
  assert.ok(floor.distance>.020&&floor.distance<.026);
  assert.ok(wood.distance>floor.distance+.010);
  t.diagnostic('Interior span at y −8 mm is '+opening.toFixed(1)+' mm');
});

test('the same loose fibres follow a world-space bill, lodge on release and compress at all three tucks',()=>{
  parent.position.set(.12,.02,-.046);
  parent.rotation.y=.21;
  const bill=mm(-5,43,18);
  const point=new Vector3();
  function probe(t,p) {
    const leftBill=root.localToWorld(p.clone());
    nest.sample(t,{leftBill});
    parent.updateMatrixWorld(true);
    assert.ok(tuft.getWorldPosition(point).distanceTo(leftBill)<1e-8);
    let gap=Infinity;
    for(let i=0;i<tuft.geometry.attributes.position.count;i++){
      tuft.getVertexPosition(i,point).applyMatrix4(tuft.matrixWorld);
      gap=Math.min(gap,point.distanceTo(leftBill));
    }
    assert.ok(gap<.0001);
  }
  nest.sample(5.999);
  assert.equal(tuft.visible,false);
  probe(6,bill);
  assert.equal(tuft.visible,true);
  probe(8.18,bill);
  assert.equal(tuft.morphTargetInfluences[0],0);
  for(const t of [7.32,7.63,9.67,9.9399999,9.94,10.13,29.39,29.83]) {
    probe(t,drop);
    assert.ok(tuft.morphTargetInfluences[0]>.7);
    assert.ok(spring.morphTargetInfluences[0]>.7);
  }
  nest.sample(12,{leftBill:bill});
  assert.ok(tuft.position.distanceTo(drop)<.0014);
  nest.sample(31,{leftBill:bill});
  assert.ok(tuft.position.y<drop.y-.0019);
  parent.rotation.y=0;
  parent.position.set(0,0,0);
  parent.updateMatrixWorld(true);
});

test('the tuft stays in physical contact with the sprigs on the low rim',()=>{
  const pt=new Vector3();
  // Shared quarter-millimetre cells are a conservative contact proxy for
  // these narrow ribbons, with a maximum point separation of 0.44 mm.
  function cell(mesh,i) {
    mesh.getVertexPosition(i,pt).applyMatrix4(mesh.matrixWorld).multiplyScalar(4000).round();
    return pt.x*1e6+pt.y*1e3+pt.z;
  }
  for(const t of [7.32,9.67,9.94,10.13,10.37,19,29.39,29.83,30.42]){
    nest.sample(t,{leftBill:drop});
    root.updateMatrixWorld(true);
    const occupied=new Set();
    for(let i=0;i<spring.geometry.attributes.position.count;i++)occupied.add(cell(spring,i));
    let touching=0;
    for(let i=0;i<tuft.geometry.attributes.position.count;i++)if(occupied.has(cell(tuft,i)))touching++;
    assert.ok(touching>0,'Detached at '+t+' seconds');
  }
});

test('wind, motion and pressure repeat after a seek and disposal releases all resources',()=>{
  function state(t) {
    nest.sample(t,{leftBill:drop});
    return [tuft.visible,...tuft.position.toArray(),...tuft.quaternion.toArray(),
      ...leaves.morphTargetInfluences,...tuft.morphTargetInfluences,...spring.morphTargetInfluences];
  }
  for(const t of [7.43,8.18,9.94,10.73,14.75,29.44,30.46]){
    const a=state(t);
    state(31.2); state(6.1);
    assert.deepEqual(state(t),a);
  }
  const disposed=new Set();
  const resources=new Set(root.children.flatMap(m=>[m.geometry,m.material]));
  for(const r of resources)r.addEventListener('dispose',()=>disposed.add(r));
  nest.dispose();
  assert.equal(parent.children.length,0);
  assert.equal(resources.size,disposed.size);
});
