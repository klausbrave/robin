import {fetchLight,lightBytes} from './light-payload.js';
import {InterleavedBuffer,InterleavedBufferAttribute,Matrix4,Vector4} from 'three';

// Compact reconstruction of a cosine-weighted visibility field above the
// actual groom. The four channels are distances of 18, 110, 370 and 970 µm.
// Global sunlight, cast shadows and the corneal reflection remain dynamic.
const table=new WeakMap();
let transfer;
export function skyVisibilityData(){
  if(!transfer){
    const binary=new URL('./plumage-visibility.bin',import.meta.url);
    const index=new URL('./plumage-visibility.json',import.meta.url);
    transfer=Promise.all([fetchLight(binary),fetch(index)]).then(async ([payload,meta])=>{
      if(!payload.ok||!meta.ok)throw Error('Missing plumage visibility data');
      const [bytes,info]=await Promise.all([lightBytes(payload),meta.json()]);
      if(bytes.byteLength!==info.byteLength)throw Error('Truncated plumage visibility data');
      return {bytes,info};
    }).catch(e=>{transfer=null;throw e;});
  }
  return transfer;
}
const shapeNames=['Contour feather lift','Ventral ruffle 1','Ventral ruffle 2','Ventral ruffle 3','Ventral ruffle 4'];
export function skyBinding(g){return table.get(g);}
export const skyInputs=`
  attribute vec4 sky0, sky1;
  uniform mat4 skyA, skyB;
  uniform vec4 skyBias;
  vec4 reconstructSky(){
    return clamp(skyA*sky0+skyB*sky1+skyBias,vec4(.004),vec4(1.));
  }
`;

// Smooth scattered interpolation in actual shape space. Reversing the
// animation, changing posture or adjusting loft by hand takes the same path.
export function skyWeights(poses,shape,weights){
  let total=0;
  for(let j=0;j<poses.length;j++){
    const a=poses[j].shape;
    let d2=1.e-8;
    for(let k=0;k<5;k++)d2+=(a[k]-shape[k])**2;
    const w=1/(d2*d2);
    weights[j]=w;total+=w;
  }
  for(let j=0;j<poses.length;j++)weights[j]/=total;
  return weights;
}
export function blendSky(poses,weights,A,B,C){
  A.fill(0);B.fill(0);C.fill(0);
  for(let j=0;j<poses.length;j++){
    const {a,b,c}=poses[j],w=weights[j];
    if(w<1.e-12)continue;
    for(let k=0;k<16;k++){A[k]+=w*a[k];B[k]+=w*b[k];}
    for(let k=0;k<4;k++)C[k]+=w*c[k];
  }
}
export function fitSky(model,data){
  if(!data)return;
  const {info,bytes}=data;
  const entries=[];
  for(const layer of info.layers){
    const o=model.getObjectByName(layer.name),g=o?.geometry;
    if(!g||g.attributes.position.count!==layer.count)throw Error('Sky field does not fit '+layer.name);
    const driver=model.getObjectByName(layer.driver||layer.name);
    const ids=shapeNames.map(name=>driver.morphTargetDictionary?.[name]);
    const buffer=new InterleavedBuffer(new Uint8Array(bytes,layer.offset,layer.count*8),8);
    g.setAttribute('sky0',new InterleavedBufferAttribute(buffer,4,0,true));
    g.setAttribute('sky1',new InterleavedBufferAttribute(buffer,4,4,true));
    const uniforms={skyA:{value:new Matrix4()},skyB:{value:new Matrix4()},skyBias:{value:new Vector4()}};
    table.set(g,uniforms);
    const {poses}=layer,weights=new Float64Array(poses.length),shape=new Float64Array(5).fill(NaN);
    const C=new Float64Array(4);
    const update=()=>{
      let dirty=false;
      for(let i=0;i<5;i++){
        const v=driver.morphTargetInfluences?.[ids[i]]??0;
        if(shape[i]!==v)dirty=true;
        shape[i]=v;
      }
      if(!dirty)return;
      skyWeights(poses,shape,weights);
      blendSky(poses,weights,uniforms.skyA.value.elements,uniforms.skyB.value.elements,C);
      uniforms.skyBias.value.fromArray(C);
    };
    update();entries.push({update,g});
  }
  return {
    update(){for(const e of entries)e.update();},
    dispose(){for(const e of entries)table.delete(e.g);}
  };
}
