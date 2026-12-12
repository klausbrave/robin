import { RepeatWrapping, TextureLoader, Source } from 'three';
import grainURL from './cheek-barb-grain.png?inline';
import contactURL from './cheek-local-relief.png?url';
import flowURL from './cheek-flow.png?url';
import pigmentURL from './cheek-pigment.png?inline';

// The head's registered bind-space eye basis is shared by the left and right
// facial tracts. Coordinates remain attached during the gaze and head actions.
const cheekPosition = `
  vCheekSide=position.z;
  vec3 cheekPoint = 1000.0 * vec3(position.x, abs(position.z), position.y);
  vec3 cheekOffset = cheekPoint - vec3(-23.21453, 11.61413, 78.68870);
  vec2 cheekXY = vec2(dot(cheekOffset, vec3(.96395, .26451, .02886)),
                      dot(cheekOffset, vec3(0., -.10845, .99410)));
  float cheekDepth = dot(cheekOffset, vec3(-.26608, .95827, .10454));
  vec2 cheekRadius = (cheekXY+vec2(0.,.8)) / vec2(cheekXY.x>0. ? 19.8 : 10.3, 10.7+7.*smoothstep(1.,7.,cheekXY.x)*(1.-smoothstep(-4.,0.,cheekXY.y)));
  vCheek = vec3(cheekXY, (1.-smoothstep(.72,1.29,length(cheekRadius)))
                 *smoothstep(-13.,-4.,cheekDepth));`;

const kernel = `
uniform sampler2D cheekBarbGrain;
uniform sampler2D cheekLocalFlow;
uniform sampler2D localRelief;
varying float vCheekSide;
uniform sampler2D cheekChromaticity;
varying vec3 vCheek;
float cheekNoise(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  vec4 keys=i.x+137.*i.y+vec4(0.,1.,137.,138.);
  vec4 h=fract(sin(mod(keys, 4801.)*17.351+2.37)*1827.521);
  f=f*f*(3.-2.*f);
  return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y)-.5;
}
float cheekBarbs(vec2 p) {
  float footprint=max(fwidth(p.x),fwidth(p.y));
  return cheekNoise(p)*(1.-smoothstep(.35,1.6,footprint));
}
vec3 cheekReflectance(vec3 pigment, vec2 vaneShift) {
  vec2 p=vCheek.xy;
  float rear=smoothstep(-.5,5.5,p.x);
  float upper=smoothstep(-2.5,2.8,p.y+.24*p.x);
  float existingGrey=1.-smoothstep(.08,.51,(pigment.r-pigment.b)/(pigment.r+pigment.b+.001));
  float auricular=rear*mix(upper,existingGrey,.28);
  // Across-tract coordinates bend the fine markings around the orange lores
  // into the ascending ear coverts. Longitudinal coherence dies out within
  // a few millimetres, where adjacent small vanes overlap.
  // The auricular fan climbs from the temporal canthus, then lies flatter
  // under the nape. Its two tracts can overlap without folding a texture
  // coordinate back on itself at the boundary.
  float taper=1.-exp(-.14*max(p.x,0.));
  float greyCross=p.y-6.1*taper-.38*p.x;
  float orangeCross=p.y+.48*p.x;
  float bend=.31*sin(1.17*p.x+.48*p.y)+.19*sin(1.23*p.y-.85*p.x);
  greyCross+=bend;
  orangeCross+=bend+.20*sin(2.12*p.x-.72*p.y);
  float seed=cheekNoise(.72*p);
  float greyGrain=cheekBarbs(vec2(.75*p.x,3.65*greyCross));
  float orangeGrain=cheekBarbs(vec2(1.24*p.x,3.45*orangeCross+seed));
  float crossgrain=mix(orangeGrain,greyGrain,auricular);
  float fineGrey=cheekBarbs(vec2(1.51*p.x,8.9*greyCross+.41*p.x));
  float fineOrange=cheekBarbs(vec2(2.52*p.x,7.3*orangeCross-.27*p.x));
  float grain=mix(fineOrange,fineGrey,auricular);
  float wisps=cheekBarbs(vec2(3.8*p.x,19.2*mix(orangeCross,greyCross,auricular)));
  // Real barbs remain resolved for longer than a whole vane. The tile
  // carries only local illumination-free structure from grey, orange and
  // nasal samples. Coordinates and lateral offsets keep them on the coat.
  float lores=(1.-smoothstep(.20,5.1,p.x))*(1.-smoothstep(3.,9.2,abs(p.y)));
  float caudalFlow=1.14*(.36*p.x+5.20*taper);
  float gentle=.048*sin(.69*p.x+.42*p.y)+.031*sin(.78*p.y-.53*p.x);
  // Adjacent caudal vanes share a cross-shaft phase but keep their own
  // longitudinal shift. Strong visible ridges survive inside their own vane.
  float inEar=smoothstep(3.0,7.0,p.x)*smoothstep(-14.,-7.,p.y)*(1.-smoothstep(4.,7.,p.y))*max(existingGrey,auricular);
  vec2 greyPhase=vaneShift*vec2(1.-.36*inEar,1.-.84*inEar);
  vec2 greyUV=vec2(.78*p.x,p.y-caudalFlow+gentle)/2.54+greyPhase;
  vec2 orangeUV=vec2(.90*p.x,p.y+.41*p.x+.15*bend+.09*seed)/2.46+vaneShift;
  float greyBarbs=texture2D(cheekBarbGrain,greyUV).r-.5;
  greyBarbs-=.21*(texture2D(cheekBarbGrain,greyUV,1.55).r-.5);
  float orangeBarbs=texture2D(cheekBarbGrain,orangeUV).g-.5;
  float downBarbs=texture2D(cheekBarbGrain,(p+.32*bend)/1.81+vaneShift).b-.5;
  float compact=lores*(1.-smoothstep(2.8,6.7,abs(p.y+.50)));
  float photographed=mix(mix(orangeBarbs,downBarbs,.88*lores+.10*compact),greyBarbs,auricular);
  vec2 tuftUV=(p+vec2(10.,20.)+mix(vaneShift,greyPhase,auricular)*.35)/vec2(30.,32.);
  vec3 tuft=texture2D(cheekLocalFlow,clamp(tuftUV,.002,.998)).rgb-.5;
  float flowAmount=mix(.69,.19,auricular)*(1.-.78*compact);
  float flow=mix(tuft.g,tuft.r,auricular);
  photographed=mix(photographed,flow,flowAmount)*inversesqrt(1.-1.72*flowAmount*(1.-flowAmount));
  // Each vane samples a slightly different tract position at its free edge.
  // Shading, silhouette and contact occlusion follow the real moving geometry.
  vec2 exactUV=clamp((p+vec2(10.,20.))/vec2(30.,32.),.001,.999);
  vec4 regional=texture2D(localRelief,exactUV);
  float orbital=smoothstep(-10.0,-6.1,p.y)*(1.-smoothstep(-1.1,2.0,p.y))*(1.-smoothstep(4.5,9.2,p.x));
  float innerWeb=orbital*.91*(1.-existingGrey);
  float observed=mix(.49,.40,auricular);
  photographed=mix(photographed,mix(.57,.32,auricular)*tuft.b,observed)*1.19;
  // Around the bill the material is shorter and softer, with small
  // groups fanning in different directions under the orbit.
  // The bounded solve continues the local measured tangent through omitted
  // windows. Short rufous coverts carry a softer texture than the ear coverts.
  float strandReflectance=(regional.r-.5)*mix(.23,.33,auricular);
  photographed=mix(photographed,strandReflectance,.78*innerWeb);
  float velvet=cheekBarbs(vec2(1.95*p.x+.52*p.y,1.50*p.y-.81*p.x));
  float bodyGrain=mix(crossgrain,velvet,.84*lores);
  float strength=mix(5.65+.80*smoothstep(.6,5.3,p.x),5.80+2.24*smoothstep(6.6,13.0,p.x),auricular);
  float sheen=(1.+(.29-.17*compact-.09*auricular)*bodyGrain+(.29-.14*compact)*grain+.09*wisps)*exp2(mix(1.17,.84,auricular)*strength*photographed-.13*auricular);
  // Medium-scale linear-light reflectance is independent of the microbarbs.
  // Ground occlusion samples the visible hemisphere around the actual relief
  // of the left and right packed 3D vane surfaces in the bind pose.
  float cavity=mix(regional.a,regional.b,step(0.,vCheekSide));
  sheen*=exp2((regional.g-.5)*1.16*innerWeb)*(1.+(.08-.28*cavity)*innerWeb);
  // Only chromaticity is registered to the posterior face. The field
  // excludes the eye, the bill and the optical evaluation samples. Per-vane
  // offsets make differently pigmented distal ends overlap at the boundary.
  vec2 marking=p+vec2(vaneShift.y,-vaneShift.x)*1.86;
  vec2 reg=(marking+vec2(10.,20.))/vec2(30.,32.);
  vec3 ink=texture2D(cheekChromaticity,clamp(reg,.002,.998)).rgb*vec3(3.8,1.7,2.4);
  float warmth=(ink.r-ink.b)/(ink.r+ink.b+.002);
  float warm=smoothstep(.055,.72,warmth);
  // Recover pigment classes from the photograph's chromaticity. A common
  // grey keratin base runs through both sides of the orange spur and down
  // into the flank; coloured skylight is supplied by the live renderer.
  float buffTone=smoothstep(.5,10.8,p.x);
  vec3 grey=vec3(1.04,1.11,1.25);
  // The grey auriculars continue to the model's folded wing, which sits
  // farther back than in the photograph. Keep a cool neutral transition.
  // Smoothly compensate the reflected blue from the woodland light.
  float lowerGrey=(1.-smoothstep(-6.1,-2.1,p.y))*smoothstep(3.3,6.6,p.x);
  float olive=smoothstep(6.4,10.4,p.x);
  vec3 flank=mix(vec3(.94,1.28,1.23),vec3(1.045,1.125,.835),olive);
  grey*=mix(vec3(1.),flank,lowerGrey);
  vec3 orange=mix(vec3(2.80,.65,.16),vec3(1.98,.86,.44),buffTone);
  vec3 sampledInk=ink/max(.09,dot(ink,vec3(.2126,.7152,.0722)));
  ink=mix(grey,orange,warm);
  // Retain the pigment changes between individual ferruginous feather tips.
  // The low-luminance eye and gape lie outside the registered colour field.
  float edgeGuard=smoothstep(3.1,5.5,length((p+vec2(.0,-.3))*vec2(1.,1.2)));
  float crest=smoothstep(-4.,-.6,p.y)*(1.-smoothstep(1.,4.6,p.y))*exp(-.041*(p.x+1.6)*(p.x+1.6));
  ink=mix(ink,sampledInk,.53*warm*edgeGuard);
  ink/=dot(ink,vec3(.2126,.7152,.0722));
  float area=smoothstep(.6,5.6,marking.x)*(1.-smoothstep(13.9,20.,marking.x))
            *smoothstep(-20.,-13.,marking.y)*(1.-smoothstep(2.6,7.,marking.y));
  float light=dot(pigment,vec3(.2126,.7152,.0722));
  pigment=mix(pigment,light*ink,area*.95);
  float brow=(1.-smoothstep(-2.5,2.8,p.x))*(1.-smoothstep(1.9,7.3,abs(p.y)));
  pigment*=mix(vec3(1.),vec3(.82,.66,.72),brow);
  pigment*=mix(vec3(1.),vec3(.64,.47,.34),crest);
  float loresNap=1.-smoothstep(3.2,9.,length(p-vec2(-1.5,-.5)));
  pigment*=mix(vec3(1.),vec3(.93,.81,.74),loresNap*(1.-auricular));
  float buff=smoothstep(.0,5.8,p.x)*(1.-smoothstep(7.4,14.,p.x))*smoothstep(1.2,4.,-p.y);
  pigment*=1.+.49*buff*warm;
  float shortFan=cheekBarbs(vec2(.93*p.x+.82*p.y,4.75*p.y-2.1*p.x));
  sheen*=1.+(.23*shortFan+.08*lores*velvet)*(1.-.58*compact)*(1.-auricular);
  // Small buff distal ends catch more light towards the caudal margin.
  float caudal=smoothstep(1.0,11.5,p.x)*.24;
  return pigment*sheen*(1.+caudal)*mix(vec3(.98,.98,1.18),vec3(1.045,1.12,1.025),auricular)
         +vec3(.001,.001,.003);
}`;

// The off-line renderer always sees the source fields. The live edition
// starts the two preview images while the rig is still on the wire.
export function createCheekTextures(quick=false){
  const levels=quick?import.meta.env?.VITE_FACE_MIPS:null;
  const loader=new TextureLoader(),previews=[],upgrades=[];
  let disposed=false;
  function field(key,original){
    if(!levels?.[key])return loader.load(original);
    let resolve;
    previews.push(new Promise(ready=>{resolve=ready;}));
    // An interrupted preview can still fall back to the full source.
    let recovered=false;
    const patch=loader.load(levels[key],()=>resolve(),undefined,()=>{
      recovered=true;
      loader.load(original,source=>{
        if(!disposed){patch.source=source.source;patch.needsUpdate=true;}
        resolve();
      },undefined,resolve);
    });
    upgrades.push(async onChange=>{
      if(recovered||disposed)return;
      try{
        const source=await loader.loadAsync(original);
        if(disposed)return;
        if(source.image.width!==960||source.image.height!==1024)throw Error('Unexpected cheek field');
        await new Promise(done=>requestAnimationFrame(done));
        if(disposed)return;
        // All materials point to the same Texture. Keep the uniform and
        // sampler settings, and replace only the immutable pixel storage.
        patch.dispose();patch.source=new Source(source.image);patch.needsUpdate=true;
        onChange?.();
        performance.mark('face-ready-'+key);
      }catch{performance.mark('face-fallback-'+key);}
    });
    return patch;
  }
  const texture=loader.load(grainURL),pigments=loader.load(pigmentURL);
  const localFlow=field('flow',flowURL),relief=field('local-relief',contactURL);
  texture.wrapS=texture.wrapT=RepeatWrapping;
  texture.anisotropy=localFlow.anisotropy=relief.anisotropy=4;
  return {texture,pigments,localFlow,relief,ready:Promise.all(previews),
    start(onChange){for(const launch of upgrades.splice(0))launch(onChange);},
    dispose(){disposed=true;for(const t of [texture,pigments,localFlow,relief])t.dispose();}};
}

/** Resolve the fine colour inside the modelled facial vanes and their backing. */
export function finishCheekPlumage(model,fields=createCheekTextures()) {
  const {texture,localFlow,relief,pigments}=fields;
  const seen = new Set();
  model.traverse(mesh => {
    if (!/^(Contour_relief|Orbital_coverts|Continuous_contour_surface|Facial_plumage|Contour_feather_barbs|Ventral_contour)/.test(mesh.name)) return;
    const material = mesh.material;
    if (!material?.isMeshStandardMaterial || seen.has(material)) return;
    seen.add(material);
    const intrinsic = material.normalMap?.channel === 1 &&
      /^(Contour relief|Orbital coverts)/.test(material.name);
    const compile = material.onBeforeCompile.bind(material);
    const key = material.customProgramCacheKey();
    material.onBeforeCompile = (shader, renderer) => {
      compile(shader, renderer);
      shader.uniforms.localRelief = { value: relief };
      shader.uniforms.cheekBarbGrain = { value: texture };
      shader.uniforms.cheekLocalFlow = { value: localFlow };
      shader.uniforms.cheekChromaticity = { value: pigments };
      const surfaceNormal=intrinsic ? `
        vec3 skull=normalize((position-vec3(-.021,.076,0.))*vec3(.73,1.29,1.16));
        if(dot(skull,objectNormal)<0.) skull=-skull;
        float shortLores=(1.-smoothstep(-1.,3.,vCheek.x))
                       *(1.-smoothstep(2.,7.,abs(vCheek.y)));
        objectNormal=normalize(mix(normalize(objectNormal),skull,(.30+.33*shortLores)*vCheek.z));` : '';
      shader.vertexShader = 'varying float vCheekSide; varying vec3 vCheek;\n' + shader.vertexShader
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n'+cheekPosition+surfaceNormal);
      const vane = intrinsic ? `
        vec2 vaneUV=fract(vNormalMapUv*vec2(4.,2.))*vec2(3.2,1.24)-vec2(1.6,.08);
        float distal=1.-vaneUV.y;
        float path=distal-.31*sqrt(vaneUV.x*vaneUV.x+.005);
        float rib=cheekBarbs(vec2(vaneUV.x*3.1,path*27.));
        vaneShift=(floor(vNormalMapUv*vec2(4.,2.))-.5)*.142
                 +vec2(.010*sin(3.5*vaneUV.x),.017*sin(2.9*distal));
        // Local unzipped barbs are oblique to the shaft and turn the
        // opposite way across it. Two neighbouring feathers can therefore
        // cross even inside a single well-groomed tract.
        float across=abs(vaneUV.x)*${material.name.startsWith('Orbital') ? '.145' : '.245'};
        float continuity=smoothstep(3.5,7.8,vCheek.x)*smoothstep(-12.,-6.,vCheek.y)*(1.-smoothstep(3.,7.,vCheek.y));
        float along=distal*${material.name.startsWith('Orbital') ? '1.24' : '2.90'};
        vec2 branch=vec2(along+.23*across,.33*along-across)/2.65+vaneShift*4.*vec2(1.-.32*continuity,1.-.82*continuity);
        float layer=texture2D(cheekBarbGrain,branch).r-.5;
        float shading=(1.+.17*rib)*exp2(.48*layer);` : '';
      shader.fragmentShader = kernel + '\n' + shader.fragmentShader
        .replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
          if(vCheek.z>.0001) {
            vec2 vaneShift=vec2(0.);
            ${vane}
            vec3 detail=cheekReflectance(diffuseColor.rgb,vaneShift);
            ${intrinsic ? 'detail*=shading;' : ''}
            diffuseColor.rgb=mix(diffuseColor.rgb,detail,vCheek.z);
          }`);
    };
    material.customProgramCacheKey = () => key+'-auricular-barbs-'+Number(intrinsic);
    material.needsUpdate = true;
  });
}
