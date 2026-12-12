import {Vector3,Vector4,Matrix4} from 'three';

// Trace the eight actual toes in the local frame of the curved timber.
// Opposing samples of each skin ring give the moving centre of the toe,
// including the flexion morphs. All shader distances are in millimetres.
export function toeOcclusion(bird,fence){
  let skin;
  bird.traverse(o=>{if(o.isSkinnedMesh&&o.material?.name.includes('Tarsal integument'))skin=o;});
  const rail=fence.getObjectByName('Fence | split grip rail');
  const chart=skin?.geometry.attributes.podotheca;
  if(!rail||!chart)return;
  const groups=new Map();
  for(let i=0;i<chart.count;i++){
    const id=chart.getW(i);
    if(!id)continue;
    if(!groups.has(id))groups.set(id,new Map());
    const t=chart.getZ(i),curve=groups.get(id);
    if(!curve.has(t))curve.set(t,[]);
    curve.get(t).push(i);
  }
  if(groups.size!==8)return;
  // Sample by position on the digit. Each real plate is tessellated
  // differently so a fixed number of vertex rings would bias the curve.
  const samples=11, rows=[];
  for(const curve of groups.values()){
    const rings=[...curve].sort(([a],[b])=>a-b);
    for(let j=0;j<samples;j++){
      const distance=j/(samples-1);
      const ring=rings.reduce((a,b)=>Math.abs(a[0]-distance)<Math.abs(b[0]-distance)?a:b)[1];
      rows.push([ring[0],ring[Math.floor(ring.length/2)]]);
    }
  }
  const trace=rows.map(()=>new Vector4()), mat=rail.material[0];
  const prior=mat.onBeforeCompile.bind(mat),id=mat.customProgramCacheKey();
  mat.customProgramCacheKey=()=>id+'-toe-contact-v2';
  mat.onBeforeCompile=(shader,r)=>{
    prior(shader,r);
    shader.uniforms.gripCurve={value:trace};
    shader.fragmentShader=`uniform vec4 gripCurve[${trace.length}];\n`+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 tc=timberPoint*1000.;
      if(abs(tc.x-gripCurve[0].x)<27.&&tc.y> -21.&&gripCurve[0].y<13.){
        float tight=0.;
        float broad=0.;
        for(int i=0;i<8;i++){
          if(abs(tc.x-gripCurve[i*${samples}].x)>6.8)continue;
          for(int j=0;j<${samples-1};j++){
            int n=i*${samples}+j;
            vec3 limb=gripCurve[n+1].xyz-gripCurve[n].xyz,dp=tc-gripCurve[n].xyz;
            float f=clamp(dot(dp,limb)/max(.001,dot(limb,limb)),0.,1.);
            float radius=mix(gripCurve[n].w,gripCurve[n+1].w,f);
            float gap=max(0.,length(dp-limb*f)-radius);
            tight=max(tight,1.-smoothstep(.012,.28,gap));
            broad=max(broad,1.-smoothstep(.06,1.56,gap));
          }
        }
        // Contact blocks almost every path. The larger penumbra only
        // reduces the incoming diffuse sky and nearby bark bounce.
        outgoingLight=max(vec3(0.),outgoingLight-.64*broad*reflectedLight.indirectDiffuse);
        outgoingLight*=1.-.58*tight;
      }
      #include <opaque_fragment>`);
  };
  mat.needsUpdate=true;
  const local=new Matrix4(),other=new Vector3(),center=new Vector3();
  return ()=>{
    if(!fence.visible)return;
    fence.updateWorldMatrix(true,true);
    bird.updateWorldMatrix(true,true);
    // Refresh the attached skin’s inverse after a change of perch position.
    // The regular render updates it after this contact calculation.
    skin.updateMatrixWorld(true);
    local.copy(rail.matrixWorld).invert().multiply(skin.matrixWorld);
    for(let i=0;i<rows.length;i++){
      const [a,b]=rows[i];
      skin.getVertexPosition(a,center).applyMatrix4(local).multiplyScalar(1000);
      skin.getVertexPosition(b,other).applyMatrix4(local).multiplyScalar(1000);
      center.lerp(other,.5);
      trace[i].set(center.x,center.y,center.z,center.distanceTo(other));
    }
  };
}
