/*  ( •_•)    app.js, by Gamal Sheridan.
    ( •_•)>⌐■-■
    (⌐■_■)    This file draws the whole 3D world by hand. No libraries. On purpose. Send snacks. */
/* Face-Off: the construction wheel. WebGL2, no libraries. The camera walk and every shape come from Blender
   (blender/world.blend through blender/export_web.py). World axes are Blender's: Z is up, water is z = 0. */
'use strict';
(() => {
  const W = window.WORLD, TEX = window.WORLD_TEX;
  const canvas = document.getElementById('scene');
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl || !window.WORLD) {                          // no 3D walk here: show the page, say why, keep every tab working
    const ui = window.FaceOffUI;
    const show = tab => ui.site(true, tab);
    document.body.classList.add('no-gl'); document.body.classList.remove('intro');
    window.FaceOffWalk = { enter: show, jump: show, home: () => show('how'), skip() {}, walk() {}, station() {}, next() {}, back() {}, toggle() {}, wheel() {}, surface: () => show('how') };
    show(ui.hash() || 'how');
    ui.trouble(!gl ? 'The 3D walk needs WebGL 2, and this browser has it switched off or does not support it. Turn on hardware acceleration in the browser settings, or try an up-to-date Chrome, Edge, Firefox or Safari. Everything else is here.'
      : 'The 3D walk did not download. Check your connection and <button class="more" onclick="location.reload()">reload the page</button>');
    return;
  }
  const floatSim = !!gl.getExtension('EXT_color_buffer_float');
  const reduced = false;        // the introduction and its transitions play the same for everyone, "reduce motion" or not

  // (っ˘ڡ˘ς)  The 3D shapes arrive as one enormous string of gibberish (base64). We chew it back into numbers here.
  // ------------------------------------------------------------ data
  const bin = Uint8Array.from(atob(window.WORLD_BIN), c => c.charCodeAt(0)).buffer;
  window.WORLD_BIN = null;
  const view = (T, d) => new T(bin, d[0], d[1]);
  const buf = (data, target = gl.ARRAY_BUFFER) => {
    const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b;
  };

  // (✧ω✧)  Shaders: tiny programs that run on your graphics card, once per corner and once per pixel. Millions of tiny painters, zero unions.
  // ------------------------------------------------------------ shaders
  const compile = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, '#version 300 es\nprecision highp float;\n' + src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src);
      gl.attachShader(p, s);
    }
    ['p', 'n', 'c', 't', 'm0', 'm1', 'm2', 'p2', 'n2'].forEach((a, i) => gl.bindAttribLocation(p, i, a));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const name = gl.getActiveUniform(p, i).name.replace('[0]', '');
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  };

  const SINK = `
    uniform float grow;
    float sink(vec2 q){ float d = length(q), b = 9.0 + d*0.12; return (13.0 + d*0.4)*(1.0 - smoothstep(d - b, d + b, grow)); }
    `;

  const TRI = `
    float tri(sampler2D s, vec3 q, vec3 n){
      vec3 w = pow(abs(normalize(n)), vec3(4.0)); w /= w.x + w.y + w.z;
      return dot(texture(s, q.yz).rgb*w.x + texture(s, q.xz).rgb*w.y + texture(s, q.xy).rgb*w.z, vec3(0.2126, 0.7152, 0.0722));
    }`;

  const COMMON = `
    const vec3 SUN = normalize(vec3(-0.544, -0.696, 0.469));
    vec3 toLin(vec3 c){ return pow(c, vec3(2.2)); }
    vec3 toSrgb(vec3 c){ return pow(max(c, 0.0), vec3(1.0/2.2)); }
    vec3 skyColour(vec3 d){
      float z = clamp(d.z, 0.0, 1.0);
      vec3 c = vec3(0.965,0.804,0.741);
      c = mix(c, vec3(0.933,0.753,0.812), smoothstep(0.0, 0.10, z));
      c = mix(c, vec3(0.765,0.706,0.867), smoothstep(0.10, 0.28, z));
      c = mix(c, vec3(0.557,0.627,0.824), smoothstep(0.28, 0.62, z));
      c = mix(c, vec3(0.447,0.525,0.741), smoothstep(0.62, 1.0, z));
      return c * 0.985;
    }
    vec3 haze(vec3 col, vec3 wp, vec3 eye){
      vec3 d = wp - eye; float l = length(d);
      float f = 1.0 - exp(-max(l - 26.0, 0.0) * 0.0042);
      return mix(col, vec3(0.90,0.74,0.80), f * 0.8);
    }
    float hash(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
    float vnoise(vec3 x){
      vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
      return mix(mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x), mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
                 mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x), mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z);
    }`;

  const staticP = compile(SINK + `
    in vec3 p; in vec4 n; in vec4 c; in vec2 t; uniform mat4 vp;
    out vec3 wp; out vec4 col; out vec2 uv; out vec3 nn;
    void main(){ wp = p; wp.z -= sink(p.xy); col = c; uv = t; nn = n.xyz; gl_Position = vp*vec4(wp,1.0); }`, COMMON + TRI + `
    in vec3 wp; in vec4 col; in vec2 uv; in vec3 nn; uniform sampler2D lm, plaster, stone; uniform vec2 means;
    uniform vec3 eye; uniform float clipZ; out vec4 o;
    void main(){
      if (wp.z < clipZ) discard;
      vec3 e = texture(lm, uv).rgb; vec3 light = e*e*4.0;
      float kind = floor(col.a*255.0 + 0.5), detail = 1.0;
      if (kind == 1.0) detail = mix(1.0, pow(tri(plaster, wp/2.4, nn)/means.x, 2.2), 0.62);
      if (kind == 2.0) detail = mix(1.0, pow(tri(stone, wp/1.7, nn)/means.y, 2.2), 0.72);
      vec3 c = toSrgb(toLin(col.rgb)*clamp(detail, 0.25, 1.9)*light);
      c *= 1.0 - 0.16*(1.0 - smoothstep(0.0, 0.14, wp.z))*step(-0.02, wp.z);
      o = vec4(haze(c, wp, eye), 1.0);
    }`);

  const farP = compile(SINK + `
    in vec3 p; in vec4 n; in vec4 c; uniform mat4 vp; out vec3 wp; out vec3 col; out vec3 nn;
    void main(){ wp = p; wp.z -= sink(p.xy); col = c.rgb; nn = n.xyz; gl_Position = vp*vec4(wp,1.0); }`, COMMON + TRI + `
    in vec3 wp; in vec3 col; in vec3 nn; uniform sampler2D ground; uniform float meanG, clipZ; uniform vec3 eye; out vec4 o;
    void main(){
      if (wp.z < clipZ) discard;
      vec3 N = normalize(nn);
      float d = max(dot(N, SUN), 0.0);
      vec3 sky = mix(toLin(vec3(0.72,0.56,0.66)), toLin(vec3(0.70,0.72,0.92)), N.z*0.5+0.5);
      float wide = step(62.0, length(wp.xy));
      float detail = mix(1.0, pow(tri(ground, wp/mix(2.2, 11.0, wide), N)/meanG, 2.2), 0.7);
      vec3 a = toLin(col)*clamp(detail, 0.3, 1.8);
      vec3 c = toSrgb(a*(toLin(vec3(1.0,0.88,0.76))*d*1.05 + sky*0.95));
      o = vec4(haze(c, wp, eye), 1.0);
    }`);

  const rockP = compile(SINK + `
    in vec3 p; in vec4 n; in vec2 t; uniform mat4 vp, model; out vec3 wp; out vec3 nn; out vec2 uv;
    void main(){ vec4 w = model*vec4(p,1.0); w.z -= sink(w.xy); wp = w.xyz; nn = mat3(model)*n.xyz; uv = t; gl_Position = vp*w; }`, COMMON + `
    in vec3 wp; in vec3 nn; in vec2 uv; uniform sampler2D tex; uniform vec3 eye; uniform float clipZ; out vec4 o;
    void main(){
      if (wp.z < clipZ) discard;
      vec3 N = normalize(nn);
      vec3 sky = mix(toLin(vec3(0.66,0.50,0.62)), toLin(vec3(0.74,0.74,0.92)), N.z*0.5+0.5);
      vec3 c = toLin(texture(tex, uv).rgb)*(toLin(vec3(1.0,0.88,0.76))*max(dot(N,SUN),0.0)*1.1 + sky*0.9);
      c *= mix(0.6, 1.0, smoothstep(0.0, 0.2, wp.z));
      o = vec4(haze(toSrgb(c), wp, eye), 1.0);
    }`);

  // every tree is a photograph of the full model from one of eight sides, stood up facing the viewer
  const treeP = compile(SINK + `
    in vec4 p; in float n; uniform mat4 vp; uniform vec3 eye; uniform float time;
    uniform vec2 shape[4];
    out vec3 wp; out vec2 q; flat out float kind; flat out float side;
    void main(){
      vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
      vec2 to = normalize(eye.xy - p.xy);
      kind = n; side = atan(to.y, to.x)/6.2831853*8.0;
      float frame = shape[int(n)].x*p.w;
      vec3 w = vec3(p.xy + vec2(-to.y, to.x)*(corner.x - 0.5)*frame, p.z + shape[int(n)].y*p.w + corner.y*frame);
      w.xy += vec2(sin(time*0.9 + p.x*0.35), cos(time*0.7 + p.y*0.3))*0.012*p.w*corner.y*corner.y;
      w.z -= sink(p.xy);
      wp = w; q = corner; gl_Position = vp*vec4(w,1.0);
    }`, COMMON + `
    in vec3 wp; in vec2 q; flat in float kind; flat in float side; uniform sampler2D tex; uniform vec3 eye; uniform float clipZ; out vec4 o;
    vec4 shot(float col){ return texture(tex, vec2((mod(col, 8.0) + clamp(q.x, 0.004, 0.996))/8.0, (3.0 - kind + clamp(q.y, 0.004, 0.996))/4.0)); }
    void main(){
      if (wp.z < clipZ) discard;
      float a = floor(side);
      vec4 s = mix(shot(a), shot(a + 1.0), smoothstep(0.3, 0.7, side - a));
      if (s.a < 0.3) discard;
      o = vec4(haze(s.rgb/s.a, wp, eye), smoothstep(0.25, 0.7, s.a));
    }`);

  const sprayP = compile(`
    in vec4 p; uniform mat4 vp; uniform vec3 hit; uniform float since, size; out float a;
    void main(){
      float t = max(since - p.w*0.18, 0.0), ang = p.x*6.2831, out_v = 0.25 + p.y*1.5, up = 1.4 + p.z*3.4;
      vec3 w = hit + vec3(cos(ang)*out_v*t, sin(ang)*out_v*t, up*t - 4.9*t*t);
      a = step(0.0, w.z)*step(0.001, t)*(1.0 - smoothstep(0.5, 1.2, since));
      gl_Position = vp*vec4(w,1.0); gl_PointSize = size*(0.35 + p.y)/max(gl_Position.w, 0.5);
    }`, `
    in float a; out vec4 o;
    void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5 || a <= 0.0) discard; o = vec4(1.0, 0.95, 0.96, a*(1.0 - smoothstep(0.2, 0.5, d))*0.85); }`);

  const glowP = compile(SINK + `
    in vec3 p; in vec4 c; uniform mat4 vp; out vec3 wp; void main(){ wp = p; wp.z -= sink(p.xy); gl_Position = vp*vec4(wp,1.0); }`, `
    in vec3 wp; uniform float time; uniform float clipZ; out vec4 o;
    void main(){ if (wp.z < clipZ) discard; o = vec4(vec3(1.0,0.89,0.66)*(0.93 + 0.12*sin(time*2.4 + wp.z*7.0)), 1.0); }`);

  const labelP = compile(SINK + `
    in vec3 p; in vec4 c; in vec3 m0; uniform mat4 vp; uniform float larger; out vec3 col; out vec3 wp;
    void main(){ wp = m0 + (p - m0)*larger; wp.z -= sink(wp.xy); col = c.rgb; gl_Position = vp*vec4(wp,1.0); }`, `
    in vec3 col; in vec3 wp; uniform float clipZ; out vec4 o;
    void main(){ if (wp.z < clipZ) discard; o = vec4(col*0.99, 1.0); }`);

  const lineP = compile(SINK + `
    in vec3 p; uniform mat4 vp; void main(){ gl_Position = vp*vec4(p.xy, p.z - sink(p.xy), 1.0); }`, `
    uniform vec4 colour; out vec4 o; void main(){ o = colour; }`);

  const flatP = compile(SINK + `
    in vec3 p; in vec4 n; in vec4 c; uniform mat4 vp; out vec3 wp; out vec3 nn; out vec3 col;
    void main(){ wp = p; wp.z -= sink(p.xy); nn = n.xyz; col = c.rgb; gl_Position = vp*vec4(wp,1.0); }`, COMMON + `
    in vec3 wp; in vec3 nn; in vec3 col; uniform vec3 eye; uniform float clipZ; out vec4 o;
    void main(){
      if (wp.z < clipZ) discard;
      vec3 N = normalize(nn), V = normalize(eye - wp);
      vec3 a = toLin(col);
      vec3 c = a*(max(dot(N,SUN),0.0)*0.9 + 0.55) + vec3(0.35,0.3,0.55)*pow(1.0-abs(dot(N,V)),3.0);
      o = vec4(haze(toSrgb(c), wp, eye), 1.0);
    }`);

  const pearlP = compile(SINK + `
    in vec3 p; in vec4 n; uniform mat4 vp; uniform vec3 at; out vec3 wp; out vec3 nn;
    void main(){ wp = p + at; wp.z -= sink(wp.xy); nn = n.xyz; gl_Position = vp*vec4(wp,1.0); }`, COMMON + `
    in vec3 wp; in vec3 nn; uniform vec3 eye; uniform float time; uniform float clipZ; out vec4 o;
    void main(){
      if (wp.z < clipZ) discard;
      vec3 N = normalize(nn), V = normalize(eye - wp), R = reflect(-V, N);
      float f = 1.0 - max(dot(N,V), 0.0);
      vec3 film = 0.5 + 0.5*cos(6.2831*(f*1.3 + vec3(0.0, 0.33, 0.67)) + time*0.25);
      vec3 env = R.z > 0.0 ? skyColour(R) : mix(vec3(0.66,0.54,0.68), skyColour(vec3(R.xy,-R.z)), 0.4);
      vec3 c = mix(env, film, 0.22 + 0.35*f) + vec3(1.0)*pow(max(dot(R, SUN), 0.0), 60.0);
      o = vec4(c, 1.0);
    }`);

  // statues, busts and poppies: one lit surface, a picture for the stone and painted colour for the flowers
  const decorP = compile(SINK + `
    in vec3 p; in vec4 n; in vec4 c; in vec2 t; uniform mat4 vp, model; uniform float time; out vec3 wp; out vec3 nn; out vec4 col; out vec2 uv;
    void main(){
      vec4 w = model*vec4(p,1.0);
      if (c.a < 0.6) w.xy += vec2(sin(time*1.1 + w.x*0.9 + w.y*0.6), cos(time*0.8 + w.y*1.1))*0.035*p.z*p.z;   // the breeze
      w.z -= sink(model[3].xy); wp = w.xyz; nn = mat3(model)*n.xyz; col = c; uv = t; gl_Position = vp*w;
    }`, COMMON + `
    in vec3 wp; in vec3 nn; in vec4 col; in vec2 uv; uniform sampler2D tex; uniform vec3 eye; uniform float clipZ; out vec4 o;
    void main(){
      if (wp.z < clipZ) discard;
      vec3 N = normalize(nn), V = normalize(eye - wp);
      if (!gl_FrontFacing && col.a < 0.6) N = -N;                       // a petal or a leaf seen from behind
      bool painted = col.a < 0.6;
      vec3 a = painted ? toLin(col.rgb) : toLin(pow(texture(tex, uv).rgb, vec3(0.82)))*mix(0.4, 1.05, col.r);
      vec3 sky = mix(toLin(vec3(0.66,0.50,0.62)), toLin(vec3(0.74,0.74,0.92)), N.z*0.5+0.5);
      float sun = max(dot(N, SUN), 0.0);
      vec3 c = a*(toLin(vec3(1.0,0.88,0.76))*sun*1.25 + sky*(painted ? 1.15 : 0.95));
      if (painted) c += a*toLin(vec3(1.0,0.75,0.6))*max(dot(-V, SUN), 0.0)*0.5;           // light through the petals
      else {                                                             // polished stone catches the sky
        vec3 R = reflect(-V, N);
        float f = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
        c += toLin(R.z > 0.0 ? skyColour(R) : vec3(0.6,0.48,0.64))*(0.05 + 0.42*f)*col.r + vec3(1.0,0.86,0.74)*pow(max(dot(R, SUN), 0.0), 40.0)*0.3;
        c += toLin(vec3(1.0,0.66,0.66))*pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.5)*0.16*col.r;
      }
      c *= mix(0.65, 1.0, smoothstep(0.0, 0.16, wp.z));
      o = vec4(haze(toSrgb(c), wp, eye), 1.0);
    }`);

  // porcelain masks of the face, adrift over the water
  const maskP = compile(SINK + `
    in vec3 p; in vec4 n; uniform mat4 vp, model; out vec3 wp; out vec3 nn; out vec3 local;
    void main(){ vec4 w = model*vec4(p,1.0); w.z -= sink(model[3].xy); wp = w.xyz; nn = mat3(model)*n.xyz; local = p; gl_Position = vp*w; }`, COMMON + `
    in vec3 wp; in vec3 nn; in vec3 local; uniform vec3 eye; uniform float clipZ, time, edge; out vec4 o;
    void main(){
      if (wp.z < clipZ) discard;
      vec3 N = normalize(nn), V = normalize(eye - wp);
      bool inside = !gl_FrontFacing;
      if (dot(N, V) < 0.0) N = -N;
      vec3 R = reflect(-V, N);
      float f = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0), sun = dot(N, SUN)*0.5 + 0.5;
      vec3 c = mix(vec3(0.62,0.52,0.70), vec3(1.0,0.95,0.92), sun*sun);
      if (inside) c = mix(vec3(0.34,0.22,0.36), vec3(0.62,0.42,0.50), sun);
      c += (0.5 + 0.5*cos(6.2831*(f*1.1 + local.z*0.6 + vec3(0.0,0.33,0.67)) + time*0.3))*f*0.16;
      c += vec3(1.0,0.92,0.85)*pow(max(dot(R, SUN), 0.0), 50.0)*0.5;
      // a gilt rim where the mask was cut from the head
      c = mix(c, vec3(0.86,0.67,0.38)*(0.7 + 0.6*sun), smoothstep(edge - 0.045, edge - 0.008, local.y));
      o = vec4(haze(c, wp, eye), 1.0);
    }`);

  // poppy petals: half ride the air, half lie on the water
  const petalP = compile(SINK + `
    in vec4 s; uniform mat4 vp; uniform float time; out vec3 wp; out vec2 q; flat out float tone;
    void main(){
      vec2 k = vec2(gl_VertexID & 1, gl_VertexID >> 1)*2.0 - 1.0; q = k; tone = fract(s.w*7.31);
      bool afloat = gl_InstanceID % 2 == 0;
      float a = s.x*6.2831, r = 5.0 + 21.0*sqrt(s.y);
      vec2 at = vec2(cos(a), sin(a))*r + vec2(sin(time*0.11 + s.w*40.0), cos(time*0.09 + s.z*40.0))*(afloat ? 0.5 : 1.4);
      float z = afloat ? 0.012 : mod(s.z*9.0 - time*(0.12 + 0.16*s.w), 9.0) + 0.05;
      float turn = s.w*20.0 + time*(afloat ? 0.08 : 0.9)*(s.z - 0.5)*2.0, tip = afloat ? 0.0 : time*(0.7 + s.z) + s.x*30.0;
      vec3 u = vec3(cos(turn), sin(turn), 0.0), v = vec3(-sin(turn)*cos(tip), cos(turn)*cos(tip), sin(tip));
      float size = 0.075 + 0.055*s.w;
      vec3 w = vec3(at, z) + (u*k.x + v*k.y*0.8)*size;
      if (!afloat) w.z += 0.02*k.x*k.x;
      w.z -= sink(at); wp = w; gl_Position = vp*vec4(w, 1.0);
    }`, COMMON + `
    in vec3 wp; in vec2 q; flat in float tone; uniform vec3 eye; uniform float clipZ; out vec4 o;
    void main(){
      if (wp.z < clipZ) discard;
      float edge = q.x*q.x + pow(q.y*(1.05 - 0.35*q.x), 2.0);
      if (edge > 1.0) discard;
      vec3 c = mix(vec3(0.80,0.11,0.16), vec3(0.98,0.38,0.22), tone)*mix(0.5, 1.12, smoothstep(-1.0, 0.7, q.x));
      o = vec4(haze(c, wp, eye), 1.0);
    }`);

  const picP = compile(SINK + `
    in vec3 p; in vec2 t; uniform mat4 vp; out vec3 wp; out vec2 uv;
    void main(){ wp = p; wp.z -= sink(p.xy); uv = t; gl_Position = vp*vec4(wp,1.0); }`, `
    in vec3 wp; in vec2 uv; uniform sampler2D tex; uniform float clipZ; out vec4 o;
    void main(){ if (wp.z < clipZ) discard; o = vec4(texture(tex, uv).rgb, 1.0); }`);

  const headP = compile(SINK + `
    in vec3 p; in vec4 n; in vec4 c; in vec2 t; in vec3 m0; in vec3 m1; in vec3 m2;
    uniform mat4 vp, model; uniform mat3 eyeRot; uniform vec3 eyeC; uniform vec3 morph, pivot; uniform float headGrow; uniform int isEye;
    out vec3 wp; out vec3 nn; out vec2 uv; out vec3 local; out float shut;
    void main(){
      shut = morph.x*smoothstep(0.0008, 0.007, -m0.z);                 // the upper lid, while it is down
      vec3 q = p + m0*morph.x + m1*morph.y + m2*morph.z; vec3 nr = n.xyz; local = p;
      if (isEye == 1) { q = eyeRot*(q - eyeC) + eyeC; nr = eyeRot*nr; }
      // a head on a full figure is bigger above the neck (grow_head in build_world.py)
      q = pivot + (q - pivot)*(1.0 + (headGrow - 1.0)*smoothstep(0.035, 0.095, p.z - 0.5*max(0.0, abs(p.x) - 0.06)));
      vec4 w = model*vec4(q,1.0); w.z -= sink(w.xy); wp = w.xyz; nn = mat3(model)*nr; uv = t; gl_Position = vp*w;
    }`, COMMON + `
    in vec3 wp; in vec3 nn; in vec2 uv; in vec3 local; in float shut;
    uniform sampler2D tex; uniform int kind, trim; uniform vec3 eye, flatCol, eyeC, hairTint; uniform float clipZ;
    out vec4 o;
    void main(){
      if (wp.z < clipZ) discard;
      if (kind == 0 && trim == 1 && local.z < 0.021 + 0.09*local.x*local.x) discard;   // a clean edge across the shoulders
      vec3 N = normalize(nn), V = normalize(eye - wp);
      if (dot(N,V) < 0.0 && kind == 3) N = -N;
      vec3 a; float alpha = 1.0;
      if (kind == 1) {
        vec3 d = normalize(local - eyeC); float f = -d.y;
        a = toLin(vec3(0.91,0.87,0.85));
        float ang = atan(d.x, d.z);
        vec3 iris = mix(toLin(vec3(0.42,0.24,0.11)), toLin(vec3(0.16,0.08,0.04)), smoothstep(0.90,0.955,f));
        iris *= 0.75 + 0.5*vnoise(vec3(ang*14.0, f*40.0, 0.0));
        a = mix(a, iris, smoothstep(0.855,0.872,f));
        a = mix(a, toLin(vec3(0.20,0.11,0.07)), smoothstep(0.850,0.862,f)*(1.0-smoothstep(0.868,0.885,f)));
        a = mix(a, vec3(0.004), smoothstep(0.972,0.980,f));
      } else if (kind == 4) { a = toLin(flatCol); }
      else {
        vec4 s = texture(tex, uv); a = toLin(s.rgb);
        if (kind == 8 && s.a < 0.99) { alpha = smoothstep(0.1, 0.65, s.a); if (alpha < 0.05) discard; }
        if (kind == 2) { alpha = s.a*0.82; if (alpha < 0.02) discard; a *= 0.5; }
        if (kind == 3) { alpha = smoothstep(0.1, 0.65, s.a); if (alpha < 0.05) discard; a *= hairTint; }
      }
      // the lid's pictures were taken open, so shut it would show as a dark, streaked band
      if (kind == 0 && shut > 0.0) a = mix(a, toLin(texture(tex, uv, 3.5).rgb), shut*0.6)*(vec3(1.0) + shut*vec3(0.6,0.52,0.46));
      float ndl = dot(N, SUN);
      vec3 sunLight = toLin(vec3(1.0,0.88,0.76))*0.82;
      vec3 sky = mix(toLin(vec3(0.74,0.58,0.66)), toLin(vec3(0.74,0.74,0.92)), N.z*0.5+0.5);
      vec3 wrap = clamp((vec3(ndl) + vec3(0.45,0.28,0.2))/1.4, 0.0, 1.0);
      vec3 c = a*(sunLight*(kind == 0 ? wrap : vec3(max(ndl,0.0))) + sky*0.82);
      c += vec3(0.40,0.34,0.62)*pow(1.0 - max(dot(N,V),0.0), 3.5)*0.16*float(kind == 0);
      vec3 H = normalize(SUN + V);
      if (kind == 0) c += vec3(1.0,0.92,0.86)*pow(max(dot(N,H),0.0), 38.0)*0.06;
      if (kind == 1 || kind == 5) c += vec3(1.2)*pow(max(dot(N, normalize(V + vec3(-0.25,-0.3,0.5))),0.0), 260.0);
      o = vec4(haze(toSrgb(c), wp, eye), alpha);
    }`);

  const bodyP = compile(SINK + `
    in vec4 p; in vec4 n; in vec4 c; in vec2 t; in vec4 p2; in vec4 n2;
    uniform mat4 vp, model; uniform float mixAB; uniform vec3 lo, hi, lo2, hi2;
    out vec3 wp; out vec3 nn; out vec4 col; out vec2 uv;
    void main(){
      vec3 q = mix(mix(lo, hi, p.xyz*0.5 + 0.5), mix(lo2, hi2, p2.xyz*0.5 + 0.5), mixAB);
      vec4 w = model*vec4(q,1.0); w.z -= sink(w.xy); wp = w.xyz; nn = mat3(model)*mix(n.xyz, n2.xyz, mixAB); col = c; uv = t; gl_Position = vp*w;
    }`, COMMON + `
    in vec3 wp; in vec3 nn; in vec4 col; in vec2 uv; uniform sampler2D tex; uniform vec3 eye; uniform float clipZ, ghost, plain;
    out vec4 o;
    void main(){
      if (wp.z < clipZ) discard;
      vec3 N = normalize(nn), V = normalize(eye - wp);
      vec3 a = mix(toLin(col.rgb)*(0.9 + 0.2*vnoise(wp*90.0)), toLin(texture(tex, uv).rgb), smoothstep(0.44, 0.56, col.a));
      float ndl = max(dot(N,SUN),0.0);
      vec3 sky = mix(toLin(vec3(0.74,0.58,0.66)), toLin(vec3(0.74,0.74,0.92)), N.z*0.5+0.5);
      vec3 c = a*(toLin(vec3(1.0,0.88,0.76))*ndl + sky*0.82) + vec3(0.42,0.34,0.66)*pow(1.0-max(dot(N,V),0.0),3.0)*mix(0.07, 0.28, smoothstep(0.3, 0.6, col.a)*max(col.r, plain));
      o = vec4(haze(toSrgb(c), wp, eye), 1.0);
    }`);

  const quadVS = `out vec2 uv; void main(){ vec2 q = vec2((gl_VertexID<<1)&2, gl_VertexID&2); uv = q; gl_Position = vec4(q*2.0-1.0, DEPTH, 1.0); }`;

  const flat2d = quadVS.replace('DEPTH', '0.0');

  const skyP = compile(quadVS.replace('DEPTH', '1.0'), COMMON + `
    in vec2 uv; uniform mat4 ivp; uniform vec3 eye; out vec4 o;
    void main(){
      vec4 f = ivp*vec4(uv*2.0-1.0, 1.0, 1.0); vec3 d = normalize(f.xyz/f.w - eye);
      vec3 c = skyColour(d);
      vec2 q = d.xy/(abs(d.z)+0.18);
      float cl = vnoise(vec3(q*1.3, 1.0))*0.6 + vnoise(vec3(q*3.1, 4.0))*0.3 + vnoise(vec3(q*7.0, 9.0))*0.1;
      c = mix(c, vec3(0.99,0.88,0.90), smoothstep(0.52,0.82,cl)*smoothstep(0.02,0.18,d.z)*(1.0-smoothstep(0.35,0.75,d.z))*0.65);
      c += vec3(1.0,0.85,0.7)*pow(max(dot(d, SUN),0.0), 24.0)*0.25;
      o = vec4(c, 1.0);
    }`);

  const SIM = 768, AREA = 40.0;                        // the water you can stir: 80 m square round the wheel
  const simP = compile(flat2d, `
    in vec2 uv; uniform sampler2D prev; uniform vec4 drop[6]; out vec4 o;
    void main(){
      vec2 px = vec2(1.0/float(${SIM}));
      vec4 s = texture(prev, uv);
      float avg = 0.25*(texture(prev, uv+vec2(px.x,0)).r + texture(prev, uv-vec2(px.x,0)).r +
                        texture(prev, uv+vec2(0,px.y)).r + texture(prev, uv-vec2(0,px.y)).r);
      s.g += (avg - s.r)*1.9; s.g *= 0.988; s.r += s.g; s.r *= 0.996;
      vec2 world = (uv*2.0 - 1.0)*${AREA.toFixed(1)};
      for (int i = 0; i < 6; i++) if (drop[i].w != 0.0) {
        float d = length(world - drop[i].xy)/drop[i].z;
        if (d < 1.0) s.r += (0.5 + 0.5*cos(d*3.14159))*drop[i].w;
      }
      o = s;
    }`);

  const waterP = compile(`
    uniform mat4 vp; out vec3 wp;
    void main(){ vec2 q = vec2((gl_VertexID<<1)&2, gl_VertexID&2) - 0.0; q = vec2(q.x > 1.0 ? 1.0 : 0.0, q.y > 1.0 ? 1.0 : 0.0);
      int i = gl_VertexID; q = i == 0 ? vec2(-1,-1) : i == 1 ? vec2(1,-1) : i == 2 ? vec2(-1,1) : vec2(1,1);
      wp = vec3(q*260.0, 0.0); gl_Position = vp*vec4(wp,1.0); }`, COMMON + `
    in vec3 wp; uniform sampler2D refl, sim; uniform vec3 eye; uniform float time; uniform vec2 screen; out vec4 o;
    vec2 waves(vec2 p, vec2 dir, float freq, float speed, float amp){ return dir*cos(dot(p,dir)*freq + time*speed)*amp; }
    void main(){
      vec2 g = vec2(0.0);
      g += waves(wp.xy, normalize(vec2(1.0,0.3)), 1.7, 0.9, 0.012);
      g += waves(wp.xy, normalize(vec2(-0.4,1.0)), 2.9, 1.3, 0.009);
      g += waves(wp.xy, normalize(vec2(0.7,-0.8)), 5.3, 1.9, 0.005);
      g += (vec2(vnoise(vec3(wp.xy*1.4, time*0.35)), vnoise(vec3(wp.yx*1.4+7.0, time*0.35))) - 0.5)*0.035;
      vec2 suv = wp.xy/(2.0*${AREA.toFixed(1)}) + 0.5;
      if (all(greaterThan(suv, vec2(0.002))) && all(lessThan(suv, vec2(0.998)))) {
        float px = 1.0/float(${SIM});
        float hx = texture(sim, suv+vec2(px,0)).r - texture(sim, suv-vec2(px,0)).r;
        float hy = texture(sim, suv+vec2(0,px)).r - texture(sim, suv-vec2(0,px)).r;
        g += vec2(hx, hy)*6.0;
      }
      vec3 N = normalize(vec3(-g, 1.0)), V = normalize(eye - wp);
      vec2 screenUv = gl_FragCoord.xy/screen;
      float dist = length(eye - wp);
      vec2 bend = g*vec2(0.6, 1.0)*clamp(9.0/dist, 0.12, 1.0);
      vec3 r = texture(refl, clamp(screenUv + bend, 0.001, 0.999)).rgb;
      float F = 0.42 + 0.58*pow(1.0 - max(dot(N,V), 0.0), 4.0);
      vec3 deep = vec3(0.60,0.49,0.66);
      vec3 c = mix(deep, r*vec3(0.95,0.91,0.96), F);
      vec3 H = normalize(SUN + V);
      c += vec3(1.0,0.88,0.78)*pow(max(dot(N,H),0.0), 420.0)*0.9;
      c += clamp(dot(g, vec2(0.7,0.7)), -0.14, 0.2)*0.6;
      vec3 flat_ = normalize(vec3(-V.xy, 0.0));                                  // far off, the water takes the colour of the sky above it
      vec3 sky = skyColour(flat_) + vec3(1.0,0.85,0.7)*pow(max(dot(flat_, SUN), 0.0), 24.0)*0.25;
      o = vec4(mix(haze(c, wp, eye), sky, smoothstep(35.0, 230.0, dist)), 1.0);
    }`);

  // the page under the water, after the dive: light from above, drifting specks, and it moves with the pointer
  const deepP = compile(flat2d, COMMON + `
    float grain(vec2 px, float time){ return hash(vec3(px, mod(floor(time*24.0), 97.0))) - 0.5; }
    in vec2 uv; uniform float time, aspect; uniform vec2 mouse; out vec4 o;
    void main(){
      vec2 p = vec2((uv.x - 0.5)*aspect, uv.y - 0.5), m = vec2((mouse.x*0.5)*aspect, mouse.y*0.5);
      float near = exp(-dot(p - m, p - m)*14.0);
      p += (p - m)*near*0.07*sin(length(p - m)*46.0 - time*6.0);
      vec3 c = mix(vec3(0.075,0.055,0.17), vec3(0.34,0.27,0.48), smoothstep(-0.6, 0.62, p.y));
      float x = p.x + (0.5 - p.y)*0.28;
      float rays = vnoise(vec3(x*7.0, time*0.22, 0.0))*0.6 + vnoise(vec3(x*17.0, time*0.37, 3.0))*0.4;
      c += vec3(0.95,0.72,0.82)*pow(rays, 3.0)*smoothstep(-0.35, 0.55, p.y)*0.55;
      vec2 w = p*5.0 + vec2(sin(p.y*7.0 + time*0.5), cos(p.x*6.0 + time*0.4))*0.35;
      float ca = 1.0 - abs(vnoise(vec3(w, time*0.35)) - vnoise(vec3(w*1.7 + 5.0, time*0.28)))*3.2;
      c += vec3(0.9,0.8,0.95)*pow(max(ca, 0.0), 7.0)*smoothstep(0.0, 0.55, p.y)*0.22;
      for (int i = 0; i < 3; i++) {
        float k = float(i);
        vec2 g = p*(14.0 + k*11.0) + vec2(time*(0.12 + 0.05*k), -time*(0.35 + 0.1*k));
        vec3 cell = vec3(floor(g), k);
        vec2 at = vec2(hash(cell), hash(cell + 7.0));
        c += vec3(0.95,0.86,0.92)*(1.0 - smoothstep(0.0, 0.07 - 0.015*k, length(fract(g) - at)))*step(0.82, hash(cell + 3.0))*0.6;
      }
      vec2 v = (uv - 0.5)*vec2(aspect, 1.0); float r2 = dot(v, v);
      c *= 1.0 - smoothstep(0.25, 1.3, r2)*0.45;
      c += grain(floor(gl_FragCoord.xy/1.4), time)*0.07;
      o = vec4(c, 1.0);
    }`);

  // the wordmark: solid letters that fill from the bottom like a glass, lacquered and catching the sky
  const letterP = compile(`
    in vec3 p; in vec4 n; uniform mat4 vp, model; out vec3 wp; out vec3 nn; out vec3 local;
    void main(){ vec4 w = model*vec4(p,1.0); wp = w.xyz; nn = mat3(model)*n.xyz; local = p; gl_Position = vp*w; }`, COMMON + `
    in vec3 wp; in vec3 nn; in vec3 local; uniform vec3 eye, base, ink; uniform float clipZ, fill, time, sweep, flatness; out vec4 o;
    void main(){
      if (wp.z < clipZ) discard;
      float level = mix(-0.03, 0.66, fill) + sin(local.x*34.0 + time*7.0)*0.007*(1.0 - fill);
      if (local.z > level) discard;
      vec3 N = normalize(nn), V = normalize(eye - wp);
      if (dot(N, V) < 0.0) N = -N;
      vec3 R = reflect(-V, N);
      float f = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
      vec3 sky = mix(toLin(vec3(0.74,0.58,0.66)), toLin(vec3(0.74,0.74,0.92)), N.z*0.5+0.5);
      vec3 a = toLin(base)*mix(0.72, 1.5, smoothstep(0.0, 0.55, local.z));
      vec3 c = a*(toLin(vec3(1.0,0.88,0.76))*max(dot(N,SUN),0.0)*1.2 + sky*1.1);
      vec3 env = toLin(R.z > 0.0 ? skyColour(R) : vec3(0.62,0.50,0.66));
      c = mix(c, env, 0.05 + 0.75*f);
      c += toLin(0.5 + 0.5*cos(6.2831*(f*1.2 + local.x*0.35 + vec3(0.0,0.33,0.67)) + time*0.5))*f*0.5;
      c += vec3(1.0,0.9,0.85)*pow(max(dot(R, SUN),0.0), 60.0)*1.2;
      c += vec3(1.0,0.86,0.92)*exp(-pow((local.x + local.z*0.6 - sweep)*19.0, 2.0))*0.34;
      vec3 col = toSrgb(c);
      col = mix(col, vec3(1.0,0.86,0.62), (1.0 - smoothstep(0.0, 0.03, level - local.z))*step(fill, 0.999));
      o = vec4(mix(col, ink, flatness), 1.0);      // on arrival: the same flat ink as the page's own wordmark
    }`);

  // the construction lines the letters are built on, drawn a piece at a time
  const guideP = compile(`
    in vec3 p; uniform mat4 vp, model; void main(){ gl_Position = vp*model*vec4(p,1.0); }`, `
    uniform vec4 colour; out vec4 o; void main(){ o = vec4(colour.rgb*colour.a, colour.a); }`);

  // the eyeball as a ball in the scene, the same one that sits in the header
  const eyeP = compile(`
    uniform mat4 vp; uniform vec3 centre, right, up; uniform vec2 size; out vec2 q; out vec3 wp;
    void main(){
      vec2 k = vec2(gl_VertexID & 1, gl_VertexID >> 1)*2.0 - 1.0; q = k*1.02;
      wp = centre + right*k.x*size.x*1.02 + up*k.y*size.y*1.02; gl_Position = vp*vec4(wp,1.0);
    }`, `
    in vec2 q; in vec3 wp; uniform sampler2D tex; uniform vec2 look; uniform float pupil, clipZ; out vec4 o;
    ${window.EYE_GLSL}
    void main(){
      if (wp.z < clipZ) discard;
      vec2 px = fwidth(q)*0.25; vec4 sum = vec4(0.0);
      for (int i = 0; i < 4; i++) sum += shade(q + px*(vec2(float(i & 1), float(i >> 1))*2.0 - 1.0));
      o = sum*0.25;
      if (o.a < 0.02) discard;
    }`);

  // specks of light drifting in the air
  const moteP = compile(`
    in vec4 p; uniform mat4 vp; uniform vec3 eye, ahead; uniform float time, size; out float a;
    void main(){
      vec3 box = vec3(34.0, 34.0, 9.0);
      vec3 drift = vec3(time*0.16 + sin(time*0.3 + p.w*40.0)*0.4, time*0.07, sin(time*0.21 + p.w*25.0)*0.5);
      vec3 centre = eye + ahead*15.0;
      vec3 w = centre + (fract(p.xyz + (drift - centre)/box) - 0.5)*box;
      a = step(0.06, w.z)*(0.35 + 0.65*p.w);
      gl_Position = vp*vec4(w,1.0); gl_PointSize = size*(0.4 + p.w)/max(gl_Position.w, 1.0);
      a *= smoothstep(1.5, 4.0, gl_Position.w);
    }`, `
    in float a; out vec4 o;
    void main(){ float d = length(gl_PointCoord - 0.5); float k = a*(1.0 - smoothstep(0.1, 0.5, d))*0.55; o = vec4(vec3(1.0,0.93,0.88)*k, k*0.4); }`);

  const blurP = compile(flat2d, `
    in vec2 uv; uniform sampler2D tex; uniform vec2 dir; uniform float threshold; out vec4 o;
    void main(){
      vec3 s = vec3(0.0); float w[5] = float[](0.227,0.194,0.121,0.054,0.016);
      for (int i = -4; i <= 4; i++) {
        vec3 c = texture(tex, uv + dir*float(i)*1.4).rgb;
        c = max(c - threshold, 0.0)/(1.0 - threshold);
        s += c*w[abs(i)];
      }
      o = vec4(s, 1.0);
    }`);

  // everything the eye sees goes through this last: lens, soft focus, glow, light rays, grade, grain
  const GRAIN = `
    float grain(vec2 px, float time){
      uvec3 v = uvec3(uvec2(px), uint(time*24.0));
      v = v*1664525u + 1013904223u; v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y; v ^= v >> 16u; v.x += v.y*v.z;
      return float(v.x >> 8u)/16777216.0 - 0.5;
    }`;
  const postP = compile(flat2d, GRAIN + `
    in vec2 uv; uniform sampler2D tex, soft, bloom, held, depth;
    uniform float time, under, fade, aspect, keep, focus, veil, warp, speed, tidy;
    uniform int rayStep;
    uniform vec2 res, ring, ringAt; uniform vec4 crisp; uniform float crispness; out vec4 o;
    uniform sampler2D mist; uniform mat4 inv; uniform vec3 from; uniform float thick, still;
    float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
    // Low mist over the water: five looks along the line of sight, thicker near the surface and drifting in patches.
    vec3 misted(vec3 c, vec2 q, float zb){
      vec4 w = inv*vec4(q*2.0 - 1.0, zb, 1.0);
      vec3 to = w.xyz/w.w - from; float far = length(to); vec3 dir = to/far;
      far = min(far, 75.0);
      float step_ = max(far - 4.0, 0.0)/5.0, t = 4.0 + step_*fract(52.98*fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.0058)))), sum = 0.0;
      for (int i = 0; i < 5; i++) {
        vec3 p = from + dir*t;
        float a = texture(mist, p.xy*0.021 + time*vec2(0.0045, 0.0021)).r, b = texture(mist, p.xy*0.063 - time*vec2(0.0060, -0.0038) + p.z*0.05).r;
        float patch_ = smoothstep(0.38, 0.68, a*0.65 + b*0.35);
        sum += exp(-max(p.z, 0.0)*0.72)*patch_*smoothstep(6.0, 17.0, t)*step_;
        t += step_;
      }
      float amount = (1.0 - exp(-sum*0.17*thick))*0.84;
      float sunward = pow(max(dot(dir, normalize(vec3(-0.544, -0.696, 0.469))), 0.0), 3.0);
      vec3 tint = mix(vec3(0.90,0.80,0.90), vec3(1.0,0.89,0.82), sunward);
      return mix(c, tint, amount);
    }
    void main(){
      vec2 A = vec2(aspect, 1.0);
      vec2 q = uv;
      q += under*0.012*vec2(sin(q.y*26.0 + time*3.1), cos(q.x*21.0 + time*2.3));
      q += warp*0.035*vec2(sin(q.y*17.0 + time*9.0), cos(q.x*13.0 + time*8.0)) - (q - 0.5)*warp*0.12;
      vec2 d = q - 0.5;
      q = 0.5 + d*(0.975 + 0.05*dot(d, d));                                   // a gentle wide lens
      vec2 dr = (q - ringAt)*A; float rr = length(dr);                          // a shock ring
      float band = exp(-pow((rr - ring.x)*16.0, 2.0))*ring.y;
      q -= dr/(rr + 1e-4)/A*band*0.035;

      d = q - 0.5; float r2 = dot(d*A, d*A);
      float zb = texture(depth, q).r*2.0 - 1.0;
      float z = 150.0/(500.15 - zb*499.85);
      float dof = smoothstep(focus*1.45, focus*5.0, z)*0.62 + (1.0 - smoothstep(focus*0.22, focus*0.6, z))*0.75;
      float blur = clamp(max(dof*(1.0 - 0.45*still), smoothstep(0.2, 0.92, r2)*(0.95 - 0.68*still)*(1.0 - 0.7*tidy)), 0.0, 1.0)*(1.0 - 0.45*tidy);
      vec2 off = abs(q - crisp.xy) - crisp.zw;                                 // the wordmark in flight is left sharp
      float mine = crispness*(1.0 - smoothstep(0.0, 0.025, max(off.x, off.y)));
      blur *= 1.0 - mine;
      vec2 ab = d*(0.0012 + r2*0.0085)*(1.0 - mine)*(1.0 - 0.75*tidy);                           // colour fringes toward the edges
      vec3 sharp = vec3(texture(tex, q + ab).r, texture(tex, q).g, texture(tex, q - ab).b);
      vec3 wide = vec3(texture(soft, q + ab*1.7).r, texture(soft, q).g, texture(soft, q - ab*1.7).b);
      vec3 c = mix(sharp, wide, blur);
      if (thick > 0.001) c = mix(misted(c, q, zb), c, mine);
      c = mix(c, 1.0 - (1.0 - c)*(1.0 - wide*0.5), 0.19 - 0.1*tidy);                      // dreamy diffusion
      c = 1.0 - (1.0 - c)*(1.0 - texture(bloom, q).rgb*0.55);

      vec2 way = (vec2(-0.05, 1.18) - q)/20.0; float rays = 0.0;                // light falling from the upper left
      for (int i = 1; i <= 20; i += rayStep) rays += max(luma(texture(soft, q + way*float(i)*0.75).rgb) - 0.70, 0.0)*(1.0 - float(i)/21.0);
      c += vec3(1.0, 0.86, 0.76)*rays*0.075*float(rayStep);
      float leak = exp(-dot((uv - vec2(0.02, 1.0))*A, (uv - vec2(0.02, 1.0))*A)*1.5)*(0.85 + 0.15*sin(time*0.45));
      c = 1.0 - (1.0 - c)*(1.0 - vec3(1.0, 0.72, 0.60)*leak*0.20);
      if (keep > 0.0) c = mix(c, texture(held, q).rgb, keep);

      float l = luma(c);                                                       // grade: milky blacks, rose light, violet shade
      c = mix(vec3(l), c, 0.95);
      c = mix(c, c*c*(3.0 - 2.0*c), 0.16);
      c += (1.0 - l)*(1.0 - l)*vec3(0.014, 0.0, 0.040) + l*l*vec3(0.022, 0.006, -0.004);
      c = c*0.955 + vec3(0.028, 0.018, 0.034);
      c *= 1.0 - smoothstep(0.30, 1.30, r2)*0.30;
      c = mix(c, vec3(0.24, 0.16, 0.30), smoothstep(0.55, 1.45, r2)*0.28);
      vec3 water = mix(vec3(0.30,0.27,0.46), vec3(0.70,0.57,0.72), smoothstep(0.0, 1.1, q.y));
      water += 0.07*sin(q.x*31.0 + sin(q.y*13.0 + time)*3.0 + time*1.7)*smoothstep(0.3, 1.0, q.y);
      c = mix(c, water, under*0.8);
      c += grain(uv*res/1.4, time)*0.105*(1.0 - 0.45*l)*(1.0 - 0.7*tidy);
      o = vec4(mix(vec3(0.905, 0.815, 0.855), c, veil)*fade, 1.0);
    }`);

  // ------------------------------------------------------------ textures and targets
  const texture = (url, repeat, premultiply) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([200, 170, 175, 255]));
    return { t, ready: new Promise(done => {
      const img = new Image();
      img.onload = () => {
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!premultiply);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
        done();
      };
      img.src = url;
    }) };
  };
  const tex = {};
  for (const k in TEX) tex[k] = texture(TEX[k], k === 'plaster' || k === 'stone' || k === 'ground', k === 'trees');
  tex.eye = texture(window.EYE_TEX);
  if (window.DECOR_TEX) tex.decor = texture(window.DECOR_TEX);

  const colourTex = (w, h, type = gl.UNSIGNED_BYTE, internal = gl.RGBA8) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, gl.RGBA, type, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  };
  const target = (w, h, depth, type, internal) => {
    const t = colourTex(w, h, type, internal), f = gl.createFramebuffer(), own = [];
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    let dt = null;
    if (depth === 'texture') {
      dt = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, dt);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, dt, 0);
    } else if (depth) {
      const d = gl.createRenderbuffer(); own.push(d); gl.bindRenderbuffer(gl.RENDERBUFFER, d);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    }
    return { t, f, w, h, dt, free() { gl.deleteTexture(t); if (dt) gl.deleteTexture(dt); gl.deleteFramebuffer(f); own.forEach(r => gl.deleteRenderbuffer(r)); } };
  };
  const multisample = (w, h, smoothed) => {
    const f = gl.createFramebuffer(), c = gl.createRenderbuffer(), d = gl.createRenderbuffer();
    const n = smoothed ? Math.min(devicePixelRatio > 1.2 ? 2 : 4, gl.getParameter(gl.MAX_SAMPLES)) : 0;
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.bindRenderbuffer(gl.RENDERBUFFER, c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.RGBA8, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
    gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    return { f, w, h, free() { gl.deleteFramebuffer(f); gl.deleteRenderbuffer(c); gl.deleteRenderbuffer(d); } };
  };

  // How sharp. Sizes are counted on the shorter side of the picture: phones draw 480p and climb to 720p when they
  // can keep up; computers never go under 720p. A screen with fewer pixels than that is simply drawn one for one.
  const phone = () => matchMedia('(pointer: coarse)').matches && Math.min(innerWidth, innerHeight) < 600;
  const limits = () => {
    const dpr = devicePixelRatio || 1, short = Math.max(1, Math.min(innerWidth, innerHeight));
    const low = Math.min(dpr, (phone() ? 480 : 720) / short);
    const high = phone() ? 720 / short : Math.max(1.5, Math.min(2, Math.sqrt(3.7e6 / (innerWidth * innerHeight || 1))));
    return [low, Math.max(low, Math.min(dpr, high))];
  };
  const within2 = (v, [a, b]) => Math.max(a, Math.min(b, v));
  let scale = within2(phone() ? (limits()[0] + limits()[1]) / 2 : 1.5, limits()), main, resolved, refl, glowA, glowB, softA, soft, held, snap, fresh, holding = false;
  // tier 0: everything. 1: no mist, shorter light rays, no frosted glass. 2: no anti-aliasing, reflection every other frame.
  let tier = 0, good = 0, patience = 1, rose = false, turn = 0, stale = true;
  const adapt = ms => {
    const [low, high] = limits();
    if (ms > FRAME * 1.12) {                              // missing the 24 a second: give something up
      good = 0;
      if (rose) patience = Math.min(8, patience * 2);     // it went up and could not stay there: wait longer next time
      rose = false;
      if (tier === 0) tier = 1; else if (scale > low + 0.01) scale = Math.max(low, scale - 0.15); else tier = 2;
    } else if (ms > FRAME * 1.04) good = 0;
    else if (++good >= patience) {                        // room to spare for a while: take some back
      good = 0; rose = true;
      if (tier === 2) tier = 1; else if (scale < high - 0.01) scale = Math.min(high, scale + 0.1); else tier = 0;
    }
    document.body.classList.toggle('lite', tier > 0);
  };
  const resize = () => {
    if (!state.fixed) scale = within2(scale, limits());
    const w = Math.max(2, Math.round(innerWidth * scale)), h = Math.max(2, Math.round(innerHeight * scale));
    if (canvas.width === w && canvas.height === h && main && main.smoothed === tier < 2) return;
    canvas.width = w; canvas.height = h;
    [main, resolved, refl, glowA, glowB, softA, soft, held, snap, fresh].forEach(x => x && x.free());
    state.wipe = null; window.FaceOffUI.wipeEnd();
    main = multisample(w, h, tier < 2); main.smoothed = tier < 2; stale = true; resolved = target(w, h, 'texture'); held = target(w, h, false); holding = false; snap = target(w, h, false); fresh = target(w, h, false);
    softA = target(w >> 1, h >> 1, false); soft = target(w >> 1, h >> 1, false);
    refl = target(w >> 1, h >> 1, true); glowA = target(w >> 2, h >> 2, false); glowB = target(w >> 2, h >> 2, false);
  };

  const simType = floatSim ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, simFormat = floatSim ? gl.RGBA16F : gl.RGBA8;
  let simA = target(SIM, SIM, false, simType, simFormat), simB = target(SIM, SIM, false, simType, simFormat);
  [simA, simB].forEach(s => { gl.bindFramebuffer(gl.FRAMEBUFFER, s.f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); });

  // △△△  Everything you see is triangles. The face? Triangles. The trees? Triangles in a trench coat.
  // ------------------------------------------------------------ meshes
  const attrib = (loc, buffer, size, type, norm, stride = 0, offset = 0) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, type, norm, stride, offset);
  };
  const mesh = d => {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    attrib(0, buf(view(Float32Array, d.pos)), 3, gl.FLOAT, false);
    attrib(1, buf(view(Int8Array, d.nor)), 4, gl.BYTE, true);
    attrib(2, buf(view(Uint8Array, d.col)), 4, gl.UNSIGNED_BYTE, true);
    if (d.uv) attrib(3, buf(view(Uint16Array, d.uv)), 2, gl.UNSIGNED_SHORT, true);
    buf(view(Uint32Array, d.idx), gl.ELEMENT_ARRAY_BUFFER);
    for (const [i, key] of [[4, 'blink'], [5, 'smile'], [6, 'brow']])
      if (d.morph && d.morph[key]) attrib(i, buf(view(Float32Array, d.morph[key])), 3, gl.FLOAT, false);
    gl.bindVertexArray(null);
    return { vao, count: d.idx[1], data: d };
  };
  const staticM = mesh(W.static), farM = mesh(W.far), glowM = mesh(W.glow), picM = mesh(W.pics), labelM = mesh(W.labels);
  const pearls = W.pearls.map(mesh), headParts = W.headParts.map(mesh), clay = mesh(W.fit.clay), rockM = mesh(W.rock);
  // Each plinth's name grows about its own middle. Anything taller than a plinth face (the words on a board) is left as it is.
  {
    const p = view(Float32Array, W.labels.pos), at = Float32Array.from(p), sums = W.stations.map(() => [0, 0, 0, 0]), near = [];
    for (let i = 0; i < p.length; i += 3) {
      let best = -1, far = 1e9;
      if (p[i + 2] < 0.2) W.stations.forEach((s, k) => { const d = Math.hypot(p[i] - s.pos[0], p[i + 1] - s.pos[1]); if (d < far) { far = d; best = k; } });
      near.push(best);
      if (best >= 0) { const s = sums[best]; s[0] += p[i]; s[1] += p[i + 1]; s[2] += p[i + 2]; s[3]++; }
    }
    near.forEach((k, i) => { if (k >= 0) for (let a = 0; a < 3; a++) at[i * 3 + a] = sums[k][a] / sums[k][3]; });
    gl.bindVertexArray(labelM.vao); attrib(4, buf(at), 3, gl.FLOAT, false); gl.bindVertexArray(null);
  }

  // ------------------------------------------------------------ the things round the water
  const D = window.DECOR;
  const decor = D && (() => {
    const data = Uint8Array.from(atob(window.DECOR_BIN), c => c.charCodeAt(0)).buffer;
    window.DECOR_BIN = null;
    const get = (T, d) => new T(data, d[0], d[1]);
    const build = d => {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      attrib(0, buf(get(Float32Array, d.pos)), 3, gl.FLOAT, false);
      attrib(1, buf(get(Int8Array, d.nor)), 4, gl.BYTE, true);
      if (d.col) attrib(2, buf(get(Uint8Array, d.col)), 4, gl.UNSIGNED_BYTE, true);
      if (d.uv) attrib(3, buf(get(Uint16Array, d.uv)), 2, gl.UNSIGNED_SHORT, true);
      buf(get(Uint32Array, d.idx), gl.ELEMENT_ARRAY_BUFFER);
      gl.bindVertexArray(null);
      return { vao, count: d.idx[1], at: d.at };
    };
    return { meshes: D.meshes.map(build), mask: build(D.mask), edge: D.mask.edge };
  })();
  // where the masks hang: [x, y, height, size, turn]
  const MASKS = [[-9.6, -11.5, 5.7, 1.35, 0.55], [9.4, -12.5, 6.5, 1.15, -0.5], [-6.4, -5.0, 8.4, 1.0, 0.3], [13.0, -4.0, 4.6, 1.6, -0.75], [-14.5, -14.0, 3.3, 1.2, 0.8]]
    .concat([-62, 30, 118, 206].map((deg, i) => { const a = deg * Math.PI / 180; return [Math.cos(a) * 23.4, Math.sin(a) * 23.4, 4.2 + (i % 2) * 1.1, 1.25, a - Math.PI / 2]; }));
  const petalVao = gl.createVertexArray();
  gl.bindVertexArray(petalVao);
  attrib(0, buf(Float32Array.from({ length: 460 * 4 }, Math.random)), 4, gl.FLOAT, false); gl.vertexAttribDivisor(0, 1);
  gl.bindVertexArray(null);
  // the mist's own patchiness: smooth noise that tiles
  const mistTex = (() => {
    const N = 256, px = new Uint8Array(N * N), layer = cells => {
      const g = Float32Array.from({ length: cells * cells }, Math.random), step = N / cells;
      return (x, y) => {
        const fx = x / step, fy = y / step, i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v);
        const at = (a, b) => g[(b % cells) * cells + (a % cells)];
        return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t;
      };
    };
    const a = layer(8), b = layer(16), c = layer(32);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) px[y * N + x] = Math.round((a(x, y) * 0.55 + b(x, y) * 0.3 + c(x, y) * 0.15) * 255);
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, N, N, 0, gl.RED, gl.UNSIGNED_BYTE, px);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  })();

  const drawDecor = (vp, eye, clipZ, time, mirrored) => {
    if (!decor) return;
    const far = mirrored ? 45 : 70;
    const seen = m => {                                                  // skip what is behind, far off or well to the side
      const x = m[12], y = m[13], z = m[14] + 0.8;
      if (Math.hypot(x - eye[0], y - eye[1]) > far) return false;
      const w = vp[3] * x + vp[7] * y + vp[11] * (mirrored ? -z : z) + vp[15];
      const sx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12];
      return w > -3 && Math.abs(sx) < Math.abs(w) + 5;
    };
    use(decorP, vp, clipZ, eye); bind(0, tex.decor.t, decorP.u.tex); gl.uniform1f(decorP.u.time, time);
    for (const m of decor.meshes) for (const at of m.at) if (seen(at)) { gl.uniformMatrix4fv(decorP.u.model, false, at); draw(m); }
    use(maskP, vp, clipZ, eye); gl.uniform1f(maskP.u.time, time); gl.uniform1f(maskP.u.edge, decor.edge);
    MASKS.forEach(([x, y, z, size, turn], k) => {
      const bob = Math.sin(time * 0.42 + k * 2.1) * 0.28, yaw = turn + Math.sin(time * 0.21 + k) * 0.28;
      const model = modelMatrix([x, y, z + bob], yaw, Math.sin(time * 0.3 + k * 1.7) * 0.12, size);
      if (seen(model)) { gl.uniformMatrix4fv(maskP.u.model, false, model); draw(decor.mask); }
    });
    use(petalP, vp, clipZ, eye); gl.uniform1f(petalP.u.time, time);
    gl.bindVertexArray(petalVao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 460);
  };

  const forest = view(Float32Array, W.trees.at), treeCount = forest.length / 5;
  const treeVao = gl.createVertexArray();
  gl.bindVertexArray(treeVao);
  const forestBuf = buf(forest);
  attrib(0, forestBuf, 4, gl.FLOAT, false, 20, 0); gl.vertexAttribDivisor(0, 1);
  attrib(1, forestBuf, 1, gl.FLOAT, false, 20, 16); gl.vertexAttribDivisor(1, 1);
  gl.bindVertexArray(null);
  const treeShape = new Float32Array(W.trees.types.flatMap(t => [t.frame, t.bottom]));

  const sprayVao = gl.createVertexArray();
  gl.bindVertexArray(sprayVao);
  attrib(0, buf(Float32Array.from({ length: 420 * 4 }, Math.random)), 4, gl.FLOAT, false);
  gl.bindVertexArray(null);
  const headTrack = view(Float32Array, W.dive.head);

  const moteVao = gl.createVertexArray();
  gl.bindVertexArray(moteVao);
  attrib(0, buf(Float32Array.from({ length: 520 * 4 }, Math.random)), 4, gl.FLOAT, false);
  gl.bindVertexArray(null);

  const lines = (positions, index) => {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    attrib(0, buf(positions), 3, gl.FLOAT, false);
    if (index) buf(index, gl.ELEMENT_ARRAY_BUFFER);
    gl.bindVertexArray(null);
    return { vao, count: index ? index.length : positions.length / 3, indexed: !!index };
  };
  const wire = lines(view(Float32Array, W.fit.wire), view(Uint32Array, W.fit.edges));
  const pinLines = lines(view(Float32Array, W.fit.pinlines));

  const body = W.body;
  const clips = {};
  for (const name in body.clips) {
    const c = body.clips[name];
    clips[name] = { ...c, p: buf(view(Int16Array, c.pos)), n: buf(view(Int8Array, c.nor)) };
  }
  const bodyVao = gl.createVertexArray();
  gl.bindVertexArray(bodyVao);
  attrib(3, buf(view(Uint16Array, body.uv)), 2, gl.UNSIGNED_SHORT, true);
  attrib(2, buf(view(Uint8Array, body.col)), 4, gl.UNSIGNED_BYTE, true);
  buf(view(Uint32Array, body.idx), gl.ELEMENT_ARRAY_BUFFER);
  gl.bindVertexArray(null);

  // ------------------------------------------------------------ the wordmark
  const L = window.LOGO;
  const unpack = (T, b) => new T(Uint8Array.from(atob(b), c => c.charCodeAt(0)).buffer);
  const solid = (pos, nor, idx) => {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    attrib(0, buf(pos), 3, gl.FLOAT, false); attrib(1, buf(nor), 4, gl.BYTE, true);
    buf(idx, gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null);
    return { vao, count: idx.length };
  };
  const ribbon = (contours, width = 0.0042, y = -0.082) => {          // lines with a little body to them
    const v = [];
    for (const c of contours) for (let i = 0; i + 3 < c.length; i += 2) {
      const ax = c[i], az = c[i + 1], bx = c[i + 2], bz = c[i + 3], l = Math.hypot(bx - ax, bz - az) || 1;
      const nx = -(bz - az) / l * width / 2, nz = (bx - ax) / l * width / 2;
      v.push(ax + nx, y, az + nz, ax - nx, y, az - nz, bx + nx, y, bz + nz, bx + nx, y, bz + nz, ax - nx, y, az - nz, bx - nx, y, bz - nz);
    }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    attrib(0, buf(new Float32Array(v)), 3, gl.FLOAT, false); gl.bindVertexArray(null);
    return { vao, count: v.length / 3 };
  };
  const glyphs = L.glyphs.map((g, i) => ({ mesh: solid(unpack(Float32Array, g.pos), unpack(Int8Array, g.nor), unpack(Uint32Array, g.idx)),
    lines: ribbon(g.lines), mid: (g.x[0] + g.x[1]) / 2, start: [0.9, 1.15, 1.4, 1.65, 2.5, 2.72][i] }));
  const ring = (x, z, r, n = 96) => { const c = []; for (let i = 0; i <= n; i++) { const a = Math.PI / 2 - i / n * Math.PI * 2; c.push(x + Math.cos(a) * r, z + Math.sin(a) * r); } return c; };
  const guides = (() => {                                              // the drawing the letters are built on
    const [ex, ez, er] = L.eye, [dx, dz, dr] = L.dot, x0 = -L.width / 2 - 0.14, x1 = L.width / 2 + 0.14, c = [];
    for (const z of [0, L.cap, L.cap * 0.5]) c.push([x0, z, x1, z]);
    for (const g of L.glyphs) for (const x of g.x) c.push([x, -0.09, x, L.cap + 0.14]);
    c.push(ring(ex, ez, er * 1.02), ring(ex, ez, er * 1.24), ring(dx, dz, dr * 1.7, 40));
    for (let i = 0; i < 8; i++) { const a = Math.PI / 2 - i / 8 * Math.PI * 2; c.push([ex + Math.cos(a) * er * 1.16, ez + Math.sin(a) * er * 1.16, ex + Math.cos(a) * er * 1.33, ez + Math.sin(a) * er * 1.33]); }
    return ribbon(c, 0.0024, 0.1);                                     // behind the letters, never across them
  })();
  const ball = (() => {                                                // the red dot
    const pos = [], nor = [], idx = [], A = 24, B = 16, [x, z, r] = L.dot;
    for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) {
      const u = i / A * Math.PI * 2, v = j / B * Math.PI, n = [Math.sin(v) * Math.cos(u), Math.sin(v) * Math.sin(u), Math.cos(v)];
      pos.push(n[0] * r, n[1] * r * 0.8, n[2] * r); nor.push(n[0] * 127, n[1] * 127, n[2] * 127, 0);
    }
    for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i, b = a + A + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    return solid(new Float32Array(pos), new Int8Array(nor), new Uint32Array(idx));
  })();
  const noVao = null;

  // (×_×)  "Small maths", it says. It is matrices. It is where the camera learns where it is standing.
  // ------------------------------------------------------------ small maths
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const mul = (a, b) => {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  };
  const invert = m => {
    const a = Array.from({ length: 4 }, (_, r) => [m[r], m[4 + r], m[8 + r], m[12 + r], +(r === 0), +(r === 1), +(r === 2), +(r === 3)]);
    for (let c = 0; c < 4; c++) {
      let p = c; for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
      [a[c], a[p]] = [a[p], a[c]];
      const d = a[c][c]; for (let k = 0; k < 8; k++) a[c][k] /= d;
      for (let r = 0; r < 4; r++) if (r !== c) { const f = a[r][c]; for (let k = 0; k < 8; k++) a[r][k] -= f * a[c][k]; }
    }
    const o = new Float32Array(16);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = a[r][4 + c];
    return o;
  };
  const lookAt = (eye, at) => {
    const z = norm(sub(eye, at)), x = norm(cross([0, 0, 1], z)), y = cross(z, x);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
      -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]), -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]),
      -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]), 1]);
  };
  const perspective = (fovy, aspect, near, far) => {
    const f = 1 / Math.tan(fovy / 2);
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
  };
  const modelMatrix = (pos, yaw, pitch, s) => {
    const c = Math.cos(yaw), n = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    return new Float32Array([c * s, n * s, 0, 0, -n * cp * s, c * cp * s, sp * s, 0, n * sp * s, -c * sp * s, cp * s, 0, pos[0], pos[1], pos[2], 1]);
  };
  const eyeRotation = (yaw, pitch) => {
    const c = Math.cos(yaw), n = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    return new Float32Array([c, n, 0, -n * cp, c * cp, sp, n * sp, -c * sp, cp]);
  };
  const smooth = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };

  // ᕕ( ᐛ )ᕗ  The walk round the wheel: a recorded camera path, and we pick which frame of it you are on.
  // ------------------------------------------------------------ the walk
  const track = view(Float32Array, W.track), FRAMES = W.frames, FPS = W.fps;
  const marks = Object.fromEntries(W.marks);
  const stops = [1, 2, 3, 4, 5, 6, 7, 8].map(i => marks['s' + i]);
  const HOLD = 84, INTRO = 130, LOOP = marks.loop, TOP = [0, -30, 47];
  const sample = t => {
    let i = Math.max(0, Math.min(FRAMES - 2, Math.floor(t))), u = Math.min(1, Math.max(0, t - i));
    if (i === marks.photo - 1 || i === marks.enter - 1) u = 0;          // a cut, never a blend across it
    const o = [];
    for (let k = 0; k < 7; k++) o.push(track[i * 7 + k] * (1 - u) + track[(i + 1) * 7 + k] * u);
    return [o.slice(0, 3), o.slice(3, 6), o[6]];
  };

  // mode: walk, leaving (fading out to the diving stone), diving, site
  // reloading the page starts it over: the opening plays again, even from a tab's address
  if (performance.getEntriesByType('navigation')[0]?.type === 'reload' && location.hash) history.replaceState(null, '', location.pathname + location.search);
  const linked = window.FaceOffUI.hash();                // a link straight to a tab skips the opening
  let IN = marks.enter + W.dive.entry * 2;
  while (IN < FRAMES - 34 && track[IN * 7 + 2] > 0.3) IN++;
  const opening = !linked && !/[?&]nointro/.test(location.search);    // (state.bloom: seconds since the world began to rise)
  // atHome: the quiet view of the head. Nothing walks on from it until the visitor clicks.
  const state = { t: opening ? 35 : 135, goal: null, playing: !reduced, idle: 0, mode: opening ? 'intro' : 'walk', atHome: !linked,
    overview: false, over: 0, splash: -1, section: null, it: 0, cx: 0.5, cy: -1, look: [0, 0.1], bloom: opening ? -6 : undefined };
  if (!opening) document.body.classList.remove('intro');
  else document.body.classList.add('warming');          // draw the page's glass once, unseen, so it cannot stall later
  const EYE_I = [0, -34.39, 3.0], AT_I = [0, -22.39, 1.25];            // the quiet camera on the water
  const RISE = 6.0, LAND = 8.3, END = 8.8;             // the camera rises, the wordmark lands, the walk takes over
  const finishIntro = () => {
    if (state.mode !== 'intro') return;
    const natural = state.it >= END;
    state.mode = 'walk'; state.atHome = true; state.goal = null; state.idle = 0;
    if (!natural) state.t = 135;
    document.body.classList.remove('intro', 'warming');
  };
  const replay = () => {
    ui.site(false); state.bloom = -RISE; state.mode = 'intro'; state.it = 0; state.t = 35; state.goal = null; state.overview = false; holding = false;
    drops.length = 0; document.body.classList.remove('landing'); document.body.classList.add('intro', 'warming');
  };
  const stationAt = t => {
    if (t >= marks.photo) return t < LOOP ? 0 : -1;
    if (t >= marks.face) return -1;
    return stops.findIndex(s => t >= s - 14 && t < s + HOLD);
  };
  const underWords = () => innerWidth < 900 && innerHeight > 500;     // upright and narrow: the words sit below the exhibit
  const stand = () => { state.mode = 'walk'; state.overview = false; };
  const goTo = frame => { stand(); state.atHome = false; state.goal = Math.max(0, Math.min(LOOP - 1, frame)); };
  const next = () => {
    let t = state.goal ?? state.t;
    if (t >= marks.photo) t = stops[0] + 30;
    const s = stops.find(x => x + 30 > t + 4);
    if (s !== undefined) goTo(s + 30);
    else { stand(); state.atHome = false; state.goal = null; state.t = Math.max(state.t, marks.face); state.playing = true; state.idle = 0; }
  };
  const back = () => {
    let t = state.goal ?? state.t;
    if (t >= marks.face) t = t >= marks.photo ? stops[0] + 30 : stops[7] + 80;
    const s = [...stops].reverse().find(x => x + 30 < t - 4);
    goTo(s !== undefined ? s + 30 : 135);
    if (s === undefined) state.atHome = true;           // back past the first step is home
  };
  const enter = section => {
    state.section = section || 'how';
    if (state.mode === 'site') { ui.site(true, state.section); return; }
    if (state.mode !== 'walk') return;                  // already on the way down: the latest choice wins
    state.mode = 'leaving'; state.goal = null; state.overview = false;
  };
  const arrive = () => { state.mode = 'site'; ui.site(true, state.section); };
  const jump = section => { state.section = section || 'how'; state.goal = null; state.overview = false; state.wipe = state.ask = null; state.atHome = false; fade.v = 1; document.body.classList.remove('intro'); arrive(); };
  const dip = () => {
    if (reduced) { arrive(); return; }
    if (!state.wipe && !state.ask) state.ask = { x: innerWidth / 2, y: innerHeight * 0.5, into: true, change: arrive };
  };
  const skip = () => { if (state.mode === 'intro') finishIntro(); else if (state.mode === 'leaving' || state.mode === 'diving') dip(); };
  // back to the wheel: remember the picture as it is, change the scene, and let a ripple from (x, y) uncover it
  const home = ({ x, y, station } = {}) => {
    if (state.mode === 'intro') { finishIntro(); return; }
    const change = () => {
      state.wiping = !reduced && x !== undefined; surface(); state.wiping = false;
      document.body.classList.remove('diving');
      state.mode = 'walk'; state.overview = false; state.atHome = station === undefined; state.goal = null; holding = false; fade.v = 1;
      state.t = station === undefined ? 135 : stops[station] + 30;
      state.playing = !reduced; state.idle = station === undefined ? 6 : 8; lastT = state.t;
      sinceStart = state.t < INTRO ? state.t : INTRO + 200;
    };
    if (reduced || x === undefined) { change(); return; }
    if (state.wipe) { state.wipe = null; ui.wipeEnd(); }
    if (!state.ask) state.ask = { x, y, change };
  };
  const surface = () => {
    if (state.mode === 'walk') return;
    if (state.mode === 'intro') { finishIntro(); return; }
    ui.site(false, undefined, !!state.wiping);
    state.mode = 'walk'; state.atHome = false; state.t = stops[0] + 20; state.goal = null; state.playing = !reduced; state.idle = 0;
    fade.v = 0; holding = false;
  };

  // ------------------------------------------------------------ pointer and water drops
  const pointer = { x: 0, y: 0, px: 0, py: 0, inside: false, speed: 0, world: null };
  const drops = [];
  let camera = null;                                     // {eye, vp, inverse}
  const onWater = (cx, cy) => {
    if (!camera) return null;
    const x = cx / innerWidth * 2 - 1, y = 1 - cy / innerHeight * 2, m = camera.inverse;
    const w = m[3] * x + m[7] * y + m[11] + m[15];
    const far = [(m[0] * x + m[4] * y + m[8] + m[12]) / w, (m[1] * x + m[5] * y + m[9] + m[13]) / w, (m[2] * x + m[6] * y + m[10] + m[14]) / w];
    const d = sub(far, camera.eye);
    if (Math.abs(d[2]) < 1e-6) return null;
    const k = -camera.eye[2] / d[2];
    if (k <= 0 || k * Math.hypot(...d) > 70) return null;
    return [camera.eye[0] + d[0] * k, camera.eye[1] + d[1] * k];
  };
  const stir = e => {
    const nx = e.clientX / innerWidth * 2 - 1, ny = 1 - e.clientY / innerHeight * 2;
    pointer.speed += Math.hypot(nx - pointer.x, ny - pointer.y);
    pointer.x = nx; pointer.y = ny; pointer.inside = true;
    const at = onWater(e.clientX, e.clientY);
    if (at) {
      const dist = Math.hypot(at[0] - camera.eye[0], at[1] - camera.eye[1], camera.eye[2]);
      const last = pointer.world, gap = last ? Math.hypot(at[0] - last[0], at[1] - last[1]) : 0.3;
      const steps = Math.min(4, Math.max(1, Math.round(gap / 0.35)));
      for (let i = 1; i <= steps; i++) {
        const u = i / steps, p = last && gap < 6 ? [last[0] + (at[0] - last[0]) * u, last[1] + (at[1] - last[1]) * u] : at;
        drops.push([p[0], p[1], Math.min(0.75, 0.18 + dist * 0.02), Math.min(0.2, 0.06 + gap * 0.2) / steps * 1.8]);
      }
    }
    pointer.world = at;
  };
  addEventListener('pointermove', stir);
  const onPage = e => e.target && e.target.closest && e.target.closest('button, a, #site');
  addEventListener('pointerdown', e => {
    stir(e);
    const at = onWater(e.clientX, e.clientY);
    if (at && !onPage(e)) drops.push([at[0], at[1], 0.8, -0.35]);
  });
  addEventListener('pointerleave', () => { pointer.inside = false; });
  // At home the head can be looked at from around it: the mouse, the wheel button held down, W A S D, or a finger.
  // None of this is announced. A plain click is what starts the walk.
  const view_ = { yaw: 0, pitch: 0, x: 0, y: 0, keys: new Set() };      // what the visitor has chosen; what is shown
  const LOW = -0.04, HIGH = 0.30;
  const YAW = () => innerWidth < innerHeight ? 0.36 : 0.62;       // a tall screen turns less, or an arch stands across the face
  const within = (v, a, b) => Math.max(a, Math.min(b, v));
  const atHome = () => state.mode === 'walk' && state.atHome && state.goal === null;
  const start = () => { state.atHome = false; state.playing = true; state.idle = 0; goTo(stops[0] + 20); };
  let press = null;
  canvas.addEventListener('pointerdown', e => {
    if (!atHome() || !e.isPrimary || e.button > 1) return;
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: view_.yaw, pitch: view_.pitch, button: e.button, moved: false };
    canvas.setPointerCapture?.(e.pointerId);
  });
  addEventListener('pointermove', e => {
    if (!press || e.pointerId !== press.id) return;
    const dx = e.clientX - press.x, dy = e.clientY - press.y;
    if (!press.moved && Math.hypot(dx, dy) < 8) return;
    press.moved = true;
    view_.yaw = within(press.yaw - dx / innerWidth * 1.8, -YAW(), YAW());
    view_.pitch = within(press.pitch + dy / innerHeight * 0.8, LOW, HIGH);
  });
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, e => {
    if (!press || e.pointerId !== press.id) return;
    if (type === 'pointerup' && !press.moved && press.button === 0 && atHome()) start();
    press = null;
  });
  canvas.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });   // no auto-scroll arrows
  const STEER = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];                       // by place on the keyboard, in any language
  addEventListener('keydown', e => { if (STEER.includes(e.code) && atHome() && !e.ctrlKey && !e.metaKey && !e.altKey) view_.keys.add(e.code); });
  addEventListener('keyup', e => view_.keys.delete(e.code));
  addEventListener('blur', () => view_.keys.clear());
  // a finger on the picture walks the wheel, the way the wheel of a mouse does
  let drag = null;
  canvas.addEventListener('pointerdown', e => {
    if (state.mode === 'leaving' || state.mode === 'diving') { skip(); return; }
    if (e.pointerType === 'mouse' || state.mode !== 'walk' || state.atHome || !e.isPrimary) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: state.t, axis: null };
  });
  addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id || state.mode !== 'walk') return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.axis) {
      if (Math.hypot(dx, dy) < 12) return;
      drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'; drag.t = state.t; drag.x = e.clientX; drag.y = e.clientY; return;
    }
    let t = drag.t - (drag.axis === 'x' ? dx : dy) * 300 / Math.max(innerHeight, 500);
    if (t >= LOOP) t = stops[0] + (t - LOOP);
    state.t = Math.max(0, t); state.goal = null; state.idle = 3.5; state.overview = false;
  });
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { drag = null; });
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault(); state.frozen = true; jump(ui.hash() || 'how'); document.body.classList.add('no-gl');
    ui.trouble('The 3D view stopped, probably because the graphics card ran short of memory. <button class="more" onclick="location.reload()">Reload the page</button>');
  });
  addEventListener('wheel', e => {
    if (state.mode !== 'walk' || state.atHome) return;          // rolling the wheel does not start the walk
    state.goal = null; state.idle = 3.5; state.overview = false;
    let t = state.t + e.deltaY * 0.22;
    if (t >= LOOP) t = stops[0] + (t - LOOP);
    state.t = Math.max(0, t);
  }, { passive: true });
  addEventListener('keydown', e => {
    if (state.mode === 'intro') { if (e.key === 'Escape') finishIntro(); return; }
    if (state.mode === 'site') { if (e.key === 'Escape') ui.goHome(); return; }
    if (state.mode !== 'walk') { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); skip(); } return; }
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target.closest && e.target.closest('#tabs, summary'))) return;
    if (state.atHome) return;                                   // only a click leaves home
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next();
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') back();
    else if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); state.playing = !state.playing; }
  });

  // ( ͡ᵔ ‿ ͡ᵔ )  Blink, smile, raise a brow. The head has more emotional range than this code.
  // ------------------------------------------------------------ expressions
  const face = { blink: 0, smile: 0, brow: 0, yaw: 0, pitch: 0, ex: 0, ey: 0, nextBlink: 2, blinkAt: -1, hover: null };
  const updateFace = (dt, time) => {
    face.nextBlink -= dt;
    if (face.nextBlink < 0) { face.blinkAt = time; face.nextBlink = 2 + Math.random() * 4; }
    const b = time - face.blinkAt;
    face.blink = b >= 0 && b < 0.24 ? 1 - Math.abs(b - 0.12) / 0.12 : 0;
    const smile = face.hover === 'smile' ? 0.95 : 0.08, brow = face.hover === 'brow' || pointer.speed > 0.5 ? 0.9 : 0;
    face.smile += (smile - face.smile) * Math.min(1, dt * 5);
    face.brow += (brow - face.brow) * Math.min(1, dt * 7);
    const x = pointer.inside ? pointer.x : 0, y = pointer.inside ? pointer.y : 0;
    face.yaw += (x * 0.34 - face.yaw) * Math.min(1, dt * 2.2);
    face.pitch += (-y * 0.14 - face.pitch) * Math.min(1, dt * 2.2);
    face.ex += (x * 0.3 - face.ex) * Math.min(1, dt * 9);
    face.ey += (-y * 0.18 - face.ey) * Math.min(1, dt * 9);
    pointer.speed *= Math.pow(0.05, dt);
  };
  document.querySelectorAll('[data-face]').forEach(el => {
    el.addEventListener('pointerenter', () => face.hover = el.dataset.face);
    el.addEventListener('pointerleave', () => face.hover = null);
  });

  // ------------------------------------------------------------ drawing
  const use = (prog, vp, clipZ, eye) => {
    gl.useProgram(prog.p);
    if (prog.u.vp) gl.uniformMatrix4fv(prog.u.vp, false, vp);
    if (prog.u.clipZ) gl.uniform1f(prog.u.clipZ, clipZ);
    if (prog.u.eye) gl.uniform3fv(prog.u.eye, eye);
    if (prog.u.grow) gl.uniform1f(prog.u.grow, grow);
  };
  const bind = (unit, t, location) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(location, unit); };
  const draw = m => { gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0); };

  const thin = d => d.tex === 'brows' || d.tex === 'lashes';
  const SKINS = ['skin', 'lids', 'detail', 'ears'];
  const HAIR_TINT = W.game ? [1, 1, 1] : [0.353, 0.267, 0.212].map(c => Math.pow((c + 0.055) / 1.055, 2.4) * 2.9);
  const byLayer = [...headParts].sort((a, b) => thin(a.data) - thin(b.data));
  const PIVOT = (() => { const h = W.heads.find(x => x.name === 'Hero'); return [h.pos[0], h.pos[1], 1.6]; })();   // the big head
  const drawHead = (h, vp, clipZ, eye, time, sinceStart, hush, model0) => {
    let pos = h.pos, yaw = h.yaw, pitch = 0, blink = face.blink, smile = 0.1, brow = 0, gx = 0, gy = 0;
    if (h.name === 'Hero') {
      const f = sinceStart;
      const rise = f < 30 ? -6.2 + 0.6 * smooth(0, 30, f) : -5.6 * (1 - smooth(30, 100, f));
      pos = [h.pos[0], h.pos[1], h.pos[2] + rise + Math.sin(time * 0.6) * 0.06];
      blink = f < 88 ? 1 : f < 108 ? 1 - smooth(88, 108, f) : face.blink;
      yaw += face.yaw; pitch = face.pitch; smile = face.smile; brow = face.brow; gx = face.ex; gy = face.ey;
    } else {
      const c = (time + h.pos[0]) % 7;
      smile = h.name === 'WakeHead' ? smooth(1.2, 2, c) * (1 - smooth(3.4, 4.4, c)) * 0.9 : 0.12;
      brow = h.name === 'WakeHead' ? smooth(4.6, 5, c) * (1 - smooth(5.6, 6.2, c)) : 0;
      if (h.name === 'WakeHead') { yaw += face.yaw * 0.6; pitch = face.pitch * 0.6; }
      gx = face.ex * 0.8; gy = face.ey * 0.8;
    }
    if (h.name === 'Head.8' && hush > 0) {                  // as still as the photo it is about to become
      blink *= 1 - hush; smile *= 1 - hush; brow *= 1 - hush; gx *= 1 - hush; gy *= 1 - hush;
    }
    const model = model0 || modelMatrix(pos, yaw, pitch, h.scale);
    gl.useProgram(headP.p);
    gl.uniformMatrix4fv(headP.u.model, false, model);
    gl.uniform3f(headP.u.morph, blink, smile, brow);
    gl.uniform1i(headP.u.trim, h.trim === false ? 0 : 1);
    gl.uniform1f(headP.u.headGrow, h.grow ? W.grow.by : 1);
    gl.uniform3fv(headP.u.pivot, W.grow.pivot);
    gl.uniform3fv(headP.u.hairTint, HAIR_TINT);
    gl.uniformMatrix3fv(headP.u.eyeRot, false, eyeRotation(gx, gy));
    for (const part of byLayer) {
      const d = part.data;
      if (d.tex === 'hair' && !h.hair) continue;
      // 0 skin, 1 drawn eye, 2 thin hairs, 3 hair, 4 one colour; a game character adds 5 pictured eye, 8 plain picture
      const kind = d.eye ? (d.tex ? 5 : 1) : d.tex === 'brows' || d.tex === 'lashes' ? (W.game ? 8 : 2)
        : d.tex === 'hair' ? 3 : SKINS.includes(d.tex) ? 0 : d.tex ? 8 : 4;
      gl.uniform1i(headP.u.kind, kind);
      gl.uniform1i(headP.u.isEye, d.eye ? 1 : 0);
      if (d.eye) gl.uniform3fv(headP.u.eyeC, d.centre);
      if (d.tex) bind(0, tex[d.tex].t, headP.u.tex);
      if (d.colour) gl.uniform3f(headP.u.flatCol, d.colour[0] / 255, d.colour[1] / 255, d.colour[2] / 255);
      if (kind === 3 || (W.game && (d.tex === 'brows'))) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      if (kind === 2) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
      draw(part);
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.disable(gl.BLEND); gl.depthMask(true);
    }
  };

  const drawBody = (person, time, hush, diveFrame) => {
    let ca = clips[person.clip], cb = ca, a = 0, b = 0, m = 0;
    if (person.clip === 'dive') {
      a = Math.min(ca.count - 1, Math.floor(diveFrame)); b = Math.min(ca.count - 1, a + 1); m = diveFrame - a;
    } else if (ca.count > 1) {
      const f = (time * ca.count / (ca.seconds || 1.05)) % ca.count; a = Math.floor(f); b = (a + 1) % ca.count; m = f - a;
    }
    if (person.clip === 'wave' && hush > 0) {              // the arm comes down through posed frames, so it keeps its length
      const d = clips.lower;
      if (hush < 0.15) { cb = d; b = 0; m = hush / 0.15; }
      else { const x = (hush - 0.15) / 0.85 * (d.count - 1); ca = cb = d; a = Math.min(d.count - 2, Math.floor(x)); b = a + 1; m = x - a; }
    }
    gl.bindVertexArray(bodyVao);
    attrib(0, ca.p, 4, gl.SHORT, true, 8, a * body.verts * 8);
    attrib(7, cb.p, 4, gl.SHORT, true, 8, b * body.verts * 8);
    attrib(1, ca.n, 4, gl.BYTE, true, 4, a * body.verts * 4);
    attrib(8, cb.n, 4, gl.BYTE, true, 4, b * body.verts * 4);
    gl.uniform1f(bodyP.u.mixAB, m);
    gl.uniform3fv(bodyP.u.lo, ca.lo); gl.uniform3fv(bodyP.u.hi, ca.hi);
    gl.uniform3fv(bodyP.u.lo2, cb.lo); gl.uniform3fv(bodyP.u.hi2, cb.hi);
    gl.uniformMatrix4fv(bodyP.u.model, false, modelMatrix(person.pos, person.yaw, 0, person.scale));
    gl.drawElements(gl.TRIANGLES, body.idx[1], gl.UNSIGNED_INT, 0);
  };

  const heads = W.heads;
  const diver = body.people.find(p => p.clip === 'dive');
  const walker = body.people.find(p => p.clip === 'walk');
  const walkTrack = W.walk && view(Float32Array, W.walk.head);       // the walking figure's head goes with its body
  const walkHead = time => {
    const n = clips.walk.count, f = (time * n / clips.walk.seconds) % n, i = Math.floor(f), j = (i + 1) % n, u = f - i;
    const local = new Float32Array(16);
    for (let k = 0; k < 16; k++) local[k] = walkTrack[i * 16 + k] * (1 - u) + walkTrack[j * 16 + k] * u;
    return mul(modelMatrix(walker.pos, walker.yaw, 0, walker.scale), local);
  };
  const diveHead = { name: 'Diver', hair: true, grow: true, trim: !W.game, pos: diver.pos, yaw: diver.yaw, scale: 1 };
  const drawWorld = (vp, eye, clipZ, time, sinceStart, mirrored, hush) => {
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    use(staticP, vp, clipZ, eye);
    bind(0, tex.lightmap.t, staticP.u.lm); bind(1, tex.plaster.t, staticP.u.plaster); bind(2, tex.stone.t, staticP.u.stone);
    gl.uniform2f(staticP.u.means, W.means.plaster, W.means.stone); draw(staticM);
    use(farP, vp, clipZ, eye); bind(0, tex.ground.t, farP.u.ground); gl.uniform1f(farP.u.meanG, W.means.ground); draw(farM);
    use(rockP, vp, clipZ, eye); bind(0, tex.rock.t, rockP.u.tex);
    for (const m of rockM.data.at) { gl.uniformMatrix4fv(rockP.u.model, false, m); draw(rockM); }
    drawDecor(vp, eye, clipZ, time, mirrored);
    use(picP, vp, clipZ, eye); bind(0, tex.views.t, picP.u.tex); draw(picM);
    use(labelP, vp, clipZ, eye); gl.uniform1f(labelP.u.larger, phone() ? 1.7 : 1); draw(labelM);
    use(headP, vp, clipZ, eye);
    for (const h of heads) {
      if (mirrored && h.name !== 'Hero' && h.name !== 'WakeHead') continue;
      drawHead(h, vp, clipZ, eye, time, sinceStart, hush, walkTrack && h.name === W.walk.name ? walkHead(time) : null);
    }
    const diving = state.mode === 'diving' || state.mode === 'site';
    const diveFrame = Math.max(0, Math.min(clips.dive.count - 1, (state.t - marks.enter) / 2));
    if (diving) {
      const i = Math.floor(diveFrame), j = Math.min(clips.dive.count - 1, i + 1), u = diveFrame - i;
      const local = new Float32Array(16);
      for (let k = 0; k < 16; k++) local[k] = headTrack[i * 16 + k] * (1 - u) + headTrack[j * 16 + k] * u;
      drawHead(diveHead, vp, clipZ, eye, time, sinceStart, 0, mul(modelMatrix(diver.pos, diver.yaw, 0, 1), local));
    }
    use(bodyP, vp, clipZ, eye); bind(0, tex.bodyskin.t, bodyP.u.tex);
    gl.uniform1f(bodyP.u.plain, W.game ? 0 : 1);
    for (const person of body.people) {
      if (person.clip === 'dive') { if (diving) drawBody(person, time, 0, diveFrame); }
      else if (Math.hypot(person.pos[0] - eye[0], person.pos[1] - eye[1]) < 70) drawBody(person, time, hush);
    }
    use(flatP, vp, clipZ, eye);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1); draw(clay); gl.disable(gl.POLYGON_OFFSET_FILL);
    use(lineP, vp, clipZ, eye);
    gl.uniform4f(lineP.u.colour, 1.0, 0.95, 0.83, 1);
    gl.bindVertexArray(wire.vao); gl.drawElements(gl.LINES, wire.count, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(pinLines.vao); gl.drawArrays(gl.LINES, 0, pinLines.count);
    use(glowP, vp, clipZ, eye); gl.uniform1f(glowP.u.time, time); draw(glowM);
    use(pearlP, vp, clipZ, eye); gl.uniform1f(pearlP.u.time, time);
    pearls.forEach((m, k) => {
      const at = m.data.at;
      gl.uniform3f(pearlP.u.at, at[0], at[1], at[2] + 0.25 * Math.sin(time * 0.35 + k));
      draw(m);
    });
    use(treeP, vp, clipZ, eye); bind(0, tex.trees.t, treeP.u.tex);
    gl.uniform1f(treeP.u.time, time); gl.uniform2fv(treeP.u.shape, treeShape);
    gl.bindVertexArray(treeVao); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, treeCount);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    // the sky last, only where nothing covers it
    gl.useProgram(skyP.p); gl.bindVertexArray(null);
    gl.uniformMatrix4fv(skyP.u.ivp, false, invert(vp)); gl.uniform3fv(skyP.u.eye, eye);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const lerp = (a, b, u) => a + (b - a) * u;
  const smoother = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * u * (u * (u * 6 - 15) + 10); };
  // where the wordmark stands at this moment: huge on the water, then flying up into the corner of the page
  const placeLogo = (cam, at, fovy, aspect) => {
    const it = state.it, tanH = Math.tan(fovy / 2);
    const hw = 12 * tanH * aspect, S1 = Math.min(2 * hw * (aspect < 0.8 ? 0.93 : 0.76) / L.width, 12 * tanH * 0.6 / L.cap);
    const O1 = [0, AT_I[1], AT_I[2] - S1 * L.cap * 0.5];
    const f = smoother(6.25, 8.35, it);
    if (f <= 0) return { f: 0, S: S1, X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1], O: O1 };
    const fwd = norm(sub(at, cam)), right = norm(cross(fwd, [0, 0, 1])), up = cross(right, fwd);
    // the page's wordmark is drawn from these same outlines: find where its centre line and baseline are on screen
    const box = document.querySelector('#mark svg').getBoundingClientRect(), view = canvas.getBoundingClientRect(), d = 3;
    // The finishing pass bends the picture a little like a wide lens, so aim where that bend will carry the letters home.
    const M = window.FaceOffMark, px = box.width / (M.x1 - M.x0), base = box.top + M.top * px;
    const lens = X => {
      const x = (X - view.left) / view.width - 0.5, y = 0.5 - (base - view.top) / view.height, k = 0.975 + 0.05 * (x * x + y * y);
      return [x * k * 2, y * k * 2];
    };
    const [ax] = lens(box.left), [bx] = lens(box.right), [nx, ny] = lens(box.left - M.x0 * px);
    const S2 = (bx - ax) / 2 / (M.x1 - M.x0) * 2 * d * tanH * aspect;
    const O2 = [0, 1, 2].map(i => cam[i] + fwd[i] * d + right[i] * nx * d * tanH * aspect + up[i] * ny * d * tanH);
    const mix3 = (a, b) => norm([0, 1, 2].map(i => lerp(a[i], b[i], f)));
    const S = Math.exp(lerp(Math.log(S1), Math.log(S2), f));
    const O = [0, 1, 2].map(i => lerp(O1[i], O2[i], f)); O[2] += Math.sin(Math.PI * f) * 0.7;
    return { f, S, X: mix3([1, 0, 0], right), Y: mix3([0, 1, 0], fwd), Z: mix3([0, 0, 1], up), O, flat: smooth(0.55, 0.985, f) };
  };
  const placed = (at, x, z, s = 1) => {                                 // a point of the wordmark, in the world
    const { S, X, Y, Z, O } = at, deep = S * s * (1 - 0.985 * (at.flat || 0));    // no sides showing once it is flat
    return new Float32Array([X[0] * S * s, X[1] * S * s, X[2] * S * s, 0, Y[0] * deep, Y[1] * deep, Y[2] * deep, 0,
      Z[0] * S * s, Z[1] * S * s, Z[2] * S * s, 0, O[0] + (X[0] * x + Z[0] * z) * S, O[1] + (X[1] * x + Z[1] * z) * S, O[2] + (X[2] * x + Z[2] * z) * S, 1]);
  };
  const eyePop = () => {                                                // the eye surfaces gently and settles
    const u = state.it - 3.6, [x, z, r] = L.eye;
    if (u <= 0) return null;
    const v = smoother(0, 1.4, u);
    return { x, z: lerp(-r * 1.6, z, v), w: r * v, h: r * v };
  };
  const drawLogo = (vp, cam, clipZ, at, time) => {
    const it = state.it;
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.useProgram(letterP.p);
    gl.uniformMatrix4fv(letterP.u.vp, false, vp); gl.uniform3fv(letterP.u.eye, cam); gl.uniform1f(letterP.u.clipZ, clipZ);
    gl.uniform1f(letterP.u.time, time); gl.uniform1f(letterP.u.sweep, -2.2 + Math.max(0, it - 4.9) * 3.4);
    gl.uniform3f(letterP.u.base, 0.225, 0.145, 0.29);
    const flat = at.flat || 0;
    gl.uniform1f(letterP.u.flatness, flat); gl.uniform3f(letterP.u.ink, 0.173, 0.122, 0.220);
    for (const g of glyphs) {
      const fill = smooth(g.start + 0.36, g.start + 1.15, it);
      if (fill <= 0) continue;
      gl.uniformMatrix4fv(letterP.u.model, false, placed(at, 0, -0.06 * (1 - smooth(g.start + 0.36, g.start + 1.3, it))));
      gl.uniform1f(letterP.u.fill, fill);
      gl.bindVertexArray(g.mesh.vao); gl.drawElements(gl.TRIANGLES, g.mesh.count, gl.UNSIGNED_INT, 0);
    }
    if (it > 2.1) {                                                     // the red dot swells gently into place
      const u = smooth(2.1, 3.1, it);
      gl.uniformMatrix4fv(letterP.u.model, false, placed(at, L.dot[0], L.dot[1] - (1 - u) * 0.12, Math.max(0.001, u)));
      gl.uniform1f(letterP.u.fill, 1); gl.uniform1f(letterP.u.sweep, -9); gl.uniform3f(letterP.u.base, 0.80, 0.19, 0.16);
      gl.uniform3f(letterP.u.ink, 0.780, 0.204, 0.169);
      gl.bindVertexArray(ball.vao); gl.drawElements(gl.TRIANGLES, ball.count, gl.UNSIGNED_INT, 0);
    }
    const pop = eyePop();
    if (pop) {
      gl.useProgram(eyeP.p); gl.bindVertexArray(noVao);
      gl.uniformMatrix4fv(eyeP.u.vp, false, vp); gl.uniform1f(eyeP.u.clipZ, clipZ);
      const m = placed(at, pop.x, pop.z);
      const proud = 0.05 * at.S * (1 - flat);
      gl.uniform3f(eyeP.u.centre, m[12] - at.Y[0] * proud, m[13] - at.Y[1] * proud, m[14] - at.Y[2] * proud);
      gl.uniform3fv(eyeP.u.right, at.X); gl.uniform3fv(eyeP.u.up, at.Z);
      gl.uniform2f(eyeP.u.size, pop.w * at.S, pop.h * at.S);
      // by the time it lands it is looking exactly where the page's eye looks
      const g = window.FaceOffEye.gaze;
      gl.uniform2f(eyeP.u.look, lerp(state.look[0], g.yaw, flat), lerp(state.look[1], g.pitch, flat));
      gl.uniform1f(eyeP.u.pupil, lerp(lerp(1.4, 0.82, smooth(5.1, 5.6, it)) + 0.18 * smooth(5.9, 6.6, it), g.pupil, flat));
      bind(0, tex.eye.t, eyeP.u.tex);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.BLEND);
    }
    // the construction lines, a piece at a time, fading once the letters are solid
    gl.useProgram(guideP.p);
    gl.uniformMatrix4fv(guideP.u.vp, false, vp); gl.uniformMatrix4fv(guideP.u.model, false, placed(at, 0, 0));
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    const stroke = (m, part, alpha, colour) => {
      const n = Math.floor(m.count / 6 * part) * 6;
      if (n <= 0 || alpha <= 0.01) return;
      gl.uniform4f(guideP.u.colour, colour[0], colour[1], colour[2], alpha);
      gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, n);
    };
    stroke(guides, smooth(0.35, 2.1, it), 0.62 * (1 - smooth(3.3, 4.6, it)), [1.0, 0.97, 0.92]);
    for (const g of glyphs) stroke(g.lines, smooth(g.start - 0.15, g.start + 0.6, it), 1 - smooth(g.start + 1.05, g.start + 1.6, it), [0.62, 0.36, 0.20]);
    gl.depthMask(true); gl.disable(gl.BLEND);
  };
  // ripples where things happen on the water
  const splashes = () => {
    const it = state.it, was = state.wet ?? -1, S = state.logoS || 3.8, y = AT_I[1];
    const at = (t, x, size, depth) => { if (was < t && it >= t) drops.push([x * S, y, size, depth]); };
    for (const g of glyphs) at(g.start + 0.36, g.mid, 0.8, -0.16);
    const say = (t, name, o) => { if (was < t && it >= t) sfx(name, o); }, side = x => x / L.width * 1.3;
    [0.04, 0.42, 0.8].forEach((t, i) => at(t, 0, 2.2 + i * 0.5, -0.22 + i * 0.05));
    say(0.3, 'draw'); glyphs.forEach((g, i) => say(g.start + 0.36, 'letter', { i, x: side(g.mid) }));
    say(2.46, 'dot'); say(3.78, 'pop', { x: side(L.eye[0]) }); say(4.45, 'glance', { x: -0.5 }); say(5.0, 'glance', { x: 0.5 });
    say(RISE, 'rise'); say(LAND, 'land');
    at(2.46, L.dot[0], 0.7, -0.18); at(3.78, L.eye[0], 1.3, -0.4); at(4.35, L.eye[0], 0.8, 0.18);
    at(RISE, 0, 3.0, -0.8); at(RISE + 0.35, 0, 3.6, 0.5);
    state.wet = it;
  };

  const sfx = (name, o) => window.FaceOffSound && window.FaceOffSound.cue(name, o);
  let noted = -1;                                        // the last stop that rang its note
  const stepWater = () => {
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(simP.p); gl.bindVertexArray(null); gl.viewport(0, 0, SIM, SIM);
    const data = new Float32Array(24);
    drops.splice(0, 6).forEach((d, i) => data.set(d, i * 4));
    if (drops.length > 24) drops.splice(0, drops.length - 24);
    for (let pass = 0; pass < 5; pass++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, simB.f);
      bind(0, simA.t, simP.u.prev);
      gl.uniform4fv(simP.u.drop, pass === 0 ? data : new Float32Array(24));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      [simA, simB] = [simB, simA];
    }
  };

  // ------------------------------------------------------------ the frame
  const ripP = compile(flat2d, `
    in vec2 uv; uniform sampler2D was, after; uniform vec2 at; uniform float r, aspect, amp; out vec4 o;
    float wave(float x, float k, float thin){ return sin(x*k)*exp(-pow(x*thin, 2.0)); }
    void main(){
      vec2 A = vec2(aspect, 1.0), d = (uv - at)*A; float l = length(d) + 1e-5, x = l - r;
      float w = wave(x, 62.0, 7.5) + 0.6*wave(l - r*0.68, 58.0, 13.0) + 0.35*wave(l - r*0.40, 55.0, 17.0);
      vec2 q = uv + d/l/A*w*0.030*amp;
      vec3 c = mix(texture(was, q).rgb, texture(after, q).rgb, smoothstep(0.012, -0.012, x));
      c += vec3(1.0, 0.93, 0.97)*(max(w, 0.0)*0.22 + exp(-pow(x*55.0, 2.0))*0.30)*amp;
      o = vec4(c, 1.0);
    }`);
  const copyScreen = to => {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.f);
    gl.blitFramebuffer(0, 0, canvas.width, canvas.height, 0, 0, to.w, to.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  };
  const ripple = () => {
    if (state.ask) {                                     // this frame still shows the old scene: keep it
      const go = state.ask; state.ask = null;
      copyScreen(snap); go.change(); ui.wipeStart(go.into, go.x, go.y); sfx('ripple');
      state.wipe = { since: time, x: go.x, y: go.y, into: go.into };
      return;
    }
    if (!state.wipe) return;
    const { x, y, since } = state.wipe, u = (time - since) / 1.25;
    if (u >= 1 || state.mode !== (state.wipe.into ? 'site' : 'walk')) { state.wipe = null; ui.wipeEnd(); return; }
    copyScreen(fresh);
    const aspect = canvas.width / canvas.height, cx = x / innerWidth, cy = 1 - y / innerHeight;
    const far = Math.hypot(Math.max(cx, 1 - cx) * aspect, Math.max(cy, 1 - cy)) + 0.3;
    const r = far * u * u * (3 - 2 * u);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(null); gl.useProgram(ripP.p);
    bind(0, snap.t, ripP.u.was); bind(1, fresh.t, ripP.u.after);
    gl.uniform2f(ripP.u.at, cx, cy); gl.uniform1f(ripP.u.r, r); gl.uniform1f(ripP.u.aspect, aspect);
    gl.uniform1f(ripP.u.amp, 1 - u * u * 0.85);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ui.wipe(x, y, r * innerHeight);
  };

  const fade = { v: 0 };
  const FRAME = 1000 / 24;
  let last = performance.now(), time = 0, ambient = 0, slow = 0, frames = 0, sinceStart = 0, fps = 60, lastT = 0;
  const ui = window.FaceOffUI;
  let grow = 1e5;
  const RIPPLE = 5.5;                                   // seconds the world takes to ripple in

  // ♻  ONE FRAME. This paints a single picture; it runs again and again, 24 times a second, like film.
  const frame = now => { if (!state.frozen) tick(now); };
  const tick = now => {
    const dt = Math.min(0.05, (now - last) / 1000); frames++; slow += Math.min(100, now - last); last = now;   // a single stall is not a slow computer
    time += dt;
    if (frames >= 36 && !state.fixed && !state.wipe && !state.ask) {      // keep it smooth: a lighter picture on a slow device
      const ms = slow / frames; fps = 1000 / ms; frames = 0; slow = 0;
      const opening_ = state.mode === 'intro' || state.bloom < RIPPLE;
      if (!opening_ || ms > FRAME * 1.6) adapt(ms);
    }
    resize();
    state.fps = fps;
    window.FaceOffSound && window.FaceOffSound.under(state.mode === 'site' ? 1 : 0);

    // under the water: one cheap picture behind the page
    if (state.mode === 'site') {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
      gl.disable(gl.DEPTH_TEST); gl.useProgram(deepP.p); gl.bindVertexArray(null);
      gl.uniform1f(deepP.u.time, time); gl.uniform1f(deepP.u.aspect, canvas.width / canvas.height);
      gl.uniform2f(deepP.u.mouse, pointer.inside ? pointer.x : 0, pointer.inside ? pointer.y : 9);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      ui.update({ t: state.t, station: -1, playing: state.playing, mode: state.mode, pointer });
      ripple();
      return;
    }

    // where we are on the walk
    if (state.mode === 'intro') {
      state.it += dt; state.t = 35 + Math.max(0, state.it - RISE) * FPS; fade.v = 1;
      state.bloom = state.it - RISE;
      splashes();
      if (state.it >= LAND && document.body.classList.contains('intro')) {   // the page fades in under the landing wordmark
        document.body.classList.add('landing'); document.body.classList.remove('intro', 'warming');
      }
      if (state.it > 0.6) document.body.classList.remove('warming');
      if (state.it >= END) finishIntro();
    } else if (state.bloom !== undefined) state.bloom = Math.max(0, state.bloom) + dt;    // skipped early: it still ripples in
    const b = state.bloom;
    grow = b === undefined || b >= RIPPLE ? 1e5 : b < 0 ? -20 : -12 + 320 * Math.pow(b / RIPPLE, 1.7);
    if (state.mode === 'intro') { /* the walk waits for the opening */ }
    else if (state.mode === 'leaving') {
      fade.v -= dt * 3.2;
      if (fade.v <= 0) {
        state.splash = -1; holding = false;
        if (reduced) { state.t = FRAMES - 1; arrive(); return; }
        state.mode = 'diving'; state.t = marks.enter; fade.v = 0; document.body.classList.add('diving'); sfx('leap');
      }
    } else if (state.mode === 'diving') {
      state.t = Math.min(FRAMES - 1, state.t + dt * FPS);
      const hit = marks.enter + W.dive.entry * 2;
      if (state.splash < 0 && state.t >= hit) {
        state.splash = time; sfx('splash');
        drops.push([W.dive.hit[0], W.dive.hit[1], 0.7, -1.3], [W.dive.hit[0] + 0.5, W.dive.hit[1], 0.4, 0.6]);
      }
      if (state.t >= IN) dip();
      fade.v = Math.min(1, fade.v + dt * 2.4);
    } else {
      if (atHome()) { state.t = state.t < 135 ? Math.min(135, state.t + dt * FPS) : 135; }
      else if (state.goal !== null) {
        const d = state.goal - state.t;
        if (reduced) { fade.v = 0; state.t = state.goal; state.goal = null; }
        else {
          state.t += Math.sign(d) * Math.min(Math.abs(d), dt * FPS * Math.max(1.4, Math.abs(d) / 40));
          if (Math.abs(state.goal - state.t) < 0.5) state.goal = null;
        }
        state.idle = 1.2;
      } else if (state.idle > 0) state.idle -= dt;
      else if (state.playing && !state.overview) {
        state.t += dt * FPS;
        if (state.t >= LOOP) state.t = stops[0] + (state.t - LOOP);      // eight has become one: carry on
      }
      fade.v = Math.min(1, fade.v + dt * 1.6);
    }
    // the face has just become the photo: hold the last picture of the face and let it melt away
    if (state.mode === 'walk' && lastT < marks.photo && lastT >= marks.face && state.t >= marks.photo) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, resolved.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, held.f);
      gl.blitFramebuffer(0, 0, main.w, main.h, 0, 0, main.w, main.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      holding = true;
    }
    if (state.mode === 'walk' && !state.overview) {
      const here = stationAt(state.t);
      if (here >= 0 && here !== noted) { noted = here; sfx('station', { k: here }); }
      if (lastT < marks.photo && lastT >= marks.face && state.t >= marks.photo) sfx('become');
    }
    lastT = state.t;
    const keep = holding && state.t >= marks.photo && state.t < marks.photo + 30 ? 1 - smooth(marks.photo + 2, marks.photo + 29, state.t) : 0;
    const hush = state.t >= marks.face && state.t < marks.photo ? smooth(marks.face, marks.face + 36, state.t) : 0;

    sinceStart = state.t < INTRO ? state.t : Math.max(sinceStart + dt * FPS, INTRO + 2);

    updateFace(dt, time);
    ambient -= dt;
    if (ambient < 0 && state.mode === 'intro' && state.it < RISE) {
      ambient = 0.35 + Math.random() * 0.5;
      drops.push([(Math.random() - 0.5) * 16, AT_I[1] + (Math.random() - 0.6) * 9, 0.35, -0.04]);
    }
    if (ambient < 0) {                                     // the water is never quite still
      ambient = 0.5 + Math.random() * 0.8;
      const s = W.stations[Math.floor(Math.random() * 8)].pos;
      const a = Math.random() * 6.283;
      drops.push([s[0] + Math.cos(a) * 1.9, s[1] + Math.sin(a) * 1.9, 0.45, -0.05]);
      if (sinceStart > 20 && sinceStart < 96) drops.push([Math.cos(a) * 3.6, Math.sin(a) * 3.6, 0.9, -0.3]);
    }
    stepWater();

    // the camera, leaning a little with the pointer
    let [eye, at, lens] = sample(state.t);
    state.over += ((state.overview ? 1 : 0) - state.over) * Math.min(1, dt * 2.4);
    if (state.over > 0.001) {
      const k = smooth(0, 1, state.over);
      eye = eye.map((v, i) => v + (TOP[i] - v) * k); at = at.map((v, i) => v + ([0, -1, 0][i] - v) * k); lens += (30 - lens) * k;
    }
    if (state.mode === 'intro') {
      const w = smoother(RISE, RISE + 2.8, state.it);
      eye = EYE_I.map((v, i) => lerp(v, eye[i], w)); at = AT_I.map((v, i) => lerp(v, at[i], w));
    }
    // looking around the head at home: the whole view turns about it, so it stays where it is on the screen
    const homely = atHome() ? 1 : 0, key = c => view_.keys.has(c) ? 1 : 0;
    view_.yaw = within(view_.yaw + (key('KeyD') - key('KeyA')) * dt * 0.7 * homely, -YAW(), YAW());
    view_.pitch = within(view_.pitch + (key('KeyW') - key('KeyS')) * dt * 0.35 * homely, LOW, HIGH);
    const mouse = pointer.inside && !reduced && !press ? 1 : 0;
    view_.x += (homely * (view_.yaw + pointer.x * 0.17 * mouse) - view_.x) * Math.min(1, dt * 3);
    view_.y += (homely * within(view_.pitch + pointer.y * 0.06 * mouse, LOW, HIGH) - view_.y) * Math.min(1, dt * 3);
    if (Math.abs(view_.x) + Math.abs(view_.y) > 1e-4) {
      const c = Math.cos(view_.x), s = Math.sin(view_.x), cp = Math.cos(-view_.y), sp = Math.sin(-view_.y);
      const spin = v => [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
      const side = spin(norm([PIVOT[1] - eye[1], eye[0] - PIVOT[0], 0]));       // the level line across the view
      const turn = p => {
        const v = spin(sub(p, PIVOT)), x = cross(side, v), d = (side[0] * v[0] + side[1] * v[1] + side[2] * v[2]) * (1 - cp);
        return v.map((q, i) => PIVOT[i] + q * cp + x[i] * sp + side[i] * d);
      };
      eye = turn(eye); at = turn(at);
    }
    const forward = norm(sub(at, eye)), right = norm(cross(forward, [0, 0, 1]));
    const lean = pointer.inside && !reduced && (state.mode === 'walk' || state.mode === 'intro') ? 1 - Math.max(hush, keep) : 0;
    camera = camera || { sx: 0, sy: 0 };
    camera.sx += (pointer.x * lean - camera.sx) * Math.min(1, dt * 2);
    camera.sy += (pointer.y * lean - camera.sy) * Math.min(1, dt * 2);
    const still = 1 - Math.max(hush, keep);
    eye = [eye[0] + right[0] * camera.sx * 0.28 * still, eye[1] + right[1] * camera.sx * 0.28 * still, eye[2] + camera.sy * 0.14 * still];
    const aspect = canvas.width / canvas.height;
    // narrow windows: the words sit underneath, so the exhibit is framed in the middle and higher up
    const k = stationAt(state.t), words = underWords() && k >= 0 && !(state.t >= marks.photo && state.t < marks.photo + 34);
    state.narrow = (state.narrow || 0) + ((words ? 1 : 0) - (state.narrow || 0)) * Math.min(1, dt * 3);
    if (k >= 0) state.lastStation = k;
    if (state.narrow > 0.01) {
      const p = W.stations[state.lastStation].pos, l = Math.hypot(p[0], p[1]);
      at = [at[0] - p[0] / l * 1.05 * state.narrow, at[1] - p[1] / l * 1.05 * state.narrow, at[2] - 0.85 * state.narrow];
    }
    // the lens: a narrow window widens every lens by the same amount, so the face and the photo still match
    const tall = Math.min(Math.tan(0.625), Math.tan(Math.atan(0.3375)) * 1.5 / Math.max(aspect, 0.45)) / 0.3375;
    const fovy = 2 * Math.atan(18 / lens * 9 / 16 * (aspect < 1.5 ? tall : 1));
    const proj = perspective(fovy, aspect, 0.15, 500);
    const vp = mul(proj, lookAt(eye, at));
    camera.eye = eye; camera.inverse = invert(vp);

    const logo = state.mode === 'intro' && state.it < END ? placeLogo(eye, at, fovy, aspect) : null;
    if (logo) {
      state.logoS = logo.f === 0 ? logo.S : state.logoS;
      // the eye looks one way, then the other, then at you
      const it = state.it, want = it < 4.45 ? [0, 0.08] : it < 5.0 ? [-0.55, 0.06] : it < 5.5 ? [0.55, -0.05]
        : [pointer.inside ? pointer.x * 0.45 : 0, pointer.inside ? -pointer.y * 0.3 : 0];
      state.look = state.look.map((v, i) => v + (want[i] - v) * Math.min(1, dt * 11));
    }

    // 1. the reflection: the same world, upside down
    turn ^= 1;
    if (tier < 2 || turn || stale) {
      stale = false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, refl.f); gl.viewport(0, 0, refl.w, refl.h);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      const mirror = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1]);
      drawWorld(mul(vp, mirror), [eye[0], eye[1], -eye[2]], -0.02, time, sinceStart, true, hush);
      if (logo && logo.f < 0.5) drawLogo(mul(vp, mirror), [eye[0], eye[1], -eye[2]], -0.02, logo, time);
    }

    // 2. the world and the water
    gl.bindFramebuffer(gl.FRAMEBUFFER, main.f); gl.viewport(0, 0, main.w, main.h);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    drawWorld(vp, eye, -100, time, sinceStart, false, hush);
    if (logo && logo.f < 0.01) drawLogo(vp, eye, -100, logo, time);
    if (eye[2] > 0.02) {
      use(waterP, vp, 0, eye); gl.bindVertexArray(null);
      gl.uniform1f(waterP.u.time, time); gl.uniform2f(waterP.u.screen, main.w, main.h);
      bind(0, refl.t, waterP.u.refl); bind(1, simA.t, waterP.u.sim);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    if (state.splash >= 0 && state.mode === 'diving') {
      gl.useProgram(sprayP.p); gl.bindVertexArray(sprayVao);
      gl.uniformMatrix4fv(sprayP.u.vp, false, vp); gl.uniform3f(sprayP.u.hit, W.dive.hit[0], W.dive.hit[1], 0);
      gl.uniform1f(sprayP.u.since, time - state.splash); gl.uniform1f(sprayP.u.size, main.h * 0.075);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.drawArrays(gl.POINTS, 0, 420);
      gl.depthMask(true); gl.disable(gl.BLEND);
    }
    // specks of light in the air
    gl.useProgram(moteP.p); gl.bindVertexArray(moteVao);
    gl.uniformMatrix4fv(moteP.u.vp, false, vp); gl.uniform3fv(moteP.u.eye, eye); gl.uniform3fv(moteP.u.ahead, forward);
    gl.uniform1f(moteP.u.time, time); gl.uniform1f(moteP.u.size, main.h * 0.075);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.drawArrays(gl.POINTS, 0, 520);
    gl.depthMask(true); gl.disable(gl.BLEND);
    const resolve = what => {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, main.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, resolved.f);
      gl.blitFramebuffer(0, 0, main.w, main.h, 0, 0, main.w, main.h, what, gl.NEAREST);
    };
    resolve(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    // once it leaves the water the wordmark passes over everything; the depth kept above stays the world's, for the focus
    let crisp = null;
    if (logo && logo.f >= 0.01) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, main.f); gl.clear(gl.DEPTH_BUFFER_BIT); drawLogo(vp, eye, -100, logo, time); resolve(gl.COLOR_BUFFER_BIT);
      const xs = [], ys = [];
      for (const [x, z] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) {
        const m = placed(logo, x * (L.width / 2 + 0.05), z * L.cap * 1.12 - 0.03);
        const w = vp[3] * m[12] + vp[7] * m[13] + vp[11] * m[14] + vp[15];
        xs.push(0.5 + 0.5 * (vp[0] * m[12] + vp[4] * m[13] + vp[8] * m[14] + vp[12]) / w);
        ys.push(0.5 + 0.5 * (vp[1] * m[12] + vp[5] * m[13] + vp[9] * m[14] + vp[13]) / w);
      }
      const lo = [Math.min(...xs), Math.min(...ys)], hi = [Math.max(...xs), Math.max(...ys)];
      crisp = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2];
    }

    // 3. glow, softness, lens
    gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(null);
    gl.useProgram(blurP.p);
    const blur = (from, to, x, y, threshold) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, to.w, to.h);
      bind(0, from.t, blurP.u.tex); gl.uniform2f(blurP.u.dir, x / to.w, y / to.h); gl.uniform1f(blurP.u.threshold, threshold);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    blur(resolved, softA, 1, 0, 0); blur(softA, soft, 0, 1, 0);
    blur(resolved, glowA, 1, 0, 0.80); blur(glowA, glowB, 0, 1, 0);
    blur(glowB, glowA, 2.2, 0, 0); blur(glowA, glowB, 0, 2.2, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(postP.p);
    bind(0, resolved.t, postP.u.tex); bind(1, glowB.t, postP.u.bloom); bind(2, held.t, postP.u.held);
    bind(3, soft.t, postP.u.soft); bind(4, resolved.dt, postP.u.depth); bind(5, mistTex, postP.u.mist);
    gl.uniformMatrix4fv(postP.u.inv, false, camera.inverse); gl.uniform3fv(postP.u.from, eye);
    state.still = (state.still ?? 1) + ((state.atHome && !state.overview ? 1 : 0) - (state.still ?? 1)) * Math.min(1, dt * 2);
    gl.uniform1f(postP.u.still, state.still);
    state.mist = (state.mist ?? 1) + ((tier ? 0 : 1) - (state.mist ?? 1)) * Math.min(1, dt * 2);
    gl.uniform1f(postP.u.thick, (state.bloom === undefined ? 1 : smooth(0.6, 4.6, state.bloom)) * (1 - 0.8 * hush) * (1 - keep) * (1 - state.over) * state.mist);
    gl.uniform1i(postP.u.rayStep, tier ? 3 : 1); gl.uniform1f(postP.u.tidy, phone() ? 1 : 0);
    gl.uniform1f(postP.u.time, time); gl.uniform1f(postP.u.under, smooth(1.3, -0.5, eye[2]) * (eye[2] < 0.6 ? 1 : 0));
    gl.uniform1f(postP.u.fade, Math.max(0, fade.v)); gl.uniform1f(postP.u.aspect, aspect); gl.uniform1f(postP.u.keep, keep);
    gl.uniform1f(postP.u.focus, Math.hypot(...sub(at, eye)));
    gl.uniform1f(postP.u.veil, state.mode === 'intro' ? smooth(0.05, 1.3, state.it) : 1);
    gl.uniform1f(postP.u.warp, state.mode === 'leaving' ? Math.min(1, Math.max(0, 1 - fade.v))
      : state.mode === 'diving' ? Math.max(0, 1 - (state.t - marks.enter) / 12) : 0);
    state.cx += ((pointer.x + 1) / 2 - state.cx) * Math.min(1, dt * 12);
    state.cy += ((pointer.inside ? (pointer.y + 1) / 2 : -1) - state.cy) * Math.min(1, dt * 12);
    gl.uniform2f(postP.u.res, canvas.width, canvas.height);
    // a ring through the air when the eye lands and when the world starts to rise
    let rr = 0, rs = 0, rx = 0.5, ry = 0.5;
    if (state.mode === 'intro') {
      const land = state.it - 4.1, rise = state.it - RISE;
      if (rise > 0) { rr = rise * 0.75; rs = Math.exp(-rise * 1.7); }
      else if (land > 0 && logo) {
        const m = placed(logo, L.eye[0], L.eye[1]);
        const w = vp[3] * m[12] + vp[7] * m[13] + vp[11] * m[14] + vp[15];
        rx = 0.5 + 0.5 * (vp[0] * m[12] + vp[4] * m[13] + vp[8] * m[14] + vp[12]) / w;
        ry = 0.5 + 0.5 * (vp[1] * m[12] + vp[5] * m[13] + vp[9] * m[14] + vp[13]) / w;
        rr = land * 0.8; rs = 0.55 * Math.exp(-land * 3.2);
      }
    }
    gl.uniform2f(postP.u.ring, rr, rs); gl.uniform2f(postP.u.ringAt, rx, ry);
    gl.uniform4fv(postP.u.crisp, crisp || [0, 0, 0, 0]); gl.uniform1f(postP.u.crispness, crisp ? smooth(0, 0.3, logo.f) : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    ui && ui.update({ t: state.t, station: state.overview ? -1 : k, playing: state.playing, mode: state.mode,
      intro: state.atHome && !state.overview && (state.mode === 'walk' || (state.mode === 'intro' && state.it >= LAND)), home: atHome(), pointer });
    ripple();
  };

  window.FaceOffWalk = {
    next, back, enter, jump, home, skip, surface, replay, skipIntro: finishIntro,
    toggle() { state.playing = !state.playing; state.idle = 0; },
    walk() { surface(); start(); },
    wheel() { if (state.mode === 'walk') { state.overview = !state.overview; state.goal = null; } },
    station(i) { surface(); goTo(stops[i] + 30); },
    seek(t, play = false) { if (state.mode !== 'walk') surface(); state.atHome = false; state.t = t; state.goal = null; state.playing = play; state.idle = 0; },
    marks,
    // for checks: draw one stop of the walk now, even in a window that is not being painted
    still(t, frames = 3) {
      this.seek(t); fade.v = 1; lastT = t; holding = false; document.body.classList.add('instant');
      state.narrow = underWords() && stationAt(t) >= 0 ? 1 : 0; sinceStart = t < INTRO ? t : INTRO + 200;
      for (let i = 0; i < frames; i++) { last = performance.now() - 33; tick(performance.now()); fade.v = 1; }
    },
    // for checks: stop the clock, or show one moment of the opening
    freeze(v = true) { state.frozen = v; last = performance.now(); },
    introAt(sec) { this.freeze(); replay(); this.step(Math.ceil(sec / 0.04), 40); return this.info; },
    // for recording: keep one picture size however long a frame takes
    fixSize(v) { state.fixed = true; scale = v; },
    // for checks: run the clock forward by hand
    step(n = 1, ms = 33) { for (let i = 0; i < n; i++) { last = performance.now() - ms; tick(performance.now()); } return this.info; },
    // milliseconds for one full frame at the present size, waiting for the graphics card to finish
    bench(n = 40) {
      const px = new Uint8Array(4), run = () => { last = performance.now() - 16; tick(performance.now()); };
      run(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const s = performance.now();
      for (let i = 0; i < n; i++) run();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      frames = 0; slow = 0;
      return { ms: (performance.now() - s) / n, width: canvas.width, height: canvas.height };
    },
    get info() { return { t: state.t, fps: state.fps, scale, playing: state.playing, mode: state.mode, it: state.it }; },
  };

  Promise.all(Object.values(tex).map(t => t.ready)).then(() => {
    if (linked) jump(linked);
    else if (opening) { tick(performance.now()); state.it = 0; drops.length = 0; }   // the slow first frame happens under the cover
    ui.loaded(() => {
      document.body.classList.add('ready');
      last = performance.now(); window.every24(frame);
    });
  });
})();
