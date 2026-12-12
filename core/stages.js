// 収録ステージ（鍵盤プッシャーの分け方とずらし方で性格を変える）
// 鍵の幅の合計は 300mm。周期・位相は刻み（60 刻み = 1 秒）。
const key = (w, stroke, period, phase) => ({ w, stroke, period, phase });
const base = { coins: 300, hand: 20, time: 60 };

export const STAGES = [
  {
    name: 'さざなみ', nameEn: 'Ripples', noteEn: 'Three keys push one after another. Start here to get the feel of dropping in time with the wave.', medals: [60, 110, 160], note: '3枚の鍵が少しずつ遅れて押し出す。まずはここで、押し出しの波に合わせて落とす感覚をつかむ。',
    stage: { ...base, seed: 101, coins: 220, parts: [
      { type: 'keys', keys: [key(100, 70, 240, 0), key(100, 70, 240, 40), key(100, 70, 240, 80)] },
      { type: 'rainbow', x: -90, z: -130, v: 10 },
      { type: 'rainbow', x: 90, z: -130, v: 10 },
      { type: 'rainbow', x: 0, z: 20, v: 5 },
      { type: 'tower', x: 80, z: 30, n: 8, v: 2 },
    ] },
  },
  {
    name: 'たがいちがい', medals: [80, 150, 220], nameEn: 'Alternate', noteEn: 'Six keys move in opposite pairs. Drop in front of a key that is out, or aim for the gap of one pulling back?', note: '6枚の鍵が一枚おきに逆向きに動く。出ている鍵の前に落とすか、引いた鍵のすき間を狙うか。',
    stage: { ...base, seed: 202, coins: 210, parts: [
      { type: 'keys', keys: [0, 1, 0, 1, 0, 1].map(o => key(50, 75, 200, o * 100)) },
      { type: 'rainbow', x: -75, z: -130, v: 10 },
      { type: 'rainbow', x: 75, z: -130, v: 10 },
      { type: 'tower', x: 0, z: 40, n: 6, v: 2 },
    ] },
  },
  {
    name: 'うねり', medals: [60, 120, 170], nameEn: 'Swell', noteEn: 'Ten thin keys send a wave from left to right. Read where the crest will be.', note: '細い10枚の鍵が左から右へ波を送る。波の頭がどこに来るかを読んで落とす。',
    stage: { ...base, seed: 303, coins: 220, parts: [
      { type: 'keys', keys: Array.from({ length: 10 }, (_, i) => key(30, 70, 300, i * 30)) },
      { type: 'rainbow', x: 0, z: -130, v: 10 },
      { type: 'rainbow', x: -80, z: 30, v: 5 },
      { type: 'tower', x: 90, z: 20, n: 8, v: 2 },
    ] },
  },
  {
    name: 'ずれ', medals: [80, 150, 220], nameEn: 'Drift', noteEn: 'Four keys with all-different periods. Usually out of step, but now and then they push together hard.', note: '4枚の鍵の周期がすべて違う。ふだんはばらばらだが、ときどき揃って大きく押す瞬間が来る。',
    stage: { ...base, seed: 404, coins: 220, parts: [
      { type: 'keys', keys: [key(75, 75, 180, 0), key(75, 75, 240, 0), key(75, 75, 300, 0), key(75, 75, 360, 0)] },
      { type: 'rainbow', x: -110, z: -130, v: 10 },
      { type: 'rainbow', x: 110, z: -130, v: 10 },
      { type: 'tower', x: 0, z: 50, n: 10, v: 2 },
    ] },
  },
  {
    name: 'せき', medals: [70, 140, 200], nameEn: 'Weir', noteEn: 'Small weirs guard the front corners. Push from the long side keys or the short centre key?', note: '手前の両端に小さなせき。両端の長い鍵と中央の短い鍵、どこから押し込むか。',
    stage: { ...base, seed: 505, coins: 250, parts: [
      { type: 'rainbow', x: 0, z: -130, v: 10 },
      { type: 'rainbow', x: 0, z: -40, v: 5 },
      { type: 'tower', x: -60, z: 20, n: 5, v: 2 },
      { type: 'tower', x: 60, z: 20, n: 5, v: 2 },
      { type: 'keys', keys: [key(40, 90, 240, 0), key(70, 75, 240, 60), key(80, 60, 240, 120), key(70, 75, 240, 60), key(40, 90, 240, 0)] },
      { type: 'block', x: -110, z: 80, w: 30, d: 15, h: 10 },
      { type: 'block', x: 110, z: 80, w: 30, d: 15, h: 10 },
    ] },
  },
];
