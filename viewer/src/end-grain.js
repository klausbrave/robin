import * as THREE from 'three';

// Each window is a distinct, hand-selected part of the same measured timber scan.
// The shaded and rounded lip should carry the cut's planar UVs through the bevel.
export function createEndGrainMaterial(renderer, variant = 0) {
  const cut = THREE.MathUtils.euclideanModulo(Math.trunc(variant), 4);
  const base = `${import.meta.env.BASE_URL}assets/timber/crosscut-${cut}`;
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const loader = new THREE.TextureLoader();
  const material = new THREE.MeshStandardMaterial({
    name: `Weathered end grain | cut ${cut + 1}`,
    color: 0x625743,
    roughness: 1,
    metalness: 0,
    normalScale: new THREE.Vector2(0.245, 0.245),
  });

  // The first frame uses a weathered wood tone while the three local maps decode.
  // Keep pending maps off the material so a failed image leaves a usable surface.
  let disposed = false;
  material.addEventListener('dispose', () => { disposed = true; });
  function loadMap(suffix, property, colorSpace) {
    loader.load(`${base}-${suffix}.webp`, (texture) => {
      if (disposed) {
        texture.dispose();
        return;
      }
      texture.colorSpace = colorSpace;
      texture.anisotropy = anisotropy;
      material[property] = texture;
      // The sawn surface has been exposed for years in the same woodland as the rail.
      if (property === 'map') material.color.setHex(0x9d8e79);
      material.needsUpdate = true;
    });
  }
  loadMap('color', 'map', THREE.SRGBColorSpace);
  loadMap('normal', 'normalMap', THREE.NoColorSpace);
  loadMap('roughness', 'roughnessMap', THREE.NoColorSpace);
  return material;
}
