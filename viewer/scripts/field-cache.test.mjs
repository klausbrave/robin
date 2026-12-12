// Execute the same self-contained function embedded before the viewer bundle.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';
import {preloadRig,storageKey,hashMatches} from '../src/field-cache.js';
import {createHash} from 'node:crypto';

const base='https://example.test/';
const a='rig-aaaaaaaaaaaaaaaaaaaaaaaa.bin',b='rig-bbbbbbbbbbbbbbbbbbbbbbbb.bin';
function start(caches){
  const tag={},sent=[];
  runInNewContext('('+preloadRig.toString()+')([a,b],key,["daylight.bin"])',{
    a,b,key:storageKey,document:{currentScript:tag,baseURI:base},
    caches,crypto:globalThis.crypto,setTimeout,clearTimeout,URL,
    async fetch(url){
      const file=url.split('/').pop();
      sent.push(file);
      return new Response(file);
    }
  });
  return {sent,tag,read:name=>tag.rigs.get(base+'assets/'+name)};
}

test('a first visit can start all transfers before writable storage opens',async()=>{
  let opened=0;
  const page=start({async has(){return false;},open(){opened++;return new Promise(()=>{});}});
  assert.equal(await (await page.read(a)).response.text(),a);
  assert.equal(await (await page.read(b)).response.text(),b);
  assert.equal(opened,0);
  assert.deepEqual(page.sent,['daylight.bin',a,b]);
});
test('a slow entry leaves the other downloads independent of cache enumeration',async()=>{
  let resume,lists=0;
  const cache={
    keys(){lists++;return new Promise(()=>{});},
    match(url){
      if(url.endsWith(a))return new Promise(done=>{resume=done;});
      return undefined;
    }
  };
  const page=start({async has(){return true;},async open(){return cache;}});
  assert.equal(await (await page.read(b)).response.text(),b);
  assert.equal(lists,0);
  resume(new Response('saved'));
  assert.equal(await (await page.read(a)).hit.text(),'saved');
  assert.deepEqual(page.sent,['daylight.bin',b]);
});
test('blocked storage uses the ordinary transfer once per file',async()=>{
  const page=start({has(){throw new DOMException('Denied','SecurityError');}});
  const files=await Promise.all([page.read(a),page.read(b)]);
  assert(files.every(f=>f.response.ok));
  assert.deepEqual(page.sent,['daylight.bin',a,b]);
});
test('the filename must match the original content even on a cache hit',async()=>{
  const bytes=Buffer.from('wing');
  const digest=createHash('sha256').update(bytes).digest('hex').slice(0,24);
  for(const file of ['rig-'+digest+'.bin','detail-'+digest+'.webp']){
    assert(await hashMatches(file,bytes));
    assert(!await hashMatches(file,Buffer.from('wing!')));
  }
});
