# PHYSICAL PUSHER（フィジカルプッシャー）

遊ぶ：https://sin1.studio/pusher/

物理演算のコインプッシャー。押し出し板を幅の違う「鍵」に分け、鍵ごとに周期と位相をずらして動かす「鍵盤プッシャー」が特徴。
物理は決定的（同じ手順なら、どの端末でも同じ結果）なので、遊んだ手順を短い URL で共有・再生できる。

## 構成

| パス | 中身 |
|---|---|
| `index.html` / `main.js` | 画面・操作・共有（Three.js r160 を CDN から） |
| `look.js` | 筐体・コイン・照明の見た目 |
| `fx.js` | 演出（火花・受け皿のコイン・看板文字）。描画と音だけで物理には触れない |
| `meta.js` | 自己ベスト・メダル・設定・ランキング（GAS）の受け口 |
| `i18n.js` | 日英切り替え。文言は使う場所に `T('日本語', 'English')` で書く |
| `gas/Code.js` | ランキングの GAS（スプレッドシート付き。`clasp push` → 既存デプロイを更新） |
| `editor.js` | ステージエディタ（`#e=`） |
| `assets/` | ロゴ（`tools/logo.mjs` で生成）・コインの刻印・アイコン |
| `core/sim.js` | 物理の核（描画なし、ブラウザ/Node 共通）。`SIM_VER` |
| `core/stage.js` | ステージのバイト列形式・ステージ ID・手順の符号化 |
| `core/stages.js` | 収録ステージ |
| `vendor/rapier-det-0.21.0.mjs` | Rapier（`@dimforge/rapier3d-deterministic-compat@0.21.0`、Apache-2.0、`LICENSE-rapier`）。版を固定するため同梱 |
| `tools/check.mjs` | 回帰テスト（全ステージ×決まった手順の指紋を `tools/ref.json` と照合） |
| `proto/` | 決定性の検証試作（物理版 p0、記録用に残す） |

## 動かす

```
python -m http.server 8650
```
→ http://localhost:8650/ （`?debug` で `window.__pp`）

## 再現性のきまり

- 物理の経路では `Math.sin/cos/pow/exp` など実装依存の関数を使わない
- 結果は刻み数（60Hz）だけで決まる。実時間は使わない。遅い端末では物理が遅れるだけで刻みは飛ばさない
- 物理の world に見た目用の物体を入れない（ハンドルの順序が変わる）
- **結果を変える変更（物理・初期の山・部品の動き・量子化・終了条件・スコア）をしたら `SIM_VER` を上げる**。上げる前に旧版の写しを残し、`node tools/check.mjs --update` で基準を作り直す
- 変更後は `node tools/check.mjs` がすべて OK であること

## URL

- ステージ：`#s=<ステージ>`
- プレイ：`#s=<ステージ>&r=<手順>&h=<指紋>&v=<SIM_VER>&n=<獲得>`
