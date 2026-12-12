import {fetchLight,lightBytes} from './light-payload.js';
import {Data3DTexture,LinearFilter,RGBAFormat,UnsignedByteType} from 'three';
import {projectedLight} from './canopy-light.js';

// The two grids have identical dimensions, with X selecting the grid and Z
// selecting one of six cosine-weighted hemispheres. No trilinear tap may
// cross a slab boundary. See scripts/woodland-{bed,transport,pack}.
export const volume=[40,22,28];
let download;
export function daylightTexture(bytes){
  const [w,h,d]=volume;
  if(bytes.byteLength!==w*h*d*6*2*4)throw Error('Incomplete woodland light field');
  const t=new Data3DTexture(new Uint8Array(bytes),2*w,h,d*6);
  t.name='Woodland · six directions, clearing and twig';
  t.magFilter=t.minFilter=LinearFilter;
  t.generateMipmaps=false;t.format=RGBAFormat;t.type=UnsignedByteType;
  t.needsUpdate=true;
  return t;
}
export async function daylight(){
  const url=new URL('./woodland.bin',import.meta.url);
  download??=fetchLight(url).then(r=>{
    if(!r.ok)throw Error('Missing woodland light field');
    return lightBytes(r);
  }).catch(err=>{download=undefined;throw err;});
  return daylightTexture(await download);
}

export const sampleField=/*glsl*/`
uniform highp sampler3D woodland;
uniform float wdStrength,wdShadow,wdSun;
vec4 wdLobe(vec3 uv,float face) {
  vec4 s=texture(woodland,uv+vec3(0.,0.,face/6.));
  return vec4(1.25*s.rgb*s.rgb,s.a);
}
vec4 wdCube(vec3 p,vec3 n,float close) {
  vec3 w=clamp(p,0.,1.)*vec3(39.,21.,27.)+vec3(.5+40.*close,.5,.5);
  w/=vec3(80.,22.,168.);
  vec3 front=step(n,vec3(0.)),k=n*n;
  return k.x*wdLobe(w,front.x)+k.y*wdLobe(w,2.+front.y)+k.z*wdLobe(w,4.+front.z);
}
vec4 wdSample(vec3 position,vec3 normalW) {
  vec3 nearUV=(position-vec3(-.108,-.028,-.100))/vec3(.266,.168,.294);
  vec3 farUV=(position-vec3(-5.,-.36,-3.1))/vec3(9.6,1.90,3.85);
  vec3 dist=abs(nearUV-.5)*2.;
  float blend=smoothstep(.70,.996,max(dist.x,max(dist.y,dist.z)));
  if(blend<=0.)return wdCube(nearUV,normalW,1.);
  if(blend>=1.)return wdCube(farUV,normalW,0.);
  return mix(wdCube(nearUV,normalW,1.),wdCube(farUV,normalW,0.),blend);
}
`;
const diffuse=/*glsl*/`
  vec3 wdPosition=cameraPosition-vViewPosition*mat3(viewMatrix);
  vec3 wdNormal=normalize(mix(nonPerturbedNormal,normal,.72)*mat3(viewMatrix));
  vec4 wdIrradiance=wdSample(wdPosition,wdNormal);
  // Replace a share of the original sky fill, retaining the existing
  // reflection and the direct shadows of all posed geometry separately.
  vec3 wdDiffuse=wdIrradiance.rgb*material.diffuseColor*vec3(1.38,1.31,1.24);
  reflectedLight.indirectDiffuse=mix(reflectedLight.indirectDiffuse,wdDiffuse*wdShadow,wdStrength);
  float wdGate=wdIrradiance.a;
  #ifdef REGISTERED_CANOPY
    wdGate=mix(wdGate,treeGap(wdPosition,1.26),.68*groveValid);
  #endif
  float wdOpening=.51+.61*wdGate;
  reflectedLight.directDiffuse*=mix(1.,wdOpening,wdStrength*wdSun);
  reflectedLight.directSpecular*=mix(1.,wdOpening,.73*wdStrength*wdSun);
`;
export function fitDaylight(bird,rail,texture,weight=.74,cover){
  if(!texture)return;
  const canopy=cover?'#define REGISTERED_CANOPY\n'+projectedLight:'';
  const uniforms={...cover,woodland:{value:texture},wdStrength:{value:weight},wdShadow:{value:1},wdSun:{value:.78}};
  const updated=new Set();
  function install(mesh){
    if(!mesh.isMesh)return;
    for(const m of [mesh.material].flat()){
      if(!m?.isMeshStandardMaterial||updated.has(m))continue;
      updated.add(m);
      const prior=m.onBeforeCompile.bind(m),key=m.customProgramCacheKey();
      m.customProgramCacheKey=()=>key+'-woodland-3-'+Number(!!cover);
      m.onBeforeCompile=(shader,r)=>{
        prior(shader,r);
        if(!shader.fragmentShader.includes('#include <aomap_fragment>'))return;
        Object.assign(shader.uniforms,uniforms);
        shader.fragmentShader=canopy+sampleField+shader.fragmentShader
          .replace('#include <aomap_fragment>',diffuse+'\n#include <aomap_fragment>')
          .replace('float swGap = swSunWindow(swPoint);',
            'float swGap=mix(swSunWindow(swPoint),wdGate,wdStrength*.95);');
      };
      m.needsUpdate=true;
    }
  }
  bird.traverse(install);rail?.traverse(install);
  return {
    update(glint,study){
      uniforms.wdShadow.value=1.-.77*glint;
      uniforms.wdSun.value=study?.43:.78;
    },
    count:updated.size,dispose(){texture.dispose();updated.clear();},
  };
}
