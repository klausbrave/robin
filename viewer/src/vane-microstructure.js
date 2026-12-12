import {shoulderExposure} from './shoulder-visibility.js';
import {finishCoverts} from './covert-chart.js';
import {chartScale} from './barb-chart.js';
import {skyBinding} from './sky-visibility.js';
import {finishBranches} from './branch-shading.js';
import {RepeatWrapping, TextureLoader, Vector3} from 'three';
import grainURL from './cheek-barb-grain.png?inline';
import {featherTract, NATURAL} from './plumage-settings.js';

// In close focus the broad meshes represent a partly zipped feather web.
// Open its free margin into fine tapered barbs in the native shaft chart.
export function createVaneMicrostructure(model, settings) {
  const strength={value:0},groups=new Map(),controls=new Map();
  const grain=new TextureLoader().load(grainURL);
  grain.wrapS=grain.wrapT=RepeatWrapping;
  grain.anisotropy=4;
  model.traverse(mesh=>{
    const tract=featherTract(mesh.name),folded=tract==='shoulder';
    if(!mesh.isSkinnedMesh || (!tract&&!mesh.name.startsWith('Contour_relief')))return;
    const {geometry,material:original}=mesh, chart=geometry.getAttribute(folded?'uv':'uv1');
    if(!chart||!original?.isMeshStandardMaterial)return;
    geometry.setAttribute('shaftChart',chart);
    const scale=folded?0:chartScale(mesh.name);
    // Body tracts share a GLTF material, but must not share slider uniforms.
    if(!groups.has(original))groups.set(original,{previous:original.onBeforeCompile.bind(original),
      key:original.customProgramCacheKey(),variants:new Map()});
    const {previous,key,variants}=groups.get(original);
    const visibility=skyBinding(geometry);
    const slot=visibility?geometry:tract;
    if(variants.has(slot)){mesh.material=variants.get(slot);return;}
    const material=variants.size?original.clone():original;
    mesh.material=material;variants.set(slot,material);
    if(!controls.has(tract))controls.set(tract,{value:new Vector3()});
    const groom=controls.get(tract);
    material.customProgramCacheKey=()=>key+'-branch-web-v4-'+(visibility?'sky':'direct')+(folded?'folded-'+Number(!!geometry.attributes.shoulderVisibility):scale);
    material.alphaToCoverage=true;
    if(folded){material.normalMap=null;material.roughness=.827;}
    material.onBeforeCompile=(shader,renderer)=>{
      previous(shader,renderer);
      shader.uniforms.featherMacro=strength;
      shader.uniforms.featherGroom=groom;
      shader.uniforms.featherNap={value:grain};
      shader.vertexShader='attribute vec2 shaftChart; varying vec2 shaftAddress; varying vec3 vaneBind;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nshaftAddress=shaftChart;vaneBind=position;');
      shader.fragmentShader='varying vec2 shaftAddress; varying vec3 vaneBind; uniform float featherMacro; uniform vec3 featherGroom; uniform sampler2D featherNap;\n'+shader.fragmentShader;
      if(!folded){
        finishBranches(shader,scale,visibility);
        return;
      }
      finishCoverts(shader);
      if(geometry.attributes.shoulderVisibility)
        shoulderExposure(shader,mesh.morphTargetDictionary?.['Mantle follows wrist']??-1);
    };
    material.needsUpdate=true;
  });
  function sync(){
    for(const [tract,uniform] of controls){
      const p=settings?.tracts[tract]??NATURAL;
      uniform.value.set(p.density/100,p.separation/50,p.relief/100);
    }
  }
  sync();
  return {
    sync,
    update(distance){const t=Math.max(0,Math.min(1,(.078-distance)/.045));strength.value=t*t*(3-2*t);},
    dispose(){grain.dispose();},
  };
}
