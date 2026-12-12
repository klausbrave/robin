import * as THREE from 'three';
import { makeChart, reliefBuilder, reliefMaterial, setReliefClay } from './macro-surface.js';

const V=THREE.Vector3, angle=Math.PI*2;
function sections(mesh,shank=false) {
  const groups=new Map(),g=mesh.geometry,index=g.index.array;
  for(let i=0;i<index.length;i+=3){
    const vertex=index[i],joint=mesh.skeleton.bones[g.attributes.skinIndex.getX(vertex)];
    if(!joint)continue;
    const side=joint.name.endsWith('L')?'L':'R';
    if(!shank&&!joint.name.startsWith('Digit'))continue;
    const name=shank?side:joint.name;
    let entry=groups.get(name);
    if(!entry){entry={owner:mesh,finish:mesh.material,name,faces:[],ref:vertex};groups.set(name,entry);}
    entry.faces.push(i);
  }
  return groups;
}

const normal=new V(),offset=new V();
const fract=x=>x-Math.floor(x),wrapDistance=x=>x-Math.round(x);
const smooth=THREE.MathUtils.smoothstep;

// Fit the actual cross-section at each UV station. Its outward direction rotates
// around the nail end of a curved toe; it also disambiguates inward source normals.
function sectionAt(chart,v){
  const ring=[],centre=new V();
  for(let i=0;i<20;i++){
    const a=chart.at((i+.25)/20,v,true);if(!a)continue;
    ring.push(a.p);centre.add(a.p);
  }
  if(!ring.length)return {centre,seam:.5,radius:.0006};
  centre.divideScalar(ring.length);
  const along=-.454*centre.x-.891*centre.z;
  const dorsal=new V(centre.x+.454*along,centre.y+.010,centre.z+.891*along).normalize();
  let x=0,y=0,radius=0;
  for(let i=0;i<ring.length;i++){
    const radial=ring[i].clone().sub(centre);radius+=radial.length();
    const d=radial.normalize().dot(dorsal),r=(i+.25)/20*angle;
    x+=d*Math.cos(r);y+=d*Math.sin(r);
  }
  return {centre,seam:Math.atan2(y,x)/angle,radius:radius/ring.length};
}

function reliefAt(u,v,seam,shank,seed){
  const across=wrapDistance(u-seam),side=Math.abs(across);
  const fore=1-smooth(side,.17,.34);
  const axial=v*(shank?24.3:14.8)+.13*Math.sin(v*13.2+seed)+.66*across*across+.045*Math.sin(across*17+v*5);
  const phase=fract(axial);
  // A long shallow plate roof and a narrow soft furrow on its distal border.
  const crown=smooth(phase,.025,.20)*(1-smooth(phase,.83,.99));
  const lip=smooth(phase,.54,.80)*(1-smooth(phase,.80,.96));
  const groove=(1-smooth(Math.min(phase,1-phase),.01,.12));
  // Low, irregular reticulate elevations on the lateral surfaces, fused at their edges.
  const cell=fract(u*12+.34*Math.sin(axial*2.7+seed));
  const tile=Math.sin(Math.PI*cell)**.70*Math.sin(Math.PI*fract(axial*1.32+.22*Math.sin(u*21+seed)))**.72;
  return {height:.000002+.000029*fore*crown+.000009*fore*lip+.000016*(1-fore)*tile,
    tone:.92+.12*fore*crown+.045*lip-.08*fore*groove+.075*(1-fore)*tile,fore,groove};
}

function growScales(entry,shank) {
  const mesh=entry.owner,chart=makeChart(mesh,entry.faces),builder=reliefBuilder(mesh);
  // Whole, continuous dorsal and lateral skin. Angular/axial divisions include
  // the original tube stations so the new mesh lies directly on the existing rig.
  const around=shank?36:30,along=shank?112:138;
  const seed=entry.ref%103,v0=shank?.025:.003,v1=shank?.67:.997;
  const tangentU=new V(),tangentV=new V(),radial=new V(),across=new V();
  const rowInfo=[];for(let j=0;j<=along;j++)rowInfo.push(sectionAt(chart,v0+(v1-v0)*j/along));
  let last;
  for(let j=0;j<=along;j++){
    const row=[],v=v0+(v1-v0)*j/along,section=rowInfo[j],u0=shank?.5:section.seam;
    tangentV.subVectors(rowInfo[Math.min(along,j+1)].centre,rowInfo[Math.max(0,j-1)].centre).normalize();
    for(let i=0;i<=around;i++){
      const u=i/around,a=chart.at(u===1?.999999:u,v,true);
      if(!a)continue;
      const relief=reliefAt(u,v,u0,shank,seed);
      radial.subVectors(a.p,section.centre).normalize();
      normal.copy(a.n);if(normal.dot(radial)<0)normal.negate();
      tangentU.crossVectors(tangentV,radial).normalize();
      const turn=chart.at(fract(u+.004),v,true);
      if(turn&&across.subVectors(turn.p,a.p).dot(tangentU)<0)tangentU.negate();
      const du=(reliefAt(u+.003,v,u0,shank,seed).height-reliefAt(u-.003,v,u0,shank,seed).height)/(.006*angle*Math.max(.00026,section.radius));
      const dv=(reliefAt(u,v+.001,u0,shank,seed).height-reliefAt(u,v-.001,u0,shank,seed).height)/(.002*(shank?.040:.016));
      const edge=smooth(j/along,0,.026)*(1-smooth(j/along,.972,1));
      offset.copy(normal).multiplyScalar(relief.height*edge+.000002);
      normal.addScaledVector(tangentU,-THREE.MathUtils.clamp(du,-.18,.18)*edge).addScaledVector(tangentV,-THREE.MathUtils.clamp(dv,-.25,.25)*edge).normalize();
      const patina=.031*Math.sin(v*41+u*17+seed)+.017*Math.sin(u*67-v*23);
      const tone=relief.tone+patina;
      row.push(builder.vertex(a,offset,normal,[tone*1.015,tone*.94,tone*.90]));
    }
    if(last)for(let c=0;c<around;c++)builder.quad(last[c],row[c],row[c+1],last[c+1]);
    last=row;
  }
  const out=builder.mesh(shank?'Macro | continuous tarsal scutes':'Macro | continuous digit scutes and reticula',reliefMaterial(entry.finish,.69));
  if(out){out.userData.raisedScales=15;out.material.forceSinglePass=true;}
  return out;
}

function clawRidges(entry) {
  const owner=entry.owner,chart=makeChart(owner,entry.faces),builder=reliefBuilder(owner);
  for(let ridge=0;ridge<8;ridge++){
    const u=(ridge+.3)/8;let prev;
    for(let k=0;k<=11;k++){
      const v=.055+.88*k/11;
      const row=[];
      for(const side of [-1,0,1]){
        const a=chart.at(u+.009*Math.sin(v*5+ridge)+side*.016,v,true);if(!a)break;
        const height=(side===0?.000010:.0000015)*Math.sin(v*Math.PI);
        offset.copy(a.n).multiplyScalar(height);
        row.push(builder.vertex(a,offset,a.n,side===0?1.17:1.03));
      }
      if(prev&&row.length===3){builder.quad(prev[0],row[0],row[1],prev[1]);builder.quad(prev[1],row[1],row[2],prev[2]);}
      prev=row;
    }
  }
  return builder.mesh('Macro | claw growth lamellae',reliefMaterial(entry.finish,.48));
}

// Fine, matte variation belongs to the skin between scutes as well as their
// crowns. Rest-space noise follows every bend without swimming through a toe.
function addSkinGrain(material,amount) {
  const previous=material.onBeforeCompile.bind(material),key=material.customProgramCacheKey();
  material.onBeforeCompile=(shader,renderer)=>{
    previous(shader,renderer);shader.uniforms.pedalMacro=amount;
    shader.vertexShader='varying vec3 pedalRest;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\npedalRest=position;');
    shader.fragmentShader=`varying vec3 pedalRest;uniform float pedalMacro;
      float pedalHash(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
      float pedalNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(mix(pedalHash(i),pedalHash(i+vec3(1,0,0)),f.x),mix(pedalHash(i+vec3(0,1,0)),pedalHash(i+vec3(1,1,0)),f.x),f.y),
        mix(mix(pedalHash(i+vec3(0,0,1)),pedalHash(i+vec3(1,0,1)),f.x),mix(pedalHash(i+vec3(0,1,1)),pedalHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
    `+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec3 footMm=pedalRest*1000.;
      float pores=pedalNoise(footMm*6.7);
      float mottling=pedalNoise(footMm*2.2);
      float resolved=1.-smoothstep(.055,.14,length(fwidth(footMm)));
      diffuseColor.rgb*=vec3(1.)+pedalMacro*resolved*((pores-.50)*vec3(.17,.18,.19)+(mottling-.5)*vec3(.095,.105,.110));`)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      roughnessFactor=mix(roughnessFactor,.80+.10*pores,pedalMacro*resolved*.68);`);
  };
  material.customProgramCacheKey=()=>key+'-pedal-micrograin';material.needsUpdate=true;
}

export function createMacroFeet(model) {
  const entries=[],built=[],tint={value:0},sculpted=[];
  let claws;const grained=new Set();
  model.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return;
    if(mesh.geometry.userData.pedalSurface)sculpted.push(mesh);
    const name=mesh.material?.name??'';
    if(/^(Tarsal integument|Leg skin [|]|Scutella [|])/.test(name)&&!grained.has(mesh.material)){
      addSkinGrain(mesh.material,tint);grained.add(mesh.material);
    }
    if(name.startsWith('Tarsal integument')||name.startsWith('Leg skin |')){
      const shank=name.startsWith('Leg skin |');
      for(const e of sections(mesh,shank).values())entries.push({...e,shank});
    }else if(name.startsWith('Unguis |')){
      claws=mesh;
      for(const e of sections(mesh).values())entries.push({...e,claw:true});
    }
  });
  if(claws){
    // A horn claw is layered and partly translucent distally. Keep the primary
    // colour on the actual claw surface so it remains registered at all angles.
    const m=claws.material,previous=m.onBeforeCompile.bind(m),key=m.customProgramCacheKey();
    m.onBeforeCompile=(shader,renderer)=>{
      previous(shader,renderer);shader.uniforms.macroClawWeight=tint;
      shader.vertexShader='varying float macroClawV;\n'+shader.vertexShader
        .replace('#include <begin_vertex>','#include <begin_vertex>\nmacroClawV=uv.y;');
      shader.fragmentShader='uniform float macroClawWeight;varying float macroClawV;\n'+shader.fragmentShader
        .replace('#include <color_fragment>',`#include <color_fragment>
          float hornTip=1.0-smoothstep(.04,.82,macroClawV);
          vec3 hornGain=mix(vec3(.86,.77,.72),vec3(1.70,1.36,1.04),hornTip);
          diffuseColor.rgb*=mix(vec3(1.),hornGain,macroClawWeight);`);
    };
    m.customProgramCacheKey=()=>key+'-macro-horn';m.needsUpdate=true;
  }
  const footBones=model.children.length?['L','R'].map(side=>model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName('Foot.'+side))).filter(Boolean):[];
  const p=new V();let next=0,alpha=0,clay=false;
  return {
    update(aim,distance,dt){
      let nearest=Infinity;for(const bone of footBones)nearest=Math.min(nearest,bone.getWorldPosition(p).distanceTo(aim));
      const goal=(1-THREE.MathUtils.smoothstep(distance,.032,.068))*(1-THREE.MathUtils.smoothstep(nearest,.017,.036));
      if(goal===0&&alpha<.001){tint.value=0;return;}
      if(goal>.015){
        for(let i=0;i<2 && next<entries.length;i++){
          const e=entries[next++],m=e.claw?clawRidges(e):growScales(e,e.shank);
          if(m){if(!e.claw)addSkinGrain(m.material,tint);m.material.forceSinglePass=true;setReliefClay(m,clay);built.push(m);}
        }
      }
      alpha+=(goal-alpha)*(1-Math.exp(-18*Math.max(.016,dt)));tint.value=alpha;
      for(const m of built){m.material.opacity=alpha;m.visible=alpha>.008;}
    },
    setClay(show){clay=show;for(const m of built)setReliefClay(m,show);},
    stats(){return {active:alpha>.01?built.length+sculpted.length:0,
      scales:sculpted.reduce((n,m)=>n+m.geometry.userData.scuteCount,0)+built.reduce((n,m)=>n+(m.userData.raisedScales??0),0),
      clawRelief:sculpted.some(m=>m.geometry.userData.pedalSurface==='claw')?8:built.filter(m=>m.name.includes('claw')).length,blend:alpha};},
    dispose(){for(const m of built){m.removeFromParent();m.geometry.dispose();m.material.dispose();}},
  };
}
