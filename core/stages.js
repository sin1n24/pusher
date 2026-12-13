// 収録ステージ（鍵盤プッシャーの分け方とずらし方で性格を変える）
// 鍵の幅の合計は 300mm。周期・位相は刻み（60 刻み = 1 秒）。
const key = (w, stroke, period, phase) => ({ w, stroke, period, phase });
const base = { coins: 300, hand: 20, time: 60 };

export const STAGES = [
  {
    name: 'さざなみ', nameEn: 'Ripples', noteEn: 'Three keys push one after another. A cliff of coins sits at the front left. Find where to push to make it fall.', medals: [80, 150, 220], note: '3枚の鍵が少しずつ遅れて押し出す。左手前にコインの崖。どこから押せば崩れるかを見て落とそう。',
    stage: { ...base, seed: 101, coins: 200, parts: [
      { type: 'keys', keys: [key(100, 70, 240, 0), key(100, 70, 240, 40), key(100, 70, 240, 80)] },
      { type: 'pile', x: -75, z: 55, w: 130, d: 70, n: 60 },
      { type: 'rainbow', x: -90, z: -130, v: 10 },
      { type: 'rainbow', x: 90, z: -130, v: 10 },
      { type: 'rainbow', x: 0, z: 20, v: 5 },
      { type: 'tower', x: 80, z: 30, n: 8, v: 2 },
    ] },
  },
  {
    name: 'たがいちがい', medals: [110, 200, 290], nameEn: 'Alternate', noteEn: 'Six keys move in opposite pairs. Coins that fall into the bonus hole count triple. Go for the pile on the right, or the hole?', note: '6枚の鍵が一枚おきに逆向きに動く。ボーナス穴に落ちたコインは3倍。右の山と穴、どちらを狙う？',
    stage: { ...base, seed: 202, coins: 175, parts: [
      { type: 'keys', keys: [0, 1, 0, 1, 0, 1].map(o => key(50, 75, 200, o * 100)) },
      { type: 'pile', x: 85, z: 50, w: 110, d: 80, n: 55 },
      { type: 'hole', x: 40, z: 35, r: 25, mul: 3 },
      { type: 'rainbow', x: -75, z: -130, v: 10 },
      { type: 'rainbow', x: 75, z: -130, v: 10 },
      { type: 'tower', x: -40, z: 30, n: 6, v: 2 },
    ] },
  },
  {
    name: 'うねり', medals: [70, 140, 200], nameEn: 'Swell', noteEn: 'Ten thin keys send a wave. The turntable in the middle carries coins sideways. Read where they will end up.', note: '細い10枚の鍵が波を送る。真ん中の回転盤がコインを横へ運ぶ。運ばれる先を読もう。',
    stage: { ...base, seed: 303, coins: 150, parts: [
      { type: 'keys', keys: Array.from({ length: 10 }, (_, i) => key(30, 70, 300, i * 30)) },
      { type: 'disc', x: 0, z: 10, r: 70, speed: 60 },
      { type: 'pile', x: -95, z: 55, w: 90, d: 70, n: 55 },
      { type: 'rainbow', x: 0, z: -130, v: 10 },
      { type: 'rainbow', x: -80, z: 30, v: 5 },
      { type: 'tower', x: 90, z: 20, n: 8, v: 2 },
    ] },
  },
  {
    name: 'ずれ', medals: [120, 220, 320], nameEn: 'Drift', noteEn: 'Four keys with all-different periods. The turntable sends coins left, toward a 3x hole. Wait for the rare moment they push together.', note: '4枚の鍵の周期がすべて違う。右の回転盤が左へ送り、左の穴は3倍。たまにそろう一押しを待て。',
    stage: { ...base, seed: 404, coins: 150, parts: [
      { type: 'keys', keys: [key(75, 75, 180, 0), key(75, 75, 240, 0), key(75, 75, 300, 0), key(75, 75, 360, 0)] },
      { type: 'disc', x: 70, z: 15, r: 55, speed: -90 },
      { type: 'hole', x: -75, z: 55, r: 22, mul: 3 },
      { type: 'pile', x: 0, z: 60, w: 100, d: 60, n: 50 },
      { type: 'rainbow', x: -110, z: -130, v: 10 },
      { type: 'rainbow', x: 110, z: -130, v: 10 },
      { type: 'tower', x: 100, z: 70, n: 10, v: 2 },
    ] },
  },
  {
    name: 'せき', medals: [70, 130, 190], nameEn: 'Weir', noteEn: 'Small weirs guard the front corners, with a pile building up behind them. CHANCE coins fall at the back centre.', note: '手前の両端に小さなせき。せきの裏に山が溜まっている。CHANCE は奥の真ん中に降る。',
    stage: { ...base, seed: 505, coins: 210, parts: [
      { type: 'pile', x: 0, z: 45, w: 170, d: 60, n: 50 },
      { type: 'chance', x: 0, z: -60 },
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
