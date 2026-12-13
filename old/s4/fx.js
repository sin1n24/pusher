// フィジカルプッシャー 演出（火花・受け皿に落ちるコイン・連続獲得・大量獲得・看板の文字）
// すべて描画と音だけ。物理の世界には何も足さないので、結果（記録の再現）には影響しない。
import * as THREE from 'three';

export function createFX({ scene, camera, coinGeo, F, C, sfx, SHADOW }) {
  // ---- 火花（点の集まり。加算合成で光って見える） ----
  const N = 900;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), base = new Float32Array(N * 3);
  const vel = new Float32Array(N * 3), life = new Float32Array(N), max = new Float32Array(N);
  for (let i = 0; i < N; i++) pos[i * 3 + 1] = -999;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  const dot = document.createElement('canvas'); dot.width = dot.height = 64;
  { const g = dot.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 1.5, map: new THREE.CanvasTexture(dot), vertexColors: true, transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  }));
  pts.frustumCulled = false;
  scene.add(pts);
  let next = 0;
  const tmpC = new THREE.Color();
  // mode: 'gold' | 'silver' | 'rainbow' | 'white' | 色(数値)
  function sparks(x, y, z, n, mode = 'gold', speed = 12, up = 8, lifeS = 0.7) {
    for (let k = 0; k < n; k++) {
      const i = next; next = (next + 1) % N;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      const a = Math.random() * Math.PI * 2, r = Math.random() * speed;
      vel[i * 3] = Math.cos(a) * r; vel[i * 3 + 1] = up * (0.4 + Math.random()); vel[i * 3 + 2] = Math.sin(a) * r;
      if (mode === 'gold') tmpC.setHSL(0.11 + Math.random() * 0.03, 0.9, 0.55 + Math.random() * 0.2);
      else if (mode === 'silver') tmpC.setHSL(0.6, 0.15, 0.75 + Math.random() * 0.2);
      else if (mode === 'rainbow') tmpC.setHSL(Math.random(), 0.9, 0.6);
      else if (mode === 'white') tmpC.setRGB(1, 1, 1);
      else tmpC.set(mode);
      base[i * 3] = tmpC.r; base[i * 3 + 1] = tmpC.g; base[i * 3 + 2] = tmpC.b;
      life[i] = max[i] = lifeS * (0.6 + Math.random() * 0.6);
    }
  }
  // 上から降るコインの雨（光の粒）
  function shower(n, mode = 'gold') {
    for (let k = 0; k < n; k++) {
      const i = next; next = (next + 1) % N;
      pos[i * 3] = (Math.random() - 0.5) * F.hx * 2.2; pos[i * 3 + 1] = 14 + Math.random() * 10; pos[i * 3 + 2] = F.back + Math.random() * (F.front - F.back);
      vel[i * 3] = 0; vel[i * 3 + 1] = -6 - Math.random() * 6; vel[i * 3 + 2] = 0;
      if (mode === 'rainbow') tmpC.setHSL(Math.random(), 0.9, 0.62); else tmpC.setHSL(0.11 + Math.random() * 0.03, 0.9, 0.6);
      base[i * 3] = tmpC.r; base[i * 3 + 1] = tmpC.g; base[i * 3 + 2] = tmpC.b;
      life[i] = max[i] = 1.6 + Math.random() * 0.8;
    }
  }

  // ---- 受け皿に落ちていくコイン（見た目だけ。物理とは別の簡単な放物線） ----
  const TRAY_N = 90;
  const trayMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.75, roughness: 0.3 });
  const tray = new THREE.InstancedMesh(coinGeo, trayMat, TRAY_N);
  tray.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  tray.setColorAt(0, new THREE.Color()); tray.count = 0;
  tray.castShadow = tray.receiveShadow = SHADOW;
  scene.add(tray);
  const tc = [];   // { p, v, q, spin, rest, color }
  const trayFloor = -4.0 + C.coinHH, trayZ0 = F.front + 0.9, trayZ1 = F.front + 4.2;
  const heap = new Array(12).fill(0);
  const GOLD = new THREE.Color(0xd9b44a), SILVER = new THREE.Color(0xd7dde4);
  function trayCoin(x, kind) {
    if (tc.length >= TRAY_N) { const o = tc.shift(); const b = Math.min(11, Math.max(0, Math.floor((o.p.x + F.hx) / (F.hx * 2) * 12))); heap[b] = Math.max(0, heap[b] - 1); }
    tc.push({
      p: new THREE.Vector3(x, 0.3, F.front + 0.1), v: new THREE.Vector3((Math.random() - 0.5) * 4, 1 + Math.random() * 2, 6 + Math.random() * 6),
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 3, Math.random() * 3, 0)),
      spin: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 14),
      rest: false, color: kind === 't' ? SILVER : kind === 'r' ? new THREE.Color().setHSL(Math.random(), 0.8, 0.6) : GOLD,
    });
  }
  const m4 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), dq = new THREE.Quaternion(), eu = new THREE.Euler();
  function updateTray(dt) {
    tc.forEach((c, i) => {
      if (!c.rest) {
        c.v.y -= 700 * dt;
        c.p.addScaledVector(c.v, dt);
        dq.setFromEuler(eu.set(c.spin.x * dt, c.spin.y * dt, c.spin.z * dt)); c.q.multiply(dq);
        if (c.p.z > trayZ1) { c.p.z = trayZ1; c.v.z *= -0.3; }
        const b = Math.min(11, Math.max(0, Math.floor((c.p.x + F.hx) / (F.hx * 2) * 12)));
        const fl = trayFloor + Math.min(5, heap[b]) * C.coinHH * 1.6;
        if (c.p.y <= fl && c.p.z >= trayZ0 - 0.5) {
          if (Math.abs(c.v.y) > 120) { c.v.y *= -0.25; c.v.x *= 0.5; c.v.z *= 0.4; c.p.y = fl; sfx.trayClink(Math.min(1, -c.v.y / 60)); }
          else {
            c.p.y = fl; c.rest = true; heap[b]++;
            // 平らに寝かせる（少し傾けて山らしく）
            c.q.setFromEuler(eu.set((Math.random() - 0.5) * 0.3, Math.random() * 6.28, (Math.random() - 0.5) * 0.3));
          }
        }
      }
      m4.compose(c.p, c.q, one);
      tray.setMatrixAt(i, m4); tray.setColorAt(i, c.color);
    });
    tray.count = tc.length;
    tray.instanceMatrix.needsUpdate = true;
    if (tray.instanceColor) tray.instanceColor.needsUpdate = true;
  }

  // ---- 画面の文字（看板のように大きく） ----
  const banner = document.createElement('div');
  banner.id = 'banner';
  document.body.append(banner);
  let bannerTimer = 0;
  function say(text, cls = '', ms = 900) {
    banner.className = ''; void banner.offsetWidth;      // アニメーションをやり直す
    banner.textContent = text; banner.className = 'on ' + cls;
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => banner.className = '', ms);
  }
  const countEl = document.createElement('div');
  countEl.id = 'countdown';
  document.body.append(countEl);
  function count(n) { countEl.className = ''; void countEl.offsetWidth; countEl.textContent = n; countEl.className = 'on'; }
  const comboEl = document.createElement('div');
  comboEl.id = 'combo';
  document.body.append(comboEl);

  // ---- 獲得への反応：連続獲得・大量獲得・虹 ----
  let combo = 0, lastWin = -1e9, recent = [], bigUntil = 0, slowUntil = 0;
  const flash = document.createElement('div'); flash.id = 'flash'; document.body.append(flash);
  function screenFlash(cls) { flash.className = ''; void flash.offsetWidth; flash.className = 'on ' + cls; }

  function onWin(e, now, shake) {
    combo = now - lastWin < 900 ? combo + 1 : 1; lastWin = now;
    recent.push(now); recent = recent.filter(t => now - t < 1200);
    const edgeZ = F.front;
    if (e.kind === 'r') {
      sparks(e.x, 0.4, edgeZ, 120, 'rainbow', 22, 18, 1.4);
      shower(260, 'rainbow');
      say('JACKPOT!', 'jackpot', 1800);
      bigUntil = now + 3000;   // 直後の BIG PUSH で上書きしない
      screenFlash('rainbow');
      sfx.jackpot();
      shake(2.0);
    } else {
      sparks(e.x, 0.4, edgeZ, e.kind === 't' ? 26 : 14, e.kind === 't' ? 'silver' : 'gold', 10, 9, 0.6);
    }
    trayCoin(e.x, e.kind);
    if (combo >= 3) {
      comboEl.textContent = `×${combo}`;
      comboEl.className = ''; void comboEl.offsetWidth; comboEl.className = 'on' + (combo >= 10 ? ' hot' : '');
    }
    // 1.2秒に6枚以上：大量獲得。少しの間ゆっくり見せる（実時間の進みを遅らせるだけで、刻みの計算は同じ）
    if (recent.length >= 6 && now > bigUntil && e.kind !== 'r') {
      bigUntil = now + 3000; slowUntil = now + 650;
      say('BIG PUSH!', 'big', 1300);
      shower(140, 'gold');
      sfx.fanfare();
      shake(1.4);
    }
  }

  // ---- 毎フレーム ----
  function update(dt, now) {
    for (let i = 0; i < N; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      if (life[i] <= 0) { pos[i * 3 + 1] = -999; col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0; continue; }
      vel[i * 3 + 1] -= 30 * dt;
      vel[i * 3] *= 0.98; vel[i * 3 + 2] *= 0.98;
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      const k = Math.min(1, life[i] / max[i] * 1.6);
      col[i * 3] = base[i * 3] * k; col[i * 3 + 1] = base[i * 3 + 1] * k; col[i * 3 + 2] = base[i * 3 + 2] * k;
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
    updateTray(dt);
    if (now - lastWin > 900 && combo) { combo = 0; }
  }

  return {
    sparks, shower, say, count, onWin, update, trayCoin, pts, life,
    get timeScale() { return performance.now() < slowUntil ? 0.4 : 1; },
    get combo() { return combo; },
    reset() {
      tc.length = 0; heap.fill(0); tray.count = 0; combo = 0; recent = []; slowUntil = 0;
      for (let i = 0; i < N; i++) { life[i] = 0; pos[i * 3 + 1] = -999; }
      banner.className = ''; comboEl.className = '';
    },
  };
}
