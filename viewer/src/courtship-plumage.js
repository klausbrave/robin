import {Vector4} from 'three';

// Independent adult portraits. These are individual differences in pigment,
// feather wear and posture. Neither palette is a sex or age classification.
// The same components can be assigned to either role in the performance.
export const portraits = {
  sorrel: {phase: 1.92, rust: .93, collar: .91, crown: -.58, body: .34, cheek: .21, shoulder: .145},
  bracken: {phase: 5.37, rust: -.86, collar: -.67, crown: .92, body: .19, cheek: .32, shoulder: .064},
};

const contour = /^(Contour_|Ventral_contour|Facial_plumage|Continuous_contour|Orbital_coverts|Lores_)/;
const folded = /^Folded_wing_\|_(overlapping_|exposed_remex)/;
const mantle = /^(Folded_scapulars|Leg_plumage|Tail_junction|Scapular_|Wing_junction)/;

// Use the bound skull as the reference. Offset the posterior cheek
// registration in mm, leaving the eyelids, orbital shading, barb direction
// and bill untouched. The height and taper differ on each side of each face.
const cheekRegistration = `
  float portraitSide = sign(vCheekSide);
  float portraitFan = smoothstep(2.0,6.9,p.x)*(1.-smoothstep(11.,16.,p.x));
  float portraitBend = sin(.62*p.y + individual.x + .56*portraitSide);
  marking += portraitFan * vec2(
    individual.z*(1.64 + .33*portraitBend) + .21*portraitSide,
    .84*individual.y + .41*portraitBend + .27*portraitSide
  );
`;

// Shape changes use the same field on the undercoat, vanes and short fringe.
// Avoid a discontinuity at the seam on the belly. The crown can change by
// less than a millimetre and the bill and socket keep their bind positions.
const contourShape = `
  {
    vec3 pp = position * 1000.;
    float crest = smoothstep(81.5,90.2,pp.y) * smoothstep(-33.,-21.,pp.x);
    float bib = smoothstep(28.,44.,pp.y) * (1.-smoothstep(51.,66.,pp.y))
                * (1.-smoothstep(-18.,-4.,pp.x));
    transformed.y += individual.w * .00076 * crest;
    transformed.x += .00044 * individual.z * bib;
    transformed.z += .00036 * individual.y * bib * clamp(pp.z/16.,-1.,1.);
    #ifdef USE_MAP
      // The contour charts run from the crown to the vent, 67.5 mm.
      // A few rows of overlapping orange tips extend into the buff belly.
      vMapUv.y += bib * (.017 * individual.z + .004*sin(.63*pp.z + individual.x));
    #endif
  }
`;

// Colour follows the measured pigment. Keep the variation on each side of
// the breast boundary, without painting new orange or white areas on top.
const contourTint = `
  {
    vec3 pp = restFeather;
    float sidePhase = individual.x + pp.z*.052;
    float mottleStrength = sin(.32*pp.x + .17*pp.y + sidePhase)
                * sin(.11*pp.x - .42*pp.y + .23*pp.z);
    float bib = smoothstep(.22,.67,(diffuseColor.r-diffuseColor.b)/
                                      max(.016,diffuseColor.r+diffuseColor.b));
    float bibRegion = bib * (1.-smoothstep(-14.,0.,pp.x)) * smoothstep(31.,46.,pp.y);
    float crown = smoothstep(69.,85.,pp.y);
    float mantle = smoothstep(-15.,8.,pp.x);
    vec3 cool = vec3(.13,.034,-.075)*individual.w;
    vec3 olive = vec3(.06,.102,-.058)*individual.y;
    vec3 grey = vec3(-.036,.055,.13)*individual.z;
    vec3 plain = mix(grey,olive,mantle) + crown*cool;
    vec3 orange = vec3(.054,-.145,-.114)*individual.y;
    diffuseColor.rgb *= 1. + mix(plain,orange,bibRegion) + .056*mottleStrength;
  }
`;

// Model each atlas island as a separate feather. The registration swatch at
// tile 197 has no shaft and stays put. Exposed remiges are tiles 168–191.
// No time or screen-space inputs enter this transform. The root stays seated
// and detached barbs sharing a tile undergo exactly the same bend as the web.
const chart = `
  vec2 patchUV = vec2(vMapUv.x,1.-vMapUv.y)*vec2(18.,11.);
  float scaleCell = patchUV.y < 4. ? 2. : 1.;
  vec2 island = floor(patchUV/scaleCell);
  float indexCell = dot(island,vec2(1.,18.))*scaleCell;
  vec2 padding = vec2(3./112.,3./336.)/scaleCell;
  vec2 webUV = clamp((fract(patchUV/scaleCell)-padding)/(1.-2.*padding),0.,1.);
  float spanWeb = 2.*webUV.x-1.;
  float stationWeb = webUV.y;
  float remexWeb = step(167.5,indexCell)*(1.-step(191.5,indexCell));
  float identity = individual.x + dot(island,vec2(4.176,17.812));
  float featherBias = sin(identity*1.172);
  float featherWear = sin(identity*2.287 + .3);
`;

const wingShape = `
  #ifdef USE_MAP
  {
    ${chart}
    float exposed = smoothstep(.08,.96,stationWeb) * (1.-step(196.5,indexCell));
    float camber = sin(3.141593 * stationWeb);
    float lift = mix(.18,.31,remexWeb)*featherBias + .085*individual.z;
    float sweep = mix(.38,.97,remexWeb) * featherWear;
    transformed.xyz += .001 * exposed * vec3(
      sweep, lift + .17*spanWeb*featherWear + .21*camber*sin(identity),
      sign(position.z)*(.21*featherBias + .1*camber*individual.y)
    );
  }
  #endif
`;

const wingTint = `
  #ifdef USE_MAP
  {
    ${chart}
    // The supplied remex pigment has a very bright, continuous selvage.
    // Wear breaks the contrast of that edge in uneven lengths along the shaft.
    float weather = .5 + .5*sin(9.6*stationWeb + identity + .66*sin(19.*stationWeb));
    float hem = smoothstep(.38,.82,abs(spanWeb));
    float pale = smoothstep(.068,.23,dot(diffuseColor.rgb,vec3(.24,.67,.09)));
    float soften = remexWeb * pale * (.48 + .34*hem) * (.91-.22*weather);
    float distal = smoothstep(.52,.95,stationWeb);
    float vane = (.115*featherBias + .073*featherWear*distal);
    vec3 patina = vec3(.068,.027,-.09)*individual.z;
    vec3 margin = vec3(.085,.039,-.066) * hem * weather;
    diffuseColor.rgb *= (1.-soften) * (1.+patina+margin+vane);
  }
  #endif
`;

const mantleTint = `
  diffuseColor.rgb *= 1. + vec3(.070,.039,-.076)*individual.z;
`;

// UV layout from source/tail_junction.py. Both halves of the twelve-feather
// fan are registered from the inner to the outer web, root to tip.
const tailChart = `
  vec2 tiles = vec2(vMapUv.x,1.-vMapUv.y)*vec2(4.,3.);
  vec2 web = clamp((fract(tiles)-.04)/.92,0.,1.);
  float feather = dot(floor(tiles),vec2(1.,4.));
  float phase = feather*1.62+individual.x;
  float width = 2.*web.x-1.;
`;

const tailShape = `
  #ifdef USE_MAP
  {
    ${tailChart}
    float exposed = smoothstep(.29,.97,web.y);
    transformed.x += .00086*exposed*sin(phase);
    transformed.y += .00036*exposed*(sin(2.3*phase)+.32*width);
  }
  #endif
`;
const tailTint = `
  #ifdef USE_MAP
  {
    ${tailChart}
    float across = abs(width);
    float shaft = 1.-smoothstep(.012,.048+.42*fwidth(width),across);
    float bundle = web.y*(57.+.47*feather)-7.2*pow(across,1.13)+.19*sin(9.*web.y+.42*feather);
    float grain = cos(bundle*6.283185)*(1.-smoothstep(.16,.50,fwidth(bundle)));
    float age = .5+.5*sin(phase+10.7*web.y+.68*sin(3.*width+8.1*web.y));
    float rim = smoothstep(.68,.97,across) * (.4+.6*age);
    diffuseColor.rgb *= vec3(.876,.854,.788) + vec3(.056,.024,-.051)*individual.z;
    diffuseColor.rgb *= .90+.135*sin(phase)+.25*shaft+.23*rim+.105*grain;
  }
  #endif
`;

const finishes = {
  wing: [wingShape,wingTint], contour: [contourShape,contourTint],
  tail: [tailShape,tailTint], mantle: ['',mantleTint],
};

function adapt(original, tract, uniform) {
  // Material.clone shares maps but Three deliberately omits compile hooks.
  // Chain the prepared skinning, cheek, vane and daylight shaders explicitly.
  const material = original.clone();
  const key = original.customProgramCacheKey();
  const prepare = original.onBeforeCompile.bind(original);
  material.customProgramCacheKey = () => key + '-robin-portrait-v1-' + tract;
  material.onBeforeCompile = (shader, renderer) => {
    prepare(shader, renderer);
    shader.uniforms.individual = uniform;
    if (shader.uniforms.shoulderVariation) shader.uniforms.shoulderVariation = {value:uniform.value.x};
    const declaration = 'uniform vec4 individual;\n';
    let vertex = shader.vertexShader, fragment = shader.fragmentShader;
    if (tract === 'contour') {
      if (!vertex.includes('varying vec3 restFeather;')) {
        vertex = 'varying vec3 restFeather;\n' + vertex.replace('#include <begin_vertex>',
          '#include <begin_vertex>\nrestFeather=position*1000.;');
        fragment = 'varying vec3 restFeather;\n' + fragment;
      }
      fragment = fragment.replace('vec2 reg=(marking', cheekRegistration + 'vec2 reg=(marking');
    }
    const [shape,tint] = finishes[tract];
    shader.vertexShader = declaration + vertex.replace('#include <morphtarget_vertex>',
      '#include <morphtarget_vertex>\n' + shape);
    shader.fragmentShader = declaration + fragment.replace('#include <alphatest_fragment>',
      '#include <alphatest_fragment>\n' + tint);
  };
  return material;
}

export function dressRobin(model, portrait) {
  const {phase,rust,collar,crown} = portrait;
  const uniform = {value:new Vector4(phase,rust,collar,crown)};
  const variants = new Map(), saved = [];
  model.traverse(mesh => {
    if (!mesh.isSkinnedMesh || !mesh.material?.isMeshStandardMaterial) return;
    const name = mesh.name;
    const tract = contour.test(name) ? 'contour' : folded.test(name) ? 'wing'
      : name === 'Rectrices' ? 'tail' : mantle.test(name) ? 'mantle' : null;
    if (!tract) return;
    const base = mesh.material, id = base.uuid + tract;
    if (!variants.has(id)) variants.set(id,adapt(base,tract,uniform));
    saved.push([mesh,base]);
    mesh.material = variants.get(id);
  });
  return () => {
    for (const [mesh,base] of saved) mesh.material = base;
    for (const variant of variants.values()) variant.dispose();
  };
}
