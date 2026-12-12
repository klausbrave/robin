import test from 'node:test';
import assert from 'node:assert/strict';
import {createRecordedTrack} from '../src/recorded-track.js';
import {createVoicePlayback} from '../src/voice-playback.js';

function desk(t) {
  const events=[], downloads=[], gains=[];
  const context={
    state:'suspended',currentTime:12,
    resume(){events.push('resume');this.state='running';},
    createGain(){return {connect(){},disconnect(){},gain:{setTargetAtTime(v){gains.push(v);}}};},
    createBufferSource(){
      return {connect(){},disconnect(){},start(_,start){events.push({start,source:this});},stop(){this.stopped=true;}};
    },
    async decodeAudioData(bytes){return {duration:4.2,bytes};},
  };
  t.mock.method(globalThis,'fetch',(url,{signal})=>{
    const wait=Promise.withResolvers();
    const ok=(n=1)=>wait.resolve({ok:true,arrayBuffer:async()=>Uint8Array.of(n)});
    const fail=()=>wait.resolve({ok:false,status:502});
    downloads.push({url,signal,ok,fail});
    return wait.promise;
  });
  const track=createRecordedTrack('sample',4.2,()=>context);
  t.after(()=>track.dispose());
  return {track,events,downloads,gains,context};
}

test('scrubbing is silent and offline until a request to play',async t=>{
  const {track,downloads,events,gains,context}=desk(t);
  track.currentTime=2.52;
  assert.equal(downloads.length,0);
  const playing=track.play();
  assert.deepEqual(events,['resume']);
  assert.equal(track.currentTime,2.52);
  downloads[0].ok();
  assert.equal(await playing,true);
  assert.equal(events[1].start,2.52);
  context.currentTime+=.32;
  assert(Math.abs(track.currentTime-2.84)<1e-6);
  const ended=events[1].source.onended;
  track.currentTime=.48;
  assert.equal(events[1].source.stopped,true);
  ended();
  assert.equal(track.playing,true);
  assert.equal(events[2].start,.48);
  track.muted=true;
  track.volume=.6;
  track.muted=false;
  assert.deepEqual(gains,[0,0,.6]);
  track.pause();
  const held=track.currentTime;
  context.currentTime+=10;
  assert.equal(track.currentTime,held);
  await track.play();
  assert.equal(downloads.length,1);
  events.at(-1).source.onended();
  assert.equal(track.ended,true);
  await track.play();
  assert.equal(events.at(-1).start,0);
});

test('a pause or a new recording wins if earlier downloads complete late',async t=>{
  const {track,downloads,events}=desk(t);
  const old=track.play();
  track.pause();
  downloads[0].ok();
  assert.equal(await old,false);
  assert.equal(track.playing,false);
  track.select('next',3);
  const pending=track.play();
  track.select('last',1.5);
  assert(downloads[1].signal.aborted);
  const last=track.play();
  track.currentTime=.65;
  downloads[2].ok(3);
  assert.equal(await last,true);
  downloads[1].ok(2);
  assert.equal(await pending,false);
  assert.equal(events.at(-1).source.buffer.bytes[0],3);
  assert.equal(events.at(-1).start,.65);
  assert.equal(events.length,2);
});

test('a network error allows a retry from the selected time',async t=>{
  const {track,downloads,events}=desk(t);
  track.currentTime=1.37;
  const first=track.play();
  downloads[0].fail();
  await assert.rejects(first,/502/);
  assert(track.paused);
  const retry=track.play();
  downloads[1].ok();
  assert(await retry);
  assert.equal(events.at(-1).start,1.37);
});

test('the posed bill and the playing bill share the same audio samples',async t=>{
  const {track,downloads,context}=desk(t);
  const rec={id:'sample',duration:4.2,file:'song.wav'};
  const log=[];
  const voice=createVoicePlayback(track,'https://example.org/',x=>log.push(x.phase));
  t.after(()=>voice.stop());
  voice.useBank({tracks:{sample:{samples:[0,0,0,0,100,50,25,10]}},rate:1,scale:100});
  voice.seek(rec,.5);
  assert.equal(voice.sample().jaw,.5);
  const waiting=voice.toggle(rec);
  downloads[0].ok();
  await waiting;
  assert.equal(voice.sample().jaw,.5);
  context.currentTime+=.25;
  assert.equal(voice.sample().jaw,.75);
  voice.stop();
  assert.equal(voice.sample(),null);
  assert.equal(log.at(-1),'stopped');
});
