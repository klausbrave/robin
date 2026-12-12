import {fetchLight,lightBytes} from './light-payload.js';
import {Data3DTexture, HalfFloatType, LinearFilter, RGBAFormat} from 'three';

const width=20, height=36, directions=14;
let response;
export function fromSolarBytes(bytes){
  const size=width*height*directions*directions*8;
  if(bytes.byteLength!==size)throw Error('Unexpected size for the solar response');
  const t=new Data3DTexture(new Uint16Array(bytes),width,height,directions*directions);
  t.name='Directional scattering · porous keratin';
  t.format=RGBAFormat;
  t.type=HalfFloatType;
  t.minFilter=t.magFilter=LinearFilter;
  t.generateMipmaps=false;
  t.needsUpdate=true;
  return t;
}
export async function solarTable(){
  // Cache only immutable bytes. Each renderer owns a separately disposable view.
  const url=new URL('./solar-response.bin',import.meta.url);
  response??=fetchLight(url).then(r=>{
    if(!r.ok)throw Error('Cannot load the solar response ('+r.status+')');
    return lightBytes(r);
  }).catch(e=>{response=undefined;throw e;});
  return fromSolarBytes(await response);
}

// Trilinear in the first three axes, then interpolate the outgoing cosine.
// At a pole every azimuth agrees, so a zero-length projection is well-defined.
// Scatter is pi * L_o / E_beam. Alpha is the unscattered flux fraction alone.
export const slabFunctions=/*glsl*/`
uniform highp sampler3D swSlab;
vec4 swResponse(float thickness,float mu,float viewMu,float align){
  float tangents=sqrt(max(1.e-8,(1.-mu*mu)*(1.-viewMu*viewMu)));
  float az=acos(clamp((align-mu*viewMu)/tangents,-1.,1.))/3.141592654;
  vec2 uv=(vec2(19.,35.)*vec2(az,sqrt(clamp(thickness/14.,0.,1.)))+.5)/vec2(20.,36.);
  vec2 theta=clamp((vec2(mu,viewMu)-.045)/.955,0.,1.)*13.;
  float z=14.*min(12.,floor(theta.y))+theta.x+.5;
  vec4 a=texture(swSlab,vec3(uv,z/196.));
  vec4 b=texture(swSlab,vec3(uv,(z+14.)/196.));
  return mix(a,b,theta.y-min(12.,floor(theta.y)));
}
`;
