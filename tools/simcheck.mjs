// Plays every level with a scripted operator (an automatic generation
// controller plus perfect security reactions) and prints the outcome.
// It checks that the levels are winnable and helps balance them.
//
//   go run ./tools/dumplevels > /tmp/levels.json
//   node tools/simcheck.mjs /tmp/levels.json [difficulty] [skill]
//
// skill (0..1) scales how well the bot plays (reaction delay, look-ahead).
import { readFileSync } from 'node:fs';
import { Sim, F0, DT } from '../web/js/sim.js';

const data = JSON.parse(readFileSync(process.argv[2] || '/tmp/levels.json', 'utf8'));
const diffId = process.argv[3] || 'normal';
const skill = Number(process.argv[4] ?? 1);
const only = process.argv[5] ? Number(process.argv[5]) : 0;
const diff = data.difficulties.find((d) => d.id === diffId);

function bot(sim, st) {
  const t = sim.t;
  if (t - st.last < 0.25) return;
  st.last = t;
  const fm = Number.isFinite(sim.fMeas) ? sim.fMeas : sim.f;
  const err = F0 - fm;
  const R = sim.byId;
  // security: react after a delay
  for (const a of sim.activeAttacks()) {
    if (t - a.at < 4 / skill) continue;
    if (a.counter === 'trust') {
      for (const i of a.sensors) if (sim.sensors[i].trusted) sim.toggleTrust(i);
    } else if (a.counter) sim.counter(a.counter);
  }
  // gross imbalance the secondary control must fix (ignore FCR)
  const need = -(sim.imbalance - sim.fcr) + err * 2000;
  const look = 12 * skill;
  const ahead = sim.forecastAt(t + look) - sim.forecastAt(t);
  // battery: fast proportional
  if (R.battery) R.battery.set = Math.max(R.battery.min, Math.min(R.battery.cap, err * 9000 * skill + (R.battery.energy < R.battery.energyMax * 0.5 && Math.abs(err) < 0.03 ? -150 : 0)));
  // hydro follows the need plus look-ahead
  const h = R.hydro;
  let rest = need;
  if (h && !h.locked) {
    const target = h.out + rest - (R.battery ? R.battery.out : 0) * 0.5 + Math.max(0, ahead) * 0.8;
    h.set = Math.max(0, Math.min(h.cap, target));
    rest = target - h.set;
  }
  const g = R.gas;
  if (g) {
    const shortfall = (h && !h.locked ? (h.set >= h.cap - 50 ? rest : 0) : need + g.out) + (Math.abs(err) > 0.12 ? 300 : 0);
    if (!h || h.locked) g.set = Math.max(0, Math.min(g.cap, g.out + need + (R.battery ? R.battery.out : 0) * 0.6));
    else g.set = Math.max(0, Math.min(g.cap, shortfall > 0 ? g.out + shortfall : g.out - 50));
  }
  const im = R.import;
  if (im && !im.refused && h && h.set >= h.cap - 50 && rest > 0) im.set = Math.min(im.cap, im.out + rest);
  else if (im && im.out > 0 && h && h.set < h.cap - 400) im.set = Math.max(0, im.out - 100);
  // surplus: curtail and absorb
  if (fm > F0 + 0.05 && (!h || h.set <= 1)) {
    for (const id of ['pumped']) if (R[id]) R[id].set = R[id].min;
    for (const id of ['solar', 'wind']) if (R[id] && !R[id].locked) R[id].set = Math.max(0, R[id].out - 400 * (fm - F0) * 10);
    if (im && !im.refused) im.set = Math.max(im.min, im.out - 300);
  } else if (fm < F0 - 0.02) {
    for (const id of ['solar', 'wind']) if (R[id] && !R[id].locked) R[id].set = R[id].cap;
    if (R.pumped && R.pumped.set < 0) R.pumped.set = 0;
  }
  if (R.synth) R.synth.set = sim.level.grid.rocofLimit > 0 ? R.synth.cap : 0;
  if (R.dr) R.dr.set = err > 0.15 ? R.dr.cap : 0;
}

let wins = 0, total = 0;
for (const level of data.levels) {
  if (only && level.id !== only) continue;
  const sim = new Sim(data, level, diff, { seed: level.id });
  const st = { last: -1 };
  let steps = 0;
  while ((sim.state === 'running' || sim.state === 'ending') && steps < 200000) {
    bot(sim, st);
    sim.step(DT);
    steps++;
    sim.out.length = 0;
  }
  const r = sim.result;
  total++;
  if (r.won) wins++;
  const g = r.grades;
  console.log(
    `${String(level.id).padStart(2)} ${level.name.padEnd(26)} ${r.won ? 'WIN ' : 'LOSE'} ${r.grade} ` +
    `stars=${r.nStars} green=${(r.greenPct * 100).toFixed(0)}%/${level.goals.green * 100} ` +
    `cost=${r.cost.toFixed(0)}/${r.budget.toFixed(0)} f=[${r.minF.toFixed(2)},${r.maxF.toFixed(2)}] ` +
    `P${g.perfect} G${g.good} W${g.wobble} S${g.shed} foil=${r.foiled} miss=${r.missed} ` +
    `${r.boss ? `boss=${(r.boss.hp * 100).toFixed(0)}% ` : ''}score=${r.score}/${Math.round(level.maxScore * diff.score)} ${r.won ? '' : r.why}`);
}
console.log(`${wins}/${total} levels won on ${diffId}`);
