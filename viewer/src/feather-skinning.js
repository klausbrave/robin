// Most feathers carry a single bone influence. In those vertices the three
// unused skin matrices each require four unnecessary bone-texture samples.
export const featherSkinBase = `
#ifdef USE_SKINNING
  mat4 boneMatX=getBoneMatrix(skinIndex.x);
  mat4 boneMatY=mat4(0.),boneMatZ=mat4(0.),boneMatW=mat4(0.);
  if(skinWeight.y!=0.)boneMatY=getBoneMatrix(skinIndex.y);
  if(skinWeight.z!=0.)boneMatZ=getBoneMatrix(skinIndex.z);
  if(skinWeight.w!=0.)boneMatW=getBoneMatrix(skinIndex.w);
#endif`;

export function streamlineSkinning(bird) {
  const materials=new Set();
  bird.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return;
    for(const m of Array.isArray(mesh.material)?mesh.material:[mesh.material])materials.add(m);
  });
  for(const material of materials){
    const before=material.onBeforeCompile.bind(material),key=material.customProgramCacheKey();
    material.onBeforeCompile=(shader,renderer)=>{
      before(shader,renderer);
      shader.vertexShader=shader.vertexShader.replace('#include <skinbase_vertex>',featherSkinBase);
    };
    material.customProgramCacheKey=()=>key+'-sparse-skin';
    material.needsUpdate=true;
  }
}
