// ステージのデータ形式（小さなバイト列 → base64url）とステージ ID
// 数値はすべて整数（長さは mm、時間は刻み）。量子化した整数だけを保存するので、どの端末でも同じ値に戻る。
//
// 形式 v1:
//   [形式 1][seed u32][初期コイン u16][手持ち u8][制限秒 u16][部品数 u8] + 部品…
//   部品: [種類 u8] + 種類ごとの int16 の列
//   1 keys:   [鍵の数 u8] + 鍵ごとに w(mm) stroke(mm) period(刻み) phase(刻み)
//             鍵盤プッシャー。左から並べ、幅の合計は場の幅 300mm ちょうど
//   2 peg:    x z r h (mm)
//   3 block:  x z w d h (mm)
//   4 rainbow: x z v       虹コイン（v 枚分）
//   5 tower:  x z n v      コインタワー（n 枚積み、1枚 v 枚分）
//   6 pile:   x z w d n    コインの山（中心 x z・幅 w・奥行き d の範囲に n 枚を積む。初期コインとは別に足す）
//   7 chance: x z          CHANCE のコインが降る場所（無ければ、ストロークが一番短い鍵の前）
//   8 hole:   x z r mul    ボーナス穴（床に触れたコインの中心が入ると吸い込み、価値×mul を獲得）
//   9 disc:   x z r speed  回転盤（床とほぼ同じ高さ。speed は度/秒、負なら逆回り）

export const KEY_FIELDS = ['w', 'stroke', 'period', 'phase'];
export const FIELD_W = 300;   // 場の幅(mm)
export const PART_FIELDS = {
  peg: ['x', 'z', 'r', 'h'],
  block: ['x', 'z', 'w', 'd', 'h'],
  rainbow: ['x', 'z', 'v'],
  tower: ['x', 'z', 'n', 'v'],
  pile: ['x', 'z', 'w', 'd', 'n'],
  chance: ['x', 'z'],
  hole: ['x', 'z', 'r', 'mul'],
  disc: ['x', 'z', 'r', 'speed'],
};
const TYPE_ID = { keys: 1, peg: 2, block: 3, rainbow: 4, tower: 5, pile: 6, chance: 7, hole: 8, disc: 9 };
const TYPE_NAME = { 1: 'keys', 2: 'peg', 3: 'block', 4: 'rainbow', 5: 'tower', 6: 'pile', 7: 'chance', 8: 'hole', 9: 'disc' };

export function encodeStage(st) {
  const b = [];
  const u8 = v => b.push(v & 255);
  const u16 = v => { u8(v >>> 8); u8(v); };
  const i16 = v => u16(v & 0xffff);
  u8(1);
  u16(st.seed >>> 16); u16(st.seed & 0xffff);
  u16(st.coins); u8(st.hand); u16(st.time); u8(st.parts.length);
  for (const p of st.parts) {
    u8(TYPE_ID[p.type]);
    if (p.type === 'keys') { u8(p.keys.length); for (const k of p.keys) for (const f of KEY_FIELDS) i16(k[f]); }
    else for (const f of PART_FIELDS[p.type]) i16(p[f]);
  }
  return new Uint8Array(b);
}

export function decodeStage(bytes) {
  let i = 0;
  const u8 = () => { if (i >= bytes.length) throw new Error('ステージのデータが途中で切れています'); return bytes[i++]; };
  const u16 = () => (u8() << 8) | u8();
  const i16 = () => { const v = u16(); return v & 0x8000 ? v - 0x10000 : v; };
  const ver = u8();
  if (ver !== 1) throw new Error('未対応のステージ形式です: ' + ver);
  const seed = ((u16() << 16) | u16()) >>> 0;
  const st = { seed, coins: u16(), hand: u8(), time: u16(), parts: [] };
  const n = u8();
  for (let k = 0; k < n; k++) {
    const type = TYPE_NAME[u8()];
    if (!type) throw new Error('未知の部品です');
    const p = { type };
    if (type === 'keys') {
      const m = u8();
      p.keys = [];
      for (let j = 0; j < m; j++) { const k = {}; for (const f of KEY_FIELDS) k[f] = i16(); p.keys.push(k); }
    } else for (const f of PART_FIELDS[type]) p[f] = i16();
    st.parts.push(p);
  }
  validateStage(st);
  return st;
}

// 値の範囲（ここが唯一の定義。検査もエディタのつまみもこれを使う）。[最小, 最大]
export const RANGES = {
  stage: { coins: [0, 450], hand: [1, 99], time: [10, 600] },
  key: { w: [30, 300], stroke: [0, 100], period: [30, 1200], phase: [0, 1199] },   // phase は さらに period 未満
  peg: { x: [-140, 140], z: [-50, 95], r: [3, 30], h: [3, 60] },
  block: { x: [-140, 140], z: [-50, 95], w: [5, 200], d: [5, 100], h: [3, 60] },
  rainbow: { x: [-130, 130], z: [-160, 90], v: [2, 50] },
  tower: { x: [-130, 130], z: [-160, 90], n: [2, 20], v: [1, 10] },
  pile: { x: [-130, 130], z: [-150, 90], w: [30, 300], d: [30, 200], n: [5, 150] },
  chance: { x: [-110, 110], z: [-120, 60] },
  hole: { x: [-125, 125], z: [-100, 85], r: [15, 40], mul: [2, 10] },
  disc: { x: [-120, 120], z: [-90, 80], r: [20, 90], speed: [-180, 180] },
};
export const MAX_COINS = 500;   // 初期コインと山の合計
const NAME_JA = { peg: 'ピン', block: 'ブロック', rainbow: '虹コイン', tower: 'コインタワー', pile: 'コインの山', chance: 'CHANCE の場所', hole: 'ボーナス穴', disc: '回転盤' };

// 物理が壊れない範囲かを確かめる（URL は誰でも書き換えられる）
export function validateStage(st) {
  const bad = m => { throw new Error('ステージの値が範囲外です: ' + m); };
  const out = (v, [lo, hi]) => !Number.isInteger(v) || v < lo || v > hi;
  const R0 = RANGES.stage;
  if (out(st.coins, R0.coins)) bad('コイン数');
  if (out(st.hand, R0.hand)) bad('手持ち');
  if (out(st.time, R0.time)) bad('制限時間');
  if (!Number.isInteger(st.seed) || st.seed < 0 || st.seed > 0xffffffff) bad('山の種');
  const kp = st.parts.filter(p => p.type === 'keys');
  if (kp.length !== 1) bad('鍵盤プッシャーは1つ');
  const ks = kp[0].keys;
  if (ks.length < 1 || ks.length > 10) bad('鍵の数は1〜10');
  if (ks.reduce((a, k) => a + k.w, 0) !== FIELD_W) bad('鍵の幅の合計は300mm');
  for (const k of ks) {
    if (KEY_FIELDS.some(f => out(k[f], RANGES.key[f])) || k.phase >= k.period) bad('鍵');
  }
  if (st.parts.length > 40) bad('部品は40個まで');
  if (st.parts.filter(p => p.type === 'chance').length > 1) bad('CHANCE の場所は1つ');
  if (st.coins + st.parts.reduce((a, p) => a + (p.type === 'pile' ? p.n : 0), 0) > MAX_COINS) bad('コインは合計' + MAX_COINS + '枚まで');
  for (const p of st.parts) {
    if (p.type === 'keys') continue;
    const r = RANGES[p.type];
    if (!r) bad('部品の種類');
    if (PART_FIELDS[p.type].some(f => out(p[f], r[f]))) bad(NAME_JA[p.type]);
  }
  return st;
}

export function bytesToB64u(u8) {
  let s = '';
  for (const b of u8) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function b64uToBytes(str) {
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  const u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return u8;
}

// ステージ ID：バイト列の 64bit 指紋（FNV-1a 64、BigInt を使わず 32bit×2 で計算）を 16 桁の 16 進で
export function stageId(bytes) {
  let hh = 0xcbf29ce4, hl = 0x84222325;          // offset basis 0xcbf29ce484222325
  for (const b of bytes) {
    hl ^= b;
    // 掛ける数 0x100000001b3 = 2^40 + 0x1b3
    const lo = hl >>> 0, hi = hh >>> 0;
    const a = lo & 0xffff, c = lo >>> 16;
    const pLo = a * 0x1b3, pMid = c * 0x1b3;
    let nl = pLo + ((pMid & 0xffff) << 16);
    let carry = Math.floor(nl / 4294967296);
    nl = nl >>> 0;
    let nh = (Math.imul(hi, 0x1b3) + (pMid >>> 16) + carry + (lo << 8)) >>> 0;   // lo * 2^40 の上位分
    hl = nl; hh = nh;
  }
  return (hh >>> 0).toString(16).padStart(8, '0') + (hl >>> 0).toString(16).padStart(8, '0');
}

// 手順 ⇔ 文字列（前の投入との刻み差を varint + 位置 1 バイト）
export function encodeInputs(inputs) {
  const bytes = [];
  let prev = 0;
  for (const [t, xi] of inputs) {
    let d = t - prev; prev = t;
    while (d >= 128) { bytes.push((d & 127) | 128); d >>>= 7; }
    bytes.push(d, xi);
  }
  return bytesToB64u(new Uint8Array(bytes));
}
export function decodeInputs(str) {
  if (!str) return [];
  const s = b64uToBytes(str);
  const out = [];
  let i = 0, t = 0;
  while (i < s.length) {
    let d = 0, sh = 0, b;
    do { b = s[i++]; d += (b & 127) * 2 ** sh; sh += 7; } while (b & 128 && i < s.length);
    t += d;
    if (i >= s.length) throw new Error('手順のデータが途中で切れています');
    out.push([t, s[i++]]);
  }
  return out;
}
