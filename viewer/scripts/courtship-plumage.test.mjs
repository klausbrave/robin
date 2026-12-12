import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {
  BufferGeometry, Float32BufferAttribute, Group, MeshPhysicalMaterial,
  ShaderLib, SkinnedMesh, Texture, TextureLoader,
} from 'three';
import {dressRobin, portraits} from '../src/courtship-plumage.js';
import {streamlineSkinning} from '../src/feather-skinning.js';
import {lightFeathers} from '../src/woodland-light.js';

// Node needs URL placeholders for the same texture imports Vite resolves
// in the viewer. The actual material/shader hooks below run unmodified.
const hooks = registerHooks({
  load(url,context,next) {
    if (/\.(png|webp)\?(inline|url)$/.test(url)) {
      return {format:'module',shortCircuit:true,source:'export default '+JSON.stringify(url)};
    }
    return next(url,context);
  },
});
const {finishCheekPlumage} = await import('../src/cheek-plumage.js');
const {finishShoulderPlumage} = await import('../src/shoulder-plumage.js');
const {createVaneMicrostructure} = await import('../src/vane-microstructure.js');
hooks.deregister();

const parts = [
  'Contour_relief_|_crown_and_cheek', 'Contour_relief_|_breast_and_belly',
  'Folded_wing_|_overlapping_coverts', 'Folded_wing_|_overlapping_scapulars',
  'Folded_wing_|_exposed_remex_vanes', 'Rectrices', 'Bill_|_lingual_surface',
];
function fixture() {
  const bird = new Group();
  const chart = new Texture({width:2016,height:3696});
  const geometry = new BufferGeometry();
  geometry.setAttribute('uv',new Float32BufferAttribute([0,0],2));
  geometry.setAttribute('uv1',geometry.attributes.uv);
  for (const name of parts) {
    const surface = new MeshPhysicalMaterial({map:chart,normalMap:new Texture()});
    surface.normalMap.channel = 1;
    surface.name = name.startsWith('Contour') ? 'Contour relief | keratin vanes' : name;
    const mesh = new SkinnedMesh(geometry,surface);
    mesh.name = name;
    bird.add(mesh);
  }
  const loader = TextureLoader.prototype.load;
  try {
    TextureLoader.prototype.load = () => new Texture();
    finishShoulderPlumage(bird);
    finishCheekPlumage(bird);
    streamlineSkinning(bird);
    createVaneMicrostructure(bird);
    lightFeathers(bird);
  } finally {
    TextureLoader.prototype.load = loader;
  }
  return bird;
}
const compile = mesh => {
  const shader = {...ShaderLib.physical, uniforms:{}};
  mesh.material.onBeforeCompile(shader);
  return shader;
};

test('portraits share maps, geometry and shader programs while retaining separate uniform state', () => {
  const solo=fixture(), a=solo.clone(), b=solo.clone();
  const restoreA=dressRobin(a,portraits.sorrel), restoreB=dressRobin(b,portraits.bracken);
  for (const name of parts.slice(0,-1)) {
    const ref=solo.getObjectByName(name), left=a.getObjectByName(name), right=b.getObjectByName(name);
    assert.equal(left.geometry,ref.geometry);
    assert.equal(right.geometry,ref.geometry);
    assert.equal(left.material.map,ref.material.map);
    assert.equal(right.material.normalMap,ref.material.normalMap);
    assert.notEqual(left.material,right.material);
    assert.notEqual(left.material,ref.material);
    assert.equal(left.material.customProgramCacheKey(),right.material.customProgramCacheKey());
    assert.ok(left.material.customProgramCacheKey().startsWith(ref.material.customProgramCacheKey()+'-robin-portrait-'));
    const l=compile(left), r=compile(right), s=compile(ref);
    assert.equal(l.vertexShader,r.vertexShader);
    assert.equal(l.fragmentShader,r.fragmentShader);
    assert.notDeepEqual(l.uniforms.individual.value,r.uniforms.individual.value);
    assert.equal(s.uniforms.individual,undefined);
    assert.match(l.vertexShader,/boneMatX=getBoneMatrix/);
    assert.match(l.fragmentShader,/float forwardScatter/);
    assert.equal(l.vertexShader.split('varying vec3 restFeather;').length,2);
    if (name.includes('overlapping')) {
      assert.equal(l.uniforms.shoulderVariation.value,portraits.sorrel.phase);
      assert.equal(r.uniforms.shoulderVariation.value,portraits.bracken.phase);
      assert.equal(s.uniforms.shoulderVariation.value,0);
      assert.equal(l.uniforms.shoulderBands.value,r.uniforms.shoulderBands.value);
      assert.match(l.fragmentShader,/wearPhase/);
    }
  }
  assert.equal(a.children.at(-1).material,solo.children.at(-1).material);
  restoreA();
  assert.equal(a.children[0].material,solo.children[0].material);
  assert.notEqual(b.children[0].material,a.children[0].material);
  restoreB();
  assert.equal(b.children[0].material,solo.children[0].material);
});

test('cheek registration and contour shape precede skinning, wing tint follows vane details', () => {
  const bird=fixture();
  const restore=dressRobin(bird,portraits.bracken);
  const face=compile(bird.children[0]);
  assert.match(face.fragmentShader,/float portraitFan/);
  assert.ok(face.fragmentShader.indexOf('marking += portraitFan') < face.fragmentShader.indexOf('vec2 reg='));
  assert.match(face.fragmentShader,/float mottleStrength/);
  assert.match(face.vertexShader,/float crest/);
  assert.ok(face.vertexShader.indexOf('float crest')<face.vertexShader.indexOf('#include <skinning_vertex>'));
  const shoulder=compile(bird.children[2]), remiges=compile(bird.children[4]);
  assert.match(shoulder.fragmentShader,/float fl=covertLane/);
  assert.match(shoulder.fragmentShader,/float relief=exposed/);
  assert.match(shoulder.fragmentShader,/float soften/);
  assert.ok(shoulder.fragmentShader.indexOf('float relief=exposed')<shoulder.fragmentShader.indexOf('float soften'));
  assert.match(remiges.vertexShader,/float sweep/);
  assert.match(remiges.fragmentShader,/float soften/);
  assert.doesNotMatch(remiges.fragmentShader,/shoulderVariation/);
  const tail=compile(bird.children[5]);
  assert.match(tail.fragmentShader,/float bundle = web.y/);
  assert.match(tail.vertexShader,/vec2\(4\.,3\.\)/);
  restore();
});
