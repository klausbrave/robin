import test from 'node:test';
import assert from 'node:assert/strict';
import { primeHabitatTexture } from '../src/scene-environment.js';

function probe(){
  const writes=[];
  const state={lost:false,closed:false};
  const renderer={
    info:{render:{frame:0}},
    getContext:()=>({isContextLost:()=>state.lost}),
    initTexture:t=>writes.push(t),
  };
  const start=image=>{
    const texture={image};
    return {texture,ready:primeHabitatTexture(renderer,texture,()=>state.closed)};
  };
  return {renderer,writes,state,start};
}

test('prepare the original image once after decoding and reuse its sampler',async()=>{
  const {start,writes}=probe();
  let done;
  const {texture,ready}=start({decode:()=>new Promise(finish=>{done=finish;})});
  assert.equal(writes.length,0);
  done();
  await ready;
  assert.equal(writes.length,1);
  assert.equal(writes[0],texture);
});

test('a cancelled preparation never tries to use a closed or lost graphics context',async()=>{
  for(const reason of ['closed','lost','started']){
    const {state,renderer,start,writes}=probe();
    let done;
    const {ready}=start({decode:()=>new Promise(finish=>{done=finish;})});
    if(reason==='started')renderer.info.render.frame++;
    else state[reason]=true;
    done();await ready;
    assert.equal(writes.length,0);
  }
});

test('a rejected decode leaves delivery to the first draw, while HDR data needs no decoder',async()=>{
  const {start,writes}=probe();
  await start({decode:()=>Promise.reject(new Error('cancelled'))}).ready;
  assert.equal(writes.length,0);
  const source=start({data:new Uint16Array(4)});
  await source.ready;
  assert.deepEqual(writes,[source.texture]);
});
