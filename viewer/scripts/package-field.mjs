// Create a strictly bounded public edition from viewer, its media and a
// curated notebook. No private review tree or running log is ever copied.
import {preloadRig,storageKey} from '../src/field-cache.js';
import {sceneStreams} from './scene-streams.mjs';
import {assetName,packLights} from './pack-light.mjs';
import {build} from 'vite';
import {morphTransfer} from './morph-transfer.mjs';
import {streamModel} from './stream-model.mjs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {readFile,writeFile,cp,copyFile,mkdir,readdir,rename,stat,access,rm} from 'node:fs/promises';
import {join,resolve,basename,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../',import.meta.url));
process.chdir(root);
const pub=resolve('../output/Sunwing-Publish');
const assetPath=resolve('public/assets');
const preview=process.argv.includes('--preview');
const dest=resolve('dist');
const temp=resolve(pub,'build-'+process.pid);
const origin=new URL(process.env.FIELD_ORIGIN||'https://field-perch.klausbiz.chatgpt.site/');
assert.equal(origin.protocol,'https:');
const notebook=resolve('public/notebook');
const assets=join(temp,'assets');
const cache=join(pub,'cache');
const sha=b=>createHash('sha256').update(b).digest('hex');
const MiB=1024*1024;
const exists=p=>access(p).then(()=>true,()=>false);
for(const dir of [assets,cache])await mkdir(dir,{recursive:true});
const source=await readFile(join(assetPath,'robin.glb'));
const {model,maps,stats}=await streamModel(source,assets,join(cache,'mips'));
const edition={size:model.byteLength,sha:sha(model),maps,parts:[]};
// All fine cheek fields are still available to the macro lens. Use a
// lossless copy of their first visible mip to paint the opening portrait.
const faceMips={};
for(const key of ['flow','local-relief']){
  const src=join(root,'src','cheek-'+key+'.png');
  const mip=execFileSync('cwebp',['-quiet','-exact','-resize','240','256','-lossless','-metadata','none',src,'-o','-'],{maxBuffer:2*MiB});
  const path='first-'+key+'-'+sha(mip).slice(0,20)+'.webp';
  await writeFile(join(assets,path),mip);
  faceMips[key]='./assets/'+path;
}
let bytes=0;
for(let start=0;start<model.length;start+=8*MiB){
  const part=model.subarray(start,start+8*MiB);
  const name='rig-'+sha(part).slice(0,24)+'.bin';
  const saved=join(cache,name);
  const enc=await exists(saved)?await readFile(saved):gzipSync(part,{level:7});
  assert(gunzipSync(enc).equals(part));
  const gzip=enc.length<part.length*.995;
  if(!await exists(saved))await writeFile(saved,enc);
  await writeFile(join(assets,name),gzip?enc:part);
  edition.parts.push({name,gzip,start,length:part.length});
  bytes+=gzip?enc.length:part.length;
}
console.log('Shared binary model',edition.sha,model.byteLength,'bytes.',bytes,'bytes over the network.',edition.parts.length,'parts.');
const desc='Orbit a European robin, play its calls and watch light pass through its wings. Open the production notebook to see how the feathers, feet and flight were built.';
const title='Field Perch · An interactive European robin';
const cover='sunwing-card.jpg';
const head=`<meta name="description" content="${desc}">
  <link rel="canonical" href="${origin}">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${title}">
  <meta property="og:site_name" content="Field Perch">
  <meta property="og:url" content="${origin}">
  <meta property="og:description" content="${desc}">
  <meta property="og:image" content="${origin}${cover}">
  <meta property="og:image:width" content="3840">
  <meta property="og:image:height" content="2160">
  <meta property="og:image:alt" content="A European robin in the Field Perch simulation.">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${title}">
  <meta name="twitter:description" content="${desc}">
  <meta name="twitter:image" content="${origin}${cover}">`;
const poster=resolve(process.env.FIELD_POSTER||'publish/sunwing-card.jpg');
const film=join(notebook,'media','flight.mp4');
const hasFilm=await exists(film),hasNotebook=await exists(join(notebook,'index.html'));
if(!preview){assert(hasFilm,'Render Sunwing first');assert(hasNotebook,'Build the public notebook first');}
const html=(src)=>src
  .replace(/<link rel="preload" href="[^"]*robin.glb"[^>]*>/,'')
  .replace('<meta charset="UTF-8">','<meta charset="UTF-8">\n  '+head)
  .replace('href="data:,"','href="./mark.svg"');
const mark=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect fill="#26351d" width="48" height="48" rx="11"/><path fill="#f6f0e2" d="M6 34c9-3 10-13 16-19 5-6 13-6 16 0l6 3-6 2c-1 12-13 16-23 13z"/><path fill="#c95924" d="M23 17c8-7 11 3 15 3-1 7-7 12-16 13 6-6 1-10 1-16"/><circle cx="32.5" cy="16" r="2.1" fill="#24321d"/><path d="m12 39 21-3m-11-5 3 7" stroke="#f6f0e2" stroke-width="2.2"/></svg>`;
await build({root,configFile:false,logLevel:'error',base:'./',publicDir:false,
  build:{outDir:temp,emptyOutDir:false,sourcemap:false,assetsInlineLimit:4096,rollupOptions:{output:{assetFileNames:assetName}}},
  define:{'import.meta.env.VITE_ROBIN_EDITION':JSON.stringify(edition),'import.meta.env.VITE_FACE_MIPS':JSON.stringify(faceMips)},
  plugins:[morphTransfer(),{name:'field-edition',transformIndexHtml:{order:'pre',handler:html}}]});
const lighting=await packLights(assets);
// Start lighting requests with the rig, instead of after module evaluation.
// Low priority leaves the stylesheet, script and visible cover in front.
const lights=(await readdir(assets)).filter(n=>n.startsWith('light-')&&n.endsWith('.bin'));
const hints=Object.values(faceMips).map(n=>'<link rel="preload" as="image" href="'+n+'" crossorigin fetchpriority="low">');
const startLinks='<script id="field-start">('+preloadRig.toString()+')('+
  [edition.parts.map(p=>p.name),storageKey,lights].map(x=>JSON.stringify(x)).join(',')+');</script>';
const builtPage=join(temp,'index.html');
// Deliver a usable opening portrait and its layout in the first response.
// This keeps both ahead of large assets even when the host treats every
// HTTP/2 preload with equal priority. The interactive canvas is unaffected.
const previewPNG=join(temp,'first-portrait.png');
execFileSync('dwebp',['-quiet',join(assetPath,'sunwing/willow.webp'),'-o',previewPNG]);
const portrait=execFileSync('cwebp',['-quiet','-metadata','none','-resize','1280','720','-q','85','-m','6',previewPNG,'-o','-']);
await rm(previewPNG);
const narrow=await readFile(join(assetPath,'sunwing/willow-portrait.webp'));
assert(portrait.length+narrow.length<92000,'Keep the two previews in the small first response');
const shell=await readFile(builtPage,'utf8');
const css=/<link rel="stylesheet" crossorigin href="\.\/assets\/([\w-]+\.css)">/.exec(shell);
assert(css && shell.includes('<img class="perch-preview"') && !shell.includes('preview.href'));
const style=await readFile(join(assets,css[1]),'utf8');
assert(!/url\((?!['"]?data:)|<\/style/i.test(style),'Check URLs before placing the layout inline');
const first=shell.replace(css[0],()=>'<style>'+style+'</style>')
  .replace(/<img class="perch-preview"[^>]+>/, '<picture><source media="(max-width:730px) and (max-aspect-ratio:3/5), (min-width:731px) and (max-aspect-ratio:1)" srcset="data:image/webp;base64,'+narrow.toString('base64')+'"><img class="perch-preview" src="data:image/webp;base64,'+portrait.toString('base64')+'" alt="" width="1280" height="720" elementtiming="robin-portrait" fetchpriority="high"></picture>')
  .replace('</head>',hints.join('\n  ')+'\n</head>')
  .replace('<script type="module"',()=>startLinks+'\n  <script type="module"');
assert(first.includes('elementtiming="robin-portrait"'));
console.log('Opening portraits',portrait.length+narrow.length,'bytes, complete opening document',gzipSync(first).length,'bytes compressed');
await writeFile(builtPage,first);
await rm(join(assets,css[1]));
await writeFile(join(temp,'mark.svg'),mark);
await copyFile(poster,join(temp,cover));
for(const file of ['forest.jpg','forest.hdr','bark-normal.webp','bark.webp','repertoire','timber','sunwing']){
  await cp(join(assetPath,file),join(assets,file),{recursive:true});
}
const studies=join(assets,'studies');
await mkdir(studies,{recursive:true});
for(const name of ['feather','eye','voice'])await copyFile(join(assetPath,'studies',name+'.mp4'),join(studies,name+'.mp4'));
if(hasNotebook)await cp(notebook,join(temp,'notebook'),{recursive:true});
// Strip source dates, paths, stream creation metadata and encoding software
// identifiers without recompressing the pictures or audio. The notebook
// retains author and licence credits for all assets.
for(const dir of [studies,...(hasNotebook?[join(temp,'notebook','media')]:[])]){
  for(const f of await readdir(dir)){
    if(!f.endsWith('.mp4'))continue;
    const path=join(dir,f),clean=path+'.clean.mp4';
    execFileSync('ffmpeg',['-nostdin','-v','error','-y','-i',path,'-map','0:v:0','-map','0:a:0?',
      '-map_metadata','-1','-map_chapters','-1','-codec','copy','-fflags','+bitexact',
      '-bsf:v','filter_units=remove_types=6','-movflags','+faststart',clean]);
    await rename(clean,path);
  }
}
if(hasNotebook)await sceneStreams(join(temp,'notebook'));
if(hasNotebook)execFileSync('python3',['scripts/check-public.py',temp],{stdio:'inherit'});
async function survey(dir,report=[]){
  for(const d of await readdir(dir,{withFileTypes:true})){
    const p=join(dir,d.name);
    assert(!d.isSymbolicLink()&&!d.name.startsWith('.'),'Unexpected release file '+d.name);
    if(d.isDirectory()){await survey(p,report);continue;}
    const textFile=/\.(css|js|html|json|svg|md|txt)$/.test(d.name);
    if(textFile){
      const s=await readFile(p,'utf8');
      assert(!/\/Users\/|\/var\/folders\/|127\.0\.0\.1:|localhost:\d|PRIVATE KEY-----|[?&]token=|file:\/\/\/|\/private\/backlight/.test(s),'Inspect '+p);
    }
    const size=(await stat(p)).size;
    assert(size>0&&size<25*MiB,'Asset size '+size+' for '+p);
    report.push([p.slice(temp.length+1),size]);
  }
  return report;
}
const files=await survey(temp);
const total=files.reduce((v,[,n])=>v+n,0);
assert(total<254*MiB,'Reduce the size of the edition');
const page=await readFile(join(temp,'index.html'),'utf8');
assert(page.includes('Production notebook')&&page.includes(edition.parts[0].name));
assert(!page.includes('Watch Sunwing')&&!page.includes('data-study="field-perch"'));
const receipt={lighting,origin:origin.href,film:hasFilm?sha(await readFile(join(temp,'notebook','media','flight.mp4'))):null,notebook:hasNotebook,model:edition.sha,source:sha(source),maps,stats,bytes,total,files};
await writeFile(join(pub,'build-report.json'),JSON.stringify(receipt,null,2));
console.log(files.length,'files,',(total/MiB).toFixed(1),'MiB.',hasFilm?'Film ready.':'Film pending.',hasNotebook?'Notebook ready.':'Notebook pending.');
// Only replace a previous generated output after validating the new tree.
await mkdir(dirname(dest),{recursive:true});
const previous=join(pub,'prior-'+process.pid);
if(await exists(dest))await rename(dest,previous);
try{await rename(temp,dest);}catch(e){if(await exists(previous))await rename(previous,dest);throw e;}
if (await exists(previous))await rm(previous,{recursive:true});
console.log('Ready at',dest);
