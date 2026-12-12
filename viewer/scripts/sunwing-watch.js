import {MathUtils} from 'three';
import {lift, song, ruffle} from './sunwing-cut.js';
const {lerp,smootherstep:s}=MathUtils;

// At the magnification of the cornea, a fast look at the ground rotates
// the entire frame. Pick two longer watch bouts on either side of the song.
// The eye still anticipates the neck, then the lower body follows the head.
// The live specimen keeps its own unprompted scans, blinks and tail flicks.
export function watch(t){
  const start=s(t,.14,.305),follow=s(t,.215,.46);
  const first=1-s(t,song-.96,song-.09);
  const second=s(t,ruffle-.17,ruffle+.16)*(1-s(t,lift-.34,lift-.05));
  if(first+second===0)return;
  if(first>0){
    const seek=s(t,.101,.156),check=s(t,1.62,1.691);
    return {
      weight:first,yaw:lerp(-3.3,-.09,start),pitch:lerp(1,-2.34,start),
      roll:lerp(-.95,.005,start),load:lerp(.07,-.009,follow),balance:lerp(-.04,.032,follow),
      eyeYaw:-.41+3.46*seek-2.53*check,eyePitch:-.46-1.84*seek+.31*check,
      blink:0,tail:0,wing:0,
    };
  }
  const raise=s(t,ruffle+.58,ruffle+1.12);
  const depart=s(t,lift-.623,lift-.484);
  const scan=s(t,lift-.66,lift-.604);
  const align=s(t,lift-.535,lift-.33);
  return {
    weight:second,yaw:-.28-.98*raise-3.14*depart,pitch:-1.03-1.39*raise-.86*depart,
    roll:-.78*raise+1.67*depart,load:.051-.061*align,balance:-.01+.11*align,
    eyeYaw:-1.35+4.41*scan,eyePitch:2.42-2.62*scan,
    blink:0,tail:.15-.18*align,wing:0,
  };
}
