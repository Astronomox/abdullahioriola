import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { SCRAMBLE, SOLUTION } from './sequence.js';
import { makeFinishes } from './finishes.js';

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
const inverse = m => ({ ...m, turns: -m.turns });

const SEQ = [...SCRAMBLE, ...SOLUTION].map(parse);
export const SCRAMBLED_AT = SCRAMBLE.length;
export const SOLVED_AT = SEQ.length;

const q = new THREE.Quaternion();
function turned(state, m) {
  q.setFromAxisAngle(AXES[m.axis], m.turns * HALF);
  return state.map(c => c.p.getComponent(m.axis) !== m.layer ? c
    : { p: c.p.clone().applyQuaternion(q).round(), r: q.clone().multiply(c.r).normalize() });
}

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
      this.spin.add(g); this.cubies.push(g);
      start.push({ p: new THREE.Vector3(x, y, z), r: new THREE.Quaternion() });
    }
    this.states = [start];
    for (const m of SEQ) this.states.push(turned(this.states.at(-1), m));

    this.at = 0;        // position in the sequence, fractional while a layer is moving
    this.target = 0;
    this.live = start;  // current arrangement, including anything the visitor did
    this.stack = [];    // the visitor's own moves, so the scroll story can take them back
    this.twist = null;  // layer being moved by hand or settling
    this.queue = [];
    this.pose(null, 0);
  }

  get idle() { return !this.twist && !this.queue.length && this.at === this.target; }
  get solved() { return !this.stack.length && !this.twist && (this.at === 0 || this.at === SOLVED_AT); }

  seek(index) {
    index = clamp(Math.round(index), 0, SOLVED_AT);
    if (index === this.target) return;
    this.target = index;
    if (this.stack.length && !this.twist?.held) this.undoAll();
  }
  jump(index) { this.at = this.target = index; this.stack = []; this.queue = []; this.twist = null; this.live = this.states[index]; this.pose(null, 0); }

  undoAll() {
    if (this.queue.length) return;
    this.queue = this.stack.map(inverse).reverse(); this.stack = [];
  }

  // --- by hand ---
  grab(axis, layer) {
    if (this.twist || this.queue.length || this.at % 1) return false;
    this.twist = { axis, layer, angle: 0, held: true, v: 0 };
    return true;
  }
  drag(angle) { if (this.twist?.held) this.twist.angle = angle; }
  drop(velocity) {
    const t = this.twist; if (!t?.held) return;
    t.held = false; t.v = velocity;
    t.goal = clamp(Math.round((t.angle + clamp(velocity * .12, -.7, .7)) / HALF), -2, 2);
  }

  update(dt) {
    const t = this.twist;
    if (t) {
      if (!t.held) {
        // critically damped spring into the nearest quarter turn
        const k = t.auto ? 900 : 420, c = 2 * Math.sqrt(k), x = t.angle - t.goal * HALF;
        const n = Math.max(1, Math.ceil(dt / .004)), h = dt / n;
        let a = x; for (let i = 0; i < n; i++) { t.v += (-k * a - c * t.v) * h; a += t.v * h; }
        t.angle = t.goal * HALF + a;
        if (Math.abs(a) < .004 && Math.abs(t.v) < .06) {
          if (t.goal) {
            const m = { axis: t.axis, layer: t.layer, turns: t.goal };
            this.live = turned(this.live, m);
            if (!t.auto) this.stack.push(m);
          }
          this.twist = null;
          this.pose(null, 0);
          if (this.stack.length && !t.auto && this.at !== this.target) this.undoAll();
          return;
        }
      }
      this.pose(t, t.angle);
      return;
    }
    if (this.queue.length) {
      const m = this.queue.shift();
      this.twist = { axis: m.axis, layer: m.layer, angle: 0, v: 0, goal: m.turns, auto: true };
      return;
    }
    if (this.at !== this.target) {
      if (this.stack.length) return this.undoAll();
      const gap = Math.abs(this.target - this.at), rate = 4.6 + gap * 3.2; // turns per second
      const dir = Math.sign(this.target - this.at);
      let next = this.at + dir * rate * dt;
      if ((this.target - next) * dir <= 0) next = this.target;
      this.at = next;
      const k = Math.min(Math.floor(next), SEQ.length - 1), f = next - k;
      this.live = this.states[k];
      if (f === 0 || f === 1) { this.live = this.states[k + f]; this.pose(null, 0); }
      else this.pose(SEQ[k], ease(f) * SEQ[k].turns * HALF);
    }
  }

  pose(layer, angle) {
    if (layer) q.setFromAxisAngle(AXES[layer.axis], angle);
    for (let i = 0; i < this.cubies.length; i++) {
      const c = this.live[i], g = this.cubies[i];
      g.position.copy(c.p); g.quaternion.copy(c.r);
      if (layer && c.p.getComponent(layer.axis) === layer.layer) { g.position.applyQuaternion(q); g.quaternion.premultiply(q); }
    }
  }
}
