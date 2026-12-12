import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {packLight,layouts} from './pack-light.mjs';
import {lightBytes,unpackLight} from '../src/light-payload.js';

for(const [file,code] of layouts){
  test(file+' survives network packing with every byte unchanged',async()=>{
    const original=await readFile(new URL('../src/'+file,import.meta.url));
    const compressed=packLight(original,code);
    assert.ok(compressed.length<original.length*.8);
    const url='https://example.org/assets/light-'+code+'-'+file;
    const response=new Response(compressed);
    Object.defineProperty(response,'url',{value:url});
    assert(Buffer.from(await lightBytes(response)).equals(original));
    // A body without a stream exercises the small JS inflater path.
    const legacy={url,arrayBuffer:()=>compressed.buffer.slice(compressed.byteOffset,compressed.byteOffset+compressed.length)};
    assert(Buffer.from(await lightBytes(legacy)).equals(original));
    const raw=new Response(original);
    assert(Buffer.from(await lightBytes(raw)).equals(original));
  });
}
test('refuse an incomplete interleaved sample',()=>{
  assert.throws(()=>unpackLight(new Uint8Array(31),8,true),/Incomplete/);
  assert.throws(()=>unpackLight(new Uint8Array(0),4,false),/Incomplete/);
});
