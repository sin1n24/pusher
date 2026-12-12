// フィジカルプッシャー 決定性検証の試作（描画と操作）
import * as THREE from 'three';
import R from '../vendor/rapier-det-0.21.0.mjs';
import * as S from './sim.js?v=1';

// Node（Windows PC）で計算した基準の指紋：testScript(0) を 1800 刻み、300 刻みごと
const REF = { marks: ['468e2e76', '796e186b', '4d4dfed7', '30eb9f74', '711e3325', '93344788'], won: 8 };
const C = S.CFG;
const $ = id => document.getElementById(id);

// ---- 描画 ----
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x15171a);
const camera = new THREE.PerspectiveCamera(45, 1, 1, 500);
scene.add(new THREE.HemisphereLight(0xffffff, 0x333333, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(10, 40, 20);
scene.add(sun);

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  const portrait = h > w;
  camera.position.set(0, portrait ? 52 : 34, portrait ? 52 : 36);
  camera.lookAt(0, 0, -7);
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const F = C.field, P = C.pusher;
const box = (w, h, d, color, x, y, z, opacity = 1) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({ color, transparent: opacity < 1, opacity }));
  m.position.set(x, y, z);
  scene.add(m);
  return m;
};
const fieldLen = F.front - F.back;
box(F.hx * 2, 2, fieldLen, 0x3a3f46, 0, -1, (F.front + F.back) / 2);
box(1, F.wallH, fieldLen, 0x8fa3b8, -F.hx - 0.5, F.wallH / 2, (F.front + F.back) / 2, 0.18);
box(1, F.wallH, fieldLen, 0x8fa3b8, F.hx + 0.5, F.wallH / 2, (F.front + F.back) / 2, 0.18);
const wb = P.hy * 2 + 0.05, wl = C.wallFrontZ - F.back;
box(F.hx * 2, F.wallH - wb, wl, 0x555b63, 0, wb + (F.wallH - wb) / 2, F.back + wl / 2);
const pusherMesh = box(P.hx * 2, P.hy * 2, P.hz * 2, 0x9aa0a8, 0, P.hy, 0);
box(F.hx * 2, 0.2, 0.3, 0xd9b44a, 0, 0.1, F.front - 0.15);   // 手前の縁

const MAXC = 600;
const coinMesh = new THREE.InstancedMesh(
  new THREE.CylinderGeometry(C.coinR, C.coinR, C.coinHH * 2, 24),
  new THREE.MeshStandardMaterial({ color: 0xd9b44a, metalness: 0.6, roughness: 0.35 }), MAXC);
coinMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
scene.add(coinMesh);
const ghost = new THREE.Mesh(new THREE.CylinderGeometry(C.coinR, C.coinR, C.coinHH * 2, 24),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }));
ghost.position.set(0, C.dropY, C.dropZ);
scene.add(ghost);

const m4 = new THREE.Matrix4(), qv = new THREE.Quaternion(), pv = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
function draw(sim) {
  let n = 0;
  for (const c of sim.coins) {
    if (!c.alive || n >= MAXC) continue;
    const p = c.body.translation(), q = c.body.rotation();
    m4.compose(pv.set(p.x, p.y, p.z), qv.set(q.x, q.y, q.z, q.w), one);
    coinMesh.setMatrixAt(n++, m4);
  }
  coinMesh.count = n;
  coinMesh.instanceMatrix.needsUpdate = true;
  pusherMesh.position.z = sim.pusher.translation().z;
  renderer.render(scene, camera);
}

// ---- 状態 ----
let sim = null, mode = 'live', inputs = [], pending = null, aimXi = 32, busy = true;
let replayIn = [], replayEnd = 0, replayHash = '', replayK = 0;
let stepMs = 0;

function parseHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.get('r')) return null;
  return { inputs: S.decodeInputs(h.get('r')), end: +h.get('e'), hash: h.get('h') || '' };
}

function start() {
  busy = true;
  $('msg').textContent = '準備中…（初期の山を積んでいます）';
  setTimeout(() => {
    if (sim) sim.world.free();
    sim = S.createSim(R, 1);
    inputs = []; pending = null;
    const rp = parseHash();
    if (rp) { mode = 'replay'; replayIn = rp.inputs; replayEnd = rp.end; replayHash = rp.hash; replayK = 0; }
    else mode = 'live';
    $('msg').textContent = mode === 'replay' ? '共有された手順を再生中' : '';
    busy = false;
  }, 30);
}

// ---- 操作：押して狙い、離して落とす ----
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
const dropPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -C.dropZ);
function aim(e) {
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = new THREE.Vector3();
  if (!ray.ray.intersectPlane(dropPlane, hit)) return;
  const t = (hit.x - C.dropXMin) / (C.dropXMax - C.dropXMin);
  aimXi = Math.max(0, Math.min(C.xSteps - 1, Math.round(t * (C.xSteps - 1))));
  ghost.position.x = S.dropX(aimXi);
}
renderer.domElement.addEventListener('pointerdown', e => aim(e));
renderer.domElement.addEventListener('pointermove', e => aim(e));
renderer.domElement.addEventListener('pointerup', e => {
  aim(e);
  if (!busy && mode === 'live') pending = aimXi;
});

// ---- 物理の進行（固定刻み・1コマ最大3刻み） ----
let acc = 0, last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (!sim || busy) { if (sim) draw(sim); return; }
  acc += dt;
  let n = 0;
  while (acc >= 1 / C.hz && n < 3) {
    acc -= 1 / C.hz; n++;
    const t = sim.tick - sim.startTick;
    if (mode === 'live' && pending !== null) {
      if (S.drop(sim, pending)) inputs.push([t, pending]);
      pending = null;
    }
    if (mode === 'replay') {
      while (replayK < replayIn.length && replayIn[replayK][0] === t) { S.drop(sim, replayIn[replayK][1]); replayK++; }
      if (t >= replayEnd) { finishReplay(); return; }
    }
    const t0 = performance.now();
    S.step(sim);
    stepMs = stepMs * 0.95 + (performance.now() - t0) * 0.05;
  }
  if (n === 3) acc = 0;   // 遅い端末では物理を遅らせる（刻みは飛ばさないので結果は同じ）
  $('hand').textContent = sim.hand;
  $('won').textContent = sim.won;
  $('info').textContent = `${((sim.tick - sim.startTick) / C.hz).toFixed(1)}秒  物理 ${stepMs.toFixed(1)}ms/刻み`;
  draw(sim);
}
requestAnimationFrame(frame);

function finishReplay() {
  busy = true;
  const h = S.hashSim(sim);
  const ok = replayHash && h === replayHash;
  showPanel(`共有された手順の再生が終わりました\n\n獲得 ${sim.won} 枚 / 手持ち ${sim.hand} 枚\nこの端末の指紋  ${h}\n共有元の指紋    ${replayHash || '(なし)'}\n\n` +
    (replayHash ? (ok ? '<span class="ok">✓ 一致：共有元と同じ結果になりました</span>' : '<span class="ng">✗ 不一致：結果がずれました</span>') : ''));
}

// ---- 共有 ----
$('bShare').onclick = () => {
  if (!sim || mode !== 'live') return;
  const end = sim.tick - sim.startTick;
  const code = S.encodeInputs(inputs);
  const h = S.hashSim(sim);
  const url = `${location.origin}${location.pathname}#r=${code}&e=${end}&h=${h}`;
  showPanel(`この時点までの手順（${inputs.length}枚・${(end / C.hz).toFixed(1)}秒）\n獲得 ${sim.won} 枚 / 指紋 ${h}\n\n${url}\n\nURL の長さ ${url.length} 文字（手順部分 ${code.length} 文字）\n別の端末で開くと同じ結果になるかが分かります。\n\n<button id="bCopy">URL をコピー</button>`);
  $('bCopy').onclick = () => navigator.clipboard?.writeText(url).then(() => $('bCopy').textContent = 'コピーしました');
};

$('bReset').onclick = () => { history.replaceState(null, '', location.pathname); $('panel').classList.remove('on'); start(); };

function showPanel(html) {
  const p = $('panel');
  p.innerHTML = html + '\n\n<button id="bClose">閉じる</button>';
  p.classList.add('on');
  $('bClose').onclick = () => p.classList.remove('on');
}

// ---- 端末間チェック：決まった手順を描画なしで再生し、基準の指紋と比べる ----
$('bVerify').onclick = () => {
  if (busy) return;
  busy = true;
  const env = navigator.userAgent.replace(/\s+/g, ' ');
  showPanel('端末間チェック中…（30秒分の物理を計算します）');
  setTimeout(() => {
    const t0 = performance.now();
    const v = S.createSim(R, 1);
    const script = S.testScript(0), END = 1800, marks = [];
    let k = 0, t = 0;
    const chunk = () => {
      const lim = Math.min(END, t + 60);
      for (; t < lim; t++) {
        while (k < script.length && script[k][0] === t) { S.drop(v, script[k][1]); k++; }
        S.step(v);
        if ((t + 1) % 300 === 0) marks.push(S.hashSim(v));
      }
      $('panel').firstChild.textContent = `端末間チェック中… ${Math.round(t / END * 100)}%`;
      if (t < END) { setTimeout(chunk, 0); return; }
      const sec = (performance.now() - t0) / 1000;
      const lines = marks.map((m, i) => `${((i + 1) * 5).toString().padStart(2)}秒  ${m}  ${m === REF.marks[i] ? '<span class="ok">✓</span>' : '<span class="ng">✗ 基準 ' + REF.marks[i] + '</span>'}`);
      const allOk = marks.every((m, i) => m === REF.marks[i]);
      v.world.free();
      busy = false;
      showPanel(`端末間チェック（物理版 ${S.PHYS_VER} / Rapier ${R.version()}）\n\n${lines.join('\n')}\n\n` +
        (allOk ? '<span class="ok">✓ 基準（Windows PC）と完全に一致</span>' : '<span class="ng">✗ 基準と一致しません</span>') +
        `\n\n獲得 ${v.won} 枚（基準 ${REF.won} 枚）\n計算時間 ${sec.toFixed(1)} 秒（${(sec * 1000 / (END + C.settleTicks)).toFixed(1)} ms/刻み）\n\n${env}`);
    };
    chunk();
  }, 50);
};

await R.init();
addEventListener('hashchange', start);
start();
