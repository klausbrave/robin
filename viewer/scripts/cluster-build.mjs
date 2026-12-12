// Share only the film camera code and approved source material with render workers.
import {build} from 'vite';
import {cp,mkdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
const dir=resolve('../output/Sunwing-Lab/remote');
const outDir=dir+'/app';
await mkdir(dir,{recursive:true});
await build({configFile:false,base:'./',publicDir:false,build:{minify:true,outDir,emptyOutDir:true,rollupOptions:{input:'sunwing.html'}}});
function archive(name){
  const lean=process.platform==='darwin'?['--no-xattrs','--no-mac-metadata']:[];
  execFileSync('tar',['-czf','../'+name+'.tgz',...lean,'.'],{cwd:outDir,env:{...process.env,COPYFILE_DISABLE:'1'}});
}
if(process.argv.includes('--worker')){
  // The public model is hydrated independently and verified with SHA256.
  for(const file of ['forest.jpg','forest.hdr','bark.webp','bark-normal.webp','timber','repertoire/motion.json'])
    await cp('public/assets/'+file,outDir+'/assets/'+file,{recursive:true});
  await cp(outDir,resolve('../app'),{recursive:true});
}else if(!process.argv.includes('--static')){
  archive('update');
}else{
  for(const file of ['robin.glb','forest.jpg','forest.hdr','bark.webp','bark-normal.webp','timber','repertoire/motion.json'])
    await cp('public/assets/'+file,outDir+'/assets/'+file,{recursive:true});
  archive('bundle');
}
