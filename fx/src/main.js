import * as THREE from 'three';
import { Cube, SCRAMBLED_AT, SOLVED_AT } from './cube.js';
import { makeStudio, light } from './finishes.js';
import { Field } from './field.js';
import { startLiquid } from './liquid.js';

const root = document.documentElement, $ = id => document.getElementById(id);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const damp = (a, b, k, dt) => mix(a, b, 1 - Math.exp(-k * dt));
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(hover: none)').matches;

// Two lights per section. Projects borrow each product's own colour.
const LIGHT = {
  heroScroll: ['#3f63ff', '#ffb02e'], about: ['#12b9a8', '#3a62ff'], experience: ['#3a62ff', '#14b8b0'],
  'projects-more': ['#ff8a3c', '#3a62ff'], 'client-work': ['#ff8a3c', '#3a62ff'], skills: ['#14b8b0', '#8fd14f'],
  education: ['#ffb02e', '#ff5d5d'], contact: ['#ff6a4d', '#3a62ff'], cubeStage: ['#3f63ff', '#ff5d7a'],
};
const PROJECT = [['#b6f04a', '#3ddc84'], ['#8b5cf6', '#ffc23d'], ['#c9d3e6', '#5b7cff'], ['#8f7bff', '#c6e04a'], ['#25b868', '#c89b2b'], ['#ff7a1a', '#ffb066'], ['#8a63ff', '#ff6bd6']];
const col = h => new THREE.Color(h);

function start() {
  const canvas = document.createElement('canvas');
  canvas.id = 'fx'; canvas.setAttribute('aria-hidden', 'true');
  let r;
  try { r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' }); }
  catch { return false; }
  document.body.prepend(canvas);
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.42;

  const scene = new THREE.Scene(), field = new Field(scene), cube = new Cube();
  scene.environment = makeStudio(r);
  scene.add(cube.root);
  const key = new THREE.DirectionalLight(0xffffff, 1.5), rim = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(-5, 6, 7); rim.position.set(7, 1.5, -2.5); scene.add(key, rim);

  const FOV = 20, DIST = 30, cam = new THREE.PerspectiveCamera(FOV, 1, 1, 100); cam.position.z = DIST;
  const worldH = 2 * DIST * Math.tan(FOV * Math.PI / 360);

  const hit = document.createElement('div'); hit.id = 'cubeHit'; hit.setAttribute('aria-hidden', 'true'); document.querySelector('.wrap').appendChild(hit); // shares the page's stacking order, so buttons stay on top
  const el = { hero: $('heroScroll'), slot: $('heroCube'), about: $('about'), tile: document.querySelector('.about-cube'), exp: $('experience'), gallery: $('hProjectsOuter'), more: $('projects-more'), stage: $('cubeStage'), wrap: document.querySelector('.wrap') };
  const solveBtn = $('cubeSolve');
  const sections = Object.keys(LIGHT).map(id => ({ el: $(id), c: LIGHT[id].map(col) })).filter(s => s.el);
  const projects = PROJECT.map(p => p.map(col));

  let W, H, small, dock, dpr = touch ? Math.min(devicePixelRatio || 1, 2) : clamp(devicePixelRatio || 1, 1.5, 2), fieldK, quiet = 0;
  function size() {
    W = root.clientWidth; H = touch ? Math.max(innerHeight, H || 0) : innerHeight;
    if (touch && Math.abs(innerWidth - (size.w || 0)) > 2) { H = innerHeight; size.w = innerWidth; }
    small = W <= 760; field.u.uOff.value = small ? .55 : 0; // on a narrow screen, look at the lit part of the water
    const gutter = (W - 660) / 2;
    dock = W >= 1120 ? { x: W - gutter / 2 + 4, s: Math.min(gutter * .5, 270) } : null;
    r.setPixelRatio(dpr); r.setSize(W, H, false); canvas.style.height = H + 'px';
    fieldK = touch ? .3 : .42; field.resize(W, H, fieldK);
    cam.aspect = W / H; cam.updateProjectionMatrix();
  }
  size(); addEventListener('resize', size);

  // --- where the cube wants to be, in pixels ---
  const P = { x: 0, y: 0, s: 0 };
  let first = true;
  function place() {
    const heroTop = el.hero.getBoundingClientRect().top, run = el.hero.offsetHeight - innerHeight, p = clamp(-heroTop / run);
    const vh = innerHeight, slot = el.slot.offsetWidth;
    const big = small ? Math.min(W * .62, vh * .36) : Math.min(vh * .5, W * .36);
    let x, y, s;
    const travel = smooth(.04, .9, p);
    if (small) { x = W / 2; y = vh * .5; s = big * smooth(.3, .85, p); }
    else {
      const sx = (W + Math.min(1200, W)) / 2 - 24 - slot / 2;
      x = mix(sx, W / 2, travel); y = vh / 2; s = mix(slot * .62, big, travel);
    }
    // past the hero
    const end = heroTop + el.hero.offsetHeight; // px from viewport top to hero's end
    const leave = clamp(1 - (end - vh * .0) / vh); // 0 while pinned, 1 when the hero is gone
    const st = el.stage.getBoundingClientRect(), stS = Math.min(W * (small ? .58 : .4), st.height * .5);
    if (leave > 0) {
      if (dock) {
        const k = smooth(0, .9, leave);
        x = mix(x, dock.x, k); s = mix(s, dock.s, k); y = mix(y, vh * .52, k);
        const g = el.gallery.getBoundingClientRect();
        if (g.top < vh && g.bottom > 0) y -= (1 - clamp(g.top / vh)) * vh * .95;     // scrolls off as the gallery arrives
        if (g.top <= 0) { y = vh * .52 + clamp(g.bottom / vh) * vh * .95; }          // and returns beneath it
      } else if (small && el.tile) {
        const t = el.tile.getBoundingClientRect(), k = smooth(.05, .85, leave);
        x = mix(x, t.left + t.width / 2, k); y = mix(end - vh * .5, t.top + t.height / 2, k); s = mix(s, t.width * .66, k);
      } else { y = end - vh * .5; s *= 1 - smooth(.35, .95, leave); }
      if (st.top < vh) {
        const k = dock ? smooth(0, .75, (vh - st.top) / vh) : 1;
        const sx = st.left + st.width / 2, sy = st.top + st.height * .44;
        x = mix(x, sx, k); y = mix(y, sy, k); s = mix(s, stS, k);
      }
    }
    P.x = x; P.y = y; P.s = s;
    // progress through scramble, then solution
    const stageIn = clamp((vh - st.top) / Math.min(st.height, vh) * 1.12 - .12);
    let at;
    if (leave <= 0) at = smooth(.02, .95, p) * SCRAMBLED_AT;
    else if (!dock) at = SCRAMBLED_AT + (SOLVED_AT - SCRAMBLED_AT) * clamp((stageIn - .3) / .6);
    else {
      const e = el.exp.getBoundingClientRect(), m = el.more.getBoundingClientRect(), mid = vh * .6, n = SOLVED_AT - SCRAMBLED_AT;
      const a = clamp((mid - e.top) / e.height), b = clamp((mid - m.top) / (st.top - m.top + vh * .2));
      at = SCRAMBLED_AT + n * (a * .42 + b * .58);
      if (stageIn > .92) at = SOLVED_AT;
    }
    return { at, p, leave, stageIn };
  }

  // --- light ---
  const A = LIGHT.heroScroll.map(col)[0], B = LIGHT.heroScroll.map(col)[1];
  function relight(dt) {
    const mid = innerHeight * .5; let want = sections[0].c, g = el.gallery.getBoundingClientRect();
    if (g.top < mid && g.bottom > mid) {
      const i = Math.round(clamp(-g.top / Math.max(1, g.height - innerHeight)) * (projects.length - 1)); want = projects[i];
    } else for (const s of sections) { const b = s.el.getBoundingClientRect(); if (b.top < mid) want = s.c; }
    const k = still ? 1 : 1 - Math.exp(-2.4 * dt);
    A.lerp(want[0], k); B.lerp(want[1], k);
    field.u.uA.value.copy(A); field.u.uB.value.copy(B);
    const w = .46; // reflections stay mostly neutral, the finish matters more than the colour
    light.a.value.setRGB(1, 1, 1).lerp(A, w).multiplyScalar(1.1); light.b.value.setRGB(1, 1, 1).lerp(B, w).multiplyScalar(1.1);
    key.color.copy(A).lerp(WHITE, .35); rim.color.copy(B).lerp(WHITE, .15);
  }
  const TAU = Math.PI * 2, WHITE = new THREE.Color(1, 1, 1);

  // --- pointer ---
  const ptr = { x: .5, y: .5, sx: .5, sy: .5, vx: 0, vy: 0, on: 0, seen: false };
  addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; ptr.x = e.clientX / W; ptr.y = 1 - e.clientY / innerHeight; ptr.seen = true; }, { passive: true });
  root.addEventListener('pointerleave', () => { ptr.seen = false; });

  // --- by hand: grab a row to twist it, grab the space around it to turn it ---
  const orbit = { yaw: 0, pitch: 0, vy: 0, vp: 0 };
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), v3 = new THREE.Vector3(), inv = new THREE.Matrix4(), nm = new THREE.Matrix3();
  let g = null;
  const cast = e => { ndc.set(e.clientX / W * 2 - 1, 1 - e.clientY / H * 2); ray.setFromCamera(ndc, cam); return ray.intersectObjects(cube.hits, false)[0]; };
  const toScreen = (p, out) => { out.copy(p).applyMatrix4(cube.spin.matrixWorld).project(cam); return [(out.x + 1) / 2 * W, (1 - out.y) / 2 * H]; };
  hit.addEventListener('pointerdown', e => {
    if (e.button) return;
    hit.setPointerCapture(e.pointerId);
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, mode: null, angle: 0, v: 0, t: e.timeStamp };
    const h = cast(e);
    if (h) {
      const i = h.object.userData.i, local = cube.spin.worldToLocal(h.point.clone());
      const n = nm.getNormalMatrix(h.object.matrixWorld); v3.copy(h.face.normal).applyMatrix3(n).normalize();
      inv.copy(cube.spin.matrixWorld).invert(); v3.transformDirection(inv);
      const c = [Math.abs(v3.x), Math.abs(v3.y), Math.abs(v3.z)], ax = c.indexOf(Math.max(...c));
      g.hit = { local, ax, sign: Math.sign(v3.getComponent(ax)), pos: cube.live[i].p.clone() };
    }
    hit.classList.add('held');
  });
  hit.addEventListener('pointermove', e => {
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.mode) {
      if (Math.hypot(dx, dy) < 5) return;
      g.mode = 'orbit';
      if (g.hit && cube.idle) {
        // the two directions this face can slide in; take the one closest to the drag
        const o = toScreen(g.hit.local, new THREE.Vector3()); let best = null;
        for (let a = 0; a < 3; a++) {
          if (a === g.hit.ax) continue;
          const t = new THREE.Vector3().setComponent(a, 1), s = toScreen(g.hit.local.clone().add(t), new THREE.Vector3());
          const sx = s[0] - o[0], sy = s[1] - o[1], l = Math.hypot(sx, sy) || 1, d = (dx * sx + dy * sy) / l;
          if (!best || Math.abs(d) > Math.abs(best.d)) best = { a, d, ux: sx / l, uy: sy / l, l };
        }
        const axis = 3 - g.hit.ax - best.a, layer = g.hit.pos.getComponent(axis);
        const n = new THREE.Vector3().setComponent(g.hit.ax, g.hit.sign), t = new THREE.Vector3().setComponent(best.a, 1);
        const dir = Math.sign(n.cross(t).getComponent(axis));
        if (cube.grab(axis, layer)) { g.mode = 'twist'; g.best = best; g.dir = dir; }
      }
    }
    const dt = Math.max(1, e.timeStamp - g.t) / 1000; g.t = e.timeStamp;
    if (g.mode === 'twist') {
      const a = (dx * g.best.ux + dy * g.best.uy) / g.best.l / 1.5 * g.dir;
      g.v = mix(g.v, (a - g.angle) / dt, .4); g.angle = a; cube.drag(a);
    } else {
      const k = 2.6 / Math.max(P.s, 120), ax = (e.clientX - g.lx) * k, ay = (e.clientY - g.ly) * k;
      orbit.yaw += ax; orbit.pitch = clamp(orbit.pitch + ay, -1.2, 1.2); orbit.vy = mix(orbit.vy, ax / dt, .4); orbit.vp = mix(orbit.vp, ay / dt, .4);
    }
    g.lx = e.clientX; g.ly = e.clientY; kick();
  });
  const release = e => {
    if (!g || e.pointerId !== g.id) return;
    if (g.mode === 'twist') { cube.drop(performance.now() - g.t > 90 ? 0 : g.v); }
    g = null; hit.classList.remove('held'); kick();
  };
  hit.addEventListener('pointerup', release); hit.addEventListener('pointercancel', release);
  solveBtn?.addEventListener('click', () => { cube.undoAll(); kick(); });

  const liquid = still ? null : safely(() => startLiquid({ touch }));

  // --- loop ---
  let last = 0, lastY = scrollY, scrollV = 0, spinY = 0, pulse = 0, wasSolved = true, frames = 0, slow = 0, appear = 0, idle = 0, queued = false;
  const S = { x: 0, y: 0, s: 0 };
  function tick(now) {
    queued = false;
    if (document.hidden) return;
    const dt = Math.min(.05, (now - last) / 1000 || .016); last = now;
    const t = place();
    const dy = scrollY - lastY; lastY = scrollY; scrollV = damp(scrollV, dy / dt, 8, dt);

    if (first || still) { cube.jump(still ? 0 : Math.round(t.at)); Object.assign(S, P); first = false; }
    cube.seek(still ? 0 : t.at); cube.update(dt);
    // follow with a little weight; inline spots (mobile tile, final stage) are tracked tightly
    const grip = small || t.stageIn > .6 ? 40 : 11;
    S.x = damp(S.x, P.x, grip, dt); S.y = damp(S.y, P.y, grip, dt); S.s = damp(S.s, P.s, 10, dt);
    if (still) Object.assign(S, P);
    appear = damp(appear, 1, 2.6, dt);

    const visible = S.s > 4 && S.y > -S.s && S.y < innerHeight + S.s;
    cube.root.visible = visible;
    const scale = S.s / H * worldH * (still ? 1 : mix(.82, 1, appear));
    const wx = (S.x / W - .5) * worldH * cam.aspect, wy = (.5 - S.y / H) * worldH;
    cube.root.position.set(wx, wy, 0); cube.root.scale.setScalar(Math.max(scale, .0001));

    if (!g) { orbit.yaw += orbit.vy * dt; orbit.pitch = clamp(orbit.pitch + orbit.vp * dt, -1.2, 1.2); const f = Math.exp(-3.2 * dt); orbit.vy *= f; orbit.vp *= f; if (t.stageIn < .3) { orbit.pitch = damp(orbit.pitch, 0, .8, dt); } }
    if (!still && !(g?.mode === 'twist') && cube.twist === null) idle += dt * (g ? 0 : 1);
    // at the end, settle on the best three-quarter view: grooves, carbon, brushed top
    const free = scrollY * .0011, home = Math.round((free - Math.PI / 2) / TAU) * TAU + Math.PI / 2;
    spinY = damp(spinY, still ? 0 : mix(free, home, smooth(.1, .8, t.stageIn)), 7, dt);
    ptr.sx = damp(ptr.sx, ptr.x, 5, dt); ptr.sy = damp(ptr.sy, ptr.y, 5, dt);
    const lean = g ? 0 : 1;
    // cancel the off-axis view so the cube looks the same wherever it sits
    const ox = Math.atan2(wx, DIST), oy = Math.atan2(wy, DIST);
    cube.spin.rotation.set(0, 0, 0);
    Q.setFromEuler(E.set(.5 + Math.sin(idle * .27 + 1.) * .07 + orbit.pitch - (ptr.sy - .5) * .28 * lean - oy, 0, 0));
    Q2.setFromEuler(E.set(0, -.72 + Math.sin(idle * .34) * .3 + spinY + orbit.yaw + (ptr.sx - .5) * .4 * lean + ox, 0)); cube.spin.quaternion.copy(Q).multiply(Q2);
    scene.environmentRotation.set((ptr.sy - .5) * .5, Math.sin(idle * .21) * .12 - Math.sin(spinY * .5 - t.stageIn * (spinY * .5)) * .42 - (ptr.sx - .5) * .8, 0);

    if (cube.solved && !wasSolved && t.stageIn > .5) pulse = 1;
    wasSolved = cube.solved; pulse = damp(pulse, 0, 1.3, dt);
    r.toneMappingExposure = 1.42 + t.stageIn * .45 + pulse * .6;
    if (solveBtn) solveBtn.classList.toggle('on', cube.stack.length > 0 && t.stageIn > .4);

    relight(dt);
    const u = field.u;
    ptr.on = damp(ptr.on, ptr.seen && !still ? 1 : 0, 3, dt);
    u.uVel.value.set(damp(u.uVel.value.x, clamp((ptr.x - ptr.sx) * 2, -1, 1), 6, dt), damp(u.uVel.value.y, clamp((ptr.y - ptr.sy) * 2, -1, 1), 6, dt));
    u.uPtr.value.set(ptr.sx, ptr.sy); u.uPtrOn.value = ptr.on;
    u.uT.value += still ? 0 : dt * (1 + Math.min(4, Math.abs(scrollV) * .0012)); u.uScroll.value = damp(u.uScroll.value, scrollY * .00022, 9, dt);
    u.uCube.value.set(S.x / W, 1 - S.y / H); u.uCubeR.value = visible ? S.s / H * 1.05 * appear : 0; u.uPulse.value = pulse;
    const gal = el.gallery.getBoundingClientRect(), inGal = gal.top < innerHeight * .5 && gal.bottom > innerHeight * .5;
    quiet = damp(quiet, t.leave > .4 && !inGal && t.stageIn < .5 ? (small ? .6 : .85) : .15, 3, dt); u.uQuiet.value = quiet;
    u.uGain.value = damp(u.uGain.value, small ? (t.leave > .4 && !inGal && t.stageIn < .4 ? 1 : 1.9) : inGal ? 1.1 : t.stageIn > .4 ? .7 : .9, 3, dt);
    if (!touch || frames % 2 === 0 || frames < 3) field.render(r);
    field.present.material.uniforms.uSeed.value = still ? 0 : frames % 64 * 5.588;
    r.render(scene, cam);
    liquid?.frame(dt);

    // the draggable area follows the cube, only when it is big enough to play with
    const live = visible && S.s > 90 && !document.body.classList.contains('lb-lock'), box = S.s * 1.75;
    hit.style.display = live ? 'block' : 'none';
    if (live) { hit.style.width = hit.style.height = box + 'px'; hit.style.transform = `translate3d(${S.x - box / 2}px,${S.y - box / 2}px,0)`; }

    // give up resolution before giving up smoothness
    frames++;
    if (frames > 40) { slow = mix(slow, now - tick.prev, .06); if (slow > 24 && dpr > 1 && frames % 50 === 0) { dpr = Math.max(1, dpr - .35); size(); slow = 16; } } else slow = 16;
    tick.prev = now;
    if (!still) kick();
  }
  const Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler();
  function kick() { if (!queued) { queued = true; requestAnimationFrame(tick); } }
  addEventListener('visibilitychange', () => { last = performance.now(); tick.prev = last; kick(); });
  if (still) { addEventListener('scroll', kick, { passive: true }); addEventListener('resize', kick); const u = cube.update.bind(cube); cube.update = dt => { u(dt); if (!cube.idle) setTimeout(kick, 0); }; }
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); root.classList.remove('gl'); window.__fxFallback?.(); hit.remove(); canvas.remove(); });
  addEventListener('resize', () => liquid?.remeasure());

  if (r.compileAsync) r.compileAsync(scene, cam).then(go, go); else go();
  function go() { root.classList.add('gl'); last = tick.prev = performance.now(); kick(); }
  window.__fx = { cube, S, P }; // handy in the console
  return true;
}
function safely(f) { try { return f(); } catch (e) { console.warn('fx:', e); return null; } }

if (!safely(start)) window.__fxFallback?.();
