import {DoubleSide,Float32BufferAttribute,MeshStandardMaterial,Vector3} from 'three';
import {covertCoordinates} from './covert-chart.js';
import {makeChart,reliefBuilder} from './macro-surface.js';

// From a high, tail-on angle the boundary between the scapulars and the
// back is visible. Lay short medial coverts across that edge. Their roots
// are barycentric coordinates on the animated shoulder, so a fan cannot
// drift off the wrist when the bird takes off. Dimensions here are metres.
export function mantleFringe(model){
  const floor=model.getObjectByName('Folded_scapulars_|_lateral_registration');
  if(!floor?.geometry.userData.mantleRegistered || floor.getObjectByName('Folded_scapulars_|_mantle_fringe'))return;
  const {position}=floor.geometry.attributes,I=floor.geometry.index.array;
  const slot=floor.morphTargetDictionary?.['Mantle follows wrist'];
  if(slot==null)return;
  let seed=6328;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const out=reliefBuilder(floor),offsets=[],params=[];
  const {sin,PI,max,min,pow}=Math;
  const delta=new Vector3(),normal=new Vector3();
  for(const side of [1,-1]){
    const faces=[];
    for(let k=0;k<I.length;k+=3)if(position.getZ(I[k])*side>0)faces.push(k);
    if(!faces.length)continue;
    const chart=makeChart(floor,faces,covertCoordinates,'uv');
    // The first row turns over the edge towards the back. Two shorter
    // rows cover the bases of the long free vanes on the lateral face.
    for(let band=0;band<4;band++){
      const count=31+2*band;
      for(let j=0;j<count;j++){
        const anchor=.012+.87*(j+.62*rand())/count;
        const span=(.087+.043*rand())*(.86+.14*sin(PI*anchor));
        const center=.029*band+.02*(rand()-.5);
        const tilt=-.032+.049*rand(),hue=.64+.59*rand();
        const width=.044+rand()*.031;
        const breadth=band===0?.0037+.0022*rand():.0012+.00085*rand();
        const curl=.6+.64*rand(),id=rand()*73;
        let prev;
        for(const t of [0,.16,.33,.5,.68,.78,.88,.95,1]){
          const row=[];
          const half=pow(max(.0001,sin(PI*(.024+.974*t))),.49);
          const extension=Math.max(0,(t-.05)/.95);
          for(let col=-3;col<=3;col++){
            const x=col/3,lane=x*half;
            const drift=.05*sin(4.6*t+id);
            const u=min(.996,anchor+span*(t-.095*lane*lane));
            const v=center+tilt*t+lane*width+.018*sin(id+2.6*t);
            const socket=chart.at(Math.max(-1,Math.min(1,2*v-1)),u);
            // Sweep medially around the rolled edge. The long pieces
            // return towards the back rather than standing up like fins.
            const inward=max(0,breadth*(.71*extension+.24*extension**2-.32*lane+drift)-center*.030);
            const arch=(.00015+.00048*curl)*sin(t*PI*.91)+.00012*(1-x*x);
            const freeY=.00117*extension-.00020*band;
            const tint=hue*(.62+.46*t)*(.81+.23*(1-x*x)+.07*rand());
            delta.set(-.00019*lane,arch+freeY+.00028*(1-x*x)-.034*inward,
              side*(arch*.77-inward-.00024*lane*lane));
            if(t===0)delta.multiplyScalar(.1);
            normal.copy(socket.n);
            if(normal.z*side<0)normal.negate();
            normal.y+=.36;normal.z+=side*(.43*x-.13*extension);normal.normalize();
            const i=out.vertex(socket,delta,normal,[tint*.94,tint*.92,tint*.88]);
            delta.toArray(offsets,3*i);params.push(x,t,72+((j+band*37)%121));
            if(prev&&row.length)out.quad(prev[row.length-1],prev[row.length],i,row.at(-1));
            row.push(i);
          }
          prev=row;
        }
      }
    }
  }
  const mat=new MeshStandardMaterial({vertexColors:true,color:0x706e6b,roughness:.92,
    side:DoubleSide,alphaToCoverage:true,metalness:0});
  const m=out.mesh('Folded_scapulars_|_mantle_fringe',mat);
  if(!m){mat.dispose();return;}
  const g=m.geometry;
  g.userData.mantleRegistered=true;
  const shift=g.morphAttributes.position[slot];
  // On deployment nest the medial fringe in the spread covert bed.
  for(let i=0;i<shift.count;i++){
    shift.setXYZ(i,shift.getX(i)-offsets[3*i],
      shift.getY(i)-offsets[3*i+1]+.00017,shift.getZ(i)-offsets[3*i+2]);
  }
  g.setAttribute('mantle',new Float32BufferAttribute(params,3));
  // Give the new vanes a full root-to-tip chart. The same lane function
  // controls the pigment, relief and the separate geometric barb tips.
  const uv=g.attributes.uv;
  for(let i=0;i<uv.count;i++){
    const x=params[3*i],t=params[3*i+1],tile=params[3*i+2];
    const across=3/112+(x+1)*.5*(1-6/112),along=3/336+t*(1-6/336);
    uv.setXY(i,(tile%18+across)/18,1-(Math.floor(tile/18)+along)/11);
  }
  mat.customProgramCacheKey=()=>'folded-mantle-v2';
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec3 mantle; varying vec3 vMantle;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nvMantle=mantle;');
    shader.fragmentShader='varying vec3 vMantle;\n'+shader.fragmentShader;
  };
  return m;
}
