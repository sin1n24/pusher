// フィジカルプッシャー 遊びの外側（自己ベスト・メダル・設定・ランキング）。物理には触れない
// 記録は端末の localStorage に、ステージID＋物理の版ごとに残す（版が変わると点の出方が変わるため別扱い）

export const RANK_URL = 'https://script.google.com/macros/s/AKfycbzKMEHrq2wSrqTx7LP7LwbuHQxxAALBgu_xNod9W50S_cQq7fzXGabRnSI1ResyMdkx/exec';

const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 保存できない端末では覚えないだけ */ } },
};

// ---- 自己ベスト ----
export function getBest(id, ver) { return LS.get('pp_best', {})[`${id}:${ver}`] ?? null; }
// 更新したら true
export function setBest(id, ver, score) {
  const all = LS.get('pp_best', {}), k = `${id}:${ver}`;
  if (all[k] != null && all[k] >= score) return false;
  all[k] = score; LS.set('pp_best', all);
  return true;
}

// ---- メダル：0 なし / 1 銅 / 2 銀 / 3 金。th = [銅, 銀, 金] の点 ----
export function medalOf(score, th) {
  if (score == null || !th) return 0;
  return score >= th[2] ? 3 : score >= th[1] ? 2 : score >= th[0] ? 1 : 0;
}
// 作者記録つきのステージ：半分で銅、8割で銀、作者に並べば金
export function authorMedals(a) { return [Math.max(1, Math.round(a * 0.5)), Math.max(1, Math.round(a * 0.8)), Math.max(1, a)]; }
const MEDAL_CLS = ['none', 'bronze', 'silver', 'gold'];
export function medalHtml(level, size = '') {
  return `<span class="medals ${size}">${[1, 2, 3].map(i => `<i class="md ${i <= level ? MEDAL_CLS[i] : 'none'}"></i>`).join('')}</span>`;
}

// ---- 設定 ----
const DEF = { vol: 0.8, lang: null };
export const settings = Object.assign({}, DEF, LS.get('pp_settings', {}));
export function saveSettings() { LS.set('pp_settings', settings); }
export const tutorialSeen = () => LS.get('pp_tut', false);
export const markTutorial = () => LS.set('pp_tut', true);

// 名前（ランキング用）。前に使った名前を覚えておく
export const lastName = () => LS.get('pp_name', '');
export const saveName = n => LS.set('pp_name', n);

// ---- ランキング（GAS）。受け皿が応答したときだけ使う ----
let alive = null;
export function rankPing() {
  if (!RANK_URL) return Promise.resolve(false);
  if (alive !== null) return Promise.resolve(alive);
  return fetch(RANK_URL + '?ping=1').then(r => r.json()).then(j => (alive = !!j.ok)).catch(() => (alive = false));
}
export const rankAlive = () => alive === true;
export function rankList(stage, ver, n = 20) {
  return fetch(`${RANK_URL}?stage=${stage}&ver=${ver}&n=${n}`).then(r => r.json());
}
export function rankSubmit(body) {
  return fetch(RANK_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) }).then(r => r.json());
}
// 人が入力した文字を画面に出すときは必ずこれを通す
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
