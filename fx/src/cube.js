import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { SCRAMBLE, SOLUTION } from './sequence.js';
import { makeFinishes } from './finishes.js';
import { heldAs, wayBack } from './solver.js';

const AXES = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
const FACE = { R: [0, 1], L: [0, -1], U: [1, 1], D: [1, -1], F: [2, 1], B: [2, -1] };
const HALF = Math.PI / 2;
const ease = t => t * t * (3 - 2 * t);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// "R'" -> { axis, layer, turns } with turns counted counter-clockwise about +axis
function parse(m) {
  const [axis, layer] = FACE[m[0]];
  const q = m.endsWith('2') ? 2 : m.endsWith("'") ? -1 : 1;
  return { axis, layer, turns: -layer * q };
}

const SEQ = [...SCRAMBLE, ...SOLUTION].map(parse);
export const SCRAMBLED_AT = SCRAMBLE.length;
export const SOLVED_AT = SEQ.length;

const q = new THREE.Quaternion(), q2 = new THREE.Quaternion();
const isCentre = p => (p.x !== 0) + (p.y !== 0) + (p.z !== 0) === 1;
function turned(state, m) {
  q.setFromAxisAngle(AXES[m.axis], m.turns * HALF); q2.setFromAxisAngle(AXES[m.axis], (m.turns + (m.fix || 0)) * HALF);
  return state.map(c => c.p.getComponent(m.axis) !== m.layer ? c
    : { p: c.p.clone().applyQuaternion(q).round(), r: (isCentre(c.p) ? q2 : q).clone().multiply(c.r).normalize() });
}
// three.js state -> plain integers, which is what the solver speaks
const M4 = new THREE.Matrix4(), E3 = [0, 4, 8, 1, 5, 9, 2, 6, 10];
const plain = state => state.map(c => { const e = M4.makeRotationFromQuaternion(c.r).elements; return { p: [c.p.x, c.p.y, c.p.z].map(v => Math.round(v) + 0), r: E3.map(i => Math.round(e[i]) + 0) }; });
const quat = m => new THREE.Quaternion().setFromRotationMatrix(M4.set(m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, 0, 0, 0, 1));

function tileGeometry(size, radius, depth, bevel) {
  const h = size / 2 - bevel, r = radius, s = new THREE.Shape();
  s.moveTo(-h + r, -h); s.lineTo(h - r, -h); s.absarc(h - r, -h + r, r, -HALF, 0);
  s.lineTo(h, h - r); s.absarc(h - r, h - r, r, 0, HALF);
  s.lineTo(-h + r, h); s.absarc(-h + r, h - r, r, HALF, Math.PI);
  s.lineTo(-h, -h + r); s.absarc(-h + r, -h + r, r, Math.PI, Math.PI * 1.5);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 8 });
  const p = g.attributes.position, uv = g.attributes.uv; // one texture tile per cube tile
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / size + .5, p.getY(i) / size + .5);
  return g;
}

export class Cube {
  constructor() {
    this.root = new THREE.Group();      // placed and scaled by the stage, in units of one cube width
    this.spin = new THREE.Group();      // orientation
    this.spin.scale.setScalar(1 / 3);
    this.root.add(this.spin);
    this.grid = new THREE.Group();      // turns only while the cube rights itself in the hand
    this.spin.add(this.grid);

    const { faces, core, edge } = makeFinishes();
    const body = new RoundedBoxGeometry(.985, .985, .985, 4, .085);
    const tile = tileGeometry(.9, .085, .012, .022);
    const sides = [
      { n: [1, 0, 0], f: 0, rot: [0, HALF, 0] }, { n: [-1, 0, 0], f: 5, rot: [0, -HALF, 0] },
      { n: [0, 1, 0], f: 1, rot: [-HALF, 0, 0] }, { n: [0, -1, 0], f: 4, rot: [HALF, 0, 0] },
      { n: [0, 0, 1], f: 2, rot: [0, 0, 0] }, { n: [0, 0, -1], f: 3, rot: [0, Math.PI, 0] },
    ];
    this.cubies = []; this.hits = [];
    const start = [];
    let seed = 20; const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      if (!x && !y && !z) continue;
      const g = new THREE.Group(), i = this.cubies.length, b = new THREE.Mesh(body, core);
      b.userData.i = i; g.add(b); this.hits.push(b);
      for (const s of sides) {
        if (s.n[0] * x + s.n[1] * y + s.n[2] * z !== 1) continue;
        const t = new THREE.Mesh(tile, [faces[s.f], edge]);
        t.position.set(...s.n).multiplyScalar(.487); t.rotation.set(...s.rot);
        // no real cube is perfectly flat: a degree of tilt lets every tile catch its own light
        t.rotateX((rand() - .5) * .05); t.rotateY((rand() - .5) * .05);
        g.add(t);
      }
      this.grid.add(g); this.cubies.push(g);
      start.push({ p: new THREE.Vector3(x, y, z), r: new THREE.Quaternion() });
    }
    this.states = [start];
    for (const m of SEQ) this.states.push(turned(this.states.at(-1), m));

    // The scroll story is a fixed line of arrangements, states[0..n]. `at` is where we are on it,
    // `target` where the page wants us. Once a visitor twists something the cube is `off` that
    // line. From then on the only truth is `live`, the arrangement itself: to get back, the
    // solver is asked for the shortest route from `live` to where we should be. No move list is
    // ever replayed, so nothing can be missed, doubled or run in the wrong order.
    this.at = 0; this.target = 0; this.live = start;
    this.off = false;
    this.version = 0;   // changes with every arrangement, so a late answer can't be applied to the wrong one
    this.past = [];     // the visitor's twists since `base`: only a ceiling on length, and a spare if the worker can't run
    this.base = 0;      // where on the line they left it
    this.homing = false; // they asked for it to be solved
    this.v = 0;         // turns per second along the line
    this.plan = null;   // { version, to, moves }
    this.twist = null; this.queue = []; this.rest = null; this.goal = 0;
    this.brain = null; this.waited = 0;
    this.pose(null, 0);
  }

  get idle() { return !this.twist && !this.queue.length && !this.rest && !this.homing && (this.off || this.at === this.target); }
  get solved() { return !this.off && !this.twist && (this.at === 0 || this.at === SOLVED_AT); }
  get movesHome() { return this.queue.length ? this.queue.length + (this.twist ? 1 : 0) : this.plan?.version === this.version && this.plan.to === this.target ? this.plan.moves.length : null; }

  // A turn starts once the page is clearly past it, so resting on a boundary can't make a layer dither.
  seek(index) { const i = clamp(index, 0, SOLVED_AT); if (i === 0 || i === SOLVED_AT || Math.abs(i - this.target) > .62) this.target = Math.round(i); }
  resync() { this.jump(this.target); } // only while nobody can see it
  jump(index) {
    this.at = this.target = index; this.live = this.states[index]; this.off = false; this.version++;
    this.past = []; this.queue = []; this.twist = this.plan = this.rest = null; this.homing = false; this.v = 0;
    this.grid.quaternion.identity(); this.pose(null, 0);
  }
  solve() { if (this.off) { this.homing = true; this.waited = 0; } }
  interrupt() { if (this.queue.length || this.homing) { this.queue = []; this.homing = false; } } // a hand on the cube always wins

  // --- by hand ---
  grab(axis, layer) {
    if (!this.idle) return false;
    this.twist = { axis, layer, angle: 0, held: true, v: 0 };
    return true;
  }
  drag(angle) { if (this.twist?.held) this.twist.angle = angle; }
  drop(velocity) {
    const t = this.twist; if (!t?.held) return;
    t.held = false; t.v = velocity;
    // past about a third of the way counts as meant
    const a = (t.angle + clamp(velocity * .12, -.7, .7)) / HALF;
    t.goal = clamp(Math.sign(a) * Math.floor(Math.abs(a) + .65), -2, 2);
  }

  // Every change of arrangement goes through here, and nowhere else.
  commit(m) {
    if (!this.off) { this.base = this.at; this.past = []; }
    this.live = turned(this.live, m); this.version++; this.off = true; this.past.push(m);
    this.twist = null; this.pose(null, 0);
    if (!this.queue.length) this.homing ? this.arrive(this.goal) : this.arrive(this.target) || this.arrive(this.base);
  }
  // Does `live` match that point of the story, perhaps held in a different hand position?
  arrive(k) {
    const held = heldAs(plain(this.live), plain(this.states[k])); if (!held) return false;
    const Q = quat(held.Q), spun = held.spun.map(i => [i, Q.clone().invert().multiply(this.live[i].r).multiply(this.states[k][i].r.clone().invert())]);
    this.live = this.states[k]; this.at = k; this.off = false; this.past = []; this.plan = null; this.homing = false; this.v = 0; this.version++;
    if (spun.length || Q.angleTo(new THREE.Quaternion()) > .01) this.rest = { Q, spun, t: 0 }; // turn it back to face front
    this.pose(null, 0);
    return true;
  }
  ask(to) {
    if (this.plan?.version === this.version && this.plan.to === to) return true;
    this.brain?.({ version: this.version, to, live: plain(this.live), target: plain(this.states[to]), history: to === this.base ? this.past : null }, (moves, version) => { this.plan = { version, to, moves }; });
    return false;
  }

  update(dt) {
    const t = this.twist;
    if (t) {
      if (t.auto) {
        t.t += dt / t.dur; if (t.t >= 1) return this.commit(t.auto);
        this.pose(t, ease(t.t) * t.goal * HALF); return;
      }
      if (!t.held) {
        // critically damped spring into the nearest quarter turn
        const k = 420, c = 2 * Math.sqrt(k), n = Math.max(1, Math.ceil(dt / .004)), h = dt / n;
        let a = t.angle - t.goal * HALF; for (let i = 0; i < n; i++) { t.v += (-k * a - c * t.v) * h; a += t.v * h; }
        t.angle = t.goal * HALF + a;
        if (Math.abs(a) < .004 && Math.abs(t.v) < .06) {
          if (t.goal) return this.commit({ axis: t.axis, layer: t.layer, turns: t.goal });
          this.twist = null; this.pose(null, 0); return;
        }
      }
      this.pose(t, t.angle);
      return;
    }
    if (this.queue.length) {
      const m = this.queue.shift(), pace = .27;
      this.twist = { axis: m.axis, layer: m.layer, goal: m.turns, fix: m.fix, auto: m, t: 0, dur: pace * (Math.abs(m.turns) === 2 ? 1.35 : 1) };
      return;
    }
    if (this.rest) {
      const r = this.rest; r.t = Math.min(1, r.t + dt / .7); const k = 1 - ease(r.t);
      this.grid.quaternion.identity().slerp(r.Q, k); this.pose(null, 0);
      for (const [i, s] of r.spun) this.cubies[i].quaternion.premultiply(q.identity().slerp(s, k));
      if (r.t === 1) { this.rest = null; this.grid.quaternion.identity(); this.pose(null, 0); }
      return;
    }
    if (this.off) {
      // Scrolling never undoes what a visitor did: it stays as they left it until they ask.
      let to = this.target;
      if (!this.homing) { this.ask(to); return; } // think ahead, so the answer is ready when they want it
      if (!this.ask(to)) {
        this.waited += dt; if (this.waited < (this.brain ? 4 : 0)) return;
        to = this.base; this.plan = { version: this.version, to, moves: wayBack(this.past) }; // no worker on this device
      }
      this.goal = to; this.queue = this.plan.moves.slice();
      if (!this.queue.length && !this.arrive(to)) this.jump(to);
      return;
    }
    if (this.at !== this.target) {
      // One unhurried turn takes about .6s. When the page gets ahead the pace builds and falls
      // away again, and the speed itself is eased, so it never lurches.
      const gap = Math.abs(this.target - this.at), dir = Math.sign(this.target - this.at);
      const want = dir * Math.min(4.5, 1.7 + .8 * Math.max(0, gap - 1));
      this.v += (want - this.v) * (1 - Math.exp(-9 * dt));
      let next = clamp(this.at + this.v * dt, 0, SOLVED_AT);
      if ((this.target - next) * dir <= 0) { next = this.target; this.v = 0; }
      this.at = next; this.version++;
      const k = Math.min(Math.floor(next), SEQ.length - 1), f = next - k;
      this.live = this.states[k];
      if (f === 0 || f === 1) { this.live = this.states[k + f]; this.pose(null, 0); }
      else this.pose(SEQ[k], ease(f) * SEQ[k].turns * HALF);
    }
  }

  pose(layer, angle) {
    if (layer) { q.setFromAxisAngle(AXES[layer.axis], angle); q2.setFromAxisAngle(AXES[layer.axis], layer.fix ? angle * (1 + layer.fix / layer.goal) : angle); }
    for (let i = 0; i < this.cubies.length; i++) {
      const c = this.live[i], g = this.cubies[i];
      g.position.copy(c.p); g.quaternion.copy(c.r);
      if (layer && c.p.getComponent(layer.axis) === layer.layer) { g.position.applyQuaternion(q); g.quaternion.premultiply(layer.fix && isCentre(c.p) ? q2 : q); }
    }
  }
}

// The worker side: one question at a time, only the newest one matters.
export function makeBrain(worker, onAnswer = () => {}) {
  let busy = null, id = 0;
  worker.onmessage = e => {
    if (e.data.ready || !busy || e.data.id !== busy.id) return;
    const b = busy; busy = null; if (e.data.moves) b.done(e.data.moves, b.q); onAnswer();
  };
  return (question, done) => {
    if (busy) return;
    const version = question.version, cube = question;
    busy = { id: ++id, q: cube, done: moves => done(moves, version) };
    worker.postMessage({ id, live: question.live, target: question.target, history: question.history, budget: 250 });
  };
}
