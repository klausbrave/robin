// Source assets and offline capture stay raw. Public files are named by the
// source hash and layout so an old cached file cannot change interpretation.
// Each byte is a difference from the same channel in the previous sample.
// The spectral table additionally groups equal byte positions together.
export function unpackLight(data, stride, planar){
  if(!data.length || data.length%stride)throw Error('Incomplete lighting table');
  if(planar){
    const values=new Uint8Array(data.length);
    let j=0;
    for(let col=0;col<stride;col++){
      let v=0;
      for(let i=col;i<data.length;i+=stride)values[i]=v=(v+data[j++])&255;
    }
    return values;
  }
  for(let i=stride;i<data.length;i++)data[i]+=data[i-stride];
  return data;
}
export async function fetchLight(url){
  const prefetch=globalThis.document?.getElementById('field-start')?.inflight;
  const pending=prefetch?.get(url.href);
  prefetch?.delete(url.href);
  return await pending || fetch(url);
}
export async function lightBytes(response){
  const codec=/\/light-([dp])([48])-/.exec(response.url);
  if(!codec)return response.arrayBuffer();
  let data;
  if(typeof DecompressionStream!=='undefined'&&response.body){
    const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
    data=new Uint8Array(await new Response(stream).arrayBuffer());
  }else{
    const {gunzipSync}=await import('three/addons/libs/fflate.module.js');
    data=gunzipSync(new Uint8Array(await response.arrayBuffer()));
  }
  const decoded=unpackLight(data,Number(codec[2]),codec[1]==='p');
  return decoded.byteLength===decoded.buffer.byteLength?decoded.buffer:decoded.slice().buffer;
}
