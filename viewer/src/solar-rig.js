import {MathUtils,Vector3} from 'three';
const {lerp}=MathUtils;

// One distant sun for the shadow map, moving feathers and sky aperture.
// The short-range study lamp becomes soft fill as the camera leaves the face.
export const sunRay=(a,b)=>new Vector3(-Math.sin(a)*Math.cos(b)-.032,-Math.sin(b)+.048,-Math.cos(a)*Math.cos(b)+.005).normalize();
export const keyDirection=sunRay(.417,-.922);
export function solarRig(scene,key){
  const sky=scene.getObjectByName('Woodland sky and ground');
  const bounce=scene.getObjectByName('Canopy bounce');
  const inspect=scene.getObjectByName('Inspection light');
  const direction=new Vector3(),fillDirection=new Vector3();
  if(!bounce.target.parent)scene.add(bounce.target);
  return function setSun(light){
    const g=light.glint;
    if(light.reach){
      // The production camera moves continuously. Do not switch the key
      // when a named close study changes from bill to breast or shoulder.
      const tight=1-MathUtils.smootherstep(light.reach,.027,.145);
      const wide=MathUtils.smootherstep(light.reach,.14,.35);
      const half=.15-.109*tight+.014*wide;
      const shadow=key.shadow.camera;
      Object.assign(shadow,{left:-half,right:half,bottom:-half,top:half,near:.17,far:.61});
      shadow.updateProjectionMatrix();
      key.shadow.normalBias=lerp(.000092,.000036,tight);
      key.shadow.bias=lerp(-.00018,-.000077,tight);
      key.target.position.copy(light.center).lerp(light.target,tight);
      key.position.copy(key.target.position).addScaledVector(light.direction,.39);
      key.color.set(0xffe4b5);
      bounce.target.position.copy(key.target.position);
      fillDirection.subVectors(light.eye,light.target).normalize();
      fillDirection.set(fillDirection.x+.8*fillDirection.z,.54+.32*fillDirection.y,
        fillDirection.z-.8*fillDirection.x).normalize();
      direction.set(-.74,.93,.54).normalize();
      direction.lerp(fillDirection,tight*.62).normalize();
      bounce.position.copy(key.target.position).addScaledVector(direction,.52);
      bounce.color.set(0xfff4e6);
      bounce.intensity=lerp(key.intensity*1.04,.23,g);
      key.intensity=lerp(2.93-.67*tight,3.28,g)*light.canopy;
      sky.intensity=lerp(.86+.10*tight,.19,g);
      scene.environmentIntensity=lerp(.65-.06*tight,.16,g);
      inspect.intensity=0;
      return;
    }
    const close=key.shadow.camera.far<.6;
    // Habitat has set the focal point, current study angle, and illumination.
    direction.subVectors(key.position,key.target.position);
    const power=key.intensity;
    bounce.target.position.copy(key.target.position);
    bounce.position.copy(key.position);
    bounce.intensity=lerp(power*1.08,.2,g);
    bounce.color.set(close?0xfff1e5:0xfff4e2);
    sky.intensity=lerp(close?.96:.86,.19,g);
    scene.environmentIntensity=lerp(close?.59:.65,.16,g);
    key.position.copy(key.target.position).addScaledVector(light.direction,direction.length());
    key.intensity=lerp(close?1.82:2.88,3.2,g)*light.canopy;
    key.color.set(0xffe4b5);
    inspect.intensity*=1-g;
  };
}
