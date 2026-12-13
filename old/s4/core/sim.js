// フィジカルプッシャー 物理の核（描画なし・ブラウザ/Node 共通）
// 単位は cm・秒・刻み（60Hz）。結果は刻み数だけで決まり、実時間は使わない。
// 物理の経路では Math.sin/cos/pow/exp など実装依存の関数を使わない（+ - * / と Math.sqrt のみ）。
//
// SIM_VER：同じ手順の結果を変える変更（物理・初期の山の作り方・部品の動き・量子化・終了条件・スコア）を
// したら必ず上げる。上げる前に旧版の写しを残し、tools/check.mjs --update で基準を作り直す。

export const SIM_VER = 's4';   // s4: FEVER（15枚獲得で8秒間 獲得2倍）・中盤の CHANCE（制限時間の半分でコイン12枚が降る）。s3: 虹コイン・コインタワー・角の丸い円柱・接触の固さ120。s2: 1刻み2分割・lengthUnit 3。s1・s2 は未公開

export const CFG = {
  hz: 60,
  substeps: 2,              // 1刻みを何回に分けて物理を解くか（2でめり込み・すり抜けが大きく減る。重さ約1.5倍）
  iters: 4,                 // ソルバーの反復回数
  ccdAll: false,            // 導入のコインにも突き抜け防止を付ける
  contactHz: 120,           // 接触の固さ（既定は柔らかく、10枚積むと厚みの2/3まで重なった。240 では弾ける）
  lengthUnit: 3,            // 物理の長さの目安（単位が cm なので 1m=100）。接触の予測距離・許容めり込みがこれに比例
  rainY: 4, rainYJ: 3,      // 初期の山を降らせる高さ
  gravity: -981,
  coinR: 1.25, coinHH: 0.15,
  coinFric: 0.5,            // コインの摩擦（0.35 だと滑りすぎて、連打でいくらでも取れた）
  shape: 'round', round: 0.05,   // 角の丸い円柱（積み重ねが安定する）
  dropGap: 15,              // 投入の最小間隔（刻み）
  xSteps: 64,               // 投入位置の段階
  feverNeed: 15, feverTicks: 480,
  chanceCoins: 12,   // CHANCE：制限時間のちょうど半分で、場の上からコインが降る（毎回同じ位置）   // FEVER：普通のコインと虹・タワーを合わせて15枚取ると、8秒間 獲得が2倍
  dropXMin: -12, dropXMax: 12, dropY: 10, dropZ: -14,
  endIdle: 180,             // 手持ち0のまま、この刻みのあいだ獲得が無ければ終了
  windDown: 180,            // 時間切れの後、落ち着くまで見届ける刻み
  rain: { waves: 5, gap: 40, settle: 300 },   // 初期の山：何回に分けて降らせ、何刻み落ち着かせるか
  field: { hx: 15, front: 10, back: -32, wallH: 12 },
  wallFrontZ: -18,          // 奥の壁の前面（プッシャー上面のコインを掻き落とす）
  pusher: { zBack: -18, hy: 1.5, hz: 6 },   // 鍵の高さ・奥行きの半分（幅は鍵ごと）
};

function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

// 正規化した四元数（sin/cos を使わずに作る）
function tiltQuat(a, b) {
  const n = Math.sqrt(a * a + b * b + 1);
  return { x: a / n, y: 0, z: b / n, w: 1 / n };
}

// コインの形。shape: 'cyl' 円柱 / 'round' 角の丸い円柱 / 'hull' 正多角柱（頂点は事前計算の数値）
const POLY12 = [[1,0],[0.8660254037844387,0.5],[0.5,0.8660254037844387],[0,1],[-0.5,0.8660254037844387],[-0.8660254037844387,0.5],[-1,0],[-0.8660254037844387,-0.5],[-0.5,-0.8660254037844387],[0,-1],[0.5,-0.8660254037844387],[0.8660254037844387,-0.5]];
function coinDesc(R) {
  const C = CFG;
  if (C.shape === 'round') return R.ColliderDesc.roundCylinder(C.coinHH - C.round, C.coinR - C.round, C.round);
  if (C.shape === 'hull') {
    const a = [];
    for (const [c, s] of POLY12) a.push(c * C.coinR, C.coinHH, s * C.coinR, c * C.coinR, -C.coinHH, s * C.coinR);
    return R.ColliderDesc.convexHull(new Float32Array(a));
  }
  return R.ColliderDesc.cylinder(C.coinHH, C.coinR);
}

export function dropX(i) {
  return CFG.dropXMin + (CFG.dropXMax - CFG.dropXMin) * i / (CFG.xSteps - 1);
}

// 往復の動き：三角波を 3u^2-2u^3 でなめらかにする（0..1）
function ease(tick, period, phase) {
  const t = ((tick + phase) % period) / period;
  const u = t < 0.5 ? 2 * t : 2 - 2 * t;
  return u * u * (3 - 2 * u);
}

// 鍵の中心の z（奥 zBack から手前へ stroke だけ出る）
export function keyZ(k, tick) {
  return CFG.pusher.zBack + k.stroke / 10 * ease(tick, k.period, k.phase);
}

// stage: core/stage.js の decode 結果
export function createSim(R, stage) {
  const C = CFG, F = C.field, P = C.pusher;
  const world = new R.World({ x: 0, y: C.gravity, z: 0 });
  world.timestep = 1 / (C.hz * C.substeps);
  world.numSolverIterations = C.iters;
  world.lengthUnit = C.lengthUnit;
  if (C.pgs) world.integrationParameters.numInternalPgsIterations = C.pgs;
  if (C.contactHz) world.integrationParameters.contact_natural_frequency = C.contactHz;

  const fixedBox = (hx, hy, hz, x, y, z) => {
    const b = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, y, z));
    world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setFriction(0.3), b);
  };
  const fieldLen = (F.front - F.back) / 2, fieldMid = (F.front + F.back) / 2;
  fixedBox(F.hx, 1, fieldLen, 0, -1, fieldMid);
  fixedBox(0.5, F.wallH / 2, fieldLen, -F.hx - 0.5, F.wallH / 2, fieldMid);
  fixedBox(0.5, F.wallH / 2, fieldLen, F.hx + 0.5, F.wallH / 2, fieldMid);
  const wallBottom = P.hy * 2 + 0.05;
  const wlen = (C.wallFrontZ - F.back) / 2;
  fixedBox(F.hx, (F.wallH - wallBottom) / 2, wlen, 0, wallBottom + (F.wallH - wallBottom) / 2, F.back + wlen);

  // 部品（stage.parts の順に作る：順序も結果に関わる）
  // 鍵盤プッシャー：押し出し板を幅の違う鍵に分け、鍵ごとに周期・位相をずらして動かす
  const keys = [];
  for (const p of stage.parts) {
    if (p.type === 'keys' && keys.length === 0) {
      let x0 = -F.hx;
      for (const k of p.keys) {
        const hw = k.w / 20 - 0.05;                 // 隣の鍵とのすき間 1mm
        const x = x0 + k.w / 20;
        const body = world.createRigidBody(
          R.RigidBodyDesc.kinematicPositionBased().setTranslation(x, P.hy + 0.001, keyZ(k, 0)));
        world.createCollider(R.ColliderDesc.cuboid(hw, P.hy, P.hz).setFriction(0.3), body);
        keys.push({ body, key: k, x, hw });
        x0 += k.w / 10;
      }
    } else if (p.type === 'peg') {
      const b = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(p.x / 10, p.h / 20, p.z / 10));
      world.createCollider(R.ColliderDesc.cylinder(p.h / 20, p.r / 10).setFriction(0.3), b);
    } else if (p.type === 'block') {
      fixedBox(p.w / 20, p.h / 20, p.d / 20, p.x / 10, p.h / 20, p.z / 10);
    }
  }

  const coins = [];
  const limit = stage.time * C.hz;
  const sim = {
    R, world, stage, keys, coins,
    tick: 0, startTick: 0, started: false,
    hand: stage.hand, won: 0, score: 0, dropped: 0, events: [], feverMeter: 0, feverUntil: -1,
    lastDrop: -1e9, lastWin: -1e9, limit, over: false, overReason: '',
  };

  // kind: 'n' 普通 / 'r' 虹コイン / 't' タワーのコイン。value: 獲得したときの点（何枚分か）
  sim.addCoin = (x, y, z, q, ccd, kind = 'n', value = 1) => {
    const body = world.createRigidBody(
      R.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(q).setCcdEnabled(!!ccd));
    world.createCollider(coinDesc(R).setDensity(1).setFriction(CFG.coinFric).setRestitution(0.05), body);
    const c = { body, id: coins.length, alive: true, kind, value };
    coins.push(c);
    return c;
  };

  // 初期の山：区画を混ぜ、何回かに分けて上から降らせる
  const rnd = lcg(stage.seed);
  const cells = [];
  const towers = stage.parts.filter(p => p.type === 'tower');
  for (let zi = 0; zi < 9; zi++) for (let xi = 0; xi < 10; xi++) {
    const x = -12.4 + xi * 2.75, z = -16 + zi * 2.75;
    // タワーの周りには降らせない（タワーは最初から床に積んで立てる）
    if (towers.some(t => { const dx = x - t.x / 10, dz = z - t.z / 10; return dx * dx + dz * dz < 2.9 * 2.9; })) continue;
    cells.push([x, z]);
  }
  const waves = [];
  let left = stage.coins;
  for (let w = 0; w < C.rain.waves; w++) {
    const n = Math.min(left, Math.ceil(stage.coins / C.rain.waves), cells.length);
    left -= n;
    const order = cells.map((c, i) => i);
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t; }
    const list = [];
    for (let i = 0; i < n; i++) {
      const [x, z] = cells[order[i]];
      list.push([x + (rnd() - 0.5) * 0.8, C.rainY + rnd() * C.rainYJ, z + (rnd() - 0.5) * 0.8, (rnd() - 0.5), (rnd() - 0.5)]);
    }
    waves.push(list);
  }
  // 特別なコイン：雨が降り終わった時点で、決められた場所の上から落とす
  sim.specials = stage.parts.filter(p => p.type === 'rainbow');
  sim.towers = towers;
  sim.introTicks = C.rain.waves * C.rain.gap + C.rain.settle;
  sim.waves = waves;
  return sim;
}

// 導入（初期の山を降らせて落ち着かせる）を1刻み進める。終わったら true
export function introStep(sim) {
  const C = CFG;
  if (sim.tick === 0) {
    for (const p of sim.towers) for (let i = 0; i < p.n; i++)
      sim.addCoin(p.x / 10, C.coinHH + i * C.coinHH * 2, p.z / 10, tiltQuat(0, 0), false, 't', p.v);
  }
  if (sim.tick % C.rain.gap === 0) {
    const w = sim.tick / C.rain.gap;
    if (w < sim.waves.length) for (const [x, y, z, a, b] of sim.waves[w]) sim.addCoin(x, y, z, tiltQuat(a, b), C.ccdAll);
    if (w === sim.waves.length) {
      for (const p of sim.specials) {
        sim.addCoin(p.x / 10, 7, p.z / 10, tiltQuat(0, 0), true, 'r', p.v);
      }
    }
  }
  step(sim);
  if (sim.tick >= sim.introTicks) {
    sim.started = true;
    sim.startTick = sim.tick;
    sim.won = 0; sim.score = 0; sim.events = []; sim.feverMeter = 0; sim.feverUntil = -1;
    return true;
  }
  return false;
}

export function buildIntro(sim) { while (!introStep(sim)) {} }

// 開始からの刻み
export function playTick(sim) { return sim.tick - sim.startTick; }
// CHANCE の刻み（制限時間の半分）
export function chanceTick(sim) { return sim.limit >> 1; }

export function canDrop(sim) {
  return sim.started && !sim.over && sim.hand > 0 &&
    playTick(sim) < sim.limit && sim.tick - sim.lastDrop >= CFG.dropGap;
}

export function drop(sim, xi) {
  if (!canDrop(sim) || !(xi >= 0 && xi < CFG.xSteps)) return false;
  sim.hand--; sim.dropped++;
  sim.lastDrop = sim.tick;
  sim.addCoin(dropX(xi), CFG.dropY, CFG.dropZ, tiltQuat(0.08, 0.05), true);
  return true;
}

export function step(sim) {
  if (sim.over) return;
  const n = CFG.substeps;
  for (let i = 1; i <= n; i++) {
    for (const k of sim.keys) {
      k.body.setNextKinematicTranslation({ x: k.x, y: CFG.pusher.hy + 0.001, z: keyZ(k.key, sim.tick + i / n) });
    }
    sim.world.step();
  }
  sim.tick++;
  if (sim.started && playTick(sim) === chanceTick(sim)) {
    for (let i = 0; i < CFG.chanceCoins; i++) {
      const col = i % 4, row = (i / 4) | 0;
      sim.addCoin(-9 + col * 6 + (row % 2) * 3 - 1.5, 9 + row * 1.2, -9 + row * 3.5, tiltQuat(0.06 * (col - 1.5), 0.04 * (row - 1)), true);
    }
  }
  for (const c of sim.coins) {
    if (!c.alive) continue;
    const p = c.body.translation();
    if (p.y < -3) {
      c.alive = false;
      sim.world.removeRigidBody(c.body);
      c.body = null;
      if (sim.started && p.z > CFG.field.front) {
        const fever = sim.tick < sim.feverUntil, mult = fever ? 2 : 1;
        sim.won++; sim.score += c.value * mult; sim.hand++; sim.lastWin = sim.tick;
        let feverStart = false;
        if (!fever && ++sim.feverMeter >= CFG.feverNeed) { sim.feverMeter = 0; sim.feverUntil = sim.tick + CFG.feverTicks; feverStart = true; }
        sim.events.push({ tick: sim.tick, kind: c.kind, value: c.value * mult, x: p.x, fever, feverStart });   // 演出用（結果には関わらない）
      }
      else if (p.z <= CFG.field.front) sim.lost = (sim.lost || 0) + 1;   // 床や壁を抜けて消えた（あってはならない）
    }
  }
  if (sim.started) {
    const t = playTick(sim);
    const quiet = sim.tick - Math.max(sim.lastDrop, sim.lastWin);
    if (sim.hand === 0 && quiet >= CFG.endIdle) { sim.over = true; sim.overReason = 'empty'; }
    else if (t >= sim.limit + CFG.windDown) { sim.over = true; sim.overReason = 'time'; }
  }
}

// 手順 [[開始からの刻み, 位置], ...] を終了まで再生する（描画なし）
export function replay(R, stage, inputs, maxTicks = 1e6) {
  const sim = createSim(R, stage);
  buildIntro(sim);
  let k = 0;
  while (!sim.over && playTick(sim) < maxTicks) {
    const t = playTick(sim);
    while (k < inputs.length && inputs[k][0] === t) { drop(sim, inputs[k][1]); k++; }
    step(sim);
  }
  const res = { hash: hashSim(sim), score: sim.score, won: sim.won, dropped: sim.dropped, hand: sim.hand, end: playTick(sim), reason: sim.overReason };
  sim.world.free();
  return res;
}

// 状態の指紋：生きている全コインの位置・回転・速度を f32 のビット列で FNV-1a
export function hashSim(sim) {
  const alive = sim.coins.filter(c => c.alive);
  const buf = new Float32Array(alive.length * 11 + 5);
  let i = 0;
  for (const c of alive) {
    const p = c.body.translation(), q = c.body.rotation(), v = c.body.linvel();
    buf[i++] = c.id; buf[i++] = p.x; buf[i++] = p.y; buf[i++] = p.z;
    buf[i++] = q.x; buf[i++] = q.y; buf[i++] = q.z; buf[i++] = q.w;
    buf[i++] = v.x; buf[i++] = v.y; buf[i++] = v.z;
  }
  buf[i++] = sim.tick; buf[i++] = sim.won; buf[i++] = sim.hand; buf[i++] = sim.dropped; buf[i++] = sim.score;   // FEVER は score に表れる
  const u8 = new Uint8Array(buf.buffer);
  let h = 0x811c9dc5;
  for (let j = 0; j < u8.length; j++) { h ^= u8[j]; h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

// 導入後の山を保存しておき、2回目からはすぐ始める（リトライを速く）。
// 保存から戻したものと、最初から計算したものの結果が一致することは tools/check.mjs で確かめる。
export function snapshotSim(sim) {
  return {
    bytes: sim.world.takeSnapshot(),
    coins: sim.coins.map(c => ({ h: c.alive ? c.body.handle : -1, id: c.id, alive: c.alive, kind: c.kind, value: c.value })),
    keys: sim.keys.map(k => ({ h: k.body.handle, key: k.key, x: k.x, hw: k.hw })),
    tick: sim.tick, introTicks: sim.introTicks, lost: sim.lost || 0,
  };
}

export function restoreSim(R, stage, snap) {
  const world = R.World.restoreSnapshot(snap.bytes);
  const coins = snap.coins.map(c => ({ body: c.alive ? world.getRigidBody(c.h) : null, id: c.id, alive: c.alive, kind: c.kind, value: c.value }));
  const keys = snap.keys.map(k => ({ body: world.getRigidBody(k.h), key: k.key, x: k.x, hw: k.hw }));
  const sim = {
    R, world, stage, keys, coins,
    tick: snap.tick, startTick: snap.tick, started: true, introTicks: snap.introTicks,
    hand: stage.hand, won: 0, score: 0, dropped: 0, events: [], lost: snap.lost, feverMeter: 0, feverUntil: -1,
    lastDrop: -1e9, lastWin: -1e9, limit: stage.time * CFG.hz, over: false, overReason: '',
    specials: [], waves: [],
  };
  sim.addCoin = (x, y, z, q, ccd, kind = 'n', value = 1) => {
    const body = world.createRigidBody(
      R.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(q).setCcdEnabled(!!ccd));
    world.createCollider(coinDesc(R).setDensity(1).setFriction(CFG.coinFric).setRestitution(0.05), body);
    const c = { body, id: coins.length, alive: true, kind, value };
    coins.push(c);
    return c;
  };
  return sim;
}
