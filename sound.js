/*  ♪♫ ヾ(´〇`)ﾉ ♪♫  sound.js, by Gamal Sheridan. Zero audio files: every plip is cooked from maths. */
/* Sound. It is on from the start, loading screen included. Where a browser holds it back until the visitor touches
   the page (most phones do), a line says so, and it begins with the first click, tap or key press.
   The effects are made here, note by note, so there is nothing to download and nothing to license.
   Music: put a recording in assets/audio/ and name it in MUSIC below. */
'use strict';
(() => {
  const MUSIC = '';                                            // e.g. 'assets/audio/music.mp3'
  let ctx = null, on = false, depth = 0, pause = 0, wake = false;
  let out, fx, space, bed, bedFilter, music = null, musicFilter = null, musicGain = null, noise;

  // ------------------------------------------------------------ the desk: effects, one room, one limiter
  // (￣o￣) . z Z  Browsers refuse to make noise until you touch something, so this waits politely.
  const build = () => {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    const squash = ctx.createDynamicsCompressor();
    squash.threshold.value = -16; squash.ratio.value = 4; squash.connect(ctx.destination);
    out = ctx.createGain(); out.gain.value = 0; out.connect(squash);
    fx = ctx.createGain(); fx.gain.value = 1.25; fx.connect(out);

    // a wide, soft room: three seconds of fading hiss
    const n = Math.floor(ctx.sampleRate * 3.2), room = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = room.getChannelData(c); let last = 0;
      for (let i = 0; i < n; i++) { last += (Math.random() * 2 - 1 - last) * 0.45; d[i] = last * Math.pow(1 - i / n, 3.2); }
    }
    const verb = ctx.createConvolver(); verb.buffer = room;
    space = ctx.createGain(); space.gain.value = 0.55; space.connect(verb); verb.connect(out);

    noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // water lapping, always very quietly underneath
    const lap = ctx.createBufferSource(); lap.buffer = noise; lap.loop = true;
    bedFilter = ctx.createBiquadFilter(); bedFilter.type = 'lowpass'; bedFilter.frequency.value = 650;
    bed = ctx.createGain(); bed.gain.value = 0.07;
    for (const [rate, much] of [[0.11, 0.016], [0.27, 0.009]]) {
      const lfo = ctx.createOscillator(), g = ctx.createGain();
      lfo.frequency.value = rate; g.gain.value = much; lfo.connect(g); g.connect(bed.gain); lfo.start();
    }
    lap.connect(bedFilter); bedFilter.connect(bed); bed.connect(out); lap.start();

    if (MUSIC) {
      music = new Audio(MUSIC); music.loop = true; music.preload = 'auto';
      if (location.protocol !== 'file:') {                     // opened from disk, the browser will not let us filter it
        musicFilter = ctx.createBiquadFilter(); musicFilter.type = 'lowpass'; musicFilter.frequency.value = 18000;
        musicGain = ctx.createGain(); musicGain.gain.value = 0.34;
        const src = ctx.createMediaElementSource(music);
        src.connect(musicFilter); musicFilter.connect(musicGain); musicGain.connect(out);
        const send = ctx.createGain(); send.gain.value = 0.18; musicGain.connect(send); send.connect(space);
      } else music.volume = 0.34;
    }
    return true;
  };

  // ------------------------------------------------------------ the two instruments
  const panned = (node, pan, wet) => {
    let last = node;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); node.connect(p); last = p; }
    last.connect(fx);
    if (wet) { const s = ctx.createGain(); s.gain.value = wet; last.connect(s); s.connect(space); }
  };
  const envelope = (at, peak, attack, length) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    return g;
  };
  const tone = (f, { at = 0, length = 0.4, peak = 0.12, attack = 0.005, to = 0, bend = 0.08, type = 'sine', pan = 0, wet = 0.3 } = {}) => {
    const t = ctx.currentTime + at, o = ctx.createOscillator(), g = envelope(t, peak, attack, length);
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + bend);
    o.connect(g); panned(g, pan, wet); o.start(t); o.stop(t + length + 0.05);
  };
  const hiss = ({ at = 0, length = 0.5, peak = 0.1, attack = 0.02, kind = 'bandpass', from = 1000, to = 0, q = 0.8, pan = 0, wet = 0.3 } = {}) => {
    const t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = envelope(t, peak, attack, length);
    s.buffer = noise; s.loop = true; f.type = kind; f.Q.value = q; f.frequency.setValueAtTime(from, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + length);
    s.connect(f); f.connect(g); panned(g, pan, wet); s.start(t, Math.random() * 2); s.stop(t + length + 0.05);
  };
  const bell = (f, o = {}) => {
    const { peak = 0.07, length = 1.8 } = o;
    tone(f, { ...o, peak, length, wet: 0.8 });
    tone(f * 2.76, { ...o, peak: peak * 0.22, length: length * 0.35, wet: 0.8 });
    tone(f * 5.4, { ...o, peak: peak * 0.08, length: length * 0.15, wet: 0.8 });
  };
  const drip = (f, { at = 0, pan = 0, peak = 0.14 } = {}) => {        // the upward "plip" of a drop in water
    tone(f * 0.62, { at, to: f * 1.5, bend: 0.07, length: 0.16, peak, pan, wet: 0.7 });
    hiss({ at, length: 0.07, peak: peak * 0.25, attack: 0.002, from: f * 4, q: 2, pan, wet: 0.5 });
  };
  const bubbles = (many, at = 0, spread = 0.6) => {
    for (let i = 0; i < many; i++) {
      const f = 260 + Math.random() * 520;
      tone(f, { at: at + Math.random() * spread, to: f * 1.9, bend: 0.06, length: 0.09, peak: 0.03 + Math.random() * 0.03, pan: Math.random() * 1.4 - 0.7 });
    }
  };

  // ------------------------------------------------------------ what happens, and what it sounds like
  // 𝄞  Five notes of D major, so nothing can ever sound wrong. The musical equivalent of beige.
  const SCALE = [587.3, 659.3, 740, 880, 987.8, 1174.7, 1318.5, 1480];   // D major, five notes: nothing can clash
  const CUES = {
    draw() {                                                             // the construction lines
      for (let i = 0; i < 9; i++) tone(SCALE[i % 8] * 2, { at: i * 0.17 + Math.random() * 0.05, length: 0.5, peak: 0.012, pan: i / 4.5 - 1, wet: 1 });
      hiss({ length: 1.9, attack: 1.0, peak: 0.014, from: 1800, to: 6000, q: 1.5, wet: 0.8 });
    },
    letter({ i = 0, x = 0 }) { drip(SCALE[i % SCALE.length], { pan: x }); },
    dot() { for (const [at, peak] of [[0, 0.11], [0.21, 0.04], [0.36, 0.018]]) bell(1174.7, { at, peak, length: 0.35 }); },
    pop({ x = 0 }) {
      tone(150, { to: 760, bend: 0.11, length: 0.24, peak: 0.26, pan: x });
      hiss({ length: 0.13, peak: 0.1, attack: 0.003, from: 2400, to: 600, pan: x });
      drip(440, { at: 0.57, pan: x, peak: 0.1 }); bubbles(5, 0.1, 0.7);
    },
    glance({ x = 0 }) { tone(1568, { length: 0.07, peak: 0.02, pan: x }); },
    rise() {                                                             // the world comes up out of the water
      hiss({ length: 2.8, attack: 1.5, peak: 0.13, kind: 'lowpass', from: 180, to: 2600, wet: 0.6 });
      hiss({ at: 0.4, length: 2.2, attack: 1.1, peak: 0.04, from: 900, to: 3800, q: 1.2, wet: 0.8 });
      for (const [f, peak] of [[73.4, 0.13], [110, 0.08], [146.8, 0.05], [293.7, 0.022]]) tone(f, { length: 3.4, attack: 1.6, peak, wet: 0.5 });
      bubbles(14, 0.2, 1.8);
    },
    land() { [587.3, 880, 1174.7, 1480].forEach((f, i) => bell(f, { at: i * 0.07, peak: 0.055, length: 2.6, pan: i / 2 - 0.75 })); },
    station({ k = 0 }) { bell(SCALE[k % SCALE.length] / 2, { peak: 0.045, length: 1.5 }); },
    become() { [740, 880, 1174.7, 1480, 1760].forEach((f, i) => bell(f, { at: i * 0.11, peak: 0.035, length: 2.2, pan: i / 2.5 - 0.8 })); },
    leap() { hiss({ length: 0.75, attack: 0.35, peak: 0.13, from: 300, to: 2800, q: 1.1 }); },
    splash() {
      tone(110, { to: 42, bend: 0.35, length: 0.6, peak: 0.34 });
      hiss({ length: 1.5, attack: 0.008, peak: 0.3, kind: 'lowpass', from: 6500, to: 220, wet: 0.7 });
      hiss({ at: 0.03, length: 0.5, attack: 0.02, peak: 0.1, from: 3200, q: 0.7 });
      bubbles(26, 0.18, 1.3);
    },
    ripple() {
      hiss({ length: 1.25, attack: 0.45, peak: 0.1, from: 420, to: 2200, q: 1.4, wet: 0.9 });
      bell(587.3, { peak: 0.035, length: 2 }); bubbles(7, 0.1, 0.8);
    },
    flip() {
      hiss({ length: 0.45, attack: 0.3, peak: 0.1, from: 500, to: 3200, q: 2.5 });
      hiss({ at: 0.36, length: 0.44, attack: 0.06, peak: 0.09, from: 3200, to: 500, q: 2.5 });
      drip(660, { at: 0.8, peak: 0.12 });
    },
    hover() { tone(2349, { length: 0.05, peak: 0.011, wet: 0.2 }); },
    tap() { drip(880, { peak: 0.07 }); },
  };

  // ------------------------------------------------------------ on: there is no switch, it is always wanted
  let on_heard = false;
  const held = () => !ctx || ctx.state !== 'running';                  // the browser is still waiting for a touch
  const set = want => {
    if (want && !ctx) { if (!build()) return; }
    on = !!want;
    if (!ctx) return;
    clearTimeout(pause);
    out.gain.cancelScheduledValues(ctx.currentTime);
    out.gain.setValueAtTime(out.gain.value, ctx.currentTime);
    out.gain.linearRampToValueAtTime(on ? 0.9 : 0, ctx.currentTime + (on ? 0.6 : 0.25));
    if (on) {
      ctx.resume().then(() => { if (!on_heard) { on_heard = true; CUES.ripple(); } }, () => { });   // say so: it can be heard now
      if (music) music.play().catch(() => { });
    } else pause = setTimeout(() => { if (music) music.pause(); ctx.suspend(); }, 320);
  };
  const cue = (name, o = {}) => {
    if (on && ctx && ctx.state === 'running' && !document.hidden) CUES[name]?.(o);
  };
  // under the water everything is muffled and far away
  const under = d => {
    if (d === depth) return;
    depth = d;
    if (!ctx) return;
    const t = ctx.currentTime;
    bedFilter.frequency.setTargetAtTime(d ? 170 : 650, t, 0.4);
    if (musicFilter) musicFilter.frequency.setTargetAtTime(d ? 950 : 18000, t, 0.5);
  };

  // the first touch of the page lets the sound out
  const open = () => { if (held()) set(true); };
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'touchend', 'click', 'keydown']) addEventListener(type, open, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!ctx || !on) return;
    if (document.hidden) { ctx.suspend(); if (music) music.pause(); }
    else { ctx.resume(); if (music) music.play().catch(() => { }); }
  });
  // every button answers: a breath when the mouse arrives, a drop when pressed
  let over = null;
  document.addEventListener('pointerover', e => {
    const b = e.pointerType === 'mouse' && e.target.closest?.('button, summary, a');
    if (b && b !== over) cue('hover');
    over = b || null;
  });
  document.addEventListener('click', e => {
    const b = e.target.closest?.('button, summary, a');
    if (b && b.id !== 'home') cue('tap');
  });
  set(true);

  // the loading screen has its own sound: a drop for each ring, booked a little ahead so a busy browser cannot hold it up
  let next = 0, beats = 0;
  const hint = document.getElementById('sound-hint');
  const early = () => {
    const c = document.body.classList;
    return !c.contains('no-gl') && (!c.contains('ready') || c.contains('intro'));
  };
  const waiting = setInterval(() => {
    if (!early()) { clearInterval(waiting); hint?.classList.remove('on'); return; }
    hint?.classList.toggle('on', held());
    if (held() || !on || document.hidden || document.body.classList.contains('ready')) return;
    if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
    for (; next < ctx.currentTime + 1.5; next += 0.5) drip(SCALE[(beats++ % 3) * 2] / 2, { at: next - ctx.currentTime, peak: 0.06 });
  }, 250);

  window.FaceOffSound = { set, cue, under, get on() { return on; }, get context() { return ctx; }, CUES };
})();
