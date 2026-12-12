const CHEST = 'Sternal breathing';
const THROAT = 'Vocal throat';

export function createRespiration(bird) {
  const surfaces = [];
  bird.traverse(mesh => {
    const morphs = mesh.morphTargetDictionary;
    if (morphs && CHEST in morphs && THROAT in morphs) {
      surfaces.push([mesh.morphTargetInfluences, morphs[CHEST], morphs[THROAT]]);
    }
  });
  let phase = 0;
  let chest = 0;
  let throat = 0;
  let wasVocal = false;
  let transition = 0;
  let startingChest = 0;

  return {
    surfaces: surfaces.length,
    update(dt, cue, reduce, breathTime = dt) {
      // A numeric cue keeps older scene hosts responsive during migration.
      const voice = typeof cue === 'number'
        ? (cue > 0 ? { chest: 0.24 - 0.31 * cue, throat: cue } : null)
        : cue;
      // Spontaneous breathing follows bird time; vocal envelopes follow audio.
      phase = (phase + breathTime * 1.02 * 2 * Math.PI) % (2 * Math.PI);
      const quiet = reduce ? 0 : 0.43 - 0.43 * Math.cos(phase);
      if (Boolean(voice) !== wasVocal) {
        wasVocal = Boolean(voice);
        transition = 0;
        startingChest = chest;
      }
      transition = Math.min(1, transition + dt / (voice ? 0.065 : 0.145));
      const mix = transition * transition * (3 - 2 * transition);
      const sternum = voice?.chest ?? quiet;
      chest = startingChest + (sternum - startingChest) * mix;
      throat = voice?.throat ?? throat * Math.exp(-dt / 0.033);
      for (const [weights, breast, neck] of surfaces) {
        weights[breast] = chest;
        weights[neck] = throat;
      }
    },
  };
}
