import {covertCoordinates, covertFamily, broadPigment} from './covert-chart.js';
import {shoulderExposure} from './shoulder-visibility.js';
import {createContourBrush} from './contour-brush.js';
import * as THREE from 'three';
import { makeChart, reliefBuilder, reliefMaterial, setReliefClay, vaneCoordinates } from './macro-surface.js';
import { featherTract, NATURAL } from './plumage-settings.js';

const V=THREE.Vector3, clamp=THREE.MathUtils.clamp;
const rand=n=>{const x=Math.sin(n*78.233+2.614)*43758.5453;return x-Math.floor(x);};
const smooth=THREE.MathUtils.smoothstep;

// Weld exported split-normal corners so each candidate is one real articulated feather.
export function* follicles(mesh,finish) {
  const g=mesh.geometry,{position,uv1}=g.attributes,index=g.index.array;
  const underfold=mesh.name==='Folded_scapulars_|_mantle_fringe';
  const covert=underfold||mesh.name.startsWith('Folded_wing_')&&mesh.name.includes('overlapping');
  const flight=!uv1,uv=flight?g.attributes.uv:uv1;
  const parents=new Int32Array(position.count),islands=Array.from({length:flight?1:8},()=>new Map());
  function root(i){while(i!==parents[i]){parents[i]=parents[parents[i]];i=parents[i];}return i;}
  for(let i=0;i<position.count;i++){
    const x=Math.round(position.getX(i)*500000),y=Math.round(position.getY(i)*500000),z=Math.round(position.getZ(i)*500000);
    const k=(x*100000+y)*100000+z;
    // Mesh compression can put corners of different vanes within 2 μm
    // of one another. Never weld two different shaft charts together.
    const seams=islands[flight?0:Math.floor(4*uv1.getX(i))+4*Math.floor((1-uv1.getY(i))*2)];
    const first=seams.get(k);
    if(first===undefined){seams.set(k,i);parents[i]=i;}else parents[i]=first;
    if(i%8192===8191)yield;
  }
  for(const map of islands)map.clear();
  for(let i=0;i<index.length;i+=3){
    const a=root(index[i]);parents[root(index[i+1])]=a;parents[root(index[i+2])]=a;
    if(i%24576===24573)yield;
  }
  const groups=new Map();
  for(let i=0;i<index.length;i+=3){
    const a=index[i],id=root(a);let f=groups.get(id);
    if(!f){f={owner:mesh,finish,faces:[],ref:a,score:Infinity,seed:id,orbital:mesh.name.startsWith('Orbital'),flight,opacity:0};groups.set(id,f);}
    f.faces.push(i);
    if(!flight){
      const [u,s]=vaneCoordinates(uv.getX(a),uv.getY(a));
      const cost=u*u+(s-.72)**2;if(cost<f.score){f.score=cost;f.ref=a;}
    }
    if(i%12288===12285)yield;
  }
  const complete=[...groups.values()].filter(f=>f.faces.length>(covert?60:8));
  for(const f of complete){
    f.coords=vaneCoordinates;
    if(!flight)continue;
    let minU=Infinity,minV=Infinity,maxU=-Infinity,maxV=-Infinity;
    for(const tri of f.faces)for(let k=0;k<3;k++){
      const j=index[tri+k],u=uv.getX(j),v=uv.getY(j);
      minU=Math.min(minU,u);maxU=Math.max(maxU,u);minV=Math.min(minV,v);maxV=Math.max(maxV,v);
    }
    if(maxU-minU<1e-6||maxV-minV<1e-6){f.faces.length=0;continue;}
    f.coords=(u,v)=>[(u-minU)/(maxU-minU)*2-1,(maxV-v)/(maxV-minV)];
    if(covert){
      const tile=covertCoordinates(uv.getX(f.ref),uv.getY(f.ref))[2];
      // The last swatch carries skin pigment. It has no shaft coordinate.
      if(tile===197){f.faces.length=0;continue;}
      f.covertTile=tile;f.underfold=underfold;
      f.coords=covertCoordinates;
    }
    const stations=covert?[.14,.42,.70,.90,.35,.35,.63,.63,.85,.85]:[.13,.42,.70,.94],scores=stations.map(()=>Infinity);f.refs=stations.map(()=>f.ref);
    for(const tri of f.faces){
      const j=index[tri],[u,s]=f.coords(uv.getX(j),uv.getY(j));
      for(let k=0;k<stations.length;k++){const cost=(u-(k<4?0:k%2?.72:-.72))**2+(s-stations[k])**2;if(cost<scores[k]){scores[k]=cost;f.refs[k]=j;}}
    }
    f.ref=f.refs[2];yield;
  }
  const ready=complete.filter(f=>f.faces.length);
  // Use the dominant joint for cheap viewport culling. The rendered vertices
  // always retain all skin weights and morph deltas from their source surface.
  for(let i=0;i<ready.length;i++){
    const f=ready[i], skin=g.attributes.skinIndex, weights=g.attributes.skinWeight;
    f.jointSamples=(f.refs??[f.ref]).map(ref=>{
      let dominant=0;
      for(let k=1;k<4;k++)if(weights.getComponent(ref,k)>weights.getComponent(ref,dominant))dominant=k;
      const id=skin.getComponent(ref,dominant);
      const local=new V().fromBufferAttribute(position,ref).applyMatrix4(mesh.bindMatrix).applyMatrix4(mesh.skeleton.boneInverses[id]);
      return {local,bone:mesh.skeleton.bones[id],ref};
    });
    if(i%192===191)yield;
  }
  return ready;
}

export function webAtPick(webs,pick){
  if(!pick || !Number.isInteger(pick.faceIndex))return null;
  const direct=webs.find(f=>f.faces.includes(3*pick.faceIndex));
  if(direct)return direct;
  // A narrow detached fringe shares its parent chart, but is too small
  // to sprout a complete second feather of its own.
  const {object,face}=pick;
  if(!object.name.startsWith('Folded_wing_'))return null;
  const uv=object.geometry.attributes.uv;
  const tile=covertCoordinates(uv.getX(face.a),uv.getY(face.a))[2];
  let closest=null,best=Infinity;
  const p=new V(),q=object.getVertexPosition(face.a,new V());
  for(const f of webs)if(f.covertTile===tile)for(const j of f.refs){
    const d=object.getVertexPosition(j,p).distanceToSquared(q);
    if(d<best){best=d;closest=f;}
  }
  return closest;
}

export function growFeather(f, settings) {
  const source=f.owner,chart=makeChart(source,f.faces,f.coords,f.flight?'uv':'uv1');
  const out=reliefBuilder(source),cell=f.orbital?.0000055:f.flight?.000016:.000012;
  const center=new V(),side=new V(),n=new V(),offset=new V(),tan=new V();
  let barbs=0,barbules=0;
  // Each section has two rounded flanks and a raised crest. The terminal section
  // tapers to a shared narrow tip. All positions are sampled on this vane only.
  function filament(points,radius,height,gain,attached=false) {
    const anchors=attached?points:points.map(([u,s])=>chart.at(u,s));
    if(anchors.some(a=>!a)||anchors.at(-1).p.distanceToSquared(anchors[0].p)<radius*radius*10)return false;
    let prev;
    for(let i=0;i<anchors.length;i++){
      const a=anchors[i],t=i/(anchors.length-1);
      tan.subVectors(anchors[Math.min(i+1,anchors.length-1)].p,anchors[Math.max(0,i-1)].p);
      side.crossVectors(tan,a.n).normalize();
      const breadth=radius*(i===anchors.length-1?.035: .78+.22*Math.sin(Math.PI*t));
      const h=height*(.43+.57*Math.sin(Math.PI*t))+.000002;
      center.copy(a.n).multiplyScalar(h);
      const row=[];
      for(const k of [-1,0,1]){
        offset.copy(center).addScaledVector(side,k*breadth).addScaledVector(a.n,k===0?breadth*.48:0);
        n.copy(a.n).addScaledVector(side,k*.31).normalize();
        row.push(out.vertex(a,offset,n,gain*(k===0?1.045:.985)));
      }
      if(prev){out.quad(prev[0],row[0],row[1],prev[1]);out.quad(prev[1],row[1],row[2],prev[2]);}
      prev=row;
    }
    return true;
  }
  const rows=Math.max(1,Math.round((f.orbital?18:f.flight?84:29)*settings.density/100));
  const branchRelief=settings.relief/100;
  if(f.covertTile!=null){
    // Only genuine webs receive a second geometric tier. A disconnected
    // lip on the original surface is a single barb bundle, not another web.
    for(const sign of [-1,1]){
      const family=covertFamily(f.covertTile,sign,settings.density);
      const start=Math.ceil(family.lane(0,.12)),stop=family.lane(0,.962);
      for(let id=start;id<stop;id++){
        const seed=f.seed*1.89+id*4.11+sign*.72;
        const distal=smooth(id,stop-.26*family.rows,stop);
        // Adjacent fibres share a sweep, while individual tips unzip.
        const tuft=f.seed*.83+Math.floor((id+2*sign)/6)*4.72+sign*.41;
        const free=rand(seed+5)<.145+.65*distal+.26*rand(tuft+4);
        if(!free&&rand(seed)<.58)continue;
        const reach=sign*(free?.993:.76+.231*rand(seed+2));
        const span=t=>reach*(.045+.955*t);
        const xy=(t,shift=0)=>[span(t),family.at(id+shift,span(t))];
        const gain=.72+.52*rand(seed+12),radius=0.0000106*(.61+.83*rand(seed+3));
        const height=radius*(.40+.53*branchRelief);
        const anchors=[0,.18,.37,.54,.70,.86,1].map(t=>chart.at(...xy(t)));
        if(!filament(anchors,radius,height,gain,true))continue;
        barbs++;
        // Only the final fraction leaves the web. A released barb twists
        // gently away from its neighbours and splits into finer branches.
        // The base and terminal tangent follow the same rig as the shaft.
        if(free){
          const tip=anchors[6],joint=anchors[5];
          const forward=tip.p.clone().sub(joint.p);
          if(forward.lengthSq()>.000021**2){
            forward.normalize();
            const lateral=forward.clone().cross(tip.n).normalize();
            const length=(.000059+.00042*rand(tuft+6)**1.7+.00014*rand(seed+11))*(.72+.53*distal);
            const curl=(rand(tuft+2)-.5)*.27+(rand(seed+39)-.5)*.12,plume=.032+.22*rand(tuft+7)+.075*rand(seed+47);
            const bend=(t,a)=>({...tip,p:tip.p.clone().addScaledVector(forward,t*length)
              .addScaledVector(lateral,(a+curl*t*t)*length).addScaledVector(tip.n,plume*t*t*length)});
            const mid=bend(.54,0),end=bend(1,0);
            if(filament([joint,tip,mid,end],radius*.91,height*.82,gain*1.13,true))barbs++;
            if(length>.0002&&branchRelief>0){
              const side=rand(seed+63)<.5?1:-1;
              if(filament([mid,bend(.76,side*.044),bend(.86,side*.12)],radius*.37,height*.92,gain*1.23,true))barbules++;
            }
          }
        }
        const count=2+Math.floor(3*rand(seed+7));
        for(let b=0;b<count&&branchRelief>0;b++){
          const t=.11+.77*(b+rand(seed+b+34))/count;
          const w=.039+.061*rand(seed+b+77),spread=(b%2?-1:1)*(.54+.50*rand(seed+13+b));
          if(filament([xy(t),xy(t+w*.56,spread*.39),xy(t+w,spread)],
              radius*.34*Math.sqrt(branchRelief),height*1.18,gain*.95))barbules++;
        }
      }
    }
  }else for(const sign of [-1,1]){
    for(let i=0;i<rows;i++){
      const seed=f.seed*1.89+i*4.11+sign*.72;
      const start=.13+(.70*(i+rand(seed)*.49)/rows);
      const extent=sign*(.66+.23*rand(seed+2))*Math.sin(Math.PI*start)**.72;
      const sweep=(f.orbital?.13:f.flight?.115:.21)*(.74+.48*rand(seed+6));
      const s=t=>start+sweep*(.45*t+.55*t*t),u=t=>extent*t;
      const gain=.82+.28*rand(seed+12),radius=cell*(.66+.67*rand(seed+3));
      if(filament([.06,.38,.70,1].map(t=>[u(t),s(t)]),radius,cell*.83,gain))barbs++;
      // Secondary branches grow out of the same anchors as their parent barb.
      // Their sweep and taper break up the vane edge at close viewing distance.
      const branches=2+(rand(seed+31)>.5?1:0);
      for(let b=0;b<branches&&branchRelief>0;b++){
        const t=.23+(.61/branches)*(b+rand(seed+47+b));
        const end=Math.min(1,t+.17+.08*rand(seed+t));
        const spread=(.016+.038*rand(seed-t))*(b%2?-.68:1);
        if(filament([[u(t),s(t)],[u((end+t)/2),s((end+t)/2)+spread*.30],[u(end),s(end)+spread]],
          radius*.43*Math.sqrt(branchRelief),cell*1.05*branchRelief,gain*.99))barbules++;
      }
    }
  }
  if(!f.flight){
    // A geometric frayed edge follows the last supporting source vertex; it can
    // separate from the background in silhouette. Feather lift, neck movement
    // and every underlying morph still move the follicle and its entire fringe.
    for(const sign of [-1,1])for(let k=0;k<9;k++){
      const s=.5+k*.055,u=sign*(.17+.33*Math.sin(s*Math.PI));
      const base=chart.at(u*.79,s-.07),tip=chart.at(u,s);
      if(!base||!tip)continue;
      const direction=tip.p.clone().sub(base.p).normalize(),lateral=direction.clone().cross(tip.n).normalize();
      for(let b=0;b<3;b++){
        const seed=f.seed+k*.71+b*2.8+sign;
        const length=(f.orbital?.000065:.00014)*(.60+.75*rand(seed));
        const end={...tip,p:tip.p.clone().addScaledVector(direction,length).addScaledVector(lateral,(b-1)*length*.30).addScaledVector(tip.n,length*(.06+.09*rand(seed+1)))};
        const mid={...tip,p:tip.p.clone().lerp(end.p,.52).addScaledVector(tip.n,length*.07)};
        if(filament([base,tip,mid,end],cell*(.48+.23*rand(seed)),cell*.62,.88+.15*rand(seed+3),true))barbules++;
      }
    }
  }
  const m=out.mesh('Macro | branched feather',reliefMaterial(f.finish,.87));
  if(m&&f.covertTile!=null){
    if(f.underfold)m.material.color.multiplyScalar(.36);
    const visibility=!!m.geometry.attributes.shoulderVisibility;
    const open=m.morphTargetDictionary?.['Mantle follows wrist']??-1;
    m.material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',broadPigment);
      if(visibility)shoulderExposure(shader,open,true);
    };
    m.material.customProgramCacheKey=()=>'covert-macro-v2-'+Number(visibility)+'-'+open;
  }
  if(m){m.userData.macroBarbs=barbs;m.userData.macroBarbules=barbules;m.material.forceSinglePass=true;}
  return m;
}

export function createMacroFeathers(model, settings,renderer) {
  const sources=[];
  model.traverse(m=>{if(m.isSkinnedMesh&&!m.userData.supersededByRemiges&&(/^(Contour_relief|Orbital_coverts)/.test(m.name)&&m.geometry.attributes.uv1||
    /^(Primaries$|Secondaries_and_tertials$|Rectrices$|Folded_scapulars_.*mantle_fringe$|Folded_wing_.*(exposed_remex|overlapping_scapulars|overlapping_coverts))/.test(m.name)))sources.push(m);});
  // Begin with orbital coverts, the shortest registration, so 13 mm eye
  // inspection has resolved margins while the larger body tracts are indexed.
  sources.sort((a,b)=>Number(b.name.startsWith('Orbital'))-Number(a.name.startsWith('Orbital')));
  const brush=createContourBrush(model,renderer,settings,sources.filter(m=>m.geometry.attributes.uv1));
  const jobs=sources.map(mesh=>({mesh,tract:featherTract(mesh.name),iterator:follicles(mesh,mesh.material)}));
  // A camera pick addresses a face, whereas a branch chart addresses
  // the whole connected web. Do this lookup just when the pick changes.
  const registered=new WeakMap();
  let pinned=null,lastPick;
  const feathers=[],resident=new Set(),target=new V(Infinity,Infinity,Infinity),p=new V(),screen=new V();
  let selected=[],clock=0,lastScan=-1,tier=0,dead=false,idle;
  let clay=false;
  const changedAt={};
  const mobile=matchMedia('(max-width: 760px), (pointer: coarse)').matches;
  const count=settings?.macroBudget??(mobile?23:48),cache=count*2;
  function advance(ms) {
    const until=performance.now()+ms;
    while(jobs.length&&performance.now()<until){
      const job=jobs[0],next=job.iterator.next();
      if(next.done){
        registered.set(job.mesh,next.value);
        if(lastPick?.object===job.mesh)lastPick=undefined;
        for(const f of next.value){
          f.tract=job.tract;
          if(brush&&!f.flight)brush.add(f);
          else feathers.push(f);
        }
        jobs.shift();lastScan=-1;
      }
    }
  }
  function warm(){
    if(dead||!jobs.length)return;
    advance(2);
    if(jobs.length)idle=window.setTimeout(warm,16);
  }
  if(settings?.macroBudget)advance(Infinity);
  else idle=window.setTimeout(warm,100);
  function free(f){if(f.mesh){f.mesh.removeFromParent();f.mesh.geometry.dispose();f.mesh.material.dispose();}resident.delete(f);f.mesh=null;}
  return {
    update(camera,aim,distance,dt,pick=null){
      clock+=dt;
      if(pick!==lastPick){
        lastPick=pick;
        lastScan=-Infinity;pinned=null;
        if(pick){
          const ready=registered.get(pick.object);
          if(ready){
            pinned=webAtPick(ready,pick);
          }else{
            // Close-ups can be requested before the incremental index is
            // finished. Resume the pending job for this tract first.
            const j=jobs.findIndex(job=>job.mesh===pick.object);
            if(j>0)jobs.unshift(jobs.splice(j,1)[0]);
          }
        }
      }
      brush?.update(camera,aim,distance,dt,pinned&&!pinned.flight?pinned:null);
      const strength=1-smooth(distance,.034,.064);
      if(strength<=0){
        if(tier>0)for(const f of resident){f.opacity=0;f.mesh.visible=false;}
        tier=0;return;
      }
      if(jobs.length)advance(2);
      if(tier===0||clock-lastScan>.13||target.distanceToSquared(aim)>.000004){
        target.copy(aim);lastScan=clock;
        const candidates=[],buckets=new Map();
        for(const f of feathers){
          if(!f.owner.visible||!f.owner.parent?.visible)continue;
          let score=Infinity,key;
          for(const sample of f.jointSamples){
            p.copy(sample.local).applyMatrix4(sample.bone.matrixWorld);
            const pt=p.distanceToSquared(aim);
            const closeSurvey=!settings?.macroBudget&&distance<.038;
            if(pt>(closeSurvey?.096:.008+distance*.57)**2)continue;
            // An articulated shoulder can be millimetres away from its
            // dominant bone estimate. Refine only samples close to view.
            if(f.covertTile!=null)f.owner.getVertexPosition(sample.ref,p).applyMatrix4(f.owner.matrixWorld);
            screen.copy(p).project(camera);
            const margin=f.covertTile!=null?.014/Math.max(.005,distance):.44;
            if(screen.z>1||screen.z< -1||Math.abs(screen.x)>1.04+margin||Math.abs(screen.y)>1.04+margin)continue;
            const d=pt+.90*p.distanceToSquared(camera.position);
            if(d<score){score=d;key=Math.floor((screen.x+1)*3.8)+9*Math.floor((screen.y+1)*3.1);}
          }
          if(!Number.isFinite(score))continue;
          f.distance=score;candidates.push(f);
          if(!buckets.has(key)||buckets.get(key).distance>score)buckets.set(key,f);
        }
        const front=[...buckets.values()].sort((a,b)=>a.distance-b.distance);
        selected=[...new Set([...(pinned?.flight?[pinned]:[]),...front,...candidates.sort((a,b)=>a.distance-b.distance)])].slice(0,count);
      }
      tier=strength;
      const wanted=new Set(selected);let built=0;
      for(const f of selected){
        const params=settings?.tracts[f.tract]??NATURAL;
        if(built>=(settings?.macroBudget?6:2) || (f.mesh&&f.density===params.density&&f.relief===params.relief))continue;
        // Keep the last visible groom while a slider is dragged; rebuild only
        // settled, visible feathers, using the existing per-frame build budget.
        if(f.mesh&&performance.now()-changedAt[f.tract]<140)continue;
        if(f.mesh)free(f);
        f.mesh=growFeather(f,params);built++;f.density=params.density;f.relief=params.relief;
        if(f.mesh){f.mesh.visible=false;setReliefClay(f.mesh,clay);resident.add(f);}
      }
      for(const f of resident){
        if(wanted.has(f))f.last=clock;
        const goal=wanted.has(f)?strength:0;
        f.opacity+=(goal-f.opacity)*(1-Math.exp(-Math.max(.016,dt)*17));
        f.mesh.visible=f.opacity>.012;
        f.mesh.material.opacity=f.opacity*(f.orbital?.67:.64);
      }
      if(resident.size>cache){
        const stale=[...resident].filter(f=>!wanted.has(f)&&!f.mesh.visible).sort((a,b)=>a.last-b.last);
        for(const f of stale.slice(0,resident.size-cache))free(f);
      }
    },
    groomChanged(tract){brush?.groomChanged(tract);changedAt[tract]=performance.now();},
    setClay(show){brush?.setClay(show);clay=show;for(const f of resident)setReliefClay(f.mesh,show);},
    stats(){const active=[...resident].filter(f=>f.mesh.visible);return {tracked:pinned?.flight&&pinned.mesh?.visible?pinned.owner.name:null,brush:brush?.stats(),registered:feathers.length,active:active.length,tracts:[...new Set(active.map(f=>f.owner.name))],barbs:active.reduce((n,f)=>n+f.mesh.userData.macroBarbs,0),barbules:active.reduce((n,f)=>n+f.mesh.userData.macroBarbules,0)};},
    dispose(){dead=true;brush?.dispose();clearTimeout(idle);for(const f of resident)free(f);},
  };
}
