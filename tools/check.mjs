// 回帰テスト：全ステージ×決まった手順を Node で再生し、指紋を基準（ref.json）と比べる
//   node tools/check.mjs           … 照合
//   node tools/check.mjs --update  … 基準を作り直す（SIM_VER を上げたときだけ）
import fs from 'node:fs';
import R from '../vendor/rapier-det-0.21.0.mjs';
import * as S from '../core/sim.js';
import * as G from '../core/stage.js';
import { STAGES } from '../core/stages.js';
await R.init();

const scripts = {
  steady: () => Array.from({ length: 60 }, (_, k) => [20 + k * 40, (k * 23) % 64]),   // 40刻みおき
  rapid: () => Array.from({ length: 200 }, (_, k) => [10 + k * 5, (k * 7) % 64]),     // 投入間隔より速い連打
  none: () => [],                                                                       // 投げない→時間切れ
};
const refPath = new URL('./ref.json', import.meta.url);
const ref = fs.existsSync(refPath) ? JSON.parse(fs.readFileSync(refPath)) : {};
const out = { simVer: S.SIM_VER };
let ng = 0;
for (const { name, stage } of STAGES) {
  const bytes = G.encodeStage(stage);
  const back = G.decodeStage(bytes);
  if (JSON.stringify(G.encodeStage(back)) !== JSON.stringify(bytes)) { console.log('NG 往復', name); ng++; }
  const id = G.stageId(bytes);
  const code = G.bytesToB64u(bytes);
  for (const [sn, f] of Object.entries(scripts)) {
    const t0 = performance.now();
    const r = S.replay(R, back, f());
    const ms = performance.now() - t0;
    const k = `${id}/${sn}`;
    out[k] = r.hash;
    const ok = !ref[k] || ref[k] === r.hash;
    if (!ok) ng++;
    console.log(`${ok ? 'OK' : 'NG'} ${name.padEnd(6, '　')} ${sn.padEnd(6)} 指紋 ${r.hash} 獲得 ${String(r.won).padStart(3)} 投入 ${String(r.dropped).padStart(3)} 終了 ${r.reason}@${(r.end / 60).toFixed(1)}s  ${(ms / 1000).toFixed(1)}s`);
  }
  console.log(`   ${name} ID ${id} コード ${code.length}文字`);
}
// 順序を入れ替えても同じか（前の再生の名残が無いか）
const st0 = STAGES[0].stage;
const a = S.replay(R, st0, scripts.steady()), b = S.replay(R, STAGES[3].stage, scripts.rapid()), c = S.replay(R, st0, scripts.steady());
console.log(a.hash === c.hash ? 'OK 順序入替' : (ng++, 'NG 順序入替'));
// 導入後の山を保存して戻しても、最初から計算したのと同じになるか（リトライ高速化の前提）
{
  const sim0 = S.createSim(R, st0); S.buildIntro(sim0);
  const snap = S.snapshotSim(sim0);
  const run = sim => { const inp = scripts.steady(); let k = 0; while (!sim.over) { const t = S.playTick(sim); while (k < inp.length && inp[k][0] === t) { S.drop(sim, inp[k][1]); k++; } S.step(sim); } const h = S.hashSim(sim); sim.world.free(); return h; };
  const h1 = run(S.restoreSim(R, st0, snap)), h2 = run(sim0);
  console.log(h1 === h2 && h1 === a.hash ? 'OK 保存と復元' : (ng++, `NG 保存と復元 ${h1} ${h2} ${a.hash}`));
}
if (process.argv.includes('--update')) { fs.writeFileSync(refPath, JSON.stringify(out, null, 1)); console.log('基準を更新しました'); }
console.log(ng ? `NG ${ng}件` : 'すべて OK');
process.exit(ng ? 1 : 0);
