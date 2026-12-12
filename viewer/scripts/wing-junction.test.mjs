import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { AnimationMixer, Group, Matrix4, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createWingFlex } from '../src/wing-flex.js';
import { createGlideWings } from '../src/glide-wings.js';
import { smoothFlightTracks } from '../src/stroke-interpolation.js';

// Test in the posed production mesh, including when the entire actor rolls.
// The 17 rings of the closed undercoat precede the feather rows on each side.
const ribs=32, rings=17, core=rings*ribs;
const mm=1000;

function checkClosed(mesh,base){
  const edges=new Map(), indices=mesh.geometry.index.array;
  for(let i=0;i<indices.length;i+=3){
    if(indices[i]<base||indices[i]>=base+core)continue;
    for(let k=0;k<3;k++){
      const a=indices[i+k],b=indices[i+(k+1)%3];
      assert.ok(a!==b && a>=base && a<base+core && b>=base && b<base+core);
      const key=Math.min(a,b)+':'+Math.max(a,b);
      edges.set(key,(edges.get(key)??0)+1);
    }
  }
  assert.equal(edges.size,3*(core-2));
  assert.ok([...edges.values()].every(n=>n===2),'no boundary edges in the shoulder core');
}

// Use the three axes of each posed ring to test for material *inside* the
// shoulder. Nearest projected pixels would pass even for a detached wing.
function section(mesh,base,i){
  const point=(row,col)=>mesh.getVertexPosition(base+row*ribs+col,new Vector3());
  const center=row=>point(row,0).lerp(point(row,16),.5);
  const c=center(i);
  const x=point(i,0).sub(c), y=point(i,8).sub(c);
  const z=center(i+1).sub(center(i-1)).multiplyScalar(.5);
  const matrix=new Matrix4().makeBasis(x,y,z).setPosition(c);
  assert.ok(Math.abs(matrix.determinant())>1e-10);
  return matrix.invert();
}

function inside(meshes,inverse){
  const p=new Vector3();
  let count=0;
  for(const mesh of meshes){
    for(let i=0;i<mesh.geometry.attributes.position.count;i++){
      mesh.getVertexPosition(i,p).applyMatrix4(inverse);
      if(Math.abs(p.z)<1.25 && p.x*p.x+p.y*p.y<.96)count++;
    }
  }
  return count;
}

test('shoulder pad penetrates the contour and the deployed covert lattice throughout flight',async t=>{
  globalThis.self=globalThis;
  globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
  const bytes=await readFile(new URL('../public/assets/robin.glb',import.meta.url));
  const {scene:bird,animations}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  const group=new Group().add(bird);
  const node=key=>bird.getObjectByName(key), timing=bird.userData.wingTiming;
  const mixer=new AnimationMixer(bird), flex=createWingFlex(bird), glides=createGlideWings(bird);
  const mesh=node('Wing_junction_|_humeral_mantle'),body=node('Continuous_contour_surface');
  const coverts=[node('Scapular_and_lesser-covert_mantle'),
    node('Open_wing_|_dorsal_marginal_and_lesser_coverts'),
    node('Open_wing_|_ventral_greater_and_median_coverts')];
  assert.equal(mesh.skeleton,body.skeleton);
  assert.equal(mesh.visible,false);
  assert.equal(createWingFlex(bird).studyTime(.1),flex.studyTime(.1));
  assert.equal(bird.getObjectsByProperty('name',mesh.name).length,1);
  const {position,skinWeight}=mesh.geometry.attributes;
  const bases=[0,position.count/2];
  for(const base of bases)checkClosed(mesh,base);
  for(let i=0;i<position.count;i++){
    assert.ok(Math.abs(skinWeight.getX(i)+skinWeight.getY(i)-1)<1e-6);
  }
  let poses=0, minSkin=Infinity, minWing=Infinity, maxSpan=0, minSpan=Infinity;
  for(const title of ['Take-off','Wingbeats in place','Braking and alighting']){
    const clip=animations.find(a=>a.name===title);
    smoothFlightTracks(clip);
    const action=mixer.clipAction(clip).play();
    const departure=title==='Take-off',cyclic=title==='Wingbeats in place';
    const start=(departure?timing.takeoff:timing.touchdown)-timing.clipStarts[title];
    const times=cyclic?Array.from({length:18},(_,i)=>flex.studyTime((i%16)/16)):
      (departure?[-.06,-.05,-.04,-.02,0,.018,.035,.05]:[-.1,-.04,-.02,0,.04,.08,.09]).map(s=>s+start);
    for(const [i,time] of times.entries()){
      glides.restore();
      group.rotation.x=cyclic?(i%2===0?-1.05:.54):0;
      action.time=time;
      mixer.update(0);
      const glideWeight=cyclic&&i>=16?1:0;
      flex.update(action,{glideWeight});
      glides.update(action,glideWeight,.55,group.rotation.x);
      group.updateMatrixWorld(true);
      assert.ok(mesh.visible);
      for(const base of bases){
        // During initial deployment the proximal rings are buried entirely
        // under the skin. The contour intersects farther along the same pad.
        const skin=inside([body],section(mesh,base,7));
        const wing=inside(coverts,section(mesh,base,10));
        assert.ok(skin>0 && wing>0,title+' '+time+' intersections '+skin+'/'+wing);
        minSkin=Math.min(minSkin,skin);
        minWing=Math.min(minWing,wing);
        if(cyclic){
          const center=k=>mesh.getVertexPosition(base+k*ribs,new Vector3())
            .lerp(mesh.getVertexPosition(base+k*ribs+16,new Vector3()),.5);
          const span=mm*center(0).distanceTo(center(16));
          maxSpan=Math.max(maxSpan,span);
          minSpan=Math.min(minSpan,span);
        }
      }
      poses++;
    }
    if(!departure&&!cyclic){
      action.time=start+.15;
      mixer.update(0);
      flex.update(action);
      assert.equal(mesh.visible,false,'no additional surface over the folded scapulars');
    }
    glides.restore();
    action.stop();
  }
  assert.ok(maxSpan-minSpan>2);
  t.diagnostic(poses+' bilateral poses, minimum overlap '+minSkin+' body and '+minWing+
    ' wing vertices, pad span '+minSpan.toFixed(1)+'–'+maxSpan.toFixed(1)+' mm');
});
