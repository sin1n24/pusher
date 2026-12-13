// ステージの取れ方を、いくつかの投げ方で測る（導入は1回だけ計算して使い回す）
//   node tools/balance.mjs [ステージ番号] [ステージJSON(省略可)]
import R from '../vendor/rapier-det-0.21.0.mjs';
import * as S from '../core/sim.js';
import * as G from '../core/stage.js';
import { STAGES } from '../core/stages.js';
await R.init();
const idx = +(process.argv[2] || 0);
const st = G.validateStage(process.argv[3] && process.argv[3] !== '-' ? JSON.parse(process.argv[3]) : structuredClone(STAGES[idx].stage));
if (process.argv[4]) Object.assign(S.CFG, JSON.parse(process.argv[4]));   // 物理の設定を上書き
const only = process.argv[5] ? process.argv[5].split(',') : null;          // 投げ方を絞る
const trials = only ? 1 : 2;
const base = S.createSim(R, st); S.buildIntro(base);
const snap = S.snapshotSim(base); base.world.free();
// 鍵の中心 x（cm）と、その位置への投入番号
const keys = st.parts.find(p => p.type === 'keys').keys;
let acc = -15; const kx = keys.map(k => { const c = acc + k.w / 20; acc += k.w / 10; return c; });
const toXi = x => Math.max(0, Math.min(S.CFG.xSteps - 1, Math.round((x - S.CFG.dropXMin) / (S.CFG.dropXMax - S.CFG.dropXMin) * (S.CFG.xSteps - 1))));
const longest = keys.reduce((b, k, i) => k.stroke > keys[b].stroke ? i : b, 0);
const xiLong = toXi(kx[longest]);
// 山読み：手前のふち近く（z 3〜10cm）に溜まった価値が一番多い列（8列）を狙う
let cur = null;
const readPile = () => {
  const lane = new Array(8).fill(0);
  for (const c of cur.coins) { if (!c.alive) continue; const p = c.body.translation(); if (p.z > 3 && p.z < 10 && p.y > 0) { const l = Math.max(0, Math.min(7, Math.floor((p.x + 15) / 3.75))); lane[l] += c.value; } }
  let b = 0; for (let i = 1; i < 8; i++) if (lane[i] > lane[b]) b = i;
  return toXi(-15 + 3.75 * (b + 0.5));
};
let seed = 7; const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const plans = {
  '散らす(0.7秒おき)': t => t % 42 === 0 ? Math.floor(rnd() * 64) : -1,
  '中央(0.7秒おき)': t => t % 42 === 0 ? 28 + Math.floor(rnd() * 8) : -1,
  '左右の端(0.7秒おき)': t => t % 42 === 0 ? (rnd() < 0.5 ? 2 : 61) : -1,
  '連打(0.25秒おき)': t => t % 15 === 0 ? Math.floor(rnd() * 64) : -1,
  'ゆっくり(2秒おき)': t => t % 120 === 0 ? Math.floor(rnd() * 64) : -1,
  'なし': t => -1,
  '最長の鍵(0.7秒おき)': t => t % 42 === 0 ? xiLong : -1,
  '最長の鍵(0.25秒おき)': t => t % 15 === 0 ? xiLong : -1,
  '山読み(0.7秒おき)': t => t % 42 === 0 ? readPile() : -1,
  '山読み(0.25秒おき)': t => t % 15 === 0 ? readPile() : -1,
  '虹の列(0.7秒おき)': t => t % 42 === 0 ? 30 + Math.floor(rnd() * 5) - 2 : -1,
  '虹の列(0.4秒おき)': t => t % 24 === 0 ? 30 + Math.floor(rnd() * 5) - 2 : -1,
};
for (const [name, plan] of Object.entries(plans)) {
  if (only && !only.some(o => name.startsWith(o))) continue;
  for (let trial = 0; trial < trials; trial++) {
    const sim = S.restoreSim(R, st, snap); cur = sim;
    let first = -1;
    while (!sim.over) {
      const t = S.playTick(sim), xi = plan(t);
      if (xi >= 0) S.drop(sim, xi);
      S.step(sim);
      if (first < 0 && sim.won > 0) first = S.playTick(sim);
    }
    const r = sim.events.filter(e => e.kind === 'r').length, tw = sim.events.filter(e => e.kind === 't').length;
    const rT = sim.events.find(e => e.kind === 'r'), tT = sim.events.find(e => e.kind === 't');
    console.log(`${name.padEnd(12, '　')} 点 ${String(sim.score).padStart(3)} 枚 ${String(sim.won).padStart(3)} 投入 ${String(sim.dropped).padStart(3)} 最初 ${(first / 60).toFixed(1)}s 虹 ${r}${rT ? '@' + ((rT.tick - sim.startTick) / 60).toFixed(0) + 's' : ''} タワー ${tw}${tT ? '@' + ((tT.tick - sim.startTick) / 60).toFixed(0) + 's' : ''} 終了 ${sim.overReason}`);
    sim.world.free();
  }
}
