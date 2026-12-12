import {createHash} from 'node:crypto';

// Three constructs one zero-filled array before uploading the relative
// offsets for the rig. The published model uses tightly packed XYZs.
// Avoid reading a fourth, unused component or going through a Vector4
// for every XYZ. Padding, allocation and upload are still owned by Three.
export function packMorphLayer(buffer,offset,position,normal){
  function packed(attr){
    return attr?.itemSize===3 && attr.array instanceof Float32Array &&
      attr.normalized===false && !attr.isInterleavedBufferAttribute &&
      attr.count*3===attr.array.length;
  }
  if(!packed(position)||normal&&(!packed(normal)||normal.count!==position.count))return false;
  const p=position.array;
  if(normal){
    const n=normal.array;
    for(let i=0,j=offset;i<p.length;i+=3,j+=8){
      buffer[j]=p[i];buffer[j+1]=p[i+1];buffer[j+2]=p[i+2];
      buffer[j+4]=n[i];buffer[j+5]=n[i+1];buffer[j+6]=n[i+2];
    }
  }else{
    for(let i=0,j=offset;i<p.length;i+=3,j+=4){
      buffer[j]=p[i];buffer[j+1]=p[i+1];buffer[j+2]=p[i+2];
    }
  }
  return true;
}

// A build-only fast path for the pinned WebGL renderer. Decline to
// transform another revision, even if the loop still has the same name.
export function morphTransfer(){
  return {name:'field-morph-transfer',enforce:'pre',transform(source,id){
    if(!id.endsWith('/three/build/three.module.js'))return null;
    const start=source.indexOf('function WebGLMorphtargets(');
    const end=source.indexOf('\n}',start)+2;
    const fn=source.slice(start,end);
    const hash=createHash('sha256').update(fn).digest('hex');
    if(hash!=='8f1626d7fa002bfd2afa0d82271c256f2b554daab1c6566ba1c787fd7a9618ec'){
      this.warn('The stock Three.js morph transfer will be used for this renderer.');
      return null;
    }
    const loop='for ( let j = 0; j < morphTarget.count; j ++ ) {';
    const guard='if(hasMorphPosition && !hasMorphColors && (!hasMorphNormals || morphNormal) && packMorphLayer(buffer, offset, morphTarget, morphNormal)) continue;';
    const code=source.slice(0,start)+packMorphLayer.toString()+'\n'+fn.replace(loop,guard+'\n'+loop)+source.slice(end);
    return {code,map:null};
  }};
}
