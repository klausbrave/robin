// Build a relief surface on the source primitive's own UV chart and deformation rig.
import * as THREE from 'three';

const { Vector3 } = THREE;
const fraction = x => x - Math.floor(x);
export const vaneCoordinates = (u, v) => [fraction(4 * u) * 3.2 - 1.6, fraction(2 * (1 - v)) * 1.24 - .08];

export function makeChart(owner, faces, coordinates, attribute) {
  const g = owner.geometry, idx = g.index, uv = g.attributes[attribute??(coordinates?'uv1':'uv')];
  const triangles = [], bins = Array.from({length: 12}, () => []);
  const tubeBins=coordinates?null:Array.from({length:12*16},()=>[]);
  for (const face of faces) {
    const ids = [idx.getX(face), idx.getX(face + 1), idx.getX(face + 2)];
    const corners = ids.map(i => coordinates ? coordinates(uv.getX(i), uv.getY(i)) : [uv.getX(i), uv.getY(i)]);
    const [[x,y],[x1,y1],[x2,y2]] = corners;
    const dx1=x1-x, dy1=y1-y, dx2=x2-x, dy2=y2-y, det=dx1*dy2-dx2*dy1;
    if (Math.abs(det)<1e-10) continue;
    const tri={ids,x,y,dx1,dy1,dx2,dy2,det};
    triangles.push(tri);
    const lo=Math.max(0,Math.floor(Math.min(y,y1,y2)*12)-1);
    const hi=Math.min(11,Math.floor(Math.max(y,y1,y2)*12)+1);
    for(let b=lo;b<=hi;b++){
      bins[b].push(tri);
      if(tubeBins){
        const left=Math.max(0,Math.floor(Math.min(x,x1,x2)*16)-1),right=Math.min(15,Math.floor(Math.max(x,x1,x2)*16)+1);
        for(let c=left;c<=right;c++)tubeBins[b*16+c].push(tri);
      }
    }
  }
  function at(x,y,wrap=false) {
    if (wrap) x=fraction(x);
    const row=THREE.MathUtils.clamp(Math.floor(y*12),0,11);
    const group=wrap&&tubeBins?tubeBins[row*16+THREE.MathUtils.clamp(Math.floor(x*16),0,15)]:bins[row];
    let best, weights, error=Infinity;
    for(const t of group.length?group:triangles) {
      const b=((x-t.x)*t.dy2-(y-t.y)*t.dx2)/t.det;
      const c=(t.dx1*(y-t.y)-t.dy1*(x-t.x))/t.det;
      const a=1-b-c;
      const excess=Math.max(0,-a,-b,-c);
      if(excess>=error) continue;
      best=t;error=excess;
      const aa=Math.max(0,a),bb=Math.max(0,b),cc=Math.max(0,c),sum=aa+bb+cc;
      weights=[aa/sum,bb/sum,cc/sum];
      if(excess<1e-5) break;
    }
    if(!best) return null;
    const read=(attr,out)=>{
      out.set(0,0,0);
      for(let i=0;i<3;i++) {
        const j=best.ids[i],w=weights[i];
        out.x+=w*attr.getX(j);out.y+=w*attr.getY(j);out.z+=w*attr.getZ(j);
      }
      return out;
    };
    return {ids:best.ids,weights,read,p:read(g.attributes.position,new Vector3()),n:read(g.attributes.normal,new Vector3()).normalize()};
  }
  return {at};
}

export function reliefBuilder(owner) {
  const geo=owner.geometry,attrs=geo.attributes;
  const pos=[],norm=[],uv=[],col=[],bones=[],skin=[],indices=[],samples=[];
  const shapes=(geo.morphAttributes.position||[]).map(()=>[]);
  // Barycentric interpolation at the base of each raised strand. Keep
  // all four states so the lit side can change when the web lifts.
  const sky=attrs.shoulderVisibility,light=sky?[]:null;
  // Each section of a fibre has several vertices on the same anchor.
  // Resolve its material, bones, occlusion and shape keys once. Only the
  // lateral offset, section normal and pigment gain vary between vertices.
  const joints=new Uint16Array(12),weights=new Float64Array(12);
  const skyBytes=new Uint8Array(4);
  const deltas=shapes.map(()=>new Vector3());
  let lastIds,lastWeights,u,v,r,g,b;
  function prepare(a) {
    lastIds=a.ids;lastWeights=a.weights;
    u=v=r=g=b=0;
    let count=0;
    for(let j=0;j<3;j++){
      const i=a.ids[j],w=a.weights[j];
      u+=w*attrs.uv.getX(i);v+=w*attrs.uv.getY(i);
      r+=w*(attrs.color?.getX(i)??1);g+=w*(attrs.color?.getY(i)??1);b+=w*(attrs.color?.getZ(i)??1);
      for(let l=0;l<4;l++){
        const sw=w*attrs.skinWeight.getComponent(i,l);
        if(sw<=1e-6)continue;
        const joint=attrs.skinIndex.getComponent(i,l);
        let k=0;
        while(k<count&&joints[k]!==joint)k++;
        if(k===count){joints[k]=joint;weights[k]=sw;count++;}
        else weights[k]+=sw;
      }
    }
    // The first appearance wins a tie, just as in a stable descending
    // sort. Three source corners can contribute at most twelve joints.
    for(let i=1;i<count;i++){
      const joint=joints[i],weight=weights[i];
      let slot=i;
      while(slot&&weights[slot-1]<weight){
        weights[slot]=weights[slot-1];joints[slot]=joints[slot-1];slot--;
      }
      weights[slot]=weight;joints[slot]=joint;
    }
    for(let i=count;i<4;i++){joints[i]=0;weights[i]=0;}
    const sum=weights[0]+weights[1]+weights[2]+weights[3]||1;
    for(let j=0;j<4;j++)weights[j]/=sum;
    if(sky)for(let c=0;c<4;c++){
      let val=0;
      for(let j=0;j<3;j++)val+=a.weights[j]*sky.getComponent(a.ids[j],c);
      skyBytes[c]=Math.round(255*THREE.MathUtils.clamp(val,0,1));
    }
    for(let j=0;j<shapes.length;j++)a.read(geo.morphAttributes.position[j],deltas[j]);
  }
  function vertex(a,offset,normal,gain=1) {
    const k=pos.length/3;
    if(k%983===0)samples.push({index:k,ids:a.ids,weights:a.weights});
    if(lastIds!==a.ids||lastWeights!==a.weights)prepare(a);
    pos.push(a.p.x+offset.x,a.p.y+offset.y,a.p.z+offset.z);
    norm.push(normal.x,normal.y,normal.z);
    uv.push(u,v);
    if(sky)light.push(skyBytes[0],skyBytes[1],skyBytes[2],skyBytes[3]);
    if(typeof gain==='number')col.push(r*gain,g*gain,b*gain);
    else col.push(r*gain[0],g*gain[1],b*gain[2]);
    bones.push(joints[0],joints[1],joints[2],joints[3]);
    skin.push(weights[0],weights[1],weights[2],weights[3]);
    for(let j=0;j<shapes.length;j++){
      const d=deltas[j];
      if(geo.morphTargetsRelative)shapes[j].push(d.x,d.y,d.z);
      else shapes[j].push(d.x+offset.x,d.y+offset.y,d.z+offset.z);
    }
    return k;
  }
  function quad(a,b,c,d){
    // Each chart can have its own handedness, and opposite feet are mirrored.
    // Front-facing winding must agree with the interpolated skin normal.
    const ia=a*3,ib=b*3,id=d*3;
    const bx=pos[ib]-pos[ia],by=pos[ib+1]-pos[ia+1],bz=pos[ib+2]-pos[ia+2];
    const dx=pos[id]-pos[ia],dy=pos[id+1]-pos[ia+1],dz=pos[id+2]-pos[ia+2];
    const sign=(by*dz-bz*dy)*norm[ia]+(bz*dx-bx*dz)*norm[ia+1]+(bx*dy-by*dx)*norm[ia+2];
    if(sign<0)indices.push(a,d,b,b,d,c);else indices.push(a,b,d,b,c,d);
  }
  function mesh(name,material){
    if(!indices.length)return null;
    const g=new THREE.BufferGeometry();
    for(const [key,values,size] of [['position',pos,3],['normal',norm,3],['uv',uv,2],['color',col,3],['skinWeight',skin,4]])
      g.setAttribute(key,new THREE.Float32BufferAttribute(values,size));
    g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(bones,4));g.setIndex(indices);
    if(sky)g.setAttribute('shoulderVisibility',new THREE.Uint8BufferAttribute(light,4,true));
    g.morphTargetsRelative=geo.morphTargetsRelative;
    if(shapes.length)g.morphAttributes.position=shapes.map(a=>new THREE.Float32BufferAttribute(a,3));
    const m=new THREE.SkinnedMesh(g,material);m.name=name;
    // As a child, the relief follows the source mesh's node transform exactly.
    owner.add(m);m.bindMode=owner.bindMode;m.bind(owner.skeleton,owner.bindMatrix);
    m.morphTargetInfluences=owner.morphTargetInfluences;m.morphTargetDictionary=owner.morphTargetDictionary;
    m.userData.attachmentSamples=samples;
    m.frustumCulled=false;m.castShadow=false;m.receiveShadow=owner.receiveShadow;
    return m;
  }
  return {vertex,quad,mesh};
}

export function reliefMaterial(source, roughness) {
  return new THREE.MeshStandardMaterial({
    color:source.color?.clone()??0xffffff, map:source.map??null,
    vertexColors:true,roughness,metalness:0,side:THREE.DoubleSide,
    transparent:true,opacity:0,depthWrite:false,
  });
}

// Clay inspection keeps the actual relief and LOD weights, while giving the
// dynamically created meshes the same neutral surface as the source bird.
export function setReliefClay(mesh,enabled) {
  const material=mesh.material;
  if(!material.userData.originalFinish)
    material.userData.originalFinish={color:material.color.clone(),map:material.map};
  const finish=material.userData.originalFinish;
  if(material.vertexColors===!enabled)return;
  material.color.copy(finish.color);
  if(enabled)material.color.set(0xb4afa5);
  material.vertexColors=!enabled;material.map=enabled?null:finish.map;
  material.needsUpdate=true;
}
