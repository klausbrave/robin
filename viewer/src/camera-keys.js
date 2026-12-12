// OrbitControls normally applies the same fraction on every render, even
// at 9 or 120 fps. Match the 60 Hz response in real seconds. Restore the
// normal fraction for its synchronous pointer and wheel event handlers.
export function updateOrbit(controls, seconds) {
  if (!controls.enableDamping || !(seconds > 0)) return controls.update();
  const base = controls.dampingFactor;
  const frames = Math.min(seconds, .2) * 60;
  controls.dampingFactor = 1 - (1 - base) ** frames;
  try { return controls.update(); }
  finally { controls.dampingFactor = base; }
}

// Integrate only the time each key was held, including taps between two frames.
export function attachCameraKeys(stage, canvas, move) {
  const directions = new Set(['w', 'a', 's', 'd', 'q', 'e']);
  const held = new Set();
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  let lastTime = 0;

  function update() {
    const now = performance.now();
    const seconds = Math.min(.1, (now - lastTime) / 1000);
    lastTime = now;
    if (!held.size || seconds <= 0) return;
    const forward = Number(held.has('w')) - Number(held.has('s'));
    const right = Number(held.has('d')) - Number(held.has('a'));
    const up = Number(held.has('q')) - Number(held.has('e'));
    const length = Math.hypot(forward, right, up);
    if (length) move(forward / length, right / length, up / length, seconds);
  }

  function stop() { held.clear(); }
  canvas.addEventListener('pointerdown', () => stage.focus({ preventScroll: true }), options);
  stage.addEventListener('keydown', event => {
    if (event.target !== stage || stage.dataset.ready !== 'true' || event.isComposing) return;
    if (event.altKey || event.ctrlKey || event.metaKey) { stop(); return; }
    const key = event.key.toLowerCase();
    if (!directions.has(key)) return;
    event.preventDefault();
    if (event.repeat || held.has(key)) return;
    update();
    held.add(key);
  }, options);
  stage.addEventListener('keyup', event => {
    const key = event.key.toLowerCase();
    if (!held.has(key)) return;
    update();
    held.delete(key);
  }, options);
  stage.addEventListener('blur', stop, options);
  window.addEventListener('blur', stop, options);
  document.addEventListener('visibilitychange', stop, options);
  return { update, dispose: () => listeners.abort() };
}
