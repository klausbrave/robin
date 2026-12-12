import {test} from 'node:test';
import assert from 'node:assert/strict';
import {wingEnvelope} from '../src/flight-sound.js';

test('wing foley wraps continuously and rests during a glide and on the rail',()=>{
  for(const key of ['air','tips','pan'])
    assert(Math.abs(wingEnvelope(0,1,0,0)[key]-wingEnvelope(1,1,0,0)[key])<1e-12);
  for(let i=0;i<120;i++){
    const t=i/120;
    for(const e of [wingEnvelope(t,0,0,1),wingEnvelope(t,1,1,-1)])
      assert(e.air===0 && e.tips===0);
    const left=wingEnvelope(t,1,0,-.3),right=wingEnvelope(t,1,0,.3);
    assert(left.pan===-right.pan && left.air===right.air && left.tips===right.tips);
  }
  assert(wingEnvelope(.215,1,0,0).air>wingEnvelope(.71,1,0,0).air);
  assert(wingEnvelope(.71,1,0,0).tips>wingEnvelope(.215,1,0,0).tips);
});
