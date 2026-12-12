import test from 'node:test';
import assert from 'node:assert/strict';
import {Mesh, MeshStandardMaterial, BufferGeometry} from 'three';
import {grips, gripDistance, nextHop, returnDistance, shapePerch} from '../src/willow.js';
import {addBarkGrowth} from '../src/bark-growth.js';
import {SUNWING, createPlumageSettings} from '../src/plumage-settings.js';

test('three short hops reach the far grip and turns stay on the willow',()=>{
  let x=0,d=1;
  for(let i=0;i<60;i++){
    const h=nextHop(x,d);d=h.direction;x+=h.travel;
    assert.equal(x,grips[3-Math.abs((i+1)%6-3)]);
    assert(Math.abs(Math.abs(h.travel)-.035)<1e-8);
    const y=x+returnDistance(x);
    assert(gripDistance(y)<1e-8);
    assert(Math.abs(y-x)>.069);
  }
});

test('the four contact patches are clear of lichen and within 30 microns of the grip cylinder',()=>{
  const rail=new Mesh(new BufferGeometry(),[new MeshStandardMaterial()]);
  shapePerch(rail,{interactive:true});
  const g=rail.geometry.attributes.position;
  let count=0;
  for(let i=0;i<g.count;i++){
    const x=g.getX(i);
    if(gripDistance(x)>.0139)continue;
    assert(Math.abs(Math.hypot(g.getY(i)+.01,g.getZ(i))-.010)<.000030);
    count++;
  }
  assert(count>10000);
  const moss=addBarkGrowth(rail).geometry.attributes.position;
  assert(moss.count>5000);
  for(let i=0;i<moss.count;i++)assert(gripDistance(moss.getX(i))>.013);
});

test('changing an interactive tract leaves film settings untouched',()=>{
  const scene=createPlumageSettings(SUNWING),film=createPlumageSettings(SUNWING);
  assert.deepEqual(scene.tracts,film.tracts);
  scene.tracts.crown.loft=70;
  assert.equal(film.tracts.crown.loft,122);
  assert.equal(SUNWING.belly.density,138);
  assert.equal(SUNWING.shoulder.separation,51);
});

import {clock,cameraRail} from './sunwing-rail.js';
import {makeBank,screenTime} from '../src/live-bank.js';

test('the interactive follow camera traverses the whole bank once across frame rates',()=>{
  for(const fps of [15,24,60,120]){
    const guide=makeBank(),dt=1/fps;
    let inSun=false,beams=0,illuminated=0;
    for(let k=1;k<=15*fps;k++){
      const delta=guide.step(dt);
      assert(delta>0);
      guide.advance(delta);
      assert(Math.abs(guide.display-k*dt)<.0001);
      const lit=cameraRail(guide.display).glint>.05;
      if(lit&&!inSun)beams++;
      if(lit)illuminated+=dt;
      if(guide.display>6)assert(!lit);
      inSun=lit;
    }
    assert.equal(beams,1);
    assert(illuminated>3&&illuminated<4);
  }
});

test('scrubbing through the bank, hold and return preserves the displayed pose',()=>{
  for(let i=0;i<=1500;i++){
    const t=i/100;
    assert(Math.abs(screenTime(clock(t))-t)<1e-7);
    const bank=makeBank();
    bank.advance(clock(t));
    const during=bank.step(0);
    assert(during<1e-7);
    bank.advance(1/120);
    assert(Math.abs(clock(bank.display)-clock(t)-1/120)<1e-7);
  }
});
