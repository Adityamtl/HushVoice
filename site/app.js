// HushVoice showcase — progressive enhancement for the static site.
(function () {
  'use strict';

  // Header elevation on scroll
  const header = document.getElementById('site-header');
  const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 8);
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  // Decorative waveform in the hero call card
  document.querySelectorAll('.wave').forEach(el => {
    const n = Number(el.dataset.wave) || 24;
    for (let i = 0; i < n; i++) {
      const bar = document.createElement('i');
      const shape = 0.32 + 0.68 * Math.abs(Math.sin(i * 0.72 + 0.35) * Math.cos(i * 0.27 + 0.4));
      bar.style.setProperty('--h', Math.round(shape * 100) + '%');
      bar.style.setProperty('--d', (-(i % 9) * 0.16).toFixed(2) + 's');
      el.appendChild(bar);
    }
  });

  // Interactive demo <-> iframe bridge
  const frame = document.getElementById('demo-frame');
  const stage = document.getElementById('demo-stage');
  const cover = document.getElementById('demo-cover');
  const toggleBtn = document.getElementById('demo-toggle');
  const toggleLabel = document.getElementById('demo-toggle-label');
  const restartBtn = document.getElementById('demo-restart');
  const scrub = document.getElementById('demo-scrub');
  const marks = document.getElementById('scrub-marks');
  const timeEl = document.getElementById('demo-time');
  const chapterEl = document.getElementById('demo-chapter');

  if (!frame) return;

  const ui = { ready: false, duration: 41.1, t: 0, playing: false, ended: false, chapters: [] };
  let autoStarted = false, visible = false, dragging = false, dragTimer = 0;
  let seekTimer = 0, pendingSeek = null;

  const fmt = sec => {
    const s = Math.max(0, Math.floor(sec));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function send(action, extra) {
    if (!frame.contentWindow) return;
    frame.contentWindow.postMessage(Object.assign({ type: 'hush-demo-cmd', action }, extra || {}), '*');
  }

  function chapterAt(time) {
    let label = 'Incoming call';
    (ui.chapters || []).forEach(c => { if (time + 0.001 >= c.t) label = c.label; });
    return label;
  }

  function drawMarks() {
    if (!marks || !ui.chapters || !ui.chapters.length) return;
    marks.replaceChildren();
    ui.chapters.slice(1).forEach(c => {
      const tick = document.createElement('i');
      tick.style.left = `${clamp((c.t / ui.duration) * 100, 0, 100)}%`;
      tick.title = c.label;
      marks.appendChild(tick);
    });
  }

  function paintPlayback() {
    const paused = !ui.playing;
    toggleBtn.classList.toggle('is-paused', paused);
    toggleLabel.textContent = ui.playing ? 'Pause' : (ui.ended ? 'Replay' : 'Play');
    toggleBtn.setAttribute('aria-label', ui.playing ? 'Pause demo' : (ui.ended ? 'Replay demo' : 'Play demo'));
  }

  function paintTime(t) {
    const pct = ui.duration ? clamp((t / ui.duration) * 100, 0, 100) : 0;
    timeEl.textContent = `${fmt(t)} / ${fmt(ui.duration)}`;
    chapterEl.textContent = chapterAt(t);
    if (!dragging) {
      scrub.value = String(t);
      scrub.style.setProperty('--p', pct.toFixed(2) + '%');
    }
  }

  function applyReady(data) {
    if (ui.ready) return;
    ui.ready = true;
    if (data && data.duration) ui.duration = Number(data.duration);
    if (data && Array.isArray(data.chapters)) ui.chapters = data.chapters;
    scrub.max = String(ui.duration);
    timeEl.textContent = `0:00 / ${fmt(ui.duration)}`;
    drawMarks();
    cover.classList.add('hide');
    paintPlayback();
    paintTime(0);
    if (visible && !autoStarted) {
      autoStarted = true;
      send('play');
    }
  }

  window.addEventListener('message', ev => {
    if (ev.source !== frame.contentWindow || !ev.data) return;
    const msg = ev.data;
    if (msg.type === 'hush-demo-ready') {
      applyReady(msg);
    } else if (msg.type === 'hush-demo-state') {
      if (msg.ready) applyReady(msg);
      ui.t = Number(msg.t) || 0;
      ui.playing = !!msg.playing;
      ui.ended = !!msg.ended;
      if (msg.duration) ui.duration = Number(msg.duration);
      if (msg.chapter) chapterEl.textContent = msg.chapter;
      paintPlayback();
      paintTime(ui.t);
    }
  });

  // Start when the demo is scrolled into view (or immediately if it already is).
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.35) {
          visible = true;
          if (ui.ready && !autoStarted) {
            autoStarted = true;
            send('play');
          }
        }
      });
    }, { threshold: [0.35] });
    io.observe(stage);
  } else {
    visible = true;
  }

  toggleBtn.addEventListener('click', () => {
    if (!ui.ready) return;
    if (ui.ended) send('restart');
    else send('toggle');
  });

  restartBtn.addEventListener('click', () => {
    if (!ui.ready) return;
    ui.ended = false;
    send('restart');
  });

  function flushSeek() {
    seekTimer = 0;
    if (pendingSeek != null) {
      send('seek', { t: pendingSeek });
      pendingSeek = null;
    }
  }

  scrub.addEventListener('input', () => {
    dragging = true;
    clearTimeout(dragTimer);
    dragTimer = setTimeout(() => { dragging = false; }, 240);
    const val = Number(scrub.value);
    paintTime(val);
    pendingSeek = val;
    if (!seekTimer) seekTimer = setTimeout(flushSeek, 60);
  });
  scrub.addEventListener('change', () => {
    const val = Number(scrub.value);
    paintTime(val);
    pendingSeek = val;
    clearTimeout(seekTimer);
    flushSeek();
  });

  // Fallback: if the iframe is slow or blocked, don't leave the cover up forever.
  setTimeout(() => {
    if (!ui.ready) {
      cover.querySelector('p').textContent = 'Open the full-screen demo if the preview does not load.';
      const a = document.querySelector('.open-full');
      if (a) a.focus({ preventScroll: true });
    }
  }, 9000);
})();
