// FRACTURE POINT – 2D-Vorschaubilder für Shop/Inventar (zur Laufzeit gezeichnet, nach Look-Parametern der Gegenstände)
import { RARITY, PACKS } from '../shared/shop.js';

const cache = new Map();
const hex = n => '#' + (n >>> 0).toString(16).padStart(6, '0');
function shade(n, f) { const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255; const m = c => Math.max(0, Math.min(255, Math.round(c * f))); return `rgb(${m(r)},${m(g)},${m(b)})`; }
function rng(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
function bg(c, w, h, color) {
  const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#171d27'); g.addColorStop(1, '#0c1016'); c.fillStyle = g; c.fillRect(0, 0, w, h);
  const r = c.createRadialGradient(w * 0.5, h * 0.55, 4, w * 0.5, h * 0.55, w * 0.62); r.addColorStop(0, color + '55'); r.addColorStop(1, color + '00'); c.fillStyle = r; c.fillRect(0, 0, w, h);
  c.strokeStyle = 'rgba(255,255,255,.04)'; c.lineWidth = 1; for (let x = 0; x < w; x += 20) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x - 30, h); c.stroke(); }
}
// Gewehr-Silhouette in Einheitskoordinaten (0..100 x 0..40)
function riflePath(c) {
  c.beginPath(); c.moveTo(2, 15); c.lineTo(14, 13); c.lineTo(20, 8); c.lineTo(26, 8); c.lineTo(28, 13); c.lineTo(58, 13); c.lineTo(58, 11); c.lineTo(72, 11); c.lineTo(72, 14); c.lineTo(98, 14); c.lineTo(98, 17);
  c.lineTo(72, 17); c.lineTo(72, 20); c.lineTo(52, 20); c.lineTo(50, 24); c.lineTo(46, 24); c.lineTo(44, 38); c.lineTo(36, 38); c.lineTo(36, 20); c.lineTo(30, 20); c.lineTo(28, 32); c.lineTo(20, 32); c.lineTo(20, 20); c.lineTo(12, 24); c.lineTo(2, 24); c.closePath();
}
function pattern(c, look, seed) {
  const r = rng(seed), A = hex(look.accent);
  c.save(); riflePath(c); c.clip(); c.globalAlpha = 0.95;
  if (look.pattern === 'stripes') { c.fillStyle = A; for (let i = -2; i < 8; i++) { c.save(); c.translate(i * 14, 0); c.transform(1, 0, -0.5, 1, 0, 0); c.fillRect(0, 0, 4.5, 40); c.restore(); } }
  else if (look.pattern === 'camo') { for (let i = 0; i < 26; i++) { c.fillStyle = i % 2 ? hex(look.accent) : shade(look.base, 0.6); c.beginPath(); c.ellipse(r() * 100, r() * 40, 4 + r() * 8, 2 + r() * 5, r() * 3, 0, 6.3); c.fill(); } }
  else if (look.pattern === 'hex') { c.strokeStyle = A; c.lineWidth = 0.7; for (let y = -2; y < 44; y += 5) for (let x = -2; x < 104; x += 6) { const ox = ((y / 5) | 0) % 2 ? 3 : 0; c.beginPath(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; c.lineTo(x + ox + Math.cos(a) * 2.8, y + Math.sin(a) * 2.8); } c.closePath(); c.stroke(); } }
  else if (look.pattern === 'carbon') { c.fillStyle = 'rgba(255,255,255,.08)'; for (let y = 0; y < 40; y += 2) for (let x = (y / 2) % 2 ? 0 : 2; x < 100; x += 4) c.fillRect(x, y, 2, 1); c.fillStyle = A; c.fillRect(0, 12.2, 100, 0.9); c.fillRect(0, 19.2, 100, 0.9); }
  else if (look.pattern === 'flame') { c.fillStyle = A; for (let i = 0; i < 12; i++) { const x = 8 + i * 8; c.beginPath(); c.moveTo(x, 40); c.quadraticCurveTo(x + 3, 26 - r() * 8, x - 2, 14 - r() * 6); c.quadraticCurveTo(x + 6, 24, x + 5, 40); c.fill(); } }
  c.restore();
}
function drawWeapon(c, w, h, look, seed) {
  c.save(); const s = w * 0.86 / 100; c.translate(w * 0.07, h * 0.3); c.scale(s, s);
  if (look.glow) { c.shadowColor = hex(look.accent); c.shadowBlur = 14 * look.glow; }
  riflePath(c); const g = c.createLinearGradient(0, 8, 0, 38); g.addColorStop(0, shade(look.base, 1.35)); g.addColorStop(0.5, shade(look.base, 1)); g.addColorStop(1, shade(look.base, 0.55)); c.fillStyle = g; c.fill(); c.shadowBlur = 0;
  pattern(c, look, seed); riflePath(c); c.lineWidth = 0.8; c.strokeStyle = 'rgba(255,255,255,.28)'; c.stroke();
  c.fillStyle = shade(look.accent, 0.9); c.fillRect(24, 5, 7, 3); c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(58, 14.5, 14, 1.2);   // Visier, Schlitz
  c.restore();
}
function drawChar(c, w, h, look) {
  const cx = w / 2; c.save(); if (look.glow) { c.shadowColor = hex(look.trim); c.shadowBlur = 16 * look.glow; }
  c.fillStyle = hex(look.suit); c.beginPath(); c.moveTo(cx - w * 0.3, h * 0.95); c.lineTo(cx - w * 0.26, h * 0.6); c.quadraticCurveTo(cx - w * 0.2, h * 0.5, cx, h * 0.48); c.quadraticCurveTo(cx + w * 0.2, h * 0.5, cx + w * 0.26, h * 0.6); c.lineTo(cx + w * 0.3, h * 0.95); c.closePath(); c.fill(); c.shadowBlur = 0;
  c.fillStyle = hex(look.vest); c.beginPath(); c.moveTo(cx - w * 0.17, h * 0.55); c.lineTo(cx + w * 0.17, h * 0.55); c.lineTo(cx + w * 0.2, h * 0.95); c.lineTo(cx - w * 0.2, h * 0.95); c.closePath(); c.fill();
  c.fillStyle = hex(look.trim); c.fillRect(cx - w * 0.17, h * 0.62, w * 0.34, h * 0.025); c.fillRect(cx - w * 0.17, h * 0.72, w * 0.34, h * 0.025); c.fillRect(cx - w * 0.3, h * 0.66, w * 0.06, h * 0.02);
  c.fillStyle = '#c9a98a'; c.beginPath(); c.ellipse(cx, h * 0.34, w * 0.1, h * 0.12, 0, 0, 6.3); c.fill();
  c.fillStyle = hex(look.suit); c.beginPath(); c.ellipse(cx, h * 0.27, w * 0.13, h * 0.12, 0, Math.PI, 0); c.fill(); c.fillStyle = hex(look.trim); c.fillRect(cx - w * 0.13, h * 0.27, w * 0.26, h * 0.025);
  c.restore();
}
function drawOutfit(c, w, h, look) {
  const cx = w / 2, cy = h * 0.58; c.save(); const col = hex(look.color || 0x888888); if (look.glow) { c.shadowColor = col; c.shadowBlur = 18 * look.glow; }
  c.fillStyle = '#c9a98a'; c.beginPath(); c.ellipse(cx, cy, w * 0.17, h * 0.23, 0, 0, 6.3); c.fill(); c.fillStyle = '#d8b99b'; c.fillRect(cx - w * 0.05, cy + h * 0.17, w * 0.1, h * 0.14);
  const hd = look.head; c.fillStyle = col;
  if (hd === 'beanie') { c.beginPath(); c.ellipse(cx, cy - h * 0.1, w * 0.19, h * 0.17, 0, Math.PI, 0); c.fill(); c.fillRect(cx - w * 0.19, cy - h * 0.12, w * 0.38, h * 0.06); }
  else if (hd === 'cap') { c.beginPath(); c.ellipse(cx, cy - h * 0.1, w * 0.18, h * 0.14, 0, Math.PI, 0); c.fill(); c.fillRect(cx - w * 0.18, cy - h * 0.11, w * 0.5, h * 0.035); }
  else if (hd === 'balaclava') { c.beginPath(); c.ellipse(cx, cy, w * 0.18, h * 0.24, 0, 0, 6.3); c.fill(); c.fillStyle = '#c9a98a'; c.fillRect(cx - w * 0.14, cy - h * 0.05, w * 0.28, h * 0.07); }
  else if (hd === 'headset') { c.lineWidth = w * 0.025; c.strokeStyle = col; c.beginPath(); c.arc(cx, cy - h * 0.02, w * 0.19, Math.PI * 1.05, Math.PI * 1.95); c.stroke(); c.fillRect(cx - w * 0.22, cy - h * 0.06, w * 0.06, h * 0.13); c.fillRect(cx + w * 0.16, cy - h * 0.06, w * 0.06, h * 0.13); c.fillRect(cx - w * 0.2, cy + h * 0.06, w * 0.14, h * 0.015); }
  else if (hd === 'visor') { c.fillStyle = '#20262e'; c.beginPath(); c.ellipse(cx, cy - h * 0.1, w * 0.2, h * 0.17, 0, Math.PI, 0); c.fill(); c.fillStyle = col; c.fillRect(cx - w * 0.17, cy - h * 0.05, w * 0.34, h * 0.07); }
  else if (hd === 'crown') { c.beginPath(); c.moveTo(cx - w * 0.17, cy - h * 0.15); c.lineTo(cx - w * 0.17, cy - h * 0.34); c.lineTo(cx - w * 0.08, cy - h * 0.22); c.lineTo(cx, cy - h * 0.38); c.lineTo(cx + w * 0.08, cy - h * 0.22); c.lineTo(cx + w * 0.17, cy - h * 0.34); c.lineTo(cx + w * 0.17, cy - h * 0.15); c.closePath(); c.fill(); }
  else if (hd === 'halo') { c.lineWidth = w * 0.03; c.strokeStyle = col; c.beginPath(); c.ellipse(cx, cy - h * 0.3, w * 0.2, h * 0.05, 0, 0, 6.3); c.stroke(); }
  else { c.fillStyle = '#39414b'; c.beginPath(); c.ellipse(cx, cy - h * 0.08, w * 0.2, h * 0.17, 0, Math.PI, 0); c.fill(); c.fillRect(cx - w * 0.2, cy - h * 0.09, w * 0.4, h * 0.05); }
  c.restore();
}
function drawCharm(c, w, h, look) {
  const cx = w / 2, cy = h * 0.58, col = hex(look.color || 0xcccccc); c.save(); c.translate(cx, cy); if (look.glow) { c.shadowColor = col; c.shadowBlur = 18 * look.glow; }
  c.strokeStyle = '#aab4bf'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -h * 0.5); c.lineTo(0, -h * 0.2); c.stroke(); c.fillStyle = col; const s = w * 0.17;
  switch (look.shape) {
    case 'cube': c.fillRect(-s, -s * 0.6, s * 2, s * 2); c.fillStyle = '#111'; [[-0.4, 0], [0.4, 0.7], [0, 0.35]].forEach(([x, y]) => { c.beginPath(); c.arc(x * s, y * s + s * 0.2, s * 0.14, 0, 6.3); c.fill(); }); break;
    case 'sphere': { const g = c.createRadialGradient(-s * 0.3, -s * 0.2, 2, 0, s * 0.3, s * 1.1); g.addColorStop(0, '#fff'); g.addColorStop(0.35, col); g.addColorStop(1, '#10223a'); c.fillStyle = g; c.beginPath(); c.arc(0, s * 0.4, s * 1.1, 0, 6.3); c.fill(); break; }
    case 'tag': c.beginPath(); c.roundRect(-s * 0.9, -s * 0.3, s * 1.8, s * 2.2, 8); c.fill(); c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(-s * 0.6, s * 0.2, s * 1.2, 3); c.fillRect(-s * 0.6, s * 0.7, s * 0.9, 3); break;
    case 'star': c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? s * 0.55 : s * 1.3; c.lineTo(Math.cos(a) * r, s * 0.5 + Math.sin(a) * r); } c.closePath(); c.fill(); break;
    case 'skull': c.beginPath(); c.arc(0, s * 0.3, s * 1.0, 0, 6.3); c.fill(); c.fillRect(-s * 0.5, s * 1.0, s, s * 0.6); c.fillStyle = '#111'; c.beginPath(); c.arc(-s * 0.38, s * 0.3, s * 0.25, 0, 6.3); c.arc(s * 0.38, s * 0.3, s * 0.25, 0, 6.3); c.fill(); break;
    case 'gem': c.beginPath(); c.moveTo(0, -s * 0.5); c.lineTo(s * 1.0, s * 0.3); c.lineTo(0, s * 1.9); c.lineTo(-s * 1.0, s * 0.3); c.closePath(); c.fill(); c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 1.2; c.stroke(); c.beginPath(); c.moveTo(-s, s * 0.3); c.lineTo(s, s * 0.3); c.moveTo(0, -s * 0.5); c.lineTo(0, s * 1.9); c.stroke(); break;
    case 'bar': c.beginPath(); c.moveTo(-s * 1.3, s * 1.2); c.lineTo(-s * 0.9, -s * 0.2); c.lineTo(s * 0.9, -s * 0.2); c.lineTo(s * 1.3, s * 1.2); c.closePath(); c.fill(); c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(-s * 0.7, 0, s * 1.4, s * 0.25); break;
    default: break;
  }
  c.restore();
}
function drawEmote(c, w, h, look, rar) {
  const cx = w / 2, col = RARITY[rar].color; c.save(); c.strokeStyle = col; c.lineWidth = w * 0.045; c.lineCap = 'round'; c.shadowColor = col; c.shadowBlur = 10;
  const head = [cx, h * 0.28], neck = [cx, h * 0.38], hip = [cx, h * 0.66]; c.beginPath(); c.arc(head[0], head[1], w * 0.07, 0, 6.3); c.stroke();
  const L = (a, b) => { c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); };
  L(neck, hip); L(hip, [cx - w * 0.12, h * 0.9]); L(hip, [cx + w * 0.12, h * 0.9]);
  const arms = { wave: [[cx - w * 0.16, h * 0.55], [cx + w * 0.2, h * 0.24]], salute: [[cx - w * 0.16, h * 0.55], [cx + w * 0.1, h * 0.27]], point: [[cx - w * 0.14, h * 0.55], [cx + w * 0.3, h * 0.4]], flex: [[cx - w * 0.22, h * 0.3], [cx + w * 0.22, h * 0.3]], dance: [[cx - w * 0.22, h * 0.25], [cx + w * 0.22, h * 0.52]], spin: [[cx - w * 0.2, h * 0.45], [cx + w * 0.2, h * 0.45]] }[look.anim] || [[cx - w * 0.16, h * 0.55], [cx + w * 0.16, h * 0.55]];
  L(neck, arms[0]); L(neck, arms[1]);
  if (look.anim === 'spin') { c.globalAlpha = 0.5; c.beginPath(); c.arc(cx, h * 0.55, w * 0.3, 0.3, 5.2); c.stroke(); }
  c.restore();
}
function drawPack(c, w, h, pack) {
  const col = pack.color; c.save(); c.translate(w / 2, h * 0.52); c.shadowColor = col; c.shadowBlur = 22;
  const cw = w * 0.42, ch = h * 0.58; for (let i = -1; i <= 1; i++) { c.save(); c.rotate(i * 0.16); c.translate(i * w * 0.07, 0); const g = c.createLinearGradient(0, -ch / 2, 0, ch / 2); g.addColorStop(0, col); g.addColorStop(1, '#10151c'); c.fillStyle = g; c.beginPath(); c.roundRect(-cw / 2, -ch / 2, cw, ch, 8); c.fill(); c.shadowBlur = 0; c.strokeStyle = 'rgba(255,255,255,.4)'; c.lineWidth = 2; c.stroke(); c.restore(); }
  c.fillStyle = 'rgba(255,255,255,.9)'; c.font = `800 ${h * 0.2}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.shadowBlur = 0; c.fillText('FP', 0, 4); c.restore();
}

// item: Eintrag aus ITEMS; liefert eine Daten-URL (gecacht)
export function itemIcon(item, w = 220, h = 150) {
  const key = item.id + '@' + w; if (cache.has(key)) return cache.get(key);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d'); const col = RARITY[item.rarity].color; bg(c, w, h, col);
  const l = item.look;
  if (item.cat === 'wskin') drawWeapon(c, w, h, l, item.id.length * 97); else if (item.cat === 'cskin') drawChar(c, w, h, l); else if (item.cat === 'outfit') drawOutfit(c, w, h, l);
  else if (item.cat === 'charm') drawCharm(c, w, h, l); else if (item.cat === 'emote') drawEmote(c, w, h, l, item.rarity);
  const url = cv.toDataURL('image/png'); cache.set(key, url); return url;
}
export function packIcon(pack, w = 220, h = 150) {
  const key = 'pack_' + pack.id + w; if (cache.has(key)) return cache.get(key);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d'); bg(c, w, h, pack.color); drawPack(c, w, h, pack);
  const url = cv.toDataURL('image/png'); cache.set(key, url); return url;
}

// ---------------------------------------------------------------- Profilbilder (Vektor, nur die ID wird gespeichert)
const AV = [['#ff9b2e', 'chev'], ['#4fc3f7', 'hex'], ['#66d98c', 'cross'], ['#ef5350', 'bolt'], ['#b388ff', 'dia'], ['#ffd54f', 'star'], ['#26c6da', 'chev'], ['#ff7043', 'hex'], ['#9ccc65', 'bolt'], ['#ec407a', 'cross'], ['#8fa3bf', 'dia'], ['#f3f5f8', 'star']];
const EMBLEM = {
  chev: c => `<path d="M22 58 L50 30 L78 58 L78 72 L50 44 L22 72Z" fill="${c}"/><path d="M30 76 L50 56 L70 76" fill="none" stroke="${c}" stroke-width="5" opacity=".55"/>`,
  hex: c => `<polygon points="50,20 76,35 76,65 50,80 24,65 24,35" fill="none" stroke="${c}" stroke-width="6"/><polygon points="50,36 63,44 63,58 50,66 37,58 37,44" fill="${c}"/>`,
  cross: c => `<circle cx="50" cy="50" r="23" fill="none" stroke="${c}" stroke-width="5"/><path d="M50 14V36M50 64V86M14 50H36M64 50H86" stroke="${c}" stroke-width="5"/><circle cx="50" cy="50" r="4" fill="${c}"/>`,
  bolt: c => `<path d="M56 14 L28 54 H46 L40 86 L72 42 H53Z" fill="${c}"/>`,
  dia: c => `<path d="M50 14 L82 50 L50 86 L18 50Z" fill="none" stroke="${c}" stroke-width="6"/><path d="M50 32 L66 50 L50 68 L34 50Z" fill="${c}"/>`,
  star: c => `<path d="M50 14 L58 40 L86 40 L63 56 L72 84 L50 67 L28 84 L37 56 L14 40 L42 40Z" fill="${c}"/>`,
};
export function avatarIcon(id, size = 96) {
  const key = 'av_' + id + size; if (cache.has(key)) return cache.get(key);
  const [col, em] = AV[Math.max(0, Number(String(id).slice(1)) - 1)] || AV[0];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b2431"/><stop offset="1" stop-color="#0b0f15"/></linearGradient><radialGradient id="r" cx=".5" cy=".5" r=".6"><stop offset="0" stop-color="${col}" stop-opacity=".38"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></radialGradient></defs><rect width="100" height="100" fill="url(#g)"/><rect width="100" height="100" fill="url(#r)"/>${EMBLEM[em](col)}<path d="M4 20V4H20M80 4H96V20M96 80V96H80M20 96H4V80" fill="none" stroke="${col}" stroke-width="2" opacity=".7"/></svg>`;
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); cache.set(key, url); return url;
}
