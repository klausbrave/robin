import {
  AlwaysDepth, DepthTexture, HalfFloatType, MathUtils, ShaderMaterial, UnsignedIntType, Vector2, WebGLRenderTarget,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// A finite aperture only on the interactive macro lens. The film integrates
// independent off-axis views instead. Units are metres in the rig. Focus on
// the visible coat, even if an orbit takes the original pin behind the bird.
export function createMacroLens(renderer){
  const gl=renderer.getContext(),size=new Vector2();
  const supported=renderer.extensions.has('EXT_color_buffer_float')
    && gl.getInternalformatParameter(gl.RENDERBUFFER,gl.RGBA16F,gl.SAMPLES)?.includes(4);
  const u={
    exposure:{value:null}, zBuffer:{value:null},
    dimensions:{value:size}, clipPlanes:{value:new Vector2()},
    aperture:{value:0}, limit:{value:0},
  };
  let target,quad,present,bound=false;
  function create(){
    target=new WebGLRenderTarget(size.x,size.y,{
      type:HalfFloatType,depthTexture:new DepthTexture(size.x,size.y,UnsignedIntType),samples:4,
      stencilBuffer:false,depthBuffer:true,generateMipmaps:false,
    });
    target.isMacroPlate=true;
    u.exposure.value=target.texture;
    u.zBuffer.value=target.depthTexture;
    const material=new ShaderMaterial({
      uniforms:u,depthWrite:false,depthTest:false,
      vertexShader:`varying vec2 vUv;
        void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader:`
        uniform highp sampler2D exposure, zBuffer;
        uniform vec2 dimensions,clipPlanes;
        uniform float aperture,limit;
        varying vec2 vUv;
        // Reciprocal axial distance is affine in window depth. The defocus
        // radius in screen pixels is aperture * |1/z - 1/z_focus|.
        float diopters(vec2 p){return mix(clipPlanes.x,clipPlanes.y,texture2D(zBuffer,p).x);}
        float sharpPlane(){
          vec2 d=vec2(.008*dimensions.y/dimensions.x,.008);
          float a=diopters(vec2(.5)+d),b=diopters(vec2(.5)-d);
          float c=diopters(vec2(.5)+vec2(d.x,-d.y)),e=diopters(vec2(.5)+vec2(-d.x,d.y));
          // Ignore a single stray filament using the median of five samples.
          float lo=max(min(a,b),min(c,e)),hi=min(max(a,b),max(c,e));
          return clamp(diopters(vec2(.5)),min(lo,hi),max(lo,hi));
        }
        // Discard a bad subpixel before its value can bleed across a
        // whole circle of confusion during the floating point gather.
        vec3 readExposure(vec2 uv){
          vec3 light=texture2D(exposure,uv).rgb;
          if(any(isnan(light))||any(isinf(light))){
            vec2 d=2./dimensions;
            light=vec3(0.);
            float weight=0.;
            for(int j=0;j<8;j++){
              vec2 offset=vec2(cos(.7854*float(j)),sin(.7854*float(j)));
              vec3 v=texture2D(exposure,uv+d*offset).rgb;
              if(!any(isnan(v))&&!any(isinf(v))){light+=v;weight+=1.;}
            }
            light/=max(1.,weight);
          }
          return clamp(light,vec3(0.),vec3(32.));
        }
        void main(){
          float focus=sharpPlane(),here=aperture*(diopters(vUv)-focus);
          vec3 rgb=readExposure(vUv);
          float radius=min(limit,max(0.,abs(here)-.51));
          if(radius>.31){
            // Spiral disc, fixed in film space. Reject nearer occluders:
            // a sharp barb must not be diffused into the web behind it.
            float w=1.65;
            vec3 total=rgb*w;
            vec2 direction=vec2(1.,0.);
            for(int i=0;i<32;i++){
              float r=sqrt((float(i)+.5)/32.)*radius;
              vec2 uv=vUv+direction*r/dimensions;
              direction=mat2(-.7373689,.6754903,-.6754903,-.7373689)*direction;
              float sampleCoC=aperture*(diopters(uv)-focus);
              float visible=1.-smoothstep(.33,1.26,(sampleCoC-here)/max(2.,abs(here)));
              float cover=smoothstep(r-.96,r+.62,abs(sampleCoC));
              float k=mix(cover,1.,smoothstep(.4,1.6,here))*visible;
              vec3 c=texture2D(exposure,uv).rgb;
              if(any(isnan(c))||any(isinf(c)))continue;
              total+=clamp(c,vec3(0.),vec3(32.))*k;
              w+=k;
            }
            rgb=mix(rgb,total/w,smoothstep(.31,1.36,radius));
          }
          gl_FragColor=vec4(rgb,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    material.name='Field Perch | macro focus';
    quad=new FullScreenQuad(material);
    // The wide lens and macro lens share the same linear colour target.
    // Switching colour space on the bird would recompile every feather
    // shader on the very first zoom. Reproduce the resolved depth for the
    // velocity layer so the near wing still hides the far one in flight.
    present=new FullScreenQuad(new ShaderMaterial({
      uniforms:u,depthWrite:true,depthTest:true,depthFunc:AlwaysDepth,
      vertexShader:material.vertexShader,
      fragmentShader:`
        uniform highp sampler2D exposure,zBuffer;
        varying vec2 vUv;
        void main(){
          vec3 rgb=texture2D(exposure,vUv).rgb;
          gl_FragDepth=texture2D(zBuffer,vUv).r;
          gl_FragColor=vec4(rgb,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
  }
  function dispose(){
    if(!target)return;
    target.dispose();quad.material.dispose();quad.dispose();
    present.material.dispose();
    target=quad=present=undefined;
    u.exposure.value=u.zBuffer.value=null;
  }
  let active=false;
  function prepare(view,working){
    active=bound=false;
    if(!supported||renderer.getRenderTarget())return;
    renderer.getDrawingBufferSize(size);
    if(size.x*size.y>3800000){dispose();return;}
    if(!target)create();
    else target.setSize(size.x,size.y);
    active=working<.026;
    if(active){
      u.clipPlanes.value.set(1/view.near,1/view.far);
      const gain=1-MathUtils.smoothstep(working,.012,.026);
      const halfLens=.000115+MathUtils.smoothstep(working,.005,.015)*.000288;
      u.aperture.value=halfLens*.5*view.projectionMatrix.elements[5]*size.y*gain;
      u.limit.value=Math.min(13,.012*size.y);
    }
    renderer.setRenderTarget(target);
    bound=true;
  }
  function finish(){
    if(!bound)return;
    renderer.setRenderTarget(null);
    bound=false;
    (active?quad:present).render(renderer);
  }
  function compile(scene,view){
    // Let Three gather the scene's lights once. Only link the meshes
    // that can draw in the first pose, excluding hidden support geometry.
    const visible={traverseVisible(){},traverse(visit){scene.traverseVisible(o=>{
      if(o.layers.test(view.layers)&&o.material?.visible!==false)visit(o);
    });}};
    prepare(view,Infinity);
    try{return renderer.compileAsync(visible,view,scene);}
    finally{if(bound)renderer.setRenderTarget(null);bound=false;}
  }
  return {prepare,finish,compile,dispose,get active(){return active;}};
}
