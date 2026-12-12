import {BufferGeometry,DoubleSide,Float32BufferAttribute,Mesh,MeshBasicMaterial,Vector3} from 'three';

// The distant sky probe is only 512 x 256. Model the much closer layer of
// twigs in front of it in world space. They are resolved by the reflected
// rays even when the long lens cannot resolve them in the background.
// One batched mesh is visible to the probe only during a refresh.
export function makeReflectedGrove(seed=22194){
  const V=Vector3,{cos,sin,PI}=Math;
  const uniform=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  const around=()=>uniform()-.5;
  const xyz=[],col=[],tri=[];
  const vertical=new V(0,1,0);
  function vertex(p,r,g,b){
    xyz.push(p.x,p.y,p.z);col.push(r,g,b);return col.length/3-1;
  }
  function leaf(p,angle,k){
    const d=new V(sin(angle),around()*.77-.15,cos(angle)).normalize();
    const w=new V(cos(angle),around(),-sin(angle)).normalize();
    const L=(.064+.093*uniform())*k,b=L*(.16+.18*uniform());
    const c=p.clone().addScaledVector(d,.45*L);
    const gain=.014+.099*uniform()**3;
    const point=(v,t)=>vertex(v,gain*t*.61,gain*t,gain*t*.23);
    const root=point(p,.48),tip=point(p.clone().addScaledVector(d,L),1.39);
    const mid=point(c.clone().addScaledVector(vertical,b*.28),1.);
    const a=point(c.clone().addScaledVector(w,b),.57);
    const z=point(c.clone().addScaledVector(w,-b),1.18);
    tri.push(root,a,mid,mid,a,tip,root,mid,z,mid,tip,z);
  }
  function shoot(a,d,len,width,depth){
    const lateral=new V().crossVectors(d,vertical).normalize();
    const up=new V().crossVectors(lateral,d).normalize();
    const b=a.clone().addScaledVector(d,len);
    const sides=5;
    for(let k=0;k<sides;k++){
      const angle=2*PI*k/sides;
      const delta=lateral.clone().multiplyScalar(cos(angle)).addScaledVector(up,sin(angle));
      const j=vertex(a.clone().addScaledVector(delta,width),.009,.006,.004);
      vertex(b.clone().addScaledVector(delta,width*.70),.012,.009,.006);
      const f=k+1===sides?j+2-2*sides:j+2;
      tri.push(j,j+1,f,f,j+1,f+1);
    }
    if(depth<=2){
      const n=depth===2?5:depth===1?9:13;
      let angle=uniform()*PI;
      for(let i=0;i<n;i++){
        const pos=a.clone().lerp(b,(i+.85*uniform())/n);
        angle+=2.23+.44*around();
        leaf(pos,angle,.72+uniform()*.72);
      }
    }
    if(depth>0)for(const sign of [-1,1]){
      const u=d.clone().addScaledVector(lateral,sign*(.16+.76*uniform()))
        .addScaledVector(up,.83*around()).normalize();
      const l=len*(.49+.30*uniform());
      shoot(a.clone().lerp(b,sign<0?.65+.33*uniform():1),u,l,width*(.41+.23*uniform()),depth-1);
    }
  }
  for(let i=0;i<17;i++){
    const angle=(i+.27*around())*2*PI/17,range=2.1+1.74*uniform();
    const x=sin(angle),z=cos(angle);
    const root=new V(range*x,.46+uniform()*1.08,range*z);
    const lean=around()*1.03;
    const d=new V(-.47*x+lean*z,.56+.54*uniform(),-.47*z-lean*x).normalize();
    shoot(root,d,.74+.83*uniform(),.021+.039*uniform(),5);
  }
  // The nearer hawthorn sprays grow either side of the perch. They
  // provide parallax against the high, soft crown behind them.
  shoot(new V(1.09,-.064,1.36),new V(-.51,.77,-.34).normalize(),1.03,.069,5);
  shoot(new V(-1.48,-.053,1.19),new V(.54,.79,.18).normalize(),1.21,.051,5);
  shoot(new V(-.27,1.04,1.24),new V(-.72,.44,-.37).normalize(),.46,.014,4);
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(xyz,3));
  g.setAttribute('color',new Float32BufferAttribute(col,3));g.setIndex(tri);
  const m=new MeshBasicMaterial({vertexColors:true,toneMapped:false,side:DoubleSide});
  const tree=new Mesh(g,m);
  tree.name='Fine woodland reflected in the eye';
  return {tree,dispose(){tree.removeFromParent();g.dispose();m.dispose();}};
}
