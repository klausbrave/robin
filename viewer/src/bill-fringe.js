import {BufferGeometry,Color,DoubleSide,Float32BufferAttribute,MeshStandardMaterial,Uint16BufferAttribute} from 'three';

// Short, warm feather filaments cover the blunt intersection of face and
// horn. Sparse, longer rictal bristles project forwards over these. Both
// fields are bound to the skull, clear of the rotating lower mandible.
export function billFringe(mesh){
  const head=mesh.skeleton.bones.findIndex(b=>b.name==='Head');
  if(head<0)throw new Error('Rictal bristles require the head joint');
  let seed=4501;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const points=[],colours=[],skin=[],weights=[],index=[];
  const {sin,cos,PI}=Math;
  const colour=new Color();
  for(const side of [-1,1])for(let k=0;k<305;k++){
    const bristle=k<6;
    const a=rnd(),h=bristle?77.35+.79*a:77.21+2.39*a;
    const z=bristle?2.25+rnd()*1.9:1.77+.86*rnd()-1.29*a**3;
    const x=-36.45+.049*z*z+.19*rnd();
    const length=bristle?1.77+rnd()*1.44:.36+rnd()*.60+.14*a;
    const sweep=bristle?-.19+.57*rnd():.074+.22*rnd();
    const arc=bristle?.35-.59*rnd():.027+.14*rnd();
    const fall=bristle?.22-.34*rnd():-.06-.28*rnd();
    const radius=bristle?.010+.006*rnd():.008+.011*rnd();
    const ink=rnd();
    if(bristle)colour.set('#3f3026');
    else colour.setHSL(.052+.028*rnd(),.65+.29*rnd(),.34+.19*ink);
    const n=bristle?8:4;
    for(let j=0;j<=n;j++){
      const t=j/n,w=radius*(1.01-t*t);
      const y=h+t*fall+arc*sin(t*PI*.88);
      const depth=side*(z+t*sweep+.11*t*t);
      for(let c=0;c<3;c++){
        const angle=c*2*PI/3+k;
        const light=(.47+.53*t)*(.76+.22*sin(angle));
        const i=points.length/3;
        points.push((x-t*length)*.001,(y+w*sin(angle))*.001,(depth+w*cos(angle))*.001);
        colours.push(colour.r*light,colour.g*light,colour.b*light);
        weights.push(1,0,0,0);skin.push(head,0,0,0);
        const next=c===2?i-2:i+1;
        if(j)index.push(i-3,next-3,i,i,next-3,next);
      }
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(points,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colours,3));
  geometry.setAttribute('skinIndex',new Uint16BufferAttribute(skin,4));
  geometry.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  mesh.geometry=geometry;
  mesh.material=new MeshStandardMaterial({name:'Rictal bristles and nasal fringe',vertexColors:true,side:DoubleSide,roughness:.79});
}
