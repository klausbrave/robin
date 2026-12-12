import {Float32BufferAttribute, MathUtils, Vector3} from 'three';

// The source digit rig has one metatarsophalangeal control per toe. Add
// interphalangeal bending in bind space so the keratin claw follows the
// distal phalanx. The scutella on the other material follow the same centres.
export function createPedalFlexion(model, legs) {
  const root=model.getObjectByName('Hindlimbs_|_scutella,_anisodactyl_feet_and_claws')
    ?? model.getObjectByName('Hindlimbs | scutella, anisodactyl feet and claws');
  if (!root) return ()=>{};
  const digits=new Map(legs.flatMap(leg=>leg.digits.map(bone=>[bone,{points:[],side:leg.sign,hallux:bone===leg.digits[0]}])));
  const meshes=[];
  const vertex=new Vector3(), delta=new Vector3();
  root.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return;
    const {position,skinIndex}=mesh.geometry.attributes;
    const matches=new Map(mesh.skeleton.bones.flatMap((bone,i)=>digits.has(bone)?[[i,digits.get(bone)]]:[]));
    meshes.push({mesh,matches});
    for(let i=0;i<position.count;i++){
      const joint=skinIndex.getX(i),digit=matches.get(joint);
      if(!digit)continue;
      if(!digit.root)digit.root=new Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[joint].clone().invert()).applyMatrix4(mesh.bindMatrix.clone().invert());
      digit.points.push(new Vector3().fromBufferAttribute(position,i));
    }
  });
  for(const digit of digits.values()){
    if(!digit.points.length)continue;
    const rows=digit.points.map(p=>({p,d:p.distanceTo(digit.root)})).sort((a,b)=>a.d-b.d);
    digit.length=rows[rows.length-1].d;
    function centre(at){
      const band=rows.filter(row=>Math.abs(row.d/digit.length-at)<.045);
      if(!band.length)return rows.reduce((a,b)=>Math.abs(a.d/digit.length-at)<Math.abs(b.d/digit.length-at)?a:b).p;
      return band.reduce((sum,row)=>sum.add(row.p),new Vector3()).multiplyScalar(1/band.length);
    }
    digit.middle=centre(.41); digit.distal=centre(.72);
    delta.subVectors(centre(.97),digit.root);
    digit.axis=new Vector3(delta.z,0,-delta.x).normalize();
    delete digit.points;
  }
  const shapes=[];
  for(const {mesh,matches} of meshes){
    const geometry=mesh.geometry, {position,normal,skinIndex}=geometry.attributes;
    if(geometry.morphAttributes.position?.length)continue;
    geometry.morphTargetsRelative=true;
    geometry.morphAttributes.position=[];geometry.morphAttributes.normal=[];
    for(const side of [1,-1]){
      const offsets=new Float32Array(position.count*3), normals=new Float32Array(position.count*3);
      for(let i=0;i<position.count;i++){
        const digit=matches.get(skinIndex.getX(i));
        if(!digit?.length || digit.side!==side)continue;
        vertex.fromBufferAttribute(position,i);
        const s=vertex.distanceTo(digit.root)/digit.length;
        // The bind pose already wraps around the rail. Unbend it as
        // the foot trails, especially the tightly arched rear toe.
        const mid=(digit.hallux?-.53:-.375)*MathUtils.smootherstep(s,.34,.48);
        const tip=(digit.hallux?-.42:-.31)*MathUtils.smootherstep(s,.65,.79);
        // Rotate the free phalanx first, then carry it with the middle joint.
        delta.copy(vertex).sub(digit.distal).applyAxisAngle(digit.axis,tip).add(digit.distal);
        delta.sub(digit.middle).applyAxisAngle(digit.axis,mid).add(digit.middle).sub(vertex).toArray(offsets,3*i);
        vertex.fromBufferAttribute(normal,i);
        delta.copy(vertex).applyAxisAngle(digit.axis,mid+tip).sub(vertex).toArray(normals,3*i);
      }
      geometry.morphAttributes.position.push(new Float32BufferAttribute(offsets,3));
      geometry.morphAttributes.normal.push(new Float32BufferAttribute(normals,3));
    }
    mesh.updateMorphTargets();shapes.push(mesh.morphTargetInfluences);
  }
  return (side,amount)=>{for(const weights of shapes)weights[side===1?0:1]=amount;};
}
