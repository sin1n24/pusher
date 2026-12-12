// フィジカルプッシャー ステージエディタ
// 部品を置いて数値を決める。値の範囲は core/stage.js の RANGES だけを使う（検査とずれない）。
// 試しに遊んで最後まで終えると、そのプレイを「作者記録」として公開できる（公開は遊ぶ画面の結果から）。
import * as THREE from 'three';

const DRAFT_KEY = 'pp_draft';
const HZ = 60;

// 表示名と単位。time 系（周期・ずらし）は秒で見せ、内部は刻み（1/60秒）
const L = {
  coins: ['はじめのコイン', '枚', 10], hand: ['手持ち', '枚', 1], time: ['制限時間', '秒', 5],
  w: ['幅', 'mm', 10], stroke: ['押し出し', 'mm', 5], period: ['周期', '秒', 0], phase: ['ずらし', '秒', 0],
  x: ['左右', 'mm', 5], z: ['前後', 'mm', 5], r: ['太さ（半径）', 'mm', 1], h: ['高さ', 'mm', 1], d: ['奥行き', 'mm', 5],
  v: ['価値', '枚分', 1], n: ['積む枚数', '枚', 1],
};
const PART_JA = { peg: 'ピン', block: 'ブロック', rainbow: '虹コイン', tower: 'コインタワー' };
const NEW_PART = {
  peg: { r: 12, h: 30 }, block: { w: 60, d: 20, h: 25 }, rainbow: { v: 10 }, tower: { n: 8, v: 2 },
};

export function createEditor(api) {
  const { G, S, STAGES, scene, camera, canvas, keyMeshes, buildStageMeshes, coinGeo, rainMat, go, paintRainbow } = api;
  const C = S.CFG, F = C.field, P = C.pusher;
  const RG = G.RANGES;
  let st = null, sel = -1, tool = null, drag = false, open = false;
  let hk = -1;   // いま触っている鍵（画面の鍵を光らせる）

  // ---- 元に戻す／やり直す：変更を始める直前の形を積む ----
  const undo = [], redo = [];
  function begin() {
    const j = JSON.stringify(st);
    if (undo[undo.length - 1] !== j) { undo.push(j); if (undo.length > 50) undo.shift(); }
    redo.length = 0;
  }
  function stepHistory(from, to) {
    if (!from.length) return;
    to.push(JSON.stringify(st));
    st = JSON.parse(from.pop()); sel = -1; tool = null;
    commit(true);
  }

  // ---- 3D の目印（虹・タワー・選択中の輪） ----
  const grp = new THREE.Group();
  scene.add(grp);
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xd7dde4, metalness: 0.6, roughness: 0.35 });
  const ringGeo = new THREE.RingGeometry(1, 1.15, 40);
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffd36a, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
  ring.rotation.x = -Math.PI / 2;
  // 部品を置ける範囲（ピン・ブロック用 / 虹・タワー用）
  const zoneMat = new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.08, depthWrite: false });
  const zone = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), zoneMat);
  zone.rotation.x = -Math.PI / 2;

  function keysLayout() {
    const ks = st.parts.find(p => p.type === 'keys').keys;
    let x0 = -F.hx;
    return ks.map(k => { const r = { x: x0 + k.w / 20, hw: k.w / 20 - 0.05, key: k }; x0 += k.w / 10; return r; });
  }

  // 鍵の上に重なる位置なら、鍵の上面に載せて見せる（実際は上から落ちて山や鍵の上に乗る）
  const baseY = p => (p.z / 10 < P.zBack + P.hz + C.coinR ? P.hy * 2 : 0) + C.coinHH;
  function rebuild3D() {
    buildStageMeshes(keysLayout(), st.parts);
    grp.clear();
    st.parts.forEach((p, i) => {
      if (p.type === 'rainbow') {
        const m = new THREE.Mesh(coinGeo, rainMat); m.position.set(p.x / 10, baseY(p), p.z / 10); grp.add(m);
      } else if (p.type === 'tower') {
        for (let j = 0; j < p.n; j++) { const m = new THREE.Mesh(coinGeo, silverMat); m.position.set(p.x / 10, baseY(p) + j * C.coinHH * 2, p.z / 10); grp.add(m); }
      }
    });
    const p = st.parts[sel];
    if (p && p.type !== 'keys') {
      const rad = p.type === 'block' ? Math.hypot(p.w, p.d) / 20 + 0.3 : p.type === 'peg' ? p.r / 10 + 0.4 : C.coinR + 0.4;
      ring.scale.set(rad, rad, 1); ring.position.set(p.x / 10, 0.03, p.z / 10); grp.add(ring);
    }
    const zt = tool || (p && p.type !== 'keys' ? p.type : null);
    if (zt) {
      const r = RG[zt];
      zone.scale.set((r.x[1] - r.x[0]) / 10, (r.z[1] - r.z[0]) / 10, 1);
      zone.position.set((r.x[0] + r.x[1]) / 20, 0.02, (r.z[0] + r.z[1]) / 20);
      grp.add(zone);
    }
  }

  // ---- 値の変更（いつも検査を通し、壊れた値は保存しない） ----
  const clamp = (v, [lo, hi]) => Math.max(lo, Math.min(hi, Math.round(v)));
  function commit(structural) {
    try { G.validateStage(structuredClone(st)); $('edErr').textContent = ''; }
    catch (e) { $('edErr').textContent = e.message; return; }
    localStorage.setItem(DRAFT_KEY, JSON.stringify(st));
    rebuild3D();
    if (structural) renderPanel();
  }
  const keys = () => st.parts.find(p => p.type === 'keys').keys;

  // 幅は隣の鍵とやりとりして、合計をいつも 300mm に保つ
  function setWidth(i, w) {
    const ks = keys(), j = i < ks.length - 1 ? i + 1 : i - 1;
    if (j < 0) return;
    const total = ks[i].w + ks[j].w;
    w = Math.max(30, Math.min(total - 30, Math.round(w / 10) * 10));
    ks[i].w = w; ks[j].w = total - w;
  }
  function splitKey(i) {
    const ks = keys(); if (ks.length >= 10 || ks[i].w < 60) return;
    const a = Math.round(ks[i].w / 20) * 10, b = ks[i].w - a;
    ks.splice(i, 1, { ...ks[i], w: a }, { ...ks[i], w: b });
  }
  function mergeKey(i) {   // 右隣とつなぐ
    const ks = keys(); if (i >= ks.length - 1) return;
    ks[i].w += ks[i + 1].w; ks.splice(i + 1, 1);
  }

  // ---- パネル ----
  const $ = id => document.getElementById(id);
  const panel = document.createElement('div');
  panel.id = 'edPanel';
  document.body.append(panel);

  // つまみ1本。get/set は内部の整数、表示は単位つき
  function slider(id, label, unit, min, max, step, val, fmt = v => v) {
    return `<label class="edRow"><span>${label}</span><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${val}"><output id="${id}o">${fmt(val)}${unit}</output></label>`;
  }
  const sec = t => (t / HZ).toFixed(2).replace(/\.?0+$/, '');

  function renderPanel() {
    const ks = keys();
    const sp = st.parts[sel];
    panel.innerHTML = `
      <div class="edHead"><b>ステージを作る</b><span><button id="edUndo" title="元に戻す (Ctrl+Z)" ${undo.length ? '' : 'disabled'}>↶</button><button id="edRedo" title="やり直す (Ctrl+Y)" ${redo.length ? '' : 'disabled'}>↷</button><button id="edTest" class="main">試しに遊ぶ</button><button id="edClose">遊ぶ画面へ</button></span></div>
      <p class="dim edNote">試しに最後まで遊ぶと、そのプレイを<b>作者記録</b>としてステージと一緒に公開できます。</p>
      <p id="edErr" class="ng"></p>
      <h3>基本</h3>
      ${slider('eCoins', L.coins[0], L.coins[1], RG.stage.coins[0], RG.stage.coins[1], 10, st.coins)}
      ${slider('eHand', L.hand[0], L.hand[1], RG.stage.hand[0], RG.stage.hand[1], 1, st.hand)}
      ${slider('eTime', L.time[0], L.time[1], RG.stage.time[0], 180, 5, st.time)}
      <div class="edRow"><span>はじめの山</span><span class="dim">種 ${st.seed}</span><button id="eSeed" style="white-space:nowrap">積み直す</button></div>
      <h3>鍵（押し出し板）<span class="dim"> ${ks.length}枚・幅の合計 ${G.FIELD_W}mm・画面の鍵をタップすると、その鍵の設定へ</span></h3>
      ${ks.map((k, i) => `
        <div class="edKey${i === hk ? ' on' : ''}" data-k="${i}">
          <div class="edKeyHead"><b>鍵 ${i + 1}</b><span>
            <button data-split="${i}" ${ks.length >= 10 || k.w < 60 ? 'disabled' : ''}>分ける</button>
            <button data-merge="${i}" ${i >= ks.length - 1 ? 'disabled' : ''}>右とつなぐ</button></span></div>
          ${ks.length > 1 ? slider(`kw${i}`, L.w[0], L.w[1], 30, 270, 10, k.w) : ''}
          ${slider(`ks${i}`, L.stroke[0], L.stroke[1], RG.key.stroke[0], RG.key.stroke[1], 5, k.stroke)}
          ${slider(`kp${i}`, L.period[0], L.period[1], RG.key.period[0], RG.key.period[1], 6, k.period, sec)}
          ${slider(`kf${i}`, L.phase[0], L.phase[1], 0, k.period - 1, 1, k.phase, sec)}
        </div>`).join('')}
      <h3>部品 <span class="dim">選んでから場所をタップ。置いた部品はドラッグで動かせます</span></h3>
      <div>${Object.keys(PART_JA).map(t => `<button data-tool="${t}" class="${tool === t ? 'main' : ''}">＋${PART_JA[t]}</button>`).join('')}</div>
      ${sp && sp.type !== 'keys' ? `
        <div class="edKey">
          <div class="edKeyHead"><b>${PART_JA[sp.type]}</b><span><button id="ePartCopy">複製</button><button id="ePartDel">取り除く</button><button id="ePartOff">選択をやめる</button></span></div>
          ${G.PART_FIELDS[sp.type].map(f => slider(`pf_${f}`, L[f][0], L[f][1], RG[sp.type][f][0], RG[sp.type][f][1], L[f][2], sp[f])).join('')}
        </div>` : ''}
      <h3>見本から始める</h3>
      <div>${STAGES.map((s, i) => `<button data-sample="${i}">${s.name}</button>`).join('')}</div>
      <p class="dim">ステージ ${G.stageId(G.encodeStage(st)).slice(0, 8)}</p>`;
    wire();
  }

  function bindRange(id, apply, fmt = v => v, unit = '') {
    const el = $(id); if (!el) return;
    let started = false;
    el.oninput = () => { if (!started) { begin(); started = true; } const v = +el.value; apply(v); $(id + 'o').textContent = fmt(v) + unit; commit(false); };
    el.onchange = () => { started = false; renderPanel(); };   // 離したら関連する表示（ずらしの上限など）を描き直す
  }

  function wire() {
    $('edTest').onclick = () => { commit(false); go(`s=${G.bytesToB64u(G.encodeStage(st))}&ed=1`); };
    $('edClose').onclick = () => go(`s=${G.bytesToB64u(G.encodeStage(st))}`);
    bindRange('eCoins', v => st.coins = v, v => v, L.coins[1]);
    bindRange('eHand', v => st.hand = v, v => v, L.hand[1]);
    bindRange('eTime', v => st.time = v, v => v, L.time[1]);
    $('edUndo').onclick = () => stepHistory(undo, redo);
    $('edRedo').onclick = () => stepHistory(redo, undo);
    // 鍵の欄に触れたら、その鍵を画面で光らせる
    panel.querySelectorAll('[data-k]').forEach(d => {
      const on = () => { hk = +d.dataset.k; panel.querySelectorAll('[data-k]').forEach(x => x.classList.toggle('on', x === d)); };
      d.addEventListener('pointerdown', on); d.addEventListener('focusin', on);
    });
    $('eSeed').onclick = () => { begin(); st.seed = (Math.random() * 0xffffffff) >>> 0; commit(true); };
    keys().forEach((k, i) => {
      bindRange(`kw${i}`, v => { setWidth(i, v); }, v => v, 'mm');
      if ($(`kw${i}`)) { const el = $(`kw${i}`), oi = el.oninput; el.onchange = () => { commit(true); }; el.oninput = oi; }
      bindRange(`ks${i}`, v => k.stroke = v, v => v, 'mm');
      bindRange(`kp${i}`, v => { k.period = v; if (k.phase >= v) k.phase = v - 1; }, sec, '秒');
      bindRange(`kf${i}`, v => k.phase = v, sec, '秒');
    });
    panel.querySelectorAll('[data-split]').forEach(b => b.onclick = () => { begin(); splitKey(+b.dataset.split); commit(true); });
    panel.querySelectorAll('[data-merge]').forEach(b => b.onclick = () => { begin(); mergeKey(+b.dataset.merge); commit(true); });
    panel.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => { tool = tool === b.dataset.tool ? null : b.dataset.tool; sel = -1; renderPanel(); rebuild3D(); });
    panel.querySelectorAll('[data-sample]').forEach(b => b.onclick = () => { begin(); st = structuredClone(STAGES[+b.dataset.sample].stage); sel = -1; tool = null; commit(true); });
    const sp = st.parts[sel];
    if (sp && sp.type !== 'keys') {
      for (const f of G.PART_FIELDS[sp.type]) bindRange(`pf_${f}`, v => sp[f] = v, v => v, L[f][1]);
      $('ePartDel').onclick = () => { begin(); st.parts.splice(sel, 1); sel = -1; commit(true); };
      $('ePartCopy').onclick = () => {
        if (st.parts.length >= 40) { $('edErr').textContent = '部品は40個までです'; return; }
        begin();
        const c = { ...sp }, r = RG[sp.type];
        c.x = clamp(sp.x + 30 <= r.x[1] ? sp.x + 30 : sp.x - 30, r.x);
        st.parts.push(c); sel = st.parts.length - 1; commit(true);
      };
      $('ePartOff').onclick = () => { sel = -1; renderPanel(); rebuild3D(); };
    }
  }

  // ---- 場のタップ：置く・選ぶ・ドラッグ ----
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  function floorPoint(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.ray.intersectPlane(floor, hit) ? { x: hit.x * 10, z: hit.z * 10 } : null;
  }
  function pick(pt) {
    let best = -1, bd = 1e9;
    st.parts.forEach((p, i) => {
      if (p.type === 'keys') return;
      const reach = p.type === 'block' ? Math.max(p.w, p.d) / 2 + 15 : p.type === 'peg' ? p.r + 15 : 25;
      const d = Math.hypot(pt.x - p.x, pt.z - p.z);
      if (d < reach && d < bd) { bd = d; best = i; }
    });
    return best;
  }
  function place(p, pt) {
    const r = RG[p.type];
    p.x = clamp(Math.round(pt.x / 5) * 5, r.x); p.z = clamp(Math.round(pt.z / 5) * 5, r.z);
  }
  canvas.addEventListener('pointerdown', e => {
    if (!open) return;
    const pt = floorPoint(e); if (!pt) return;
    if (tool) {
      if (st.parts.length >= 40) { $('edErr').textContent = '部品は40個までです'; return; }
      begin();
      const p = { type: tool, x: 0, z: 0, ...NEW_PART[tool] };
      // 種類ごとの並び順に合わせる（エンコードは PART_FIELDS の順で読み書きするので形は自由）
      place(p, pt);
      st.parts.push(p); sel = st.parts.length - 1; tool = null; drag = true;
      commit(true); return;
    }
    const i = pick(pt);
    if (i >= 0) { begin(); sel = i; drag = true; renderPanel(); rebuild3D(); return; }
    // 画面の鍵をタップ → その鍵の設定へ
    const kh = ray.intersectObjects(keyMeshes())[0];
    if (kh) {
      hk = keyMeshes().indexOf(kh.object); sel = -1; renderPanel(); rebuild3D();
      const d = panel.querySelector(`[data-k="${hk}"]`); if (d) d.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    if (sel >= 0) { sel = -1; renderPanel(); rebuild3D(); }
  });
  canvas.addEventListener('pointermove', e => {
    if (!open || !drag || sel < 0) return;
    const pt = floorPoint(e); if (!pt) return;
    place(st.parts[sel], pt);
    commit(false);
    for (const f of ['x', 'z']) { const el = $(`pf_${f}`); if (el) { el.value = st.parts[sel][f]; $(`pf_${f}o`).textContent = st.parts[sel][f] + 'mm'; } }
  });
  addEventListener('pointerup', () => { if (drag) { drag = false; renderPanel(); } });
  addEventListener('keydown', e => {
    if (!open || !(e.ctrlKey || e.metaKey)) return;
    if (e.key === 'z' && !e.shiftKey) { e.preventDefault(); stepHistory(undo, redo); }
    else if (e.key === 'y' || (e.key === 'z' && e.shiftKey) || e.key === 'Z') { e.preventDefault(); stepHistory(redo, undo); }
  });

  return {
    // 開く：渡されたステージ、無ければ下書き、それも無ければ最初の見本
    open(stage) {
      open = true; sel = -1; tool = null; hk = -1; undo.length = 0; redo.length = 0;
      if (stage) st = structuredClone(stage);
      else {
        try { st = G.validateStage(JSON.parse(localStorage.getItem(DRAFT_KEY))); }
        catch { st = structuredClone(STAGES[0].stage); }
      }
      document.body.classList.add('editing');
      renderPanel(); commit(false);
    },
    close() { open = false; grp.clear(); document.body.classList.remove('editing'); },
    get isOpen() { return open; },
    // 鍵の動きのプレビュー（物理は使わない。keyZ はただの計算式）
    update(now) {
      if (!open) return;
      if (st.parts.some(p => p.type === 'rainbow')) paintRainbow(now);
      const t = now / 1000 * HZ;
      keysLayout().forEach((k, i) => {
        const m = keyMeshes()[i]; if (!m) return;
        m.position.z = S.keyZ(k.key, t);
        m.material.emissive.setHex(i === hk ? 0x7a5a10 : 0);
      });
    },
  };
}
