// Build the notebook from the same curated inputs as the public edition.
// Nothing from a local log, project directory or network service is needed.
import assert from 'node:assert/strict';
import {constants} from 'node:fs';
import {copyFile, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {render} from '../publish/template.mjs';
import research from '../publish/research.mjs';
import methods from '../publish/methods.mjs';

const viewer = fileURLToPath(new URL('../', import.meta.url));
const source = join(viewer,'publish');
const base = join(viewer,'public');
const out = join(base,'notebook');
const load = async file => JSON.parse(await readFile(join(source,file),'utf8'));
const journal = await load('journal.json');
const data = await load('measurements.json');
assert.equal(data.heights.length,839);
assert.equal(data.waveform.length,212);
assert.ok(journal.entries.length && Number.isSafeInteger(journal.revision));
const chapters = [['research',research],['methods',methods]].map(([id,body]) =>
  ({id,html:body(),css:id+'.css',js:id+'.js'}));
const html = render({at:journal.revision*1000,tasks:data.tasks,journal}, chapters, data);

// Explicit inputs keep the site small. A generated output can be replaced,
// while an existing hand-edited folder must not be overwritten.
const temp = await mkdtemp(join(viewer,'.notebook-'));
const prior = temp+'-old';
try {
  const put = (from,to) => copyFile(from,join(temp,to),constants.COPYFILE_FICLONE);
  await mkdir(join(temp,'media'));
  const required = ['notebook.css','notebook.js','bird.svg','flight.vtt','making.vtt',
    'journal.json',...chapters.flatMap(c=>[c.css,c.js])];
  for (const name of required) await put(join(source,name),name);
  await put(join(viewer,'src','recorded-track.js'),'recorded-track.js');
  const files = new Set();
  for (const entry of await readdir(join(source,'media'),{withFileTypes:true})) {
    if (!entry.isFile() || !/^[a-z0-9-]+\.(webp|mp4)$/.test(entry.name)) continue;
    const name = 'media/'+entry.name;
    await put(join(source,name),name);
    files.add(name);
  }
  for (const [name] of html.matchAll(/media\/[a-z0-9-]+\.(?:webp|mp4)/g)) {
    assert(files.has(name),'Missing media '+name);
  }
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]));
  for (const [,id] of html.matchAll(/href="#([^"]+)"/g)) assert(ids.has(id),'Missing anchor '+id);
  await writeFile(join(temp,'index.html'),html);
  // Mark the output by the characteristic files in this generated tree.
  let previous = false;
  try {
    const existing = await readdir(out);
    assert(['index.html','journal.json','methods.js'].every(f=>existing.includes(f)),
      'Please move the existing public/notebook directory before building');
    await rename(out,prior);
    previous = true;
  } catch (e) {
    if (e.code!=='ENOENT') throw e;
  }
  try { await rename(temp,out); }
  catch (e) {
    if(previous) await rename(prior,out);
    throw e;
  }
  if (previous) await rm(prior,{recursive:true});
  console.log('Notebook built from',files.size,'media files and',journal.entries.length,'journal entries.');
} finally { await rm(temp,{recursive:true,force:true}); }
