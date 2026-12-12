// These short recordings are all below 800 kB. Sites can return HTTP 200
// to a byte-range request, which makes a native media element seek to zero.
// Decode once, on demand. Keep picture and sound on the same sample clock.
let shared;
function getContext() {
  if (!shared || shared.state === 'closed') shared = new AudioContext();
  return shared;
}

export function createRecordedTrack(url, length, contextFor = getContext) {
  let ctx, gain, buffer, pending, request, node;
  let offset = 0, anchor = 0, level = 1, muted = false;
  let intent = 0, wanted = false;
  const clamp = t => Math.min(length, Math.max(0, Number(t) || 0));
  const time = () => node ? clamp(ctx.currentTime - anchor) : offset;
  function adjust() {
    if (gain) gain.gain.setTargetAtTime(muted ? 0 : level, ctx.currentTime, .004);
  }
  function stopNode() {
    if (!node) return;
    node.onended = null;
    node.stop();
    node.disconnect();
    node = undefined;
  }
  function pause() {
    ++intent;
    wanted = false;
    offset = time();
    stopNode();
  }
  async function prepare() {
    // Resume from the actual tap, before waiting for a fetch or GPU work.
    ctx ??= contextFor();
    if (!gain) {
      gain = ctx.createGain();
      gain.gain.value = muted ? 0 : level;
      gain.connect(ctx.destination);
    }
    if (!buffer && !pending) {
      const controller = request = new AbortController();
      pending = (async () => {
        const r = await fetch(url, {signal:controller.signal});
        if (!r.ok) throw Error('Recording unavailable (' + r.status + ')');
        const decoded = await ctx.decodeAudioData(await r.arrayBuffer());
        if (request === controller) buffer = decoded;
      })().finally(() => {
        if (request === controller) pending = request = null;
      });
    }
    await Promise.all([ctx.state === 'running' ? null : ctx.resume(), pending]);
  }
  function begin() {
    const voice = ctx.createBufferSource();
    voice.buffer = buffer;
    voice.connect(gain);
    voice.onended = () => {
      if (node !== voice) return;
      voice.disconnect();
      node = undefined;
      wanted = false;
      offset = length;
      track.onended?.();
    };
    anchor = ctx.currentTime - offset;
    voice.start(0, Math.min(offset, buffer.duration));
    node = voice;
  }
  async function play() {
    if (node) return true;
    if (offset >= length) offset = 0;
    wanted = true;
    const token = ++intent;
    try {
      await prepare();
      if (token !== intent) return false;
      begin();
      return true;
    } catch (error) {
      if (token !== intent) return false;
      wanted = false;
      throw error;
    }
  }
  const track = {
    play, pause, prepare,
    onended:null,
    get currentTime() { return time(); },
    set currentTime(t) {
      const restart = !!node;
      stopNode();
      offset = clamp(t);
      if (restart) begin();
    },
    get paused() { return !wanted; },
    get playing() { return !!node; },
    get ended() { return !wanted && offset >= length; },
    get volume() { return level; },
    set volume(v) { level = Math.min(1, Math.max(0, v)); adjust(); },
    get muted() { return muted; },
    set muted(v) { muted = !!v; adjust(); },
    select(next, duration) {
      pause();
      request?.abort();
      pending = request = buffer = null;
      url = next;
      length = duration;
      offset = 0;
    },
    dispose() {
      track.select(null, 0);
      gain?.disconnect();
      gain = null;
      track.onended = null;
    },
  };
  return track;
}
