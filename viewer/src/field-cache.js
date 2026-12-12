// Only model files whose names include their content digest belong here.
// The page, notebook, media, requests and cookies are never stored in this
// cache. It is disposable, scoped to this site, and pruned on each release.
export const storageKey='field-perch-model-v1';

// Embedded by the release builder, before the Three.js module arrives.
// Start missing downloads as early as possible. In a restricted webview
// the page still works with the regular HTTP cache.
export function preloadRig(names,key,lights){
  const tag=document.currentScript;
  const inflight=tag.inflight=new Map();
  // The same fetch promise is consumed by the loader. Some WebKit builds
  // reissue fetch preloads when their cache policy differs from a request.
  for(const name of lights){
    const url=new URL('./assets/'+name,document.baseURI).href;
    inflight.set(url,fetch(url,{priority:'low'}).catch(()=>null));
  }
  // Listing an entire cache can take longer than reading one object in
  // WebKit. Keep each hit independent and let the loader consume it once.
  const rigs=tag.rigs=new Map();
  const saved=tag.saved=(async()=>{
    if(!globalThis.crypto?.subtle)return;
    // An empty first visit should start downloading immediately after
    // the existence check. Open storage for writes alongside the transfer.
    try{if(await caches.has(key))return await caches.open(key);}catch{return;}
  })();
  names.forEach((name,i)=>{
    const url=new URL('./assets/'+name,document.baseURI).href;
    const pending=(async()=>{
      let timer;
      const match=saved.then(cache=>cache?.match(url)).catch(()=>null);
      const limit=new Promise(done=>{timer=setTimeout(done,1400);});
      const hit=await Promise.race([match,limit]);
      clearTimeout(timer);
      if(hit?.ok)return {hit};
      return {response:await fetch(url,{priority:i>1?'low':'auto'})};
    })();
    rigs.set(url,pending.catch(()=>null));
  });
}

export async function hashMatches(name,bytes){
  if(!globalThis.crypto?.subtle)return true;
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  const hex=Array.from(new Uint8Array(hash,0,12),b=>b.toString(16).padStart(2,'0')).join('');
  return name.startsWith('rig-'+hex+'.')||name.startsWith('detail-'+hex+'.');
}

const idle=()=>{};
function bounded(work,ms){
  let timer;
  return Promise.race([work.catch(idle),new Promise(resolve=>{timer=setTimeout(resolve,ms);})])
    .finally(()=>clearTimeout(timer));
}
export function fieldCache(base,files){
  const tag=document.getElementById('field-start');
  const current=new Set(files.filter(name=>/^(?:rig|detail)-[a-f0-9]{24}\.(?:bin|webp|jpg)$/.test(name))
    .map(name=>new URL(name,base).href));
  let writable=true;
  async function open(){
    if(base.origin!==location.origin||!globalThis.crypto?.subtle)return;
    return (await tag?.saved)??caches.open(storageKey);
  }
  const storage=bounded(open(),1400);
  return {
    // No foreground read depends on this list or its clean-up. Perform
    // maintenance after all the rig bytes have been received and checked.
    prune(){
      storage.then(async cache=>{
        if(!cache)return;
        for(const req of await cache.keys()){
          if(!current.has(req.url))cache.delete(req).catch(idle);
        }
      }).catch(idle);
    },
    async get(name,{signal,priority='auto',reload=false}={}){
      const url=new URL(name,base).href;
      const pending=tag?.rigs?.get(url);
      tag?.rigs?.delete(url);
      const early=reload?null:await pending;
      if(early?.hit)return {response:early.hit,save:idle};
      const cache=current.has(url)&&await storage;
      if(cache&&!reload&&!pending){
        const hit=await bounded(cache.match(url),1100);
        if(hit?.ok)return {response:hit,save:idle};
      }
      if(cache&&reload)await bounded(cache.delete(url),150);
      const response=early?.response||await fetch(url,{signal,priority,cache:reload?'reload':'default'});
      if(!cache||!writable||!response.ok||/no-store|private/i.test(response.headers.get('cache-control')||''))
        return {response,save:idle};
      // Copy only the encoded file bytes and MIME type, after verifying
      // their digest. A full disk must never block presentation.
      const copy=response.clone();
      return {response,save(){
        const type=copy.headers.get('content-type')||'application/octet-stream';
        const file=new Response(copy.body,{headers:{'Content-Type':type}});
        cache.put(url,file).catch(()=>{writable=false;});
      }};
    },
  };
}
