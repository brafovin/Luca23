// Prozedurale Texturen (Canvas) – keine externen Assets nötig
import * as THREE from 'three';

function rng(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
function mk(size) { const c = document.createElement('canvas'); c.width = c.height = size; return [c, c.getContext('2d')]; }

function noiseFill(ctx, size, r, amt, base = 128, grain = 1) {
  const img = ctx.getImageData(0, 0, size, size), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  ctx.putImageData(img, 0, 0);
}
function blotches(ctx, size, r, n, rad, col, a) {
  for (let i = 0; i < n; i++) { const x = r() * size, y = r() * size, rr = rad * (0.4 + r()); const g = ctx.createRadialGradient(x, y, 0, x, y, rr); g.addColorStop(0, col.replace('A', a * r())); g.addColorStop(1, col.replace('A', 0)); ctx.fillStyle = g; for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) { ctx.save(); ctx.translate(ox, oy); ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2); ctx.restore(); } }
}

const GEN = {
  plaster(ctx, S, r) { ctx.fillStyle = '#d8d2c2'; ctx.fillRect(0, 0, S, S); blotches(ctx, S, r, 40, 90, 'rgba(120,110,90,A)', 0.18); blotches(ctx, S, r, 30, 60, 'rgba(255,255,255,A)', 0.25); noiseFill(ctx, S, r, 18); },
  brick(ctx, S, r) {
    ctx.fillStyle = '#7d756b'; ctx.fillRect(0, 0, S, S);
    const rows = 12, bh = S / rows, bw = S / 4;
    for (let j = 0; j < rows; j++) for (let i = -1; i < 5; i++) {
      const x = i * bw + (j % 2 ? bw / 2 : 0) + 2, y = j * bh + 2; const t = r();
      ctx.fillStyle = `rgb(${150 + t * 50 | 0},${68 + t * 28 | 0},${52 + t * 20 | 0})`; ctx.fillRect(x, y, bw - 4, bh - 4);
      ctx.fillStyle = `rgba(0,0,0,${r() * 0.12})`; ctx.fillRect(x, y + bh * 0.55, bw - 4, bh * 0.4);
    }
    blotches(ctx, S, r, 20, 80, 'rgba(30,20,10,A)', 0.2); noiseFill(ctx, S, r, 26);
  },
  concrete(ctx, S, r) { ctx.fillStyle = '#9a9a96'; ctx.fillRect(0, 0, S, S); blotches(ctx, S, r, 60, 70, 'rgba(60,60,55,A)', 0.2); blotches(ctx, S, r, 40, 50, 'rgba(220,220,215,A)', 0.2); noiseFill(ctx, S, r, 30);
    ctx.strokeStyle = 'rgba(40,40,40,0.25)'; ctx.lineWidth = 2; ctx.strokeRect(0, 0, S, S); },
  roof(ctx, S, r) { ctx.fillStyle = '#4a4744'; ctx.fillRect(0, 0, S, S); blotches(ctx, S, r, 40, 80, 'rgba(0,0,0,A)', 0.3); noiseFill(ctx, S, r, 26); },
  wood(ctx, S, r) { ctx.fillStyle = '#7a5532'; ctx.fillRect(0, 0, S, S); for (let i = 0; i < 90; i++) { ctx.strokeStyle = `rgba(${30 + r() * 40 | 0},${15 + r() * 25 | 0},5,${0.15 + r() * 0.25})`; ctx.lineWidth = 1 + r() * 2; ctx.beginPath(); const y = r() * S; ctx.moveTo(0, y); ctx.bezierCurveTo(S * 0.3, y + (r() - 0.5) * 12, S * 0.6, y + (r() - 0.5) * 12, S, y + (r() - 0.5) * 6); ctx.stroke(); } noiseFill(ctx, S, r, 14); },
  crate(ctx, S, r) { ctx.fillStyle = '#9b7a4a'; ctx.fillRect(0, 0, S, S); for (let i = 0; i < 4; i++) { ctx.fillStyle = `rgba(0,0,0,${0.15 + r() * 0.1})`; ctx.fillRect(0, i * S / 4, S, 3); } ctx.strokeStyle = '#5b3f1e'; ctx.lineWidth = 10; ctx.strokeRect(5, 5, S - 10, S - 10); ctx.beginPath(); ctx.moveTo(10, 10); ctx.lineTo(S - 10, S - 10); ctx.moveTo(S - 10, 10); ctx.lineTo(10, S - 10); ctx.stroke(); noiseFill(ctx, S, r, 22); },
  metal(ctx, S, r) { ctx.fillStyle = '#6b6f73'; ctx.fillRect(0, 0, S, S); for (let i = 0; i < 160; i++) { ctx.strokeStyle = `rgba(${r() > 0.5 ? 255 : 0},${r() > 0.5 ? 255 : 0},255,${r() * 0.07})`; ctx.beginPath(); const y = r() * S; ctx.moveTo(0, y); ctx.lineTo(S, y + (r() - 0.5) * 4); ctx.stroke(); } blotches(ctx, S, r, 16, 60, 'rgba(70,40,20,A)', 0.2); noiseFill(ctx, S, r, 14); },
  steel(ctx, S, r) { ctx.fillStyle = '#7d8890'; ctx.fillRect(0, 0, S, S); ctx.strokeStyle = 'rgba(20,25,30,0.7)'; ctx.lineWidth = 4; ctx.strokeRect(6, 6, S - 12, S - 12); ctx.beginPath(); ctx.moveTo(6, S / 2); ctx.lineTo(S - 6, S / 2); ctx.moveTo(S / 2, 6); ctx.lineTo(S / 2, S - 6); ctx.stroke(); ctx.fillStyle = 'rgba(15,20,25,0.8)'; for (const [x, y] of [[20, 20], [S - 20, 20], [20, S - 20], [S - 20, S - 20], [S / 2, S / 2]]) { ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill(); } ctx.fillStyle = 'rgba(255,200,0,0.55)'; for (let i = 0; i < 8; i++) { ctx.save(); ctx.translate(10 + i * 30, 10); ctx.rotate(-0.8); ctx.fillRect(0, 0, 14, 5); ctx.restore(); } noiseFill(ctx, S, r, 18); },
  fabric(ctx, S, r) { ctx.fillStyle = '#4c5a6e'; ctx.fillRect(0, 0, S, S); for (let i = 0; i < S; i += 3) { ctx.fillStyle = `rgba(255,255,255,${r() * 0.04})`; ctx.fillRect(i, 0, 1, S); ctx.fillRect(0, i, S, 1); } noiseFill(ctx, S, r, 22); },
  parquet(ctx, S, r) { ctx.fillStyle = '#8a6238'; ctx.fillRect(0, 0, S, S); const n = 8, h = S / n; for (let j = 0; j < n; j++) for (let i = 0; i < 2; i++) { const t = r(); const x = i * S / 2 + (j % 2 ? S / 4 : 0) - S / 4; ctx.fillStyle = `rgb(${120 + t * 40 | 0},${80 + t * 30 | 0},${40 + t * 20 | 0})`; ctx.fillRect(x + 1, j * h + 1, S / 2 - 2, h - 2); ctx.fillRect(x + S, j * h + 1, S / 2 - 2, h - 2); } noiseFill(ctx, S, r, 14); },
  tile(ctx, S, r) { ctx.fillStyle = '#aab0b4'; ctx.fillRect(0, 0, S, S); const n = 4, h = S / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const t = r() * 14; ctx.fillStyle = `rgb(${196 + t | 0},${200 + t | 0},${202 + t | 0})`; ctx.fillRect(i * h + 2, j * h + 2, h - 4, h - 4); } noiseFill(ctx, S, r, 12); },
  carpet(ctx, S, r) { ctx.fillStyle = '#5d4a4f'; ctx.fillRect(0, 0, S, S); noiseFill(ctx, S, r, 40); blotches(ctx, S, r, 20, 80, 'rgba(0,0,0,A)', 0.18); },
  lab(ctx, S, r) { ctx.fillStyle = '#c8d2d6'; ctx.fillRect(0, 0, S, S); ctx.strokeStyle = 'rgba(70,90,100,0.5)'; ctx.lineWidth = 2; for (let i = 0; i <= S; i += S / 2) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, S); ctx.moveTo(0, i); ctx.lineTo(S, i); ctx.stroke(); } noiseFill(ctx, S, r, 10); },
  metalfloor(ctx, S, r) { ctx.fillStyle = '#50565b'; ctx.fillRect(0, 0, S, S); ctx.fillStyle = 'rgba(0,0,0,0.5)'; for (let j = 0; j < 12; j++) for (let i = 0; i < 12; i++) { ctx.beginPath(); ctx.arc(i * S / 12 + S / 24, j * S / 12 + S / 24, 4, 0, 7); ctx.fill(); } noiseFill(ctx, S, r, 16); },
  grass(ctx, S, r) { ctx.fillStyle = '#4c6b36'; ctx.fillRect(0, 0, S, S); for (let i = 0; i < 2600; i++) { ctx.strokeStyle = `rgba(${40 + r() * 50 | 0},${80 + r() * 60 | 0},${20 + r() * 30 | 0},0.5)`; const x = r() * S, y = r() * S; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (r() - 0.5) * 4, y - 3 - r() * 5); ctx.stroke(); } blotches(ctx, S, r, 20, 90, 'rgba(90,70,30,A)', 0.15); },
  asphalt(ctx, S, r) { ctx.fillStyle = '#3a3b3d'; ctx.fillRect(0, 0, S, S); noiseFill(ctx, S, r, 40); blotches(ctx, S, r, 30, 70, 'rgba(0,0,0,A)', 0.25); },
  server(ctx, S, r) { ctx.fillStyle = '#1b1f24'; ctx.fillRect(0, 0, S, S); for (let j = 0; j < 14; j++) { ctx.fillStyle = '#2a3038'; ctx.fillRect(10, 10 + j * 17, S - 20, 14); for (let i = 0; i < 6; i++) { ctx.fillStyle = r() > 0.5 ? '#3f9' : r() > 0.5 ? '#fa3' : '#37f'; ctx.fillRect(18 + i * 8, 15 + j * 17, 4, 4); } } },
  container(ctx, S, r) { ctx.fillStyle = '#9a3b2c'; ctx.fillRect(0, 0, S, S); for (let i = 0; i < S; i += 16) { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(i, 0, 3, S); ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(i + 3, 0, 3, S); } blotches(ctx, S, r, 30, 60, 'rgba(60,30,10,A)', 0.3); noiseFill(ctx, S, r, 18); },
  hedge(ctx, S, r) { ctx.fillStyle = '#2d4a24'; ctx.fillRect(0, 0, S, S); for (let i = 0; i < 1800; i++) { ctx.fillStyle = `rgba(${20 + r() * 50 | 0},${60 + r() * 70 | 0},${20 + r() * 30 | 0},0.7)`; ctx.fillRect(r() * S, r() * S, 5, 5); } },
  hole(ctx, S) { const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2); g.addColorStop(0, 'rgba(0,0,0,0.95)'); g.addColorStop(0.35, 'rgba(10,10,10,0.8)'); g.addColorStop(0.6, 'rgba(60,55,50,0.35)'); g.addColorStop(1, 'rgba(60,55,50,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, S, S); },
  soft(ctx, S) { const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, S, S); },
};

const cache = new Map();
export function tex(name, size = 256, aniso = 8) {
  const key = name + size; if (cache.has(key)) return cache.get(key);
  const [c, ctx] = mk(size); (GEN[name] || GEN.concrete)(ctx, size, rng(name.length * 7919 + size));
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  cache.set(key, t); return t;
}
// Graustufen-Bump aus der Farbtextur
export function bump(name, size = 256) {
  const key = 'b' + name + size; if (cache.has(key)) return cache.get(key);
  const src = tex(name, size).image; const [c, ctx] = mk(size); ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, size, size), d = img.data; for (let i = 0; i < d.length; i += 4) { const g = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; d[i] = d[i + 1] = d[i + 2] = g; } ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; cache.set(key, t); return t;
}
