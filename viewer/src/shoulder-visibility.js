import {fetchLight,lightBytes} from './light-payload.js';
import {Uint8BufferAttribute} from 'three';

const counts=[['scapulars',65564],['coverts',82734]];
let request;
export async function shoulderVisibility(){
  request??=fetchLight(new URL('./shoulder-visibility.bin',import.meta.url)).then(async r=>{
    if(!r.ok)throw Error('Cannot load the shoulder study');
    const q=new Uint8Array(await lightBytes(r));
    if(q.length!==(counts[0][1]+counts[1][1])*4)throw Error('Missing shoulder samples');
    return q;
  }).catch(error=>{request=undefined;throw error;});
  return request;
}
export function registerShoulderVisibility(model,data){
  if(!data)return;
  let offset=0;
  for(const [part,n] of counts){
    const m=model.getObjectByName('Folded_wing_|_overlapping_'+part);
    if(m?.geometry?.attributes.position.count===n){
      m.geometry.setAttribute('shoulderVisibility',new Uint8BufferAttribute(data.subarray(offset,offset+4*n),4,true));
    }
    offset+=n*4;
  }
}
// Closed pose and loft are two different deformations. The baked term
// falls away on deployment when the live solar passes see the true stack.
export function shoulderExposure(shader,opened,filament=false){
  shader.vertexShader=`attribute vec4 shoulderVisibility; varying float vShoulderSky;\n`+shader.vertexShader
    .replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float wh=clamp(morphTargetInfluences[0],0.,1.);
      float windowSky=mix(shoulderVisibility.x,shoulderVisibility.y,smoothstep(0.,.16,wh));
      windowSky=mix(windowSky,shoulderVisibility.z,smoothstep(.16,.56,wh));
      windowSky=mix(windowSky,shoulderVisibility.w,smoothstep(.56,1.,wh));
      vShoulderSky=mix(windowSky,1.,smoothstep(.03,.69,${opened>=0?'morphTargetInfluences['+opened+']':'0.'}));`);
  shader.fragmentShader='varying float vShoulderSky;\n'+shader.fragmentShader
    .replace('#include <opaque_fragment>',`
      float lightAccess=clamp(vShoulderSky,0.,1.);
      vec3 coolShade=mix(vec3(.30,.245,.20),vec3(1.065,1.055,1.039),pow(lightAccess,1.28));
      // Translucent, separated tips transmit part of the local sky.
      outgoingLight*=mix(coolShade,vec3(1.),${filament?'.18':'.44*exposed*smoothstep(.80,.975,t)'});
      #include <opaque_fragment>`);
}
