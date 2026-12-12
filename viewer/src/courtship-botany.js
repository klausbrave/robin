import { DoubleSide, MeshStandardMaterial } from 'three';

// Seamless value noise on a cylindrical chart. X is periodic, Y follows
// the growth axis of each limb. Only the bark needs the larger shader.
const noise = /* glsl */ `
  float plantHash(vec2 p) {
    vec3 h=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    h+=dot(h,h.yzx+33.33);
    return fract((h.x+h.y)*h.z);
  }
  float barkBand(vec2 uv, float count, float density) {
    vec2 p=uv*vec2(count,density);
    vec2 ij=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    float left=mod(ij.x,count), right=mod(left+1.,count);
    float lo=mix(plantHash(vec2(left,ij.y)),plantHash(vec2(right,ij.y)),f.x);
    float hi=mix(plantHash(vec2(left,ij.y+1.)),plantHash(vec2(right,ij.y+1.)),f.x);
    return mix(lo,hi,f.y);
  }
`;

export function willowMaterial(contacts) {
  const mat=new MeshStandardMaterial({vertexColors:true,side:DoubleSide,roughness:.88});
  mat.name='Willow · weathered plates, opened grain and crustose lichen';
  mat.customProgramCacheKey=()=> 'courtship-willow-v5';
  mat.onBeforeCompile=shader=>{
    if(shader.uniforms)shader.uniforms.padContact={value:contacts};
    shader.vertexShader='varying vec3 branchMM; varying vec2 vStem;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nvStem=uv;branchMM=position*1000.;');
    shader.fragmentShader=noise+`
      varying vec3 branchMM;
      varying vec2 vStem;
      uniform vec4 padContact;
      // A ring of bark is divided into staggered, long overlapping scales.
      // Wrap the seed index but leave its position unwrapped, so distances
      // and the direction of each fissure agree at the cylindrical seam.
      vec3 willowPlates(vec2 uv) {
        vec2 p=uv*vec2(18.,4.4), cell=floor(p), f=fract(p);
        float nearest=9., nextBest=9., age=0.;
        vec2 a=vec2(0.), b=vec2(0.);
        for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++) {
          vec2 offset=vec2(float(i),float(j));
          vec2 key=cell+offset;
          key.x=mod(key.x,18.);
          float seed=plantHash(key);
          vec2 centre=.14+.72*vec2(seed,plantHash(key+vec2(29.3,-13.7)));
          vec2 candidate=offset+centre-f;
          float d=dot(candidate,candidate);
          if(d<nearest) {
            nextBest=nearest; b=a;
            nearest=d; a=candidate; age=seed;
          } else if(d<nextBest) {
            nextBest=d; b=candidate;
          }
        }
        float width=max(.001,length(a-b));
        return vec3(.5*(nextBest-nearest)/width,abs(a.x-b.x)/width,age);
      }
      // Suppress subpixel fibres before taking the normal derivative. This
      // keeps grazing surfaces and fine twigs quiet while orbiting the nest.
      float willowGrain(vec2 p, vec2 footprint, float u, float v) {
        vec2 pixels=footprint*vec2(u,v);
        float coverage=1.-smoothstep(.38,1.42,max(pixels.x,pixels.y));
        return .5+(barkBand(p,u,v)-.5)*coverage;
      }
      float gripShade(float centre) {
        vec2 delta=branchMM.xz-vec2(centre,0.);
        float axial=abs(dot(delta,vec2(.45433,.890835)));
        float arc=dot(delta,vec2(.890835,-.45433));
        float pad=(axial-7.80)/2.02;
        float worn=exp(-pad*pad-arc*arc*.016);
        float foot=exp(-axial*axial*.009-arc*arc*.012);
        return (.42*worn+.21*foot)*smoothstep(-12.,-2.,branchMM.y);
      }
    ` + shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 chart=vStem;
        vec2 footprint=fwidth(vStem);
        // The cylindrical chart pinches near the toe saddles. Weathering
        // and microfractures live in the wood itself, so their scale stays
        // constant in those compressed areas and across the branch forks.
        vec2 stone=(branchMM.xy+vec2(.42,-.73)*branchMM.z)*.01;
        vec2 skin=(branchMM.xz+vec2(-.67,.49)*branchMM.y)*.01;
        vec2 stonePx=fwidth(stone), skinPx=fwidth(skin);
        float sunBleach=barkBand(stone,8.,12.);
        float flint=willowGrain(skin,skinPx,22.,31.);
        float scab=willowGrain(stone,stonePx,39.,63.);
        float cork=willowGrain(skin,skinPx,108.,134.);
        float chaff=willowGrain(stone,stonePx,147.,192.);
        float fleck=.34*scab+.28*cork+.25*chaff+.13*flint;
        float growth=barkBand(chart,5.,2.3);
        float burl=barkBand(chart,11.,5.4);
        float peel=willowGrain(chart,footprint,36.,21.);
        float grit=willowGrain(chart,footprint,113.,86.);
        // Successive layers of growth bend around older scars. Small chips
        // roughen the edges of the long plates without changing their course.
        chart.x+=.044*(growth-.5)+.018*(burl-.5)+.009*(peel-.5)+.004*(grit-.5)
                +.023*(flint-.5)+.011*(scab-.5);
        chart.y+=.054*(burl-.5)+.022*(peel-.5)+.006*(grit-.5)+.028*(flint-.5);
        vec3 plate=willowPlates(chart);
        float grain=willowGrain(chart,footprint,46.,9.3);
        float fibre=willowGrain(chart,footprint,109.,24.);
        float thread=willowGrain(chart,footprint,247.,58.);
        float tooth=willowGrain(chart,footprint,276.,235.);
        float dust=willowGrain(chart,footprint,461.,390.);
        float grainMix=.38*grain+.31*fibre+.21*thread+.10*grit;

        // Long furrows have dark recessed floors. Transverse checks close
        // and reopen irregularly, leaving bridges of intact bark between.
        float erosion=smoothstep(.31,.75,.61*peel+.39*grain);
        float lengthwise=smoothstep(.26,.82,plate.y);
        float openSplit=mix(.17+.63*erosion,.61+.39*erosion,lengthwise)
                       *(.47+.53*smoothstep(.24,.73,flint));
        float aa=min(.16,.45*length(footprint*vec2(18.,4.4)));
        float cut=(1.-smoothstep(.009-aa,.052+aa,plate.x))*openSplit;
        float recess=(1.-smoothstep(.04,.235,plate.x))*openSplit;
        float flake=smoothstep(.024,.14,plate.x)*(1.-smoothstep(.14,.32,plate.x))
                   *smoothstep(.28,.83,.58*grain+.42*peel);
        float split=(1.-smoothstep(.011,.088,abs(grainMix-.34)))
                    *smoothstep(.37,.69,burl+.24*(grit-.5));
        float ridge=clamp(.38+1.03*(grainMix-.5)+.31*plate.z+.11*growth,0.,1.);
        vec3 wood=mix(vec3(.093,.058,.038),vec3(.353,.288,.211),ridge);
        float silver=smoothstep(.42,.83,.42*sunBleach+.24*growth+.21*peel+.13*fibre);
        wood=mix(wood,vec3(.344,.334,.308),.66*silver);
        wood*=.86+.21*flake+.19*(thread-.5)+.18*(tooth-.5)+.22*(dust-.5)
             +1.04*(fleck-.5)+.39*(sunBleach-.5);
        wood*=1.-.35*recess-.24*split;
        float scar=(1.-smoothstep(.022,.103,abs(.62*scab+.38*cork-.31)))
                  *smoothstep(.28,.65,erosion);
        wood=mix(wood,vec3(.027,.016,.010),max(.85*cut,.53*scar));

        // Colonies have a fragmented pale perimeter, a cooler interior,
        // and tiny darker fruiting bodies. A separate damp stain follows
        // the bark underneath the existing modelled moss and rosettes.
        float damp=barkBand(vStem+vec2(.39,.71),8.,8.6);
        float stain=smoothstep(.53,.84,damp+.35*(flint-.5)+.19*(grit-.5)+.13*(tooth-.5));
        wood=mix(wood,vec3(.125,.142,.054)*(.34+.55*grainMix+.71*fleck),.78*stain);
        float island=willowGrain(chart+vec2(.16,.81),footprint,19.,26.);
        float speck=willowGrain(chart+vec2(.39,.11),footprint,68.,75.);
        float colony=.45*island+.17*speck+.18*damp+.20*flint+.17*(tooth-.5)+.31*(fleck-.5);
        float crust=smoothstep(.698,.744,colony);
        float rim=1.-smoothstep(.732,.78,colony);
        float pits=smoothstep(.69,.85,.63*grit+.37*dust);
        vec3 lichen=mix(vec3(.238,.295,.229),vec3(.449,.485,.367),rim);
        lichen*=.78+.37*speck+.29*(tooth-.5)-.59*pits;
        wood=mix(wood,lichen,crust*(.93-.54*cut));
        float contact=padContact.z*gripShade(padContact.x)+padContact.w*gripShade(padContact.y);
        diffuseColor.rgb*=wood*(1.-contact);

        // Physical height in metres. Preserve the contact saddles, reduce
        // sharp scales in the places polished smooth by repeated perching.
        float ribHeight=.001*((.085*plate.z+.19*grainMix+.09*grain+.09*flake
                            -.33*recess-.13*cut-.08*split)*(1.-.83*contact)
                            +.12*crust+.042*tooth+.017*dust+.033*thread
                            +.23*scab+.19*fleck+.061*chaff-.088*scar);
      `)
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor=clamp(.83+.13*recess+.06*crust+.08*(peel-.5)-.19*contact,.63,.98);
      `)
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec3 px=dFdx(-vViewPosition), py=dFdy(-vViewPosition);
        vec3 ax=cross(py,normal), ay=cross(normal,px);
        float det=dot(px,ax)*faceDirection;
        vec3 grad=sign(det)*(dFdx(ribHeight)*ax+dFdy(ribHeight)*ay)/max(abs(det),1.e-13);
        normal=normalize(normal-grad*inversesqrt(1.+.66*dot(grad,grad)));
      `);
  };
  return mat;
}

// Desiccated leaves and spring shoots share the same parametric midrib.
// UV.y carries the distance from the midrib and UV.x follows the leaf.
export function plantMaterial() {
  const mat=new MeshStandardMaterial({vertexColors:true,side:DoubleSide,roughness:.92});
  mat.name='Nest · desiccated leaf veins, moss and fibres';
  mat.customProgramCacheKey=()=> 'courtship-fibres-v2';
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 vPlant; varying vec3 vRoot;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nvPlant=uv; vRoot=position*1000.;');
    shader.fragmentShader=noise + '\nvarying vec2 vPlant; varying vec3 vRoot;\n' + shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 chart=(vRoot.xy+vec2(.33,-.57)*vRoot.z)*.017;
        float grain=barkBand(chart,93.,115.);
        float mottle=barkBand(chart,23.,21.);
        float detail=1.-smoothstep(.25,.96,length(fwidth(chart)*86.));
        diffuseColor.rgb*=.67+.61*mottle+.54*detail*(grain-.5);
        // Leaf-only relief. Tiny blades have zero UVs.
        float offset=abs(vPlant.y);
        float pairs=(vPlant.x-.15*offset+.017*sin(offset*3.7))*6.8;
        float width=clamp(fwidth(pairs),.035,.3);
        float vein=1.-smoothstep(.0,width,abs(fract(pairs+.5)-.5));
        float leaf=step(.0001,vPlant.x);
        float edge=smoothstep(.76,.99,offset);
        float lit=1.+.35*vein+.24*(1.-smoothstep(.02,.09,offset))-.21*edge;
        diffuseColor.rgb*=mix(1.,lit,leaf);
      `);
  };
  return mat;
}
