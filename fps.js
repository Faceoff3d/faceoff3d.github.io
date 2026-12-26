/*  (•_•)  fps.js, by Gamal Sheridan. Every moving thing on the page takes 24 frames a second, like film. */
'use strict';
(() => {
  const FRAME = 1000 / 24;

  // the pictures drawn by hand (the world, the eye): draw() is called 24 times a second
  window.every24 = draw => {
    let due = 0;
    const beat = now => {
      requestAnimationFrame(beat);
      if (now < due - 2) return;
      due = now - due > FRAME ? now + FRAME : due + FRAME;
      draw(now);
    };
    requestAnimationFrame(beat);
  };

  // The movements the style sheet runs keep their own curve, and take 24 pictures a second along it.
  const NAMED = { ease: [.25, .1, .25, 1], 'ease-in': [.42, 0, 1, 1], 'ease-out': [0, 0, .58, 1], 'ease-in-out': [.42, 0, .58, 1] };
  const curve = name => {                                   // how far along the movement is, x of the way through its time
    if (name === 'linear') return x => x;
    const p = NAMED[name] || name.match(/^cubic-bezier\(([^)]+)\)$/)?.[1].split(',').map(Number);
    if (!p) return null;
    const [a, b, c, d] = p, at = (t, u, v) => 3 * u * t * (1 - t) * (1 - t) + 3 * v * t * t * (1 - t) + t * t * t;
    return x => {
      let low = 0, high = 1;
      for (let i = 0; i < 24; i++) { const mid = (low + high) / 2; if (at(mid, a, c) < x) low = mid; else high = mid; }
      return at(low, b, d);
    };
  };
  const done = new WeakSet();
  const step = () => {
    for (const a of document.getAnimations?.() ?? []) {
      if (done.has(a) || !a.effect) continue;
      done.add(a);
      const { duration, easing } = a.effect.getTiming(), along = curve(easing);
      if (!(duration > 0) || !along) continue;              // a curve we cannot read is left exactly as it was written
      const n = Math.max(1, Math.round(duration / FRAME));
      const held = Array.from({ length: n }, (_, k) => `${+along(k / n).toFixed(4)} ${+(k / n * 100).toFixed(3)}% ${+((k + 1) / n * 100).toFixed(3)}%`);
      try { a.effect.updateTiming({ easing: `linear(${held.join(', ')}, 1 100%)` }); } catch (e) { /* an older browser: left as written */ }
    }
  };
  for (const type of ['animationstart', 'transitionrun']) document.addEventListener(type, step, true);
  step();
})();
