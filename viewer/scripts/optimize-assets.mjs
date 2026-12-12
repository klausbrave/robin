import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptEncoder } from 'meshoptimizer';
import { addFlightDetail } from './flight-detail.mjs';
import { halfSizeRadiance } from './radiance.mjs';

const project = fileURLToPath(new URL('../../', import.meta.url));
const viewerAssets = join(project, 'viewer', 'public', 'assets');
const sources = join(project, 'assets');
const [input, directory = viewerAssets] = process.argv.slice(2);

if (!input) throw new Error('Usage: npm run optimize-assets -- /path/to/uncompressed.glb [asset directory]');
await mkdir(directory, { recursive: true });
const staging = await mkdtemp(join(resolve(directory), '.robin-pack-'));
const run = (program, args) => execFileSync(program, args, { stdio: 'inherit' });
const outputs = ['robin.glb', 'bark.webp', 'bark-normal.webp', 'forest.hdr'];
const generatedMaps = [
  'Bill | ',
  'Contour plumage | softened ventral tracts',
  'Folded wing | overlapping feather registration',
  'Folded wing | intrinsic vane normals',
  'Leg plumage | ',
  'Leg skin | ',
  'Primary median coverts | ',
  'Remiges | ',
  'Rectrix ',
  'Tail coverts | ',
  'Ventral feather | guide-root pigment',
  'Wing | muted ventral feather registration',
];

try {
  await MeshoptEncoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  const document = await io.read(input);

  // Choose the no-filter writer mode without invoking the quantize transform.
  // Position, UV, skin, and animation values retain their original precision.
  document.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({
    method: EXTMeshoptCompression.EncoderMethod.QUANTIZE,
  });

  // glTF permits normalized signed shorts for unit directions. Keep positions,
  // morph offsets, joint weights and all motion channels in their source precision.
  const directions = new Set();
  const unusedTangents = new Set();
  for (const mesh of document.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      const normal = primitive.getAttribute('NORMAL');
      if (normal) directions.add(normal);
      const tangent = primitive.getAttribute('TANGENT');
      if (!tangent) continue;
      const material = primitive.getMaterial();
      if (material?.getNormalTexture() || material?.getExtension('KHR_materials_clearcoat')?.getClearcoatNormalTexture()) {
        // At a collapsed UV fan, MikkTSpace can emit a zero-length tangent.
        // The adjacent face still has a usable tangent direction. Project it
        // onto this vertex's surface before packing signed unit directions.
        const basis = tangent.getArray();
        const normals = normal.getArray();
        const missing = new Set();
        for (let i=0;i<tangent.getCount();i++) {
          if (Math.hypot(basis[4*i],basis[4*i+1],basis[4*i+2]) < 1e-6) missing.add(i);
        }
        if (missing.size) {
          const indices=primitive.getIndices()?.getArray();
          const adjacent=new Map();
          if (indices) for (let i=0;i<indices.length;i+=3) {
            for(let j=0;j<3;j++) {
              const a=indices[i+j];
              if (!missing.has(a) || adjacent.has(a)) continue;
              const neighbor=[indices[i+(j+1)%3],indices[i+(j+2)%3]].find(v=>!missing.has(v));
              if(neighbor!==undefined) adjacent.set(a,neighbor);
            }
          }
          for(const v of missing) {
            const n=normals.subarray(3*v,3*v+3), neighbor=adjacent.get(v);
            let [x,y,z]=neighbor===undefined ? [0,0,0] : basis.subarray(4*neighbor,4*neighbor+3);
            const dot=x*n[0]+y*n[1]+z*n[2];
            x-=dot*n[0]; y-=dot*n[1]; z-=dot*n[2];
            if (Math.hypot(x,y,z)<1e-6) {
              [x,y,z]=Math.abs(n[2])<.9 ? [-n[1],n[0],0] : [0,-n[2],n[1]];
            }
            const length=Math.hypot(x,y,z);
            const handed=neighbor===undefined ? basis[4*v+3] : basis[4*neighbor+3];
            basis.set([x/length,y/length,z/length,handed<0?-1:1],4*v);
          }
        }
        directions.add(tangent);
      } else {
        primitive.setAttribute('TANGENT', null);
        unusedTangents.add(tangent);
      }
    }
  }
  for (const tangent of unusedTangents) {
    if (tangent.listParents().every(parent => parent === document.getRoot())) tangent.dispose();
  }
  document.createExtension(KHRMeshQuantization).setRequired(true);
  for (const accessor of directions) {
    const data = accessor.getArray();
    if (!(data instanceof Float32Array)) continue;
    accessor.setArray(Int16Array.from(data, value => Math.round(Math.min(1, Math.max(-1, value)) * 32767)));
    accessor.setNormalized(true);
  }

  const png = join(staging, 'image.png');
  const webp = join(staging, 'image.webp');
  let usesWebP = false;
  for (const texture of document.getRoot().listTextures()) {
    if (texture.getMimeType() !== 'image/png' || texture.getName().startsWith('Iris |')) continue;
    await writeFile(png, texture.getImage());
    const isGeneratedMap = generatedMaps.some(prefix => texture.getName().startsWith(prefix));
    // glTF assigns sRGB for authored base colors and linear values for data maps.
    const pigment = document.getRoot().listMaterials().some(material => material.getBaseColorTexture() === texture);
    const fidelity = pigment && isGeneratedMap ? ['-near_lossless', '72'] : [];
    run('cwebp', ['-quiet', '-lossless', ...fidelity, '-exact', '-m', '6', '-q', '90', '-metadata', isGeneratedMap ? 'none' : 'icc', png, '-o', webp]);
    const image = await readFile(webp);
    if (image.length >= texture.getImage().byteLength) continue;
    texture.setImage(image).setMimeType('image/webp');
    usesWebP = true;
  }
  if (usesWebP) document.createExtension(EXTTextureWebP).setRequired(true);
  await io.write(join(staging, 'robin.glb'), document);
  await addFlightDetail(join(staging, 'robin.glb'));

  run('cwebp', [
    '-quiet', '-resize', '1536', '1536', '-q', '90', '-sharp_yuv', '-m', '6', '-metadata', 'icc',
    join(sources, 'Willow bark.jpg'), '-o', join(staging, 'bark.webp'),
  ]);
  run('cwebp', [
    '-quiet', '-resize', '1280', '1280', '-q', '94', '-sharp_yuv', '-m', '6',
    join(sources, 'Willow bark normal.jpg'), '-o', join(staging, 'bark-normal.webp'),
  ]);
  // Average in linear light and preserve the unrotated Radiance equirectangular map.
  const habitatRadiance = await readFile(join(sources, 'Forest slope.hdr'));
  await writeFile(join(staging, 'forest.hdr'), halfSizeRadiance(habitatRadiance));

  for (const name of outputs) {
    await rename(join(staging, name), join(directory, name));
    console.log(`${name}: ${(await stat(join(directory, name))).size.toLocaleString('en')} bytes`);
  }
} finally {
  await rm(staging, { recursive: true, force: true });
}
