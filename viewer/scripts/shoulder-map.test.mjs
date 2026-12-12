import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {supportsSeatTile,supportName} from './shoulder-map.mjs';
import {readRig} from '../quality/sunwing-lab/rig.mjs';
import {featherTract} from '../src/plumage-settings.js';
import {fitFlightVanes} from '../src/flight-vanes.js';

test('the wing support shortcut fails closed for an unknown rig',()=>{
  assert.equal(supportsSeatTile(Buffer.from('a new wing')),false);
});
test('the support mesh samples only the reserved neutral tile',async t=>{
  const raw=await readFile(new URL('../public/assets/robin.glb',import.meta.url));
  if(!supportsSeatTile(raw))return t.skip('This edition retains its full normal map');
  const data=JSON.parse(raw.subarray(20,20+raw.readUInt32LE(12)));
  const {scene}=await readRig();
  const sample=scene.getObjectByName('Folded_scapulars_|_lateral_registration');
  const shared=sample.material.normalMap;
  const surface=data.meshes.find(m=>m.name==='Folded scapulars | lateral registration');
  const texture=data.materials[surface.primitives[0].material].normalTexture.index;
  assert.equal(data.images[data.textures[texture].extensions.EXT_texture_webp.source].name,supportName);
  assert(!shared.flipY&&shared.channel===0);
  assert.deepEqual(shared.matrix.elements,[1,0,0,0,1,0,0,0,1]);
  const uv=sample.geometry.attributes.uv;
  assert.equal(uv.count,4050);
  for(let i=0;i<uv.count;i++){
    const u=uv.getX(i)*2016,v=uv.getY(i)*3696;
    assert(u>1906&&u<2014&&v>2&&v<334,'UV escaped the interior of SEAT_TILE');
  }
  assert(fitFlightVanes(scene));
  const others=[];
  scene.traverse(m=>{
    if(m===sample||!m.isSkinnedMesh||m.material.normalMap?.source!==shared.source)return;
    if(m.userData.supersededByRemiges){assert(!m.visible);return;}
    assert.equal(featherTract(m.name),'shoulder');
    others.push(m.name);
  });
  assert.equal(others.length,2);
});
