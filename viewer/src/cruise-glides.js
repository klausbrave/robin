// Choose both handoffs at the same partly swept point in the authored stroke.
// Times are seconds on the flight clock, independent of playback speed.
export function planGlides(duration, hz, initialPhase) {
  // Set the wings during the two low-load roll reversals. During the steeper
  // outside turns, the bird still needs repeated loaded downstrokes.
  // The first glide begins four wingbeats later on the falling arc,
  // where the descent can pay for the increase in forward speed.
  const bouts = duration > 3 ? [[.40, 5, .035], [.555, 6, .028]] : [[.43, 5, .028]];
  return bouts.map(([fraction, strokes, drop]) => {
    const start = (Math.round(duration * fraction * hz + initialPhase - .85) + .85 - initialPhase) / hz;
    return { start, span: strokes / hz, featherSet: .92 / hz, recovery: 3.5 / hz, drop };
  });
}

function smooth(t) {
  return t * t * t * (10 + t * (-15 + 6 * t));
}

// Spend a little height setting the wings, then rejoin the original approach
// under power. The vertical velocity and acceleration match at every join.
export function sampleGlide(state) {
  state.glideIndex = 0;
  state.glideWeight = 0;
  state.glideProgress = 0;
  state.glideOffsetY = 0;
  state.glideVerticalSpeed = 0;
  if (!state.glides) return;
  for (const [i, bout] of state.glides.entries()) {
    const t = (state.strokeSeconds ?? state.elapsed) - bout.start;
    if (t < 0 || t >= bout.span + bout.recovery) continue;
    const gliding = t < bout.span;
    const length = gliding ? bout.span : bout.recovery;
    const u = gliding ? t / length : (t - bout.span) / length;
    if (gliding) {
      state.glideIndex = i + 1;
      state.glideProgress = u;
      state.glideWeight = smooth(Math.min(1, t / bout.featherSet, (bout.span - t) / bout.featherSet));
    }
    const signedDrop = gliding ? -bout.drop : bout.drop;
    state.glideOffsetY = (gliding ? 0 : -bout.drop) + signedDrop * smooth(u);
    state.glideVerticalSpeed = signedDrop * 30 * u * u * (1 - u) ** 2 / length;
    return;
  }
}
