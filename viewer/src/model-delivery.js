import {Source} from 'three';
import {fieldCache,hashMatches} from './field-cache.js';

// The published edition transports the binary rig in short cacheable
// ranges. Each is independently compressed and checked, so a bad transfer
// only repeats that range. Construction begins once the whole file is valid.
export async function loadFieldModel(loader,url,edition,onProgress){
  if(!edition)return loader.loadAsync(url);
  const base=new URL('./',new URL(url,document.baseURI));
  const {parts,size}=edition;
  const cache=fieldCache(base,[...parts,...edition.maps??[]].map(x=>x.name));
  const bytes=new Uint8Array(size);
  const loaded=new Uint32Array(parts.length);
  let next=0;
  function progress(){
    onProgress?.(loaded.reduce((sum,x)=>sum+x,0)/size);
  }
  async function read(index){
    const {name,start,length,gzip}=parts[index];
    const range=bytes.subarray(start,start+length);
    for(let trial=0;trial<3;trial++){
      let reader;
      try{
        const {response,save}=await cache.get(name,{reload:trial>0});
        if(!response.ok)throw Error('Model range '+(index+1)+' returned '+response.status);
        if(gzip&&typeof DecompressionStream==='undefined'){
          const {gunzipSync}=await import('three/addons/libs/fflate.module.js');
          const block=gunzipSync(new Uint8Array(await response.arrayBuffer()));
          range.set(block);loaded[index]=block.length;
        }else{
          const decoded=gzip?response.body.pipeThrough(new DecompressionStream('gzip')):response.body;
          reader=decoded.getReader();
          while(true){
            const {value,done}=await reader.read();
            if(done)break;
            range.set(value,loaded[index]);loaded[index]+=value.length;
            progress();
          }
        }
        if(loaded[index]!==length)throw Error('Truncated robin data');
        if(!await hashMatches(name,range))throw Error('The robin download did not match the release.');
        save();
        progress();return;
      }catch(e){
        loaded[index]=0;
        if(reader)await reader.cancel().catch(()=>{});
        if(trial===2)throw e;
        await new Promise(resolve=>setTimeout(resolve,300*(trial+1)));
      }
    }
  }
  async function worker(){while(next<parts.length)await read(next++);}
  await Promise.all(Array.from({length:Math.min(globalThis.navigator?.connection?.saveData?3:6,parts.length)},worker));
  performance.mark('rig-received');
  cache.prune();
  const model=await loader.parseAsync(bytes.buffer,base.href);
  performance.mark('rig-decoded');
  // Register the actual Texture objects before the shader builders attach
  // them to new materials. Three.js shares each source across those copies.
  if(edition.maps?.length)model.refine=detailQueue(model,edition.maps,cache);
  return model;
}
function detailQueue(model,maps,cache){
  const byView=new Map();
  for(const [obj,link] of model.parser.associations){
    if(!obj.isTexture||link.textures==null)continue;
    const def=model.parser.json.textures[link.textures];
    const image=def.extensions?.EXT_texture_webp?.source??def.source;
    const slot=model.parser.json.images[image].bufferView;
    if(!byView.has(slot))byView.set(slot,[]);
    byView.get(slot).push(obj);
  }
  // The face, bib and wing dominate the first view. Two parallel reads
  // leave bandwidth for a visitor who opens a film or plays a recording.
  const order=[10,17,16,14,9,29,30,11];
  const rank=k=>order.includes(k)?order.indexOf(k):order.length;
  const queue=maps.filter(x=>byView.has(x.slot)).sort((a,b)=>rank(a.slot)-rank(b.slot));
  const live=[],abort=new AbortController();
  let started=false;
  async function run(onChange){
    while(queue.length&&!abort.signal.aborted){
      const map=queue.shift();
      for(let trial=0;trial<2;trial++){
        try{
          const {response,save}=await cache.get(map.name,{signal:abort.signal,priority:'low',reload:trial>0});
          if(!response.ok)throw Error('Absent detail layer');
          const blob=await response.blob();
          if(!await hashMatches(map.name,await blob.arrayBuffer()))throw Error('Unexpected detail bytes');
          let im;
          if(typeof createImageBitmap==='function'){
            im=await createImageBitmap(blob,{premultiplyAlpha:'none',colorSpaceConversion:'none'});
          }else{
            const src=URL.createObjectURL(blob);
            try{im=new Image();im.src=src;await im.decode();}finally{URL.revokeObjectURL(src);}
          }
          if(im.width!==map.w||im.height!==map.h){im.close?.();throw Error('Incorrect size');}
          if(abort.signal.aborted){im.close?.();return;}
          // Share at most one replacement per frame for any single stream.
          await new Promise(resolve=>requestAnimationFrame(resolve));
          if(abort.signal.aborted){im.close?.();return;}
          // ANGLE allocates immutable texture storage. Retire the previous
          // allocation and bind a new Source before changing dimensions.
          const source=new Source(im);
          for(const tex of byView.get(map.slot)){
            tex.dispose();
            tex.source=source;
            tex.needsUpdate=true;
          }
          save();
          live.push(im);
          onChange?.();
          break;
        }catch{
          if(abort.signal.aborted)return;
          // Retain the initial mip even when the connection disappears.
          if(trial)performance.mark('texture-fallback-'+map.slot);
        }
      }
    }
  }
  return {
    async start(onChange){
      if(started)return;
      started=true;
      performance.mark('detail-start-'+queue.length);
      await Promise.all([run(onChange),run(onChange)]);
      if(!abort.signal.aborted)performance.mark('detail-ready-'+live.length);
    },
    dispose(){abort.abort();for(const image of live)image.close?.();}
  };
}
