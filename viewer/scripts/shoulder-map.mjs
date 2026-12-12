import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';

// The exposed webs get their relief in vane-microstructure.js. The old
// remex copy is superseded by continuous flight vanes. Only the support
// under them still binds this normal map. Its UVs are inside SEAT_TILE in
// source/folded_plumage.py. Never apply the shortcut to an unverified rig.
export const supportRig='497a4b28b9d5b2f3f323d817e9f7b224d074f1019304d6aeae4085ee01208655';
export const supportName='Folded wing | intrinsic vane normals';
export function supportsSeatTile(source){
  return createHash('sha256').update(source).digest('hex')===supportRig;
}

export function compactNormal(bytes){
  const w=112,h=336;
  const ppm=execFileSync('dwebp',['-quiet','-crop','1904','0',String(w),String(h),'-ppm','-o','-','--','-'],{input:bytes});
  const pixels=ppm.subarray(-w*h*3);
  for(let i=0;i<pixels.length;i+=3){
    if(pixels[i]!==128||pixels[i+1]!==128||pixels[i+2]!==255)return null;
  }
  // The entire patch is constant. It can be sampled by the original UVs
  // with no transform, filtering seam or change to the shader variant.
  const data=execFileSync('cwebp',['-quiet','-exact','-lossless','-metadata','none','-o','-','--','-'],{input:ppm});
  const decoded=execFileSync('dwebp',['-quiet','-ppm','-o','-','--','-'],{input:data});
  if(!decoded.equals(ppm))throw Error('Shoulder normal tile failed its lossless round trip');
  return {data,w,h};
}
