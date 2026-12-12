import {createRecordedTrack} from './recorded-track.js';

(() => {
  const chapter = document.getElementById('research');
  if (!chapter) return;
  const select = selector => chapter.querySelector(selector);
  const all = selector => [...chapter.querySelectorAll(selector)];
  const onSlide = (selector, update) => {
    const slider = select(selector);
    const sync = () => update(slider.valueAsNumber / 100, slider);
    slider.addEventListener('input', sync);
    sync();
  };

  // Only the horizontal spacing changes. Keep the millimetre scale fixed.
  const quills = all('[data-quill]');
  onSlide('#rn-gap', (overlap, slider) => {
    const spacing = 70 - 45 * overlap;
    for (const [i, feather] of quills.entries()) {
      feather.setAttribute('transform', 'translate(' + (420 + (i - 4.5) * spacing) + ' 370)');
      const show = spacing > 36 || i === 0 || i === 5 || i === 9;
      feather.querySelector('.rn-id').setAttribute('opacity', show ? 1 : 0);
    }
    slider.setAttribute('aria-valuetext', overlap === 0 ? 'Apart' : slider.value + '% towards full overlap');
  });

  const ridge = select('#rn-path');
  const points = name => ridge.dataset[name].split(' ').map(p => p.split(',').map(Number));
  const aligned = points('fit'), crossed = points('cross');
  const dots = all('.rn-anchor');
  onSlide('#rn-offset', (amount, slider) => {
    const xy = aligned.map(([x, y], i) => {
      const dy = amount * (crossed[i][1] - y);
      dots[i].setAttribute('cy', y + dy);
      return x + ',' + (y + dy);
    });
    ridge.setAttribute('points', xy.join(' '));
    slider.setAttribute('aria-valuetext', amount === 0 ? 'Aligned' : slider.value + '% towards crossed');
  });

  // Listen on demand. Scrubbing the graph works offline, before any download.
  const play = select('#rn-play'), time = select('#rn-time');
  const cursor = select('#rn-cursor'), display = select('output[for="rn-time"]');
  const alert = select('#rn-alert');
  const duration = Number(time.max);
  const player = createRecordedTrack('../assets/repertoire/profile_song.wav',duration);
  const lines = all('[data-channel]').map(node => ({
    node, values: node.dataset.trace.split(',').map(Number)
  }));
  let raf = 0;
  const draw = t => {
    const progress = Math.max(0, Math.min(1, t / duration));
    const dx = 694 * progress;
    time.value = t;
    display.value = t.toFixed(2) + ' s';
    cursor.setAttribute('transform', 'translate(' + dx + ' 0)');
    lines.forEach(({node, values}, i) => {
      node.setAttribute('cx', 54 + dx);
      node.setAttribute('cy', 210 + i * 131 - .095 * values[Math.round(progress * (values.length - 1))]);
    });
    const caption = player.paused ? (progress >= 1 ? 'Replay song' : 'Play song') : 'Pause song';
    if (play.textContent !== caption) play.textContent = caption;
  };
  const tick = () => {
    draw(player.ended ? duration : player.currentTime);
    if (!player.paused) raf = requestAnimationFrame(tick);
  };
  time.addEventListener('input', () => {
    player.currentTime = time.valueAsNumber;
    draw(player.currentTime);
  });
  const pause = () => {
    player.pause();
    cancelAnimationFrame(raf);
    draw(player.currentTime);
  };
  player.onended = () => draw(duration);
  play.addEventListener('click', () => {
    if (!player.paused) return pause();
    for (const other of document.querySelectorAll('video, audio')) other.pause();
    document.dispatchEvent(new Event('notebook-song'));
    alert.textContent = '';
    player.play().then(started => {
      if (!started) return;
      cancelAnimationFrame(raf);
      tick();
    }).catch(() => {
      alert.textContent = 'The recording could not play. You can still move the slider to read the curves.';
      draw(player.currentTime);
    });
    draw(player.currentTime);
  });
  document.addEventListener('play', event => {
    if (event.target instanceof HTMLMediaElement) pause();
  }, true);
  window.addEventListener('pagehide', pause);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  draw(time.valueAsNumber);

  const buttons = all('.rn-picker button');
  const show = selected => {
    if (selected.getAttribute('aria-controls') !== 'research-call') pause();
    for (const tab of buttons) {
      tab.setAttribute('aria-pressed', String(tab === selected));
      select('#' + tab.getAttribute('aria-controls')).hidden = tab !== selected;
    }
  };
  for (const button of buttons) button.addEventListener('click', () => show(button));
  show(buttons[0]);
  for (const controls of all('.rn-controls, .rn-picker')) controls.hidden = false;
})();
