import {Matrix4,Triangle,MathUtils,Vector3,PerspectiveCamera} from 'three';

// The orbit pivot may lie on a moving eyelid, below the coat, or entirely
// behind a wing. Keep it as the photographer's intent, separate from the
// physical lens. Every exposure solves the outside radius for this pose.
// All dimensions here and in the rig are metres.
const samples=new WeakMap();
const regions=[
  // bind-space cell edge, protective radius. Sample both contour skin and
  // raised vanes. The latter also follow inflation and the travelling ruffle.
  [/^Continuous_contour_surface/,.00315,.0059],
  [/^Contour_relief_/,.00295,.00445],
  [/^(Ventral_contour_.*overlapping|Leg_plumage)/,.0029,.0044],
  [/^(Folded_wing|Folded_scapulars)/,.00305,.0045],
  [/^(Primaries|Secondaries|Open_wing|Rectrices|Tail_junction|Wing_junction|Greater_coverts|Scapular_and_lesser|Median_and_lesser)/,.0034,.00495],
  [/^(Eye_globe|Periocular_feathers)/,.00145,.00265],
  [/^(Bill_.*(upper|lower)|Lores_)/,.00155,.00285],
  [/^(Leg_skin|Hindlimbs)/,.00165,.0028],
];

// One existing vertex nearest the centre of each occupied cell. Skin it
// with its own weights and morph channels. Shared geometry reuses indices,
// never posed positions. No fixed sphere around the whole animal.
function sites(geometry,size){
  if(samples.has(geometry))return samples.get(geometry);
  const p=geometry.attributes.position, cells=new Map(), ids=[],ranks=[],owners=new Uint16Array(p.count);
  for(let i=0;i<p.count;i++){
    const x=p.getX(i)/size,y=p.getY(i)/size,z=p.getZ(i)/size;
    const a=Math.round(x),b=Math.round(y),c=Math.round(z);
    const key=a*1048576+b*1024+c;
    const e=(x-a)**2+(y-b)**2+(z-c)**2;
    const id=cells.get(key);
    owners[i]=id??ids.length;
    if(id===undefined){cells.set(key,ids.length);ids.push(i);ranks.push(e);}
    else if(e<ranks[id]){ids[id]=i;ranks[id]=e;}
  }
  const data={ids:Uint32Array.from(ids),owners};
  samples.set(geometry,data);
  return data;
}

// Extend the spherical cap by its tangent before the silhouette. Otherwise
// a near-tangent orbit can pop from one side of a feather to the other in a
// single frame. This continuation is continuous in value and slope, and is
// always outside the exact sphere. Far from the visual ray it falls away.
const slope=2.15, sec=Math.sqrt(1+slope*slope), bend2=slope*slope/(1+slope*slope);
export function capHeight(lateral2,radius){
  return lateral2<radius*radius*bend2?Math.sqrt(radius*radius-lateral2):
    radius*sec-slope*Math.sqrt(lateral2);
}

const smooth=MathUtils.smoothstep;

// Continue the tangent for a short distance only. A tail tip well to the
// side of the viewing ray must not push a macro lens off the cheek. The
// weight is one across the entire collision sphere, C1 at both boundaries.
// At larger working distances the caller gradually returns to the longer
// tangent to guard the corners of the near plane.
export function envelope(along,lateral2,r,reach){
  const support=along+capHeight(lateral2,r);
  if(lateral2<=r*r||support<=reach)return support;
  const fade=smooth(lateral2,r*r,3.06*r*r);
  return support+(reach-support)*fade;
}
// Sparse skinning of the guard samples only. Reuse each attached skeleton's
// world palette once per pose. Read current attributes (some vane guides are
// advected on the CPU), including morph displacements before skinning.
function mount(m,ids,palettes){
  const {skeleton,geometry}=m;
  if(!palettes.has(skeleton)){
    const mat=new Matrix4();
    const rows=new Float64Array(skeleton.bones.length*16);
    palettes.set(skeleton,{
      rows,
      update(){
        for(let j=0;j<skeleton.bones.length;j++)
          mat.multiplyMatrices(skeleton.bones[j].matrixWorld,skeleton.boneInverses[j]).toArray(rows,16*j);
      }
    });
  }
  const {rows}=palettes.get(skeleton);
  const {skinIndex,skinWeight,position}=geometry.attributes;
  const morph=geometry.morphAttributes.position||[];
  const offsets=new Uint32Array(ids.length+1);
  const indices=[],values=[];
  for(let j=0;j<ids.length;j++){
    for(let c=0;c<4;c++){
      const w=skinWeight.getComponent(ids[j],c);
      if(w!==0){indices.push(16*skinIndex.getComponent(ids[j],c));values.push(w);}
    }
    offsets[j+1]=indices.length;
  }
  const joints=Uint32Array.from(indices),blend=Float32Array.from(values);
  const bind=m.bindMatrix.elements;
  // Attached bind mode cancels the inverse mesh transform in world space.
  const reference=m.bindMode!=='attached'||!geometry.morphTargetsRelative&&morph.length;
  return function positionAt(j,p){
    const i=ids[j];
    if(reference||geometry.attributes.position!==position||geometry.attributes.skinWeight!==skinWeight)return m.getVertexPosition(i,p).applyMatrix4(m.matrixWorld);
    let x=position.getX(i),y=position.getY(i),z=position.getZ(i);
    for(let k=0;k<morph.length;k++){
      const q=m.morphTargetInfluences[k];
      if(!q)continue;
      const s=morph[k];
      x+=q*s.getX(i);y+=q*s.getY(i);z+=q*s.getZ(i);
    }
    const a=bind[0]*x+bind[4]*y+bind[8]*z+bind[12];
    const b=bind[1]*x+bind[5]*y+bind[9]*z+bind[13];
    const c=bind[2]*x+bind[6]*y+bind[10]*z+bind[14];
    let u=0,v=0,w=0;
    for(let k=offsets[j];k<offsets[j+1];k++){
      const h=joints[k],f=blend[k];
      u+=f*(rows[h]*a+rows[h+4]*b+rows[h+8]*c+rows[h+12]);
      v+=f*(rows[h+1]*a+rows[h+5]*b+rows[h+9]*c+rows[h+13]);
      w+=f*(rows[h+2]*a+rows[h+6]*b+rows[h+10]*c+rows[h+14]);
    }
    return p.set(u,v,w);
  };
}

// Store triangle ownership in the rest pose. Testing only buckets near a
// sightline is far cheaper than re-skinning every barb on a wheel event.
// The returned anchor is a true barycentric point, not a screen-space pin.
function indexPatches(g,owners,n){
  const index=g.index.array;
  const first=new Int32Array(n).fill(-1);
  const next=new Int32Array(index.length/3);
  for(let k=0;k<next.length;k++){
    const j=owners[index[3*k]];
    next[k]=first[j];first[j]=k;
  }
  return {first,next,index};
}

const a=new Vector3(),b=new Vector3(),c=new Vector3(),hit=new Vector3();
function pickVisible(shapes,ray,near=0){
  const p=new Vector3(),bary=new Vector3();
  let best,closest=Infinity;
  for(const {model,parts,palettes} of shapes){
    if(!model.visible)continue;
    for(const pal of palettes.values())pal.update();
    for(const part of parts){
      const {m,ids,pose,sites}=part,g=m.geometry;
      if(!m.visible||!g.index)continue;
      const fuzz=part.r*1.55;
      for(let j=0;j<ids.length;j++){
        pose(j,p);
        if(ray.distanceSqToPoint(p)>fuzz*fuzz||ray.origin.distanceTo(p)>closest+fuzz)continue;
        // The live quality tier may replace the topology during flight.
        if(sites.patches?.index!==g.index.array)sites.patches=indexPatches(g,sites.owners,ids.length);
        const {first,next,index}=sites.patches;
        for(let k=first[j];k>=0;k=next[k]){
          const i=3*k,ia=index[i],ib=index[i+1],ic=index[i+2];
          m.getVertexPosition(ia,a).applyMatrix4(m.matrixWorld);
          m.getVertexPosition(ib,b).applyMatrix4(m.matrixWorld);
          m.getVertexPosition(ic,c).applyMatrix4(m.matrixWorld);
          if(!ray.intersectTriangle(a,b,c,false,hit))continue;
          const d=ray.origin.distanceTo(hit);
          if(d>=closest||d<near||!Triangle.getBarycoord(hit,a,b,c,bary))continue;
          closest=d;
          best={object:m,faceIndex:k,face:{a:ia,b:ib,c:ic},barycoord:bary.clone(),point:hit.clone(),distance:d};
        }
      }
    }
  }
  return best;
}

export function createClearance(...models){
  const shapes=[];
  const point=new Vector3(), axis=new Vector3(), pos=new Vector3();
  const lens=new PerspectiveCamera();
  let count=0;
  for(const model of models){
    const parts=[],palettes=new Map();
    model.traverse(m=>{
      if(!m.isSkinnedMesh)return;
      const region=regions.find(([match])=>match.test(m.name));
      if(!region)return;
      const sampled=sites(m.geometry,region[1]);
      parts.push({m,ids:sampled.ids,sites:sampled,r:region[2]});count+=sampled.ids.length;
    });
    for(const part of parts){
      const {position,skinIndex,skinWeight}=part.m.geometry.attributes;
      part.pose=mount(part.m,part.ids,palettes);
      part.weight=skinWeight;part.version=skinWeight.version;part.position=position;part.skin=skinIndex;
    }
    shapes.push({model,parts,palettes});
  }
  const state={count,sampled:0,requested:0,actual:0,guard:0,zoom:1,working:0,focus:0};
  function solve(intent,pivot,aim,macro=true){
    lens.copy(intent,false);aim.copy(pivot);
    const desired=axis.subVectors(intent.position,pivot).length();
    if(desired<1e-7)axis.set(0,0,1).applyQuaternion(intent.quaternion);
    else axis.multiplyScalar(1/desired);
    const ux=axis.x,uy=axis.y,uz=axis.z;
    const wide=smooth(desired,.017,.079);
    let limit=-Infinity,sampled=0;
    let guardPart=null,offset=0;
    for(const {model,parts,palettes} of shapes){
      if(!model.visible)continue;
      // Points in this rig stay within 19 cm of the actor, including
      // the outstretched handwing. Cull the ordinary wide flight framing.
      pos.setFromMatrixPosition(model.matrixWorld);
      if(pos.distanceTo(intent.position)>.23&&pos.distanceTo(pivot)<desired-.20)continue;
      for(const palette of palettes.values())palette.update();
      for(const part of parts){
        const {m,ids,r}=part;
        if(!m.visible)continue;
        // The portrait compresses the rump and swaps its position and skin
        // buffers. Rebind on that change, including the short blend in/out.
        const {position,skinIndex,skinWeight}=m.geometry.attributes;
        if(part.weight!==skinWeight||part.version!==skinWeight.version||part.position!==position||part.skin!==skinIndex){
          part.pose=mount(m,ids,palettes);
          part.weight=skinWeight;part.version=skinWeight.version;part.position=position;part.skin=skinIndex;
        }
        const pose=part.pose;
        sampled+=ids.length;
        for(let j=0;j<ids.length;j++){
          pose(j,point);
          const x=point.x-pivot.x,y=point.y-pivot.y,z=point.z-pivot.z;
          const along=x*ux+y*uy+z*uz;
          if(along+r<=limit)continue;
          const d2=Math.max(0,x*x+y*y+z*z-along*along);
          const reach=(along+r*sec-limit)/slope;
          if(d2>reach*reach)continue;
          const far=along+capHeight(d2,r);
          const candidate=wide===1?far:MathUtils.lerp(envelope(along,d2,r,0),far,wide);
          if(candidate>limit){limit=candidate;guardPart=m.name;offset=d2;}
        }
      }
    }
    // At macro scale carry working distance around the contour. The virtual
    // dolly can keep travelling after the lens reaches its safe stand-off.
    // Never feed this correction back into OrbitControls' next drag.
    const coat=Number.isFinite(limit)?limit:0;
    const surface=Math.max(0,coat-.0056);
    const shift=surface*(1-smooth(desired,.013,.085));
    const actual=Math.max(.0025,desired+shift,coat);
    lens.position.copy(pivot).addScaledVector(axis,actual);
    lens.lookAt(pivot);
    const focal=actual-surface;
    const zoom=macro?1+1.35*(1-smooth(desired,.00235,.0085)):1;
    lens.zoom=intent.zoom*zoom;
    const pull=1-smooth(focal,.044,.095);
    aim.addScaledVector(axis,surface*pull);
    // At high magnification a distant pivot must not move the near plane
    // through feathers on the near side of the same head.
    lens.near=Math.max(.00023,Math.min(.054,focal*.12-.0036));
    lens.updateProjectionMatrix();lens.updateMatrixWorld();
    state.sampled=sampled;state.requested=desired;state.actual=actual;state.guard=coat;
    state.shield=guardPart;state.lateral=Math.sqrt(offset);
    state.zoom=lens.zoom;state.working=focal;state.focus=lens.position.distanceTo(aim);
    return lens;
  }
  return {solve,lens,state,pick:(ray,near)=>pickVisible(shapes,ray,near)};
}
