import {
  Color,DoubleSide,Matrix4,NearestFilter,NoBlending,OrthographicCamera,
  Scene,ShaderMaterial,SkinnedMesh,Vector3,WebGLArrayRenderTarget,
} from 'three';
import {featherSkinBase} from './feather-skinning.js';
import {registerCoverts,covertExtinction} from './flight-coverts.js';
import {vaneFunctions} from './flight-web.js';

// Metres. Keep a single orthographic solar projection for an entire actor.
// A 16 bit depth step here is 4.88 micrometres. The last two channels
// encode exp(-0.35 * beam optical depth) and a stable blocker identity.
// Keep the nearest solid in a dedicated slice even behind a dense stack.
const extent=.276,depth=.32;
const unpack='float swZ(vec4 q){return dot(q.rg,vec2(256.,1.))/257.;}';
const surfaces=[
  [/^Greater_coverts/,61,.28],[/^Median_and_lesser_coverts_1/,62,.24],
  [/^Median_and_lesser_coverts_2/,63,.27],[/^Open_wing_.*ventral/,64,.32],
  [/^Open_wing_.*dorsal/,65,.30],[/^Alulae/,66,.37],
  [/^Scapular_/,67,.18],[/^Wing_junction_.*humeral/,68,.11],
  [/^Wing_junction_.*axillary/,69,.22],[/^Wing_junction_.*scapular/,70,.24],
  [/^Folded_scapulars/,71,.14],[/^Folded_wing_.*overlapping_coverts/,72,.26],
  [/^Folded_wing_.*overlapping_scapulars/,73,.22],
  [/^Tail_junction_.*undertail/,74,.23],[/^Tail_junction_.*upper/,75,.23],
  [/^Continuous_contour_surface$/,241,0],[/^Bill_.*(rhamphotheca|palate)/,242,0],
  [/^(Hindlimbs_|Leg_skin_)/,243,0],
];
export const blocker = name=>surfaces.find(([pattern])=>pattern.test(name));

// Depth peel in sun space. Two alternating texture arrays avoid read/write
// feedback and keep the beauty shader's texture-unit count independent of depth.
function caster(chart,id,transmission,shared,covert){
  return new ShaderMaterial({
    name:'Solar depth · '+id,
    side:DoubleSide,depthWrite:true,depthTest:true,blending:NoBlending,toneMapped:false,
    uniforms:{...shared,swMedium:{value:transmission},swLabel:{value:id}},
    vertexShader:`
      #include <common>
      #include <morphtarget_pars_vertex>
      #include <skinning_pars_vertex>
      ${chart?'attribute vec4 flightChart; varying vec4 solarChart;':covert?'attribute vec4 covertChart; varying vec4 swCovert;':''}
      void main(){
        ${featherSkinBase}
        #include <begin_vertex>
        #include <morphtarget_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        ${chart?'solarChart=flightChart;':covert?'swCovert=covertChart;':''}
      }`,
    fragmentShader:`
      uniform highp sampler2DArray swPrevious;
      uniform int swSlice;
      uniform float swMedium,swLabel,swSlope;
      ${unpack}
      ${chart?'varying vec4 solarChart;'+vaneFunctions:covert?covertExtinction:''}
      void main(){
        float z=gl_FragCoord.z;
        vec2 rise=vec2(dFdx(z),dFdy(z))*swSlope;
        float cosine=inversesqrt(1.+dot(rise,rise));
        float id=swLabel;
        float tau=-log(max(.001,swMedium))*.71/(.51+.49*cosine);
        float throughput=swMedium==0.?0.:exp(-.35*tau);
        ${chart?`
        id=solarChart.z;
        float shaft=fwShaft(solarChart);
        tau=fwSheet(solarChart,shaft,fwMargin(solarChart),cosine)/(.26+.74*cosine);
        throughput=exp(-.35*tau);
        `:covert?`
        id=swCovert.z;
        tau=ccFeatherDepth(swCovert,ccAxis(swCovert),ccEdge(swCovert))/(.26+.74*cosine);
        throughput=exp(-.35*tau);
        `:''}
        if(swSlice>=0){
          vec4 prev=texelFetch(swPrevious,ivec3(ivec2(gl_FragCoord.xy),swSlice),0);
          if(prev.a==0.||prev.b==0.||z<=swZ(prev)+.000037||abs(prev.a*255.-id)<.4)discard;
        }
        float b=floor(z*65535.+.5);
        gl_FragColor=vec4(floor(b/256.)/255.,mod(b,256.)/255.,throughput,id/255.);
      }`,
  });
}

// The first blocker sets the projected solar radius. The eight-point disk
// approximates the penumbra. It is stable in sun space, independent of the
// observer or picture clock. The diagnostic single-ray mode uses no blur.
export function solarFunctions(layers,taps){
  let steps='';
  for(let i=0;i<layers;i++)steps+=`
    {
      vec4 hit=texelFetch(${i%2?'swOdd':'swEven'},ivec3(cell,${i>>1}),0);
      if(hit.a==0.)return light;
      float gap=p.z-swZ(hit);
      if(gap<=.000052)return light;
      float name=hit.a*255.;
      if(abs(name-avoid)>.49){
        r=max(r,gap*swDiscScale);
        light.xy*=vec2(hit.b,pow(hit.b,1./.35));
        if(light.x<.001)return vec3(0.,0.,1.);
      }
    }`;
  return `
  uniform highp sampler2DArray swEven,swOdd;
  uniform mat4 swSunMatrix;
  uniform float swDiscScale,swLayers,swSingle,swFieldSize;
  ${unpack}
  vec3 swTrace(vec3 p,vec2 offset,float avoid,out float r){
    r=.48;
    ivec2 cell=ivec2(floor(p.xy*swFieldSize+offset));
    if(any(lessThan(cell,ivec2(0)))||any(greaterThanEqual(cell,ivec2(int(swFieldSize)))))return vec3(1.);
    vec4 solid=texelFetch(swEven,ivec3(cell,${Math.ceil(layers/2)}),0);
    if(solid.a>0.&&abs(solid.a*255.-avoid)>.49){
      float delta=p.z-swZ(solid);
      if(delta>.00019){
        r=max(r,delta*swDiscScale);
        return vec3(0.);
      }
    }
    vec3 light=vec3(1.);
    ${steps}
    return light;
  }
  vec3 swVisible(vec3 centre,float avoid){
    if(swLayers<.001)return vec3(1.);
    vec3 p=(swSunMatrix*vec4(centre,1.)).xyz*.5+.5;
    float penumbra;
    vec3 gate=swTrace(p,vec2(0.),avoid,penumbra);
    if(swSingle>.5)return mix(vec3(1.),gate,swLayers);
    vec2 sub=fract(p.xy*swFieldSize)-.5;
    // Blend four neighbours even at touching edges. This removes the
    // discontinuity between fully occluded and fully exposed texels.
    vec2 a=sign(sub);vec2 f=abs(sub);float r1,r2,r3;
    vec3 b=swTrace(p,vec2(a.x,0.),avoid,r1);
    vec3 c=swTrace(p,vec2(0.,a.y),avoid,r2);
    vec3 d=swTrace(p,a,avoid,r3);
    gate=mix(mix(gate,b,f.x),mix(c,d,f.x),f.y);
    float radius=min(6.8,max(max(penumbra,r1),max(r2,r3)));
    ${taps>4?`
    if(radius>.59){
      vec2 dir=vec2(.846,.533);
      vec3 total=vec3(0.);
      for(int j=0;j<${taps-4};j++){
        float unused;
        float dist=radius*sqrt((float(j)+.5)/${(taps-4).toFixed(1)});
        total+=swTrace(p,dir*dist,avoid,unused);
        dir=mat2(-.737369,.675490,-.675490,-.737369)*dir;
      }
      gate=mix(gate,total/${(taps-4).toFixed(1)},.88*smoothstep(.59,1.44,radius));
    }`:''}
    return mix(vec3(1.),gate,swLayers);
  }
  `;
}

export function createSolarField(model,{size=1024,layers=3,taps=8,detailed=false}={}){
  const high=layers>3, targets=[0,1].map((_,i)=>{
    const rt=new WebGLArrayRenderTarget(size,size,Math.ceil(layers/2)+(i?0:1),{
      depthBuffer:true,stencilBuffer:false,minFilter:NearestFilter,magFilter:NearestFilter,generateMipmaps:false,
    });
    rt.texture.name='Sun visibility · '+(i?'odd':'even');return rt;
  });
  const h=extent/2;
  const camera=new OrthographicCamera(-h,h,h,-h,.2,.2+depth);
  const shared={swPrevious:{value:null},swSlice:{value:-1},swSlope:{value:depth*size/extent}};
  const uniforms={
    swEven:{value:targets[0].texture},swOdd:{value:targets[1].texture},
    swSunMatrix:{value:new Matrix4()},swFieldSize:{value:size},swLayers:{value:0},swSingle:{value:0},
    swDiscScale:{value:.00465*depth*size/extent},
  };
  const scene=new Scene(),solid=new Scene(),queue=[],materials=new Map();
  scene.matrixWorldAutoUpdate=solid.matrixWorldAutoUpdate=false;
  registerCoverts(model);
  model.traverse(mesh=>{
    if(!mesh.isSkinnedMesh||mesh.userData.supersededByRemiges)return;
    // The analytic quill profile already attenuates its web. Counting the
    // same shaft as an additional full sheet produces double dark stripes.
    const chart=!!mesh.geometry.attributes.flightChart&&!mesh.name.startsWith('Flight_feather_shafts');
    const info=blocker(mesh.name);
    if(!chart&&!info)return;
    const [,id,filter]=info||[null,0,0];
    if(!detailed&&(id===72||id===73))return;
    if(!high&&id===243)return;
    if(!materials.has(id))materials.set(id,caster(chart,id,filter,shared,!!mesh.geometry.attributes.covertChart));
    const proxy=new SkinnedMesh(mesh.geometry,materials.get(id));
    proxy.bind(mesh.skeleton,mesh.bindMatrix);
    proxy.frustumCulled=false;proxy.matrixAutoUpdate=false;
    proxy.matrixWorldAutoUpdate=false;
    (id>=240?solid:scene).add(proxy);
    queue.push({mesh,proxy});
  });
  const clear=new Color(),shift=new Matrix4(),up=new Vector3();
  let runs=0;
  function capture(renderer,center,sun,amount=1){
    uniforms.swLayers.value=amount;
    if(!amount)return;
    model.updateWorldMatrix(true,true);
    for(const {mesh,proxy} of queue){
      proxy.visible=mesh.visible;proxy.matrixWorld.copy(mesh.matrixWorld);
      // The actor can travel several metres. Refresh the attached inverse
      // here even when drawing the shadow is the first render of the tick.
      proxy.bindMatrixInverse.copy(proxy.matrixWorld).invert();
      proxy.morphTargetInfluences=mesh.morphTargetInfluences;
    }
    camera.position.copy(center).addScaledVector(sun,.36);
    camera.up.copy(up.set(0,1,0));if(Math.abs(sun.y)>.98)camera.up.set(0,0,1);
    camera.lookAt(center);
    camera.updateMatrixWorld(true);
    shift.makeTranslation(center.x,center.y,center.z);
    uniforms.swSunMatrix.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(shift);
    const before=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel();
    const shadow=renderer.shadowMap.autoUpdate,auto=renderer.autoClear;
    renderer.getClearColor(clear);const alpha=renderer.getClearAlpha();
    renderer.setClearColor(0,0);
    renderer.autoClear=true;renderer.shadowMap.autoUpdate=false;
    try{
      for(let i=0;i<layers;i++){
        shared.swSlice.value=i===0?-1:(i-1)>>1;
        shared.swPrevious.value=i?targets[(i-1)%2].texture:null;
        renderer.setRenderTarget(targets[i%2],i>>1);
        renderer.render(scene,camera);
      }
      shared.swSlice.value=-1;
      shared.swPrevious.value=null;
      renderer.setRenderTarget(targets[0],Math.ceil(layers/2));
      renderer.render(solid,camera);
      runs++;
    }finally{
      renderer.setRenderTarget(before,face,level);
      renderer.shadowMap.autoUpdate=shadow;renderer.autoClear=auto;
      renderer.setClearColor(clear,alpha);
    }
  }
  return {
    capture,uniforms,source:solarFunctions(layers,taps),targets,
    get stats(){return {runs,size,layers,taps,casters:queue.length,solids:solid.children.length};},
    dispose(){
      for(const m of materials.values())m.dispose();
      for(const t of targets)t.dispose();
      scene.clear();solid.clear();queue.length=0;materials.clear();
    },
  };
}
