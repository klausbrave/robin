import {BufferGeometry, Float32BufferAttribute, MathUtils, Uint16BufferAttribute, Vector3} from 'three';

// Invert the 2D registration in source/feathers.py:mantle_point.
// The compact wing and deployed airfoil already share this 9 x 3 cage.
// Bind the dense shoulder vanes to the same moving rails as the coverts.
const edge=[
  [0,291,312],[.04,265,360],[.105,248,390],[.20,242,420],[.32,252,452],[.46,279,488],
  [.60,323,516],[.74,400,565],[.85,465,590],[.94,541,606],[1,607,611],
];
const lead=[-9,-12.3,-15.6,-17.4,-17.8,-17,-15.2,-12.7,-9.5];
const chord=[15,22,28.3,32,32.8,30.4,25.8,19.9,11.2];
const {sin,PI,abs,min,max,floor}=Math,{lerp,clamp,smoothstep}=MathUtils;
const phaseName='Mantle follows wrist';

function rails(skeleton,side) {
  const {bones,boneInverses}=skeleton;
  return Array.from({length:27},(_,k)=>{
    const i=floor(k/3),j=k%3,u=i/8,v=j*.5;
    const name='Covert_mantle_0'+(i+1)+(j+1)+(side>0?'L':'R');
    const id=bones.findIndex(b=>b.name===name);
    if(id<0)return null;
    const rest=new Vector3().setFromMatrixPosition(boneInverses[id].clone().invert()).multiplyScalar(1e3);
    const open=new Vector3(lead[i]+chord[i]*(1-v),
      64.7+.95*sin(PI*u)+2*sin(PI*v)-.40*v,side*(10.2+68.6*u+(.65+1.2*u)*v));
    return {id,bone:bones[id],rest,open,delta:open.clone().sub(rest)};
  });
}

function retarget(mesh,grids){
  const geometry=mesh.geometry;
  if(geometry.userData.mantleRegistered)return;
  const {position,normal}=geometry.attributes,n=position.count;
  const skin=new Uint16BufferAttribute(new Uint16Array(n*4),4);
  const blend=new Float32BufferAttribute(new Float32Array(n*4),4);
  const shift=new Float32BufferAttribute(new Float32Array(n*3),3);
  const opened=position.clone(),p=new Vector3(),base=new Vector3(),dest=new Vector3();
  const floorSheet=mesh.name.startsWith('Folded_scapulars');
  for(let i=0;i<n;i++){
    p.fromBufferAttribute(position,i).multiplyScalar(1e3);
    const side=p.z>0?1:-1,grid=grids[side];
    const u=clamp((p.x/.099+135)/628,0,1);
    let j=1;while(j<edge.length-1&&edge[j][0]<u)j++;
    const lo=edge[j-1],hi=edge[j],k=(u-lo[0])/(hi[0]-lo[0]);
    const top=lerp(lo[1],hi[1],k),bottom=lerp(lo[2],hi[2],k);
    const v=clamp((940-p.y/.099-top)/max(5,bottom-top),-.012,1.018);
    const row=min(7,floor(8*u)),col=v>.5?1:0,id=row*3+col;
    const a=8*u-row,b=clamp(2*v-col,0,1);
    const w=[(1-a)*(1-b),a*(1-b),(1-a)*b,a*b];
    const ns=[grid[id],grid[id+3],grid[id+1],grid[id+4]];
    skin.setXYZW(i,ns[0].id,ns[1].id,ns[2].id,ns[3].id);
    blend.setXYZW(i,...w);
    base.set(0,0,0);dest.set(0,0,0);
    for(let r=0;r<4;r++){
      base.addScaledVector(ns[r].delta,w[r]);
      dest.addScaledVector(ns[r].open,w[r]);
    }
    // Keep the free margins above the carrier. Rotate outward relief into
    // dorsal relief as the carpus opens. The registration sheet stays under.
    const crown=22+2.4*sin(PI*u)-11.65*smoothstep(u,.4,1);
    const hill=max(0,sin(PI*v))**.64*max(0,sin(PI*u))**.4;
    const h=abs(p.z)-crown+3.3*(1-hill);
    dest.y+=floorSheet?-.61:clamp(.84+h*.42,-.45,1.84);
    dest.x-=clamp(lerp(chord[row],chord[row+1],a)*(v-clamp(v,0,1)),-.5,.5);
    opened.setXYZ(i,dest.x*.001,dest.y*.001,dest.z*.001);
    dest.sub(base).sub(p).multiplyScalar(.001).toArray(shift.array,3*i);
  }
  geometry.setAttribute('skinIndex',skin);geometry.setAttribute('skinWeight',blend);
  const deployed=new BufferGeometry();
  deployed.setIndex(geometry.index);deployed.setAttribute('position',opened);
  deployed.computeVertexNormals();
  const dn=deployed.getAttribute('normal');
  // Meshopt stores the source normals as signed normalized shorts. Read
  // through the accessors before subtracting them from floating-point data.
  for(let i=0;i<n;i++){
    dn.setXYZ(i,dn.getX(i)-normal.getX(i),dn.getY(i)-normal.getY(i),dn.getZ(i)-normal.getZ(i));
  }
  shift.name=dn.name=phaseName;
  geometry.morphTargetsRelative=true;
  const shapes=geometry.morphAttributes;
  shapes.position??=[];shapes.normal??=[];
  while(shapes.normal.length<shapes.position.length)shapes.normal.push(new Float32BufferAttribute(new Float32Array(n*3),3));
  const slot=shapes.position.push(shift)-1;shapes.normal.push(dn);
  // Keep existing references alive for the local posture and ruffle driver.
  mesh.morphTargetDictionary??={};mesh.morphTargetInfluences??=[];
  mesh.morphTargetDictionary[phaseName]=slot;mesh.morphTargetInfluences[slot]=0;
  geometry.deleteAttribute('tangent');
  geometry.computeBoundingBox();geometry.computeBoundingSphere();
  geometry.userData.mantleRegistered=true;
}

export function bindShoulderLattice(model){
  const meshes=[];
  model.traverse(m=>{
    if(m.isSkinnedMesh&&/^Folded_(wing_.*overlapping_|scapulars_.*lateral)/.test(m.name))meshes.push(m);
  });
  if(!meshes.length)return null;
  const skeleton=meshes[0].skeleton,grids={1:rails(skeleton,1),'-1':rails(skeleton,-1)};
  if(Object.values(grids).some(g=>g.includes(null)))return null;
  for(const mesh of meshes)retarget(mesh,grids);
  const sensors=Object.values(grids).map(grid=>{
    const {bone,rest,open}=grid[24],parent=skeleton.bones.indexOf(bone.parent);
    const transform=p=>p.clone().multiplyScalar(.001).applyMatrix4(skeleton.boneInverses[parent]);
    const a=transform(rest),d=transform(open).sub(a);
    const origin=a.dot(d),scale=1/d.lengthSq();
    return ()=>clamp((bone.position.dot(d)-origin)*scale,0,1);
  });
  return ()=>{
    const phase=(sensors[0]()+sensors[1]())*.5;
    for(const mesh of meshes)mesh.morphTargetInfluences[mesh.morphTargetDictionary[phaseName]]=phase;
    return phase;
  };
}
