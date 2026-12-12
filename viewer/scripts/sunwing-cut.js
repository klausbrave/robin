// The camera, shutter, voice and movement use the same timeline. Screen time
// is in seconds, the movement clock runs in seconds of the original action.
import cues from './sunwing-cues.json' with {type:'json'};
import {clock} from './sunwing-rail.js';
export const {fps,duration,lift,approach,arrival,song,whistle,ruffle}=cues;
export const durationFrames=duration*fps;
export const rigTime=t=>t<=lift?t:lift+clock(t-lift);
export const focusRole=t=>t<.84?'body':t<2.69?'eye':t<6.08?'bill':t<8.41?'feathers':
  t<11.39?'shoulder':t<arrival-.45?'body':t<arrival+1.87?'foot':'body';
