import {pedalSurface} from './pedal-surface.js';
const parts = /^(Tarsal integument|Leg skin \||Scutella \||Unguis \|)/;

// All relief dimensions are in millimetres. Filter each scale band at
// its own sampling limit, including the longitudinal lines in the horn.
const common=/* glsl */`
  varying vec4 vScale; varying vec4 vScute;
  varying vec3 vLegMM;
  varying float vDigitalBend;
  float keratinHash(vec2 p){
    vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float keratinNoise(vec2 p) {
    vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(keratinHash(i),keratinHash(i+vec2(1.,0.)),f.x),
               mix(keratinHash(i+vec2(0.,1.)),keratinHash(i+1.),f.x),f.y);
  }
  float scuteResolved(float distanceMM,float period) {
    return 1.-smoothstep(.17,.84,distanceMM/period);
  }
`;

const skin=/* glsl */`
  float digitID=abs(vScute.w);
  float shaft=step(4.5,digitID), pad=1.-step(.5,digitID);
  float dp=length(fwidth(vLegMM));
  float above=vScute.x;
  float side=vScute.y;
  float progress=vScute.z;
  vec2 surface=vLegMM.xy+vLegMM.zz*vec2(.45,.71);
  vec2 transverse=vLegMM.xz+vLegMM.yy*vec2(-.42,.37);
  float skinFine=scuteResolved(dp,.088);
  float fine=scuteResolved(dp,.191);
  float tone=keratinNoise(surface*.67);
  float stain=keratinNoise(transverse*2.2);
  float wear=keratinNoise(surface*6.37+stain*.45);
  float speckle=keratinNoise(transverse*12.58);
  float grain=(speckle-.5)*skinFine;
  float pores=(wear-.5)*fine;
  float plate=clamp(vScale.x,0.,1.);
  float crease=vScale.y*scuteResolved(dp,.314);
  float lip=vScale.z*scuteResolved(dp,.275);
  float shield=vScale.w;
  float knuckle=clamp(vDigitalBend,0.,1.);
  float flank=1.-smoothstep(-.14,.57,above);
  // Irregular reticula grade into the sole. Material coordinates live on
  // the rest surface, so nothing scrolls when a toe changes curvature.
  vec2 cells=mix(surface,transverse,.57)*vec2(5.78,5.87);
  cells+=vec2(.44*stain,.32*tone);
  cells.x+=.25*sin(cells.y*1.4);
  float cellDist=1.;
  vec2 baseCell=floor(cells);
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec2 id=vec2(i,j);
    vec2 delta=id+.19+.62*vec2(keratinHash(baseCell+id),keratinHash(baseCell+id+3.07))-fract(cells);
    cellDist=min(cellDist,dot(delta,delta));
  }
  float reticula=(1.-smoothstep(.044,.33,cellDist))*scuteResolved(dp,.218)*(1.-plate)*(.28+.72*flank);
  float soil=(tone-.5)*.4+(stain-.5)*.26+pores*.39+grain*.42;
  float dry=clamp(shield*.66+plate*.24+stain*.26,0.,1.);
  vec3 dermis=mix(vec3(.158,.090,.059),vec3(.082,.044,.034),tone);
  vec3 horn=mix(vec3(.039,.021,.020),vec3(.103,.065,.051),dry);
  horn+=vec3(.009,.009,.011)*knuckle;
  vec3 pigment=mix(dermis,horn,clamp(.16+plate*.84+shaft*.26,0.,1.));
  float tendon=shaft*(1.-smoothstep(.02,.264,abs(side-.24)))*smoothstep(.62,.94,above);
  float heel=smoothstep(.83,.99,progress)*shaft;
  pigment*=.57+.43*smoothstep(-.92,.29,above);
  pigment*=.95+.22*tendon+.35*pores;
  pigment=mix(pigment,pigment*vec3(.63,.70,.87),heel*.76);
  float fineCracks=smoothstep(.618,.85,keratinNoise(surface*vec2(7.3,2.5)+.32*tone))*(.38+.62*plate)*fine;
  pigment*=1.-.32*fineCracks;
  pigment*=1.-.20*pad-.24*knuckle-.22*smoothstep(.89,1.,progress)*(1.-shaft);
  float bevel=lip*(.59+.59*wear);
  diffuseColor.rgb=(pigment*(1.+soil)+vec3(.031,.025,.018)*reticula
    +vec3(.095,.078,.061)*bevel)*(1.-.49*crease);
  float surfaceMM=.001*(.012*pores+.012*grain+.029*reticula+.009*bevel-.011*crease-.008*fineCracks);
  float hornRoughness=clamp(.552-.184*plate-.095*lip+.14*crease+.31*pores+.27*grain-.052*reticula-.053*tendon,.244,.84);
`;

const claw=/* glsl */`
  float progress=vScute.z;
  float dp=length(fwidth(vLegMM));
  float lamellae=sin(vScute.y*17.+vScute.x*6.+progress*3.);
  float tooth=scuteResolved(dp,.097);
  float fleck=keratinNoise((vLegMM.xy+vLegMM.zy*.83)*11.);
  float line=tooth*(.3+.7*fleck);
  float polished=smoothstep(.03,.33,progress);
  float tip=smoothstep(.72,.99,progress);
  vec3 horny=mix(vec3(.052,.031,.018),vec3(.015,.008,.006),polished);
  horny+=vec3(.057,.026,.012)*tip+.017*line*max(0.,lamellae);
  diffuseColor.rgb=horny*(1.+tooth*(.14*lamellae+.37*(fleck-.5)))*(.47+.53*smoothstep(-.31,.21,vScute.x));
  float surfaceMM=.0000041*lamellae*tooth;
  float hornRoughness=.285+.127*progress+.055*tooth*lamellae+.21*(1.-polished);
`;
function materialFor(original,isClaw){
  const m=original.clone();
  // Standalone relief on all cameras replaces the old near-only skins.
  m.name='Pedal keratin · '+original.name;
  m.map=null;
  m.normalMap=null;
  m.color.setRGB(1,1,1);
  m.customProgramCacheKey=()=>isClaw?'robin-claw-3':'robin-integument-3';
  m.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec4 scuteLayer; attribute vec4 podotheca; attribute float digitalBend; varying float vDigitalBend; varying vec4 vScale; varying vec4 vScute; varying vec3 vLegMM;\n'+
      shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvScale=scuteLayer;vScute=podotheca;vDigitalBend=digitalBend;vLegMM=position*1000.;');
    shader.fragmentShader=common+shader.fragmentShader
      .replace('#include <lights_physical_fragment>','#include <lights_physical_fragment>\nmaterial.specularColor*='+(isClaw?'1.09;':'.83;'))
      .replace('#include <color_fragment>','#include <color_fragment>\n'+(isClaw?claw:skin))
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=hornRoughness;')
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec3 legDX=dFdx(-vViewPosition), legDY=dFdy(-vViewPosition);
        vec3 legS=cross(legDY,normal),legT=cross(normal,legDX);
        float densityLeg=dot(legDX,legS)*faceDirection;
        vec3 gradLeg=sign(densityLeg)*(dFdx(surfaceMM)*legS+dFdy(surfaceMM)*legT);
        normal=normalize(max(abs(densityLeg),1.e-15)*normal-gradLeg);
      `);
  };
  return m;
}

export function finishLegs(model){
  const old=[];
  model.traverse(mesh=>{
    if(!mesh.isSkinnedMesh||!parts.test(mesh.material?.name))return;
    const {material,geometry,visible}=mesh;
    old.push({mesh,material,geometry,visible});
    if(material.name.startsWith('Scutella')){
      // The old free cylinders cross the digit shell in four places.
      mesh.visible=false;
      return;
    }
    const isClaw=material.name.startsWith('Unguis');
    mesh.geometry=pedalSurface(mesh,isClaw?'claw':material.name.startsWith('Leg skin')?'leg':'skin');
    mesh.material=materialFor(material,isClaw);
  });
  return ()=>{
    for(const {mesh,material,geometry,visible} of old){
      if(mesh.geometry!==geometry)mesh.geometry.dispose();
      if(mesh.material!==material)mesh.material.dispose();
      Object.assign(mesh,{geometry,material,visible});
    }
  };
}
