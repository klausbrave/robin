import {durationFrames,fps as sourceFPS} from './sunwing-cut.js';
import {createServer} from 'vite';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const numeric=(key,value)=>Number(process.env[key]||value);
const fps=numeric('FPS',60), width=numeric('WIDTH',1920),height=numeric('HEIGHT',Math.round(width*9/16));
const start=numeric('START',0),end=numeric('END',durationFrames/sourceFPS), quality=numeric('QUALITY',.978);
const proof=process.env.STILLS?.split(',').map(x=>Math.round(Number(x)*60));
const name=process.env.NAME||(proof?'proof':'picture');
assert(/^[\w-]+$/.test(name)&&[30,60].includes(fps));
const dir=resolve(process.env.FILM_DIR || '../output/Sunwing');
const output=join(dir,name);
await mkdir(proof?output:dir,{recursive:true});
const frames=proof||Array.from({length:Math.round((end-start)*fps)},(_,i)=>Math.round(start*60)+i*60/fps);
const token=randomUUID();
let encoder,done,received=-1;
const server=await createServer({configFile:false,logLevel:'error',cacheDir:'node_modules/.vite-film',
 server:{hmr:false,watch:null,host:'127.0.0.1',port:0,open:false},plugins:[{
   name:'local-film',
   configureServer(s){s.middlewares.use('/__proof',async(req,res)=>{
    if(req.method!=='POST'||req.headers['x-film']!==token){res.statusCode=403;res.end();return;}
    try{
      const frame=Number(req.url.slice(1));
      assert.equal(frame,frames[++received]);
      const chunks=[];
      for await(const chunk of req)chunks.push(chunk);
      const jpg=Buffer.concat(chunks);
      assert(jpg.length>2000&&jpg[0]===255&&jpg[1]===216);
      if(proof)await writeFile(join(output,String(frame).padStart(4,'0')+'.jpg'),jpg);
      else if(!encoder.stdin.write(jpg))await once(encoder.stdin,'drain');
      res.end('ok');
    }catch(e){console.error(e);res.statusCode=500;res.end();}
   });}
 }]});
await server.listen();
const browser=await chromium.launch({channel:'chrome',args:[...(process.platform==='darwin'?['--use-angle=metal']:[]),'--ignore-gpu-blocklist','--mute-audio','--disable-background-timer-throttling','--disk-cache-size=1048576']});
try{
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
  const errors=[];
  page.on('response',r=>{if(r.status()>=400)console.error(r.status(),r.url());});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,1500));});
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|INVALID_OPERATION/.test(m.text())){errors.push(m.text());console.error(m.text().slice(0,1700));}});
  await page.addInitScript(token=>window.renderKey=token,token);
  await page.goto(server.resolvedUrls.local[0]+'sunwing.html',{waitUntil:'domcontentloaded',timeout:120000});
  await page.waitForFunction(()=>window.film,null,{timeout:90000});
  assert.deepEqual(errors,[]);
  assert.deepEqual(await page.evaluate(()=>window.film.dimensions),[width,height]);
  const telemetry=[],track=[],tic=Date.now();
  if(!proof){
    encoder=spawn('ffmpeg',['-v','error','-y','-f','image2pipe','-framerate',String(fps),'-c:v','mjpeg','-i','-',
      '-vf','scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format=yuv420p',
      '-c:v','libx264','-crf',process.env.CRF||'16','-preset','fast','-pix_fmt','yuv420p','-g',String(fps*2),
      '-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709','-movflags','+faststart',output+'.mp4'],
      {stdio:['pipe','inherit','inherit']});
    done=once(encoder,'close');
  }
  for(const index of frames){
    const snap=await page.evaluate(([i,q])=>window.film.render(i,q),[index,quality]);
    if(errors.length)throw Error(errors[0].slice(0,1350));
    track.push(...snap.track);delete snap.track;
    telemetry.push(snap);
    if(proof||received%60===0)console.log(index,(index/60).toFixed(2),snap.flight?.key??'perch',
      snap.flight?['yaw',snap.stats.yaw.toFixed(2),'tip',snap.flight.tips.y.toFixed(2),'glide',snap.flight.glide.toFixed(2)].join(' '):'',
      'elapsed',((Date.now()-tic)/1000).toFixed(1),'s');
  }
  if(encoder){encoder.stdin.end();assert.equal((await done)[0],0);}
  assert.equal(received+1,frames.length);
  await writeFile(output+'.json',JSON.stringify(telemetry));
  if(track.length===durationFrames/2)await writeFile(join(dir,'flight.json'),JSON.stringify(track));
  console.log('Saved',output,frames.length,'frames');
}finally{encoder?.stdin.end();await browser.close();await server.close();}
