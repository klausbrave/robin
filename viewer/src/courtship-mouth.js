import {BufferAttribute, Color, MathUtils} from 'three';

const {lerp,smootherstep:ease}=MathUtils;

// Read each sculpted cutting margin in bind space. The horny bill and
// the commissure run in opposite directions across their respective UVs.
// Pick by signed position, never by matching their u values.
export function billMargins(model){
  const sides=[];
  model.traverse(m=>{
    if(!/^Bill_\|_(upper|lower)_rhamphotheca/.test(m.name)||!m.material?.name.endsWith('keratin'))return;
    const {uv,position:p}=m.geometry.attributes;
    const rows=[[],[]];
    for(let i=0;i<p.count;i++){
      const u=uv.getX(i);
      if(u>.0005&&u<.9995)continue;
      const z=p.getZ(i);
      rows[Number(z>0)].push([p.getX(i),p.getY(i),Math.abs(z)]);
    }
    if(rows.some(row=>row.length<3))return;
    for(const row of rows)row.sort((a,b)=>a[0]-b[0]);
    sides[Number(m.name.includes('lower'))]=(x,side)=>{
      const line=rows[Number(side>0)];
      let j=1;
      while(j+1<line.length && line[j][0]<x)j++;
      const a=line[j-1],b=line[j];
      const q=MathUtils.clamp((x-a[0])/Math.max(1e-10,b[0]-a[0]),0,1);
      return {y:lerp(a[1],b[1],q),width:lerp(a[2],b[2],q)};
    };
  });
  return sides;
}

// The outer fold turns inward and its free edges travel a short way under
// each cutting margin. Retain the original jaw/head skin weights. This
// keeps the edges seated when the lower jaw rotates to the peak of a call.
export function articulateOralFolds(model) {
  const lining=model.getObjectByName('Bill_|_oral_commissures_and_pharyngeal_recess');
  if(!lining)return ()=>{};
  const [top,bottom]=billMargins(model);
  if(!top||!bottom)return ()=>{};
  const original=lining.geometry,originalMat=lining.material;
  const geometry=original.clone(),material=originalMat.clone();
  const {position:p,uv}=geometry.attributes;
  const pigment=new Float32Array(3*p.count);
  const recess=new Color('#2a100d'),fold=new Color('#623121'),edge=new Color('#a65839');
  const colour=new Color();
  for(let i=0;i<p.count;i++){
    const u=Math.abs(2*uv.getX(i)-1);
    const h=1-uv.getY(i);
    const side=Math.sign(p.getZ(i))||1;
    const flex=Math.sin(Math.PI*h);
    const roll=Math.exp(-(((h-.77)/.15)**2));
    const lip=ease(u,.17,.5)*(1-ease(u,.50,.88));
    const tuck=ease(u,.52,.95);
    const rim=ease(u,.18,.57);
    // Bow the mouth corner. Pull the outer fan into the cheek as its
    // mandibular weight decreases, avoiding a straight cut across the face.
    const x=.001*(-36.78-1.23*ease(u,.015,.42)+3.97*ease(u,.39,1.)
      +flex*(.54+.57*lip+.25*tuck)-.17*roll*lip);
    const upper=top(x,side),lower=bottom(x,side);
    const maxWidth=lerp(upper.width,lower.width,h);
    const inset=.001*(.065+.045*flex+.145*tuck);
    const r=Math.min(1,.51*(u/.49)+.49*ease(u,.045,.55));
    const width=(maxWidth-inset)*r;
    const y=lerp(upper.y+.000031,lower.y-.000031,h)
      +flex*(.000072*(.66-rim)+.000053*lip*Math.sin(8*h+.85*u));
    p.setXYZ(i,x,y,side*width);
    colour.copy(recess).lerp(fold,lip*(.96-.43*flex))
      .lerp(edge,lip*(.27*roll+.16*(1-flex)));
    colour.multiplyScalar((1-.74*tuck)*(.82+.084*Math.sin(u*70+h*9)));
    colour.toArray(pigment,3*i);
  }
  p.needsUpdate=true;
  geometry.setAttribute('color',new BufferAttribute(pigment,3));
  geometry.deleteAttribute('normal');geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  material.color.set(0xffffff);
  material.map=null;material.vertexColors=true;material.roughness=.49;
  lining.geometry=geometry;lining.material=material;
  return ()=>{
    lining.geometry=original;lining.material=originalMat;
    geometry.dispose();material.dispose();
  };
}
