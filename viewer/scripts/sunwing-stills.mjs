// Small, on-demand navigation images, all from the same 3D rig.
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve,join} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const source=resolve(process.argv[2]??join(root,'../output/Sunwing-Lab/film/Sunwing-4K60.mp4'));
import {tmpdir} from 'node:os';
const dest=join(root,'public/assets/sunwing');
mkdirSync(dest,{recursive:true});
const temp=mkdtempSync(join(tmpdir(),'sunwing-stills-'));
const png=join(temp,'frame.png');
try{
for(const [key,frame] of Object.entries({eye:161,bill:289,breast:399,shoulder:547,sun:1005,feet:1604,willow:1785})){
  const hero=key==='willow';
  const image=execFileSync('ffmpeg',['-v','error','-nostdin','-y','-ss',String(frame/60),'-threads','3','-i',source,
    '-frames:v','1','-vf','scale='+(hero?1920:384)+':-2:flags=lanczos',
    '-c:v','png','-f','image2pipe','pipe:1'],{maxBuffer:16*1024*1024});
  writeFileSync(png,image);
  execFileSync('cwebp',['-quiet','-metadata','none','-q',hero?'92':'89',png,'-o',join(dest,key+'.webp')]);
}
} finally {rmSync(temp,{recursive:true,force:true});}
