// Keep the original geometry and attach a compact second index list for the
// wide flight view. Build against the final GLB vertex order after compression.
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {MeshoptEncoder,MeshoptDecoder,MeshoptSimplifier} from 'meshoptimizer';
import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

export async function addFlightDetail(file){
  await Promise.all([MeshoptDecoder.ready,MeshoptEncoder.ready,MeshoptSimplifier.ready]);
  const raw=await readFile(file);
  const jsonEnd=20+raw.readUInt32LE(12);
  const header=JSON.parse(raw.subarray(20,jsonEnd).toString());
  const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
  const doc=await io.readBinary(raw);
  let saved=0;
  for(const [i,mesh] of doc.getRoot().listMeshes().entries()){
    if(!/^(Contour relief|Facial plumage|Orbital coverts|Ventral contour)/.test(mesh.getName()))continue;
    const [p,...others]=mesh.listPrimitives();
    if(others.length)continue;
    const positions=p.getAttribute('POSITION').getArray(), full=p.getIndices().getArray();
    const [indices,error]=MeshoptSimplifier.simplify(Uint32Array.from(full),positions,3,Math.floor(full.length/9)*3,.000065,['ErrorAbsolute']);
    if(indices.length>full.length*.92)continue;
    const bytes=MeshoptEncoder.encodeIndexBuffer(new Uint8Array(indices.buffer,indices.byteOffset,indices.byteLength),indices.length,4);
    header.meshes[i].extras={...header.meshes[i].extras,flightDetail:{
      count:indices.length, errorMetres:error, indices:Buffer.from(bytes).toString('base64'),
    }};
    saved+=(full.length-indices.length)/3;
  }
  const json=Buffer.from(JSON.stringify(header));
  const length=Math.ceil(json.length/4)*4, output=Buffer.alloc(20+length+raw.length-jsonEnd,0x20);
  raw.copy(output,0,0,20);output.writeUInt32LE(output.length,8);output.writeUInt32LE(length,12);
  json.copy(output,20);raw.copy(output,20+length,jsonEnd);
  await writeFile(file,output);
  console.log('Wide flight frame saves',saved,'body triangles.');
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)await addFlightDetail(process.argv[2]);
