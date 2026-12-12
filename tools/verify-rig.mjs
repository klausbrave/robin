// Compare an independently exported GLB with the reference in the checkout.
// Run before replacing the original. Exact packages return immediately.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {MeshoptDecoder} from 'meshoptimizer';

const target=process.argv[2]||'output/rebuilt/robin.glb';
const reference=await readFile(new URL('../viewer/public/assets/robin.glb',import.meta.url));
const candidate=await readFile(target);
const digest=buf=>createHash('sha256').update(buf).digest('hex');
console.log('Reference', digest(reference));
console.log('Candidate', digest(candidate));
if(reference.equals(candidate)){
  console.log('Byte-identical GLB.');
}else{
  // Rig, animation channels, extensions, textures, names and offsets all
  // have to match before allowing any numerical tolerance in a tangent.
  function manifest(bytes){
    assert.equal(bytes.toString('ascii',0,4),'glTF');
    assert.equal(bytes.readUInt32LE(8),bytes.length);
    return JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  }
  const json=manifest(reference);
  assert.ok(JSON.stringify(json)===JSON.stringify(manifest(candidate)),'Different glTF manifests. Review structure before replacing the rig.');
  await MeshoptDecoder.ready;
  const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
  const [a,b]=await Promise.all([reference,candidate].map(async bytes=>(await io.readBinary(bytes)).getRoot()));
  const tangents=new Set(a.listMeshes().flatMap(m=>m.listPrimitives().map(p=>p.getAttribute('TANGENT'))));
  let changed=0,largest=0;
  const other=b.listAccessors();
  assert.equal(a.listAccessors().length,other.length);
  a.listAccessors().forEach((acc,index)=>{
    const x=acc.getArray(),y=other[index].getArray();
    assert.equal(x.constructor,y.constructor);
    assert.equal(x.length,y.length);
    if(Buffer.from(x.buffer,x.byteOffset,x.byteLength).equals(Buffer.from(y.buffer,y.byteOffset,y.byteLength)))return;
    assert.ok(tangents.has(acc)&&x instanceof Int16Array&&acc.getNormalized(),'Non-tangent change at accessor '+index);
    for(let i=0;i<x.length;i++){
      if(x[i]===y[i])continue;
      assert.notEqual(i%4,3,'Tangent handedness differs');
      const delta=Math.abs(x[i]-y[i]);
      assert.ok(delta<=4,'Unexpected tangent delta '+delta+' at '+index+'/'+i);
      largest=Math.max(largest,delta);
      changed++;
    }
  });
  for(const [i,t] of a.listTextures().entries()){
    assert.ok(Buffer.from(t.getImage()).equals(b.listTextures()[i].getImage()),'Texture mismatch '+i);
  }
  console.log(a.listAccessors().length,'decoded accessors and',a.listTextures().length,'textures checked.');
  console.log('Tangent components changed',changed,'maximum difference',largest+'/32767');
  console.log('Decoded comparison passed. Binary packages differ.');
}
