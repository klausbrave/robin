import {
  DataTexture, DoubleSide, Float32BufferAttribute, LinearFilter, MathUtils,
  MeshStandardMaterial, RepeatWrapping, RGFormat, Vector3,
} from 'three';
import {reliefBuilder} from './macro-surface.js';

// Recover the authored annular rows from the indexed socket. The exported
// primitive has UV/normal seams, so connect them by their bind positions.
function socketChart(mesh, center, normal) {
  const geometry=mesh.geometry, p=geometry.attributes.position, index=geometry.index;
  const unique=new Map(), ids=[], vertices=[], edges=new Map(), neighbors=[];
  const v=new Vector3(), horizontal=new Vector3(1,0,0).addScaledVector(normal,-normal.x).normalize();
  const up=new Vector3(0,1,0).addScaledVector(normal,-normal.y).addScaledVector(horizontal,-horizontal.y).normalize();
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i);
    const k=[v.x,v.y,v.z].map(x=>Math.round(x*1e8)).join(',');
    if(!unique.has(k)){
      unique.set(k,vertices.length);v.sub(center);const x=v.dot(horizontal),y=v.dot(up);
      vertices.push({id:i,a:Math.atan2(y,x),r:Math.hypot(x,y)});neighbors.push([]);
    }
    ids[i]=unique.get(k);
  }
  for(let i=0;i<index.count;i+=3){
    const tri=[0,1,2].map(k=>ids[index.getX(i+k)]);
    for(let k=0;k<3;k++){
      const a=tri[k],b=tri[(k+1)%3];if(a===b)continue;
      const id=Math.min(a,b)*vertices.length+Math.max(a,b);
      if(!edges.has(id)){edges.set(id,[a,b,0]);neighbors[a].push(b);neighbors[b].push(a);}
      edges.get(id)[2]++;
    }
  }
  const border=new Map();
  for(const [a,b,n] of edges.values())if(n===1){
    if(!border.has(a))border.set(a,[]);if(!border.has(b))border.set(b,[]);
    border.get(a).push(b);border.get(b).push(a);
  }
  const loops=[],seen=new Set();
  for(const k of border.keys()){
    if(seen.has(k))continue;const loop=[k];seen.add(k);
    for(const a of loop)for(const b of border.get(a)){if(!seen.has(b)){seen.add(b);loop.push(b);}}
    loops.push(loop);
  }
  if(loops.length!==2)return null;
  const meanR=row=>row.reduce((sum,i)=>sum+vertices[i].r,0)/row.length;
  const inner=loops.sort((a,b)=>meanR(a)-meanR(b))[0];
  const levels=new Int16Array(vertices.length).fill(-1),rows=[inner];
  for(const i of inner)levels[i]=0;
  for(let j=0;j<rows.length;j++){
    const next=[];
    for(const a of rows[j])for(const b of neighbors[a])if(levels[b]===-1){levels[b]=j+1;next.push(b);}
    if(next.length)rows.push(next);
  }
  if(rows.length<3 || rows.some(row=>row.length!==inner.length))return null;
  const vcoord=Float32Array.from(ids,k=>levels[k]/(rows.length-1));
  geometry.setAttribute('socketSpan',new Float32BufferAttribute(vcoord,1));
  for(const row of rows)row.sort((a,b)=>vertices[a].a-vertices[b].a);
  const circle=2*Math.PI;
  // A row can cross the -pi seam one sample sooner than its neighbour.
  // Resolve those connections once, before laying down the feather fans.
  const upper=rows.slice(0,-1).map((row,j)=>row.map(id=>{
    const line=rows[j+1],count=line.length,a=vertices[id].a;
    const expected=Math.floor((a+Math.PI)/circle*count);
    let best=0,dist=Infinity;
    for(let n=expected-2;n<=expected+2;n++){
      const k=(n+count)%count,other=vertices[line[k]].a;
      const d=Math.abs(Math.atan2(Math.sin(other-a),Math.cos(other-a)));
      if(d<dist){dist=d;best=k;}
    }
    return line[best];
  }));
  function at(a,t){
    const u=MathUtils.euclideanModulo(a+Math.PI,circle);
    const row=Math.min(rows.length-2,Math.floor(MathUtils.clamp(t,0,.99999)*(rows.length-1)));
    const fy=MathUtils.clamp(t*(rows.length-1)-row,0,1);
    const ordered=rows[row],count=ordered.length;
    const az=i=>vertices[ordered[(i+count)%count]].a+Math.PI;
    let ix=Math.floor(u/circle*count);
    while(ix>0&&az(ix)>u)ix--;
    while(ix+1<count&&az(ix+1)<=u)ix++;
    if(ix===0 && az(ix)>u)ix=count-1;
    const j=(ix+1)%count,delta=MathUtils.euclideanModulo(az(j)-az(ix),circle);
    const fx=MathUtils.clamp(MathUtils.euclideanModulo(u-az(ix),circle)/Math.max(1e-7,delta),0,1);
    const l=ordered[ix],r=ordered[j],ul=upper[row][ix],ur=upper[row][j];
    const corners=fx+fy<1?[l,r,ul]:[ur,ul,r];
    const weights=fx+fy<1?[1-fx-fy,fx,fy]:[fx+fy-1,1-fx,1-fy];
    const sample={ids:corners.map(k=>vertices[k].id),weights};
    const read=(attr,out)=>{out.set(0,0,0);for(let k=0;k<3;k++)out.addScaledVector(v.fromBufferAttribute(attr,sample.ids[k]),weights[k]);return out;};
    return {...sample,read,p:read(p,new Vector3()),n:read(geometry.attributes.normal,new Vector3()).normalize()};
  }
  // The inner loop is the first skin row after the two narrow strips of
  // the tear margin in orbital_plumage.py. Preserve the actual asymmetry
  // of the lid for the cornea shader, even as the globe turns under it.
  const aperture = new Uint8Array(inner.length * 2);
  for (let i=0;i<inner.length;i++) {
    const angle = circle*i/inner.length;
    const point = at(angle,0).p.sub(center);
    const radiusMM = 1000*Math.hypot(point.dot(horizontal),point.dot(up)) - .035*(1+.13*Math.sin(angle));
    // A normalized RG8 texture supports linear interpolation on WebGL2
    // without the optional float-linear capability.
    const encoded = MathUtils.clamp(Math.round(radiusMM*16384),0,65535);
    aperture[i*2] = encoded >> 8;
    aperture[i*2+1] = encoded & 255;
  }
  const rim = new DataTexture(aperture,inner.length,1,RGFormat);
  rim.magFilter = rim.minFilter = LinearFilter;
  rim.wrapS = RepeatWrapping;
  rim.needsUpdate = true;
  return {at,rim};
}

// Build the two narrow anatomical surfaces at the inner edge of the same
// socket that carries the feather fans. Dimensions below are in millimetres.
// The meniscus is asymmetric, thicker under the eye than under the brow.
export function buildLidRoll(mesh,chart,center,axis,phase){
  const tau=Math.PI*2,steps=480;
  const {sin,cos,max,sqrt}=Math;
  const wet=reliefBuilder(mesh),skin=reliefBuilder(mesh);
  const sides=[[],[]],light=mesh.material.name.endsWith('.L')?'L':'R';
  const loci=[
    // width, radius, local tilt, diffuse gain
    [[-.105,2.759,.04,.24],[-.077,2.807,-.28,.64],[-.049,2.841,-.16,1],[-.015,2.877,.03,.63]],
    [[-.025,2.863,-.3,.45],[.003,2.917,-.17,.74],[.057,2.94,.07,1.39],[.10,2.926,.25,1.26],
     [.135,2.901,.31,.72],[.183,2.946,.02,1.31],[.221,2.935,.08,.98],[.275,2.878,.32,.61]],
  ];
  for(let i=0;i<steps;i++){
    const a=i*tau/steps,alt=sin(a),x=cos(a),lower=Math.max(0,-alt),upper=Math.max(0,alt);
    const base=chart.at(a,0),centered=base.p.clone().sub(center).multiplyScalar(1000);
    const across=centered.clone().addScaledVector(axis,-centered.dot(axis));
    const r=across.length();across.normalize();
    const side=axis.clone().cross(across).normalize();
    const ripple=.38*sin(a*41+phase)+.25*cos(67*a-2*phase)+.17*sin(a*116)+.21*sin(15*a+3*phase);
    const duct=Math.pow(Math.abs(x),17);
    const variation=.65+.66*lower+.165*cos(a*3+phase)+.34*duct;
    const fold=.58+.71*lower+.38*duct+.16*sin(7*a)+.33*ripple;
    for(let k=0;k<2;k++){
      const out=k?skin:wet,row=[];
      for(const [distance,radius,tilt,gain] of loci[k]){
        const shift=r+distance*(k?fold:variation)-.038*upper-.064*duct-.073*lower+.008*ripple;
        const rise=radius+(k?.028:.004)*ripple+(k?.009:.003)*sin(109*a+distance*22);
        const h=sqrt(max(.02,rise*rise-shift*shift));
        const from=across.clone().multiplyScalar(shift).addScaledVector(axis,h);
        const n=from.clone().normalize().addScaledVector(across,tilt+.093*ripple).addScaledVector(side,k?.15*sin(a*96+phase):.018*ripple).normalize();
        const offset=from.sub(centered).multiplyScalar(.001);
        let y=gain*(.76+.31*lower+.133*x-.122*upper+.09*ripple);
        if(k)y*=.88+.15*sin(a*63+phase)+.114*cos(a*105+distance*10);
        row.push(out.vertex(base,offset,n,[y*(.96+.21*duct),y*(1.+.084*lower),y*(.986+.21*lower)]));
      }
      sides[k].push(row);
    }
  }
  for(let k=0;k<2;k++){
    const out=k?skin:wet;
    for(let i=0;i<steps;i++){
      const a=sides[k][i],b=sides[k][(i+1)%steps];
      for(let j=1;j<a.length;j++)out.quad(a[j-1],b[j-1],b[j],a[j]);
    }
    const mat=new MeshStandardMaterial({name:'Eye | '+(k?'palpebral ridge':'tear meniscus')+' '+light,
      color:k?0xba9f88:0x4b3e38,roughness:k?.57:.38,vertexColors:true,side:DoubleSide});
    mat.envMapIntensity=k?.61:.48;
    const lip=out.mesh('Periocular_'+(k?'outer_lid_':'wet_lip_')+light,mat);
    lip.receiveShadow=true;lip.castShadow=false;
  }
}

export function featherSocket(mesh,bone,pigment) {
  const center=mesh.worldToLocal(bone.getWorldPosition(new Vector3()));
  const axis=mesh.worldToLocal(bone.localToWorld(new Vector3(0,.001,0))).sub(center).normalize();
  const chart=socketChart(mesh,center,axis);
  if(!chart)return false;
  buildLidRoll(mesh,chart,center,axis,mesh.material.name.endsWith(".L")?.793:2.37);
  const mat=mesh.material,previous=mat.onBeforeCompile.bind(mat),key=mat.customProgramCacheKey();
  mat.transparent=true;mat.depthWrite=false;
  mat.onBeforeCompile=(shader,gl)=>{
    previous(shader,gl);shader.uniforms.plumagePigment={value:pigment??mat.map};
    shader.vertexShader='attribute float socketSpan; varying float rimWidth;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nrimWidth=socketSpan;');
    shader.fragmentShader='uniform sampler2D plumagePigment; varying float rimWidth;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      // The socket is shaded at the tear margin and grades into the same
      // filtered pigment as the cheek before the two shells intersect.
      float merge=smoothstep(.10,.73,rimWidth);
      diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.66,.45,.39),texture2D(plumagePigment,vMapUv).rgb*vec3(.88,.59,.53),merge*.70);
      diffuseColor.a*=1.-smoothstep(.27,.90,rimWidth);
    `);
  };
  mat.customProgramCacheKey=()=>key+'-graded-palpebral-crease';
  const builder=reliefBuilder(mesh);
  let seed=mesh.material.name.endsWith('.L')?7751:3253;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const n=new Vector3(),offset=new Vector3(),side=new Vector3(),tangent=new Vector3();
  const count=352;
  for(let i=0;i<count;i++){
    // Overlapping follicle fans vary in reach and pass obliquely across
    // the tract. Keep the tear duct and the swept third eyelid clear.
    const a=2*Math.PI*(i+random()*.8)/count-Math.PI;
    const inner=random(),root=(.36+.63*inner),end=Math.max(.026,root-(.23+.39*random()));
    const curl=(.040+.080*random())*(Math.sin(a-.22)>.03?1:-1);
    // A broken ochre-buff fringe is most evident below the eye and near
    // its temporal corner. Keep the canthi and upper crease in shadow.
    const buff = .6*Math.max(0,-Math.sin(a)) + .4*Math.max(0,Math.cos(a));
    const shade=.74+.32*random()+buff*.72;
    const branches=4+Math.floor(random()*3);
    for(let k=0;k<branches;k++){
      const spread=(k-(branches-1)/2)*.0065;
      const finish=end+.055*random(),bend=curl*(.78+.34*random());
      let prev;
      for(let j=0;j<=4;j++){
        const t=j/4,angle=a+bend*t+spread*t*(.55+t);
        const here=chart.at(angle,root+(finish-root)*t+.028*Math.sin(Math.PI*t));
        tangent.copy(chart.at(angle+bend*.02,Math.max(.005,root+(finish-root)*(t+.02))).p).sub(here.p).normalize();
        side.crossVectors(here.n,tangent).normalize();
        const width=(.0000045+.0000028*inner)*(.2+.8*Math.sin(Math.PI*(.08+.90*t))**.65);
        const h=.000003+t* (.000018+.000017*inner)+.000018*Math.sin(Math.PI*t);
        const row=[];
        for(const s of [-1,0,1]){
          offset.copy(here.n).multiplyScalar(h+(s===0?width*.48:0)).addScaledVector(side,s*width);
          n.copy(here.n).addScaledVector(side,s*.27).normalize();
          const gain=shade*(s===0?1.12:.98);
          row.push(builder.vertex(here,offset,n,[gain,gain*(1+.44*buff),gain*(1+.84*buff)]));
        }
        if(prev){builder.quad(prev[0],row[0],row[1],prev[1]);builder.quad(prev[1],row[1],row[2],prev[2]);}
        prev=row;
      }
    }
  }
  const coat=new MeshStandardMaterial({name:'Short orbital coverts · '+bone.name,map:mat.map??pigment,color:0xd6b7a0,roughness:.9,vertexColors:true,side:DoubleSide});
  const tips=builder.mesh('Periocular barbs_and_loose_fringes · '+bone.name,coat);if(tips)tips.material.forceSinglePass=true;
  return {tips, rim:chart.rim};
}
