import R from '../vendor/rapier-det-0.21.0.mjs';
import * as S from './sim.js';
await R.init();
const r = S.replay(R, S.testScript(0), 1800, 1, 300);
console.log(JSON.stringify(r));
