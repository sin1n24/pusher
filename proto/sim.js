// フィジカルプッシャー 決定性検証用の物理コア（描画なし・ブラウザ/Node 共通）
// 単位は cm・秒。物理の経路では Math.sin/cos/pow/exp など実装依存の関数を使わない
// （+ - * / と Math.sqrt は IEEE754 で結果が一意）。

export const PHYS_VER = 'p0';

export const CFG = {
  hz: 60,                 // 物理の刻み
  gravity: -981,
  coinR: 1.25, coinHH: 0.15,   // 半径・半分の厚み
  initCoins: 300,
  settleTicks: 360,       // 初期の山を落ち着かせる刻み数
  hand: 20,               // 手持ち
  dropGap: 12,            // 投入の最小間隔（刻み）
  xSteps: 64,             // 投入位置の段階
  dropXMin: -12, dropXMax: 12, dropY: 10, dropZ: -14,
  pusher: { period: 240, zBack: -18, zFront: -11, hx: 14.9, hy: 1.5, hz: 6 },
  field: { hx: 15, front: 10, back: -32, wallH: 12 },
  wallFrontZ: -18,
  shape: 'cyl', iters: 4, polyN: 12,   // shape: cyl が最速（hull は3〜4倍遅い）        // 奥の壁の前面（プッシャー上面のコインを掻き落とす）
};

// 決定的な乱数（32bit LCG）
function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

// 正規化した四元数（sin/cos を使わずに作る）
function tiltQuat(a, b) {
  const n = Math.sqrt(a * a + b * b + 1);
  return { x: a / n, y: 0, z: b / n, w: 1 / n };
}

// 正 N 角柱の頂点。実装依存を避けるため cos/sin は使わず、事前に計算した数値を直接持つ
const POLY = {
  8: [[1,0],[0.7071067811865476,0.7071067811865476],[0,1],[-0.7071067811865476,0.7071067811865476],[-1,0],[-0.7071067811865476,-0.7071067811865476],[0,-1],[0.7071067811865476,-0.7071067811865476]],
  12: [[1,0],[0.8660254037844387,0.5],[0.5,0.8660254037844387],[0,1],[-0.5,0.8660254037844387],[-0.8660254037844387,0.5],[-1,0],[-0.8660254037844387,-0.5],[-0.5,-0.8660254037844387],[0,-1],[0.5,-0.8660254037844387],[0.8660254037844387,-0.5]],
};
function coinHullPts() {
  const r = CFG.coinR, h = CFG.coinHH, a = [];
  for (const [c, s] of POLY[CFG.polyN]) { a.push(c * r, h, s * r, c * r, -h, s * r); }
  return new Float32Array(a);
}

export function pusherZ(tick) {
  const P = CFG.pusher;
  const t = (tick % P.period) / P.period;
  const u = t < 0.5 ? 2 * t : 2 - 2 * t;
  const s = u * u * (3 - 2 * u);
  return P.zBack + (P.zFront - P.zBack) * s;
}

export function dropX(i) {
  return CFG.dropXMin + (CFG.dropXMax - CFG.dropXMin) * i / (CFG.xSteps - 1);
}

export function createSim(R, seed = 1) {
  const C = CFG, F = C.field, P = C.pusher;
  const world = new R.World({ x: 0, y: C.gravity, z: 0 });
  world.timestep = 1 / C.hz;
  world.numSolverIterations = C.iters;

  const fixed = (hx, hy, hz, x, y, z) => {
    const b = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, y, z));
    world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setFriction(0.3), b);
  };
  const fieldLen = (F.front - F.back) / 2, fieldMid = (F.front + F.back) / 2;
  fixed(F.hx, 1, fieldLen, 0, -1, fieldMid);                                  // 床（上面 y=0）
  fixed(0.5, F.wallH / 2, fieldLen, -F.hx - 0.5, F.wallH / 2, fieldMid);      // 左壁
  fixed(0.5, F.wallH / 2, fieldLen, F.hx + 0.5, F.wallH / 2, fieldMid);       // 右壁
  const wallBottom = P.hy * 2 + 0.05;
  const wlen = (C.wallFrontZ - F.back) / 2;
  fixed(F.hx, (F.wallH - wallBottom) / 2, wlen, 0, wallBottom + (F.wallH - wallBottom) / 2, F.back + wlen); // 奥の壁

  const pusher = world.createRigidBody(
    R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, P.hy + 0.001, pusherZ(0)));
  world.createCollider(R.ColliderDesc.cuboid(P.hx, P.hy, P.hz).setFriction(0.3), pusher);

  const coins = [];   // {body, id, alive}
  const sim = { R, world, pusher, coins, tick: 0, hand: C.hand, won: 0, lastDrop: -1e9, started: false };

  function addCoin(x, y, z, q, ccd) {
    const desc = R.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(q).setCcdEnabled(!!ccd);
    const body = world.createRigidBody(desc);
    const cd = C.shape === 'hull'
      ? R.ColliderDesc.convexHull(coinHullPts())
      : C.shape === 'round'
      ? R.ColliderDesc.roundCylinder(C.coinHH - 0.05, C.coinR - 0.05, 0.05)
      : R.ColliderDesc.cylinder(C.coinHH, C.coinR);
    world.createCollider(cd
      .setDensity(1).setFriction(0.35).setRestitution(0.05), body);
    const c = { body, id: coins.length, alive: true };
    coins.push(c);
    return c;
  }
  sim.addCoin = addCoin;

  // 初期の山：シードから並べて落とし、落ち着かせる
  const rnd = lcg(seed);
  const cols = 10, zs = [-9, -6.5, -4, -1.5, 1, 3.5, 6, 8.5];
  let n = 0, layer = 0;
  while (n < C.initCoins) {
    for (const z of zs) {
      for (let i = 0; i < cols && n < C.initCoins; i++) {
        const x = -12.4 + i * 2.75 + (rnd() - 0.5) * 0.6;
        const zz = z + (rnd() - 0.5) * 0.6 + (layer & 1) * 1.2;
        const y = 0.3 + layer * 0.45 + rnd() * 0.1;
        addCoin(x, y, zz, tiltQuat((rnd() - 0.5) * 0.2, (rnd() - 0.5) * 0.2), false);
        n++;
      }
    }
    layer++;
  }
  for (let i = 0; i < C.settleTicks; i++) step(sim);
  sim.won = 0;           // 落ち着かせる間に落ちた分は数えない
  sim.started = true;
  sim.startTick = sim.tick;
  return sim;
}

export function canDrop(sim) {
  return sim.hand > 0 && sim.tick - sim.lastDrop >= CFG.dropGap;
}

export function drop(sim, xi) {
  if (!canDrop(sim)) return false;
  sim.hand--;
  sim.lastDrop = sim.tick;
  sim.addCoin(dropX(xi), CFG.dropY, CFG.dropZ, tiltQuat(0.08, 0.05), true);
  return true;
}

export function step(sim) {
  const z = pusherZ(sim.tick + 1);
  sim.pusher.setNextKinematicTranslation({ x: 0, y: CFG.pusher.hy + 0.001, z });
  sim.world.step();
  sim.tick++;
  for (const c of sim.coins) {
    if (!c.alive) continue;
    const p = c.body.translation();
    if (p.y < -3) {
      c.alive = false;
      sim.world.removeRigidBody(c.body);
      c.body = null;
      if (sim.started && p.z > CFG.field.front) { sim.won++; sim.hand++; }
    }
  }
}

// 手順 [[tick, xi], ...]（tick は開始からの刻み）を endTick まで再生し、途中の指紋を返す
export function replay(R, inputs, endTick, seed = 1, every = 500) {
  const sim = createSim(R, seed);
  const marks = [];
  let k = 0;
  for (let t = 0; t < endTick; t++) {
    while (k < inputs.length && inputs[k][0] === t) { drop(sim, inputs[k][1]); k++; }
    step(sim);
    if ((t + 1) % every === 0) marks.push(hashSim(sim));
  }
  const res = { marks, final: hashSim(sim), won: sim.won, hand: sim.hand, alive: sim.coins.filter(c => c.alive).length };
  sim.world.free();
  return res;
}

// 状態の指紋：生きている全コインの位置・回転・速度を f32 のビット列で FNV-1a
export function hashSim(sim) {
  const alive = sim.coins.filter(c => c.alive);
  const buf = new Float32Array(alive.length * 11 + 3);
  let i = 0;
  for (const c of alive) {
    const p = c.body.translation(), q = c.body.rotation(), v = c.body.linvel();
    buf[i++] = c.id; buf[i++] = p.x; buf[i++] = p.y; buf[i++] = p.z;
    buf[i++] = q.x; buf[i++] = q.y; buf[i++] = q.z; buf[i++] = q.w;
    buf[i++] = v.x; buf[i++] = v.y; buf[i++] = v.z;
  }
  buf[i++] = sim.tick; buf[i++] = sim.won; buf[i++] = sim.hand;
  const u8 = new Uint8Array(buf.buffer);
  let h = 0x811c9dc5;
  for (let j = 0; j < u8.length; j++) { h ^= u8[j]; h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

// 検証用の決まった手順
export function testScript(variant = 0) {
  const a = [];
  for (let k = 0; k < 30; k++) a.push([30 + k * (37 + variant), (k * (23 + variant * 6) + variant * 5) % 64]);
  return a;
}

// 手順 ⇔ 短い文字列（varint で前の投入との刻み差 + 位置）
export function encodeInputs(inputs) {
  const bytes = [];
  let prev = 0;
  for (const [t, xi] of inputs) {
    let d = t - prev; prev = t;
    while (d >= 128) { bytes.push((d & 127) | 128); d >>>= 7; }
    bytes.push(d, xi);
  }
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeInputs(str) {
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  const out = [];
  let i = 0, t = 0;
  while (i < s.length) {
    let d = 0, sh = 0, b;
    do { b = s.charCodeAt(i++); d |= (b & 127) << sh; sh += 7; } while (b & 128);
    t += d;
    out.push([t, s.charCodeAt(i++)]);
  }
  return out;
}
