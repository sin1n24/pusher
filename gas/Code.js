/**
 * PHYSICAL PUSHER ランキング（GAS Webアプリ＋このスプレッドシート）
 *  GET  ?stage=<ステージID16桁>&ver=<SIM_VER>&n=20 → そのステージの上位（1人＝同じ名前につき最高の1件、同点は早い者勝ち）
 *  GET  ?ping=1 → 受け皿が生きているかだけ
 *  POST {stage, ver, name, score, code, r, h} → 1件追加（Content-Type: text/plain で送る＝事前確認なし）
 * サーバーでは物理を計算し直せないので、手順(r)と照合コード(h)を保存し、
 * 一覧を見た人がその手順を再生して点数が本物か確かめられるようにしている。
 */
const SHEET = 'scores';
// 表計算は "0123" や "1e5" のような文字を数に読み替えてしまうので、文字の列には目印を付けて保存する
const W = (v) => 'x' + v, U = (v) => String(v).replace(/^x/, '');

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET);
  if (!sh) {
    sh = ss.insertSheet(SHEET);
    sh.appendRow(['time', 'stage', 'ver', 'name', 'score', 'code', 'r', 'h']);
    sh.getRange('A:H').setNumberFormat('@');
  }
  return sh;
}
const json_ = (o) => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
// 先頭の = + - @ は表計算で数式として扱われるので外す。制御文字と <> も外す
function cleanName_(s) {
  return String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().replace(/^[=+\-@]+/, '').trim().slice(0, 12);
}
const okStage_ = (s) => /^[0-9a-f]{16}$/.test(String(s || ''));
const okVer_ = (s) => /^s\d{1,3}$/.test(String(s || ''));
const okB64_ = (s, max) => typeof s === 'string' && s.length > 0 && s.length <= max && /^[A-Za-z0-9_-]+$/.test(s);
// 投稿しすぎの抑止（全体で1分に30件まで）
function overLimit_() {
  const cache = CacheService.getScriptCache();
  const key = 'n' + Math.floor(Date.now() / 60000);
  const cnt = Number(cache.get(key) || 0);
  if (cnt >= 30) return true;
  cache.put(key, String(cnt + 1), 120);
  return false;
}

function list_(stage, ver, n) {
  const ck = ['L', stage, ver, n].join('_');
  const cache = CacheService.getScriptCache();
  const hit = cache.get(ck);
  if (hit) return JSON.parse(hit);
  const rows = sheet_().getDataRange().getValues().slice(1).filter((r) => U(r[1]) === stage && String(r[2]) === ver);
  rows.sort((a, b) => (Number(b[4]) - Number(a[4])) || (String(a[0]) < String(b[0]) ? -1 : 1));
  const out = [], seen = {};
  let players = 0;
  for (const r of rows) {
    const name = String(r[3]);
    if (seen[name]) continue;
    seen[name] = 1; players++;
    if (out.length < n) out.push({ time: String(r[0]), name: U(name), score: Number(r[4]), code: U(r[5]), r: U(r[6]), h: U(r[7]) });
  }
  const res = { ok: true, list: out, players };
  cache.put(ck, JSON.stringify(res), 60);
  return res;
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.ping) return json_({ ok: true });
  if (!okStage_(p.stage) || !okVer_(p.ver)) return json_({ ok: false, error: 'stage' });
  const n = Math.max(1, Math.min(50, Number(p.n) || 20));
  return json_(list_(p.stage, p.ver, n));
}

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad json' }); }
  if (!d || typeof d !== 'object') return json_({ ok: false, error: 'bad json' });
  const name = cleanName_(d.name);
  if (!name) return json_({ ok: false, error: 'name' });
  if (!okStage_(d.stage) || !okVer_(d.ver)) return json_({ ok: false, error: 'stage' });
  const score = Number(d.score);
  if (!Number.isInteger(score) || score < 0 || score > 99999) return json_({ ok: false, error: 'score' });
  if (!okB64_(d.code, 800) || !okB64_(d.r, 6000)) return json_({ ok: false, error: 'data' });
  if (!/^[0-9a-f]{8}$/.test(String(d.h || ''))) return json_({ ok: false, error: 'hash' });
  if (overLimit_()) return json_({ ok: false, error: 'busy' });
  const lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    sheet_().appendRow([new Date().toISOString(), W(d.stage), d.ver, W(name), score, W(d.code), W(d.r), W(d.h)]);
    const cache = CacheService.getScriptCache();
    for (const n of [10, 20, 50]) cache.remove(['L', d.stage, d.ver, n].join('_'));
  } finally { lock.releaseLock(); }
  const res = list_(d.stage, d.ver, 50);
  const rank = res.list.findIndex((x) => x.name === name) + 1;
  return json_({ ok: true, rank, players: res.players });
}

// 初回の承認用：GAS エディタでこの関数を選んで「実行」すると、権限の確認画面が出る。許可すれば Webアプリが動き出す
function checkDeployment() {
  const sh = sheet_();
  Logger.log('OK: シート ' + sh.getName() + ' / 行数 ' + sh.getLastRow());
}
