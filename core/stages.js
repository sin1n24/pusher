// 収録ステージ（鍵盤プッシャーの分け方とずらし方で性格を変える）
// 鍵の幅の合計は 300mm。周期・位相は刻み（60 刻み = 1 秒）。
const key = (w, stroke, period, phase) => ({ w, stroke, period, phase });
const base = { coins: 300, hand: 20, time: 60 };

export const STAGES = [
  {
    name: 'さざなみ', note: '3枚の鍵が少しずつ遅れて押し出す。まずはここで、押し出しの波に合わせて落とす感覚をつかむ。',
    stage: { ...base, seed: 101, coins: 220, parts: [
      { type: 'keys', keys: [key(100, 70, 240, 0), key(100, 70, 240, 40), key(100, 70, 240, 80)] },
      { type: 'rainbow', x: -90, z: -130, v: 10 },
      { type: 'rainbow', x: 90, z: -130, v: 10 },
      { type: 'rainbow', x: 0, z: 20, v: 5 },
      { type: 'tower', x: 80, z: 30, n: 8, v: 2 },
    ] },
  },
  {
    name: 'たがいちがい', note: '6枚の鍵が一枚おきに逆向きに動く。出ている鍵の前に落とすか、引いた鍵のすき間を狙うか。',
    stage: { ...base, seed: 202, parts: [
      { type: 'keys', keys: [0, 1, 0, 1, 0, 1].map(o => key(50, 80, 200, o * 100)) },
    ] },
  },
  {
    name: 'うねり', note: '細い10枚の鍵が左から右へ波を送る。波の頭がどこに来るかを読んで落とす。',
    stage: { ...base, seed: 303, parts: [
      { type: 'keys', keys: Array.from({ length: 10 }, (_, i) => key(30, 70, 300, i * 30)) },
    ] },
  },
  {
    name: 'ずれ', note: '4枚の鍵の周期がすべて違う。ふだんはばらばらだが、ときどき揃って大きく押す瞬間が来る。',
    stage: { ...base, seed: 404, parts: [
      { type: 'keys', keys: [key(75, 75, 180, 0), key(75, 75, 240, 0), key(75, 75, 300, 0), key(75, 75, 360, 0)] },
    ] },
  },
  {
    name: 'せき', note: '手前の2つのせきが流れを中央に絞る。両端の長い鍵と中央の短い鍵、どこから押し込むか。',
    stage: { ...base, seed: 505, parts: [
      { type: 'keys', keys: [key(40, 90, 240, 0), key(70, 55, 240, 60), key(80, 35, 240, 120), key(70, 55, 240, 60), key(40, 90, 240, 0)] },
      { type: 'block', x: -95, z: 55, w: 50, d: 30, h: 15 },
      { type: 'block', x: 95, z: 55, w: 50, d: 30, h: 15 },
      { type: 'peg', x: 0, z: 10, r: 6, h: 12 },
    ] },
  },
];
