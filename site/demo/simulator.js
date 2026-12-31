// Replays the pre-generated dashboard.demo_feed timeline in the real dashboard UI.
// No sockets, no backend, no live data: everything shown is sample data.
(function () {
  'use strict';
  const D = window.HUSHVOICE_DEMO;
  if (!D || !Array.isArray(D.frames) || !D.frames.length) return;
  const params = new URLSearchParams(location.search);
  const embedded = params.has('embed');
  const $ = id => document.getElementById(id);

  let t = 0, playing = false, raf = 0, lastTick = 0, lastFrame = -1, lastPost = 0;
  let bar = null, fill = null, knob = null, playBtn = null, timeEl = null, chapterEl = null;

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function fmt(sec) {
    const s = Math.max(0, Math.floor(sec));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  function chapterIndexAt(time) {
    let idx = 0;
    (D.chapters || []).forEach((c, i) => { if (time + 0.001 >= c.t) idx = i; });
    return idx;
  }
  function chapterAt(time) {
    const list = D.chapters || [];
    return list[chapterIndexAt(time)] || { t: 0, label: 'Simulated call' };
  }
  function frameIndexAt(time) {
    const times = D.times || [];
    let lo = 0, hi = times.length - 1, ans = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] <= time + 0.0001) { ans = mid; lo = mid + 1; } else { hi = mid - 1; }
    }
    return ans;
  }
  function renderAt(time, force) {
    t = clamp(time, 0, D.duration);
    const idx = frameIndexAt(t);
    if (force || idx !== lastFrame) {
      lastFrame = idx;
      const snap = Object.assign({}, D.frames[idx], { face: D.face });
      if (typeof window.reclaimRender === 'function') window.reclaimRender(snap);
    }
    updateBar();
  }
  function stateMessage(extra) {
    return Object.assign({
      type: 'hush-demo-state',
      playing,
      t,
      duration: D.duration,
      chapterIndex: chapterIndexAt(t),
      chapter: chapterAt(t).label,
      ended: t >= D.duration - 0.03,
    }, extra || {});
  }
  function post(extra) {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(stateMessage(extra), '*');
    }
  }
  function updateBar() {
    if (!bar) return;
    const pct = D.duration ? (t / D.duration) * 100 : 0;
    if (fill) fill.style.width = pct + '%';
    if (knob) knob.style.left = pct + '%';
    if (bar) bar.setAttribute('aria-valuenow', String(Math.round(pct)));
    if (timeEl) timeEl.textContent = `${fmt(t)} / ${fmt(D.duration)}`;
    if (chapterEl) chapterEl.textContent = chapterAt(t).label;
    if (playBtn) playBtn.textContent = playing ? 'Pause' : (t >= D.duration - 0.03 ? 'Replay' : 'Play');
  }
  function stop() { playing = false; cancelAnimationFrame(raf); raf = 0; lastTick = 0; updateBar(); }
  function tick(now) {
    if (!playing) return;
    if (!lastTick) lastTick = now;
    const dt = Math.min(0.25, (now - lastTick) / 1000);
    lastTick = now;
    renderAt(t + dt, false);
    if (now - lastPost > 90) { lastPost = now; post(); }
    if (t >= D.duration - 0.01) {
      renderAt(D.duration, false);
      stop();
      post({ ended: true });
      return;
    }
    raf = requestAnimationFrame(tick);
  }
  function play() {
    if (t >= D.duration - 0.05) return restart();
    if (playing) return;
    playing = true; lastTick = 0; lastPost = 0;
    updateBar();
    post();
    raf = requestAnimationFrame(tick);
  }
  function pause() {
    if (!playing) return;
    stop();
    post();
  }
  function toggle() { playing ? pause() : play(); }
  function seek(time) {
    const was = playing;
    if (was) { stop(); }
    renderAt(time, true);
    post();
    if (was && t < D.duration - 0.03) play();
  }
  function restart() {
    stop();
    if (typeof window.reclaimResetSim === 'function') window.reclaimResetSim();
    lastFrame = -1;
    renderAt(0, true);
    post({ restarted: true });
    play();
  }

  // ---- standalone overlay bar (hidden when embedded on the showcase page) --------------------------------
  function buildBar() {
    bar = document.createElement('div');
    bar.id = 'sim-bar';
    bar.innerHTML =
      '<a id="sim-back" href="../" aria-label="Back to HushVoice">&larr; HushVoice</a>' +
      '<span class="sim-tag">Simulated demo · sample data</span>' +
      '<button id="sim-play" type="button">Play</button>' +
      '<button id="sim-restart" type="button">Restart</button>' +
      '<div id="sim-track" role="slider" tabindex="0" aria-label="Demo position" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">' +
        '<div id="sim-rail"><div id="sim-fill"></div><div id="sim-knob"></div></div>' +
        '<div id="sim-marks"></div>' +
      '</div>' +
      '<span id="sim-time">0:00 / 0:00</span>' +
      '<span id="sim-chapter"></span>';
    document.body.appendChild(bar);
    fill = bar.querySelector('#sim-fill');
    knob = bar.querySelector('#sim-knob');
    playBtn = bar.querySelector('#sim-play');
    timeEl = bar.querySelector('#sim-time');
    chapterEl = bar.querySelector('#sim-chapter');
    playBtn.addEventListener('click', toggle);
    bar.querySelector('#sim-restart').addEventListener('click', restart);
    const track = bar.querySelector('#sim-track');
    const seekFromPointer = e => {
      const r = track.getBoundingClientRect();
      seek(clamp((e.clientX - r.left) / r.width, 0, 1) * D.duration);
    };
    let dragging = false;
    track.addEventListener('pointerdown', e => { dragging = true; track.setPointerCapture(e.pointerId); seekFromPointer(e); });
    track.addEventListener('pointermove', e => { if (dragging) seekFromPointer(e); });
    track.addEventListener('pointerup', () => { dragging = false; });
    track.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight') { seek(clamp(t + 1, 0, D.duration)); e.preventDefault(); }
      if (e.key === 'ArrowLeft') { seek(clamp(t - 1, 0, D.duration)); e.preventDefault(); }
      if (e.key === ' ') { toggle(); e.preventDefault(); }
    });
    if (!embedded) {
      document.body.classList.add('standalone');
      bar.hidden = false;
      // chapter ticks on the standalone bar
      const marks = bar.querySelector('#sim-marks');
      (D.chapters || []).slice(1).forEach(c => {
        const m = document.createElement('i');
        m.style.left = (c.t / D.duration * 100) + '%';
        m.title = c.label;
        marks.appendChild(m);
      });
    } else {
      bar.hidden = true;
      document.body.classList.add('embedded');
    }
  }

  // ---- messages from the showcase page ----------------------------------------------------------------
  window.addEventListener('message', e => {
    const m = e.data;
    if (!m || m.type !== 'hush-demo-cmd') return;
    if (m.action === 'play') play();
    else if (m.action === 'pause') pause();
    else if (m.action === 'toggle') toggle();
    else if (m.action === 'restart') restart();
    else if (m.action === 'seek') seek(Number(m.t) || 0);
  });

  function init() {
    buildBar();
    renderAt(0, true);
    post({ duration: D.duration, chapters: D.chapters || [], ready: true });
    window.parent && window.parent !== window && window.parent.postMessage({
      type: 'hush-demo-ready', duration: D.duration, chapters: D.chapters || [], rate: D.rate || 15
    }, '*');
    // Public handle for same-origin embedding/tests.
    window.hushDemo = { play, pause, toggle, seek, restart, duration: D.duration, time: () => t, playing: () => playing };
    if (!embedded) setTimeout(play, 350);
  }
  if (document.readyState === 'complete' || document.readyState === 'interactive') setTimeout(init, 0);
  else window.addEventListener('DOMContentLoaded', init);
})();
