// コインの「めり込み」を数える：床（中心が床面より下）・壁（中心が壁の内側を越える）・鍵の箱の中
import R from '../vendor/rapier-det-0.21.0.mjs';
import * as S from '../core/sim.js';
import { STAGES } from '../core/stages.js';
await R.init();
const C = S.CFG;
export function countEmbed(sim) {
  let floor = 0, wall = 0, key = 0, back = 0, face = 0;
  for (const c of sim.coins) {
    if (!c.alive) continue;
    const p = c.body.translation();
    if (p.z < C.field.front - 0.5 && p.y < 0.1 && Math.abs(p.x) < C.field.hx) floor++;
    if (Math.abs(p.x) > C.field.hx - 0.05 && p.y > -1) wall++;
    if (p.z < C.wallFrontZ - 0.1 && p.y > C.pusher.hy * 2 + 0.2) back++;
    for (const k of sim.keys) {
      const kp = k.body.translation();
      // 鍵の前面からのめり込み：平らなコインが前面より 3mm 以上内側に入っている
      const zf = kp.z + C.pusher.hz;
      if (Math.abs(p.x - kp.x) < k.hw - 0.3 && p.y < C.pusher.hy * 2 - 0.3 && p.z > zf - 1 && p.z < zf + C.coinR - 0.3) face++;
      if (Math.abs(p.x - kp.x) < k.hw - 0.2 && Math.abs(p.z - kp.z) < C.pusher.hz - 0.2 && p.y < C.pusher.hy * 2 - 0.2) key++;
    }
  }
  return { floor, wall, key, back, face };
}
const which = +(process.argv[2] || 0), ticks = +(process.argv[3] || 1500);
if (process.argv[4]) Object.assign(C, JSON.parse(process.argv[4]));
const T0 = performance.now();
const sim = S.createSim(R, STAGES[which].stage);
let maxI = { floor: 0, wall: 0, key: 0, back: 0, face: 0 }, t = 0;
while (!S.introStep(sim)) { const e = countEmbed(sim); for (const k in e) maxI[k] = Math.max(maxI[k], e[k]); }
const endI = countEmbed(sim);
let maxP = { floor: 0, wall: 0, key: 0, back: 0, face: 0 }, sumP = { floor: 0, wall: 0, key: 0, back: 0, face: 0 };
const inp = Array.from({ length: 60 }, (_, k) => [20 + k * 40, (k * 23) % 64]); let k = 0;
for (t = 0; t < ticks; t++) {
  while (k < inp.length && inp[k][0] === t) { S.drop(sim, inp[k][1]); k++; }
  S.step(sim);
  const e = countEmbed(sim); for (const q in e) { maxP[q] = Math.max(maxP[q], e[q]); sumP[q] += e[q]; }
}
console.log(STAGES[which].name, '抜け', sim.lost || 0, JSON.stringify({ sub: C.substeps, it: C.iters, ccd: C.ccdAll }), ((performance.now() - T0) / (ticks + sim.introTicks)).toFixed(1) + 'ms/刻み', '導入中の最大', JSON.stringify(maxI), '導入後', JSON.stringify(endI), 'プレイ中の最大', JSON.stringify(maxP), '平均', JSON.stringify(Object.fromEntries(Object.entries(sumP).map(([a, b]) => [a, +(b / ticks).toFixed(2)]))));
