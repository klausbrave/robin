import {MathUtils,Vector3} from 'three';
import {createSunwingLight} from './sunwing-light.js';
import {solarRig,keyDirection} from './solar-rig.js';
import {createSolarSky} from './solar-sky.js';

// One visibility field for both eyes and every orbit angle. The lower-cost
// viewer peels two moving vanes and an opaque stop into 832-pixel slices.
// In the manual study, orbiting changes the radiance but never the shadow.
export function createLiveSun(bird,scene,renderer,key,slab){
  const sun=createSunwingLight(bird,{size:832,layers:2,taps:4,slab});
  const sky=createSolarSky(scene,keyDirection);
  const aim=solarRig(scene,key);
  const light={strength:0,glint:0,direction:keyDirection,center:new Vector3(),canopy:1};
  const bounce=scene.getObjectByName('Canopy bounce');
  const fill=scene.getObjectByName('Woodland sky and ground');
  const axis=new Vector3(),saved={
    sky:fill.intensity,environment:scene.environmentIntensity,exposure:renderer.toneMappingExposure,
    position:bounce.position.clone(),target:bounce.target.position.clone(),
    colour:bounce.color.clone(),sun:key.color.clone(),
  };
  let changed=false,previous,phase,settled=false;
  // The habitat computes a fresh key position and intensity on each frame.
  // Restore the other fields before that pass, including on the first frame
  // back at the perch and before either bird enters the courtship scene.
  function restore(){
    if(!changed)return;
    key.color.copy(saved.sun);bounce.color.copy(saved.colour);
    bounce.position.copy(saved.position);bounce.target.position.copy(saved.target);
    scene.environmentIntensity=saved.environment;fill.intensity=saved.sky;
    renderer.toneMappingExposure=saved.exposure;
    changed=false;
  }
  function update(camera,actor,time,study,flying,held,bank){
    if(!flying&&!study){
      if(light.strength){
        light.strength=light.glint=0;
        sun.update(light,renderer);sky(light);
        previous=phase=undefined;
      }
      return;
    }
    saved.sky=fill.intensity;saved.environment=scene.environmentIntensity;
    saved.sun.copy(key.color);
    light.center.copy(actor.position);light.center.y+=.059;
    const alignment=axis.subVectors(light.center,camera.position).normalize().dot(keyDirection);
    const back=study?.sun;
    const glint=MathUtils.smootherstep(alignment,.69,.986);
    const fan=bank?.light??0;
    light.glint=bank?.composing?fan:glint*(back?1:study?.18:.72);
    light.strength=back?1:study?.70:.74+.26*fan;
    light.beam=back?2.10:1.08+Math.max(glint*.48,fan*1.06);
    light.time=study?study.phase*.068:time;
    aim(light);sky(light);changed=true;
    renderer.toneMappingExposure=saved.exposure-.20*light.glint;
    const frozen=study||held;
    const stamp=study?study.phase:time;
    const reuse=frozen&&previous===frozen&&phase===stamp;
    // Allow one subsequent draw after a seek for Three's bone palettes and
    // changing detail buffers to settle, then reuse the light-space field.
    sun.update(light,reuse&&settled?null:renderer);
    settled=!!reuse;
    previous=frozen;phase=stamp;
  }
  return {restore,update,
    // Held poses reuse the previous shadow textures until the rig moves.
    // The new graphics context has no copy of the previous field.
    invalidate(){previous=phase=undefined;settled=false;},
    get glint(){return light.glint;},dispose(){restore();sun.dispose();},
    get stats(){return {...sun.field.stats,glint:light.glint,strength:light.strength,table:!!slab};}};
}
