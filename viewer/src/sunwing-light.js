import {covertExtinction} from './flight-coverts.js';
import {slabFunctions} from './solar-table.js';
import {blocker,createSolarField} from './sun-disc.js';
import {MathUtils, Vector3} from 'three';

// Share the woodland shader's keratin table. The film supplies one moving
// solar direction in world coordinates. vViewPosition already follows every
// bone, iris camera, morph and wing bend, so no new varying is necessary.
const declarations = `
uniform vec3 swToSun, swCenter, swBasisU, swBasisV;
uniform float swStrength, swTime, swGlint, swAvoid, swBeam, swDebug, swCanopy;

// Continuous field of soft leaf shadows. Four corners share the same hash
// when evaluated from either side of a cell. No frame-dependent randoms.
float swShadeNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f*f*(3.-2.*f);
  vec4 n = fract(dot(i, vec2(.1031,.11369)) + vec4(0.,.1031,.11369,.21679));
  n *= n+31.71;
  n = fract(n*(n+.163));
  return mix(mix(n.x,n.y,f.x),mix(n.z,n.w,f.x),f.y);
}
float swSunWindow(vec3 localPoint) {
  // Project each surface onto one world-space plane perpendicular to
  // the sun. The bird crosses the shadows. Only wind moves the leaves.
  vec3 p = localPoint + swCenter;
  vec2 z = vec2(dot(p,swBasisU),dot(p,swBasisV));
  z += vec2(.0071,-.0034)*swTime;
  z += .0036*vec2(sin(1.31*swTime),cos(.94*swTime));
  mat2 turn = mat2(.8,.6,-.6,.8);
  float canopy = swShadeNoise(z*5.9 + vec2(4.79,3.21));
  float gaps = swShadeNoise(turn*z*19.1 + vec2(5.26,-1.7));
  float leaves = swShadeNoise(z*vec2(37.,45.) + vec2(3.92,8.74));
  return smoothstep(.315,.655,.51*canopy + .34*gaps + .15*leaves);
}
`;

const common = `
  vec3 swPoint = (cameraPosition-swCenter) - vViewPosition*mat3(viewMatrix);
  vec3 swLight = mat3(viewMatrix)*swToSun;
  vec3 swView = normalize(vViewPosition);
  vec3 swN = normalize (mix(nonPerturbedNormal,normal,.39));
  float swFacing = dot(swN,swLight);
  float swBack = clamp(-swFacing,0.,1.);
  float swAlign = clamp(-dot(swView,swLight),0.,1.);
  float swForward = swAlign*swAlign*swAlign*swAlign;
  float swEdge = pow(1.-clamp(abs(dot(swView,swN)),0.,1.),2.45);
  float swGap = swSunWindow(swPoint);
  float swSun = swCanopy*mix(.21+.79*swGap,.77+.23*swGap,swGlint);
  vec3 swOut = outgoingLight * mix(vec3(.757,.789,.854),vec3(1.205,1.155,1.079),swGap);
`;


// The light field contains posed blockers in sun space. Apply it to the
// direct sun separately from sky and woodland bounce, including on the rim.
function illumination(tract,charted,table,directional,covert){
  // Beer-Lambert on each sun-space ray, before averaging coverage. Thin
  // sheets add a projected path length. A solid stops the entire beam.
  // Use the receiver normal for a compact equivalent parallel stack.
  if(directional)return `
    float swMu=clamp(abs(dot(normalize(nonPerturbedNormal),swLight)),0.,1.);
    float swOutMu=clamp(abs(dot(normalize(nonPerturbedNormal),swView)),0.,1.);
    float swStack=-log(clamp(swPath.r/max(swPath.b,.0001),.001,1.))/.35;
    float swTau=swMu*swStack;
    float swShaft=0.,swWeb=1.,swGlyph=0.,swEdgeGlow=0.;
    ${charted?`
    swGlyph=fwBarbs(fwCoord);
    swShaft=fwShaft(fwCoord);
    float swMargin=fwMargin(fwCoord);
    swTau+=fwSheet(fwCoord,swShaft,swMargin,swMu)+.134*swGlyph;
    swWeb=(1.-fwClosed)*(.36+.64*smoothstep(.11,.65,fwCoord.y))*(1.-.86*swShaft);
    swEdgeGlow=swMargin*swEdge*(1.-fwClosed);
    `:covert?`
    float swSpan=smoothstep(.028,.077,length(swPoint));
    float swMargin=ccEdge(swCovert);
    swShaft=ccAxis(swCovert);
    swTau+=ccFeatherDepth(swCovert,swShaft,swMargin);
    float distal=smoothstep(.14,.99,swCovert.y);
    swWeb=(.16+.84*swSpan)*(.29+.67*distal)*(1.-.57*swShaft);
    float small=step(1.5,swCovert.w);
    swWeb*=mix(.99,.40+.33*swSpan,small);
    swEdgeGlow=swMargin*swEdge;
    `:`
    float swSpan=smoothstep(.036,.086,length(swPoint));
    float swWeave=clamp(dot(diffuseColor.rgb,vec3(1.8,2.5,.93)),.21,1.);
    swTau+=1.19+.84*(1.-swWeave)+.86*(1.-swSpan);
    swWeb=(.21+.79*swSpan*swSpan)*(.34+.53*swWeave);
    `}
    vec4 swTransport=swResponse(swTau,swMu,swOutMu,swAlign);
    float swBackFace=1.-smoothstep(-.03,.24,dot(normalize(nonPerturbedNormal),swLight));
    vec3 swScattered=swTransport.rgb*swPath.b*swBackFace;
    // Only an actual sightline into the solar disc receives unscattered
    // rays. Do not add the ballistic term to the entire wing.
    float swRadius=length(swView+swLight);
    float swFootprint=.00001+.54*fwidth(swRadius);
    float swDisc=1.-smoothstep(.00465-swFootprint,.00465+swFootprint,swRadius);
    vec3 swStraight=vec3(swDisc*swTransport.a*swPath.b);
    float swRadiance=(.42+.92*swForward+swHero*7.45)*swBeam;
    vec3 swBeamLight=vec3(1.,.84,.619)*(swScattered+swStraight*8.5);
    swOut*=mix(1.,.102,swHero)*(.78+.22*swGate);
    swOut+=swBeamLight*swRadiance*swWeb*swSun*(1.-.043*swGlyph);
    swOut+=vec3(.12,.083,.05)*swEdgeGlow*swSun*swGate*(.22+.74*swForward);
  `;
  if(charted&&(tract==='remex'||tract==='tail'))return `
    float swMu=abs(dot(normalize(nonPerturbedNormal),swLight));
    float swGlyph=fwBarbs(fwCoord),swRachis=fwShaft(fwCoord);
    float swD=fwOpticalDepth(fwCoord,swRachis,fwMargin(fwCoord));
    float swReveal=smoothstep(.17,.77,fwCoord.y);
    float swBent=(1.-smoothstep(.0,.26,swFacing))*(1.-fwClosed);
    float swOpacity=clamp(swD-.046*swHero*swReveal+.021*swGlyph,.06,1.);
    ${table?'vec4 swT=texture2D(remexTransmission,vec2(swMu,swOpacity));':'vec4 swT=exp(-vec4(1.9,2.5,3.2,4.8)*swOpacity/(.34+.66*swMu));'}
    vec3 swSoft=max(vec3(0.),swT.rgb-swT.aaa);
    vec3 swStraight=swT.aaa*(.21+.79*pow(swAlign,11.));
    vec3 swIncoming=vec3(1.,.856,.618)*(swSoft+swStraight)
      * (.16+.84*swReveal)*(.198+.802*swMu)*(1.-.927*swRachis)
      * (1.-.076*swGlyph)*swSun*swBent;
    vec3 swFilter=vec3(swGate,pow(swGate,1.108),pow(swGate,1.234));
    float swRadiance=(.59+1.28*swForward+swHero*15.9)*swBeam;
    swOut*=mix(1.,.102,swHero)*(.78+.22*swGate);
    swOut+=swIncoming*swRadiance*swFilter;
    swOut+=vec3(.12,.083,.05)*fwMargin(fwCoord)*swSun*swEdge*swGate*(1.-fwClosed)*(.22+.74*swForward);
  `;
  if(tract==='covert'||tract==='greater'||tract==='shoulder')return `
    float swSpan=smoothstep(.026,.066,length(swPoint));
    float swMu=abs(dot(normalize(nonPerturbedNormal),swLight));
    float swWeave=clamp(dot(diffuseColor.rgb,vec3(1.8,2.5,.93)),.21,1.);
    float swPass=pow(swGate,.75);
    float swRise=swSpan*swSpan*(.19+.81*swMu)*(.39+.61*swWeave);
    float swFlux=swSun*swPass*swRise*swBeam*(.12*swBack+swForward*(.24+swHero*6.42));
    swOut*=mix(1.,.175,swHero)*(.74+.26*swGate);
    swOut+=vec3(1.,.672,.372)*swFlux;
  `;
  if(tract==='shaft')return `
    swOut*=mix(1.-.26*swBack,.08,swHero);
    swOut+=vec3(.054,.041,.024)*swEdge*swSun*swGate*smoothstep(.15,.78,swFacing);
  `;
  if(tract==='feet')return `
    float swBelow=.5-.5*dot(swN,mat3(viewMatrix)*vec3(0.,1.,0.));
    vec3 swBounce=sqrt(max(diffuseColor.rgb,vec3(0.)))*vec3(.52,.39,.31)
       *(.21+.45*max(0.,swFacing)+.27*swGap)*(.51+.49*swBelow);
    swOut=mix(outgoingLight,swOut+swBounce,smoothstep(.28,.96,swStrength));
    swOut=swOut*mix(1.,.235,swHero)+vec3(.48,.252,.097)*swEdge*swSun*swGate*(.1+.92*swHero);
  `;
  const horn=tract==='bill',eye=tract==='eye';
  return `
    vec3 swBaseNormal=normalize(nonPerturbedNormal);
    float swGrazing=1.-clamp(abs(dot(swBaseNormal,swView)),0.,1.);
    vec3 swCameraSun=swLight;
    float swRim=pow(swGrazing,5.1)*smoothstep(-.245,.27,dot(swBaseNormal,swCameraSun));
    float swFineEdge=swEdge*swEdge*smoothstep(-.27,.48,dot(swN,swCameraSun));
    float swPale=smoothstep(.054,.41,diffuseColor.b);
    float swUp=clamp(dot(swBaseNormal,mat3(viewMatrix)*normalize(vec3(-.31,-.75,.45))),0.,1.);
    vec3 swBody=outgoingLight*${eye?'vec3(.52,.61,.72)':'vec3(.298,.323,.35)'};
    swBody+=vec3(.058,.071,.077)*swUp*swPale;
    swBody+=vec3(1.,.627,.192)*(${horn?'10.7':eye?'1.07':'2.76'}*swRim+
             ${horn?'6.4':'.28'}*swFineEdge)*swSun*swGate;
    swOut=swOut*(.91+.09*swGate)+vec3(.131,.091,.057)*swEdge*swSun*swGate*smoothstep(-.3,.6,swFacing);
    swOut=mix(swOut,swBody,swHero);
  `;
}

function tractOf(name){
  if(/^(Primaries|Secondaries)/.test(name))return 'remex';
  if(/^Greater_coverts/.test(name))return 'greater';
  if(/^Flight_feather_shafts/.test(name))return 'shaft';
  if(/^(Alulae|Median_|Open_wing|Scapular_|Wing_junction|Tail_junction)/.test(name))return 'covert';
  if(/^(Hindlimbs_|Leg_skin)/.test(name))return 'feet';
  if(/^Rectrices/.test(name))return 'tail';
  if(/^Folded_/.test(name))return 'shoulder';
  if(/^(Bill_|Face_\|_rictal)/.test(name))return 'bill';
  if(/^(Eye_globe|Periocular_|Third_eyelid|Lower_eyelid)/.test(name))return 'eye';
  if(/^(Contour_|Ventral_contour|Facial_plumage|Continuous_contour|Orbital_coverts|Lores_|Leg_plumage)/.test(name))return 'contour';
  return null;
}

function finish(base,tract,uniforms,field,avoid,chart,covert){
  const material=base.clone(),previous=base.onBeforeCompile.bind(base);
  const key=base.customProgramCacheKey();
  material.customProgramCacheKey=()=>key+'-solar-v5-'+Number(covert)+tract+Number(!!uniforms.swSlab)+Number(chart)+field.stats.layers+'-'+field.stats.taps;
  material.onBeforeCompile=(shader,renderer)=>{
    previous(shader,renderer);
    Object.assign(shader.uniforms,uniforms,field.uniforms,{swAvoid:{value:avoid}});
    const source=shader.fragmentShader;
    const charted=chart&&source.includes('varying vec4 fwCoord;');
    const directional=!!uniforms.swSlab&&['remex','tail','covert','greater','shoulder'].includes(tract);
    const effect=illumination(tract,charted,!!shader.uniforms.remexTransmission,directional,covert);
    if(covert)shader.vertexShader='attribute vec4 covertChart; varying vec4 swCovert;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\n swCovert=covertChart;');
    const thin=['remex','tail','covert','greater','shoulder','shaft'].includes(tract);
    shader.fragmentShader=(covert?covertExtinction:'')+declarations+field.source+(directional?slabFunctions:"")+source
      .replace('mat3(viewMatrix)*vec3(-0.63,0.82,-1.0)','mat3(viewMatrix)*mix(vec3(-0.63,0.82,-1.0),swToSun,smoothstep(0.,.2,swStrength))')
      .replace('outgoingLight+=transmission*','outgoingLight+=(1.-swStrength)*transmission*')
      .replace('outgoingLight+=vec3(1.,.74,.36)*litEdge','outgoingLight+=(1.-.91*swStrength)*vec3(1.,.74,.36)*litEdge')
      .replace('#include <opaque_fragment>',`
        if(swStrength>.0001){
          ${common}
          float swID=${charted?'fwCoord.z':covert?'swCovert.z':'swAvoid'};
          float swHero=swGlint*smoothstep(.52,.94,swAlign);
          vec3 swPath=swVisible(swPoint,swID);
          float swGate=swPath.r;
          ${effect}
          outgoingLight=mix(outgoingLight,swOut,swStrength);
          if(swDebug>.5) outgoingLight=swDebug<1.5?vec3(swGate):
            swDebug<2.5?${thin?'vec3(swID/255.,swGate,swGap)':'vec3(1.,swGate,swGap)'}:vec3(swGap);
          // False colour by the actual mesh ID seen by the solar pass.
          if(swDebug>3.5){
            float id=swID+.25;
            vec3 hue=.49+.5*cos(2.399963*id+vec3(.1,2.094,4.189));
            outgoingLight=pow(max(hue,vec3(.02)),vec3(2.5))*(.77+.23*abs(swFacing));
          }
          if(swDebug>4.5)outgoingLight=vec3(.24,.225,.20)*(.28+.72*abs(dot(swN,swView)));
          if(swDebug>5.5)outgoingLight=${tract==='feet'?'vec3(1.,.24,.028)':'vec3(.23,.27,.31)*(.32+.68*abs(dot(swN,swView)))'};
        }
        #include <opaque_fragment>
      `);
  };
  return material;
}

/** Attach once, after lightFeathers. The original maps, geometry and
 * transport table stay shared. Film uniforms belong only to this actor. */
export function createSunwingLight(model,options={}) {
  const field=createSolarField(model,options);
  const uniforms = {
    swDebug:{value:0},swBeam:{value:1},swCanopy:{value:1},
    swToSun:{value:new Vector3(0,1,0)}, swCenter:{value:new Vector3()},
    swBasisU:{value:new Vector3(1,0,0)}, swBasisV:{value:new Vector3(0,0,1)},
    swStrength:{value:0}, swTime:{value:0}, swGlint:{value:0},
  };
  if(options.slab)uniforms.swSlab={value:options.slab};
  const variants = new Map(), saved = [];
  model.traverse(mesh => {
    if (!mesh.isMesh || mesh.userData.supersededByRemiges) return;
    const tract = tractOf(mesh.name);
    if (!tract) return;
    const original = mesh.material;
    const adapt = material => {
      if (!material?.isMeshStandardMaterial) return material;
      const avoid=blocker(mesh.name)?.[1]??0,chart=!!mesh.geometry.attributes.flightChart;
      const id = material.uuid + tract + avoid;
      if (!variants.has(id)) variants.set(id,finish(material,tract,uniforms,field,avoid,chart,!!mesh.geometry.attributes.covertChart));
      return variants.get(id);
    };
    const active = Array.isArray(original) ? original.map(adapt) : adapt(original);
    if (active === original) return;
    saved.push({mesh,original,active});
    mesh.material = active;
  });

  function update({direction, strength, time, center, glint, beam=1,canopy=1},renderer) {
    uniforms.swBeam.value=beam;uniforms.swCanopy.value=canopy;
    const sun = uniforms.swToSun.value.copy(direction).normalize();
    uniforms.swCenter.value.copy(center);
    uniforms.swTime.value = time;
    uniforms.swStrength.value = MathUtils.clamp(strength,0,1);
    uniforms.swGlint.value = MathUtils.clamp(glint,0,1);
    // Rotate the two ground axes onto the solar plane without a sudden
    // change of orientation when the sun crosses the zenith.
    const u = uniforms.swBasisU.value, v = uniforms.swBasisV.value;
    if (sun.y < -.999999) {
      u.set(1,0,0);
      v.set(0,0,-1);
    } else {
      const k = 1/(1+sun.y);
      u.set(1-k*sun.x*sun.x,-sun.x,-k*sun.x*sun.z);
      v.set(-k*sun.x*sun.z,-sun.z,1-k*sun.z*sun.z);
    }
    if(renderer)field.capture(renderer,center,sun,strength>.001?1:0);
  }

  function dispose() {
    field.dispose();options.slab?.dispose();
    for (const {mesh,original,active} of saved) if (mesh.material===active) mesh.material=original;
    for (const variant of variants.values()) variant.dispose();
    variants.clear();
    saved.length = 0;
  }
  return {update,dispose,field,uniforms};
}
