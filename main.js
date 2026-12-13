// フィジカルプッシャー 画面と操作
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import R from './vendor/rapier-det-0.21.0.mjs';
import * as S from './core/sim.js?v=7';
import * as G from './core/stage.js?v=4';
import { STAGES } from './core/stages.js?v=9';
import { createEditor } from './editor.js?v=10';
import * as LOOK from './look.js?v=7';
import { createFX } from './fx.js?v=6';
import * as M from './meta.js?v=1';
import { T, lang, setLang } from './i18n.js?v=1';

const VERSION = 'v0.3';
const DEBUG = location.search.includes('debug');
const C = S.CFG, F = C.field, P = C.pusher;
const $ = id => document.getElementById(id);
$('ver').innerHTML = `${VERSION} / ${S.SIM_VER} ・ <a href="#" id="lic" style="color:inherit">${T('ライセンス', 'Licenses')}</a>`;
// ライセンス表記（遊んでいる画面のカードを消さないよう、別の札に出す）
$('lic').onclick = e => {
  e.preventDefault();
  let el = $('licCard');
  if (!el) { el = document.createElement('div'); el.id = 'licCard'; el.className = 'card'; el.style.zIndex = 3; document.body.append(el); }
  el.innerHTML = `<h2>${T('ライセンス', 'Licenses')}</h2>
    <p>${T('このゲームは次のオープンソースソフトウェアを使っています。', 'This game uses the following open-source software.')}</p>
    <p><b>Rapier</b>（${T('物理エンジン', 'physics engine')}、@dimforge/rapier3d-deterministic-compat 0.21.0）<br>Copyright 2020 Dimforge EURL ／ Apache License 2.0<br><a href="vendor/LICENSE-rapier" target="_blank" style="color:#d9b44a">${T('ライセンス全文', 'Full license')}</a></p>
    <p><b>three.js</b> r160（${T('3D 描画', '3D rendering')}）<br>Copyright © 2010-2023 three.js authors ／ MIT License<br><a href="https://github.com/mrdoob/three.js/blob/r160/LICENSE" target="_blank" rel="noopener" style="color:#d9b44a">${T('ライセンス全文', 'Full license')}</a></p>
    <button id="bLicClose">${T('閉じる', 'Close')}</button>`;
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
  stageGroup.clear(); discMeshes = [];
  keyMeshes = keys.map((k, i) => solid(LOOK.keyGeometry(k.hw * 2 - INSET * 2, P.hy * 2 - INSET, P.hz * 2 - INSET * 2), LOOK.keyMaterials[i % 2](), k.x, P.hy - INSET / 2, 0));
  for (const p of parts) {
    if (p.type === 'peg') solid(new THREE.CylinderGeometry(p.r / 10, p.r / 10, p.h / 10, 24), LOOK.partMaterial(), p.x / 10, p.h / 20, p.z / 10);
    else if (p.type === 'block') solid(LOOK.keyGeometry(p.w / 10, p.h / 10, p.d / 10), LOOK.partMaterial(), p.x / 10, p.h / 20, p.z / 10);
    else if (p.type === 'hole') {
      const r = p.r / 10;
      const pit = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshBasicMaterial({ color: 0x050203 }));
      pit.rotation.x = -Math.PI / 2; pit.position.set(p.x / 10, 0.012, p.z / 10); stageGroup.add(pit);
      const rim = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.28, 40), new THREE.MeshStandardMaterial({ color: 0xf0c050, metalness: 0.8, roughness: 0.25, emissive: 0x6a4200 }));
      rim.rotation.x = -Math.PI / 2; rim.position.set(p.x / 10, 0.016, p.z / 10); stageGroup.add(rim);
      const lab = new THREE.Sprite(new THREE.SpriteMaterial({ map: LOOK.textTex('×' + p.mul), transparent: true, depthWrite: false }));
      lab.scale.set(4, 2, 1); lab.position.set(p.x / 10, 2.6, p.z / 10); lab.renderOrder = 5; stageGroup.add(lab);
    } else if (p.type === 'disc') {
      const m = solid(new THREE.CylinderGeometry(p.r / 10, p.r / 10, 0.09, 56), LOOK.discMaterial(), p.x / 10, 0.045, p.z / 10);
      discMeshes.push({ m, part: p });
    }
  }
}
let discMeshes = [];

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
// CHANCE の降る場所：5秒前から光の柱で知らせる
const chanceBeam = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 14, 24, 1, true).translate(0, 7, 0),
  new THREE.MeshBasicMaterial({ color: 0xff7ab8, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide }));
chanceBeam.visible = false; scene.add(chanceBeam);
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
    for (const d of discMeshes) d.m.rotation.y = S.discAngle(d.part, sim.tick - 1 + (alpha < 1 ? alpha : 1));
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
let master = null, masterGain = null;
function out(a) {
  if (!master) { master = a.createDynamicsCompressor(); masterGain = a.createGain(); master.connect(masterGain); masterGain.connect(a.destination); }
  masterGain.gain.value = M.settings.vol;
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
function floatText(x, text, cls, z = F.front + 0.5) {
  projV.set(x, 0.5, z).project(camera);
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
    if (e.hole) { sfx.tower(e.x); floatText(e.x, `×${e.hole} +${e.value}`, 'rain', e.z); FX.sparks(e.x, 0.3, e.z, 14, 'gold', 5, 4, 0.45); fx.shake = Math.max(fx.shake, 0.4); }
    else if (e.kind === 'r') { floatText(e.x, `${T('虹', 'RAINBOW')} +${e.value}`, 'rain'); fx.stopUntil = now + 160; }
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
let titleMode = false;    // タイトル画面（裏でさざなみの山を積んで見せるだけ）
let builtinIdx = -1;      // 収録ステージなら番号（メダルの基準とステージ選択に使う）
const BUILTIN_IDS = STAGES.map(s => G.stageId(G.encodeStage(G.validateStage(structuredClone(s.stage)))));
const snapCache = new Map();   // ステージごとに導入後の山を保存（2回目からすぐ始める）

function readHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  return { s: h.get('s'), p: h.get('p'), r: h.get('r'), h: h.get('h'), v: h.get('v'), n: h.get('n'), e: h.get('e'), ed: h.get('ed'), a: h.get('a') };
}

function load() {
  const q = readHash();
  card(false);
  if (q.e !== null) return enterEditor(q.e);
  if (editor.isOpen) { editor.close(); resize(); }
  if (!q.s && q.p === null) return showTitle();
  titleMode = false;
  try {
    if (q.s) stage = G.decodeStage(G.b64uToBytes(q.s));
    else stage = G.validateStage(structuredClone((STAGES[+q.p] || STAGES[0]).stage));
  } catch (e) {
    return card(`<h2>${T('ステージを読み込めません', 'Cannot load the stage')}</h2><p>${e.message}</p><button class="main" id="bHome">${T('タイトルへ', 'Title')}</button>`,
      () => $('bHome').onclick = goHome);
  }
  const bytes = G.encodeStage(stage);
  stageCode = G.bytesToB64u(bytes);
  stageIdStr = G.stageId(bytes);
  builtinIdx = BUILTIN_IDS.indexOf(stageIdStr);
  rp = null;
  if (q.r !== null && q.r !== undefined) {
    if (q.v !== S.SIM_VER) {
      // 前の版の写し（old/<版>/）があればそちらで再生する
      if (/^s\d{1,3}$/.test(q.v || '')) {
        fetch(`old/${q.v}/index.html`, { method: 'HEAD' }).then(r => { if (r.ok) location.replace(`old/${q.v}/${location.hash}`); }).catch(() => {});
      }
      return card(`<h2>${T('前の版の記録です', 'A record from an older version')}</h2><p>${T('この記録は前の版のゲームで作られたため、いまの版では同じ結果を再生できません。', 'This record was made with an older version of the game, so it cannot be replayed exactly in this version.')}</p><button class="main" id="bPlay">${T('このステージで遊ぶ', 'Play this stage')}</button>`,
        () => $('bPlay').onclick = () => go(`s=${stageCode}`));
    }
    try { rp = { inputs: G.decodeInputs(q.r), hash: q.h || '', score: q.n }; }
    catch (e) { return card(`<h2>${T('手順を読み込めません', 'Cannot read the play data')}</h2><p>${e.message}</p>`); }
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
  inputs = []; pending = null; rpK = 0; speed = 1; paused = false; introFast = false; evSeen = 0; lastSec = -1; chanceShown = false; chanceWarn = -1; holding = false;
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
    if (!titleMode) msg(T('コインを積んでいます（タップで早送り）', 'Stacking coins… (tap to skip)'));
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
  if (rv.length) t.push(rv.length === 1 ? T(`虹コインは ${rv[0]} 枚分`, `Rainbow coin: ${rv[0]}`) : T(`虹コイン ${rv.length} 枚（${rv.join('・')} 枚分）`, `${rv.length} rainbow coins (${rv.join(' / ')})`));
  if (tv.length) t.push(T(`銀のタワーは1枚で ${[...new Set(tv)].join('・')} 枚分`, `Silver tower coins: ${[...new Set(tv)].join(' / ')} each`));
  return t.length ? t.join(T('、', ', ')) + T('。<br>', '.<br>') : '';
}

function introDone(save = true) {
  if (save) snapCache.set(stageCode, S.snapshotSim(sim));
  evSeen = sim.events.length;
  msg('');
  if (titleMode) { state = 'title'; return; }
  if (rp) {
    state = 'replay';
    msg(author ? T('作者のプレイを再生中（タップで早送り）', "Replaying the author's play (tap for fast-forward)") : T('共有された手順を再生中（タップで早送り）', 'Replaying a shared play (tap for fast-forward)'));
  } else if (author && !author.chosen) {
    state = 'ready';
    author.chosen = true;
    card(`<img class="logo" src="assets/logo.svg" alt="PHYSICAL PUSHER">${lang === 'ja' ? '<div class="dim" style="text-align:center;margin-bottom:8px">フィジカルプッシャー</div>' : ''}
      <p>${T('このステージの作者記録', "The author's record for this stage")}</p>
      <div class="big">${author.score} <span style="font-size:18px">${T('枚分', 'coins')}</span></div>
      <p class="dim">${specialsText()}${T(`制限 ${stage.time} 秒 ／ 手持ち ${stage.hand} 枚`, `${stage.time} s / ${stage.hand} coins in hand`)}</p>
      <button class="main" id="bStart">${T('作者記録に挑戦する', 'Beat the author')}</button><button id="bWatch">${T('作者のプレイを見る', "Watch the author's play")}</button>`, () => {
        $('bStart').onclick = beginPlay;
        $('bWatch').onclick = () => { card(false); rp = author.rp; state = 'replay'; msg(T('作者のプレイを再生中（タップで早送り）', "Replaying the author's play (tap for fast-forward)")); };
      });
  } else showReady();
}

// 始める前のカード：遊ぶのに要ることだけ。ステージの解説は「説明」の中へ
function showReady() {
  state = 'ready';
  const bi = STAGES[builtinIdx];
  const head = bi ? `<div class="stHead"><small>STAGE ${builtinIdx + 1}</small><h2>${stName(builtinIdx)}</h2></div>`
    : `<img class="logo" src="assets/logo.svg" alt="PHYSICAL PUSHER">${lang === 'ja' ? '<div class="dim" style="text-align:center;margin-bottom:8px">フィジカルプッシャー</div>' : ''}`;
  const th = medalTh(), best = M.getBest(stageIdStr, S.SIM_VER);
  card(`${head}
    ${th ? `<div class="goals">${[0, 1, 2].map(i => `<span><i class="md ${['bronze', 'silver', 'gold'][i]}"></i>${th[i]}</span>`).join('')}<span class="dim">${T('ベスト', 'Best')} ${best ?? '-'}</span></div>
    <p class="dim" style="margin-top:-4px">${T('獲得した枚数でメダル', 'Medals by coins won')}</p>` : ''}
    ${author ? `<p>${T('目標：作者記録', "Goal: the author's record")} <b>${author.score}</b> ${T('枚分', 'coins')}</p>` : ''}
    <dl class="rules">
      <dt>FEVER</dt><dd>${T(`${C.feverNeed} 枚取ると ${C.feverTicks / C.hz} 秒間 獲得2倍`, `Win ${C.feverNeed} for ${C.feverTicks / C.hz} s of double points`)}</dd>
      <dt>CHANCE</dt><dd>${T('時間の半分で、光った場所にコインが降る', 'At half time, coins rain on the glowing spot')}</dd>
    </dl>
    <p class="dim">${T(`${stage.time} 秒 ／ 手持ち ${stage.hand} 枚`, `${stage.time} s / ${stage.hand} coins`)}</p>
    ${fromEditor ? `<p class="ok">${T('最後まで遊ぶと、このプレイを作者記録として公開できます。', "Finish to publish this play as the author's record.")}</p>` : ''}
    <button class="main" id="bStart">${T('はじめる', 'Start')}</button><button id="bInfo">${T('ステージの説明', 'About this stage')}</button>${fromEditor ? `<button id="bEdit">${T('エディタに戻る', 'Back to editor')}</button>` : `${bi ? `<button id="bSel">${T('ステージ選択', 'Stages')}</button>` : ''}<button id="bEdit">${T('このステージを元に作る', 'Remix this stage')}</button>`}`, () => {
      $('bStart').onclick = beginPlay;
      $('bInfo').onclick = showStageInfo;
      $('bEdit').onclick = () => go(`e=${stageCode}`);
      if ($('bSel')) $('bSel').onclick = showSelect;
    });
}
function showStageInfo() {
  const bi = STAGES[builtinIdx];
  card(`<h2>${bi ? stName(builtinIdx) : T('ステージの説明', 'About this stage')}</h2>
    ${bi ? `<p>${T(bi.note, bi.noteEn)}</p>` : ''}
    <p class="dim">${specialsText()}${T('手前に落ちたコインは獲得、手持ちに戻る。手持ちが尽きて3秒たつか、時間切れで終わり。', 'Coins pushed off the front are won and return to your hand. Ends 3 s after your hand runs out, or at time up.')}</p>
    <button class="main" id="bInfoOk">${T('もどる', 'Back')}</button>`, () => $('bInfoOk').onclick = showReady);
}

// ステージ名（英語版は nameEn）
const stName = i => T(STAGES[i].name, STAGES[i].nameEn || STAGES[i].name);

// メダルの基準：収録ステージは決まった点、作者記録つきは作者の点から
function medalTh() {
  if (builtinIdx >= 0 && STAGES[builtinIdx].medals) return STAGES[builtinIdx].medals;
  if (author) return M.authorMedals(author.score);
  return null;
}

// すぐ始める。はじめての人にだけ、最初の1枚を落とすまで1行のヒント
let firstHint = false;
function beginPlay() {
  firstHint = !M.tutorialSeen();
  if (firstHint) { M.markTutorial(); msg(T('押した所にコインが落ちる（押したままで落とし続ける）', 'Press to drop a coin there (hold to keep dropping)')); }
  startCountdown();
}
function showTutorial(done) {
  card(`<h2>${T('あそびかた', 'How to play')}</h2>
    <ol class="tut">${lang === 'ja' ? `
      <li><b>押した位置</b>に、奥からコインが落ちる。<span class="dim">押したままなら落とし続ける</span></li>
      <li>鍵の形の板が、1枚ずつ<b>別々のリズム</b>でコインを押し出す。<span class="dim">手前に落ちたコインは獲得、手持ちに戻る</span></li>
      <li>鍵が<b>そろって押す瞬間</b>に合わせると、たくさん落ちる。<span class="dim">虹コインは大きな得点。${C.feverNeed}枚取ると FEVER</span></li>` : `
      <li><b>Press</b> and a coin drops there from the back.<span class="dim">Hold to keep dropping</span></li>
      <li>Key-shaped pushers move coins, each to <b>its own rhythm</b>.<span class="dim">Coins falling off the front are won and return to your hand</span></li>
      <li>Drop just as the keys <b>push together</b> for a big haul.<span class="dim">Rainbow coins are worth a lot. Win ${C.feverNeed} for FEVER</span></li>`}
    </ol>
    <button class="main" id="bTutOk">${done ? T('はじめる', 'Start') : T('とじる', 'Close')}</button>`, () => $('bTutOk').onclick = () => { card(false); if (done) done(); });
}

// タイトル：裏でさざなみの山を積んで見せる。遊ぶときはステージ選択へ
function showTitle() {
  titleMode = true; author = null; fromEditor = false; rp = null;
  const st = G.validateStage(structuredClone(STAGES[0].stage)), bytes = G.encodeStage(st);
  if (!sim || G.stageId(bytes) !== stageIdStr || state === 'over' || state === 'replayOver') {
    stage = st; stageCode = G.bytesToB64u(bytes); stageIdStr = G.stageId(bytes); builtinIdx = 0;
    newSim();
  } else state = state === 'intro' ? 'intro' : 'title';
  if (state !== 'intro') state = 'title';
  const got = totalMedals();
  card(`<img class="logo" src="assets/logo.svg" alt="PHYSICAL PUSHER">
    <div class="dim" style="text-align:center;margin:-2px 0 14px">${T('フィジカルプッシャー', '&nbsp;')}</div>
    <button id="bLang" class="langBtn">${lang === 'ja' ? 'English' : '日本語'}</button>
    <div class="titleBtns">
      <button class="main big2" id="bPlayT">${T('あそぶ', 'PLAY')}</button>
      <button id="bMake">${T('ステージを作る', 'Make a stage')}</button>
      <button id="bHow">${T('あそびかた', 'How to play')}</button>
      <button id="bSetT">${T('設定', 'Settings')}</button>
    </div>
    <p class="dim" style="text-align:center;margin-top:14px">${T('メダル', 'Medals')} ${got} / ${STAGES.length * 3}</p>`, () => {
      $('bLang').onclick = () => setLang(lang === 'ja' ? 'en' : 'ja');
      $('bPlayT').onclick = () => { unlockAudio(); showSelect(); };
      $('bMake').onclick = () => go('e=');
      $('bHow').onclick = () => showTutorial(null);
      $('bSetT').onclick = () => showSettings(showTitle);
    });
}
function stageMedal(i) {
  return M.medalOf(M.getBest(BUILTIN_IDS[i], S.SIM_VER), STAGES[i].medals);
}
function totalMedals() { return STAGES.reduce((a, _, i) => a + stageMedal(i), 0); }

function showSelect() {
  card(`<h2>${T('ステージ選択', 'Stages')}</h2>
    <div class="stList">${STAGES.map((st, i) => {
      const best = M.getBest(BUILTIN_IDS[i], S.SIM_VER);
      return `<button class="stRow" data-p="${i}"><span class="no">${i + 1}</span><span class="nm">${stName(i)}</span>${M.medalHtml(stageMedal(i))}<span class="bs">${best ?? '-'}</span></button>`;
    }).join('')}</div>
    <p class="dim" style="text-align:right;margin:6px 4px">${T('メダル', 'Medals')} ${totalMedals()} / ${STAGES.length * 3}</p>
    <button id="bBack">${T('もどる', 'Back')}</button>${M.rankAlive() ? `<button id="bRanks">${T('ランキング', 'Ranking')}</button>` : ''}`, () => {
      document.querySelectorAll('.stRow').forEach(b => b.onclick = () => go(`p=${b.dataset.p}`));
      $('bBack').onclick = () => { if (location.hash) goHome(); else showTitle(); };
      if ($('bRanks')) $('bRanks').onclick = () => showRanking(0, showSelect);
    });
}

function showSettings(back) {
  const q = localStorage.getItem('pp_quality') || QUALITY;
  card(`<h2>${T('設定', 'Settings')}</h2>
    <div class="setRow"><span>${T('音量', 'Volume')}</span><input type="range" id="sVol" min="0" max="100" value="${Math.round(M.settings.vol * 100)}"><output id="sVolO">${Math.round(M.settings.vol * 100)}</output></div>
    <div class="setRow"><span>${T('画質', 'Quality')}</span><span><button id="sHi" class="${q === 'hi' ? 'main' : ''}">${T('きれい', 'High')}</button><button id="sLo" class="${q === 'lo' ? 'main' : ''}">${T('軽い', 'Light')}</button></span></div>
    <div class="setRow"><span>${T('言語', 'Language')}</span><span><button id="sJa" class="${lang === 'ja' ? 'main' : ''}">日本語</button><button id="sEn" class="${lang === 'en' ? 'main' : ''}">English</button></span></div>
    <p class="dim">${T('画質と言語を変えると読み込み直します。', 'Changing quality or language reloads the page.')}</p>
    <button class="main" id="sOk">${T('もどる', 'Back')}</button>`, () => {
      $('sJa').onclick = () => lang !== 'ja' && setLang('ja');
      $('sEn').onclick = () => lang !== 'en' && setLang('en');
      $('sVol').oninput = e => { M.settings.vol = e.target.value / 100; $('sVolO').textContent = e.target.value; if (masterGain) masterGain.gain.value = M.settings.vol; muted = M.settings.vol === 0; };
      $('sVol').onchange = () => { M.saveSettings(); unlockAudio(); sfx.coin(0, performance.now()); };
      const setQ = v => { localStorage.setItem('pp_quality', v); location.reload(); };
      $('sHi').onclick = () => q !== 'hi' && setQ('hi');
      $('sLo').onclick = () => q !== 'lo' && setQ('lo');
      $('sOk').onclick = () => { M.saveSettings(); (back || (() => card(false)))(); };
    });
}

// ランキング：ステージごと。各記録はその手順を再生して確かめられる
function showRanking(idx, back) {
  const id = idx >= 0 ? BUILTIN_IDS[idx] : stageIdStr;
  const name = idx >= 0 ? stName(idx) : T('このステージ', 'This stage');
  const tabs = idx >= 0 ? `<div class="tabs">${STAGES.map((st, i) => `<button data-rk="${i}" class="${i === idx ? 'main' : ''}">${i + 1}</button>`).join('')}</div>` : '';
  card(`<h2>${T('ランキング', 'Ranking')} <span class="dim" style="font-size:14px">${M.esc(name)}</span></h2>${tabs}<div id="rkBody" class="dim">${T('読み込み中…', 'Loading…')}</div><button id="rkBack">${T('もどる', 'Back')}</button>`, () => {
    document.querySelectorAll('[data-rk]').forEach(b => b.onclick = () => showRanking(+b.dataset.rk, back));
    $('rkBack').onclick = back || (() => card(false));
    M.rankList(id, S.SIM_VER, 20).then(j => {
      const el = $('rkBody'); if (!el) return;
      if (!j.ok || !j.list.length) { el.textContent = T('まだ記録がありません。', 'No records yet.'); return; }
      el.className = '';
      el.innerHTML = `<ol class="rk">${j.list.map((x, i) => `<li><span class="rn">${i + 1}</span><span class="rnm">${M.esc(x.name)}</span><span class="rs">${x.score}</span><a class="rp" href="#s=${M.esc(x.code)}&r=${M.esc(x.r)}&h=${M.esc(x.h)}&v=${S.SIM_VER}&n=${x.score}">${T('再生', 'Replay')}</a></li>`).join('')}</ol><p class="dim">${T(`${j.players} 人が挑戦`, `${j.players} players`)}</p>`;
    }).catch(() => { const el = $('rkBody'); if (el) el.textContent = T('ランキングを読み込めませんでした。', 'Could not load the ranking.'); });
  });
}

// 結果からランキングに登録する
function rankForm(h) {
  const box = $('rkForm'); if (!box) return;
  box.innerHTML = `<div class="setRow"><input id="rkName" maxlength="12" placeholder="${T('名前（12文字まで）', 'Name (up to 12)')}" value="${M.esc(M.lastName())}"><button id="rkSend" class="main">${T('ランキングに登録', 'Submit')}</button></div><p id="rkMsg" class="dim"></p>`;
  $('rkSend').onclick = () => {
    const nm = $('rkName').value.trim();
    if (!nm) { $('rkMsg').textContent = T('名前を入れてください', 'Enter a name'); return; }
    M.saveName(nm);
    $('rkSend').disabled = true; $('rkMsg').textContent = T('送っています…', 'Sending…');
    M.rankSubmit({ stage: stageIdStr, ver: S.SIM_VER, name: nm, score: sim.score, code: stageCode, r: G.encodeInputs(inputs), h })
      .then(j => {
        if (!j.ok) throw new Error(j.error);
        box.innerHTML = `<p class="ok">${T(`登録しました：${j.rank ? `${j.rank} 位` : '圏外'}（${j.players} 人中）`, `Submitted: ${j.rank ? `#${j.rank}` : 'unranked'} of ${j.players}`)}</p><button id="rkSee">${T('ランキングを見る', 'See ranking')}</button>`;
        $('rkSee').onclick = () => showRanking(builtinIdx, () => card(false));
      })
      .catch(e => { $('rkSend').disabled = false; $('rkMsg').textContent = T('送れませんでした（', 'Could not send (') + e.message + T('）', ')'); });
  };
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
  if (on) card(`<h2>${T('一時停止', 'Paused')}</h2><button class="main" id="bResume">${T('つづける', 'Resume')}</button><button id="bRetry">${T('最初から', 'Restart')}</button>${titleMode ? '' : `<button id="bQuit">${T('タイトルへ', 'Title')}</button>`}`, () => {
    $('bResume').onclick = () => { card(false); setPause(false); };
    $('bRetry').onclick = () => { card(false); newSim(); };
    if ($('bQuit')) $('bQuit').onclick = () => { paused = false; card(false); goHome(); };
  });
  else card(false);
}
$('bPause').onclick = () => setPause(!paused);
addEventListener('keydown', e => { if (e.key === 'Escape' || e.key === 'p') setPause(!paused); });
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play' && !paused) setPause(true); });
$('bSet').title = T('設定', 'Settings'); $('bMute').title = T('音', 'Sound'); $('bPause').title = T('一時停止', 'Pause');
$('bSet').onclick = () => { if (state === 'play' && !paused) setPause(true); showSettings(() => { if (paused) setPause(false); else card(false); }); };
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
        if (S.drop(sim, pending)) { if (firstHint) { firstHint = false; msg(''); } inputs.push([t, pending]); sfx.drop(S.dropX(pending)); FX.sparks(S.dropX(pending), C.dropY, C.dropZ, 6, 'white', 3, 1, 0.3); }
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

let lastSec = -1, chanceShown = false, chanceWarn = -1;
function hud() {
  const on = sim && sim.started;
  $('bPause').style.display = (state === 'play' || state === 'replay') ? '' : 'none';
  document.body.classList.toggle('idle', !on || titleMode);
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
  const tc = S.chanceTick(sim) - S.playTick(sim);
  chanceBeam.visible = live && tc > -60 && tc <= 300 && !!sim.chanceAt;
  if (chanceBeam.visible) {
    chanceBeam.position.set(sim.chanceAt[0], 0, sim.chanceAt[1]);
    chanceBeam.material.opacity = (tc > 0 ? 0.12 + 0.1 * Math.abs(Math.sin(performance.now() / 160)) : 0.25 * (1 + tc / 60));
    if (tc > 0 && chanceWarn < 0) { chanceWarn = 1; FX.say(T('まもなく CHANCE', 'CHANCE SOON'), '', 1100); }
  }
  if (live && S.playTick(sim) >= S.chanceTick(sim) && !chanceShown) { chanceShown = true; FX.say('CHANCE!', 'big', 1300); FX.shower(120, 'gold'); sfx.fanfare(); }
  $('timebar').style.transform = `scaleX(${Math.max(0, 1 - t / sim.limit)})`;
}

function breakdown() {
  const n = { r: 0, t: 0, n: 0 };
  for (const e of sim.events) n[e.kind]++;
  return [n.r ? T(`虹 ${n.r}枚`, `Rainbow ${n.r}`) : '', n.t ? T(`タワー ${n.t}枚`, `Tower ${n.t}`) : '', T(`金 ${n.n}枚`, `Gold ${n.n}`)].filter(Boolean).join(' ／ ');
}

function shareBlock(url, text) {
  const canShare = !!navigator.share, canCopy = !!(navigator.clipboard && isSecureContext);
  return `<textarea readonly id="tUrl">${url}</textarea>
    <div>${canShare ? `<button id="bShare">${T('共有', 'Share')}</button>` : ''}${canCopy ? `<button id="bCopy">${T('URL をコピー', 'Copy URL')}</button>` : ''}
    <a href="https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}" target="_blank" rel="noopener"><button>${T('X でポスト', 'Post on X')}</button></a></div>`;
}
function wireShare(url, text) {
  $('tUrl').onfocus = e => e.target.select();
  if ($('bShare')) $('bShare').onclick = () => navigator.share({ title: 'PHYSICAL PUSHER', text, url }).catch(() => {});
  if ($('bCopy')) $('bCopy').onclick = () => navigator.clipboard.writeText(url).then(() => $('bCopy').textContent = T('コピーしました', 'Copied'));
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
  const text = T(`フィジカルプッシャーで ${sim.score} 枚分獲得（${sim.dropped} 枚投入）。同じ手順で再生できます`, `I won ${sim.score} coins in PHYSICAL PUSHER (${sim.dropped} dropped). Replay it exactly:`);
  const prevBest = M.getBest(stageIdStr, S.SIM_VER);
  const isBest = M.setBest(stageIdStr, S.SIM_VER, sim.score);
  const th = medalTh(), md = M.medalOf(sim.score, th), prevMd = M.medalOf(prevBest, th);
  const next = builtinIdx >= 0 && builtinIdx < STAGES.length - 1 ? builtinIdx + 1 : -1;
  card(`<h2>${sim.overReason === 'time' ? T('時間切れ', 'Time up') : T('手持ちが尽きました', 'Out of coins')}${builtinIdx >= 0 ? ` <span class="dim" style="font-size:14px">${stName(builtinIdx)}</span>` : ''}</h2>
    <div class="big"><span id="scoreNum">0</span> <span style="font-size:18px">${T('枚分 獲得', 'coins won')}</span></div>
    <div class="resLine">${th ? M.medalHtml(md, 'lg') : ''}${isBest && prevBest !== null ? `<span class="newBest">${T('自己ベスト更新！', 'New best!')}</span>` : `<span class="dim">${T('ベスト', 'Best')} ${Math.max(prevBest ?? 0, sim.score)}</span>`}${md > prevMd ? `<span class="newBest">${T(`${['', '銅', '銀', '金'][md]}メダル獲得`, `${['', 'Bronze', 'Silver', 'Gold'][md]} medal!`)}</span>` : ''}</div>
    ${th && md < 3 ? `<p class="dim">${T(`次の${['銅', '銀', '金'][md]}メダルまで あと ${th[md] - sim.score}`, `${th[md] - sim.score} more for ${['bronze', 'silver', 'gold'][md]}`)}</p>` : ''}
    <p class="dim">${breakdown()}<br>${T(`投入 ${sim.dropped} 枚 ／ 残り手持ち ${sim.hand} 枚`, `Dropped ${sim.dropped} / ${sim.hand} left in hand`)}</p>
    ${author ? `<p>${sim.score > author.score ? `<span class="ok">${T(`作者記録 ${author.score} 枚分を超えました！`, `You beat the author's ${author.score}!`)}</span>` : sim.score === author.score ? T(`作者記録 ${author.score} 枚分と同じ`, `Tied with the author's ${author.score}`) : T(`作者記録 ${author.score} 枚分まで、あと ${author.score - sim.score} 枚分`, `${author.score - sim.score} short of the author's ${author.score}`)}</p>` : ''}
    <div><button class="main" id="bAgain">${T('もう一度', 'Again')}</button>${next >= 0 ? `<button id="bNext">${T('次のステージ', 'Next stage')}</button>` : ''}${builtinIdx >= 0 ? `<button id="bSel">${T('ステージ選択', 'Stages')}</button>` : ''}</div>
    <div id="rkForm"></div>
    <details class="share"><summary>${T('このプレイを共有する', 'Share this play')}</summary>
      <p class="dim">${T('この URL を開くと、だれでも同じ結果を再生できます。', 'Anyone opening this URL can replay the exact same result.')}</p>
      ${shareBlock(url, text)}
      <button id="bEdit">${T('このステージを元に作る', 'Remix this stage')}</button>
    </details>
    <p class="dim">${T('照合コード', 'Check code')} ${h}</p>
    ${relatedHtml()}`, () => {
      wireShare(url, text);
      $('bAgain').onclick = () => newSim();
      $('bEdit').onclick = () => go(`e=${stageCode}`);
      if ($('bNext')) $('bNext').onclick = () => go(`p=${next}`);
      if ($('bSel')) $('bSel').onclick = showSelect;
      M.rankPing().then(ok => { if (ok && sim.score > 0) rankForm(h); });
      countUp(sim.score, () => { if (author && sim.score > author.score) { FX.say('YOU WIN!', 'big', 1500); FX.shower(160, 'gold'); sfx.fanfare(); } });
    });
}

// 関連商品（投扇興・ブログと同じ Amazon アソシエイト sin1n24-22。内容に合わせて手で選んだ3件。ランダム選出はしない）
const RELATED = [
  ['B0CGD5KQBR', '61DAJrt4+OL', 'コイン落としゲーム（卓上プッシャー）', 'Tabletop coin pusher toy'],
  ['B0HB4LLNJL', '7187nJUuqRL', 'Mould King コインプッシャー 組み立てセット', 'Mould King coin pusher building kit'],
  ['4862464947', '81p5863M--L', 'ゲームを動かす数学・物理 R', 'Math & physics that move games (JP book)'],
];
function relatedHtml() {
  return `<section class="related"><h3>${T('関連商品', 'RELATED')}</h3><ul>${RELATED.map(([a, img, ja, en]) =>
    `<li><a href="https://www.amazon.co.jp/dp/${a}/?tag=sin1n24-22" target="_blank" rel="noopener noreferrer sponsored"><img src="https://m.media-amazon.com/images/I/${img}._AC_UL320_.jpg" alt="" loading="lazy" decoding="async"><span>${T(ja, en)}</span></a></li>`).join('')}</ul>
    <p>${T("Amazonアソシエイトとして、sin1's studioは適格販売により収入を得ています。", "As an Amazon Associate, sin1's studio earns from qualifying purchases.")}</p></section>`;
}

// エディタから試しに遊んだ結果：このプレイを作者記録としてステージと一緒に公開する
function finishAuthor(url, h) {
  const aurl = url + '&a=1';
  const text = T(`フィジカルプッシャーのステージを作りました。作者記録 ${sim.score} 枚分、超えられる？`, `I made a PHYSICAL PUSHER stage. My record is ${sim.score}. Can you beat it?`);
  card(`<h2>${T('作者記録', "Author's record")}</h2>
    <div class="big"><span id="scoreNum">0</span> <span style="font-size:18px">${T('枚分', 'coins')}</span></div>
    <p class="dim">${breakdown()}<br>${T(`投入 ${sim.dropped} 枚`, `Dropped ${sim.dropped}`)}</p>
    <p>${T('この URL がステージの公開用です。開いた人は作者記録に挑戦したり、あなたのプレイを再生して見たりできます。', 'This URL publishes your stage. People who open it can try to beat your record or watch your play.')}</p>
    ${shareBlock(aurl, text)}
    <div><button id="bAgain">${T('記録を取り直す', 'Record again')}</button><button class="main" id="bEdit">${T('エディタに戻る', 'Back to editor')}</button></div>
    <p class="dim">${T('照合コード', 'Check code')} ${h}</p>`, () => {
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
  card(`<h2>${T('再生が終わりました', 'Replay finished')}</h2>
    <div class="big"><span id="scoreNum">0</span> <span style="font-size:18px">${T('枚分 獲得', 'coins won')}</span></div>
    <p class="dim">${breakdown()}<br>${T(`投入 ${sim.dropped} 枚`, `Dropped ${sim.dropped}`)}</p>
    <p>${rp.hash ? (ok ? `<span class="ok">${T('✓ 共有した人と同じ結果になりました', '✓ Same result as the original play')}</span>` : `<span class="ng">${T('✗ 共有した人と結果が違います', '✗ The result differs from the original play')}</span>`) : ''}</p>
    <button class="main" id="bPlay">${author ? T('作者記録に挑戦する', 'Beat the author') : T('このステージで遊ぶ', 'Play this stage')}</button><button id="bAgain">${T('もう一度再生', 'Replay again')}</button>
    <p class="dim">${T('照合コード', 'Check code')} ${h}（${T('共有元', 'original')} ${rp.hash || T('なし', 'none')}）</p>`, () => {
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
M.rankPing();
load();
requestAnimationFrame(frame);

// 検証用（?debug）
if (DEBUG) window.__pp = { FX,  S, G, get sim() { return sim; }, get state() { return state; }, get inputs() { return inputs; }, setPending: x => pending = x, snapCache, disp, sfx, setSmooth: v => smoothOn = v, keyMeshZ: () => keyMeshes[0].position.z, camBase, editor };
