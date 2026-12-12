import test from 'node:test';
import assert from 'node:assert/strict';
import {AnimationMixer,Vector3} from 'three';
import {readRig} from '../quality/sunwing-lab/rig.mjs';
import {createWingFlex} from '../src/wing-flex.js';
import {flightLengths} from '../src/flight-vanes.js';
import {createShoulderRuffle} from '../src/shoulder-ruffle.js';
import {smoothFlightTracks} from '../src/stroke-interpolation.js';

const fixture=readRig().then(({scene:bird,animations})=>{
  const ruffle=createShoulderRuffle(bird);
  const driver=createWingFlex(bird,animations);
  const mixer=new AnimationMixer(bird);
  return {bird,driver,animations,ruffle,mixer};
});
test('the main 38 wing feathers and 12 rectrices have persistent identities and calibrated arcs',async t=>{
  const {bird,driver,animations,mixer}=await fixture;
  const timing=bird.userData.wingTiming,node=n=>bird.getObjectByName(n);
  const extra=node('Folded_wing_|_exposed_remex_vanes');
  const paths=new Map();
  for(const name of ['Primaries','Secondaries_and_tertials','Rectrices']){
    const mesh=node(name),g=mesh.geometry,{skinIndex,flightChart:c,position}=g.attributes;
    assert.equal(c.count,position.count);
    assert.equal(g.userData.continuousFlightVanes,true);
    for(let i=0;i<c.count;i++){
      if(Math.abs(c.getX(i))>.006)continue;
      const id=mesh.skeleton.bones[skinIndex.getX(i)].name;
      if(!paths.has(id))paths.set(id,{mesh,id,rows:[],code:c.getZ(i)});
      const record=paths.get(id);
      assert.equal(record.code,c.getZ(i));
      record.rows.push({i,t:c.getY(i)});
    }
  }
  assert.equal(paths.size,50);
  assert.equal(new Set([...paths.values()].map(p=>p.code)).size,50);
  for(const path of paths.values()){
    path.rows.sort((a,b)=>a.t-b.t);
    assert.ok(path.rows.length>=20);
    assert.ok(path.rows[0].t<.001&&path.rows.at(-1).t>.999);
    path.length=flightLengths[path.id[0]][Number(path.id.slice(1,3))-1];
  }
  const p=new Vector3(),q=new Vector3();
  let drift=0,poses=0;
  for(const [name,start,end,steps] of [['Take-off',-.12,.11,52],['Wingbeats in place',0,.068,24],['Braking and alighting',-.115,.15,57]]){
    const clip=animations.find(c=>c.name===name);
    const track=clip.tracks.find(k=>k.name==='Primaries.morphTargetInfluences');
    assert.equal(track.getValueSize(),6);
    smoothFlightTracks(clip);
    const action=mixer.clipAction(clip).play();
    const zero=name==='Wingbeats in place'?driver.studyTime(0):(name==='Take-off'?timing.takeoff:timing.touchdown)-timing.clipStarts[name];
    for(let j=0;j<=steps;j++){
      action.time=zero+start+(end-start)*j/steps;
      mixer.update(0);driver.update(action);bird.updateMatrixWorld(true);poses++;
      assert.equal(extra.visible,false);
      for(const {rows,mesh,length,id} of paths.values()){
        let d=0;
        assert.equal(mesh.visible,true);
        for(let k=0;k<rows.length;k++){
          mesh.getVertexPosition(rows[k].i,p);
          if(k)d+=p.distanceTo(q)*1000;q.copy(p);
        }
        assert.ok(Math.abs(d-length)<.03,id+' length '+d+' in '+name+' at '+action.time);
        drift=Math.max(drift,Math.abs(d-length));
      }
      const a=node('Primaries').morphTargetInfluences;
      assert.deepEqual(a,node('Flight_feather_shafts_|_primaries_and_secondaries').morphTargetInfluences);
      assert.deepEqual(a,node('Secondaries_and_tertials').morphTargetInfluences);
    }
    action.stop();
  }
  t.diagnostic(JSON.stringify({poses,arcs:poses*paths.size,maxLengthErrorMM:drift}));
});

test('the dense shoulder feathers follow the 9 by 3 cage, retain their ruffle and use unit-scale normals',async()=>{
  const {bird,driver,animations,ruffle,mixer}=await fixture;
  const m=bird.getObjectByName('Folded_wing_|_overlapping_scapulars');
  const g=m.geometry,{skinIndex:id,skinWeight:w,normal:n}=g.attributes;
  const slot=m.morphTargetDictionary['Mantle follows wrist'];
  assert.equal(slot,1);
  const d=g.morphAttributes.normal[slot],joints=new Set(),vec=new Vector3(),base=new Vector3();
  for(let i=0;i<n.count;i++){
    let sum=0;
    for(let k=0;k<4;k++){sum+=w.getComponent(i,k);joints.add(m.skeleton.bones[id.getComponent(i,k)].name);}
    assert.ok(Math.abs(sum-1)<1e-6);
    vec.fromBufferAttribute(d,i);assert.ok(vec.length()<=2.0002);
    const l=vec.add(base.fromBufferAttribute(n,i)).length();
    assert(l<.0001||Math.abs(l-1)<.0002);
  }
  assert.ok(joints.size>=46);
  for(const key of joints)assert.match(key,/^Covert_mantle_/);
  ruffle(.44,1);assert(m.morphTargetInfluences[0]>.82);
  const clip=animations.find(c=>c.name==='Wingbeats in place');
  const action=mixer.clipAction(clip).play();action.time=driver.studyTime(.27);
  mixer.update(0);driver.update(action);
  assert(m.visible&&m.morphTargetInfluences[1]>.9);
  assert(m.morphTargetInfluences[0]>.82);
  action.stop();
  createWingFlex(bird,animations);
  assert.equal(g.morphAttributes.position.length,2);
  assert.equal(bird.getObjectByName('Primaries').morphTargetInfluences.length,6);
});
