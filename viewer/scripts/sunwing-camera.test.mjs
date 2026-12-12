import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {rigTime,focusRole} from './sunwing-cut.js';
import {cameraRail} from './sunwing-rail.js';
import {watch} from './sunwing-watch.js';
import {portraitPath,touchdown} from './sunwing-portrait.js';
import cues from './sunwing-cues.json' with {type:'json'};

const {fps,duration,approach,arrival,lift}=cues;
const count=fps*duration;
const v=(x,y,z)=>new Vector3(x,y,z).multiplyScalar(.001);
const foot=(side)=>({getWorldPosition:out=>out.copy(v(2,0,7*side))});
function sample(t){
  const rail=cameraRail(t-lift),pos=new Vector3(),target=v(rail.x,59+rail.y,rail.z);
  const arg={target,bill:v(-36,77,0),eye:v(-22,79,12),pos,rail,feet:{L:foot(1),R:foot(-1)}};
  const p=t<lift?portraitPath(t,arg):t>=approach?touchdown(t,arg):null;
  return {target,rail,p};
}

test('a single bank sustains strong light before the midpoint of the flight',()=>{
  const light=[];
  for(let i=0;i<count;i++){
    const t=i/fps;
    const x=cameraRail(t-lift).glint;
    assert(x>=0&&x<=1);
    if(x>0)light.push(i);
    if(t<cues.sunrise||t>=cues.sunset)assert.equal(x,0);
  }
  assert.equal(light.length,light.at(-1)-light[0]+1);
  assert(light.filter(i=>cameraRail(i/fps-lift).glint>.99).length>=96);
  assert(light.at(-1)/fps<(lift+arrival)*.5);
  assert.equal(cameraRail(cues.fan-lift).glint,1);
});

test('the clock advances even during the slowest exposure',()=>{
  let prev=-Infinity;
  for(let i=0;i<=count*55;i++){
    const now=rigTime(i/(fps*55));
    assert(Number.isFinite(now)&&now>prev);
    prev=now;
  }
  assert(Math.abs(rigTime(arrival)-lift-5.5356370876)<1e-8);
  assert.equal(focusRole(arrival),'foot');
  assert.equal(focusRole(duration),'body');
});

test('one close arc, with no pullback between the iris and the mandibles',()=>{
  let last=0;
  for(let i=158;i<=292;i++){
    const {p}=sample(i/fps);
    assert(p.dist>=last&&p.dist<.0211);
    assert(p.focus>.004&&Number.isFinite(p.focus));
    assert(Math.abs(p.arm.length()-1)<1e-9);
    last=p.dist;
  }
  assert(watch(2).weight>.99&&watch(11.3).weight>.99);
  for(const t of [cues.song,lift,arrival,29])assert.equal(watch(t),undefined);
  const {p}=sample(duration);
  assert(p.dist>=.195);
});

test('the lens is continuous entering and leaving the actual flight path',()=>{
  for(const t of [lift,approach]){
    const outside=sample(t+(t===lift?-1:1)*1e-7);
    const {rail,target}=sample(t);
    assert(outside.target.distanceTo(target)<.000001);
    assert(Math.abs(outside.p.dist-rail.dist)<1e-6);
  }
  for(let i=0;i<count;i++){
    const {p}=sample(i/fps);
    if(p)assert(p.dist>0&&p.focus>.003&&p.aperture>=0&&Number.isFinite(p.power));
  }
});
