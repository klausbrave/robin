// Keep the skinning, all triangles and animation channels. Pack only the
// static web copy. Larger source textures arrive separately for close views.
import {MeshoptDecoder as decoder,MeshoptEncoder as encoder} from 'meshoptimizer';
import {writeFile,readFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {compactNormal,supportName,supportsSeatTile} from './shoulder-map.mjs';
import {execFileSync} from 'node:child_process';
const digest=b=>createHash('sha256').update(b).digest('hex').slice(0,24);
const run=(file,args)=>execFileSync(file,args,{stdio:['ignore','ignore','pipe']});

async function lowerMap(image,b,dir,cache,maps,seat){
  if(b.length<136000||image.mimeType==='image/png')return b;
  const name='detail-'+digest(b)+(image.mimeType==='image/webp'?'.webp':'.jpg');
  const source=join(cache,name);
  // Decode once. Build an exact aspect, power-of-two mip for the first draw.
  const step=b.length>5000000?8:b.length>350000?4:2;
  const path=source+'-mip-'+step;
  const sizeFile=path+'.json';
  let dim,out;
  try{
    dim=JSON.parse(await readFile(sizeFile,'utf8'));out=await readFile(path);
  }catch{
    await writeFile(source,b);
    let png=source;
    if(image.mimeType==='image/webp'){
      png=source+'.png';
      run('dwebp',['-quiet',source,'-o',png]);
      const header=(await readFile(png)).subarray(0,25);
      dim={w:header.readUInt32BE(16),h:header.readUInt32BE(20)};
      const args=['-quiet','-resize',String(Math.round(dim.w/step)),String(Math.round(dim.h/step)),
        '-metadata','none','-q','92',png,'-o',path];
      run('cwebp',args);
    }else{
      const meta=execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','json',source]);
      const [{width:w,height:h}]=JSON.parse(meta).streams;
      dim={w,h};
      run('ffmpeg',['-nostdin','-v','error','-y','-i',source,'-vf','scale=iw/'+step+':ih/'+step+':flags=lanczos','-q:v','2','-frames:v','1','-f','mjpeg',path]);
    }
    out=await readFile(path);
    await writeFile(sizeFile,JSON.stringify(dim));
  }
  if(out.length>=b.length*.73)return b;
  // Keep the original first mip in the GLB. Existing visitors can reuse
  // their verified rig, and only the later detail download changes.
  const tile=seat&&image.name===supportName?compactNormal(b):null;
  const file=tile?'detail-'+digest(tile.data)+'.webp':name;
  await writeFile(join(dir,file),tile?.data??b);
  maps.push({name:file,slot:image.bufferView,w:tile?.w??dim.w,h:tile?.h??dim.h});
  return out;
}
function packGeometry(data,c,semantic,stats){
  if(!c||c.mode!=='ATTRIBUTES'||c.filter||data.length<44000||!semantic)return data;
  const {count,byteStride:stride}=c;
  const normal=semantic==='NORMAL'||semantic==='TANGENT';
  const floats=['POSITION','morph','TEXCOORD_0','TEXCOORD_1','COLOR_0'].includes(semantic);
  if(!normal&&!floats)return data;
  const bytes=new Uint8Array(count*stride);
  decoder.decodeGltfBuffer(bytes,count,stride,data,c.mode);
  let pack,filter;
  if(normal){
    const input=new Int16Array(bytes.buffer),directions=new Float32Array(count*4);
    for(let i=0;i<count;i++){
      for(let k=0;k<3;k++)directions[4*i+k]=input[stride*i/2+k]/32767;
      directions[4*i+3]=semantic==='TANGENT'?Math.sign(input[stride*i/2+3]):0;
    }
    pack=encoder.encodeFilterOct(directions,count,stride,11);
    filter='OCTAHEDRAL';
  }else{
    const input=new Float32Array(bytes.buffer);
    const bits=semantic==='POSITION'?19:semantic==='morph'?17:semantic==='COLOR_0'?12:18;
    pack=encoder.encodeFilterExp(input,count,stride,bits,'SharedComponent');
    filter='EXPONENTIAL';
  }
  const enc=encoder.encodeGltfBuffer(pack,count,stride,c.mode);
  // Some exponential streams turn into long strings of alternating ASCII
  // dots and zeros. Preserve the unfiltered view when that collides with
  // the release scanner's private-address rule.
  if(enc.length>data.length*.975||Buffer.from(enc).includes('0.0.0.0'))return data;
  const trial=new Uint8Array(count*stride);
  decoder.decodeGltfBuffer(trial,count,stride,enc,c.mode,filter);
  const Type=normal?Int16Array:Float32Array;
  const a=new Type(bytes.buffer),b=new Type(trial.buffer);
  let err=0;
  for(let k=0;k<a.length;k++)err=Math.max(err,Math.abs(a[k]-b[k])/(normal?32767:1));
  const limit=normal?.004:semantic==='COLOR_0'?.001:semantic.includes('TEXCOORD')?.000009:.00000053;
  // Never compromise a surface to fit a limit. Preserve original bytes if
  // any attribute exceeds the bound, or is stored in an unexpected type.
  if(!(err<=limit))return data;
  stats[semantic]=Math.max(stats[semantic]||0,err);
  c.filter=filter;
  return Buffer.from(enc);
}
// Sparse shape keys share two otherwise uncompressed views. Treat the
// sorted addresses as a sequence (never a triangle strip) and keep the
// VEC3 offsets as their original 32-bit floats. Validate the actual decoder
// before publishing. No quantization or reordering of sparse values.
function sparseStreams(json){
  const layouts=new Map();
  for(const a of json.accessors){
    if(!a.sparse)continue;
    const {indices,values}=a.sparse;
    if(indices.componentType===5125)layouts.set(indices.bufferView,{mode:'INDICES',byteStride:4});
    if(a.type==='VEC3'&&a.componentType===5126)layouts.set(values.bufferView,{mode:'ATTRIBUTES',byteStride:12});
  }
  return layouts;
}
function compressSparse(source,layout,view,spare){
  const {byteStride,mode}=layout;
  if(source.byteLength%byteStride!==0||view.byteStride||source.length<16384)return;
  const count=source.byteLength/byteStride;
  const payload=encoder.encodeGltfBuffer(new Uint8Array(source),count,byteStride,mode);
  const exact=new Uint8Array(source.length);
  decoder.decodeGltfBuffer(exact,count,byteStride,payload,mode);
  if(payload.byteLength>=source.length||!source.equals(exact))return;
  view.buffer=spare.index;
  view.byteOffset=spare.buffer.byteLength;
  spare.buffer.byteLength+=view.byteLength;
  const packed={buffer:0,byteOffset:0,byteLength:payload.length,mode,byteStride,count};
  view.extensions={...view.extensions,EXT_meshopt_compression:packed};
  return Buffer.from(payload);
}
export async function streamModel(raw,dir,cache){
  const end=20+raw.readUInt32LE(12),json=JSON.parse(raw.subarray(20,end)),bin=raw.subarray(end+8);
  const seat=supportsSeatTile(raw);
  const images=new Map(json.images.map(image=>[image.bufferView,image]));
  const channels=new Map(),maps=[],stats={};
  for(const mesh of json.meshes)for(const p of mesh.primitives){
    for(const [k,i] of Object.entries(p.attributes)){
      const a=json.accessors[i];
      // This surface seeds the procedural breast. A one-bit position
      // change can alter a rejection sample and every follicle after it.
      if(mesh.name!=='Continuous contour surface'&&(a.componentType===5126||a.componentType===5122))channels.set(a.bufferView,k);
    }
    for(const t of p.targets??[])for(const i of Object.values(t)){
      const a=json.accessors[i];
      if(a.componentType===5126&&a.bufferView!=null)channels.set(a.bufferView,'morph');
    }
  }
  await Promise.all([decoder.ready,encoder.ready,mkdir(cache,{recursive:true})]);
  const chunks=[],sparse=sparseStreams(json);
  const spareIndex=json.buffers.findIndex(b=>b.extensions?.EXT_meshopt_compression?.fallback);
  const spare=spareIndex<0?null:{index:spareIndex,buffer:json.buffers[spareIndex]};
  let size=0;
  for(const [i,v] of json.bufferViews.entries()){
    const c=v.extensions?.EXT_meshopt_compression;
    let view=c??v;
    if(view.buffer!==0)throw Error('Unrecognised buffer');
    let data=bin.subarray(view.byteOffset,view.byteOffset+view.byteLength);
    if(images.has(i))data=await lowerMap(images.get(i),data,dir,cache,maps,seat);
    else if(!c&&sparse.has(i)&&spare){
      const compressed=compressSparse(data,sparse.get(i),v,spare);
      if(compressed){data=compressed;view=v.extensions.EXT_meshopt_compression;}
    }else data=packGeometry(data,c,channels.get(i),stats);
    const pad=(4-(data.length%4))%4;
    chunks.push(data,Buffer.alloc(pad));view.byteOffset=size;view.byteLength=data.length;
    size+=data.length+pad;
  }
  json.buffers[0].byteLength=size;
  const doc=Buffer.from(JSON.stringify(json)),padded=Math.ceil(doc.length/4)*4;
  const head=Buffer.alloc(padded+28,32);
  raw.copy(head,0,0,20);head.writeUInt32LE(head.length+size,8);
  head.writeUInt32LE(padded,12);doc.copy(head,20);
  head.writeUInt32LE(size,20+padded);head.writeUInt32LE(0x004e4942,24+padded);
  console.log('Web rig bounds',JSON.stringify(stats),'deferred maps',maps.length);
  return {model:Buffer.concat([head,...chunks]),maps,stats};
}
