import {
  BufferGeometry,Color,DepthTexture,DoubleSide,Float32BufferAttribute,LinearMipmapLinearFilter,
  Mesh,Scene,ShaderMaterial,Vector2,Vector3,WebGLRenderTarget,
} from 'three';
import {createCanopyLight,windGLSL} from './canopy-light.js';

// World metres, y up. The old fence stands on the lip of a clearing.
// Trees, saplings and ground cover sit at different distances from the
// rail. Branches lead into the flight path without occupying the flight rig.
export function growWoodland(seed=486793){
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const range=(a,b)=>a+(b-a)*random();
  const v=(x,y,z)=>new Vector3(x,y,z);
  const up=v(0,1,0),sun=v(-.63,.82,-1).normalize();
  const wavelengths=[0x91a544,0x59692e,0xb2b545,0x627d32,0x697431,0x9b9c44,0xb3bd54,0x727f35];
  const leaves=wavelengths.map(rgb=>new Color(rgb));
  const tau=Math.PI*2;
  const points=[],colour=[],info=[],index=[];
  const g=new BufferGeometry();
  const count={limbs:0,leaves:0,trees:0};
  // The leaf phase runs from petiole to tip. Stem displacement stays zero.
  function put(p,c,gain,u=-2,w=0,k=0){
    points.push(p.x,p.y,p.z);
    colour.push(c.r*gain,c.g*gain,c.b*gain);
    info.push(u,w,k);
    return points.length/3-1;
  }
  function stem(a,b,r,r2,tint){
    const axis=b.clone().sub(a).normalize();
    const side=axis.clone().cross(Math.abs(axis.y)>.9?v(1,0,0):up).normalize();
    const perp=axis.clone().cross(side);
    const start=points.length/3;
    const n=r>.06?8:4;
    count.limbs++;
    for(let i=0;i<n;i++){
      const angle=tau*i/n;
      const norm=side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(perp,Math.sin(angle));
      const intensity=(.48+1.17*Math.max(0,sun.dot(norm)))*range(.66,1.27);
      const j=put(a.clone().addScaledVector(norm,r),tint,intensity);
      put(b.clone().addScaledVector(norm,r2),tint,intensity*range(.73,1.42));
      const other=start+2*((i+1)%n);
      index.push(j,other,other+1,j,other+1,j+1);
    }
  }
  function tuft(p,size,density,brightness){
    const base=leaves[Math.floor(random()*leaves.length)],angle=tau*random();
    const h=range(-.12,.27),bright=range(.58,1.24)*brightness;
    for(let i=0;i<density;i++){
      const a=angle+i*2.39996;
      const L=size*range(.58,1.45);
      const axis=v(Math.cos(a),range(-.62,.87)+h,Math.sin(a)).normalize().multiplyScalar(L);
      const root=p.clone().addScaledVector(axis,range(.05,.42));
      root.y+=size*range(-.28,.39);
      const tip=root.clone().add(axis);
      const side=axis.clone().cross(v(range(-.6,.5),1,range(-.6,.5))).normalize().multiplyScalar(L*range(.16,.42));
      const mid=root.clone().lerp(tip,.43);
      const offset=range(-.06,.06)*L;
      mid.y+=offset;
      const input=range(.47,1.37)*bright;
      const c=random()<.68?base:leaves[Math.floor(random()*leaves.length)];
      // A few narrow sunlit rim leaves contribute bright disc highlights
      // after aperture integration. Attached to geometry through the orbit.
      const flash=random()<.035?2.7:1;
      const k=range(.35,1.1);
      const j=put(root,c,input*.54,0,0,k);
      put(mid.clone().add(side),c,input,.95,.45,k);
      put(mid.clone().sub(side),c,input*1.21*flash,-.95,.45,k);
      put(tip,c,input*1.52*flash,0,1,k);
      index.push(j,j+1,j+2,j+2,j+1,j+3);
      count.leaves++;
    }
  }
  const bark=[0x433020,0x62432c,0x604b33,0x594733,0x4f4330].map(c=>new Color(c));
  function branch(root,heading,r,length,tint,rank,exposure){
    const normal=heading.clone().normalize();
    const elbow=root.clone().addScaledVector(normal,length*.54);
    normal.add(v(range(-.27,.27),range(-.16,.35),range(-.31,.31))).normalize();
    const end=elbow.clone().addScaledVector(normal,length*.5);
    stem(root,elbow,r,.78*r,tint);
    stem(elbow,end,.78*r,.44*r,tint);
    if(rank){
      const fork=v(-normal.z,0,normal.x).normalize().multiplyScalar(range(.49,1.16));
      branch(end,normal.clone().add(fork),r*.54,length*range(.54,.83),tint,rank-1,exposure);
      branch(random()<.5?elbow:end,normal.clone().sub(fork),r*.49,length*range(.49,.78),tint,rank-1,exposure);
    }else{
      const size=Math.min(.26,.036+length*.33);
      tuft(end,size,12,exposure);
      tuft(elbow,size*.79,7,exposure*.83);
    }
  }
  function tree(x,z,girth,scale){
    const tint=bark[Math.floor(random()*bark.length)];
    const growth=v(range(-.175,.175),1,range(-.14,.14));
    const light=range(.45,1.39);
    let base=v(x,-1.83,z),radius=girth;
    const turn=tau*random();
    for(let j=0;j<8;j++){
      const node=base.clone().addScaledVector(growth,scale*range(.64,1.05));
      node.x+=range(-.096,.096)*scale;
      node.z+=range(-.086,.086)*scale;
      const tip=radius*range(.77,.97);
      stem(base,node,radius,tip,tint);
      if(j===0 || j===1 || j===2 || j===4 || j===6){
        const az=turn+j*2.39996;
        branch(node,v(Math.cos(az),range(-.24,.88),Math.sin(az)),.33*radius,scale*range(.48,1.34),tint,j<3?2:1,light);
      }
      base=node;radius=tip;
    }
    count.trees++;
  }
  for(let i=0;i<42;i++){
    const a=tau*i/42+range(-.04,.04);
    const radius=range(6.15,12.4);
    tree(-1.9+Math.cos(a)*radius,-2.15+Math.sin(a)*radius,range(.083,.31),range(.76,1.55));
  }
  // Leave a lane from the low branch to the open sky for the offering shot.
  for(const [x,z,r,h] of [[-1.34,-2.26,.106,.94],[1.79,-3.45,.142,1.04],[.86,-1.32,.054,.66],[-.38,-3.74,.071,1.07],[.42,-6.87,.175,1.38],[-1.42,2.14,.13,.99],[-4.98,1.28,.12,.83],[-6.7,-3.6,.1,1.2]])tree(x,z,r,h);
  for(let j=0;j<165;j++){
    const x=range(-9,6),z=range(-10,5),h=range(-1.26,-.48);
    const size=range(.085,.24);
    const light=range(.31,.78);
    for(let i=0;i<5;i++)
      tuft(v(x+range(-.31,.31),h+range(-.16,.15),z+range(-.35,.35)),size,10,light);
  }
  // Close shoots and slender drooping leaves at the back of the nest.
  for(const side of [-1,1]){
    const start=v(side*.69,.035,-.88);
    for(let j=0;j<5;j++){
      const end=v(side*range(.15,.45),range(.08,.39),range(-1.25,-.72));
      branch(start,end.clone().sub(start),.008,range(.16,.33),bark[0],1,range(.77,1.43));
    }
  }
  // Close the branch ends into a rolling floor of moss and leaf litter.
  // Every stem starts below this surface, even when looking down in a turn.
  const soil=[0x60432a,0x645335,0x454322,0x7a7034,0x514426].map(n=>new Color(n));
  const grid=76;
  for(let ix=0;ix<=grid;ix++){
    for(let iz=0;iz<=grid;iz++){
      const x=ix*.4-17,z=iz*.4-17;
      const y=-1.46+.12*Math.sin(.87*z+.27*x)+.14*Math.sin(x*1.6-.46*z)+range(-.05,.05);
      const id=put(v(x,y,z),soil[Math.floor(random()*soil.length)],range(.62,1.13));
      if(ix&&iz)index.push(id,id-1,id-grid-1,id-grid-1,id-1,id-grid-2);
    }
  }
  g.setAttribute('position',new Float32BufferAttribute(points,3));
  g.setAttribute('color',new Float32BufferAttribute(colour,3));
  g.setAttribute('plant',new Float32BufferAttribute(info,3));
  g.setIndex(index);
  g.userData.stats=count;
  return g;
}

// The aperture is wide compared to the bird. Draw the scenery to its own
// buffer. Its lens blur cannot spread the bird's colours across its silhouette.
// A second draw of the same geometry is visible only to a corneal probe.
// Sharing the vertex material also shares the leaf phase and the canopy gaps.
const reflections=new WeakMap();
export const reflectedWoodland=scene=>reflections.get(scene);

export function createUnderstory(scene){
  const grove=new Scene();
  const time={value:0};
  const mat=new ShaderMaterial({
    toneMapped:false,side:DoubleSide,vertexColors:true,
    uniforms:{breeze:time},
    vertexShader:windGLSL+`
      varying vec3 light;
      varying float cameraRange;
      void main(){
        vec3 p=plantPosition();
        float d=length(p-cameraPosition);
        cameraRange=d;
        vec2 q=p.xz+.68*p.y*vec2(.63,1.);
        float cloud=.55*sin(3.87*q.x+sin(q.y*3.4))+.28*sin(q.x*9.+q.y*7.)+.17*sin(q.x*27.+q.y*12.);
        float pool=smoothstep(-.12,.55,cloud);
        vec3 col=color*(vec3(.32,.394,.44)+vec3(1.60,1.22,.67)*pool);
        col=mix(col,vec3(.209,.216,.125),.56*smoothstep(2.,14.,d));
        light=col;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec3 light;
      varying float cameraRange;
      void main(){
        // A twig a few centimetres from the long lens dissolves across the
        // pupil. The defocused pass averages the dither over its aperture.
        if(cameraRange<.61){
          float dither=fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
          if(smoothstep(.192,.61,cameraRange)<=dither)discard;
        }
        // Encode a little headroom above paper white for the brightest leaves.
        gl_FragColor=vec4(.37*light,1.);
      }`,
  });
  const mesh=new Mesh(growWoodland(),mat);
  mesh.name='Living woodland · hawthorn, saplings and hazel';
  grove.add(mesh);
  const glint=new Mesh(mesh.geometry,mat);
  glint.name='Living woodland seen in the cornea';
  if(scene)reflections.set(scene,glint);
  const target=new WebGLRenderTarget(2,2,{generateMipmaps:true,minFilter:LinearMipmapLinearFilter});
  target.texture.name='Understory · premultiplied lens input';
  target.depthTexture=new DepthTexture(2,2);
  const light=createCanopyLight(mesh.geometry,time,target.depthTexture);
  const uniforms={...light.uniforms,groveMap:{value:target.texture},groveView:{value:new Vector2()},groveRadius:{value:0}};
  const previous=new Color(),size=new Vector2();
  return {
    uniforms,solar:light.fieldUniforms,stats:mesh.geometry.userData.stats,
    prepare(renderer,camera,seconds){
      renderer.getDrawingBufferSize(size);
      const h=Math.max(128,Math.min(368,Math.round(size.y*.51)));
      const w=Math.max(96,Math.round(h*size.x/size.y));
      target.setSize(w,h);
      // Render the same world through the same projection. The two lenses
      // use different apertures, and a narrower field magnifies the disc.
      uniforms.groveView.value.copy(size);
      const a=Math.max(0,Math.min(1,(camera.fov-24)/12));
      uniforms.groveRadius.value=.038-.014*(a*a*(3-2*a));
      time.value=seconds;
      const alpha=renderer.getClearAlpha();
      renderer.getClearColor(previous);
      const auto=renderer.shadowMap.autoUpdate,plate=renderer.getRenderTarget();
      try{
        renderer.shadowMap.autoUpdate=false;
        light.project(renderer,camera,seconds,plate?.isSunwingPlate,size.x/renderer.getPixelRatio());
        renderer.setClearColor(0,0);
        renderer.setRenderTarget(target);
        renderer.render(grove,camera);
        light.scatter(renderer,camera,w,h);
      }finally{
        renderer.setRenderTarget(plate);
        renderer.setClearColor(previous,alpha);
        renderer.shadowMap.autoUpdate=auto;
      }
    },
    dispose(){
      glint.removeFromParent();if(scene)reflections.delete(scene);
      light.dispose();mesh.geometry.dispose();mat.dispose();target.dispose();
    },
  };
}

export const apertureGLSL=`
  uniform sampler2D groveMap;
  uniform vec2 groveView;
  uniform float groveRadius;
  vec3 throughLeaves(vec3 sky){
    if(groveRadius<=0.)return sky;
    vec2 screen=gl_FragCoord.xy/groveView;
    vec2 stepSize=groveRadius*vec2(groveView.y/groveView.x,1.);
    float lod=max(.72,log2(float(textureSize(groveMap,0).y)*groveRadius*.38));
    // Equal-area rings, golden angle. Trilinear mip filtering reconstructs
    // gaps between samples without letting a highlight grow a hard halo.
    vec4 leaves=vec4(0.);
    vec2 d=vec2(.98,.2);
    for(int i=0;i<22;i++){
      d=mat2(-.737369,.67549,-.67549,-.737369)*d;
      vec2 uv=screen+d*stepSize*sqrt((float(i)+.5)/22.);
      leaves+=textureLod(groveMap,uv,lod);
    }
    leaves/=22.;
    vec3 radiance=leaves.rgb/.37+(1.-leaves.a)*sky;
    // Reduce the contrast of distant silhouettes without fogging the bird.
    vec3 result=mix(sky,radiance,.76);
    return result*vec3(.98,.96,.90);
  }
`;
