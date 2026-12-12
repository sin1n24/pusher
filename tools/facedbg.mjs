import R from '../vendor/rapier-det-0.21.0.mjs';
import * as S from '../core/sim.js';
import { STAGES } from '../core/stages.js';
await R.init();
const C = S.CFG;
const sim = S.createSim(R, STAGES[0].stage);
S.buildIntro(sim);
let shown = 0;
for (let t = 0; t < 900 && shown < 8; t++) {
  if (t % 40 === 20) S.drop(sim, (t * 7) % 64);
  S.step(sim);
  if (t % 30) continue;
  for (const c of sim.coins) {
    if (!c.alive) continue;
    const p = c.body.translation(), q = c.body.rotation();
    for (const k of sim.keys) {
      const kp = k.body.translation(), zf = kp.z + C.pusher.hz;
      if (Math.abs(p.x - kp.x) < k.hw - 0.3 && p.y < C.pusher.hy * 2 - 0.3 && p.z > zf - 1 && p.z < zf + C.coinR - 0.3) {
        const upY = 1 - 2 * (q.x * q.x + q.z * q.z);   // コインの軸の上向き成分（1=平ら、0=立っている）
        const v = c.body.linvel();
        console.log(`t${t} coin${c.id} y=${p.y.toFixed(2)} 前面から ${(p.z - zf).toFixed(2)}cm 傾きupY=${upY.toFixed(2)} 鍵z=${kp.z.toFixed(2)} 速度z=${v.z.toFixed(1)} sleep=${c.body.isSleeping()}`);
        shown++;
      }
    }
  }
}
