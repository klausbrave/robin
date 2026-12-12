import {WebGLRenderTarget,FloatType,NearestFilter,Scene,OrthographicCamera,Points,Matrix4,
  GLSL3,ShaderMaterial,NoBlending,Color} from 'three';
import {skyBinding,skyInputs} from './sky-visibility.js';
import {featherSkinBase} from './feather-skinning.js';

// Write each native vertex to its own texel after the actual animation,
// corrective shapes and blend weights. Dense barbs interpolate *posed*
// positions. Interpolating the weights first would shear them off the vane
// where the neck, folded wing or breast crosses a joint.
const row=2048;
function transfer(offset,visibility){
  return new ShaderMaterial({
    glslVersion:GLSL3,depthWrite:false,depthTest:false,blending:NoBlending,toneMapped:false,
    uniforms:{...visibility,bedStart:{value:offset},bedHeight:{value:0},bedTransform:{value:new Matrix4()}},
    vertexShader:`
      #include <common>
      #include <morphtarget_pars_vertex>
      #include <skinning_pars_vertex>
      uniform mat4 bedTransform;
      uniform int bedStart;
      uniform float bedHeight;
      out vec4 bedP,bedN,bedSky;
      ${visibility?skyInputs:''}
      void main(){
        #include <beginnormal_vertex>
        #include <morphnormal_vertex>
        ${featherSkinBase}
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <morphtarget_vertex>
        #include <skinning_vertex>
        int address=bedStart+gl_VertexID;
        ivec2 ij=ivec2(address&2047,address>>11);
        gl_Position=vec4(2.*(vec2(ij)+.5)/vec2(2048.,bedHeight)-1.,0.,1.);
        gl_PointSize=1.;
        bedSky=${visibility?'reconstructSky()':'vec4(1.)'};
        bedP=vec4((bedTransform*vec4(transformed,1.)).xyz,uv.x);
        bedN=vec4(normalize(mat3(bedTransform)*objectNormal),uv.y);
      }`,
    fragmentShader:`
      in vec4 bedP,bedN,bedSky;
      layout(location=0) out vec4 positionOutput;
      layout(location=1) out vec4 normalOutput;
      layout(location=2) out vec4 skyOutput;
      void main(){ positionOutput=bedP;normalOutput=bedN;skyOutput=bedSky; }
    `
  });
}
export function createFeatherBed(model,donors){
  const camera=new OrthographicCamera(),scene=new Scene(),basis=new Matrix4();
  const maps=new Map(),clear=new Color();
  scene.matrixWorldAutoUpdate=false;
  let n=0;
  for(const donor of donors){
    const material=transfer(n,skyBinding(donor.geometry));
    const points=new Points(donor.geometry,material);
    // Keep the source geometry and its morph texture resident exactly once.
    // The primitive mode for this pass is points, with ordinary skinning.
    points.isSkinnedMesh=true;
    points.skeleton=donor.skeleton;
    points.bindMatrix=donor.bindMatrix;
    points.bindMatrixInverse=new Matrix4();
    points.morphTargetInfluences=donor.morphTargetInfluences;
    points.morphTargetDictionary=donor.morphTargetDictionary;
    points.frustumCulled=false;
    points.matrixAutoUpdate=points.matrixWorldAutoUpdate=false;
    scene.add(points);
    maps.set(donor,{points,offset:n});
    n+=donor.geometry.attributes.position.count;
  }
  const height=Math.ceil(n/row);
  const bed=new WebGLRenderTarget(row,height,{
    count:3,type:FloatType,minFilter:NearestFilter,magFilter:NearestFilter,
    generateMipmaps:false,depthBuffer:false,stencilBuffer:false});
  bed.textures[0].name='Posed vane and pigment U';
  bed.textures[1].name='Posed normal and pigment V';
  bed.textures[2].name='Sky above the posed vane';
  function capture(renderer,active){
    model.updateWorldMatrix(true,true);
    basis.copy(model.matrixWorld).invert();
    const draw=[];
    for(const [donor,{points}] of maps){
      points.visible=active.has(donor);if(!points.visible)continue;
      points.bindMatrixInverse.copy(donor.matrixWorld).invert();
      points.material.uniforms.bedTransform.value.multiplyMatrices(basis,donor.matrixWorld);
      points.material.uniforms.bedHeight.value=height;
      draw.push([points.geometry,points.geometry.index]);
    }
    const shadow=renderer.shadowMap.autoUpdate,auto=renderer.autoClear;
    const before=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel();
    renderer.getClearColor(clear);const alpha=renderer.getClearAlpha();
    try{
      // Draw unique vertices once, including vertices omitted by a distant
      // index buffer. Restore every index even after a lost context.
      for(const [g] of draw)g.setIndex(null);
      renderer.shadowMap.autoUpdate=false;renderer.autoClear=true;
      renderer.setClearColor(0,0);renderer.setRenderTarget(bed);
      renderer.render(scene,camera);
    }finally{
      for(const [g,index] of draw)g.setIndex(index);
      renderer.setRenderTarget(before,face,level);renderer.setClearColor(clear,alpha);
      renderer.shadowMap.autoUpdate=shadow;renderer.autoClear=auto;
    }
  }
  return {bed,capture,offset:m=>maps.get(m).offset,
    dispose(){bed.dispose();for(const {points} of maps.values())points.material.dispose();maps.clear();scene.clear();}};
}
