// ロゴ（assets/logo.svg）を作る。文字は線で描いた自前の字形なので、端末のフォントに左右されない
//   node tools/logo.mjs
import { writeFileSync } from 'node:fs';

// 字形：高さ 10 の箱に、太さを持たない線（SVG の path）で描く。w は字の幅
const GLYPH = {
  P: { w: 6, d: 'M0 10V0H3.4A2.7 2.7 0 0 1 3.4 5.4H0' },
  H: { w: 6, d: 'M0 0V10M6 0V10M0 5H6' },
  Y: { w: 6.4, d: 'M0 0L3.2 5.2L6.4 0M3.2 5.2V10' },
  S: { w: 6, d: 'M5.7 1.7A2.9 2.5 0 1 0 3 5A2.9 2.5 0 1 1 0.3 8.3' },
  I: { w: 0, d: 'M0 0V10' },
  C: { w: 6, d: 'M5.9 1.9A3.4 5 0 1 0 5.9 8.1' },
  A: { w: 6.6, d: 'M0 10L3.3 0L6.6 10M1.25 6.4H5.35' },
  L: { w: 5, d: 'M0 0V10H5' },
  U: { w: 6, d: 'M0 0V6.6A3 3.4 0 0 0 6 6.6V0' },
  E: { w: 5.4, d: 'M5.4 0H0V10H5.4M0 5H4.6' },
  R: { w: 6, d: 'M0 10V0H3.4A2.7 2.7 0 0 1 3.4 5.4H0M3 5.4L6 10' },
};

// 文字列を並べて path の束にする。返り値 { svg, width }
function word(text, { x, y, size, gap, stroke, color }) {
  const s = size / 10;
  let cx = 0;
  const parts = [];
  for (const ch of text) {
    const g = GLYPH[ch];
    parts.push(`<path transform="translate(${(x + cx * s).toFixed(2)} ${y}) scale(${s})" d="${g.d}"/>`);
    cx += g.w + gap;
  }
  const width = (cx - gap) * s;
  return {
    width,
    svg: `<g fill="none" stroke="${color}" stroke-width="${(stroke / s).toFixed(3)}" stroke-linecap="round" stroke-linejoin="round">${parts.join('')}</g>`,
  };
}
const measure = (text, size, gap) => { let w = 0; for (const ch of text) w += GLYPH[ch].w + gap; return (w - gap) * size / 10; };

const W = 1200, H = 520;
const GOLD = '#e2b84e', IVORY = '#ece7dc', GRAY = '#b9bec6', INK = '#16191d';

// 下段 PUSHER（大）・上段 PHYSICAL（小、字間を広く）
const bigSize = 170, bigGap = 3.2, bigStroke = 30;
const bigW = measure('PUSHER', bigSize, bigGap);
const big = word('PUSHER', { x: (W - bigW) / 2, y: 175, size: bigSize, gap: bigGap, stroke: bigStroke, color: IVORY });
const smSize = 62, smGap = 6.5, smStroke = 11;
const smW = measure('PHYSICAL', smSize, smGap);
const sm = word('PHYSICAL', { x: (W - smW) / 2, y: 62, size: smSize, gap: smGap, stroke: smStroke, color: GOLD });

// 鍵盤：PUSHER の幅に、幅の違う鍵を並べる。1本だけ手前（下）へ押し出している
const kx0 = (W - bigW) / 2 - 14, kw = bigW + 28, ky = 392, kh = 52;
const widths = [3, 5, 2, 4, 3, 6, 2, 4];
const sum = widths.reduce((a, b) => a + b, 0);
let kx = kx0;
const keys = widths.map((w, i) => {
  const ww = w / sum * kw;
  const push = i === 5 ? 26 : 0;
  const r = `<rect x="${(kx + 3).toFixed(1)}" y="${ky + push}" width="${(ww - 6).toFixed(1)}" height="${kh}" rx="9" fill="${i % 2 ? GRAY : IVORY}"/>`;
  kx += ww;
  return r;
}).join('');
// 押し出された鍵の前に、落ちていく金のコイン
const pushedX = kx0 + widths.slice(0, 5).reduce((a, b) => a + b, 0) / sum * kw + (6 / sum * kw) / 2;
const coin = `<g transform="translate(${(pushedX + 30).toFixed(1)} ${ky + kh + 50}) rotate(-14)"><ellipse rx="40" ry="14" cy="3" fill="#b88f2c"/><ellipse rx="40" ry="14" cy="-5" fill="#f3d27a"/><ellipse rx="27" ry="8.5" cy="-5" fill="none" stroke="${GOLD}" stroke-width="3.5"/></g>`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<!-- PHYSICAL PUSHER ロゴ（tools/logo.mjs で生成） -->
${sm.svg}
${big.svg}
${keys}
${coin}
</svg>
`;
writeFileSync(new URL('../assets/logo.svg', import.meta.url), svg);
// 暗い地に置いた確認用
writeFileSync(new URL('../assets/logo_preview.svg', import.meta.url), svg.replace('<!--', `<rect width="${W}" height="${H}" fill="${INK}"/>\n<!--`));
console.log('assets/logo.svg', W, 'x', H, ' PUSHER 幅', bigW.toFixed(0));
