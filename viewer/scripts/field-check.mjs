import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const out = process.argv[2] || '../output/playwright';
const url = process.argv[3] || 'http://127.0.0.1:5179/';
const mobile = process.env.MOBILE === '1';
const samples = process.env.VIEWS?.split(',') || ['idle','portrait','breast','foot','bill','feathers'];
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel:'chrome', args:['--use-angle=metal','--ignore-gpu-blocklist','--mute-audio'] });
const evidence = { url, mobile, errors: [], poses: {} };
try {
  const page = await browser.newPage({
    viewport: mobile ? {width:390,height:844} : {width:1410,height:930},
    deviceScaleFactor: Number(process.env.DPR || 1), isMobile:mobile, hasTouch:mobile, reducedMotion:'reduce'
  });
  page.on('pageerror', e => { console.error(e); evidence.errors.push(e.message); });
  page.on('console', m => { if(m.type()==='error'||m.text().includes('INVALID_OPERATION')) {
    console.error(m.text()); evidence.errors.push(m.text());
  }});
  page.on('response', r => { if(r.status()>=400) evidence.errors.push(r.url()+' '+r.status()); });
  await page.addInitScript(()=>{
    window.__THREE_DEVTOOLS__ = new EventTarget();
    window.__THREE_DEVTOOLS__.addEventListener('observe', ({detail}) => {
      if (detail.isWebGLRenderer) window.renderer = detail;
      if (detail.isScene) (window.scenes ||= []).push(detail);
    });
  });
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForSelector('#stage[data-ready=true]', {timeout:90000});
  const canvas = page.locator('#stage canvas');
  for(const view of samples){
    if(view==='portrait'||view==='idle')await page.locator('[data-motion="'+view+'"]').click();
    else if(view==='home'||view==='eye'||view==='wing')await page.locator('[data-camera="'+view+'"]').click();
    else await page.locator('[data-live-focus="'+view+'"]').click();
    await page.waitForTimeout(650);
    await page.evaluate(()=>window.scrollTo(0,0));
    if(view===samples[0]){
      await page.screenshot({path:join(out,'page.jpg'),quality:93});
      const model=await page.evaluate(()=>{
        const scene=window.scenes.find(s=>s.getObjectByName('Robin pitch and bank'));
        const meshes=[];
        scene.traverseVisible(m=>{
          if(!m.isMesh)return;
          const g=m.geometry;
          meshes.push([m.name,m.material.name,g.attributes.position.count,(g.index?.count || g.attributes.position.count)/3,
            Object.keys(g.attributes).join(' '),m.material.color?.getHexString(),m.material.roughness, m.material.map?.image?.width, m.material.map?.image?.height]);
        });
        return meshes;
      });
      await writeFile(join(out,'meshes.json'),JSON.stringify(model));
    }
    evidence.poses[view] = await page.evaluate(async()=>{
      const c=document.querySelector('#stage canvas');
      const r=window.renderer?.info;
      await new Promise(resolve=>requestAnimationFrame(resolve));
      const sample=document.createElement('canvas');sample.width=192;sample.height=126;
      const ctx=sample.getContext('2d');ctx.drawImage(c,0,0,192,126);
      const data=ctx.getImageData(0,0,192,126).data;
      const luma=[],colors={};
      let edges=0;
      for(let i=0; i<data.length; i+=4){
        const v=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];
        if(i%768 && Math.abs(v-luma.at(-1))>14)edges++;
        luma.push(v);
        const bin=(data[i]>>4)*256+(data[i+1]>>4)*16+(data[i+2]>>4);
        colors[bin]=(colors[bin]||0)+1;
      }
      const shares=Object.values(colors).map(n=>n/luma.length);
      const metrics={colorEntropyBits:-shares.reduce((s,p)=>s+p*Math.log2(p),0),dominantColorShare:Math.max(...shares),edgeDensity:edges/luma.length,contrast:Math.max(...luma)-Math.min(...luma)};
      return {width:c.width,height:c.height,metrics,render:r&&{...r.render,...r.memory}};
    });
    await canvas.screenshot({path:join(out,view+'.png')});
    console.log(view,JSON.stringify(evidence.poses[view]));
  }
  assert.equal(evidence.errors.length,0);
} finally {
  await writeFile(join(out,'check.json'),JSON.stringify(evidence,null,2));
  await browser.close();
}
