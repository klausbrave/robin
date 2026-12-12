// Local browser checks for the curated notebook. Serve the built files only.
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,symlink,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {join,resolve} from 'node:path';
import {preview} from 'vite';
import {films,studies,extras} from './edition.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fileURLToPath(new URL('../../',import.meta.url));
const dest=resolve(process.env.NOTEBOOK_OUT||join(root,'viewer/public/notebook'));
const out=resolve(process.env.NOTEBOOK_SHOTS||join(root,'output/playwright/notebook'));
await mkdir(out,{recursive:true});
// Supply the one viewer recording the notebook uses, or test its actual
// position in a combined release. No other working files are served.
const site=process.env.NOTEBOOK_SITE?resolve(process.env.NOTEBOOK_SITE):await mkdtemp(join(tmpdir(),'notebook-review-'));
if(!process.env.NOTEBOOK_SITE){
  await mkdir(join(site,'assets/repertoire'),{recursive:true});
  await symlink(dest,join(site,'notebook'),'dir');
  await symlink(join(root,'viewer/public/assets/repertoire/profile_song.wav'),join(site,'assets/repertoire/profile_song.wav'));
}
const server=await preview({root:join(root,'viewer/publish'),base:'/',configFile:false,
  build:{outDir:site},preview:{host:'127.0.0.1',port:0}});
const base='http://127.0.0.1:'+server.httpServer.address().port+'/notebook/';
const browser=await chromium.launch({channel:'chrome',args:['--mute-audio','--disk-cache-size=1048576']});
const errors=[];
try {
  for(const mobile of [false,true]){
    const label=mobile?'phone':'desktop';
    const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:960},
      reducedMotion:'reduce',deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile});
    page.setDefaultTimeout(15000);
    const $=s=>page.locator(s);
    const media=[];
    page.on('request',req=>{if(/\.(mp4|m4s|wav)$/.test(req.url()))media.push(req.url());});
    page.on('response',res=>{if(res.status()>=400)errors.push(res.status()+' '+res.url());});
    page.on('pageerror',err=>errors.push(err.message));
    await page.goto(base);
    assert.equal(await $('.pair').count(),studies.length+extras.length);
    assert.equal(await $('video').count(),films.length+2);
    assert.equal(await $('.chapter').count(),2);
    assert.equal(await $('.plan li').count(),6);
    assert.equal(await $('nav a[href="#plumage"]').count(),1);
    assert.equal(await $('header .button').getAttribute('href'),'../');
    assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('a[href^="#"]')]
      .filter(a=>!document.getElementById(a.hash.slice(1))).map(a=>a.hash)),[]);
    assert.deepEqual(media,[],'preload=none');
    const initialBytes=await page.evaluate(()=>performance.getEntriesByType('resource')
        .concat(performance.getEntriesByType('navigation')).reduce((n,res)=>n+res.encodedBodySize,0));
    console.log(label, Math.ceil(initialBytes/1024),'KiB initial payload, no audio or video requests');
    await page.screenshot({path:join(out,label+'.png')});
    const touch=mobile?await page.context().newCDPSession(page):null;
    async function drag(selector,from,to){
      const box=await $(selector).boundingBox();
      const x=n=>Math.round(box.x+n*box.width),y=Math.round(box.y+box.height*.52);
      if(mobile){
        // Exercise a native horizontal finger drag on the test page.
        const send=(type,n)=>touch.send('Input.dispatchTouchEvent',{type,
          touchPoints:type==='touchEnd'?[]:[{x:x(n),y}]});
        await send('touchStart',from);
        for(let i=1;i<=8;++i)await send('touchMove',from+(to-from)*i/8);
        await send('touchEnd');
      }else{
        await page.mouse.move(x(from),y);
        await page.mouse.down();
        await page.mouse.move(x(to),y,{steps:8});
        await page.mouse.up();
      }
    }
    if(mobile)await $('#contents-toggle').click();
    await $('nav a[href="#plumage"]').click();
    assert.equal(page.url(),base+'#plumage');
    const id='#plumage > .entry:first-child .sweep';
    await $(id+' img').evaluateAll(images=>Promise.all(images.map(i=>i.decode())));
    await page.screenshot({path:join(out,label+'-study.png')});
    await drag(id,.42,.65);
    const initial=Number(await $(id+' input').inputValue());
    assert(Math.abs(initial-65)<4,label+' slider stopped at '+initial);
    await $('#plumage > .entry:first-child .expand').click();
    const dialog='dialog[open]';
    await $(dialog).waitFor();
    await $(dialog+' img').evaluateAll(images=>Promise.all(images.map(i=>i.decode())));
    assert.equal(await $(dialog+' input').inputValue(),String(initial));
    await $(dialog+' button[data-zoom="3"]').click();
    await drag(dialog+' .sweep',.25,.44);
    const transforms=await $(dialog+' img').evaluateAll(images=>images.map(i=>getComputedStyle(i).transform));
    assert.equal(transforms[0],transforms[1]);
    assert.match(transforms[0],/^matrix\(3, 0, 0, 3, [1-9]/);
    await drag(dialog+' .sweep',initial/100,.38);
    assert(Math.abs(Number(await $(dialog+' input').inputValue())-38)<4,'Divider did not move when zoomed');
    await page.screenshot({path:join(out,label+'-zoom.png')});
    await $(dialog+' input').press('End');
    await page.keyboard.press('Escape');
    await $(dialog).waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.querySelector('#plumage input').value==='100');
    await $('#plumage > .entry:first-child summary').click();
    assert(await $('#plumage > .entry:first-child details p').first().isVisible());
    for(const pair of await $('.pair').all()){
      await pair.locator('.expand').click();
      await $(dialog+' img').evaluateAll(images=>Promise.all(images.map(i=>i.decode())));
      await $(dialog+' button[data-zoom="2"]').click();
      // A cloned responsive image can retain density-corrected naturalWidth
      // from its small layout. Check the selected file and decoded pixels.
      const full=await $(dialog+' .surface img').evaluateAll(images=>Promise.all(images.map(async img=>{
        const bitmap=await createImageBitmap(img);
        const valid=img.currentSrc===img.src&&bitmap.width>=1440&&bitmap.height>=810;
        bitmap.close();return valid;
      })));
      assert.deepEqual(full,[true,true]);
      await $(dialog+' .dismiss').click();
      await $(dialog).waitFor({state:'hidden'});
    }
    // Emulate a new editorial edition. Verify that an open tab can follow
    // it, with existing controls, reader position and video nodes intact.
    const isMain=await page.evaluate(()=>{
      window.savedFilm=document.querySelector('.preview video');
      window.savedPosition=document.querySelector('#plumage .sweep input').value;
      document.activeElement.blur();
      return window.savedFilm instanceof HTMLVideoElement;
    });
    assert(isMain);
    await page.route('**/journal.json',async route=>{
      const response=await route.fetch(),body=await response.json();
      body.revision+=2;
      body.entries.unshift({...body.entries[0],title:'Testing a later edition',copy:'When a feather lifts.'});
      await route.fulfill({response,json:body});
    });
    await $('#journal').evaluate(el=>el.scrollIntoView());
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(()=>document.querySelector('#journal h3').textContent==='Testing a later edition',null,{timeout:6500});
    assert(await page.evaluate(()=>window.savedFilm===document.querySelector('.preview video')&&
      window.savedPosition===document.querySelector('#plumage .sweep input').value));
    await $('#journal summary').click();
    assert(await $('#journal details li').first().isVisible());
    await $('#sun').evaluate(el=>el.scrollIntoView());
    await $('#sun input[name=sun-pose][value="1"]').check();
    await $('#sun input[name=sun-angle][value="2"]').check();
    await $('#sun input[name=sun-density][value="0"]').check();
    await $('#sun img').last().evaluate(img=>img.decode());
    assert(await $('#sun img').last().isVisible());
    assert.equal(await $('#sun .fan-sheet').evaluate(el=>el.style.getPropertyValue('--angle')),'2');
    await page.screenshot({path:join(out,label+'-sun.png')});
    await $('#clearance').evaluate(el=>el.scrollIntoView());
    await $('#clearance input[value=tuck]').check();
    await $('#clearance .spline input').press('Home');
    assert.equal(await $('#mm').textContent(),'0.687 mm');
    await $('#clearance .minimum').click();
    assert.equal(await $('#mm').textContent(),'0.286 mm');
    await page.screenshot({path:join(out,label+'-feet.png')});
    const lengths=[];
    for(const film of films){
      const selector=film.id==='flight'?'.preview':'#'+film.id;
      await $(selector+' .play').click();
      await page.waitForFunction(s=>{
        const el=document.querySelector(s+' video');return el.currentTime>.04&&el.readyState>=2;
      },selector);
      const length=await $(selector+' video').evaluate(el=>el.duration);
      assert(Math.abs(length-film.duration)<.1);
      lengths.push(length);
      if(film.id==='flight'){
        await $(selector+' video').evaluate(el=>{el.textTracks[0].mode='hidden';});
        await page.waitForFunction(()=>document.querySelector('.preview video').textTracks[0].cues?.length===7);
        await $('.cues button').nth(2).click();
        await page.waitForFunction(()=>document.querySelector('.preview video').currentTime>=15.44);
      }
      if(film.id==='making'){
        await $(selector+' video').evaluate(el=>{el.textTracks[0].mode='hidden';});
        await page.waitForFunction(()=>document.querySelector('#making video').textTracks[0].cues?.length===15);
        for(const [time] of film.scenes.slice(1)){
          await $('#making [data-scene="'+time+'"]').click();
          await page.waitForFunction(t=>{
            const el=document.querySelector('#making video');
            return !el.paused&&!el.seeking&&el.currentTime>=t&&el.currentTime<t+1.5;
          },time);
          assert.equal(await $('#making [aria-current="time"]').getAttribute('data-scene'),String(time));
        }
        await $('#making').evaluate(el=>el.scrollIntoView());
        await page.screenshot({path:join(out,label+'-making.png')});
      }
      assert.equal(await page.evaluate(()=>[...document.querySelectorAll('video')].filter(v=>!v.paused).length),1);
    }
    await $('video').evaluateAll(videos=>videos.forEach(v=>v.pause()));
    for(const id of films.filter(f=>f.steps).map(f=>f.id)){
      await $('#'+id+' input').press('Home');
      await $('#'+id+' button[data-step="1"]').click();
      assert.equal(await $('#'+id+' output').textContent(),'02');
    }
    for(const button of await $('#methods .play').all()){
      await button.click();
      await page.waitForFunction(()=>[...document.querySelectorAll('#methods video')].some(el=>!el.paused&&el.currentTime>.04));
      await $('#methods video').evaluateAll(v=>v.forEach(el=>el.pause()));
    }
    await $('#research').evaluate(el=>el.scrollIntoView());
    await page.screenshot({path:join(out,label+'-research.png')});
    await $('#rn-gap').press('End');
    assert.equal(await $('#rn-gap').inputValue(),'100');
    await $('#research .rn-picker button').nth(1).click();
    await $('#rn-offset').press('End');
    assert.equal(await $('#rn-offset').inputValue(),'100');
    await $('#research .rn-picker button').nth(2).click();
    await $('#rn-play').click();
    await page.waitForFunction(()=>document.querySelector('#rn-time').valueAsNumber>.12);
    await $('#rn-play').click();
    assert.equal(await $('#rn-alert').textContent(),'');
    assert(media.some(url=>url.endsWith('/assets/repertoire/profile_song.wav')));
    await page.screenshot({path:join(out,label+'-song.png')});
    await $('#methods').evaluate(el=>el.scrollIntoView());
    await page.screenshot({path:join(out,label+'-methods.png')});
    await $('#quality [data-pick="1"]').click();
    assert(await $('#quality .mt-verdict[open]').isVisible());
    assert.equal(await $('#quality [data-identity]:visible').count(),2);
    await $('#methods [data-layer="shafts"]').click();
    await $('#methods [data-count]:visible').waitFor();
    assert.equal(await $('#methods [data-share]').innerText(),'0.46%');
    assert.match(await $('#methods [data-hits]').innerText(),/^365 pixels/);
    await $('#methods [data-layer="webs"]').click();
    assert.equal(await $('#methods [data-share]').innerText(),'21.10%');
    assert.match(await $('#methods [data-hits]').innerText(),/^16,676 pixels/);
    await $('#mt-cut').press('End');
    assert.notEqual(await $('[data-share]').innerText(),'21.10%');
    await $('[data-default]').click();
    assert.equal(await $('#mt-cut').inputValue(),'12');
    assert(await $('#methods [data-reading="webs"]').isVisible());
    await $('#methods [data-grade="4"]').click();
    assert.equal(await $('#methods [data-total]').textContent(),'82.4');
    await $('#methods [data-grade="3"]').click();
    assert.equal(await $('#methods [data-total]').textContent(),'80.8');
    assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('[id]')].map(el=>el.id).filter((id,i,ids)=>i!==ids.indexOf(id))),[]);
    for(const width of mobile?[320,360,375,390,550]:[680,840,865,1024,1280,1440]){
      await page.setViewportSize({width,height:860});
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
      assert(overflow<=0,'Overflow at '+width+'px by '+overflow+'px');
    }
    console.log(label,'OK',lengths,'seconds. Slider, zoom, panning, captions and layout passed.');
    await page.close();
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  await server.close();
  if(!process.env.NOTEBOOK_SITE)await rm(site,{recursive:true,force:true});
}
