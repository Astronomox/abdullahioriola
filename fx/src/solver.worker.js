import { init, route } from './solver.js';
init(); postMessage({ ready: true });
onmessage = e => { const { id, live, target, history, budget } = e.data; let out; try { out = route(live, target, history, budget); } catch (err) { out = { moves: null, error: String(err) }; } postMessage({ id, ...out }); };
