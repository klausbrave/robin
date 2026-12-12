import test from 'node:test';
import assert from 'node:assert/strict';
import {AnimationMixer,PerspectiveCamera,Ray,Vector3} from 'three';
import {readRig} from '../quality/sunwing-lab/rig.mjs';
import {capHeight,envelope,createClearance} from '../src/camera-clearance.js';
import {finishLegs} from '../src/leg-finish.js';
import {createWingFlex} from '../src/wing-flex.js';
import {createShoulderRuffle} from '../src/shoulder-ruffle.js';
import {createVentralRuffle} from '../src/ventral-ruffle.js';

test('a grazing orbit has a continuous tangent outside the protective sphere',()=>{
  let last=.005;
  for(let i=0;i<=10000;i++){
    const r=i*.000001;
    const h=capHeight(r*r,.005);
    if(r<.005)assert(h>=Math.sqrt(.005**2-r*r)-1e-10);
    assert(h<=last+1e-9 && h>=last-.000002151);last=h;
  }
});

test('a tail well off axis leaves a macro lens free while the central cap stays intact',()=>{
  for(const r of [.00265,.00445,.00495,.00590]){
    for(const along of [.015,.042,.092]){
      const peak=along+r;
      let previous=peak;
      for(let sample=0;sample<=2000;sample++){
        const d=sample*r/1000;
        const limit=envelope(along,d*d,r,0);
        if(d<=r)assert(Math.abs(limit-(along+capHeight(d*d,r)))<1e-12);
        assert(limit<=previous+1e-11,'outward jump');
        assert(previous-limit<.005*peak,'discontinuous edge');
        previous=limit;
      }
      assert.equal(envelope(along,.03353**2,r,0)<=0,true);
    }
  }
});

test('the lens and near plane stay ahead of the actual skinned contour on orbit and zoom',async t=>{
  const {scene:bird,animations}=await readRig();
  t.after(finishLegs(bird));
  createShoulderRuffle(bird);createVentralRuffle(bird);
  const flex=createWingFlex(bird,animations);
  const guard=createClearance(bird),camera=new PerspectiveCamera(39,1.8,.001,40),mixer=new AnimationMixer(bird);
  const contour=bird.getObjectByName('Continuous_contour_surface');
  const points=Array.from({length:contour.geometry.attributes.position.count},()=>new Vector3());
  const indices=contour.geometry.index.array;
  const samples=[['Perch and call',.36],['Look around',.83],['Perch hop',.28],['Wingbeats in place',.105],['Braking and alighting',.69]];
  const target=new Vector3(),eye=new Vector3(),aim=new Vector3(),axis=new Vector3(),h=new Vector3(),ray=new Ray();
  let hits=0,steps=0,corrections=0,minimum=Infinity;
  for(const [name,seconds] of samples){
    mixer.stopAllAction();
    const action=mixer.clipAction(animations.find(a=>a.name===name));action.play();action.time=seconds;
    mixer.update(0);flex.update(action);bird.updateMatrixWorld(true);
    for(let i=0;i<points.length;i++)contour.getVertexPosition(i,points[i]).applyMatrix4(contour.matrixWorld);
    const globe=bird.getObjectByName('GlobeL');
    globe.getWorldPosition(eye);
    const core=bird.getObjectByName('Thorax').getWorldPosition(new Vector3());
    for(let k=0;k<96;k++){
      const radius=[.00235,.0035,.011,.034,.13,.19][k%6];
      const y=(k+.5)/48-1,r=Math.sqrt(1-y*y),a=2.39996323*k;
      axis.set(r*Math.cos(a),y,r*Math.sin(a));
      if(k%4===0)target.copy(eye);
      else if(k%4===1)target.copy(core);
      else target.copy(points[(233*k)%points.length]);
      camera.position.copy(target).addScaledVector(axis,radius);
      const before=camera.position.clone(),pivot=target.clone();
      const view=guard.solve(camera,target,aim);
      assert(before.equals(camera.position)&&target.equals(pivot),'input mutated');
      assert(Number.isFinite(view.zoom)&&view.zoom>=1);
      if(radius===.00235)assert(view.zoom>2);
      steps++;if(guard.state.actual>radius+.00001)corrections++;
      // Cast from empty space toward the bird using the original triangles
      // independently of the guard's sample points and tangent calculation.
      ray.origin.copy(target).addScaledVector(axis,.35);
      ray.direction.copy(axis).negate();
      let first=Infinity;
      for(let j=0;j<indices.length;j+=3){
        const point=ray.intersectTriangle(points[indices[j]],points[indices[j+1]],points[indices[j+2]],false,h);
        if(point)first=Math.min(first,ray.origin.distanceTo(point));
      }
      if(first!==Infinity){
        const gap=first-ray.origin.distanceTo(view.position)-view.near;
        assert(gap>.0002,name+' '+k+' near plane clearance (mm) '+1000*gap);
        hits++;minimum=Math.min(minimum,gap);
      }
    }
  }
  t.diagnostic([steps+' rays',hits+' contour hits',corrections+' corrected',(minimum*1000).toFixed(3)+' mm minimum near-plane gap'].join(', '));
  assert(hits>185&&corrections>120);
});

test('a picked patch stays on a real triangle after a pose change',async()=>{
  const {scene:bird,animations}=await readRig();
  const camera=new PerspectiveCamera(39,1.3,.001,40),target=new Vector3(-.017,.041,.010),aim=new Vector3();
  const guard=createClearance(bird);
  const mixer=new AnimationMixer(bird);
  mixer.clipAction(animations[0]).play();mixer.update(.1);bird.updateMatrixWorld(true);
  camera.position.copy(target);camera.position.z+=.12;
  guard.solve(camera,target,aim);
  const ray=new Ray(camera.position.clone(),new Vector3(0,0,-1));
  const hit=guard.pick(ray);
  assert(hit?.face);
  const {object,face,barycoord}=hit;
  assert(Math.abs(barycoord.x+barycoord.y+barycoord.z-1)<1.e-6);
  const temp=new Vector3();
  const point=()=>object.localToWorld(['a','b','c'].reduce((out,k,i)=>out.addScaledVector(object.getVertexPosition(face[k],temp),barycoord.getComponent(i)),new Vector3()));
  assert(point().distanceTo(hit.point)<1e-7);
  mixer.update(.73);bird.updateMatrixWorld(true);
  const next=point();
  camera.position.copy(next);camera.position.z-=.00235;
  const view=guard.solve(camera,next,aim);
  assert(view.position.distanceTo(next)>.008);
  assert.equal(guard.pick(new Ray(new Vector3(2,1,2),new Vector3(0,0,1))),undefined);
});
