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

  // the movements the style sheet runs: they keep their easing, but step 24 times a second
  const done = new WeakSet();
  const step = () => {
    for (const a of document.getAnimations?.() ?? []) {
      if (done.has(a) || !a.effect) continue;
      done.add(a);
      const ms = a.effect.getTiming().duration;
      if (ms > 0) a.effect.updateTiming({ easing: `steps(${Math.max(1, Math.round(ms / FRAME))}, end)` });
    }
  };
  for (const type of ['animationstart', 'transitionrun']) document.addEventListener(type, step, true);
  step();
})();
