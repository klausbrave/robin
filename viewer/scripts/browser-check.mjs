// Run a built viewer in an actual browser. Capture evidence under output/,
// outside the published directory. Keep the inspector opt-in on normal visits.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {preview} from 'vite';

const mobile=process.env.MOBILE==='1';
const reduced=process.env.REDUCED==='1';
const engine=process.env.WEBKIT==='1'?'webkit':'chromium';
const browserType=(await import(process.env.PLAYWRIGHT_MODULE||'playwright'))[engine];
const target=process.env.TARGET;
const output=resolve(process.env.OUT || '../output/browser/'+engine+(mobile?'-mobile':''));
await mkdir(output,{recursive:true});
const server=target?null:await preview({logLevel:'error',preview:{host:'127.0.0.1',port:0}});
const url=new URL(target||server.resolvedUrls.local[0]);
url.search='?inspect=1';
const errors=[],observations=[];
let browser,page;
try {
  browser=await browserType.launch(engine==='chromium'?{channel:'chrome',args:['--mute-audio','--disk-cache-size=1048576']}:{});
  page=await browser.newPage({
    viewport:mobile?{width:390,height:844}:{width:1440,height:940},
    hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1,reducedMotion:reduced?'reduce':'no-preference'
  });
  page.on('pageerror',err=>errors.push(err.message));
  page.on('response',res=>{if(res.status()>=400)errors.push(res.status()+' '+res.url());});
  page.on('console',msg=>{
    if(msg.type()==='error'||/GL_INVALID|INVALID_OPERATION|CONTEXT_LOST/.test(msg.text()))errors.push(msg.text().slice(0,250));
  });
  const $=s=>page.locator(s).first();
  const now=()=>page.evaluate(()=>window.fieldPerch.inspect());
  const click=selector=>$(selector).click();
  page.setDefaultTimeout(45000);
  const shot=async name=>{
    await page.waitForTimeout(300);
    const state=await now();
    assert.ok(state.render.triangles>0 && state.render.calls>0,'Empty 3D pass in '+name);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Overflow in '+name);
    assert.deepEqual(errors,[]);
    const frame=await $('#stage canvas').screenshot({path:join(output,name+'.jpg'),quality:91,type:'jpeg'});
    // Check the composed image. A full-screen post-process is a single triangle
    // and the render counter alone can't distinguish it from an empty scene.
    const contrast=await page.evaluate(async data=>{
      const img=new Image();
      img.src='data:image/jpeg;base64,'+data;
      await img.decode();
      const el=document.createElement('canvas');
      el.width=96;el.height=54;
      const ctx=el.getContext('2d');
      ctx.drawImage(img,0,0,96,54);
      const rgba=ctx.getImageData(0,0,96,54).data;
      let sum=0, squares=0;
      for(let i=0;i<rgba.length;i+=4){
        const luma=.299*rgba[i]+.587*rgba[i+1]+.114*rgba[i+2];
        sum+=luma;squares+=luma*luma;
      }
      return Math.sqrt(squares/(96*54)-(sum/(96*54))**2);
    },frame.toString('base64'));
    assert(contrast>5,'Image appears blank in '+name);
    observations.push({name,contrast,...state});
    console.log(name,state.world,state.lens?.focusKey,'image contrast',contrast.toFixed(1));
  };
  await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:120000});
  await page.waitForFunction(()=>window.fieldPerch||document.querySelector('[data-failed=true]'),null,{timeout:150000});
  assert(await page.evaluate(()=>!!window.fieldPerch),'Viewer failed to start');
  await shot('perch');
  assert.equal((await now()).world,'perch');
  await $('#stage canvas').scrollIntoViewIfNeeded();
  const bounds=await $('#stage canvas').boundingBox();
  await page.mouse.move(bounds.x+bounds.width*.5,bounds.y+bounds.height*.55);
  await page.mouse.down();
  await page.mouse.move(bounds.x+bounds.width*.65,bounds.y+bounds.height*.58,{steps:6});
  await page.mouse.up();
  if(mobile) await $('[data-camera="in"]').tap();
  else await page.mouse.wheel(0,-160);
  await shot('orbit');
  for(const focus of ['eye','bill','feathers','shoulder','foot']){
    await click('[data-live-focus="'+focus+'"]');
    await page.waitForTimeout(720);
    await shot(focus);
  }
  await click('#show-backlight');
  await $('#wing-phase').press('Home');
  assert.equal(await $('#wing-phase').inputValue(),'0');
  await shot('wing');
  await click('[data-camera="home"]');
  await click('#open-plumage');
  await $('.lab-close').waitFor({state:'visible'});
  await click('.lab-close');
  await click('[data-world="flight"]');
  await page.waitForFunction(()=>window.fieldPerch.inspect().flight?.elapsed>0);
  await click('#hold-air');
  await page.waitForFunction(()=>window.fieldPerch.inspect().flight?.paused);
  const paused=(await now()).flight;
  await click('#step-air');
  await page.waitForFunction(t=>window.fieldPerch.inspect().flight?.elapsed!==t,paused.elapsed);
  const after=(await now()).flight;
  assert(after.paused);
  assert(after.key!==paused.key||Math.abs(after.elapsed-paused.elapsed-1/120)<0.0001,'Step did not advance one source interval');
  await shot('step');
  await click('#hold-air');
  if(!reduced) {
    await page.waitForFunction(()=>window.fieldPerch.inspect().flight?.light>.65,null,{timeout:75000});
    await shot('bank');
  }
  await page.waitForFunction(()=>window.fieldPerch.inspect().world==='perch',null,{timeout:100000});
  await shot('landing');
  await click('[data-world="pair"]');
  await page.waitForFunction(()=>window.fieldPerch.inspect().pair?.sampleTime>0);
  await click('#story-play');
  await page.evaluate(()=>window.fieldPerch.seek(17));
  await page.waitForFunction(()=>window.fieldPerch.inspect().pair?.sampleTime===17);
  assert.equal((await now()).pair.points.owner,'male');
  await shot('offer');
  await click('[data-world="perch"]');
  const repoIcon='header a.source-link[href="https://github.com/klausbrave/robin"]';
  assert.ok(await page.locator(repoIcon).isVisible(),'Missing viewer GitHub icon');
  const sourceLink='footer a[href="https://github.com/klausbrave/robin"]';
  assert.ok(await page.locator(sourceLink).isVisible(),'Missing viewer source link');
  await click('.notebook-link');
  await page.waitForURL('**/notebook/');
  await page.locator(sourceLink).waitFor({state:'visible'});
  await page.locator(repoIcon).waitFor({state:'visible'});
  await click('.film-links a[href="#quality"]');
  await click('[data-pick="0"]');
  assert(await $('.mt-verdict[open]').isVisible());
  await click('[data-layer="webs"]');
  await $('[data-count]').waitFor({state:'visible'});
  assert.equal(await $('[data-share]').textContent(),'21.10%');
  assert.deepEqual(errors,[]);
} catch(error){
  await page?.screenshot({path:join(output,'failure.jpg'),quality:84,type:'jpeg',timeout:6000}).catch(()=>{});
  console.error(errors.slice(0,5));
  throw error;
} finally {
  await browser?.close();
  await server?.close();
  await writeFile(join(output,'results.json'),JSON.stringify({observations,errors},null,2));
}
