import {createMacroFeathers} from './macro-feathers.js';
import {createMacroFeet} from './macro-feet.js';

export function createMacroDetail(model,settings,renderer){
  const feathers=createMacroFeathers(model,settings,renderer),feet=createMacroFeet(model);
  const result={
    update(camera,target,dt=1/60,pick=null){
      const distance=camera.position.distanceTo(target);
      feathers.update(camera,target,distance,dt,pick);
      feet.update(target,distance,dt);
    },
    groomChanged:feathers.groomChanged,
    setClay(show){feathers.setClay(show);feet.setClay(show);},
    inspect(){return {feathers:feathers.stats(),feet:feet.stats()};},
    dispose(){feathers.dispose();feet.dispose();},
  };
  return result;
}
