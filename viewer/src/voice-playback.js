const CHANNELS = 4;
const clamp = (value, lower, upper) => Math.max(lower, Math.min(upper, value));

export function interpolateVoice(bank, id, seconds) {
  const samples = bank?.tracks?.[id]?.samples;
  if (!samples?.length || samples.length % CHANNELS || !(bank.rate > 0)
      || !(bank.scale > 0) || !Number.isFinite(seconds)) return null;
  const time = clamp(seconds * bank.rate, 0, samples.length / CHANNELS - 1);
  const frame = Math.floor(time);
  const amount = time - frame;
  const index = frame * CHANNELS;
  const next = Math.min(index + CHANNELS, samples.length - CHANNELS);
  const value = (channel) => (
    (samples[index + channel] + (samples[next + channel] - samples[index + channel]) * amount) / bank.scale
  );
  return { jaw: value(0), throat: value(1), chest: value(2), nod: value(3) };
}

export function createVoicePlayback(player, baseURL, onChange) {
  let bank = null;
  let recording = null;
  let phase = 'idle';
  let inspectAt = null;
  let timer = 0;

  function emit(previous = null, error = null) {
    onChange({recording, previous, phase, error, time:player.currentTime});
  }
  function select(next) {
    if (next.id === recording?.id) return;
    const previous = recording;
    recording = next;
    clearInterval(timer);
    player.select(new URL(encodeURIComponent(next.file), baseURL).href, next.duration);
    emit(previous);
  }
  player.onended = () => {
    clearInterval(timer);
    phase = 'ended';
    inspectAt = null;
    emit();
  };
  function pause(reset) {
    clearInterval(timer);
    player.pause();
    inspectAt = null;
    if (reset) player.currentTime = 0;
    phase = recording ? (reset ? 'stopped' : 'paused') : 'idle';
    emit();
  }
  async function toggle(next) {
    if (next.id === recording?.id && !player.paused) {
      pause(false);
      return;
    }
    phase = 'loading';
    inspectAt = null;
    select(next);
    if (player.currentTime >= next.duration - .005) player.currentTime = 0;
    emit();
    try {
      // A pause, another track or another play can supersede a pending download.
      if (!await player.play()) return;
      phase = 'playing';
      emit();
      timer = setInterval(emit, 100);
    } catch (error) {
      phase = 'error';
      emit(null, error);
    }
  }
  function seek(next, seconds) {
    if (!Number.isFinite(seconds)) return;
    if (next.id !== recording?.id) {
      phase = 'paused';
      select(next);
    }
    player.currentTime = seconds;
    if (player.paused) phase = 'paused';
    inspectAt = player.paused && !player.ended ? player.currentTime : null;
    emit();
  }
  return {
    useBank: tracks => { bank = tracks; },
    toggle, seek, stop: () => pause(true),
    sample() {
      if (!recording) return null;
      if (inspectAt !== null) return interpolateVoice(bank, recording.id, inspectAt);
      return player.playing ? interpolateVoice(bank, recording.id, player.currentTime) : null;
    },
  };
}
