// 保存した山から戻した再生と、最初から計算した再生が一致するか
import R from '../vendor/rapier-det-0.21.0.mjs';
import * as S from '../core/sim.js';
import { STAGES } from '../core/stages.js';
await R.init();
const st = STAGES[0].stage;
const inp = Array.from({ length: 40 }, (_, k) => [20 + k * 37, (k * 29) % 64]);
function run(sim) {
  let k = 0;
  while (!sim.over && S.playTick(sim) < 1500) {
    const t = S.playTick(sim);
    while (k < inp.length && inp[k][0] === t) { S.drop(sim, inp[k][1]); k++; }
    S.step(sim);
  }
  const r = { h: S.hashSim(sim), score: sim.score, won: sim.won, kinds: sim.events.map(e => e.kind).join('') };
  sim.world.free();
  return r;
}
const a = S.createSim(R, st); S.buildIntro(a);
const snap = S.snapshotSim(a);
console.log('スナップショット', snap.bytes.length, 'バイト');
const ra = run(a);
const rb = run(S.restoreSim(R, st, snap));
const rc = run(S.restoreSim(R, st, snap));
console.log('最初から', JSON.stringify(ra));
console.log('復元1   ', JSON.stringify(rb));
console.log('復元2   ', JSON.stringify(rc));
console.log(ra.h === rb.h && rb.h === rc.h ? 'OK 一致' : 'NG 不一致');
