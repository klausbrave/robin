import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {join} from 'node:path';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const mobile=process.env.MOBILE==='1';
const target=process.env.TARGET??'http://127.0.0.1:5179/';
const out=process.env.OUT || 'quality/evidence/live-pair/'+(mobile?'phone':'desktop');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',args:['--use-angle=metal','--ignore-gpu-blocklist','--mute-audio','--disk-cache-size=1048576','--disable-gpu-shader-disk-cache']});
const report={size:mobile?'phone':'desktop',frames:[],errors:[]};
try{
  const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1400,height:912},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile});
  page.on('pageerror',error=>{report.errors.push(error.stack);console.error(error.stack);});
  page.on('console',m=>{if(m.type()==='error'||/INVALID_OPERATION|GL_INVALID/.test(m.text())){console.error(m.text().slice(0,1200));report.errors.push(m.text());}});
  page.on('response',r=>{if(r.status()>=400)console.log(r.status(),r.url());});
  const $=s=>page.locator(s);
  const state=()=>page.evaluate(()=>window.fieldPerch.inspect());
  const shot=async (id,full=false)=>{
    const s=await state();report.frames.push({id,...s});
    console.log(id,s.world,s.t?.toFixed(2),s.render.calls,s.render.triangles,s.pair?.points?.owner,s.flight?.key);
    const settings={path:join(out,id+'.jpg'),type:'jpeg',quality:90};
    if(full)await page.screenshot(settings);
    else await $('#stage canvas').screenshot(settings);
  };
  const url=new URL(target);
  url.search='?inspect&view=courtship&t=17';
  await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForFunction(()=>window.fieldPerch||document.querySelector('[data-failed="true"]'),null,{timeout:120000});
  await page.waitForFunction(()=>window.fieldPerch?.inspect().pair?.sampleTime===17,null,{timeout:90000});
  await page.waitForTimeout(450);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await shot('page',true);
  for(const t of (process.env.SAMPLES||'2,7.5,13,14.65,15.6,17,18,18.4,23.5,31.8').split(',').map(Number)){
    await page.evaluate(t=>window.fieldPerch.seek(t),t);
    await page.waitForFunction(t=>window.fieldPerch.inspect().pair?.sampleTime===t,t);
    const s=await state();
    assert.equal(s.t,t);
    if(t>=12&&t<18)assert.equal(s.pair.points.owner,'male');
    if(t===18)assert.equal(s.pair.points.owner,'female');
    await shot('t'+t);
  }
  if(!process.env.SHORT){
    await $('[data-lens=wide]').click();await page.waitForTimeout(200);
    await shot('wide');
    await $('[data-lens=free]').click();
    const bound=await $('#stage').boundingBox();
    await page.mouse.move(bound.x+.52*bound.width,bound.y+.48*bound.height);
    await page.mouse.down();await page.mouse.move(bound.x+.67*bound.width,bound.y+.55*bound.height,{steps:6});await page.mouse.up();
    await shot('orbit');
    await $('[data-lens=cut]').click();
    await $('#chapters button').first().click();
    await $('#story-audio').click();
    await $('#story-play').click();
    await page.waitForTimeout(850);
    console.log("audio start",await page.evaluate(()=>{const {audible,playing,t}=window.fieldPerch.inspect();return {audible,playing,t};}));
    await page.waitForFunction(()=>window.fieldPerch.inspect().t>0,null,{timeout:15000});
    const song=await state();
    console.log('song state', song.t,song.audible,song.playing);
    assert(song.t>0 && song.audible && song.playing);
    await $('#story-play').click();
    const time=(await state()).t;await page.waitForTimeout(100);assert.equal((await state()).t,time);
    await $('button[data-world=perch]').click();await page.waitForTimeout(630);
    await shot('perch',true);
    await $('button[data-world=flight]').click();
    await $('#flight-sound').click();
    await page.waitForFunction(()=>document.querySelector('#flight-sound').getAttribute('aria-pressed')==='true');
    await page.waitForFunction(()=>window.fieldPerch.inspect().flight.elapsed>.26);
    await $('#hold-air').click();
    const f=(await state()).flight;
    assert(f?.paused);
    await shot('launch');
    await page.waitForTimeout(110);assert.equal((await state()).flight.elapsed,f.elapsed);
    await $('#hold-air').click();await page.waitForFunction(()=>window.fieldPerch.inspect().flight?.key==='cruise');
    await page.waitForTimeout(750);await shot('flying',true);
    await page.waitForFunction(()=>window.fieldPerch.inspect().flight.bank<-.52);
    await shot('turn');
    await $('#hold-air').click();
    const held=(await state()).flight;
    assert(held.paused);
    for(let i=0;i<4;i++){
      const t=(await state()).flight.elapsed;
      await $('#step-air').click();
      await page.waitForFunction(t=>window.fieldPerch.inspect().flight.elapsed>t,t);
      assert(Math.abs((await state()).flight.elapsed-t-1/120)<1e-7);
      await shot('stroke'+i);
    }
    await $('#hold-air').click();
    await $('#speed').selectOption('3.125');
    await page.waitForFunction(()=>window.fieldPerch.inspect().flight?.key==='land',null,{timeout:55000});
    await shot('return');
    await page.waitForFunction(()=>window.fieldPerch.inspect().world==='perch');
    await page.waitForTimeout(500);await shot('landed');
    await $('button[data-world=pair]').click();await page.waitForTimeout(400);
    assert((await state()).playing);
    if(process.env.COMPLETE){
      // Let audio own time from the opening whistle through the final tuck.
      const seen=new Set(),owners=new Set();
      let previous=0, paused=false;
      const starts=Date.now();
      while(!paused && Date.now()-starts<75000){
        const s=await state();
        assert(s.audible);
        assert(s.t>=previous && s.pair.sampleTime===s.t);
        previous=s.t;paused=!s.playing;
        seen.add(s.pair.beat);
        if(s.pair.points.owner)owners.add(s.pair.points.owner);
        await page.waitForTimeout(110);
      }
      assert(paused && previous===32 && seen.size===6);
      assert(owners.has('male') && owners.has('female'));
      report.playback={beats:[...seen],owners:[...owners],time:previous,paused};
      console.log(report.playback);
    }
  }
  assert.equal(report.errors.length,0);
}finally{
  await writeFile(join(out,'checks.json'),JSON.stringify(report,null,2));
  await browser.close();
}
