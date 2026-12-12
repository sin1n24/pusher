// フィジカルプッシャー 画面と操作
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import R from './vendor/rapier-det-0.21.0.mjs';
import * as S from './core/sim.js?v=6';
import * as G from './core/stage.js?v=3';
import { STAGES } from './core/stages.js?v=4';
import { createEditor } from './editor.js?v=6';
import * as LOOK from './look.js?v=6';
import { createFX } from './fx.js?v=6';

const VERSION = 'v0.3';
const DEBUG = location.search.includes('debug');
const C = S.CFG, F = C.field, P = C.pusher;
const $ = id => document.getElementById(id);
$('ver').innerHTML = `${VERSION} / ${S.SIM_VER} ・ <a href="#" id="lic" style="color:inherit">ライセンス</a>`;
// ライセンス表記（遊んでいる画面のカードを消さないよう、別の札に出す）
$('lic').onclick = e => {
  e.preventDefault();
  let el = $('licCard');
  if (!el) { el = document.createElement('div'); el.id = 'licCard'; el.className = 'card'; el.style.zIndex = 3; document.body.append(el); }
  el.innerHTML = `<h2>ライセンス</h2>
    <p>このゲームは次のオープンソースソフトウェアを使っています。</p>
    <p><b>Rapier</b>（物理エンジン、@dimforge/rapier3d-deterministic-compat 0.21.0）<br>Copyright 2020 Dimforge EURL ／ Apache License 2.0<br><a href="vendor/LICENSE-rapier" target="_blank" style="color:#d9b44a">ライセンス全文</a></p>
    <p><b>three.js</b> r160（3D 描画）<br>Copyright © 2010-2023 three.js authors ／ MIT License<br><a href="https://github.com/mrdoob/three.js/blob/r160/LICENSE" target="_blank" rel="noopener" style="color:#d9b44a">ライセンス全文</a></p>
    <button id="bLicClose">閉じる</button>`;
  el.classList.add('on');
  $('bLicClose').onclick = () => el.classList.remove('on');
};

// ---- 描画 ----
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
// 金属のコインに周りの光を映す（無いと立ったコインが暗い穴のように見える）
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(45, 1, 1, 500);
scene.add(new THREE.HemisphereLight(0xffffff, 0x333333, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(10, 40, 20);
scene.add(sun);
const QUALITY = LOOK.pickQuality();
LOOK.setupLighting(renderer, scene, sun, F, QUALITY);
const SHADOW = QUALITY === 'hi';

const camBase = new THREE.Vector3();
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  const portrait = h > w;
  const editing = document.body.classList.contains('editing');
  // 編集中は場の全体が見えるよう、上から引いて見る
  if (editing) camBase.set(0, portrait ? 86 : 50, portrait ? 52 : 34);
  else camBase.set(0, portrait ? 56 : 37, portrait ? 52 : 40);
  camera.position.copy(camBase);
  camera.lookAt(0, 0, -7);
  if (editing) {
    if (portrait) camera.setViewOffset(w, h, 0, h * 0.25, w, h);
    else camera.setViewOffset(w, h, Math.min(380, w * 0.4) / 2, 0, w, h);
  } else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const stageGroup = new THREE.Group();
scene.add(stageGroup);
function solid(geo, material, x, y, z) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = SHADOW;
  stageGroup.add(m);
  return m;
}
const fieldLen = F.front - F.back, fieldMid = (F.front + F.back) / 2;
// 見た目の面は当たり判定より INSET だけ内側に描く（物理で残るわずかな沈みを見せない。描画だけなので結果は変わらない）
const INSET = 0.06;
// 場と筐体（床・壁・名前の札・前の灯り）
const cabinet = LOOK.buildCabinet(scene, F, C, P, INSET, QUALITY);

let keyMeshes = [];
// keys: [{ x, hw }]（物理の鍵でもエディタの配置でもよい）
function buildStageMeshes(keys, parts) {
  stageGroup.clear();
  keyMeshes = keys.map((k, i) => solid(LOOK.keyGeometry(k.hw * 2 - INSET * 2, P.hy * 2 - INSET, P.hz * 2 - INSET * 2), LOOK.keyMaterials[i % 2](), k.x, P.hy - INSET / 2, 0));
  for (const p of parts) {
    if (p.type === 'peg') solid(new THREE.CylinderGeometry(p.r / 10, p.r / 10, p.h / 10, 24), LOOK.partMaterial(), p.x / 10, p.h / 20, p.z / 10);
    else if (p.type === 'block') solid(LOOK.keyGeometry(p.w / 10, p.h / 10, p.d / 10), LOOK.partMaterial(), p.x / 10, p.h / 20, p.z / 10);
  }
}

// コイン：色はコインごと（金・タワーの銀・虹）
const MAXC = 700;
const coinGeo = LOOK.coinGeometry(C.coinR, C.coinHH);
const coinMesh = new THREE.InstancedMesh(coinGeo,
  new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.75, roughness: 0.28, bumpMap: LOOK.coinBump(), bumpScale: 0.7 }), MAXC);
coinMesh.castShadow = coinMesh.receiveShadow = SHADOW;
coinMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
coinMesh.setColorAt(0, new THREE.Color());
coinMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
scene.add(coinMesh);
const GOLD = new THREE.Color(0xd9b44a), SILVER = new THREE.Color(0xd7dde4);
const ghost = new THREE.Mesh(coinGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }));
ghost.position.set(0, C.dropY, C.dropZ);
scene.add(ghost);

// 虹コイン：本物の虹のような縞を描いた絵を貼り、縞が流れるように毎フレーム描き直す
const RAIN = ['#e8383d', '#f08c2a', '#f5d63a', '#4cc25a', '#3aa0e8', '#4b5bd6', '#9b4fd0'];
const rainCv = document.createElement('canvas'); rainCv.width = rainCv.height = 128;
const rainG = rainCv.getContext('2d');
const rainTex = new THREE.CanvasTexture(rainCv);
rainTex.colorSpace = THREE.SRGBColorSpace;
function paintRainbow(now) {
  const t = now / 900;   // 縞が外へ流れる速さ
  rainG.fillStyle = '#f4f0e6'; rainG.fillRect(0, 0, 128, 128);
  // 面の下の外に中心を置いた同心円の帯＝虹の弧。帯の幅 9px
  const cx = 64, cy = 150, bw = 9;
  for (let r = 200; r > 0; r -= bw) {
    const k = Math.floor(r / bw - t);
    rainG.beginPath(); rainG.arc(cx, cy, r, 0, Math.PI * 2);
    rainG.fillStyle = RAIN[((k % 7) + 7) % 7];
    rainG.fill();
  }
  // 外周に細い縁取り（コインらしさ）
  rainG.strokeStyle = '#fff8'; rainG.lineWidth = 6;
  rainG.beginPath(); rainG.arc(64, 64, 61, 0, Math.PI * 2); rainG.stroke();
  rainTex.needsUpdate = true;
}
const rainMat = new THREE.MeshStandardMaterial({ map: rainTex, metalness: 0.25, roughness: 0.3, emissive: 0xffffff, emissiveMap: rainTex, emissiveIntensity: 0.45 });
// 虹コインの目印：上に浮かぶ虹色の矢印と、細い光の柱（埋もれても場所が分かる）
const markTex = (() => {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 160;
  const g = cv.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 128, 0);
  ['#ff5a5a', '#ffb84a', '#ffe85a', '#5aff9a', '#5ac8ff', '#b45aff'].forEach((c, i, a) => gr.addColorStop(i / (a.length - 1), c));
  g.shadowColor = 'rgba(255,255,255,.9)'; g.shadowBlur = 14;
  g.fillStyle = gr; g.strokeStyle = '#fff'; g.lineWidth = 6;
  g.beginPath(); g.moveTo(20, 30); g.lineTo(108, 30); g.lineTo(64, 120); g.closePath(); g.fill(); g.stroke();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const markMat = new THREE.SpriteMaterial({ map: markTex, depthTest: false, transparent: true, toneMapped: false });
const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff2c0, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
const beamGeo = new THREE.CylinderGeometry(0.35, 0.9, 12, 16, 1, true); beamGeo.translate(0, 6, 0);
const markPool = [];
function rainMark(i) {
  if (!markPool[i]) {
    const s = new THREE.Sprite(markMat); s.scale.set(2.6, 3.2, 1); s.renderOrder = 10;
    const b = new THREE.Mesh(beamGeo, beamMat);
    scene.add(s, b); markPool[i] = { s, b };
  }
  return markPool[i];
}
const rainPool = [];
function rainMesh(i) {
  if (!rainPool[i]) { rainPool[i] = new THREE.Mesh(coinGeo, rainMat); rainPool[i].castShadow = rainPool[i].receiveShadow = SHADOW; scene.add(rainPool[i]); }
  return rainPool[i];
}

// プルプル抑制（見た目だけ）：止まりかけのコインは、物理の細かな揺れに追従せずゆっくり寄せる。
// 大きく動いたらすぐ追いつく。物理には触れないので結果は変わらない
const disp = [];   // コイン番号 → { p, q }
const pAct = new THREE.Vector3(), qAct = new THREE.Quaternion(), qTmp = new THREE.Quaternion();
// 刻みの間の補間：画面の更新と物理の刻み(60Hz)がずれると、1フレームに0〜2刻み進んでカクつく。
// 1つ前の刻みの姿勢を覚えておき、いまの刻みとの間を alpha の割合で描く（見た目だけ）
const prevPose = [];   // コイン番号 → [x,y,z,qx,qy,qz,qw]
let alpha = 1;
function capturePrev() {
  for (const c of sim.coins) {
    if (!c.alive) continue;
    const t = c.body.translation(), r = c.body.rotation();
    let a = prevPose[c.id]; if (!a) a = prevPose[c.id] = new Float64Array(7);
    a[0] = t.x; a[1] = t.y; a[2] = t.z; a[3] = r.x; a[4] = r.y; a[5] = r.z; a[6] = r.w;
  }
  keyPrev = sim.keys.map(k => k.body.translation().z);
}
let keyPrev = null;
function smoothed(c) {
  const t = c.body.translation(), r = c.body.rotation();
  pAct.set(t.x, t.y, t.z); qAct.set(r.x, r.y, r.z, r.w);
  const a = prevPose[c.id];
  if (a && alpha < 1) {
    pAct.set(a[0] + (t.x - a[0]) * alpha, a[1] + (t.y - a[1]) * alpha, a[2] + (t.z - a[2]) * alpha);
    qAct.copy(qTmp.set(a[3], a[4], a[5], a[6])).slerp(qTmp.set(r.x, r.y, r.z, r.w), alpha);
  }
  let d = disp[c.id];
  if (!d) { d = disp[c.id] = { p: pAct.clone(), q: qAct.clone() }; return d; }
  const dist = d.p.distanceTo(pAct), ang = d.q.angleTo(qAct);
  if (dist > 0.4 || ang > 0.35 || !smoothOn) { d.p.copy(pAct); d.q.copy(qAct); return d; }
  const k = Math.min(1, Math.max(0.1, dist / 0.15, ang / 0.12));
  d.p.lerp(pAct, k); d.q.slerp(qAct, k);
  return d;
}
let smoothOn = true;

const m4 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
function draw(now) {
  if (sim) {
    let n = 0, nr = 0;
    for (const c of sim.coins) {
      if (!c.alive) continue;
      const d = smoothed(c);
      if (c.kind === 'r') {
        const mk = rainMark(nr), m = rainMesh(nr++);
        m.position.copy(d.p); m.quaternion.copy(d.q); m.visible = true;
        const bob = Math.sin(performance.now() / 260 + nr) * 0.35;
        mk.s.position.set(d.p.x, d.p.y + 5 + bob, d.p.z); mk.b.position.copy(d.p);
        mk.s.visible = mk.b.visible = state !== 'edit';
        continue;
      }
      if (n >= MAXC) continue;
      m4.compose(d.p, d.q, one);
      coinMesh.setMatrixAt(n, m4);
      coinMesh.setColorAt(n, c.kind === 't' ? SILVER : GOLD);
      n++;
    }
    for (let i = nr; i < rainPool.length; i++) rainPool[i].visible = false;
    for (let i = nr; i < markPool.length; i++) markPool[i].s.visible = markPool[i].b.visible = false;
    if (nr) paintRainbow(now);
    coinMesh.count = n;
    coinMesh.instanceMatrix.needsUpdate = true;
    coinMesh.instanceColor.needsUpdate = true;
    // 鍵の光：押し出すほど温かく光る（そろって押すと全体が光る）
    sim.keys.forEach((k, i) => {
      if (!keyMeshes[i]) return;
      const ext = Math.max(0, Math.min(1, (k.body.translation().z - P.zBack) / Math.max(0.1, k.key.stroke / 10)));
      keyMeshes[i].material.emissive.setRGB(0.5 * ext * ext, 0.3 * ext * ext, 0.06 * ext * ext);
    });
    sim.keys.forEach((k, i) => { if (!keyMeshes[i]) return; const z = k.body.translation().z; keyMeshes[i].position.z = keyPrev && alpha < 1 ? keyPrev[i] + (z - keyPrev[i]) * alpha : z; });
  }
  if (!sim) { coinMesh.count = 0; for (const m of rainPool) m.visible = false; for (const m of markPool) m.s.visible = m.b.visible = false; }
  ghost.visible = state === 'play' && !paused;
  // 揺れと縁の光（描画だけ）
  fx.shake *= 0.86; fx.flash *= 0.9;
  camera.position.set(camBase.x + (Math.random() - 0.5) * fx.shake, camBase.y + (Math.random() - 0.5) * fx.shake, camBase.z);
  camera.lookAt(0, 0, -7);
  const feverOn = sim && sim.started && sim.tick < sim.feverUntil && !sim.over;
  document.body.classList.toggle('fever', !!feverOn);
  if (feverOn) { fx.flash = Math.max(fx.flash, 0.5 + 0.5 * Math.sin(now / 60)); if (state === 'play' || state === 'replay') feverTune(now); }
  LOOK.animateCabinet(cabinet, now, fx.flash);
  renderer.render(scene, camera);
}

// ---- 手応えの演出（音・浮かぶ数字・縁の光・揺れ・ヒットストップ）。どれも描画と音だけで、結果は変わらない ----
const fx = { shake: 0, flash: 0, stopUntil: 0 };
let actx = null, muted = localStorage.getItem('pp_mute') === '1';
function unlockAudio() {   // ブラウザはタップの後でないと音を出せない
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch { actx = null; } }
  if (actx && actx.state === 'suspended') actx.resume();
}
addEventListener('pointerdown', unlockAudio);
function audio() { return muted || !actx || actx.state !== 'running' ? null : actx; }
let master = null;
function out(a) {
  if (!master) { master = a.createDynamicsCompressor(); master.connect(a.destination); }
  return master;
}
// pan: -1 左 〜 1 右（コインの横位置）
function tone(freq, t0, dur, gain, type = 'sine', pan = 0) {
  const a = audio(); if (!a || gain < 0.001 || freq > 16000) return;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(gain, a.currentTime + t0);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + t0 + dur);
  let node = o.connect(g);
  if (pan && a.createStereoPanner) { const sp = a.createStereoPanner(); sp.pan.value = pan; node = node.connect(sp); }
  node.connect(out(a));
  o.start(a.currentTime + t0); o.stop(a.currentTime + t0 + dur + 0.02);
}
let noiseBuf = null;
function noise(t0, dur, gain, freq, pan = 0) {   // 短い雑音（ぶつかる「コッ」の成分）
  const a = audio(); if (!a || gain < 0.001) return;
  if (!noiseBuf) { noiseBuf = a.createBuffer(1, a.sampleRate * 0.2, a.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 1.2;
  g.gain.setValueAtTime(gain, a.currentTime + t0);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + t0 + dur);
  let node = s.connect(f).connect(g);
  if (pan && a.createStereoPanner) { const sp = a.createStereoPanner(); sp.pan.value = pan; node = node.connect(sp); }
  node.connect(out(a));
  s.start(a.currentTime + t0); s.stop(a.currentTime + t0 + dur + 0.02);
}
const panOf = x => Math.max(-1, Math.min(1, x / F.hx * 0.8));
let combo = 0, lastWinAt = 0;
const sfx = {
  drop(x) { noise(0, 0.04, 0.05, 3000, panOf(x)); },
  // s: 強さ 0〜1。on: 'coin' コイン同士 / 'hard' 床・板・壁
  hit(s, on, x, kind) {
    const pan = panOf(x), g = 0.015 + 0.11 * s * s;
    if (on === 'coin') {
      // 金属どうしの「チャリン」：倍音が整数倍でない（金属らしさ）。強いほど長く高く響く
      const f = (kind === 't' ? 3600 : kind === 'r' ? 4200 : 2600) * (0.85 + Math.random() * 0.3) * (1 + 0.15 * s);
      const dur = 0.05 + 0.22 * s;
      tone(f, 0, dur, g, 'sine', pan);
      tone(f * 2.76, 0, dur * 0.6, g * 0.5, 'sine', pan);
      tone(f * 5.40, 0, dur * 0.35, g * 0.25, 'sine', pan);
      noise(0, 0.02, g * 0.4, 6000, pan);
    } else {
      // 床や板に当たる「コトッ」：低めで短い
      const f = 420 + Math.random() * 160;
      noise(0, 0.03 + 0.04 * s, g * 0.9, 1400 + 800 * s, pan);
      tone(f, 0, 0.04 + 0.05 * s, g * 0.6, 'triangle', pan);
      tone(f * 4.2, 0, 0.03 + 0.06 * s, g * 0.25, 'sine', pan);
    }
  },
  // 獲得：続けて取るほど音が上がる
  coin(x, now) {
    combo = now - lastWinAt < 700 ? Math.min(combo + 1, 12) : 0; lastWinAt = now;
    const f = 1760 * 2 ** (combo / 12 * 2), pan = panOf(x);
    tone(f, 0, 0.16, 0.07, 'sine', pan); tone(f * 1.5, 0.03, 0.14, 0.045, 'sine', pan);
  },
  tower(x) { const pan = panOf(x); tone(2400, 0, 0.25, 0.08, 'sine', pan); tone(3600, 0.05, 0.25, 0.06, 'sine', pan); tone(4800, 0.1, 0.3, 0.04, 'sine', pan); },
  rainbow() { [1318, 1568, 1976, 2349, 2637, 3136, 3951].forEach((f, i) => tone(f, i * 0.06, 0.45, 0.07)); },
  // 受け皿に落ちたコインの音（小さめ）
  trayClink(s) { const f = 2800 + Math.random() * 900; tone(f, 0, 0.07, 0.02 + 0.03 * s); tone(f * 2.76, 0, 0.04, 0.012 * s); },
  // 虹：上がっていくアルペジオのあと、鐘の和音が広がる
  jackpot() {
    [523, 659, 784, 1047, 1319, 1568, 2093, 2637].forEach((f, i) => tone(f, i * 0.07, 0.6, 0.06));
    [1047, 1319, 1568].forEach(f => { tone(f, 0.6, 1.6, 0.05); tone(f * 2.01, 0.6, 1.2, 0.02); });
  },
  // 大量獲得：短いファンファーレ
  fanfare() {
    [[523, 0], [659, 0.09], [784, 0.18], [1047, 0.3]].forEach(([f, t]) => { tone(f, t, 0.22, 0.05, 'square'); tone(f * 2, t, 0.18, 0.02); });
    [784, 1047, 1319].forEach(f => tone(f, 0.42, 0.6, 0.035, 'triangle'));
  },
  ready() { tone(880, 0, 0.12, 0.05, 'triangle'); },
  // FEVER の曲の1音（半音の数）。小節の頭は低音も
  note(n, head) {
    const f = 659 * 2 ** (n / 12);
    tone(f, 0, 0.12, 0.035, 'square'); tone(f * 2, 0, 0.08, 0.012, 'triangle');
    if (head) tone(165 * 2 ** (n / 12 * 0), 0, 0.2, 0.05, 'triangle');
  },
  go() { tone(1320, 0, 0.1, 0.06, 'square'); tone(1760, 0.08, 0.25, 0.05, 'triangle'); },
  tick(hi) { noise(0, 0.025, hi ? 0.08 : 0.05, 2600); tone(hi ? 1900 : 1500, 0, 0.04, hi ? 0.035 : 0.02); },
  buzzer() { tone(220, 0, 0.6, 0.06, 'sawtooth'); tone(330, 0, 0.6, 0.03, 'square'); },
  count(k) { tone(900 + Math.min(k, 60) * 18, 0, 0.04, 0.025, 'triangle'); },
  done() { [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, i * 0.05, 0.5, 0.05)); },
};
const FX = createFX({ scene, camera, coinGeo, F, C, sfx, SHADOW });

// 衝突の検出（見た目と音だけ）：1刻みで速度が急に変わったコイン＝何かに当たった。重力ぶんは差し引く
const prevV = [];
const G_DT = C.gravity / C.hz;
let hitQueue = [];
function sense(volume) {
  for (const c of sim.coins) {
    if (!c.alive) { prevV[c.id] = undefined; continue; }
    const v = c.body.linvel(), pv = prevV[c.id];
    if (pv) {
      const dx = v.x - pv[0], dy = v.y - pv[1] - G_DT, dz = v.z - pv[2];
      const dv = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dv > 22) {   // cm/s。押し板にじわじわ押される程度では鳴らない
        const p = c.body.translation();
        // 床すれすれ・壁際・鍵の前面に触れている → 硬いものに当たった。それ以外はコイン同士
        const nearKey = sim.keys.some(k => Math.abs(p.x - k.x) < k.hw + 0.3 && Math.abs(p.z - (k.body.translation().z + P.hz)) < C.coinR + 0.3 && p.y < P.hy * 2 + 0.3);
        const on = p.y < C.coinHH + 0.12 || Math.abs(p.x) > F.hx - C.coinR - 0.2 || nearKey ? 'hard' : 'coin';
        hitQueue.push({ s: Math.min(1, (dv - 22) / 180) * volume, on, x: p.x, y: p.y, z: p.z, kind: c.kind });
      }
      pv[0] = v.x; pv[1] = v.y; pv[2] = v.z;
    } else prevV[c.id] = [v.x, v.y, v.z];
  }
}
let hitBudget = 0;
function flushHits(dt) {
  // 同時に大量に鳴ると濁るので、強い順に1フレーム最大4つ・毎秒40個まで
  hitBudget = Math.min(8, hitBudget + dt * 40);
  hitQueue.sort((a, b) => b.s - a.s);
  for (let i = 0; i < Math.min(4, hitQueue.length) && hitBudget >= 1; i++, hitBudget--) {
    const h = hitQueue[i];
    if (h.s > 0.02) sfx.hit(h.s, h.on, h.x, h.kind);
    if (h.s > 0.45 && state !== 'intro') FX.sparks(h.x, h.y, h.z, 3 + Math.round(h.s * 6), h.on === 'coin' ? 'gold' : 'white', 4, 3, 0.3);
  }
  hitQueue = [];
}
const projV = new THREE.Vector3();
function floatText(x, text, cls) {
  projV.set(x, 0.5, F.front + 0.5).project(camera);
  const el = document.createElement('div');
  el.className = 'pop ' + (cls || '');
  el.textContent = text;
  el.style.left = `${(projV.x + 1) / 2 * innerWidth}px`;
  el.style.top = `${(1 - projV.y) / 2 * innerHeight}px`;
  document.body.append(el);
  setTimeout(() => el.remove(), 900);
}
let evSeen = 0;
function consumeEvents(now) {
  if (!sim) return;
  const evs = sim.events;
  for (; evSeen < evs.length; evSeen++) {
    const e = evs[evSeen];
    fx.flash = Math.min(3, fx.flash + 0.8);
    FX.onWin(e, now, s => fx.shake = Math.max(fx.shake, s));
    $('won').classList.remove('bump'); void $('won').offsetWidth; $('won').classList.add('bump');
    if (e.kind === 'r') { floatText(e.x, `虹 +${e.value}`, 'rain'); fx.stopUntil = now + 160; }
    else if (e.kind === 't') { sfx.tower(e.x); floatText(e.x, `+${e.value}`, 'silver'); fx.shake = Math.max(fx.shake, 0.5); }
    else { sfx.coin(e.x, now); floatText(e.x, `+${e.value}`, e.fever ? 'fever' : ''); }
    if (e.feverStart) { FX.say('FEVER!', 'fever', 1600); FX.shower(220, 'rainbow'); sfx.fanfare(); fx.shake = Math.max(fx.shake, 1.2); }
  }
}

// ---- 状態 ----
// intro: 初期の山を降らせる / ready: タップ待ち / play / over / replay / replayOver
let sim = null, state = 'none', stage = null, stageCode = '', stageIdStr = '';
let inputs = [], pending = null, aimXi = 32, paused = false, introFast = false;
let rp = null, rpK = 0, speed = 1;
let fromEditor = false;   // エディタの「試しに遊ぶ」から来た（終わったら作者記録として公開できる）
let author = null;        // 作者記録つきのリンク：{ score, rp }。挑戦中は目標として表示
const snapCache = new Map();   // ステージごとに導入後の山を保存（2回目からすぐ始める）

function readHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  return { s: h.get('s'), r: h.get('r'), h: h.get('h'), v: h.get('v'), n: h.get('n'), e: h.get('e'), ed: h.get('ed'), a: h.get('a') };
}

function load() {
  const q = readHash();
  card(false);
  if (q.e !== null) return enterEditor(q.e);
  if (editor.isOpen) { editor.close(); resize(); }
  try {
    if (q.s) stage = G.decodeStage(G.b64uToBytes(q.s));
    else stage = G.validateStage(structuredClone(STAGES[0].stage));
  } catch (e) {
    return card(`<h2>ステージを読み込めません</h2><p>${e.message}</p><button class="main" id="bHome">最初のステージで遊ぶ</button>`,
      () => $('bHome').onclick = goHome);
  }
  const bytes = G.encodeStage(stage);
  stageCode = G.bytesToB64u(bytes);
  stageIdStr = G.stageId(bytes);
  rp = null;
  if (q.r !== null && q.r !== undefined) {
    if (q.v !== S.SIM_VER) {
      return card(`<h2>前の版の記録です</h2><p>この記録は前の版のゲームで作られたため、いまの版では同じ結果を再生できません。</p><button class="main" id="bPlay">このステージで遊ぶ</button>`,
        () => $('bPlay').onclick = () => go(`s=${stageCode}`));
    }
    try { rp = { inputs: G.decodeInputs(q.r), hash: q.h || '', score: q.n }; }
    catch (e) { return card(`<h2>手順を読み込めません</h2><p>${e.message}</p>`); }
  }
  fromEditor = q.ed === '1';
  author = null;
  if (rp && q.a === '1') { author = { score: +q.n || 0, rp }; rp = null; }
  newSim();
}

function enterEditor(code) {
  let st = null;
  if (code) { try { st = G.decodeStage(G.b64uToBytes(code)); } catch (e) { st = null; } }
  if (sim) { sim.world.free(); sim = null; }
  state = 'edit'; paused = false; msg('');
  editor.open(st);
  resize();
}

function newSim() {
  if (sim) sim.world.free();
  inputs = []; pending = null; rpK = 0; speed = 1; paused = false; introFast = false; evSeen = 0; lastSec = -1; chanceShown = false; holding = false;
  FX.reset(); $('time').classList.remove('hurry');
  disp.length = 0; prevV.length = 0; prevPose.length = 0; keyPrev = null; alpha = 1; hitQueue = [];
  msg('');
  const snap = snapCache.get(stageCode);
  if (snap) {
    sim = S.restoreSim(R, stage, snap);
    buildStageMeshes(sim.keys, sim.stage.parts);
    introDone(false);
  } else {
    sim = S.createSim(R, stage);
    buildStageMeshes(sim.keys, sim.stage.parts);
    state = 'intro';
    msg('コインを積んでいます（タップで早送り）');
  }
}

function go(hash) { location.hash = hash; }
function goHome() { history.replaceState(null, '', location.pathname); load(); }

function msg(t) { $('msg').textContent = t; }
function card(html, after) {
  const el = $('card');
  if (html === false) { el.classList.remove('on'); return; }
  el.innerHTML = html;
  el.classList.add('on');
  if (after) after();
}

// 特別なコインの説明（ステージに置かれているものだけ）
function specialsText() {
  const t = [];
  const rv = stage.parts.filter(p => p.type === 'rainbow').map(p => p.v);
  const tv = stage.parts.filter(p => p.type === 'tower').map(p => p.v);
  if (rv.length) t.push(rv.length === 1 ? `虹コインは ${rv[0]} 枚分` : `虹コイン ${rv.length} 枚（${rv.join('・')} 枚分）`);
  if (tv.length) t.push(`銀のタワーは1枚で ${[...new Set(tv)].join('・')} 枚分`);
  return t.length ? t.join('、') + '。<br>' : '';
}

function introDone(save = true) {
  if (save) snapCache.set(stageCode, S.snapshotSim(sim));
  evSeen = sim.events.length;
  msg('');
  if (rp) {
    state = 'replay';
    msg(author ? '作者のプレイを再生中（タップで早送り）' : '共有された手順を再生中（タップで早送り）');
  } else if (author && !author.chosen) {
    state = 'ready';
    author.chosen = true;
    card(`<img class="logo" src="assets/logo.svg" alt="PHYSICAL PUSHER"><div class="dim" style="text-align:center;margin-bottom:8px">フィジカルプッシャー</div>
      <p>このステージの作者記録</p>
      <div class="big">${author.score} <span style="font-size:18px">枚分</span></div>
      <p class="dim">${specialsText()}制限 ${stage.time} 秒 ／ 手持ち ${stage.hand} 枚</p>
      <button class="main" id="bStart">作者記録に挑戦する</button><button id="bWatch">作者のプレイを見る</button>`, () => {
        $('bStart').onclick = startCountdown;
        $('bWatch').onclick = () => { card(false); rp = author.rp; state = 'replay'; msg('作者のプレイを再生中（タップで早送り）'); };
      });
  } else {
    state = 'ready';
    card(`<img class="logo" src="assets/logo.svg" alt="PHYSICAL PUSHER"><div class="dim" style="text-align:center;margin-bottom:8px">フィジカルプッシャー</div>
      <p>押した位置にコインを落とす。押したままなら落とし続ける。手前に落ちたコインは獲得、手持ちに戻ってまた投げられる。</p>
      <p>鍵の形をした押し出し板は、1枚ずつ別々のリズムで動く。そろって押す瞬間を読もう。</p>
      <p class="dim"><b style="color:#f6dc8c">FEVER</b> ${C.feverNeed} 枚取ると ${C.feverTicks / C.hz} 秒間 獲得2倍。<b style="color:#f6dc8c">CHANCE</b> 時間の半分でコインが降る。</p>
      <p class="dim">${specialsText()}制限 ${stage.time} 秒 ／ 手持ち ${stage.hand} 枚。手持ちが尽きて3秒たつか、時間切れで終わり。</p>
      ${author ? `<p>目標：作者記録 <b>${author.score}</b> 枚分</p>` : ''}
      ${fromEditor ? '<p class="ok">試しに遊ぶ：最後まで遊ぶと、このプレイを作者記録として公開できます。</p>' : ''}
      <button class="main" id="bStart">はじめる</button>${fromEditor ? '<button id="bEdit">エディタに戻る</button>' : '<button id="bEdit">このステージを元に作る</button>'}`, () => {
        $('bStart').onclick = startCountdown;
        $('bEdit').onclick = () => go(`e=${stageCode}`);
      });
  }
}

// 遊び始める前に READY → GO!（描画だけ。刻みは GO! から進む）
function startCountdown() {
  card(false); unlockAudio();
  state = 'count';
  FX.say('READY', 'ready', 700); sfx.ready();
  setTimeout(() => {
    if (state !== 'count') return;
    FX.say('GO!', 'go', 650); sfx.go();
    state = 'play';
  }, 750);
}

// ---- 操作：押して狙い、離して落とす ----
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
const dropPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -C.dropZ);
const hit = new THREE.Vector3();
function aim(e) {
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  if (!ray.ray.intersectPlane(dropPlane, hit)) return;
  const t = (hit.x - C.dropXMin) / (C.dropXMax - C.dropXMin);
  aimXi = Math.max(0, Math.min(C.xSteps - 1, Math.round(t * (C.xSteps - 1))));
  ghost.position.x = S.dropX(aimXi);
}
const cv = renderer.domElement;
// 押している間は、間隔が空くたびに今の位置へ落とし続ける（連打しなくてよい）
let holding = false;
cv.addEventListener('pointerdown', e => { aim(e); if (state === 'play' && !paused) holding = true; });
cv.addEventListener('pointermove', e => aim(e));
addEventListener('pointercancel', () => holding = false);
addEventListener('blur', () => holding = false);
cv.addEventListener('pointerup', e => {
  aim(e);
  holding = false;
  if (paused) return;
  if (state === 'play') pending = aimXi;
  else if (state === 'replay') speed = speed === 1 ? 4 : 1;
  else if (state === 'intro') introFast = true;
});

// 一時停止（刻みを止めるだけなので結果は変わらない）
function setPause(on) {
  if (!(state === 'play' || state === 'replay')) return;
  paused = on;
  $('bPause').textContent = on ? '▶' : '❚❚';
  if (on) card(`<h2>一時停止</h2><button class="main" id="bResume">つづける</button><button id="bRetry">最初から</button>`, () => {
    $('bResume').onclick = () => { card(false); setPause(false); };
    $('bRetry').onclick = () => { card(false); newSim(); };
  });
  else card(false);
}
$('bPause').onclick = () => setPause(!paused);
addEventListener('keydown', e => { if (e.key === 'Escape' || e.key === 'p') setPause(!paused); });
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play' && !paused) setPause(true); });
$('bMute').textContent = muted ? '🔇' : '🔈';
$('bMute').onclick = () => { muted = !muted; localStorage.setItem('pp_mute', muted ? '1' : '0'); $('bMute').textContent = muted ? '🔇' : '🔈'; };

// ---- 進行（固定刻み。遅い端末では物理を遅らせ、刻みは飛ばさない） ----
let acc = 0, last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (sim && state === 'intro') {
    const n = introFast ? 12 : 3;
    for (let i = 0; i < n && state === 'intro'; i++) { if (S.introStep(sim)) introDone(); else sense(introFast ? 0 : 0.5); }
  } else if (sim && (state === 'play' || state === 'replay') && !paused && now >= fx.stopUntil) {
    acc += dt * (state === 'replay' ? speed : 1) * FX.timeScale;
    let n = 0;
    const maxN = state === 'replay' ? 3 * speed : 3;
    while (acc >= 1 / C.hz && n < maxN && !sim.over) {
      acc -= 1 / C.hz; n++;
      const t = S.playTick(sim);
      if (state === 'play' && holding && pending === null && S.canDrop(sim)) pending = aimXi;
      if (state === 'play' && pending !== null) {
        if (S.drop(sim, pending)) { inputs.push([t, pending]); sfx.drop(S.dropX(pending)); FX.sparks(S.dropX(pending), C.dropY, C.dropZ, 6, 'white', 3, 1, 0.3); }
        pending = null;
      }
      if (state === 'replay') while (rpK < rp.inputs.length && rp.inputs[rpK][0] === t) { S.drop(sim, rp.inputs[rpK][1]); rpK++; }
      capturePrev();
      S.step(sim);
      sense(state === 'replay' && speed > 1 ? 0.5 : 1);
    }
    if (n === maxN) acc = 0;
    alpha = smoothOn ? Math.min(1, acc * C.hz) : 1;
    consumeEvents(now);
    if (sim.over) (state === 'play' ? finishPlay : finishReplay)();
  } else if (now < fx.stopUntil) acc = 0;
  if (sim) flushHits(dt);
  FX.update(dt, now);
  editor.update(now);
  hud();
  draw(now);
}

// FEVER 中の短い繰り返しの曲（8分音符 140ms ごとに1音）
const FEVER_NOTES = [0, 4, 7, 12, 7, 4, 0, 4, 5, 9, 12, 17, 12, 9, 5, 9];
let feverBeat = -1;
function feverTune(now) {
  const b = Math.floor(now / 140);
  if (b === feverBeat || paused) return;
  feverBeat = b;
  sfx.note(FEVER_NOTES[b % 16], b % 4 === 0);
}

let lastSec = -1, chanceShown = false;
function hud() {
  const on = sim && sim.started;
  $('bPause').style.display = (state === 'play' || state === 'replay') ? '' : 'none';
  if (!on) { $('goal').textContent = ''; $('goalM').classList.remove('on'); $('hand').textContent = '-'; $('won').textContent = '-'; $('time').textContent = '-'; $('timebar').style.transform = 'scaleX(0)'; return; }
  const t = S.playTick(sim);
  const left = Math.max(0, sim.limit - t) / C.hz;
  $('hand').textContent = sim.hand;
  $('won').textContent = sim.score;
  // FEVER のゲージ：ふだんは溜まり具合、FEVER 中は残り時間
  const fv = sim.started && sim.tick < sim.feverUntil;
  $('feverBar').style.width = (fv ? (sim.feverUntil - sim.tick) / C.feverTicks : sim.feverMeter / C.feverNeed) * 100 + '%';
  $('fever').classList.toggle('on', fv);
  $('goal').textContent = author ? author.score : '';
  $('goalM').classList.toggle('on', !!author);
  $('time').textContent = Math.ceil(left);
  const sec = Math.ceil(left);
  const live = (state === 'play' || state === 'replay') && left > 0;
  $('time').classList.toggle('warn', live && left <= 20 && left > 10);
  $('time').classList.toggle('hurry', live && left <= 10);
  if (live && left <= 20 && sec !== lastSec) {
    lastSec = sec;
    if (sec === 20) { FX.say('LAST 20 SEC', 'warn', 1300); sfx.ready(); }
    else if (sec <= 5) { FX.count(sec); sfx.tick(true); }
    else sfx.tick(sec <= 10);
  }
  // 中盤の CHANCE（物理が降らせる。ここでは知らせるだけ）
  if (live && S.playTick(sim) >= S.chanceTick(sim) && !chanceShown) { chanceShown = true; FX.say('CHANCE!', 'big', 1300); FX.shower(120, 'gold'); sfx.fanfare(); }
  $('timebar').style.transform = `scaleX(${Math.max(0, 1 - t / sim.limit)})`;
}

function breakdown() {
  const n = { r: 0, t: 0, n: 0 };
  for (const e of sim.events) n[e.kind]++;
  return [n.r ? `虹 ${n.r}枚` : '', n.t ? `タワー ${n.t}枚` : '', `金 ${n.n}枚`].filter(Boolean).join(' ／ ');
}

function shareBlock(url, text) {
  const canShare = !!navigator.share, canCopy = !!(navigator.clipboard && isSecureContext);
  return `<textarea readonly id="tUrl">${url}</textarea>
    <div>${canShare ? '<button id="bShare">共有</button>' : ''}${canCopy ? '<button id="bCopy">URL をコピー</button>' : ''}
    <a href="https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}" target="_blank" rel="noopener"><button>X でポスト</button></a></div>`;
}
function wireShare(url, text) {
  $('tUrl').onfocus = e => e.target.select();
  if ($('bShare')) $('bShare').onclick = () => navigator.share({ title: 'フィジカルプッシャー', text, url }).catch(() => {});
  if ($('bCopy')) $('bCopy').onclick = () => navigator.clipboard.writeText(url).then(() => $('bCopy').textContent = 'コピーしました');
}

// 終わりの文字（TIME UP / FINISH）を見せてから結果を出す
function endBanner() {
  if (sim.overReason === 'time') { FX.say('TIME UP', 'timeup', 1200); sfx.buzzer(); }
  else { FX.say('FINISH', 'finish', 1200); sfx.go(); }
}
// 結果の点数を 0 から数え上げる
function countUp(target, after) {
  const el = $('scoreNum'); if (!el) return;
  const dur = Math.min(1600, 300 + target * 25), t0 = performance.now();
  let shown = -1;
  const step = now => {
    const k = Math.min(1, (now - t0) / dur), v = Math.round(target * (1 - (1 - k) ** 3));
    if (v !== shown) { shown = v; el.textContent = v; if (v) sfx.count(v); }
    if (k < 1 && el.isConnected) requestAnimationFrame(step); else { el.classList.add('bump'); sfx.done(); if (after) after(); }
  };
  requestAnimationFrame(step);
}
function finishPlay() {
  state = 'over';
  endBanner();
  setTimeout(showResult, 1100);
}
function showResult() {
  const h = S.hashSim(sim);
  const url = `${location.origin}${location.pathname}#s=${stageCode}&r=${G.encodeInputs(inputs)}&h=${h}&v=${S.SIM_VER}&n=${sim.score}`;
  if (fromEditor) return finishAuthor(url, h);
  const text = `フィジカルプッシャーで ${sim.score} 枚分獲得（${sim.dropped} 枚投入）。同じ手順で再生できます`;
  card(`<h2>${sim.overReason === 'time' ? '時間切れ' : '手持ちが尽きました'}</h2>
    <div class="big"><span id="scoreNum">0</span> <span style="font-size:18px">枚分 獲得</span></div>
    <p class="dim">${breakdown()}<br>投入 ${sim.dropped} 枚 ／ 残り手持ち ${sim.hand} 枚</p>
    ${author ? `<p>${sim.score > author.score ? `<span class="ok">作者記録 ${author.score} 枚分を超えました！</span>` : sim.score === author.score ? `作者記録 ${author.score} 枚分と同じ` : `作者記録 ${author.score} 枚分まで、あと ${author.score - sim.score} 枚分`}</p>` : ''}
    <p>この URL を開くと、だれでも同じ結果を再生できます。</p>
    ${shareBlock(url, text)}
    <div><button class="main" id="bAgain">もう一度</button><button id="bEdit">このステージを元に作る</button></div>
    <p class="dim">照合コード ${h}</p>`, () => {
      wireShare(url, text);
      $('bAgain').onclick = () => newSim();
      $('bEdit').onclick = () => go(`e=${stageCode}`);
      countUp(sim.score, () => { if (author && sim.score > author.score) { FX.say('YOU WIN!', 'big', 1500); FX.shower(160, 'gold'); sfx.fanfare(); } });
    });
}

// エディタから試しに遊んだ結果：このプレイを作者記録としてステージと一緒に公開する
function finishAuthor(url, h) {
  const aurl = url + '&a=1';
  const text = `フィジカルプッシャーのステージを作りました。作者記録 ${sim.score} 枚分、超えられる？`;
  card(`<h2>作者記録</h2>
    <div class="big"><span id="scoreNum">0</span> <span style="font-size:18px">枚分</span></div>
    <p class="dim">${breakdown()}<br>投入 ${sim.dropped} 枚</p>
    <p>この URL がステージの公開用です。開いた人は作者記録に挑戦したり、あなたのプレイを再生して見たりできます。</p>
    ${shareBlock(aurl, text)}
    <div><button id="bAgain">記録を取り直す</button><button class="main" id="bEdit">エディタに戻る</button></div>
    <p class="dim">照合コード ${h}</p>`, () => {
      wireShare(aurl, text);
      countUp(sim.score);
      $('bAgain').onclick = () => newSim();
      $('bEdit').onclick = () => go(`e=${stageCode}`);
    });
}

function finishReplay() {
  state = 'replayOver';
  msg('');
  endBanner();
  setTimeout(showReplayResult, 1100);
}
function showReplayResult() {
  const h = S.hashSim(sim);
  const ok = rp.hash && h === rp.hash;
  card(`<h2>再生が終わりました</h2>
    <div class="big"><span id="scoreNum">0</span> <span style="font-size:18px">枚分 獲得</span></div>
    <p class="dim">${breakdown()}<br>投入 ${sim.dropped} 枚</p>
    <p>${rp.hash ? (ok ? '<span class="ok">✓ 共有した人と同じ結果になりました</span>' : '<span class="ng">✗ 共有した人と結果が違います</span>') : ''}</p>
    <button class="main" id="bPlay">${author ? '作者記録に挑戦する' : 'このステージで遊ぶ'}</button><button id="bAgain">もう一度再生</button>
    <p class="dim">照合コード ${h}（共有元 ${rp.hash || 'なし'}）</p>`, () => {
      $('bPlay').onclick = () => { if (author) { rp = null; newSim(); } else go(`s=${stageCode}`); };
      $('bAgain').onclick = () => newSim();
      countUp(sim.score);
    });
}

// ---- 調整用の画面（?debug）：ステージの数値をその場で書き換えて試す ----
if (DEBUG) {
  const b = document.createElement('button');
  b.textContent = '調整'; b.id = 'bTune';
  document.body.append(b);
  b.onclick = () => {
    if (state === 'play' && !paused) setPause(true);
    card(`<h2>ステージの調整</h2>
      <p class="dim">数値を書き換えて「適用」。鍵の幅の合計は ${G.FIELD_W}mm。長さは mm、周期・位相は刻み（60刻み=1秒）。</p>
      <select id="tSel">${STAGES.map((s, i) => `<option value="${i}">${s.name}</option>`).join('')}<option value="-1" selected>いまのステージ</option></select>
      <textarea id="tJson" style="height:16em">${JSON.stringify(stage, null, 1)}</textarea>
      <p id="tErr" class="ng"></p>
      <button class="main" id="tApply">適用</button><button id="tClose">閉じる</button>`, () => {
        $('tSel').onchange = e => { const i = +e.target.value; if (i >= 0) $('tJson').value = JSON.stringify(STAGES[i].stage, null, 1); };
        $('tApply').onclick = () => {
          try {
            const st = G.validateStage(JSON.parse($('tJson').value));
            go(`s=${G.bytesToB64u(G.encodeStage(st))}`);
          } catch (e) { $('tErr').textContent = e.message; }
        };
        $('tClose').onclick = () => { card(false); if (paused) setPause(false); };
      });
  };
}

const editor = createEditor({
  G, S, STAGES, scene, camera, canvas: renderer.domElement, keyMeshes: () => keyMeshes,
  buildStageMeshes, coinGeo, rainMat, go, paintRainbow,
});
addEventListener('resize', () => { if (editor.isOpen) resize(); });

await R.init();
addEventListener('hashchange', load);
load();
requestAnimationFrame(frame);

// 検証用（?debug）
if (DEBUG) window.__pp = { FX,  S, G, get sim() { return sim; }, get state() { return state; }, get inputs() { return inputs; }, setPending: x => pending = x, snapCache, disp, sfx, setSmooth: v => smoothOn = v, keyMeshZ: () => keyMeshes[0].position.z, camBase, editor };
