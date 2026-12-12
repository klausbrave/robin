import { ShaderChunk, TextureLoader } from 'three';
import shoulderBandsURL from './shoulder-barb-bands.webp?url';

// The three stored bands are differences in log-linear luminance at 2.6,
// 16 and 85 source-pixel radii. Only the closed-wing tissue inside the
// reference scapular/covert outline is retained. Across the inferior margin,
// overlapping samples of pale greater-covert webs retain their measured scale.
// See quality/evidence/shoulder-cheek/bake_shoulder_bands.py for the baker.
// C-M, Erithacus rubecula profile, CC BY-SA 4.0. Derivative under the same
// license: https://commons.wikimedia.org/wiki/File:Erithacus_rubecula_profile.jpg
const foldedPigment = ShaderChunk.map_fragment.replace('diffuseColor *= sampledDiffuseColor;', `
  // The nine large scapulars on either shoulder fill the first four atlas
  // rows with double-resolution charts. Each of the others has one chart.
  vec2 grid = vec2(18., 11.);
  vec2 atlas = vec2(vMapUv.x, 1.-vMapUv.y) * grid;
  float span = atlas.y < 4. ? 2. : 1.;
  vec2 cell = floor(atlas/span);
  vec2 local = fract(atlas/span);
  vec2 phase = vec2(
    fract(sin(dot(cell,vec2(127.1,311.7)))*43758.545),
    fract(sin(dot(cell,vec2(73.9,156.1)))*16937.331)
  ) - .5;

  // Register the raised mantle crown, foremost scapular junction and rear
  // taper in anatomical millimetres. Position precedes morphing and skinning.
  // The right and left vanes inherit their own chart offsets and follow their
  // own rotations. A changing camera or extending wing cannot slide the grain.
  vec3 rest = vec3(vShoulderMM,1.);
  vec2 tract = vec2(dot(rest,vec3(5.957035,-.928317,488.797812)),
                    dot(rest,vec3(-4.188875,-6.799856,891.980080)));
  tract += vec2(-7., 6.) + 1.6 * phase;
  // Keep the single-bird study on the registered sample. Paired portraits
  // displace individual web detail within the same local neighbourhood.
  vec2 wearPhase = sin(shoulderVariation + 5.7*phase) - sin(5.7*phase);
  tract += wearPhase * vec2(2.7,1.8) * smoothstep(.04,.86,local.y);
  tract = vec2(472.,449.) + .95 * (tract-vec2(472.,449.));
  vec2 sampleUV = clamp((tract-vec2(350.,360.))/vec2(325.,190.), .001, .999);
  vec3 bands = texture2D(shoulderBands,sampleUV,.52).rgb-.5;
  vec3 bandGain=vec3(.68/.22,.38/.38,.41/.25);
  #ifdef REGISTERED_COVERT
    // Preserve broad olive patches from the reference. Its individual barbs
    // have a different slope and alias against the model at very close range.
    float photoPx=max(length(dFdx(tract)),length(dFdy(tract)));
    bandGain*=mix(vec3(.01,.09,.31),vec3(1.),smoothstep(.046,.8,photoPx));
  #endif
  float reflectance = exp2(dot(bands,bandGain));

  // Keep the broad material of each original vane. Restrict the filtered
  // footprint to the inside of its chart so pale neighbours cannot bleed
  // into exposed tips. The two ranks of adult greater coverts carry ash
  // pigment towards the ends of their own webs.
  const float pigmentMip = 5.3;
  vec2 inset = .68 * exp2(pigmentMip) / (span * vec2(112.,336.));
  vec2 inside = span * (cell + clamp(local,inset,1.-inset)) / grid;
  vec3 pigment = textureLod(map,vec2(inside.x,1.-inside.y),pigmentMip).rgb;
  float index = mod(cell.y*18.+cell.x-72.,48.);
  float greater = step(3.99,atlas.y)*step(33.9,index)*(1.-step(39.9,index));
  float tip = greater * smoothstep(.20,.84,local.y+.087*wearPhase.x);
  vec3 web = mix(pigment,sampledDiffuseColor.rgb,.04) * reflectance
    * mix(vec3(1.),vec3(1.38,1.32,1.21),tip);
  sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb,web,shoulderReady);
  diffuseColor *= sampledDiffuseColor;
`);

/** Keep the closed shoulder web attached to its individually modelled vanes. */
export function finishShoulderPlumage(model) {
  const meshes = [
    model.getObjectByName('Folded_wing_|_overlapping_scapulars'),
    model.getObjectByName('Folded_wing_|_overlapping_coverts'),
  ].filter(mesh => mesh?.material?.map);
  // Archived revisions use a different per-feather atlas.
  const atlas = meshes[0]?.material.map.image;
  if (!atlas || Math.abs(atlas.width/atlas.height - 2016/3696) > .002) return;
  const ready = { value: 0 };
  const bands = new TextureLoader().load(shoulderBandsURL, () => { ready.value = 1; });
  bands.flipY = false;
  bands.anisotropy = 1;
  for (const mesh of meshes) {
    const material = mesh.material;
    const prepare = material.onBeforeCompile.bind(material);
    const priorKey = material.customProgramCacheKey();
    material.onBeforeCompile = (shader, renderer) => {
      prepare(shader, renderer);
      shader.uniforms.shoulderBands = { value: bands };
      shader.uniforms.shoulderReady = ready;
      shader.uniforms.shoulderVariation = { value:0 };
      shader.vertexShader = 'varying vec2 vShoulderMM;\n' + shader.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vShoulderMM = position.xy * 1000.;');
      shader.fragmentShader = 'varying vec2 vShoulderMM; uniform sampler2D shoulderBands; uniform float shoulderReady, shoulderVariation;\n'
        + shader.fragmentShader.replace('#include <map_fragment>', foldedPigment);
    };
    material.customProgramCacheKey = () => priorKey + '-folded-shoulder-grain-v2';
    material.needsUpdate = true;
  }
}
