import {writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const mobile=process.env.MOBILE==='1';
const url=new URL(process.env.TARGET||'http://127.0.0.1:5179/');
url.search='?inspect&view=flight&repeat=1';
const out=process.env.OUT||'quality/evidence/live-pair/'+(mobile?'phone':'desktop');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',args:['--use-angle=metal','--ignore-gpu-blocklist','--mute-audio','--disk-cache-size=1048576']});
try{
  const errors=[];
  const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1400,height:912},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,600));}});
  await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForFunction(()=>window.fieldPerch?.inspect().flight,null,{timeout:120000});
  const report=await page.evaluate(async()=>{
    const tally={x:0,y:0,glide:0,frames:0,stages:{},clock:0};
    const start=performance.now(), seen=new Set();
    while(performance.now()-start<110000){
      await new Promise(requestAnimationFrame);
      const inspected=window.fieldPerch.inspect();
      const f=inspected.flight;
      if(!f)continue;
      if(tally.stages.land && f.key==='launch'){tally.replayed=true;break;}
      tally.stages[f.key]=(tally.stages[f.key]||0)+1;
      tally.frames++;
      if(inspected.render.frame!==undefined)seen.add(inspected.render.frame);
      if(f.glide>.9)tally.glide++;
      if(f.tips.x>tally.x){tally.x=f.tips.x;tally.maxXat=[f.key,f.elapsed];}
      if(f.tips.y>tally.y){tally.y=f.tips.y;tally.maxYat=[f.key,f.elapsed];}
    }
    tally.clock=(performance.now()-start)/1000;
    tally.distinctRenderCounters=seen.size;
    return tally;
  });
  console.log(report);
  await writeFile(out+'/tip-trace.json',JSON.stringify({...report,errors},null,2));
  assert.deepEqual(errors,[]);
  assert(report.replayed && report.frames>30 && report.glide>0);
  assert(report.x>0 && report.y>0 && report.x<1 && report.y<1);
  await page.locator('#loop-air').click();
  await page.locator('button[data-world=pair]').click();
  await page.waitForFunction(()=>window.fieldPerch.inspect().t>1,null,{timeout:30000});
  const pair=await page.evaluate(()=>window.fieldPerch.inspect());
  assert(pair.playing && pair.audible && pair.pair.sampleTime>0);
  console.log('Switched from repeat to audible scene',pair.pair.sampleTime.toFixed(3));
}finally{await browser.close();}
