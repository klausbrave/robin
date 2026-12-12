import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {BufferAttribute,InterleavedBuffer,InterleavedBufferAttribute,Vector4} from 'three';
import {packMorphLayer,morphTransfer} from './morph-transfer.mjs';

const vec=values=>new BufferAttribute(new Float32Array(values),3);
test('both float morph layouts exactly match a Three.js layer with padding',()=>{
  const position=vec([0,.0024,-0,-.106,867,-166.287,1e-7,0,1.2]);
  for(const normal of [undefined,vec([.27,0,.94,0,1,0,0,0,-1])]){
    const attrs=normal?[position,normal]:[position];
    const src=new Vector4(),expected=new Float32Array(48);
    expected.fill(13,0,12);expected.fill(-6,40);
    const output=expected.slice();
    let j=12;
    for(let i=0;i<position.count;i++){
      for(const attr of attrs){
        src.fromBufferAttribute(attr,i);src.w=0;
        src.toArray(expected,j);j+=4;
      }
    }
    assert(packMorphLayer(output,12,position,normal));
    assert.deepEqual(output,expected);
  }
});
test('other types still go through the renderer',()=>{
  const expected=new Float32Array(8).fill(-4);
  const output=expected.slice(),p=vec([0,1,0]);
  for(const a of [new BufferAttribute(new Int16Array(3),3,true),
      new BufferAttribute(new Float32Array(4),4),new BufferAttribute(new Float32Array(3),3,true),
      new InterleavedBufferAttribute(new InterleavedBuffer(new Float32Array(4),4),3,0)]){
    assert.equal(packMorphLayer(output,0,p,a),false);
    assert.equal(packMorphLayer(output,0,a),false);
  }
  assert.equal(packMorphLayer(output,0,p,vec([0,1,0,1,0,0])),false);
  assert.deepEqual(output,expected);
});
test('the published fast path is specific to the pinned renderer implementation',async()=>{
  const id=fileURLToPath(import.meta.resolve('three')).replaceAll('\\','/');
  const js=await readFile(id,'utf8');
  const plugin=morphTransfer();
  assert(plugin.transform(js,id)?.code.includes('!hasMorphColors && (!hasMorphNormals || morphNormal) && packMorphLayer('));
  let called=false;
  const unexpected=js.replace('const morphTextures =','const morphTextures  =');
  assert.equal(plugin.transform.call({warn(){called=true;}},unexpected,id),null);
  assert(called);
  assert.equal(plugin.transform(js,'some-other-file.js'),null);
});
