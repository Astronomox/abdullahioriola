// Tries to break the cube: random hands, scrolls, taps and slow answers, in any order.
import { Cube, makeBrain, SOLVED_AT, SCRAMBLED_AT } from '../src/cube.js';
import { route, init } from '../src/solver.js';
init();
const rnd = n => Math.random() * n | 0; let fails = 0, solves = 0, longest = 0;
for (let game = 0; game < 250; game++) {
  const inbox = [], w = { postMessage: m => inbox.push({ due: clock + Math.random() * .6, m }) }; let clock = 0;
  const c = new Cube(); c.brain = game % 10 ? makeBrain(w) : null; c.jump(SOLVED_AT);
  const step = dt => { clock += dt; for (let i = 0; i < inbox.length; i++) if (inbox[i].due < clock) { const { m } = inbox.splice(i--, 1)[0]; w.onmessage({ data: { id: m.id, ...route(m.live, m.target, m.history, 5) } }); } c.update(dt); };
  const dt = () => .004 + Math.random() * .05;
  for (let a = 0; a < 60; a++) {
    const k = rnd(10);
    if (k < 5) { c.interrupt(); for (let i = rnd(30); i--;) step(dt()); if (c.grab(rnd(3), rnd(3) - 1)) { for (let i = rnd(6); i--;) { c.drag((Math.random() - .5) * 5); step(dt()); } c.drop((Math.random() - .5) * 20); } }
    else if (k < 7) c.solve(); else if (k < 9) c.seek(rnd(2) ? SOLVED_AT : SCRAMBLED_AT + rnd(SOLVED_AT - SCRAMBLED_AT)); else rnd(2) ? c.interrupt() : c.resync();
    for (let i = rnd(25); i--;) step(dt());
  }
  if (c.twist?.held) c.drop(0);
  c.seek(SOLVED_AT); for (let i = 0; i < 200; i++) step(.05); c.solve(); solves++; longest = Math.max(longest, c.queue.length);
  let n = 0; while (!(c.idle && !c.off) && n++ < 3000) step(.03);
  const ok = c.solved && c.cubies.every((g, i) => g.position.distanceTo(c.states[0][i].p) < 1e-6 && Math.abs(g.quaternion.dot(c.states[0][i].r)) > .999999) && Math.abs(c.grid.quaternion.w) > .999999;
  if (!ok) { fails++; console.log('game', game, 'stuck', { off: c.off, homing: c.homing, at: c.at, q: c.queue.length, rest: !!c.rest }); }
}
console.log(fails ? `FAILED ${fails}` : `${solves} games of abuse, every cube ended perfectly solved`); process.exit(fails ? 1 : 0);
