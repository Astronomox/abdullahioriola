import { init, route, play, heldAs, wayBack } from '../src/solver.js';
const I = [1, 0, 0, 0, 1, 0, 0, 0, 1], home = [];
for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) if (x || y || z) home.push({ p: [x, y, z], r: I });
const rnd = n => Math.random() * n | 0, move = (slices = true) => ({ axis: rnd(3), layer: slices ? rnd(3) - 1 : rnd(2) * 2 - 1, turns: [1, -1, 2][rnd(3)] });
let t = performance.now(); init(); console.log('tables', (performance.now() - t).toFixed(0) + 'ms');
let bad = 0; const stats = {};
const run = (name, n, len, slices, target = () => home) => {
  let L = 0, M = 0, worst = 0, proven = 0, ms = 0, mx = 0, longer = 0, spun = 0;
  for (let i = 0; i < n; i++) {
    const T = target(), h = Array.from({ length: len() }, () => move(slices)), live = play(T, h), r = route(live, T, h, 250), held = r.moves && heldAs(play(live, r.moves), T);
    if (!held) { bad++; continue; }
    spun += held.spun.length; if (r.moves.length > wayBack(h).length) longer++;
    L += r.moves.length; worst = Math.max(worst, r.moves.length); proven += r.proven; ms += r.ms; mx = Math.max(mx, r.ms);
  }
  console.log(name.padEnd(34), 'avg', (L / n).toFixed(1), 'worst', worst, 'proven shortest', Math.round(proven / n * 100) + '%', 'avg ms', (ms / n).toFixed(0), 'max', mx.toFixed(0), '| longer than undo:', longer, '| centres left spun:', spun);
};
run('1-4 twists, slices too', 400, () => 1 + rnd(4), true);
run('5-9 twists, slices too', 150, () => 5 + rnd(5), true);
run('10-60 twists, a real mess', 120, () => 10 + rnd(51), true);
run('from one mess to another', 60, () => 20 + rnd(20), true, () => play(home, Array.from({ length: 30 }, () => move())));
console.log(bad ? 'FAILED ' + bad : 'every route lands on its target'); process.exit(bad ? 1 : 0);
