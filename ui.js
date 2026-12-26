/*  ヽ(•‿•)ノ  ui.js: the words, buttons and the nosy eyeball. Made by Gamal Sheridan. */
/* Words, buttons, the page under the water and the eyeball in the O. Loaded before app.js. */
'use strict';
(() => {
  // (☞ﾟヮﾟ)☞  The eight steps' text lives HERE. Fixing a typo? This is your stop. Do not go spelunking in app.js.
  const STEPS = [
    ['One picture', 'Start with a picture of one face.', 'No scanner and no studio.'],
    ['One prompt', 'Paste our prompt into Gemini to ask for the other angles.', 'You do not have to write it yourself.'],
    ['Eight views', 'Front, sides, three-quarters, back, chin up and chin down.', 'A real photo always beats a generated one.'],
    ['The head fits', 'A ready-made head bends until it matches the pictures. Nudge it with pins.', 'No sculpting from a blank shape.'],
    ['The face wakes', 'Skin from your pictures, hair, eyes that look, 52 expression shapes.', 'The face arrives ready to animate.'],
    ['Body and bones', 'A basic body with a game skeleton under the same head.', 'No rigging by hand.'],
    ['Motion', 'Export to Godot or Unreal and give it something to do.', 'It moves like any game character.'],
    ['Alive', 'From a picture to someone who can look back at you.', 'Check it against the real person, and ask their permission.'],
  ];
  const shots = (window.WORLD && window.WORLD.pictures) || 8;
  if (window.WORLD && window.WORLD.game) {                  // a finished character with its own reference pictures
    STEPS[2] = ['Seven views', 'Front, chin up, turned left and right, and the back.', STEPS[2][2]];
    STEPS[5] = ['Body and bones', 'A dressed body with a game skeleton under the same head.', STEPS[5][2]];
  }
  const $ = s => document.querySelector(s);
  const el = { caption: $('#caption'), num: $('#num'), title: $('#title'), line: $('#line'), saves: $('#saves'),
    intro: $('#intro'), scrim: $('#scrim'), play: $('#play'), dots: $('#dots'), site: $('#site'), wheel: $('#wheel') };

  STEPS.forEach(([name], i) => {                            // eight marks along the bottom, one per step
    const b = document.createElement('button');
    b.className = 'dot'; b.setAttribute('aria-label', `Step ${i + 1}: ${name}`); b.title = `${i + 1}. ${name}`;
    b.addEventListener('click', () => window.FaceOffWalk.station(i));
    el.dots.appendChild(b);
  });
  const list = $('#steps');
  STEPS.forEach(([name, line, saves], i) => {
    const li = document.createElement('li');
    li.className = 'card';
    li.innerHTML = `<span class="n">${i + 1}</span><h3>${name}</h3><p>${line}</p><small>${saves}</small>`;
    if ((i === 0 || i === 2) && window.WORLD_TEX) {
      const pics = document.createElement('div');
      pics.className = 'pics';
      for (let k = 0; k < (i === 2 ? shots : 1); k++) {
        const d = document.createElement('i');
        d.style.backgroundImage = `url(${window.WORLD_TEX.views})`;
        d.style.backgroundPosition = `${(k % 4) * 100 / 3}% ${Math.floor(k / 4) * 100}%`;
        d.setAttribute('role', 'img'); d.setAttribute('aria-label', `Reference picture ${k + 1}`);
        pics.appendChild(d);
      }
      li.appendChild(pics);
    }
    const see = document.createElement('button');
    see.className = 'more'; see.textContent = 'See it on the wheel ›'; see.addEventListener('click', () => home(i));
    li.appendChild(see);
    list.appendChild(li);
  });

  const on = (id, fn) => $(id).addEventListener('click', fn);
  on('#next', () => window.FaceOffWalk.next());
  on('#prev', () => window.FaceOffWalk.back());
  on('#play', () => window.FaceOffWalk.toggle());
  on('#wheel', () => window.FaceOffWalk.wheel());
  on('#watch', () => window.FaceOffWalk.walk());
  on('#enter', () => openTab('how'));
  on('#skip', () => openTab('how'));
  on('#surface', () => home());
  document.querySelectorAll('[data-home]').forEach(x => x.addEventListener('click', () => home()));
  on('#home', () => home());
  document.querySelectorAll('[data-walk]').forEach(x => x.addEventListener('click', () => home(0)));
  document.querySelectorAll('[data-go]').forEach(x => x.addEventListener('click', () => {
    openTab(x.dataset.go);
    if (x.dataset.to) $('#' + x.dataset.to).scrollIntoView();
  }));

  // ⊂(◉‿◉)つ  Tabs. The bit after # in the address picks the tab, so the browser's Back button still works. Manners.
  // ------------------------------------------------------------ tabs, and the browser's own Back button
  const TABS = ['how', 'uses', 'install', 'research', 'creator'];
  const TITLE = document.title;
  const tabs = $('#tabs'), thumb = $('#thumb');
  let tab = null;
  const inSite = () => document.body.classList.contains('in-site');
  // old addresses still find their page: #case is on the research page, #help is at the foot of How it works
  const fromHash = () => { const h = location.hash.slice(1), name = h === 'case' ? 'research' : h === 'help' ? 'how' : h; return TABS.includes(name) ? name : null; };
  const address = hash => {
    if (location.hash === hash) return;
    try { history.pushState(null, '', hash || location.pathname + location.search); } catch (e) { /* some browsers refuse on a file */ }
  };
  const slide = () => {
    const b = tab && $('#tab-' + tab);
    if (!b) return;
    thumb.style.width = b.offsetWidth + 'px';
    thumb.style.transform = `translateX(${b.offsetLeft}px)`;
  };
  const select = name => {
    if (!TABS.includes(name)) name = 'how';
    const changed = name !== tab;
    tab = name;
    TABS.forEach(t => {
      const on = t === name, b = $('#tab-' + t);
      b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
      $('#sec-' + t).hidden = !on;
    });
    slide();
    if (changed) el.site.scrollTop = 0;
    const b = $('#tab-' + name);
    document.title = `${b.dataset.title || b.textContent} · Face-Off 3D`;
  };
  function openTab(name) {                                    // from a tab or a button, wherever we are
    if (inSite()) { select(name); address('#' + name); }
    else window.FaceOffWalk.enter(name);
  }
  tabs.addEventListener('keydown', e => {
    const way = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!way) return;
    e.preventDefault(); e.stopPropagation();
    const i = TABS.indexOf(e.target.dataset.go), next = TABS[(i + way + TABS.length) % TABS.length];
    $('#tab-' + next).focus(); openTab(next);
  });
  addEventListener('keydown', e => {
    if (!inSite() || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = '12345'.indexOf(e.key);
    if (k >= 0) openTab(TABS[k]);
  });
  addEventListener('popstate', () => {
    const t = fromHash();
    if (t) { if (inSite()) select(t); else window.FaceOffWalk.jump(t); }
    else if (inSite()) home();
  });
  addEventListener('resize', slide);
  if (document.fonts) document.fonts.ready.then(slide);
  const bar = () => document.body.style.setProperty('--bar', (el.site.offsetWidth - el.site.clientWidth) + 'px');
  addEventListener('resize', bar);

  // the eye flips backwards, and a ripple spreads from it back to the wheel
  function home(station) {
    const box = $('#eye').getBoundingClientRect();
    flip();
    window.FaceOffWalk.home({ x: box.left + box.width / 2, y: box.top + box.height / 2, station });
  }

  // the small films on the Uses page: fetched only as they come near, playing only while seen
  if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const watch = new IntersectionObserver(all => all.forEach(({ target: v, isIntersecting }) => {
      if (!isIntersecting) { v.pause(); return; }
      if (!v.src) v.src = v.dataset.src;
      v.muted = true; v.play()?.catch(() => { v.controls = true; });    // a browser that will not start it offers a button
    }), { root: el.site, rootMargin: '120px' });
    document.querySelectorAll('video[data-src]').forEach(v => watch.observe(v));
  } else document.querySelectorAll('video[data-src]').forEach(v => { v.src = v.dataset.src; v.controls = true; });

  // ------------------------------------------------------------ the pointer, anywhere on the page
  const look = { x: 0, y: 0, seen: -1e9, touch: false };
  const seen = (x, y, touch) => { look.x = x; look.y = y; look.seen = performance.now(); look.touch = touch; };
  addEventListener('pointermove', e => {
    seen(e.clientX, e.clientY, e.pointerType !== 'mouse');
  }, { passive: true, capture: true });
  addEventListener('pointerdown', e => seen(e.clientX, e.clientY, e.pointerType !== 'mouse'), { passive: true, capture: true });
  // while a finger scrolls the page, the browser stops sending pointer events: touch events carry on
  for (const type of ['touchstart', 'touchmove']) addEventListener(type, e => {
    const t = e.touches[0]; if (t) seen(t.clientX, t.clientY, true);
  }, { passive: true, capture: true });

  window.EYE_GLSL = `
      vec4 shade(vec2 p){
        float cy = cos(look.x), sy = sin(look.x), cx = cos(look.y), sx = sin(look.y);
        mat3 R = mat3(cy, 0.0, -sy,  0.0, 1.0, 0.0,  sy, 0.0, cy) * mat3(1.0, 0.0, 0.0,  0.0, cx, sx,  0.0, -sx, cx);
        float r2 = dot(p, p);
        if (r2 > 1.0) return vec4(0.0);
        vec3 globe = vec3(p, sqrt(1.0 - r2)), n = globe, view = vec3(0.0, 0.0, 1.0);
        vec3 c = R*vec3(0.0, 0.0, 0.422); float rc2 = 0.68*0.68 - dot(p - c.xy, p - c.xy);
        vec2 uv = (globe*R).xy; float irisLit = 0.0;
        if (rc2 > 0.0 && c.z + sqrt(rc2) > globe.z) {                 // the cornea: look through it at the iris
          vec3 hit = vec3(p, c.z + sqrt(rc2)); n = normalize(hit - c);
          vec3 ray = refract(-view, n, 0.73), lh = hit*R, lt = ray*R;
          vec3 at = lh + lt*((0.84 - lh.z)/lt.z);
          uv = at.xy; irisLit = 1.0 - smoothstep(0.47, 0.56, length(uv));
        }
        float deep = (globe*R).z;                                      // turned round: the white back of the ball
        if (deep < 0.3) uv = mix(uv, normalize(uv + vec2(1e-4))*max(length(uv), 0.9), smoothstep(0.3, 0.0, deep));
        float r = length(uv), edge = 0.16*pupil;
        if (r < 0.52) uv *= (r < edge ? r/pupil : mix(0.16, 0.52, (r - edge)/(0.52 - edge)))/max(r, 1e-4);
        vec3 a = pow(texture(tex, uv*0.5 + 0.5).rgb, vec3(2.2));
        vec3 L = normalize(vec3(-0.45, 0.55, 0.70));
        float wrap = clamp((dot(globe, L) + 0.35)/1.35, 0.0, 1.0);
        vec3 col = a*(vec3(0.16, 0.13, 0.20) + vec3(1.05, 0.98, 0.93)*wrap);
        // light pooling on the far side of the iris, as through a real lens
        col += a*irisLit*pow(max(dot(normalize(vec3(uv, 0.35)), vec3(0.5, -0.6, 0.6)), 0.0), 3.0)*1.3;
        col *= mix(0.42, 1.0, smoothstep(0.02, 0.62, globe.z));
        vec3 rf = reflect(-view, n);
        float box = (1.0 - smoothstep(0.10, 0.14, abs(rf.x + 0.46)))*(1.0 - smoothstep(0.12, 0.17, abs(rf.y - 0.48)));
        col += vec3(1.0, 0.97, 0.95)*box*0.85;
        col += vec3(1.0)*pow(max(dot(n, normalize(L + view)), 0.0), 420.0)*1.3;
        col += vec3(0.8, 0.85, 1.0)*pow(max(dot(n, normalize(vec3(0.5, -0.45, 0.74))), 0.0), 160.0)*0.3;
        col += vec3(0.55, 0.42, 0.70)*pow(1.0 - n.z, 3.0)*0.45;
        col = mix(col, vec3(0.45, 0.13, 0.12), smoothstep(-0.93, -0.985, deep));   // where the nerve leaves
        return vec4(pow(col, vec3(1.0/2.2)), 1.0);
      }`;

  // ◉_◉  THE EYE. It follows your pointer. It is not judging you. (It is judging your cursor a little.)
  // ------------------------------------------------------------ the eyeball in the O
  // A sphere with a clear bulging cornea over a flat iris, worked out per pixel. The surface picture comes from the
  // CC0 "Human Eye" model (see CREDITS.md). It turns toward the pointer and its pupil narrows as you come near.
  // the wordmark, from the outlines the opening's solid letters were built on: one unit of the data is 1.45em
  (() => {
    const L = window.LOGO, mark = $('#mark'), EM = 1.45, pad = 0.01;
    let low = 0, high = L.cap;
    for (const g of L.glyphs) for (const c of g.lines) for (let i = 1; i < c.length; i += 2) { low = Math.min(low, c[i]); high = Math.max(high, c[i]); }
    const x0 = -L.width / 2 - pad, x1 = L.width / 2 + pad, top = high + pad, bottom = low - pad;
    const path = L.glyphs.map(g => g.lines.filter(c => c.length > 6).map(c => {
      let d = 'M' + c[0] + ' ' + -c[1];
      for (let i = 2; i < c.length; i += 2) d += 'L' + c[i] + ' ' + -c[i + 1];
      return d + 'Z';
    }).join('')).join('');
    mark.insertAdjacentHTML('afterbegin', `<svg viewBox="${x0} ${-top} ${x1 - x0} ${top - bottom}" aria-hidden="true" style="width:${(x1 - x0) * EM}em;height:${(top - bottom) * EM}em">` +
      `<path fill="currentColor" fill-rule="evenodd" d="${path}"/><circle cx="${L.dot[0]}" cy="${-L.dot[1]}" r="${L.dot[2]}" style="fill:var(--red)"/></svg>`);
    const [ex, ez, er] = L.eye, side = er * 2 * 1.02, s = $('#eye').style;
    s.width = s.height = side * EM + 'em';
    s.left = (ex - side / 2 - x0) * EM + 'em'; s.top = (top - ez - side / 2) * EM + 'em';
    window.FaceOffMark = { x0, x1, top };
  })();

  const canvas = $('#eye'), gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false });
  let draw = null;
  const gaze = { yaw: 0, pitch: 0, pupil: 1 };      // where this eye is looking, for the opening to meet it
  if (gl) {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, `#version 300 es
      void main(){ vec2 q = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(q*2.0-1.0, 0.0, 1.0); }`));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float;
      uniform sampler2D tex; uniform vec2 look; uniform float size, pupil; out vec4 o;
      ${window.EYE_GLSL}
      void main(){
        vec4 sum = vec4(0.0);
        for (int i = 0; i < 4; i++) {
          vec2 off = vec2(float(i & 1), float(i >> 1))*0.5 - 0.25;
          sum += shade((gl_FragCoord.xy + off)/size*2.04 - 1.02);
        }
        o = sum*0.25;
      }`));
    gl.linkProgram(prog);
    const u = n => gl.getUniformLocation(prog, n);
    const loc = { look: u('look'), size: u('size'), pupil: u('pupil') };
    const tex = gl.createTexture(); let ready = false;
    const img = new Image();
    img.onload = () => {
      gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      ready = true;
    };
    img.src = window.EYE_TEX;
    let yaw = 0, pitch = 0, pupil = 1, idleX = 0, idleY = 0, wander = 0;
    draw = (now, dt) => {
      if (!ready) return;
      const box = canvas.getBoundingClientRect(), side = Math.round(box.width * Math.min(devicePixelRatio || 1, 2));
      if (!side) return;
      if (canvas.width !== side) { canvas.width = canvas.height = side; }
      let tx = idleX, ty = idleY, near = 0;
      // it watches the pointer wherever it is; a lifted finger is remembered for a few seconds
      if (now - look.seen < (look.touch ? 4000 : 1e9)) {
        const dx = look.x - (box.left + box.width / 2), dy = look.y - (box.top + box.height / 2);
        const d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 260);
        tx = dx / d * k * 0.56; ty = dy / d * k * 0.46; near = 1 - Math.min(1, d / 420);
      } else if (now > wander) { wander = now + 900 + Math.random() * 2600; idleX = (Math.random() - 0.5) * 0.5; idleY = (Math.random() - 0.5) * 0.3; }
      const ease = 1 - Math.pow(0.84, dt * 60);
      yaw += (tx - yaw) * ease; pitch += (ty - pitch) * ease; pupil += (1.18 - near * 0.42 - pupil) * ease * 0.3;
      gaze.yaw = yaw; gaze.pitch = pitch; gaze.pupil = pupil;
      let over = 0;                                           // one full turn backwards: up, over and round
      if (turned !== null) {
        const u = Math.min(1, (now - turned) / 800);
        over = 2 * Math.PI * (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
        if (u >= 1) { turned = null; over = 0; }
      }
      gl.viewport(0, 0, side, side); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform2f(loc.look, yaw, pitch - over); gl.uniform1f(loc.size, side); gl.uniform1f(loc.pupil, pupil);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  } else {                                                    // no WebGL 2: a flat eye that still follows
    const g = canvas.getContext('2d');
    draw = now => {
      const side = canvas.width, box = canvas.getBoundingClientRect(), m = side / 2;
      const dx = now - look.seen < 1e9 ? look.x - (box.left + box.width / 2) : 0, dy = now - look.seen < 1e9 ? look.y - (box.top + box.height / 2) : 0;
      const d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 260) * m * 0.34;
      const disc = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
      g.clearRect(0, 0, side, side);
      disc(m, m, m, '#f3eef0'); disc(m + dx / d * k, m + dy / d * k, m * 0.48, '#4f8f8a');
      disc(m + dx / d * k, m + dy / d * k, m * 0.2, '#120c14'); disc(m + dx / d * k - m * 0.14, m + dy / d * k - m * 0.16, m * 0.09, '#fff');
    };
  }
  let turned = null, before = performance.now();
  function flip() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    turned = performance.now(); window.FaceOffSound?.cue('flip');
    canvas.classList.remove('flip'); void canvas.offsetWidth; canvas.classList.add('flip');
  }
  window.every24(now => {
    const dt = Math.min(0.05, Math.max(0, (now - before) / 1000)); before = now;
    draw(now, dt);
  });
  // for checks
  window.FaceOffEye = { flip, draw: (now = performance.now()) => draw(now, 0.05), look, gaze };


  // ------------------------------------------------------------ what the walk tells the page
  let shown = -2;
  const unwipe = () => {
    if (!el.site.classList.contains('wiping')) return;
    el.site.style.transition = 'none';                        // it is already uncovered: no second fade
    el.site.classList.remove('wiping');
    el.site.style.webkitMaskImage = el.site.style.maskImage = '';
    void el.site.offsetWidth; el.site.style.transition = '';
  };
  window.FaceOffUI = {
    tabs: TABS,
    hash: fromHash,
    goHome: () => home(),
    // the walk says the page under the water is showing, or is gone (wipe: it stays up while the ripple eats it)
    site(open, section, wipe) {
      const was = inSite();
      document.body.classList.toggle('in-site', open);
      delete el.site.dataset.into; document.body.classList.remove('arriving');
      el.site.setAttribute('aria-hidden', String(!open));
      el.site.inert = !open;
      if (open) {
        unwipe();
        document.body.classList.remove('diving', 'intro');
        tab = null; select(section); address('#' + tab); bar(); slide();
        return;
      }
      el.site.classList.toggle('wiping', !!(wipe && was));
      if (was) { document.title = TITLE; TABS.forEach(t => { $('#tab-' + t).setAttribute('aria-selected', 'false'); $('#tab-' + t).tabIndex = 0; }); if (fromHash()) address(''); }
    },
    // the page is uncovered inside the ripple on the way in, and eaten by it on the way out
    wipe(x, y, r) {
      if (!el.site.classList.contains('wiping')) return;
      const into = document.body.classList.contains('arriving') || el.site.dataset.into;
      const m = into ? `radial-gradient(circle at ${x}px ${y}px, #000 ${r - 44}px, transparent ${r + 4}px)`
        : `radial-gradient(circle at ${x}px ${y}px, transparent ${Math.max(0, r - 26)}px, #000 ${r + 26}px)`;
      el.site.style.webkitMaskImage = el.site.style.maskImage = m;
      if (into && r > y) document.body.classList.remove('arriving');     // the ripple has passed the bar
    },
    wipeStart(into, x, y) {
      document.body.classList.add('wiping');
      if (!into) return;
      el.site.dataset.into = '1'; el.site.classList.add('wiping'); document.body.classList.add('arriving');
      this.wipe(x, y, 0);
    },
    wipeEnd() { unwipe(); delete el.site.dataset.into; document.body.classList.remove('wiping', 'arriving'); },
    // everything is ready: let the ripple finish the ring it is on, then hand over to the water
    loaded(go) {
      const ring = $('#loading i')?.getAnimations?.()[0], beat = 1500;
      const t = ring ? Number(ring.currentTime) || 0 : beat;
      setTimeout(go, ring ? Math.max(beat, Math.ceil(t / (beat / 3)) * (beat / 3)) - t : 0);
    },
    trouble(html) { const b = $('#banner'); b.innerHTML = html; b.hidden = false; },
    update(s) {
      const quiet = s.mode !== 'walk';
      const diving = s.mode === 'diving' || s.mode === 'leaving';
      if (diving !== document.body.classList.contains('diving')) {
        document.body.classList.toggle('diving', diving);
      }
      const i = quiet ? -1 : s.station;
      if (i !== shown) {
        shown = i;
        el.caption.classList.toggle('on', i >= 0);
        if (i >= 0) { el.caption.classList.remove('say'); void el.caption.offsetWidth; el.caption.classList.add('say'); }
        if (i >= 0) {
          el.num.textContent = `${i + 1} of 8`; el.title.textContent = STEPS[i][0];
          el.line.textContent = STEPS[i][1]; el.saves.textContent = STEPS[i][2];
        }
        [...el.dots.children].forEach((d, k) => { d.classList.toggle('now', k === i); d.toggleAttribute('aria-current', k === i); });
      }
      el.intro.classList.toggle('on', !!s.intro);
      document.body.classList.toggle('at-intro', !!s.intro);
      document.body.classList.toggle('at-home', !!s.home);
      el.scrim.classList.toggle('on', i >= 0 || !!s.intro);
      const play = s.playing ? 'Pause' : 'Play';
      if (el.play.textContent !== play) el.play.textContent = play;
    },
  };
  el.site.inert = true;

  // tell a visitor early if their machine cannot run Face-Off 3D itself
  const ua = navigator.userAgent;
  const device = /iPhone/.test(ua) ? 'an iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'an iPad'
    : /Android/.test(ua) ? 'an Android device' : /Macintosh/.test(ua) ? 'a Mac' : /Linux/.test(ua) ? 'a Linux computer' : null;
  if (device) {
    $('#device').hidden = false;
    $('#device').textContent = `You are on ${device}. Face-Off 3D runs only on Windows computers. You can read about it here and install it later on a PC.`;
  }
  setTimeout(() => { if (!document.body.classList.contains('ready') && !document.body.classList.contains('no-gl')) $('#slow').hidden = false; }, 15000);
})();
