// フィジカルプッシャー 見た目（形・質感・光・筐体）。描画だけで、物理には一切触れない
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// 画質：影などを使うか。スマホ（指で操作する端末）は軽い方から始める。?hi / ?lo で上書き
export function pickQuality() {
  const q = new URLSearchParams(location.search);
  if (q.has('hi')) return 'hi';
  if (q.has('lo')) return 'lo';
  const saved = localStorage.getItem('pp_quality');
  if (saved) return saved;
  return matchMedia('(pointer: coarse)').matches ? 'lo' : 'hi';
}

function canvasTex(w, h, draw, srgb = true) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ---- コイン：縁が少し盛り上がり、面に浅い刻印。物理の大きさ（半径・厚み）はそのまま ----
export function coinGeometry(R, HH) {
  // 側面と縁（回転体）。断面を外周から内へ
  const rim = 0.16, dip = 0.035;
  const prof = [
    [R - rim - 0.04, HH - dip], [R - rim, HH - 0.004], [R - 0.05, HH], [R, HH - 0.04],
    [R, -HH + 0.04], [R - 0.05, -HH], [R - rim, -HH + 0.004], [R - rim - 0.04, -HH + dip],
  ].map(([x, y]) => new THREE.Vector2(x, y)).reverse();
  const side = new THREE.LatheGeometry(prof, 32);
  // 縁は刻印の絵を拾わないよう、絵の隅（無地）を指す
  const uv = side.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.01, 0.01);
  // 面（上と下）。絵の中央が刻印
  const face = (y, flip) => {
    const g = new THREE.CircleGeometry(R - rim - 0.04, 32);
    g.rotateX(flip ? Math.PI / 2 : -Math.PI / 2);
    g.translate(0, y, 0);
    return g;
  };
  const g = mergeGeometries([side.toNonIndexed(), face(HH - dip, false).toNonIndexed(), face(-HH + dip, true).toNonIndexed()]);
  g.computeBoundingSphere();
  return g;
}

// 刻印：sin1's studio の S の筆跡（assets/coin_mark.png）。凹凸だけで色は付けない。外周に細い輪
export function coinBump() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  const paint = img => {
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#707070'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#9a9a9a'; g.lineWidth = 9;
    g.beginPath(); g.arc(128, 128, 112, 0, Math.PI * 2); g.stroke();
    if (img) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.42; g.drawImage(img, 0, 0, 256, 256); g.globalAlpha = 1; }
  };
  paint(null);
  const t = new THREE.CanvasTexture(cv);
  const img = new Image();
  img.onload = () => { paint(img); t.needsUpdate = true; };
  img.src = 'assets/coin_mark.png';
  return t;
}

// 画像（SVG など）を読み込んで絵として使う。読み込めたら描き直す
function imageTex(src, w, h, draw) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  draw(g, w, h, null);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const img = new Image();
  img.onload = () => { draw(g, w, h, img); t.needsUpdate = true; };
  img.src = src;
  return t;
}

// ---- 鍵：角の丸い直方体（キーボードのキーのように） ----
const keyGeoCache = new Map();
export function keyGeometry(w, h, d) {
  const k = `${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}`;
  if (!keyGeoCache.has(k)) keyGeoCache.set(k, new RoundedBoxGeometry(w, h, d, 2, Math.min(0.28, w / 4)));
  return keyGeoCache.get(k);
}
export const keyMaterials = [
  () => new THREE.MeshStandardMaterial({ color: 0xe9e5dc, roughness: 0.45, metalness: 0.0 }),
  () => new THREE.MeshStandardMaterial({ color: 0xc9cdd3, roughness: 0.45, metalness: 0.0 }),
];
// 文字の板（ボーナス穴の倍率など）
const textCache = new Map();
export function textTex(t) {
  if (textCache.has(t)) return textCache.get(t);
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const g = c.getContext('2d');
  g.font = '900 46px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 8; g.strokeStyle = '#3a0810'; g.strokeText(t, 64, 34);
  g.fillStyle = '#ffd86a'; g.fillText(t, 64, 34);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  textCache.set(t, tex); return tex;
}
// 回転盤：放射の縞で回っているのが見える
let discTex = null;
export function discMaterial() {
  if (!discTex) {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#6b1424'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 12; i++) {
      g.fillStyle = i % 2 ? '#8e1f33' : '#c9a043';
      g.beginPath(); g.moveTo(128, 128); g.arc(128, 128, 128, i * Math.PI / 6, (i + 1) * Math.PI / 6); g.closePath(); g.fill();
    }
    g.fillStyle = '#f0d070'; g.beginPath(); g.arc(128, 128, 18, 0, Math.PI * 2); g.fill();
    discTex = new THREE.CanvasTexture(c); discTex.colorSpace = THREE.SRGBColorSpace;
  }
  const top = new THREE.MeshStandardMaterial({ map: discTex, roughness: 0.4, metalness: 0.35 });
  const side = new THREE.MeshStandardMaterial({ color: 0xc9a043, metalness: 0.8, roughness: 0.3 });
  return [side, top, side];
}
export const partMaterial = () => new THREE.MeshStandardMaterial({ color: 0x8aa3b8, roughness: 0.32, metalness: 0.65 });

// ---- 場と筐体 ----
export function buildCabinet(scene, F, C, P, INSET, quality) {
  const grp = new THREE.Group();
  scene.add(grp);
  const add = (geo, mat, x, y, z, shadow = true) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
    m.receiveShadow = shadow; grp.add(m); return m;
  };
  const len = F.front - F.back, mid = (F.front + F.back) / 2;

  // 床：細かな筋の入った暗い金属
  const floorMap = canvasTex(256, 256, (g, w) => {
    g.fillStyle = '#3b4048'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 1400; i++) {
      const y = Math.random() * w, a = 0.004 + Math.random() * 0.012;
      g.fillStyle = Math.random() < 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
      g.fillRect(0, y, w, 1);
    }
  });
  floorMap.wrapS = floorMap.wrapT = THREE.RepeatWrapping;
  floorMap.repeat.set(1, 1.5);
  add(new THREE.BoxGeometry(F.hx * 2, 2, len), new THREE.MeshStandardMaterial({ map: floorMap, roughness: 0.55, metalness: 0.45 }), 0, -1 - INSET, mid);

  // 横の壁：透明のアクリル。上に細い縁
  const acryl = new THREE.MeshStandardMaterial({ color: 0xbfd6ea, transparent: true, opacity: 0.12, roughness: 0.05, metalness: 0, depthWrite: false });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xdfe6ee, roughness: 0.25, metalness: 0.8 });
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(1, F.wallH, len), acryl, s * (F.hx + 0.5 + INSET), F.wallH / 2, mid, false);
    add(new THREE.BoxGeometry(1.1, 0.25, len), railMat, s * (F.hx + 0.5 + INSET), F.wallH, mid, false);
  }
  // 筐体の色：深い紺。縁取りは金、柱はクローム
  const body = new THREE.MeshStandardMaterial({ color: 0x5a0f1c, roughness: 0.42, metalness: 0.35 });   // カジノの深紅
  const dark = new THREE.MeshStandardMaterial({ color: 0x101318, roughness: 0.7, metalness: 0.2 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd9b44a, roughness: 0.3, metalness: 0.9 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe6ebf0, roughness: 0.28, metalness: 0.85 });
  const rbox = (w, h, d, r = 0.4) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2));

  // 奥の壁（鍵の上）：筐体の色に、金の線を1本
  const wb = P.hy * 2 + 0.05, wl = C.wallFrontZ - F.back;
  add(new THREE.BoxGeometry(F.hx * 2, F.wallH - wb, wl), body, 0, wb + (F.wallH - wb) / 2, F.back + wl / 2);
  add(new THREE.BoxGeometry(F.hx * 2, 0.18, 0.1), gold, 0, wb + 1.2, C.wallFrontZ + 0.05, false);

  // 左右の側板：角を丸め、上に金の縁と灯りの列、内側に鍵盤模様
  const sideW = 4, x0 = F.hx + 1 + INSET, top = F.wallH + 1.2, bottom = -5;
  const stripe = canvasTex(512, 64, (g, w, h) => {
    g.fillStyle = '#5a0f1c'; g.fillRect(0, 0, w, h);
    const ws = [3, 5, 2, 4, 3, 6, 2, 4, 3, 5]; const sum = ws.reduce((a, b) => a + b);
    let x = 0;
    ws.forEach((v, i) => { const ww = v / sum * w; g.fillStyle = i % 2 ? 'rgba(236,231,220,0.10)' : 'rgba(236,231,220,0.18)'; g.fillRect(x + 3, 14, ww - 6, h - 28); x += ww; });
  });
  const sideLamps = [];
  const lampGeo = new THREE.SphereGeometry(0.22, 12, 8);
  for (const sg of [-1, 1]) {
    const cx = sg * (x0 + sideW / 2);
    add(rbox(sideW, top - bottom, len + 4, 0.6), body, cx, (top + bottom) / 2, mid + 0.5);
    add(rbox(0.35, 0.3, len + 4.2, 0.12), gold, sg * (x0 + 0.15), top + 0.05, mid + 0.5, false);   // 内側の縁だけ金
    // 内側の面の鍵盤模様（アクリル越しに見える）
    const deco = add(new THREE.PlaneGeometry(len - 4, 3.2), new THREE.MeshStandardMaterial({ map: stripe, roughness: 0.5 }), sg * (x0 - 0.01), F.wallH * 0.62, mid, false);
    deco.rotation.y = -sg * Math.PI / 2;
    // 上の灯りの列（奥から手前へ流れる）
    for (let i = 0; i < 16; i++) {
      const m = add(lampGeo, new THREE.MeshStandardMaterial({ color: 0x5a4a1a, emissive: 0xffc95a, emissiveIntensity: 0.2, roughness: 0.3 }),
        cx + sg * 0.6, top + 0.15, F.back + 1.5 + i * (len - 2) / 15, false);
      sideLamps.push({ m, i, side: sg });
    }
    // 前の角のクロームの柱
    add(new THREE.CylinderGeometry(0.45, 0.45, top - bottom + 1.2, 20), chrome, sg * (x0 + 0.2), (top + bottom) / 2 + 0.3, F.front + 2.2, false);
  }

  // 看板：奥の壁の上に、ロゴを光らせた看板
  const mw = (x0 + sideW) * 2, mh = 7, md = 3;
  const my = top + mh / 2 - 0.6, mz = C.wallFrontZ - md / 2 - 0.5;
  add(rbox(mw, mh, md, 0.6), body, 0, my, mz);
  const logoTex = imageTex('assets/logo.svg', 1024, 400, (g, w, h, img) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, w * 0.6);
    gr.addColorStop(0, '#26303f'); gr.addColorStop(1, '#0d1015');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    if (img) { const ih = h * 0.86, iw = ih * 1200 / 520; g.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih); }
  });
  const signW = mw - 2.2, signH = signW * 400 / 1024;
  const sign = add(new THREE.PlaneGeometry(signW, Math.min(signH, mh - 1.4)), new THREE.MeshBasicMaterial({ map: logoTex, toneMapped: false }), 0, my, mz + md / 2 + 0.02, false);
  // 看板の縁を電球で一周（カジノの看板のように追いかけて点滅）
  const bulbs = [];
  const bulbGeo = new THREE.SphereGeometry(0.28, 12, 8);
  const bw = mw - 0.9, bh = mh - 0.9, per = 2 * (bw + bh), nb = 44;
  for (let i = 0; i < nb; i++) {
    let d = i / nb * per, x, y;
    if (d < bw) { x = -bw / 2 + d; y = bh / 2; }
    else if ((d -= bw) < bh) { x = bw / 2; y = bh / 2 - d; }
    else if ((d -= bh) < bw) { x = bw / 2 - d; y = -bh / 2; }
    else { d -= bw; x = -bw / 2; y = -bh / 2 + d; }
    const m = add(bulbGeo, new THREE.MeshStandardMaterial({ color: 0x6a5020, emissive: 0xffd88a, emissiveIntensity: 0.3, roughness: 0.3 }),
      x, my + y, mz + md / 2 + 0.15, false);
    bulbs.push(m);
  }
  add(rbox(mw + 0.3, 0.35, md + 0.3, 0.15), gold, 0, my - mh / 2, mz, false);
  add(rbox(mw + 0.3, 0.35, md + 0.3, 0.15), gold, 0, my + mh / 2, mz, false);

  // 前：払い出しの受け皿（クロームの縁）と、下の前板
  add(rbox(x0 * 2, 0.7, 1.0, 0.3), chrome, 0, -0.45, F.front + 0.55, false);
  add(new THREE.BoxGeometry(x0 * 2, 0.4, 4.5), dark, 0, -4.2, F.front + 2.6);
  add(rbox(x0 * 2 + 0.4, 2.6, 0.8, 0.35), body, 0, -3.3, F.front + 5.0);
  add(rbox(x0 * 2 + 0.6, 0.3, 1.0, 0.12), gold, 0, -1.9, F.front + 5.0, false);
  const front = add(rbox((x0 + sideW) * 2, 7, 3, 0.5), body, 0, -8.6, F.front + 3.8);
  // 台座
  add(new THREE.BoxGeometry((x0 + sideW) * 2 + 2, 1, len + 12), dark, 0, bottom - 0.5, mid + 3);

  // 前の縁の光（獲得で光る）。小さな灯りを並べる
  const lamps = [];
  const fl = new THREE.BoxGeometry(0.9, 0.18, 0.3);
  for (let i = 0; i < 24; i++) {
    const m = add(fl, new THREE.MeshStandardMaterial({ color: 0x7a6420, emissive: 0xffc95a, emissiveIntensity: 0.15, roughness: 0.4 }),
      -F.hx + (i + 0.5) * (F.hx * 2 / 24), 0.09, F.front - 0.15, false);
    lamps.push(m);
  }
  return { grp, lamps, sideLamps, sign, bulbs };
}

// 灯りの動き：ふだんは側板の灯りがゆっくり手前へ流れる。獲得すると前の灯りが中央から外へ波打ち、側板も明るくなる
export function animateCabinet(cab, now, flash) {
  const n = cab.lamps.length;
  cab.lamps.forEach((m, i) => {
    const d = Math.abs(i - (n - 1) / 2);
    m.material.emissiveIntensity = 0.15 + flash * (0.55 + 0.45 * Math.sin(now / 70 - d * 0.7));
  });
  // 看板の電球：3つおきに点く列が回る。獲得で全部が強く瞬く
  const nb = cab.bulbs.length, step = Math.floor(now / 110);
  cab.bulbs.forEach((m, i) => {
    const on = (i + step) % 3 === 0;
    m.material.emissiveIntensity = (on ? 1.3 : 0.25) + flash * (0.8 + 0.6 * Math.sin(now / 50 + i));
  });
  const t = now / 180;
  for (const { m, i } of cab.sideLamps) {
    const k = ((i - t) % 5 + 5) % 5;            // 5個おきに1つ明るい点が手前へ流れる
    m.material.emissiveIntensity = 0.12 + (k < 1 ? 0.9 * (1 - k) : 0) + flash * 0.6;
  }
}

// ---- 光と影・色の仕上げ ----
export function setupLighting(renderer, scene, sun, F, quality) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  scene.background = canvasTex(512, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#1d0a10'); gr.addColorStop(0.55, '#120709'); gr.addColorStop(1, '#070405');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    // 遠くの台の灯り（ぼけた丸）。乱数は固定で毎回同じ絵
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const cols = ['255,200,90', '255,90,90', '255,150,60', '120,180,255', '255,230,160'];
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 70; i++) {
      const x = rnd() * w, y = h * (0.08 + rnd() * 0.5), r = 6 + rnd() * 26, c = cols[Math.floor(rnd() * cols.length)];
      const b = g.createRadialGradient(x, y, 0, x, y, r);
      b.addColorStop(0, `rgba(${c},${0.10 + rnd() * 0.16})`); b.addColorStop(0.6, `rgba(${c},0.05)`); b.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = b; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    g.globalCompositeOperation = 'source-over';
  });
  if (quality === 'hi') {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const c = sun.shadow.camera;
    c.left = -F.hx - 4; c.right = F.hx + 4; c.top = 26; c.bottom = -26; c.near = 10; c.far = 90;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
    sun.target.position.set(0, 0, -10); scene.add(sun.target);
  }
}
