import {createSolarSky} from '../src/solar-sky.js';
import {
  Vector2,Vector3,Matrix4,ShaderMaterial,WebGLRenderTarget,LinearMipmapLinearFilter,HalfFloatType,FloatType,CustomBlending,OneFactor,Color,
} from 'three';
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js';

const vertexShader=`varying vec2 at;void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}`;

// Actual subframes in chronological order. The render target holds scene
// radiance. Do not invert the transfer curve of a tone-mapped 8-bit pixel.
// Only the final resolve goes through Three's exposure and display transform.
export function createLens(renderer){
  let sky,count,strata,first;
  const limit=Math.min(511,Math.max(1,Math.round(window.cine?.rays??7)));
  const beauty=new WebGLRenderTarget(1,1,{
    type:HalfFloatType,depthBuffer:true,stencilBuffer:false,generateMipmaps:false,
    samples:window.cine?.msaa??4,resolveDepthBuffer:false,
  });
  beauty.isSunwingPlate=true;
  const precision=renderer.extensions.has('EXT_float_blend')?FloatType:HalfFloatType;
  const sum=new WebGLRenderTarget(1,1,{type:precision,depthBuffer:false,generateMipmaps:false});
  const clear=new Color(),origin=new Vector3(),projection=new Matrix4();
  const size=new Vector2(),center=new Vector3();
  const add=new ShaderMaterial({
    depthWrite:false,depthTest:false,toneMapped:false,vertexShader,
    transparent:true,blending:CustomBlending,blendSrc:OneFactor,blendDst:OneFactor,
    uniforms:{viewTex:{value:beauty.texture}},
    fragmentShader:`varying vec2 at;
      uniform sampler2D viewTex;
      void main(){
        vec3 x=texture2D(viewTex,at).rgb;
        // Preserve valid contributions if a surface generates a bad sample.
        if(any(isnan(x))||any(isinf(x)))gl_FragColor=vec4(0.);
        else gl_FragColor=vec4(clamp(x,0.,256.),1.);
      }`
  });
  const expose=new FullScreenQuad(add);
  // Prefilter the bright parts of the integrated exposure. A continuous
  // optical spread avoids the row of separate copies that a handful of
  // point samples leaves around a thin, moving primary in deep shade.
  const scatter=new WebGLRenderTarget(1,1,{type:HalfFloatType,depthBuffer:false,
    minFilter:LinearMipmapLinearFilter,generateMipmaps:true});
  const isolate=new ShaderMaterial({
    depthWrite:false,depthTest:false,toneMapped:false,vertexShader,
    uniforms:{energy:{value:sum.texture}},
    fragmentShader:`
      varying vec2 at;
      uniform sampler2D energy;
      void main(){
        vec4 p=texture2D(energy,at);
        vec3 s=p.rgb/max(1.,p.a);
        float z=dot(s,vec3(.2126,.7152,.0722));
        gl_FragColor=vec4(s*(smoothstep(.76,2.1,z)/max(1.,z*.31)),1.);
      }`
  });
  const glare=new FullScreenQuad(isolate);
  const u={diffusion:{value:scatter.texture},energy:{value:sum.texture},px:{value:new Vector2()},source:{value:new Vector2()},
    warm:{value:0},ratio:{value:1},expected:{value:1},diagnostic:{value:window.cine?.diagnostic??0}};
  const mat=new ShaderMaterial({
    uniforms:u,depthWrite:false,depthTest:false,toneMapped:true,vertexShader,
    fragmentShader:`
    varying vec2 at;
    uniform sampler2D energy,diffusion;
    uniform vec2 px,source;
    uniform float warm,ratio,expected,diagnostic;
    vec3 develop(vec4 light){return light.rgb/max(1.,light.a);}
    vec3 lobe(float fraction){
      vec2 size=vec2(textureSize(diffusion,0));
      float pitch=max(1.,fraction*size.y);
      float level=log2(pitch);
      vec2 d=.83*pitch/size;
      vec3 value=textureLod(diffusion,at,level).rgb*4.;
      vec2 delta=d*vec2(.706,.706);
      for(int j=0;j<4;j++){
        value+=textureLod(diffusion,at+delta,level).rgb;
        delta=vec2(-delta.y,delta.x);
      }
      return value/8.;
    }
    void main(){
      vec4 plate=texture2D(energy,at);
      vec3 rgb=develop(plate);
      if(diagnostic>.5){
        gl_FragColor=vec4(plate.a<expected-.5?vec3(1.,0.,1.):vec3(.05),1.);
        return;
      }
      vec2 d=(at-source)*vec2(ratio,1.);
      // A narrow halation lobe near the in-focus tip, a wider one around
      // a sky opening. Only light that reached the pupil can scatter.
      vec3 spill=vec3(0.);
      if(warm>.001){
        spill=.248*lobe(.0039)+.26*lobe(.0125)+.285*lobe(.032)+.207*lobe(.067);
      }
      rgb+=vec3(1.,.86,.58)*warm*(.061*spill+.011*exp(-5.*length(d)));
      gl_FragColor=vec4(rgb,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      rgb=gl_FragColor.rgb;
      float y=dot(rgb,vec3(.2126,.7152,.0722));
      rgb=mix(vec3(y),rgb,1.042);
      rgb=(rgb-.44)*1.052+.445;
      rgb+=vec3(-.008,.003,.022)*(1.-smoothstep(.035,.41,y));
      rgb+=vec3(.016,.005,-.013)*smoothstep(.45,.91,y);
      vec2 edge=at-.5;
      rgb*=1.-.32*pow(dot(edge,edge),1.25);
      gl_FragColor=vec4(rgb,1.);
    }`
  });
  const screen=new FullScreenQuad(mat);
  function restore(camera){
    camera.position.copy(origin);
    camera.projectionMatrix.copy(projection);
    camera.projectionMatrixInverse.copy(projection).invert();
    camera.updateMatrixWorld();
  }
  function ray(camera,s,i){
    // Interleave concentric radii across time, with a fixed sequence for
    // all frames. Subpixel samples have a separate phase from iris samples.
    const j=first+i*strata;
    const a=(j+.5)*2.399963229728653;
    const radius=count>1?Math.sqrt((j+.5)/count)*s.aperture*s.focus:0;
    const dx=radius*Math.cos(a),dy=radius*Math.sin(a);
    const jx=count<5?0:((.5+j*.7548776662)%1-.5);
    const jy=count<5?0:((.5+j*.5698402910)%1-.5);
    camera.position.copy(origin);camera.translateX(dx);camera.translateY(dy);
    camera.projectionMatrix.copy(projection);
    const m=camera.projectionMatrix.elements;
    m[8]-=dx*m[0]/s.focus+2*jx/size.x;
    m[9]-=dy*m[5]/s.focus+2*jy/size.y;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();
    beauty.retainGrove=i!==0;
    renderer.setRenderTarget(beauty);
  }
  return {
    illuminate(scene,camera,s){
      sky??=createSolarSky(scene,s.direction);
      sky(s);
    },
    prepare(camera,s){
      renderer.getDrawingBufferSize(size);
      beauty.setSize(size.x,size.y);
      sum.setSize(size.x,size.y);
      u.px.value.set(1/size.x,1/size.y);u.ratio.value=size.x/size.y;
      center.copy(camera.position).add(s.direction).project(camera);
      u.source.value.set(.5+.5*center.x,.5+.5*center.y);
      u.warm.value=s.glint;
      strata=s.shutter?.count??1;
      first=s.shutter?.index??0;
      if(first===0){
        // Fix the entire exposure's budget at shutter open. Varying the
        // aperture in the middle of a frame cannot change its weight.
        const apertureRays=s.aperture>0?limit:Math.min(7,limit);
        count=strata*Math.max(1,Math.round(apertureRays/strata));
        u.expected.value=count;
      }
      origin.copy(camera.position);projection.copy(camera.projectionMatrix);
      ray(camera,s,0);
    },
    develop(camera,s,scene){
      const shadows=renderer.shadowMap.autoUpdate,auto=renderer.autoClear,alpha=renderer.getClearAlpha();
      renderer.getClearColor(clear);
      renderer.shadowMap.autoUpdate=false;
      try{
        for(let i=0;i<count/strata;i++){
          if(i){
            ray(camera,s,i);
            renderer.autoClear=true;
            renderer.render(scene,camera);
          }
          renderer.setRenderTarget(sum);
          if(!first&&!i){
            renderer.setClearColor(0,0);
            renderer.clear(true,false,false);
            renderer.setClearColor(clear,alpha);
          }
          renderer.autoClear=false;
          expose.render(renderer);
        }
      }finally{
        renderer.autoClear=auto;renderer.shadowMap.autoUpdate=shadows;
        renderer.setRenderTarget(null);
        restore(camera);
      }
      if(first===strata-1){
        if(u.warm.value>.001){
          scatter.setSize(Math.ceil(size.x/2),Math.ceil(size.y/2));
          renderer.setRenderTarget(scatter);
          glare.render(renderer);
          renderer.setRenderTarget(null);
        }
        screen.render(renderer);
      }
      return count;
    },
    dispose(){
      isolate.dispose();scatter.dispose();glare.dispose();
      sum.dispose();beauty.dispose();add.dispose();expose.dispose();mat.dispose();screen.dispose();
    }
  };
}
