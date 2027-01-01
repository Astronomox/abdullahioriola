// Project screenshots seen through water. One height field covers the whole
// gallery, so a ripple started on one card travels into the next.
import * as THREE from 'three';

const V = 'varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
const SIM = /* glsl */`
precision highp float; varying vec2 vUv;
uniform sampler2D uH; uniform vec2 uPx, uA, uB; uniform float uAsp, uForce, uRad;
float seg(vec2 p, vec2 a, vec2 b){ vec2 pa = p-a, ba = b-a; float h = clamp(dot(pa,ba)/max(dot(ba,ba),1e-6),0.,1.); return length(pa-ba*h); }
void main(){
  vec2 s = texture2D(uH, vUv).rg;
  float n = texture2D(uH, vUv+vec2(0,uPx.y)).r + texture2D(uH, vUv-vec2(0,uPx.y)).r
          + texture2D(uH, vUv+vec2(uPx.x,0)).r + texture2D(uH, vUv-vec2(uPx.x,0)).r;
  float h = (n * .5 - s.g) * .982;
  vec2 k = vec2(uAsp, 1.); float d = seg(vUv*k, uA*k, uB*k) / uRad;
  h -= uForce * exp(-d*d);
  gl_FragColor = vec4(clamp(h, -2., 2.), s.r, 0., 1.);
}`;
const CARD_V = /* glsl */`
uniform vec4 uRect; uniform vec2 uView; varying vec2 vUv, vScreen;
void main(){ vUv = position.xy + .5; vec2 px = uRect.xy + vec2(vUv.x, 1.-vUv.y) * uRect.zw;
  vScreen = vec2(px.x / uView.x, 1. - px.y / uView.y); gl_Position = vec4(vScreen * 2. - 1., 0., 1.); }`;
const CARD_F = /* glsl */`
precision highp float; varying vec2 vUv, vScreen;
uniform sampler2D uMap, uH; uniform vec2 uPx, uView; uniform vec4 uRect, uRad; uniform float uPull, uShow, uImg, uHover;
float box(vec2 p, vec2 b, vec4 r){ r.xy = p.x > 0. ? r.xy : r.zw; r.x = p.y > 0. ? r.x : r.y; vec2 q = abs(p)-b+r.x; return min(max(q.x,q.y),0.)+length(max(q,0.))-r.x; }
void main(){
  float hx = texture2D(uH, vScreen+vec2(uPx.x,0)).r - texture2D(uH, vScreen-vec2(uPx.x,0)).r;
  float hy = texture2D(uH, vScreen+vec2(0,uPx.y)).r - texture2D(uH, vScreen-vec2(0,uPx.y)).r;
  vec2 g = vec2(hx, hy);
  // cover fit, anchored to the top of the page
  float ra = uRect.z / uRect.w; vec2 uv = vUv;
  if (ra > uImg) { float k = uImg / ra; uv.y = 1. - (1. - uv.y) * k; } else { float k = ra / uImg; uv.x = .5 + (uv.x - .5) * k; }
  uv = (uv - .5) * mix(1., .955, uHover) + .5;
  uv = (uv - .5) * mix(.86, 1., uShow) + .5;
  uv.x += uPull * sin(vUv.y * 3.14159) * .9;
  vec2 o = g * .22; float ca = .22 + abs(uPull) * 2.;
  vec2 lo = vec2(.001), hi = vec2(.999);
  vec3 c = vec3(
    texture2D(uMap, clamp(uv + o * (1. + ca) + vec2(uPull*.22,0), lo, hi)).r,
    texture2D(uMap, clamp(uv + o, lo, hi)).g,
    texture2D(uMap, clamp(uv + o * (1. - ca) - vec2(uPull*.22,0), lo, hi)).b);
  vec3 n = normalize(vec3(-g * 5., 1.)), l = normalize(vec3(-.45, .7, .62));
  float spec = pow(max(dot(reflect(-l, n), vec3(0,0,1)), 0.), 60.);
  float slope = clamp(length(g) * 4., 0., 1.);
  c = mix(c * mix(.8, 1., uHover), c, .15) + spec * slope * .7 - slope * .07;
  float a = smoothstep(.75, -.75, box((vUv-.5)*uRect.zw, uRect.zw*.5, uRad)) * uShow;
  gl_FragColor = vec4(clamp(c, 0., 1.) * a, a);
}`;

export function startLiquid(opts) {
  const sticky = document.getElementById('hProjectsSticky');
  const media = [...document.querySelectorAll('.h-card-media')];
  if (!sticky || !media.length) return null;
  const canvas = document.createElement('canvas');
  canvas.className = 'liquid'; canvas.setAttribute('aria-hidden', 'true');
  const r = new THREE.WebGLRenderer({ canvas, alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' });
  if (!r.extensions.has('EXT_color_buffer_float') && !r.extensions.has('EXT_color_buffer_half_float')) { r.dispose(); return null; }
  r.outputColorSpace = THREE.LinearSRGBColorSpace; r.autoClear = false; r.setClearColor(0, 0);
  sticky.appendChild(canvas);

  const cam = new THREE.Camera(), sim = new THREE.Scene(), view = new THREE.Scene();
  const target = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  let a = target(), b = target();
  const su = { uH: { value: null }, uPx: { value: new THREE.Vector2() }, uA: { value: new THREE.Vector2() }, uB: { value: new THREE.Vector2() }, uAsp: { value: 1 }, uForce: { value: 0 }, uRad: { value: .03 } };
  const quad = new THREE.PlaneGeometry(2, 2), unit = new THREE.PlaneGeometry(1, 1);
  const full = new THREE.Mesh(quad, new THREE.ShaderMaterial({ vertexShader: V, fragmentShader: SIM, uniforms: su, depthTest: false }));
  full.frustumCulled = false; sim.add(full);

  const shared = { uH: { value: null }, uPx: su.uPx, uView: { value: new THREE.Vector2() }, uPull: { value: 0 } };
  const cards = media.map(el => {
    const img = el.querySelector('img');
    const u = { ...shared, uMap: { value: null }, uRect: { value: new THREE.Vector4() }, uRad: { value: new THREE.Vector4() }, uShow: { value: 0 }, uImg: { value: 1.6 }, uHover: { value: opts.touch ? 1 : 0 } };
    const m = new THREE.Mesh(unit, new THREE.ShaderMaterial({ vertexShader: CARD_V, fragmentShader: CARD_F, uniforms: u, transparent: true, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
    m.frustumCulled = false; m.visible = false; view.add(m);
    const c = { el, img, u, m, card: el.closest('.h-card'), hover: false };
    c.card.addEventListener('pointerenter', () => { c.hover = true; }); c.card.addEventListener('pointerleave', () => { c.hover = false; });
    c.card.addEventListener('focus', () => { c.hover = true; }); c.card.addEventListener('blur', () => { c.hover = false; });
    img.loading = 'eager';
    img.decode().then(() => {
      const t = new THREE.Texture(img); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; t.needsUpdate = true;
      u.uMap.value = t; u.uImg.value = img.naturalWidth / img.naturalHeight; r.initTexture(t); c.ready = true;
    }).catch(() => {}); // the plain <img> simply stays visible
    return c;
  });

  let W = 0, H = 0, lastLeft = null, pull = 0, acc = 0, ambient = 1.2, on = false;
  const drops = [], last = { x: 0, y: 0, t: 0 };
  function size() {
    W = sticky.clientWidth; H = sticky.clientHeight;
    r.setPixelRatio(Math.min(devicePixelRatio || 1, opts.touch ? 2 : 1.75)); r.setSize(W, H, false);
    const k = Math.min(1, 460 / Math.max(W, H)); const w = W * k | 0, h = H * k | 0;
    a.setSize(w, h); b.setSize(w, h); su.uPx.value.set(1 / w, 1 / h); su.uAsp.value = W / H; shared.uView.value.set(W, H);
  }
  size();
  new ResizeObserver(size).observe(sticky);

  sticky.addEventListener('pointermove', e => {
    const box = sticky.getBoundingClientRect(), x = (e.clientX - box.left) / W, y = 1 - (e.clientY - box.top) / H, now = performance.now();
    if (now - last.t < 120) {
      const d = Math.hypot((x - last.x) * W, (y - last.y) * H);
      if (d > 1) drops.push([last.x, last.y, x, y, Math.min(.16, .018 + d * .0022), .026]);
    }
    last.x = x; last.y = y; last.t = now;
  }, { passive: true });
  sticky.addEventListener('pointerdown', e => {
    const box = sticky.getBoundingClientRect(), x = (e.clientX - box.left) / W, y = 1 - (e.clientY - box.top) / H;
    drops.push([x, y, x, y, .55, .04]);
  }, { passive: true });

  return {
    canvas,
    frame(dt) {
      const box = sticky.getBoundingClientRect(), vis = box.top < innerHeight && box.bottom > 0;
      if (!vis) { if (on) { on = false; lastLeft = null; } return; }
      on = true;
      // the gallery's own speed drags the image
      const left = cards[0].el.getBoundingClientRect().left;
      const speed = lastLeft === null ? 0 : (left - lastLeft) / Math.max(dt, .001); lastLeft = left;
      pull += (Math.max(-.07, Math.min(.07, speed * -.000028)) - pull) * Math.min(1, dt * 9); shared.uPull.value = pull;

      let centre = null, best = 1e9;
      for (const c of cards) {
        const q = c.el.getBoundingClientRect(), x = q.left - box.left, y = q.top - box.top;
        const seen = c.ready && q.right > -40 && q.left < W + 40; c.m.visible = !!seen;
        if (!seen) continue;
        if (!c.swapped) { c.swapped = true; c.img.style.opacity = 0; }
        c.u.uRect.value.set(x, y, q.width, q.height);
        const rad = c.rad ??= parseFloat(getComputedStyle(c.el).borderTopLeftRadius) || 0;
        c.u.uRad.value.set(rad, 0, rad, 0);
        c.u.uShow.value += (1 - c.u.uShow.value) * Math.min(1, dt * 5);
        if (!opts.touch) c.u.uHover.value += ((c.hover ? 1 : 0) - c.u.uHover.value) * Math.min(1, dt * 7);
        const off = Math.abs(x + q.width / 2 - W / 2); if (off < best) { best = off; centre = { x, y, w: q.width, h: q.height }; }
      }
      // now and then something surfaces on its own
      ambient -= dt;
      if (ambient < 0 && centre && performance.now() - last.t > 900) {
        ambient = 2.6 + Math.random() * 2; const x = (centre.x + centre.w * (.2 + Math.random() * .6)) / W, y = 1 - (centre.y + centre.h * (.25 + Math.random() * .5)) / H;
        drops.push([x, y, x, y, .22, .03]);
      }
      acc = Math.min(acc + dt, .05); let steps = 0;
      while ((acc >= 1 / 90 || drops.length) && steps < 5) {
        acc = Math.max(0, acc - 1 / 90); steps++;
        const d = drops.shift();
        if (d) { su.uA.value.set(d[0], d[1]); su.uB.value.set(d[2], d[3]); su.uForce.value = d[4]; su.uRad.value = d[5]; } else su.uForce.value = 0;
        su.uH.value = a.texture; r.setRenderTarget(b); r.render(sim, cam); [a, b] = [b, a];
      }
      shared.uH.value = a.texture;
      r.setRenderTarget(null); r.clear(); r.render(view, cam);
    },
    remeasure() { for (const c of cards) c.rad = undefined; },
  };
}
