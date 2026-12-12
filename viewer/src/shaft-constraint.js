import {Float32BufferAttribute,Vector3,MathUtils} from 'three';

// A linear blend between two well-fitted arcs shortens the centreline in
// between. Integrate corrections once in the material frame. Three scalar
// weights then apply them to web, rachis and any attached filament shapes.
const modes=['Fold arclength','Load arclength','Fold load coupling'];
const bendKey='Flight feather bend',openKey='Folded remiges unfurl';
const v=(attr,i)=>new Vector3().fromBufferAttribute(attr,i);
function integrate(samples,f,bend){
  const fix=new Vector3(),prev=new Vector3(),delta=new Vector3();
  return samples.map(({flat,open,load},i)=>{
    const p=flat.clone().lerp(open,f).addScaledVector(load,bend);
    if(i){
      const a=samples[i-1];
      const length=MathUtils.lerp(flat.distanceTo(a.flat),open.distanceTo(a.open),f);
      delta.subVectors(p,prev);
      if(delta.lengthSq()>1e-16)fix.addScaledVector(delta,length/delta.length()-1);
    }
    prev.copy(p);return fix.clone();
  });
}
function solve(meshes){
  const paths=new Map();
  for(const mesh of meshes){
    const g=mesh.geometry,{position,flightChart:chart}=g.attributes;
    const shapes=g.morphAttributes.position,dict=mesh.morphTargetDictionary;
    for(let i=0;i<chart.count;i++){
      if(Math.abs(chart.getX(i))>.006)continue;
      const id=chart.getZ(i),t=chart.getY(i);
      const flat=v(position,i),open=v(shapes[dict[openKey]],i).add(flat);
      const load=v(shapes[dict[bendKey]],i);
      if(!paths.has(id))paths.set(id,[]);
      paths.get(id).push({flat,open,load,t});
    }
  }
  const fields=new Map();
  for(const [id,points] of paths){
    points.sort((a,b)=>a.t-b.t);
    const fold=integrate(points,.5,0),up=integrate(points,1,1),down=integrate(points,1,-1);
    const packed=integrate(points,0,1),back=integrate(points,0,-1);
    fields.set(id,points.map(({t},i)=>{
      const shear=up[i].clone().sub(down[i]).multiplyScalar(.5);
      const arc=up[i].clone().add(down[i]).multiplyScalar(.5);
      const cross=packed[i].clone().sub(back[i]).multiplyScalar(.5).sub(shear);
      return {t,fix:[shear,fold[i],arc,cross]};
    }));
  }
  return fields;
}

export function constrainShafts(primaries,secondaries,quills){
  const fields=solve([primaries,secondaries]);
  for(const mesh of [primaries,secondaries,quills]){
    const g=mesh.geometry,chart=g.attributes.flightChart,dict=mesh.morphTargetDictionary;
    const attrs=[g.morphAttributes.position[dict[bendKey]]];
    for(const label of modes){
      const slot=g.morphAttributes.position.length;
      const next=new Float32BufferAttribute(new Float32Array(chart.count*3),3);
      next.name=label;attrs.push(next);
      g.morphAttributes.position.push(next);
      g.morphAttributes.normal.push(new Float32BufferAttribute(new Float32Array(chart.count*3),3));
      dict[label]=slot;mesh.morphTargetInfluences[slot]=0;
    }
    const correction=new Vector3();
    for(let i=0;i<chart.count;i++){
      const field=fields.get(chart.getZ(i)),t=chart.getY(i);
      let hi=field.length-1,lo=0;
      while(hi>lo+1){const m=(hi+lo)>>1;if(field[m].t<t)lo=m;else hi=m;}
      const a=field[lo],b=field[hi],f=MathUtils.clamp((t-a.t)/Math.max(1e-7,b.t-a.t),0,1);
      for(let j=0;j<attrs.length;j++){
        const attr=attrs[j];
        correction.copy(a.fix[j]).lerp(b.fix[j],f);
        attr.setXYZ(i,attr.getX(i)+correction.x,attr.getY(i)+correction.y,attr.getZ(i)+correction.z);
      }
    }
  }
}

function weights(a,i=0){
  const b=a[i],f=a[i+2];
  a[i+3]=4*f*(1-f);
  a[i+4]=b*b;
  a[i+5]=b*(1-f);
}
export function driveShafts(model,clips=[]){
  const meshes=['Primaries','Secondaries_and_tertials','Flight_feather_shafts_|_primaries_and_secondaries']
    .map(name=>model.getObjectByName(name)).filter(m=>m?.morphTargetDictionary?.[modes[0]]===3);
  const slots=meshes.map(m=>m.morphTargetInfluences);
  const names=new Set(meshes.map(m=>m.name+'.morphTargetInfluences'));
  // Mixer bindings copy an entire array. Match their stride before the
  // first clip is bound, including idle and the zero-duration still clips.
  for(const clip of clips)for(const track of clip.tracks){
    if(!names.has(track.name)||track.getValueSize()!==3)continue;
    const values=new Float32Array(track.times.length*6);
    for(let i=0;i<track.times.length;i++){
      values.set(track.values.subarray(i*3,i*3+3),i*6);
      weights(values,i*6);
    }
    track.values=values;
  }
  return ()=>{for(const a of slots)weights(a);};
}
