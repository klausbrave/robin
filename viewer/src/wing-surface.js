/** Preserve the posed shoulder frame and the grain across narrow folded vanes. */
export function correctWingSurface(model) {
  const wing = model.getObjectByName('Folded_wing_|_overlapping_scapulars');
  if (wing?.material) {
    // The registered shader chooses an explicit coarse mip for the
    // photographed pigment. Forcing anisotropy can reintroduce its old
    // barb frequency across the generated one on ANGLE.
    for (const map of [wing.material.map, wing.material.normalMap]) {
      if (map) map.anisotropy = 1;
    }
  }
  for (const name of ['Scapular and lesser-covert mantle', 'Open wing | dorsal marginal and lesser coverts']) {
    const mesh = model.getObjectByName(name.replaceAll(' ', '_')) ?? model.getObjectByName(name);
    if (!mesh?.isSkinnedMesh || !mesh.material?.isMeshStandardMaterial) continue;

    const material = mesh.material.clone();
    // These meshes open through bone translations. Derive their normals and
    // normal-map tangent frame from the current geometry and UVs.
    material.flatShading = true;
    mesh.geometry.deleteAttribute('tangent');
    mesh.material = material;
  }
}
