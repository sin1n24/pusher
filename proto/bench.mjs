import R from '../vendor/rapier-det-0.21.0.mjs';
import * as S from './sim.js';
await R.init();
const cases = [['cyl',300],['cyl',200],['cyl',150],['hull',300,12],['hull',300,8],['hull',200,12]];
for (const [shape, n, polyN] of cases) {
  Object.assign(S.CFG, {shape, initCoins:n, polyN: polyN||12});
  const sim = S.createSim(R, 1);
  let t0 = performance.now();
  const inp = S.testScript(0); let k=0;
  for (let t=0;t<1500;t++){ while(k<inp.length&&inp[k][0]===t){S.drop(sim,inp[k][1]);k++;} S.step(sim); }
  const ms=(performance.now()-t0)/1500;
  let alive=0; for(const c of sim.coins) if(c.alive) alive++;
  console.log(shape,n,polyN||'','ms/step',ms.toFixed(2),'alive',alive,'won',sim.won,'contacts?');
  sim.world.free();
}
