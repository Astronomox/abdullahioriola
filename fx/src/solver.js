// Shortest-route finder for the cube. Pure maths, no three.js, runs in a worker.
//
// It never looks at how the cube got into a state, only at the state itself.
// Method: Kociemba's two-phase algorithm. Phase 1 searches the quotient space of the
// full cube group by the subgroup H = <U, D, R2, L2, F2, B2>, until the state lies in H.
// Phase 2 finishes inside H. Both are IDA* searches whose lower bounds come from
// exact distance tables, and phase 1 keeps being lengthened while the total shrinks,
// so when the search runs to the end the answer is proven shortest in face turns.
//
// Every convention below (slots, twists, flips, move effects) is derived from the same
// 3D rotations the picture uses, so the maths and the picture cannot disagree.

// ---------- integer 3D ----------
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const mul = (a, b) => { const o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]; return o; };
const tr = m => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
const app = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const same = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
const QUARTER = [[1, 0, 0, 0, 0, -1, 0, 1, 0], [0, 0, 1, 0, 1, 0, -1, 0, 0], [0, -1, 0, 1, 0, 0, 0, 0, 1]];
const mod4 = t => ((t % 4) + 4) % 4;
const SPIN = QUARTER.map(q => { const o = [I3]; for (let i = 1; i < 4; i++) o.push(mul(q, o[i - 1])); return o; }); // SPIN[axis][quarter turns]
const isCentre = p => (p[0] !== 0) + (p[1] !== 0) + (p[2] !== 0) === 1;

// a move: { axis, layer: -1|0|1, turns, fix? }. `fix` is extra spin for that face's centre tile.
export function turn(state, m) {
  const R = SPIN[m.axis][mod4(m.turns)], C = m.fix ? SPIN[m.axis][mod4(m.turns + m.fix)] : R;
  return state.map(c => c.p[m.axis] !== m.layer ? c : { p: app(R, c.p), r: mul(isCentre(c.p) ? C : R, c.r) });
}
export const play = (state, moves) => moves.reduce(turn, state);

// If `live` is `target` held in a different hand position, returns that rotation.
// Centre tiles are allowed to be spun in place; `spun` lists the ones that are.
export function heldAs(live, target) {
  const Q = orientation(live, target), spun = [];
  for (let i = 0; i < live.length; i++) {
    if (!same(live[i].p, app(Q, target[i].p))) return null;
    if (!same(live[i].r, mul(Q, target[i].r))) { if (!isCentre(live[i].p)) return null; spun.push(i); }
  }
  return { Q, spun };
}
function orientation(live, target) { // the six centres never move relative to each other
  const col = [null, null, null];
  for (let i = 0; i < live.length; i++) {
    const a = target[i].p; if (!isCentre(a)) continue;
    const k = a[0] ? 0 : a[1] ? 1 : 2; col[k] = live[i].p.map(v => v * a[k]);
  }
  return [col[0][0], col[1][0], col[2][0], col[0][1], col[1][1], col[2][1], col[0][2], col[1][2], col[2][2]];
}

// ---------- slots ----------
const CORNERS = [], EDGES = [];
for (const y of [1, -1]) for (const [x, z] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) CORNERS.push([x, y, z]);
for (const y of [1, -1]) for (const [x, z] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) EDGES.push([x, y, z]);
for (const [x, z] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) EDGES.push([x, 0, z]); // the middle slice, last
const key = p => (p[0] + 1) * 9 + (p[1] + 1) * 3 + p[2] + 1;
const cIdx = new Map(CORNERS.map((p, i) => [key(p), i])), eIdx = new Map(EDGES.map((p, i) => [key(p), i]));
function cornerTwist(a, b, R) { // where did the top/bottom sticker go, counted one way round the corner
  const v = app(R, [0, a[1], 0]); if (v[1]) return 0;
  const first = b[0] * b[1] * b[2] > 0 ? 2 : 0; return v[first] ? 1 : 2;
}
function edgeFlip(a, b, R) { const v = app(R, a[1] ? [0, a[1], 0] : [0, 0, a[2]]); return (b[1] ? v[1] : v[2]) ? 0 : 1; }

function toCubies(live, target) { // live relative to target, seen from the centres' frame
  const Q = orientation(live, target), B = tr(Q), s = { cp: new Uint8Array(8), co: new Uint8Array(8), ep: new Uint8Array(12), eo: new Uint8Array(12), Q };
  for (let i = 0; i < live.length; i++) {
    const a = target[i].p, b = app(B, live[i].p), R = mul(B, mul(live[i].r, tr(target[i].r))), c = cIdx.get(key(a));
    if (c !== undefined) { const t = cIdx.get(key(b)); s.cp[t] = c; s.co[t] = cornerTwist(a, b, R); continue; }
    const e = eIdx.get(key(a)); if (e !== undefined) { const t = eIdx.get(key(b)); s.ep[t] = e; s.eo[t] = edgeFlip(a, b, R); }
  }
  return s;
}

// ---------- the 18 face turns ----------
const FACES = []; for (let axis = 0; axis < 3; axis++) for (const layer of [1, -1]) FACES.push({ axis, layer });
const MOVES = FACES.flatMap(f => [1, 2, 3].map(turns => {
  const R = SPIN[f.axis][turns], m = { cp: new Uint8Array(8), co: new Uint8Array(8), ep: new Uint8Array(12), eo: new Uint8Array(12), ...f, turns };
  CORNERS.forEach((a, i) => { const on = a[f.axis] === f.layer, b = on ? app(R, a) : a, t = cIdx.get(key(b)); m.cp[t] = i; m.co[t] = cornerTwist(a, b, on ? R : I3); });
  EDGES.forEach((a, i) => { const on = a[f.axis] === f.layer, b = on ? app(R, a) : a, t = eIdx.get(key(b)); m.ep[t] = i; m.eo[t] = edgeFlip(a, b, on ? R : I3); });
  return m;
}));
const IN_H = MOVES.map(m => m.axis === 1 || m.turns === 2), H_MOVES = MOVES.map((_, i) => i).filter(i => IN_H[i]);
const allowed = (last, f) => last < 0 || (f !== last && !((f ^ 1) === last && f < last)); // opposite faces commute: one order only

// ---------- coordinates ----------
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function rank(p, off, n) { let r = 0; for (let i = 0; i < n; i++) { let c = 0; for (let j = i + 1; j < n; j++) if (p[off + j] < p[off + i]) c++; r += c * FACT[n - 1 - i]; } return r; }
function unrank(r, n) { const a = [...Array(n).keys()], o = []; for (let i = n - 1; i >= 0; i--) { o.push(a.splice(Math.floor(r / FACT[i]), 1)[0]); r %= FACT[i]; } return o; }
const SLICE = new Int16Array(4096).fill(-1), SLICE_MASK = []; // which 4 of the 12 places hold middle-slice edges
for (let m = 0; m < 4096; m++) { let c = 0; for (let i = 0; i < 12; i++) c += m >> i & 1; if (c === 4) { SLICE[m] = SLICE_MASK.length; SLICE_MASK.push(m); } }
const SLICE_HOME = SLICE[0b111100000000];
const twistOf = co => { let t = 0; for (let i = 0; i < 7; i++) t = t * 3 + co[i]; return t; };
const flipOf = eo => { let t = 0; for (let i = 0; i < 11; i++) t = t * 2 + eo[i]; return t; };
const sliceOf = ep => { let m = 0; for (let i = 0; i < 12; i++) if (ep[i] > 7) m |= 1 << i; return SLICE[m]; };

let T = null;
export function init() {
  if (T) return T;
  const twist = new Uint16Array(2187 * 18), flip = new Uint16Array(2048 * 18), slice = new Uint16Array(495 * 18), co = new Uint8Array(8), eo = new Uint8Array(12);
  for (let v = 0; v < 2187; v++) {
    for (let i = 6, x = v, s = 0; i >= 0; i--) { co[i] = x % 3; s += co[i]; x = x / 3 | 0; if (!i) co[7] = (3 - s % 3) % 3; }
    for (let m = 0; m < 18; m++) { let t = 0; for (let i = 0; i < 7; i++) t = t * 3 + (co[MOVES[m].cp[i]] + MOVES[m].co[i]) % 3; twist[v * 18 + m] = t; }
  }
  for (let v = 0; v < 2048; v++) {
    for (let i = 10, x = v, s = 0; i >= 0; i--) { eo[i] = x & 1; s ^= eo[i]; x >>= 1; if (!i) eo[11] = s; }
    for (let m = 0; m < 18; m++) { let t = 0; for (let i = 0; i < 11; i++) t = t * 2 + (eo[MOVES[m].ep[i]] ^ MOVES[m].eo[i]); flip[v * 18 + m] = t; }
  }
  for (let v = 0; v < 495; v++) for (let m = 0; m < 18; m++) { let k = 0; for (let i = 0; i < 12; i++) if (SLICE_MASK[v] >> MOVES[m].ep[i] & 1) k |= 1 << i; slice[v * 18 + m] = SLICE[k]; }
  const nH = H_MOVES.length, corner = new Uint16Array(40320 * nH), edge = new Uint16Array(40320 * nH), mid = new Uint8Array(24 * nH), tmp = new Uint8Array(8);
  for (let v = 0; v < 40320; v++) { const p = unrank(v, 8); for (let k = 0; k < nH; k++) {
    const m = MOVES[H_MOVES[k]];
    for (let i = 0; i < 8; i++) tmp[i] = p[m.cp[i]]; corner[v * nH + k] = rank(tmp, 0, 8);
    for (let i = 0; i < 8; i++) tmp[i] = p[m.ep[i]]; edge[v * nH + k] = rank(tmp, 0, 8);
  } }
  for (let v = 0; v < 24; v++) { const p = unrank(v, 4); for (let k = 0; k < nH; k++) { const m = MOVES[H_MOVES[k]]; for (let i = 0; i < 4; i++) tmp[i] = p[m.ep[8 + i] - 8]; mid[v * nH + k] = rank(tmp, 0, 4); } }
  // exact distances by breadth-first search over pairs of coordinates
  const bfs = (A, nA, B, nB, moves, start) => {
    const d = new Uint8Array(nA * nB).fill(255), q = new Int32Array(nA * nB); let h = 0, t = 0; d[start] = 0; q[t++] = start;
    while (h < t) { const s = q[h++], a = s / nB | 0, b = s - a * nB, n = d[s] + 1; for (let m = 0; m < moves; m++) { const u = A[a * moves + m] * nB + B[b * moves + m]; if (d[u] === 255) { d[u] = n; q[t++] = u; } } }
    return d;
  };
  T = { twist, flip, slice, corner, edge, mid, nH,
    d1a: bfs(twist, 2187, slice, 495, 18, SLICE_HOME), d1b: bfs(flip, 2048, slice, 495, 18, SLICE_HOME),
    d2a: bfs(corner, 40320, mid, 24, nH, 0), d2b: bfs(edge, 40320, mid, 24, nH, 0) };
  return T;
}

// ---------- search ----------
const now = () => performance.now();
function search(s, limit, budget) {
  const { twist, flip, slice, corner, edge, mid, nH, d1a, d1b, d2a, d2b } = init();
  let best = limit, answer = null, nodes = 0, stop = false, capped = false; const until = now() + budget, path = new Int8Array(40);
  const cp = new Uint8Array(8), ep = new Uint8Array(12), cq = new Uint8Array(8), eq = new Uint8Array(12);

  function phase2(c, e, m, left, last, depth) {
    if (!left) return !c && !e && !m;
    for (let k = 0; k < nH; k++) {
      const mv = H_MOVES[k], f = mv / 3 | 0; if (!allowed(last, f)) continue;
      const c2 = corner[c * nH + k], e2 = edge[e * nH + k], m2 = mid[m * nH + k];
      if (d2a[c2 * 24 + m2] >= left || d2b[e2 * 24 + m2] >= left) continue;
      if (!(++nodes & 4095) && now() > until && answer) { stop = true; return false; }
      path[depth] = mv; if (phase2(c2, e2, m2, left - 1, f, depth + 1)) return true; if (stop) return false;
    }
    return false;
  }
  function land(len, last) { // phase 1 reached H: finish as briefly as possible, or give up if it can't beat the best
    cp.set(s.cp); ep.set(s.ep);
    for (let i = 0; i < len; i++) { const m = MOVES[path[i]]; for (let j = 0; j < 8; j++) cq[j] = cp[m.cp[j]]; for (let j = 0; j < 12; j++) eq[j] = ep[m.ep[j]]; cp.set(cq); ep.set(eq); }
    const c = rank(cp, 0, 8), e = rank(ep, 0, 8); for (let i = 0; i < 4; i++) cq[i] = ep[8 + i] - 8; const m = rank(cq, 0, 4);
    if (best - len > 12) capped = true;
    for (let d = Math.max(d2a[c * 24 + m], d2b[e * 24 + m]); d < best - len && d <= 11 && !stop; d++)
      if (phase2(c, e, m, d, last, len)) { best = len + d; answer = Array.from(path.subarray(0, best)); }
  }
  function phase1(t, f, sl, left, last, depth) {
    if (!left) { land(depth, last); return; }
    for (let mv = 0; mv < 18 && !stop && depth + left < best; mv++) {
      const face = mv / 3 | 0; if (!allowed(last, face)) { mv += 2; continue; }
      if (left === 1 && IN_H[mv]) continue; // already in H before this move: covered by a shorter phase 1
      const t2 = twist[t * 18 + mv], f2 = flip[f * 18 + mv], s2 = slice[sl * 18 + mv];
      if (d1a[t2 * 495 + s2] >= left || d1b[f2 * 495 + s2] >= left) continue;
      if (!(++nodes & 4095) && now() > until && answer) { stop = true; return; }
      path[depth] = mv; phase1(t2, f2, s2, left - 1, face, depth + 1);
    }
  }
  const t = twistOf(s.co), f = flipOf(s.eo), sl = sliceOf(s.ep);
  capped = false;
  for (let d = Math.max(d1a[t * 495 + sl], d1b[f * 495 + sl]); d < best && !stop; d++) phase1(t, f, sl, d, -1, 0);
  return { answer, proven: !stop && (!capped || best <= 12), nodes };
}

// ---------- from algebra back to hands ----------
const norm = t => { t = mod4(t); return t === 3 ? -1 : t; };
// Two opposite faces turning together are, to the eye, one middle row turning the other way.
function withSlices(moves) {
  const out = []; let H = I3;
  const place = (axis, layer, turns) => { const e = [0, 0, 0]; e[axis] = 1; const v = app(H, e), a = v.findIndex(x => x); return { axis: a, layer: layer * v[a], turns: norm(turns * v[a]) }; };
  for (let i = 0; i < moves.length; i++) {
    const a = moves[i], b = moves[i + 1];
    if (b && a.axis === b.axis && a.layer === -b.layer && mod4(a.turns - b.turns) === 0) { out.push(place(a.axis, 0, -a.turns)); H = mul(H, SPIN[a.axis][mod4(-a.turns)]); i++; }
    else out.push(place(a.axis, a.layer, a.turns));
  }
  return out;
}
// The visitor's own moves, cancelled down as far as they go, reversed. Only a ceiling:
// it guarantees the answer is never longer than the way they came.
export function wayBack(history) {
  let h = history.map(m => ({ axis: m.axis, layer: m.layer, turns: m.turns }));
  for (let n = -1; n !== h.length;) {
    n = h.length; const out = [];
    for (let i = 0; i < h.length;) { const ax = h[i].axis, sum = { '-1': 0, 0: 0, 1: 0 }; while (i < h.length && h[i].axis === ax) { sum[h[i].layer] += h[i].turns; i++; } for (const l of [-1, 0, 1]) if (norm(sum[l])) out.push({ axis: ax, layer: l, turns: norm(sum[l]) }); }
    h = out;
  }
  return h.reverse().map(m => ({ ...m, turns: norm(-m.turns) }));
}
// Finishes here are directional, so a centre left a quarter turn out would show. Work out which
// ones would be, and let each ride round with the last turn of its own face.
function straightenCentres(live, target, moves) {
  const out = moves.map(m => ({ ...m }));
  let end = play(live, out), held = heldAs(end, target); if (!held) return null;
  for (const i of held.spun) {
    let c = live[i].p, at = -1; out.forEach((m, k) => { if (c[m.axis] === m.layer) { if (m.layer) at = k; c = app(SPIN[m.axis][mod4(m.turns)], c); } });
    if (at < 0) continue;
    for (const fix of [1, -1, 2]) { out[at].fix = fix; if (!heldAs(play(live, out), target).spun.includes(i)) break; }
  }
  return out;
}

export function route(live, target, history = null, budget = 250) {
  const t0 = now(), s = toCubies(live, target), { answer, proven, nodes } = search(s, 31, budget);
  const back = history && wayBack(history), ok = m => m && heldAs(play(live, m), target) ? m : null;
  const world = answer && answer.map(i => { const m = MOVES[i], e = [0, 0, 0]; e[m.axis] = 1; const v = app(s.Q, e), a = v.findIndex(x => x); return { axis: a, layer: m.layer * v[a], turns: norm(m.turns * v[a]) }; });
  const fixes = m => m.filter(x => x.fix).length;
  const options = [world && straightenCentres(live, target, withSlices(world)), ok(back)].filter(Boolean)
    .sort((a, b) => a.length - b.length || fixes(a) - fixes(b));
  return { moves: options[0] || null, faceTurns: answer ? answer.length : null, proven, nodes, ms: now() - t0 };
}
