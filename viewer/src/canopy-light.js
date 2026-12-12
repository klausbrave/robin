import {
  AddEquation,CustomBlending,DoubleSide,DstAlphaFactor,DstColorFactor,
  LinearMipmapLinearFilter,Matrix4,Mesh,Scene,ShaderMaterial,
  Vector2,WebGLRenderTarget,ZeroFactor
} from 'three';
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js';
import {keyDirection} from './solar-rig.js';

// All three draws use the very same moving leaves. A stem is fixed. The
// distal end of a blade follows a small gust with a spatially varying phase.
export const windGLSL=/* glsl */`
  attribute vec3 plant;
  uniform float breeze;
  vec3 plantPosition(){
    vec3 p=position;
    float flex=step(-1.,plant.x)*plant.z*plant.y;
    float phase=dot(p,vec3(2.5,.67,1.4))+breeze;
    p.xz+=vec2(.015,.011)*flex*(sin(phase)+.5*sin(1.87*phase));
    p.y+=.009*flex*sin(1.24*phase+plant.x);
    return p;
  }
`;

const projection=/* glsl */`
  uniform vec3 groveSun;
  // Project onto y=0 along the sunlight. Offset storage toward the flight
  // circuit. A ray parallel to the sun has the same UV at any altitude.
  vec2 groveUV(vec3 p){
    vec2 rail=p.xz-p.y*groveSun.xz/groveSun.y;
    return (rail+vec2(6.,5.5))/vec2(12.,9.);
  }
`;
export const projectedLight=/* glsl */projection+`
  uniform sampler2D groveShade;
  uniform float groveValid;
  float treeGap(vec3 p,float lod){
    vec2 uv=groveUV(p);
    vec2 edge=abs(uv*2.-1.);
    float weight=groveValid*(1.-smoothstep(.86,.99,max(edge.x,edge.y)));
    // Keep the same angular footprint as the full-resolution film pass.
    float scale=float(textureSize(groveShade,0).x)/1536.;
    vec4 sky=textureLod(groveShade,uv,max(0.,lod+log2(scale)));
    // A canopy above the lens must not darken the air above that canopy.
    float a=mix(sky.r,sky.g,smoothstep(-.28,.68,p.y));
    a=mix(a,sky.b,smoothstep(.68,1.79,p.y));
    a=mix(a,sky.a,smoothstep(1.79,3.22,p.y));
    return mix(.65,a,weight);
  }
`;

// Render the transmission along each solar ray into four height bands.
// Multiplicative blending accounts for several leaves along one ray.
// The result belongs to the grove, independently of the viewing direction.
export function createCanopyLight(geometry,breeze,depth){
  const field=new WebGLRenderTarget(1536,1152,{
    depthBuffer:false,generateMipmaps:true,minFilter:LinearMipmapLinearFilter,
  });
  field.texture.name='Gaps between branches · solar transmission';
  const solar={value:keyDirection};
  const layer=new ShaderMaterial({
    uniforms:{breeze,groveSun:solar},toneMapped:false,transparent:true,
    depthTest:false,depthWrite:false,side:DoubleSide,
    blending:CustomBlending,blendEquation:AddEquation,blendSrc:DstColorFactor,
    blendSrcAlpha:DstAlphaFactor,blendDst:ZeroFactor,blendDstAlpha:ZeroFactor,
    vertexShader:windGLSL+projection+`
      varying vec2 caster;
      void main(){
        vec3 p=plantPosition();
        caster=vec2(p.y,step(-1.,plant.x));
        gl_Position=vec4(2.*groveUV(p)-1.,0.,1.);
      }`,
    fragmentShader:`
      varying vec2 caster;
      void main(){
        float opacity=1.-.211*caster.y;
        vec4 layer=vec4(-.28,.68,1.79,3.22);
        gl_FragColor=1.-opacity*smoothstep(layer-.055,layer+.055,vec4(caster.x));
      }`
  });
  layer.forceSinglePass=true;
  const shadow=new Scene(),mesh=new Mesh(geometry,layer);
  mesh.frustumCulled=false;shadow.add(mesh);
  const fieldUniforms={groveSun:solar,groveShade:{value:field.texture},groveValid:{value:0}};
  // Integrate scattering behind the bird. Stop at the first real branch.
  // The drawing pass uses its own low-resolution target, so filling the
  // screen with a single feather does not multiply the fog sample count.
  const air=new WebGLRenderTarget(2,2,{depthBuffer:false,
    generateMipmaps:true,minFilter:LinearMipmapLinearFilter});
  air.texture.name='Air between the long lens and the first tree';
  const sunAir={
    ...fieldUniforms,groveDepth:{value:depth},
    eyeToWorld:{value:new Matrix4()},lensInverse:{value:new Matrix4()},
    limits:{value:new Vector2()},
  };
  const integration=new ShaderMaterial({
    uniforms:sunAir,depthWrite:false,depthTest:false,toneMapped:false,
    vertexShader:`
      uniform mat4 lensInverse,eyeToWorld;
      varying vec3 sight;
      varying vec2 screenAt;
      void main(){
        gl_Position=vec4(position.xy,0.,1.);
        screenAt=position.xy*.5+.5;
        vec4 r=lensInverse*vec4(position.xy,1.,1.);
        sight=mat3(eyeToWorld)*r.xyz/max(.000001,-r.z);
      }`,
    fragmentShader:projectedLight+`
      uniform mat4 eyeToWorld;
      uniform sampler2D groveDepth;
      uniform vec2 limits;
      varying vec3 sight;
      varying vec2 screenAt;
      void main(){
        float z=texture2D(groveDepth,screenAt).x;
        float reach=1./mix(limits.x,limits.y,z);
        vec3 eye=eyeToWorld[3].xyz;
        vec3 ray=normalize(sight);
        float distanceToTree=min(5.4,reach*length(sight));
        float stepSize=distanceToTree/24.;
        float energy=0.,fog=0.;
        for(int i=0;i<24;i++){
          float d=(float(i)+.5)*stepSize;
          vec3 p=eye+ray*d;
          float gap=treeGap(p,1.12+.64*d);
          float k=exp(-.33*d)*(1.-smoothstep(1.9,4.18,p.y));
          energy+=k*gap;fog+=k;
        }
        gl_FragColor=vec4(energy,fog,0.,0.)*(stepSize/2.7);
      }`
  });
  const quad=new FullScreenQuad(integration);
  const uniforms={...fieldUniforms,groveAir:{value:air.texture},airStrength:{value:0}};
  let stamp=-Infinity;
  return {
    fieldUniforms,uniforms,
    project(renderer,camera,time,cinema,viewport){
      // The map is independent of camera motion. On small displays even
      // the tips of the leaves travel less than one texel in 1/30 s.
      const width=cinema?1536:viewport<850?768:1152;
      if(fieldUniforms.groveValid.value&&field.width===width&&
         (stamp===time||(!cinema&&time>stamp&&time-stamp<.031)))return;
      field.setSize(width,width*3/4);
      renderer.setRenderTarget(field);
      renderer.setClearColor(0xffffff,1);
      renderer.clear();
      renderer.render(shadow,camera);
      stamp=time;fieldUniforms.groveValid.value=1;
    },
    scatter(renderer,camera,w,h){
      if(uniforms.airStrength.value<1e-5)return;
      air.setSize(Math.ceil(w*.62),Math.ceil(h*.62));
      sunAir.eyeToWorld.value.copy(camera.matrixWorld);
      sunAir.lensInverse.value.copy(camera.projectionMatrixInverse);
      sunAir.limits.value.set(1/camera.near,1/camera.far);
      renderer.setRenderTarget(air);quad.render(renderer);
    },
    dispose(){
      field.dispose();air.dispose();quad.dispose();layer.dispose();integration.dispose();
    },
  };
}
