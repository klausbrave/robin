// A short screen-space shutter for moving wing vanes. The ordinary beauty pass
// supplies both the colour and the depth test against the body and the perch.
import {
  Box3, Color, DataTexture, DoubleSide, FloatType, FramebufferTexture, LinearFilter,
  Matrix4, Mesh, OrthographicCamera, PlaneGeometry, Quaternion, RGBAFormat, Scene, SkinnedMesh, ShaderChunk, ShaderMaterial, Vector2, Vector3, Vector4,
} from 'three';
import { featherSkinBase } from './feather-skinning.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const flightFeathers = /^(Primaries$|Secondaries_and_tertials$|Alulae$|Greater_coverts$|Median_and_lesser_coverts$|Scapular_and_lesser-covert_mantle$|Open_wing_|Flight_feather_shafts_|Wing_junction_|Folded_wing_)/;
const velocityLayer = 6;
const prevBoneFunction = ShaderChunk.skinning_pars_vertex
  .slice(ShaderChunk.skinning_pars_vertex.indexOf('mat4 getBoneMatrix'), ShaderChunk.skinning_pars_vertex.lastIndexOf('#endif'))
  .replaceAll('getBoneMatrix','previousBone').replaceAll('boneTexture','previousBones');

function velocityMaterial(mesh, bones) {
  return new ShaderMaterial({
    side:DoubleSide, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-1,
    uniforms:{
      previousBones:{value:bones}, previousMVP:{value:new Matrix4()},
      previousMorphs:{value:new Float32Array(mesh.morphTargetInfluences?.length || 1)},
      exposure:{value:0}, aspect:{value:1},
    },
    vertexShader:`
      #include <common>
      #include <morphtarget_pars_vertex>
      #include <skinning_pars_vertex>
      uniform highp sampler2D previousBones;
      uniform mat4 previousMVP;
      #ifdef USE_MORPHTARGETS
        uniform float previousMorphs[MORPHTARGETS_COUNT];
      #endif
      ${prevBoneFunction}
      varying vec4 nowClip;
      varying vec4 oldClip;
      void main(){
        ${featherSkinBase}
        #include <begin_vertex>
        #include <morphtarget_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        nowClip=gl_Position;
        vec3 old=position;
        #ifdef USE_MORPHTARGETS
          for(int i=0;i<MORPHTARGETS_COUNT;i++){
            if(previousMorphs[i]!=0.) old+=getMorph(gl_VertexID,i,0).xyz*previousMorphs[i];
          }
        #endif
        vec4 v=bindMatrix*vec4(old,1.);
        mat4 skin=previousBone(skinIndex.x)*skinWeight.x;
        if(skinWeight.y>0.) skin+=previousBone(skinIndex.y)*skinWeight.y;
        if(skinWeight.z>0.) skin+=previousBone(skinIndex.z)*skinWeight.z;
        if(skinWeight.w>0.) skin+=previousBone(skinIndex.w)*skinWeight.w;
        oldClip=previousMVP*skin*v;
      }`,
    fragmentShader:`
      varying vec4 nowClip; varying vec4 oldClip;
      uniform float aspect, exposure;
      void main(){
        vec2 displacement=(nowClip.xy/nowClip.w-oldClip.xy/oldClip.w)*.5*exposure;
        displacement.x*=aspect;
        displacement*=min(1.,.012/max(length(displacement),.00001));
        gl_FragColor=vec4(.5+displacement/.056,1.,1.);
      }`,
  });
}

export function createFlightShutter(renderer, scene, bird) {
  const vanes=[], palettes=new Map(), bounds=new Map();
  const point=new Vector3();
  function includeVane(mesh){
    const {position,skinIndex,skinWeight}=mesh.geometry.attributes;
    const transforms=mesh.skeleton.boneInverses.map(inv=>new Matrix4().multiplyMatrices(inv,mesh.bindMatrix));
    for(let i=0;i<position.count;i++){
      for(let j=0;j<4 && skinWeight.getComponent(i,j)>.001;j++){
        const index=skinIndex.getComponent(i,j),bone=mesh.skeleton.bones[index];
        let box=bounds.get(bone);
        if(!box)bounds.set(bone,box=new Box3());
        point.fromBufferAttribute(position,i).applyMatrix4(transforms[index]);
        box.expandByPoint(point);
      }
    }
  }
  bird.traverse(mesh=>{
    if(!mesh.isSkinnedMesh || mesh.userData.supersededByRemiges || !flightFeathers.test(mesh.name)) return;
    const skeleton=mesh.skeleton;
    if(!skeleton.boneTexture) skeleton.computeBoneTexture();
    let previous=palettes.get(skeleton);
    if(!previous){
      const {width,height,data}=skeleton.boneTexture.image;
      previous=new DataTexture(new Float32Array(data.length),width,height,RGBAFormat,FloatType);
      palettes.set(skeleton,previous);
    }
    includeVane(mesh);
    vanes.push({mesh,shader:velocityMaterial(mesh,previous),beauty:null});
    mesh.layers.enable(velocityLayer);
  });
  const corners=[];
  for(const [bone,b] of bounds){
    b.expandByScalar(.006);
    for(const x of [b.min.x,b.max.x])for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z])
      corners.push({bone,local:new Vector3(x,y,z)});
  }
  const size=new Vector2(), clear=new Color(), pv=new Matrix4(),scissor=new Vector4();
  const region=new Vector4(), previousView=new Quaternion();
  function wingRegion(camera){
    let left=1,right=0,top=0,bottom=1;
    for(const {bone,local} of corners){
      point.copy(local).applyMatrix4(bone.matrixWorld).project(camera);
      const x=.5+.5*point.x,y=.5+.5*point.y;
      left=Math.min(left,x);right=Math.max(right,x);bottom=Math.min(bottom,y);top=Math.max(top,y);
    }
    const pad=.021*size.y;
    const x=Math.max(0,Math.floor(left*size.x-pad)),y=Math.max(0,Math.floor(bottom*size.y-pad));
    const w=Math.max(0,Math.min(size.x,Math.ceil(right*size.x+pad))-x);
    const h=Math.max(0,Math.min(size.y,Math.ceil(top*size.y+pad))-y);
    region.set(x,y,w,h);
  }
  let colour, velocity, valid=false,ready=false;
  const composite=new ShaderMaterial({
    depthTest:false,depthWrite:false,toneMapped:false,
    uniforms:{beauty:{value:null},velocity:{value:null},aspect:{value:1},maskBounds:{value:new Vector4()}},
    vertexShader:'varying vec2 at; void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`
      uniform sampler2D beauty,velocity; uniform float aspect; uniform vec4 maskBounds; varying vec2 at;
      vec2 motion(vec2 p){
        if(any(lessThan(p,maskBounds.xy)) || any(greaterThanEqual(p,maskBounds.zw)))return vec2(0.);
        vec3 mask=texture2D(velocity,p).rgb;
        if(mask.b<.08)return vec2(0.);
        return (mask.rg/mask.b-.5)*vec2(.056/aspect,.056);
      }
      void main(){
        vec3 base=texture2D(beauty,at).rgb;
        vec2 v=motion(at);
        vec2 texel=1./vec2(textureSize(velocity,0));
        // Find the swept silhouette just beyond a moving edge. Check that its
        // velocity actually crosses this pixel before admitting a neighbour.
        for(int i=0;i<8;i++){
          float a=float(i)*.78539816;
          vec2 d=vec2(cos(a)/aspect,sin(a))*.004;
          vec2 candidate=motion(at+d);
          vec2 c=candidate/texel, offset=d/texel;
          float along=dot(c,offset)/max(dot(c,c),.0001);
          if(abs(along)<.5 && length(offset-c*along)<1.7 && length(c)>length(v/texel)) v=candidate;
        }
        if(length(v/texel)<.65){gl_FragColor=vec4(base,1.);return;}
        vec3 sum=vec3(0.); float weight=0.;
        for(int i=0;i<11;i++){
          float t=float(i)*.1-.5;
          vec2 sampleAt=at+v*t;
          vec2 local=motion(sampleAt);
          float w=1.-.65*abs(2.*t);
          if(length(local/texel)>.65 && dot(local,v)<0.)w*=.15;
          vec3 sampleColour=texture2D(beauty,sampleAt).rgb;
          sum+=sampleColour*sampleColour*w;weight+=w;
        }
        gl_FragColor=vec4(sqrt(sum/weight),1.);
      }`,
  });
  const screen=new FullScreenQuad(composite);
  function history(camera) {
    pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    for(const {mesh,shader} of vanes){
      // For an attached mesh bindMatrixInverse moves with the actor.
      // Keep both factors in the frame they belong to. Using the current
      // inverse here smears the wing during a tracking shot.
      shader.uniforms.previousMVP.value.multiplyMatrices(pv,mesh.matrixWorld).multiply(mesh.bindMatrixInverse);
      if(mesh.morphTargetInfluences) shader.uniforms.previousMorphs.value.set(mesh.morphTargetInfluences);
    }
    for(const [skeleton,texture] of palettes){
      texture.image.data.set(skeleton.boneTexture.image.data);
      texture.needsUpdate=true;
    }
  }
  return {
    async prepare(){
      // Compile the specialised shader variants while the model loads. Otherwise
      // the first visible wingstroke can stall for an entire shader compilation.
      const batch=new Scene();
      for(const {mesh,shader} of vanes){
        const proxy=new SkinnedMesh(mesh.geometry,shader);
        proxy.bind(mesh.skeleton,mesh.bindMatrix);
        batch.add(proxy);
      }
      const quad=new Mesh(new PlaneGeometry(2,2),composite);
      batch.add(quad);
      await renderer.compileAsync(batch,new OrthographicCamera(-1,1,1,-1,.01,8));
      quad.geometry.dispose();
      ready=true;
    },
    expose(camera,dt,active){
      if(!active || !ready || dt<=0 || !vanes.length){valid=false;return;}
      renderer.getDrawingBufferSize(size);
      if(colour?.image.width!==size.x || colour.image.height!==size.y){
        colour?.dispose();velocity?.dispose();
        colour=new FramebufferTexture(size.x,size.y);
        colour.minFilter=colour.magFilter=LinearFilter;
        velocity=new FramebufferTexture(size.x,size.y);
        composite.uniforms.beauty.value=colour;
        composite.uniforms.velocity.value=velocity;
        valid=false;
      }
      if(valid && dt<.062 && Math.abs(previousView.dot(camera.quaternion))>.99){
        wingRegion(camera);
        composite.uniforms.maskBounds.value.set(region.x/size.x,region.y/size.y,
          (region.x+region.z)/size.x,(region.y+region.w)/size.y);
        const priorScissorTest=renderer.getScissorTest(), ratio=renderer.getPixelRatio();
        renderer.getScissor(scissor);
        renderer.setScissor(region.x/ratio,region.y/ratio,region.z/ratio,region.w/ratio);
        renderer.setScissorTest(true);
        renderer.copyFramebufferToTexture(colour);
        renderer.getClearColor(clear);
        const alpha=renderer.getClearAlpha(), background=scene.background;
        const layers=camera.layers.mask, shadows=renderer.shadowMap.autoUpdate, autoClear=renderer.autoClear;
        renderer.autoClear=false;
        renderer.shadowMap.autoUpdate=false;
        scene.background=null;
        renderer.setClearColor(0,1);
        renderer.clear(true,false,false);
        camera.layers.set(velocityLayer);
        for(const entry of vanes){
          entry.beauty=entry.mesh.material;entry.mesh.material=entry.shader;
          entry.shader.uniforms.aspect.value=size.x/size.y;
          entry.shader.uniforms.exposure.value=Math.min(.004,dt*.26)/dt;
        }
        // The beauty pass has just propagated every bone and object transform.
        // Reuse those exact matrices for the velocity pass in the same frame.
        const updateWorld=scene.matrixWorldAutoUpdate;
        scene.matrixWorldAutoUpdate=false;
        renderer.render(scene,camera);
        scene.matrixWorldAutoUpdate=updateWorld;
        renderer.copyFramebufferToTexture(velocity);
        for(const entry of vanes) entry.mesh.material=entry.beauty;
        composite.uniforms.aspect.value=size.x/size.y;
        screen.render(renderer);
        renderer.shadowMap.autoUpdate=shadows;
        renderer.autoClear=autoClear;
        camera.layers.mask=layers;
        scene.background=background;
        renderer.setClearColor(clear,alpha);
        renderer.setScissor(scissor);
        renderer.setScissorTest(priorScissorTest);
      }
      history(camera);
      previousView.copy(camera.quaternion);
      valid=true;
    },
    dispose(){
      for(const {mesh,shader} of vanes){mesh.layers.disable(velocityLayer);shader.dispose();}
      for(const t of palettes.values()) t.dispose();
      colour?.dispose();velocity?.dispose();composite.dispose();screen.dispose();
    },
  };
}
