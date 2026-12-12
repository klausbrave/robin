import {gzipSync,gunzipSync} from 'node:zlib';
import {readdir,readFile,writeFile} from 'node:fs/promises';
import {join,basename} from 'node:path';
import {strict as assert} from 'node:assert';
import {unpackLight} from '../src/light-payload.js';

export const layouts=new Map([
  ['plumage-visibility.bin','d8'],['shoulder-visibility.bin','d4'],
  ['solar-response.bin','p8'],['woodland.bin','d4']
]);

export function assetName(info){
  const code=layouts.get(basename(info.names?.[0]||info.name||''));
  return 'assets/'+(code?'light-'+code+'-':'')+'[name]-[hash][extname]';
}

export function packLight(raw,code){
  const stride=+code[1],planar=code[0]==='p';
  assert(raw.length>0&&raw.length%stride===0);
  const delta=Buffer.allocUnsafe(raw.length);
  if(planar){
    let j=0;
    for(let col=0;col<stride;col++)for(let i=col;i<raw.length;i+=stride)
      delta[j++]=raw[i]-(i<stride?0:raw[i-stride]);
  }else{
    delta.set(raw.subarray(0,stride));
    for(let i=stride;i<raw.length;i++)delta[i]=raw[i]-raw[i-stride];
  }
  const packed=gzipSync(delta,{level:7});
  assert(Buffer.from(unpackLight(gunzipSync(packed),stride,planar)).equals(raw),'A light sample changed');
  return packed;
}

export async function packLights(dir){
  const files=(await readdir(dir)).filter(f=>f.startsWith('light-')&&f.endsWith('.bin'));
  let before=0,after=0;
  for(const [name,code] of layouts){
    const matches=files.filter(f=>f.startsWith('light-'+code+'-'+name.slice(0,-4)+'-'));
    assert.equal(matches.length,1,'No unique lighting table for '+name);
    const path=join(dir,matches[0]);
    const raw=await readFile(path),small=packLight(raw,code);
    assert(small.length<raw.length);
    await writeFile(path,small);
    before+=raw.length;after+=small.length;
  }
  console.log('Bit-exact lighting',before,'to',after,'bytes');
  return {before,after};
}
