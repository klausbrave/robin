import {
  DoubleSide,DynamicDrawUsage,Float32BufferAttribute,InstancedBufferGeometry,
  InstancedInterleavedBuffer,InterleavedBufferAttribute,MathUtils,Mesh,
  MeshStandardMaterial,Vector2,Vector3
} from 'three';
import {growDown,fanStride} from './down-groom.js';
import {createFeatherBed} from './feather-bed.js';

const input=`
  attribute vec4 follicle,rootUV,plume;
  uniform sampler2D downPosition,downNormal;
  uniform float drawingHeight,weightDown,scatterDown;
  varying vec4 pile;
  varying vec3 downTangent;
  vec4 skinAt(sampler2D bed,float key){
    int i=int(key);
    return texelFetch(bed,ivec2(i&2047,i>>11),0);
  }
  vec3 safeNorm(vec3 v){return v*inversesqrt(max(1.e-20,dot(v,v)));}
`;
const grow=`
  float t=position.x,rim=position.y,branch=position.z;
  float seed=follicle.w;
  vec4 r=fract(sin(vec4(2.18,5.67,1.57,3.16)*seed+branch*vec4(9.02,18.65,25.52,27.8))*734.27);
  vec4 a=skinAt(downPosition,follicle.x),b=skinAt(downPosition,follicle.y),c=skinAt(downPosition,follicle.z);
  vec4 na=skinAt(downNormal,follicle.x),nb=skinAt(downNormal,follicle.y),nc=skinAt(downNormal,follicle.z);
  vec4 base=a+(b-a)*rootUV.x+(c-a)*rootUV.y;
  vec4 normalHere=na+(nb-na)*rootUV.x+(nc-na)*rootUV.y;
  vec2 dye=vec2(base.w,normalHere.w);
  vec3 N=safeNorm(normalHere.xyz);
  vec3 axis=safeNorm(rootUV.z*(b.xyz-a.xyz)+rootUV.w*(c.xyz-a.xyz));
  vec3 sideways=safeNorm(cross(N,axis));
  axis=cross(sideways,N);
  float bias=.29*sin(seed)+.16*(r.w-.5);
  float spread=branch*.214+.077*(r.x-.5);
  float path=plume.x*(.72+.45*r.z)*(1.-.2*abs(branch));
  float height=plume.y*(.69+.53*r.x);
  float arc=sin(2.11*t);
  float drift=path*(bias*t*t+spread*t*(1.3-.46*t)+.064*branch*arc+.052*branch);
  float rise=height*(arc+.13*t)-.085+.063*(r.y-.5);
  vec3 point=base.xyz+.001*(N*rise+axis*(path*t)+sideways*drift);
  float dside=path*(2.*bias*t+spread*(1.3-.92*t)+.135*branch*cos(2.11*t));
  vec3 tangent=safeNorm(axis*path+N*(height*(2.11*cos(2.11*t)+.13))+sideways*dside);
  vec3 pv=(modelViewMatrix*vec4(point,1.)).xyz;
  vec3 toView=safeNorm((vec4(-pv,0.)*modelViewMatrix).xyz);
  vec3 edge=safeNorm(cross(tangent,toView));
  float axialScale=length((modelViewMatrix*vec4(edge,0.)).xyz);
  float pixel=max(1.e-9,-2.*pv.z/(projectionMatrix[1][1]*drawingHeight*max(.001,axialScale)));
  float width=.000001*plume.z*(4.7+7.6*r.x)*(1.-.98*t*t);
  float drawWidth=max(.58*pixel,width);
  vec3 downPoint=point+edge*(drawWidth*rim);
  vec3 downShading=safeNorm(N+.34*edge*rim+.09*toView-.24*tangent*dot(N,tangent));
  downTangent=normalize(mat3(modelViewMatrix)*tangent);
  float lod=smoothstep(0.,.15,scatterDown-plume.w);
  pile=vec4(t,weightDown*lod*min(1.,width/drawWidth),.52*r.z+.48*fract(seed),rim);
  #ifdef USE_MAP
    vMapUv=(mapTransform*vec3(dye,1.)).xy;
  #endif
`;
function buildMaterial(map,bed){
  const unis={downPosition:{value:bed.textures[0]},downNormal:{value:bed.textures[1]},
    drawingHeight:{value:1080},scatterDown:{value:1.15},weightDown:{value:1},plainDown:{value:0}};
  const material=new MeshStandardMaterial({map,side:DoubleSide,roughness:.91,alphaToCoverage:true});
  material.name='Short down | loose branches below the contour';
  material.customProgramCacheKey=()=>'robin-short-down-v1';
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,unis);
    shader.vertexShader=input+shader.vertexShader.replace('#include <uv_vertex>',grow)
      .replace('#include <beginnormal_vertex>','vec3 objectNormal=downShading;')
      .replace('#include <begin_vertex>','vec3 transformed=downPoint;');
    shader.fragmentShader=`
      varying vec4 pile;
      varying vec3 downTangent;
      uniform float plainDown;
    `+shader.fragmentShader
      .replace('#include <alphatest_fragment>',`
        diffuseColor.a=pile.y*(1.-.41*smoothstep(.7,1.,abs(pile.w)));
        if(diffuseColor.a<.078)discard;
        float tone=exp2(1.04*(pile.z-.5));
        float silk=smoothstep(.0,.97,pile.x);
        diffuseColor.rgb*=tone*mix(vec3(.50,.445,.360),vec3(1.04,1.,.94),silk);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.36,.33,.296),plainDown);
        #include <alphatest_fragment>`)
      .replace('#include <normal_fragment_maps>','normal*=faceDirection;')
      .replace('#include <opaque_fragment>',`
        #if NUM_DIR_LIGHTS > 0
          vec3 V=normalize(vViewPosition),H=normalize(V+directionalLights[0].direction);
          float glint=dot(H,normalize(downTangent));
          outgoingLight+=(.059*exp(-25.*glint*glint)+.027)*sqrt(diffuseColor.rgb)*silk;
        #endif
        // A down filament also sees the diffuse return from adjacent
        // pale strands. Keep its root readable below the exposed tip.
        outgoingLight*=.80+.22*silk;
        outgoingLight+=.078*diffuseColor.rgb;
        #include <opaque_fragment>`);
  };
  return {material,unis};
}
function geometry(fibres,capacity){
  const g=new InstancedBufferGeometry(),position=[],indices=[];
  for(let b=0;b<fibres;b++){
    const branch=2*b/(fibres-1)-1;
    for(let i=0;i<=5;i++){
      const k=position.length/3;
      position.push(i/5,-1,branch,i/5,1,branch);
      if(i)indices.push(k-2,k-1,k,k,k-1,k+1);
    }
  }
  g.setAttribute('position',new Float32BufferAttribute(position,3));g.setIndex(indices);
  const groups=new InstancedInterleavedBuffer(new Float32Array(capacity*fanStride),fanStride).setUsage(DynamicDrawUsage);
  for(const [i,name] of ['follicle','rootUV','plume'].entries())
    g.setAttribute(name,new InterleavedBufferAttribute(groups,4,i*4));
  g.instanceCount=0;
  return {g,groups};
}
export function createDownCover(model,map,renderer,film,mobile){
  const shell=model.getObjectByName('Continuous_contour_surface');
  if(!shell)return;
  const donor=new Set([shell]),bed=createFeatherBed(model,[shell]);
  const capacity=film?42112:mobile?4608:13568;
  const fibres=film?9:mobile?4:6;
  const {g,groups}=geometry(fibres,capacity);
  const {material,unis}=buildMaterial(map,bed.bed);
  const mesh=new Mesh(g,material);
  mesh.name='Macro | soft down under contour feathers';
  mesh.frustumCulled=false;mesh.receiveShadow=true;mesh.visible=false;
  model.add(mesh);
  const p=new Vector3(),q=new Vector3(),view=new Vector3(),size=new Vector2();
  let parts,clock=0,last=-1,previous=0;
  function update(camera,distance,dt){
    const strength=1-MathUtils.smoothstep(distance,.084,.189);
    clock+=dt;mesh.visible=false;
    if(strength<.01||!shell.visible){last=-1;return;}
    parts??=growDown(shell.geometry);
    const scatter=1.15-(film?.87:.96)*MathUtils.smoothstep(distance,.032,.115);
    model.updateWorldMatrix(true,true);
    if(film||clock-last>.083||Math.abs(scatter-previous)>.06){
      last=clock;previous=scatter;
      camera.getWorldDirection(view);camera.updateMatrixWorld();
      const list=[];
      const inspect=!film&&distance<.045;
      for(const patch of parts){
        shell.getVertexPosition(patch.ref,p);
        p.applyMatrix4(shell.matrixWorld);
        const z=q.subVectors(p,camera.position).dot(view);
        if(z<.0005||z>(inspect?.115:distance+.021))continue;
        p.project(camera);
        const slop=.009/Math.max(.005,z)*(inspect?Math.min(3,camera.zoom*1.5):1);
        if(Math.abs(p.x)>1.06+slop||Math.abs(p.y)>1.06+1.86*slop)continue;
        patch.priority=z+.003*(p.x*p.x+p.y*p.y);
        list.push(patch);
      }
      list.sort((a,b)=>a.priority-b.priority||a.ref-b.ref);
      const target=groups.array;
      let k=0;
      outer:for(const item of list){
        const src=item.groups;
        for(let i=0;i<src.length;i+=fanStride){
          if(src[i+11]>scatter+.08)continue;
          for(let t=0;t<fanStride;t++)target[k++]=src[i+t];
          if(k===target.length)break outer;
        }
      }
      g.instanceCount=k/fanStride;
      groups.clearUpdateRanges();if(k)groups.addUpdateRange(0,k);
      groups.needsUpdate=true;
    }
    if(!g.instanceCount)return;
    unis.weightDown.value=strength;unis.scatterDown.value=scatter;
    unis.drawingHeight.value=renderer.getDrawingBufferSize(size).y;
    bed.capture(renderer,donor);
    mesh.visible=true;
  }
  return {update,setClay(show){unis.plainDown.value=Number(show);},
    stats(){return mesh.visible?g.instanceCount*fibres:0;},
    dispose(){mesh.removeFromParent();material.dispose();g.dispose();bed.dispose();parts=null;}};
}
