import {
  DataTexture,DynamicDrawUsage,FloatType,Float32BufferAttribute,InstancedBufferAttribute,
  InstancedBufferGeometry,MathUtils,Mesh,NearestFilter,RGBAFormat,Vector2,Vector3,
} from 'three';
import {createDownCover} from './down-cover.js';
import {createFeatherBed} from './feather-bed.js';
import {fibreMaterial} from './feather-fibre.js';
import {guideStations,curveStride,traceBarbs} from './feather-traces.js';
import {NATURAL} from './plumage-settings.js';

const {min,max,abs,exp}=Math;
const {smoothstep:S}=MathUtils;
const V=Vector3;
function ribbon(plumes){
  const g=new InstancedBufferGeometry(),p=[],indices=[];
  // A shaft followed by five sections of free filament. Selected
  // distal stations carry a finer fork on each side of the same curve.
  function pair(section,z,join){
    const i=p.length/3;
    p.push(section,-1,z,section,1,z);
    if(join)indices.push(i-2,i-1,i,i,i-1,i+1);
  }
  for(let j=0;j<guideStations+5;j++)pair(j,0,j>0);
  for(let j=0;j<plumes;j++){
    const side=j%2?-1:1,station=guideStations-3+j;
    for(let k=0;k<=2;k++)pair(station,side*(1+j+k*.25),k>0);
  }
  g.setAttribute('position',new Float32BufferAttribute(p,3));g.setIndex(indices);
  g.instanceCount=0;return g;
}

// A small, fixed number of draw calls even when a macro shot contains
// tens of thousands of individual curved barbs. Only topology is cached.
// Every exposure uses the donor's current bones and all of its morphs.
export function createContourBrush(model,renderer,settings,donors){
  if(!donors.length||!renderer?.extensions.has('EXT_color_buffer_float'))return null;
  const film=!!settings?.macroBudget;
  const mobile=matchMedia('(max-width: 760px), (pointer: coarse)').matches;
  const capacity=film?114688:mobile?18432:49152;
  const bed=createFeatherBed(model,donors),g=ribbon(film?5:mobile?2:4);
  const guides=new Float32Array(capacity*curveStride);
  const chart=new DataTexture(guides,256*curveStride/4,capacity/256,RGBAFormat,FloatType);
  chart.name='Registered barb anchors';chart.minFilter=chart.magFilter=NearestFilter;
  chart.generateMipmaps=false;
  const brush=new InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(DynamicDrawUsage);
  g.setAttribute('brush',brush);
  const map=donors.find(m=>m.name.includes('breast'))?.material.map??donors[0].material.map;
  const down=createDownCover(model,map,renderer,film,mobile);
  const {material,uniforms}=fibreMaterial(map,bed.bed,chart);
  const mesh=new Mesh(g,material);
  mesh.name='Macro | registered body barbs';
  mesh.frustumCulled=false;mesh.receiveShadow=true;mesh.visible=false;
  mesh.renderOrder=1;
  model.add(mesh);
  const candidates=[],warm=new Set(),active=new Set(),screenSize=new Vector2();
  const screen=new V(),p=new V(),view=new V(),axis=new V(),center=new V(),used=new Set();
  let last=-Infinity,clock=0,total=0,which=[],order=[],lastCount=0;
  const changedAt=new Map();
  function groomChanged(tract){changedAt.set(tract,performance.now());last=-Infinity;}
  let tracked;
  function choose(camera,aim,distance){
    const options=[],map=new Map();
    // A guard against a near shoulder can leave the centre sightline
    // pointed at the nape several centimetres away. Use the lens frustum
    // for visibility. The pivot alone does not define the depth of field.
    const inspect=!film&&distance<.045;
    const maxRange=inspect?.118:distance+.013;
    const angular=camera.projectionMatrix.elements[5];
    camera.getWorldDirection(view);camera.updateMatrixWorld();
    center.copy(camera.position);
    for(const f of candidates){
      if(!f.owner.visible)continue;
      const sample=f.jointSamples[0];
      p.copy(sample.local).applyMatrix4(sample.bone.matrixWorld);
      // Leave a margin for the moving tip before taking the exact pose.
      if(!inspect&&p.distanceToSquared(aim)>(.022+distance*1.12)**2)continue;
      f.owner.getVertexPosition(f.ref,p);p.applyMatrix4(f.owner.matrixWorld);
      const z=axis.subVectors(p,center).dot(view);
      if(z<.001||z>maxRange)continue;
      screen.copy(p).project(camera);
      const margin=inspect?min(6,.0078*angular/max(.004,z)):min(.90,.009/max(.01,z));
      if(abs(screen.x)>1.03+margin||abs(screen.y)>1.03+margin)continue;
      const q=screen.x*screen.x+screen.y*screen.y;
      const key=Math.floor(12.5*(1+screen.x))+64*Math.floor(8*(1+screen.y));
      f.score=q*.12+z/max(.009,distance)-.035*Number(active.has(f)&&f.blend>0);
      if(!map.has(key)||map.get(key).score>f.score)map.set(key,f);
      options.push(f);
    }
    // Preserve a visible representative in every image-space region.
    const sort=(a,b)=>a.score-b.score||a.seed-b.seed;
    const near=[...map.values()].sort(sort);
    const budget=capacity*.75;
    const visible=[];let cost=0;
    for(const f of new Set([...(tracked?[tracked]:[]),...near,...options.sort(sort)])){
      const params=settings?.tracts[f.tract]??NATURAL;
      const amount=f.roots&&params.density===f.density?f.roots.length/curveStride:
        (f.orbital?58:f.tract==='crown'?92:128)*params.density/100;
      if(cost+amount>budget)break;
      visible.push(f);cost+=amount;
    }
    return visible;
  }
  function update(camera,aim,distance,dt,pin=null){
    if(pin!==tracked){last=-Infinity;tracked=pin;}
    clock+=dt;
    down?.update(camera,distance,dt);
    const amount=1-S(distance,.041,.138);
    if(amount<.002||candidates.length===0){
      mesh.visible=false;last=-Infinity;
      for(const f of active)f.blend=0;
      active.clear();return;
    }
    model.updateWorldMatrix(true,true);
    if(dt>.20){for(const f of active)f.blend=0;}
    if(film||clock-last>.12||lastCount!==candidates.length){
      which=choose(camera,aim,distance);
      lastCount=candidates.length;last=clock;
    }
    const desired=new Set(which);
    const buildBudget=film?1e9:performance.now()+(mobile?2.3:4.4);
    let dirty=false;
    for(const f of which){
      const style=settings?.tracts[f.tract]??NATURAL;
      if(!f.roots||f.density!==style.density){
        if(performance.now()>buildBudget)continue;
        if(!film&&performance.now()-(changedAt.get(f.tract)??-Infinity)<120)continue;
        f.roots=traceBarbs(f,style.density);f.density=style.density;
        f.noise=((f.seed*163.931)%37.3)+.8;
        f.scale=f.orbital?.44:f.tract==='crown'?.68:1.;
        f.address=bed.offset(f.owner);dirty=true;warm.add(f);
      }
      if(!active.has(f)){active.add(f);f.blend=0;dirty=true;}
    }
    for(const f of active){
      const target=desired.has(f)?1:0;
      const mix=!dt||dt>.20?1:1-exp(-max(dt,1/90)*(film?24:17));
      f.blend+=(target-f.blend)*mix;
      if(!target&&f.blend<.026){active.delete(f);dirty=true;}
      f.last=clock;
    }
    if(dirty){
      used.clear();
      order=[...active].sort((a,b)=>Number(b===tracked)-Number(a===tracked)||a.score-b.score);
      let j=0;
      for(const f of order){
        const size=f.roots.length/curveStride;
        if(j+size>capacity){f.base=-1;continue;}
        guides.set(f.roots,j*curveStride);f.base=j;
        used.add(f.owner);j+=size;
      }
      total=j;g.instanceCount=j;chart.needsUpdate=true;
    }
    // Bound both typed-array storage and JS ownership on a long orbit.
    const limit=film?4:1.3;
    if(warm.size>(film?1400:490)){
      for(const f of warm)if(!active.has(f)&&clock-f.last>limit){f.roots=null;warm.delete(f);}
    }
    if(!total||!active.size){mesh.visible=false;return;}
    for(const f of order){
      if(f.base<0)continue;
      const n=f.roots.length/curveStride;
      for(let j=0;j<n;j++)brush.setXYZW(f.base+j,f.address,f.noise,amount*f.blend,f.scale);
    }
    brush.clearUpdateRanges();brush.addUpdateRange(0,total*4);brush.needsUpdate=true;
    renderer.getDrawingBufferSize(screenSize);
    uniforms.drawingHeight.value=screenSize.y;
    bed.capture(renderer,used);mesh.visible=true;
  }
  return {update,groomChanged,add(f){candidates.push(f);},
    setClay(show){down?.setClay(show);uniforms.fibreClay.value=Number(show);},
    stats(){return {tracked:tracked&&active.has(tracked)&&tracked.base>=0?tracked.owner.name:null,down:down?.stats()??0,resident:warm.size,active:mesh.visible?active.size:0,
      barbs:mesh.visible?total:0,tracts:mesh.visible?[...used].map(o=>o.name):[]};},
    dispose(){down?.dispose();mesh.removeFromParent();g.dispose();material.dispose();bed.dispose();chart.dispose();warm.clear();active.clear();candidates.length=0;}};
}
