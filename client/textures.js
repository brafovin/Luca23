// Prozedurale PBR-Texturen (Albedo + Normal + Roughness) – kachelbar, ohne externe Assets
import * as THREE from 'three';

// ---------------------------------------------------------------- Rauschen (kachelbar)
function hash(x, y, s) { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y, p, s) { // x,y in Gitter-Einheiten, Periode p
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % p) + p) % p, x1 = (x0 + 1) % p, y0 = ((yi % p) + p) % p, y1 = (y0 + 1) % p;
  const a = hash(x0, y0, s), b = hash(x1, y0, s), c = hash(x0, y1, s), d = hash(x1, y1, s);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
// fbm über u,v in [0,1) mit Grundfrequenz f (ganzzahlig → kachelbar)
function fbm(u, v, f, oct, s) { let a = 0.5, t = 0, n = 0; for (let o = 0; o < oct; o++) { const p = f << o; t += a * vnoise(u * p, v * p, p, s + o * 17); n += a; a *= 0.5; } return t / n; }
const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;
const mix = (a, b, t) => a + (b - a) * t;
function rgb(hex) { return [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255]; }
function mixc(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

// ---------------------------------------------------------------- Generatoren
// Jeder liefert pro Pixel {c:[r,g,b] 0..1 (sRGB), h: Höhe 0..1, r: Roughness-Faktor 0..1 (1 = Materialwert)}
const G = {
  concrete: (u, v) => {
    const m = fbm(u, v, 3, 5, 1), g = fbm(u, v, 64, 2, 9), pit = fbm(u, v, 48, 2, 5), cl = fbm(u, v, 8, 3, 33);
    let k = 0.58 + (m - 0.5) * 0.22 + (g - 0.5) * 0.08 + (cl - 0.5) * 0.08;
    const pitM = pit > 0.74 ? (pit - 0.74) * 5 : 0; k -= pitM * 0.25;
    // Schalungsfugen + Ankerlöcher
    const fx = Math.abs((u * 2 % 1) - 0.0), fy = Math.abs((v * 2 % 1) - 0.0); let seam = 0;
    if (fx < 0.004 || fy < 0.004) seam = 1;
    const hx = (u * 2 + 0.25) % 1 - 0.5, hy = (v * 2 + 0.25) % 1 - 0.5; const hole = Math.hypot(hx - 0.0, hy - 0.0) < 0.012 ? 1 : 0;
    const streak = fbm(u * 6, v * 0.5, 4, 3, 77); k -= Math.max(0, streak - 0.55) * 0.18;
    const c = k - seam * 0.10 - hole * 0.18;
    return { c: [c * 0.97, c * 0.97, c * 0.94], h: clamp01(0.55 + (g - 0.5) * 0.2 - pitM * 0.22 - seam * 0.3 - hole * 0.4), r: 0.88 + (m - 0.5) * 0.2 };
  },
  plaster: (u, v) => {
    const w = fbm(u, v, 4, 3, 2), s = fbm(u + w * 0.04, v + w * 0.04, 24, 3, 4), sp = fbm(u, v, 96, 1, 8);
    const k = 0.80 + (w - 0.5) * 0.10 + (s - 0.5) * 0.06 + (sp - 0.5) * 0.05;
    return { c: [k, k * 0.985, k * 0.94], h: clamp01(0.5 + (s - 0.5) * 0.9 + (sp - 0.5) * 0.4), r: 0.92 };
  },
  brick: (u, v) => {
    const rows = 12, cols = 4, ry = v * rows, row = Math.floor(ry), off = row % 2 ? 0.5 : 0, cx = u * cols + off, col = Math.floor(cx);
    const fx = cx - col, fy = ry - row; const mx = 0.035, my = 0.09;
    const inMortar = fx < mx || fx > 1 - mx || fy < my || fy > 1 - my;
    const seed = hash(((col % cols) + cols) % cols, row, 11), n = fbm(u, v, 32, 3, 21), n2 = fbm(u, v, 128, 1, 6);
    if (inMortar) { const k = 0.50 + (n2 - 0.5) * 0.2; return { c: [k, k * 0.98, k * 0.93], h: 0.12 + n2 * 0.12, r: 1 }; }
    const tone = seed * 0.5 + n * 0.5; const base = mixc(rgb(0x8c3d2b), rgb(0xb3573a), tone);
    const dark = mixc(base, rgb(0x4a2a22), Math.max(0, fbm(u, v, 16, 2, 91) - 0.6) * 1.2);
    const edge = Math.min(fx - mx, 1 - mx - fx, fy - my, 1 - my - fy); const chip = edge < 0.05 ? (1 - edge / 0.05) * (n2 > 0.55 ? 0.5 : 0.15) : 0;
    const g = 0.92 + (n2 - 0.5) * 0.3;
    return { c: [dark[0] * g, dark[1] * g, dark[2] * g], h: clamp01(0.72 + (n2 - 0.5) * 0.25 - chip * 0.4), r: 0.85 };
  },
  stone: (u, v) => {
    const n = fbm(u, v, 6, 5, 3), s = fbm(u, v, 40, 2, 7), vein = Math.abs(fbm(u, v, 5, 4, 44) - 0.5);
    const k = 0.66 + (n - 0.5) * 0.16 + (s - 0.5) * 0.06 - (vein < 0.012 ? 0.05 : 0);
    return { c: [k * 1.0, k * 0.98, k * 0.93], h: clamp01(0.5 + (n - 0.5) * 0.6 + (s - 0.5) * 0.3), r: 0.8 };
  },
  paving: (u, v) => { // Steinplatten mit Fugen
    const n = 3, fx = u * n % 1, fy = v * n % 1, id = hash(Math.floor(u * n), Math.floor(v * n), 5);
    const grout = fx < 0.02 || fy < 0.02 || fx > 0.98 || fy > 0.98;
    const nn = fbm(u, v, 24, 4, 12), cl = fbm(u, v, 6, 3, 19);
    const k = grout ? 0.32 + nn * 0.1 : 0.58 + (id - 0.5) * 0.12 + (nn - 0.5) * 0.18 + (cl - 0.5) * 0.1;
    return { c: [k, k * 0.98, k * 0.95], h: grout ? 0.1 : 0.6 + (nn - 0.5) * 0.3, r: grout ? 1 : 0.85 };
  },
  gravel: (u, v) => {
    const a = fbm(u, v, 96, 2, 3), b = fbm(u, v, 32, 3, 8), c = hash(Math.floor(u * 160), Math.floor(v * 160), 31);
    const k = 0.38 + (a - 0.5) * 0.3 + (c - 0.5) * 0.25 + (b - 0.5) * 0.1;
    return { c: [k, k * 0.97, k * 0.92], h: clamp01(0.4 + a * 0.6 + c * 0.2), r: 0.95 };
  },
  roof: (u, v) => {
    const a = fbm(u, v, 64, 3, 5), b = fbm(u, v, 6, 3, 9); const k = 0.34 + (a - 0.5) * 0.1 + (b - 0.5) * 0.08;
    return { c: [k, k, k * 1.02], h: clamp01(0.5 + (a - 0.5) * 0.4), r: 0.95 };
  },
  wood: (u, v) => { // Planken mit Maserung
    const planks = 4, pv = v * planks, pid = Math.floor(pv), fy = pv - pid, seed = hash(pid, 1, 3);
    const warp = fbm(u, v, 3, 3, 40 + pid) * 0.9, ring = (fbm(u * 0.5, fy * 14 + warp * 3, 4, 4, 7 + pid * 5) * 22) % 1;
    const grain = fbm(u, fy * 3, 24, 3, 17 + pid); const fine = fbm(u, v, 200, 1, 2);
    let k = 0.42 + ring * 0.22 + (grain - 0.5) * 0.2 + (fine - 0.5) * 0.06 + (seed - 0.5) * 0.12;
    const knot = Math.hypot((u * 1 % 1 - (0.3 + seed * 0.4)) * 6, (fy - 0.5) * 3); const kn = knot < 0.9 && seed > 0.55 ? (1 - knot / 0.9) * 0.25 : 0;
    k -= kn; const gap = fy < 0.012 || fy > 0.988;
    const base = mixc(rgb(0x5a3720), rgb(0x9c7448), clamp01(k * 1.15));
    const f = gap ? 0.35 : 1;
    return { c: [base[0] * f, base[1] * f, base[2] * f], h: gap ? 0.1 : clamp01(0.55 + (ring - 0.5) * 0.12 + (grain - 0.5) * 0.15 - kn), r: 0.72 + ring * 0.2 };
  },
  parquet: (u, v) => { // Stäbchen im Verband
    const n = 8, row = Math.floor(v * n), fy = v * n - row, off = (row % 2) * 0.25, cx = (u * 2 + off) % 1, cid = Math.floor(u * 2 + off), seed = hash(cid, row, 9);
    const gx = cx < 0.01 || cx > 0.99, gy = fy < 0.04 || fy > 0.96;
    const grain = fbm(u * 0.6, fy * 3 + row, 6, 4, 13 + row), ring = (fbm(cx * 2, fy * 10 + seed * 5, 4, 3, 5) * 10) % 1;
    const base = mixc(rgb(0x5c3b22), rgb(0x8d6a47), clamp01(0.3 + seed * 0.4 + (grain - 0.5) * 0.5 + (ring - 0.5) * 0.15));
    const f = (gx || gy) ? 0.45 : 1; return { c: [base[0] * f, base[1] * f, base[2] * f], h: (gx || gy) ? 0.15 : 0.6 + (grain - 0.5) * 0.1, r: 0.55 + (seed - 0.5) * 0.15 };
  },
  metal: (u, v) => { // gebürstet
    const b = fbm(u * 0.04 + 0.0, v, 4, 1, 1) * 0.0 + vnoise(u * 3, v * 300, 300, 5) * 0.5 + vnoise(u * 7, v * 500, 500, 7) * 0.5; const m = fbm(u, v, 3, 3, 6);
    const sc = hash(Math.floor(v * 400), 3, 8) > 0.985 ? 0.12 : 0;
    const k = 0.50 + (b - 0.5) * 0.18 + (m - 0.5) * 0.12 + sc;
    return { c: [k * 0.96, k * 0.98, k], h: clamp01(0.5 + (b - 0.5) * 0.3), r: 0.7 + (m - 0.5) * 0.5 + (1 - b) * 0.2 };
  },
  steel: (u, v) => { // Stahlplatte mit Nieten und Rand
    const m = fbm(u, v, 4, 4, 3), b = vnoise(u * 2, v * 260, 260, 4); let k = 0.52 + (m - 0.5) * 0.2 + (b - 0.5) * 0.1;
    const e = Math.min(u, v, 1 - u, 1 - v); let h = 0.55, dk = 0; if (e < 0.012) { dk = 0.25; h = 0.2; }
    const rv = (px, py) => Math.hypot(u - px, v - py) < 0.018; if (rv(0.06, 0.06) || rv(0.94, 0.06) || rv(0.06, 0.94) || rv(0.94, 0.94) || rv(0.5, 0.06) || rv(0.5, 0.94)) { k += 0.1; h = 0.9; }
    return { c: [(k - dk) * 0.94, (k - dk) * 0.97, (k - dk)], h, r: 0.6 + (m - 0.5) * 0.4 };
  },
  fabric: (u, v) => {
    const w = 80, a = Math.sin(u * w * 6.283) * Math.sin(v * w * 6.283), n = fbm(u, v, 5, 3, 7), f = fbm(u, v, 128, 1, 3);
    const k = 0.62 + a * 0.06 + (n - 0.5) * 0.14 + (f - 0.5) * 0.08; return { c: [k * 0.85, k * 0.9, k], h: clamp01(0.5 + a * 0.3 + (f - 0.5) * 0.3), r: 1 };
  },
  carpet: (u, v) => {
    const a = fbm(u, v, 128, 2, 3), b = fbm(u, v, 6, 3, 9), k = 0.48 + (a - 0.5) * 0.28 + (b - 0.5) * 0.14;
    return { c: [k, k * 0.98, k * 1.02], h: clamp01(0.4 + a * 0.6), r: 1 };
  },
  tile: (u, v) => {
    const n = 4, fx = u * n % 1, fy = v * n % 1, id = hash(Math.floor(u * n), Math.floor(v * n), 4), grout = fx < 0.018 || fy < 0.018;
    const nn = fbm(u, v, 20, 3, 3), sp = fbm(u, v, 160, 1, 8);
    const k = grout ? 0.42 + nn * 0.08 : 0.72 + (id - 0.5) * 0.06 + (nn - 0.5) * 0.08 + (sp - 0.5) * 0.04;
    return { c: [k * 0.97, k, k * 1.02], h: grout ? 0.1 : 0.6 + (nn - 0.5) * 0.06, r: grout ? 0.9 : 0.45 + (nn - 0.5) * 0.2 };
  },
  lab: (u, v) => { // Epoxid mit Linien
    const n = fbm(u, v, 10, 3, 5), sp = fbm(u, v, 128, 1, 8), ln = (Math.abs(u * 2 % 1 - 0.5) > 0.488 || Math.abs(v * 2 % 1 - 0.5) > 0.488) ? 1 : 0;
    const k = 0.78 + (n - 0.5) * 0.08 + (sp - 0.5) * 0.04 - ln * 0.18; return { c: [k * 0.96, k * 0.99, k], h: ln ? 0.3 : 0.55, r: 0.4 + (n - 0.5) * 0.2 };
  },
  metalfloor: (u, v) => { // Riffelblech
    const n = 8, fx = (u * n) % 1, fy = (v * n) % 1, d1 = Math.abs(fx - 0.5) < 0.38 && Math.abs(fy - 0.12) < 0.05 ? 1 : 0, d2 = Math.abs(fy - 0.5) < 0.38 && Math.abs(fx - 0.62) < 0.05 ? 1 : 0, rb = (d1 || d2) ? 1 : 0;
    const w = fbm(u, v, 12, 3, 4); const k = 0.40 + (w - 0.5) * 0.15 + rb * 0.1; return { c: [k, k * 1.02, k * 1.06], h: rb ? 0.9 : 0.4, r: 0.55 };
  },
  asphalt: (u, v) => {
    const a = fbm(u, v, 128, 2, 3), s = hash(Math.floor(u * 256), Math.floor(v * 256), 5), b = fbm(u, v, 5, 4, 9), crack = Math.abs(fbm(u, v, 7, 3, 61) - 0.5) < 0.006 ? 1 : 0;
    const k = 0.20 + (a - 0.5) * 0.12 + (b - 0.5) * 0.09 + (s > 0.93 ? 0.18 : 0) - crack * 0.1;
    return { c: [k, k, k * 1.03], h: clamp01(0.45 + a * 0.5 + (s > 0.93 ? 0.2 : 0) - crack * 0.4), r: 0.9 - (b - 0.5) * 0.2 };
  },
  grass: (u, v) => {
    const a = fbm(u, v, 128, 2, 3), b = fbm(u, v, 6, 4, 9), c2 = fbm(u, v, 24, 3, 14); const t = clamp01(0.3 + b * 0.7);
    const col = mixc(rgb(0x2d4a1f), rgb(0x587a34), t); const f = 0.75 + (a - 0.5) * 0.6 + (c2 - 0.5) * 0.3;
    return { c: [col[0] * f, col[1] * f, col[2] * f], h: clamp01(0.3 + a * 0.7), r: 1 };
  },
  hedge: (u, v) => {
    const a = fbm(u, v, 64, 3, 3), b = fbm(u, v, 12, 3, 8), lf = hash(Math.floor(u * 90), Math.floor(v * 90), 3);
    const col = mixc(rgb(0x1f3a18), rgb(0x4a7a30), clamp01(a * 0.8 + lf * 0.3)); const f = 0.6 + b * 0.6;
    return { c: [col[0] * f, col[1] * f, col[2] * f], h: clamp01(0.3 + a * 0.5 + lf * 0.3), r: 1 };
  },
  server: (u, v) => {
    const row = Math.floor(v * 16), fy = v * 16 - row, fx = u; let k = 0.10, ledc = null;
    if (fy > 0.12 && fy < 0.88 && fx > 0.05 && fx < 0.95) { k = 0.16 + hash(row, 1, 2) * 0.04; if (fx > 0.8 && fx < 0.9 && fy > 0.4 && fy < 0.6) ledc = hash(row, 5, 6) > 0.5 ? [0.1, 0.9, 0.3] : [0.9, 0.5, 0.1]; if (fx > 0.1 && fx < 0.7 && Math.abs(fy - 0.5) < 0.3 && ((fx * 60) | 0) % 2 === 0) k *= 0.6; }
    const g = fbm(u, v, 32, 2, 3); k += (g - 0.5) * 0.02; return { c: ledc || [k, k * 1.02, k * 1.08], h: 0.5, r: 0.5 };
  },
  container: (u, v) => {
    const rib = Math.sin(u * 40 * 6.283) * 0.5 + 0.5, w = fbm(u, v, 5, 4, 3), rust = Math.max(0, fbm(u, v, 9, 4, 22) - 0.6) * 2, scr = vnoise(u * 4, v * 200, 200, 3);
    let k = 0.62 + (w - 0.5) * 0.2 - rust * 0.25 + (scr - 0.5) * 0.06; k += (rib - 0.5) * 0.06;
    return { c: [k, k * 0.98 - rust * 0.05, k * 0.96 - rust * 0.12], h: clamp01(rib * 0.8 + 0.1), r: 0.6 + rust * 0.3 };
  },
  crate: (u, v) => {
    const pl = Math.floor(v * 4), fy = v * 4 - pl, seed = hash(pl, 2, 4); const g = fbm(u, fy * 3 + pl, 16, 3, 3 + pl), ring = (fbm(u * 0.6, fy * 10, 4, 3, 7 + pl) * 12) % 1;
    const frame = u < 0.08 || u > 0.92 || v < 0.06 || v > 0.94; const base = mixc(rgb(0x7a5530), rgb(0xb18a56), clamp01(0.3 + seed * 0.35 + (g - 0.5) * 0.5 + ring * 0.12)); const gap = fy < 0.02 || fy > 0.98; const f = gap ? 0.3 : frame ? 0.8 : 1;
    return { c: [base[0] * f, base[1] * f, base[2] * f], h: gap ? 0.1 : frame ? 0.8 : 0.55 + (g - 0.5) * 0.15, r: 0.85 };
  },
  paint: (u, v) => { const n = fbm(u, v, 16, 3, 3), w = fbm(u, v, 64, 2, 8); const k = 0.9 - Math.max(0, w - 0.6) * 0.4 + (n - 0.5) * 0.05; return { c: [k, k, k], h: 0.5, r: 0.8 }; },
};
G.leather = (u, v) => { const n = fbm(u, v, 48, 3, 4), c = Math.abs(fbm(u, v, 24, 2, 9) - 0.5) < 0.05 ? 1 : 0; const k = 0.5 + (n - 0.5) * 0.25 - c * 0.15; return { c: [k, k * 0.9, k * 0.85], h: clamp01(0.55 + (n - 0.5) * 0.4 - c * 0.3), r: 0.8 }; };

// Feste Farbbasis je Textur (multipliziert mit Material-color)
function genKey(name) { return G[name] ? name : 'concrete'; }

// ---------------------------------------------------------------- Canvas-Helfer
function mk(size) { const c = document.createElement('canvas'); c.width = c.height = size; return [c, c.getContext('2d')]; }
function toTex(c, srgb, aniso) {
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
const sets = new Map();
// Liefert { map, normalMap, roughnessMap } – wird beim ersten Zugriff erzeugt
export function texSet(name, size = 512, aniso = 8, normalStrength = 1.0) {
  const key = name + size + '_' + normalStrength; if (sets.has(key)) return sets.get(key);
  const gname = genKey(name), gen = G[gname], S = size;
  const [ca, xa] = mk(S), [cn, xn] = mk(S), [cr, xr] = mk(S);
  const ia = xa.createImageData(S, S), inn = xn.createImageData(S, S), ir = xr.createImageData(S, S);
  const H = new Float32Array(S * S), da = ia.data, dr = ir.data;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const p = gen((x + 0.5) / S, (y + 0.5) / S), i = y * S + x, o = i * 4; H[i] = p.h;
    da[o] = clamp01(p.c[0]) * 255; da[o + 1] = clamp01(p.c[1]) * 255; da[o + 2] = clamp01(p.c[2]) * 255; da[o + 3] = 255;
    const r = clamp01(p.r) * 255; dr[o] = dr[o + 1] = dr[o + 2] = r; dr[o + 3] = 255;
  }
  const dn = inn.data, k = normalStrength * S / 300;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const xl = (x + S - 1) % S, xr2 = (x + 1) % S, yu = (y + S - 1) % S, yd = (y + 1) % S;
    const dx = (H[y * S + xr2] - H[y * S + xl]) * k, dy = (H[yd * S + x] - H[yu * S + x]) * k; const il = 1 / Math.hypot(dx, dy, 1), o = (y * S + x) * 4;
    dn[o] = (-dx * il * 0.5 + 0.5) * 255; dn[o + 1] = (-dy * il * 0.5 + 0.5) * 255; dn[o + 2] = (il * 0.5 + 0.5) * 255; dn[o + 3] = 255;
  }
  xa.putImageData(ia, 0, 0); xn.putImageData(inn, 0, 0); xr.putImageData(ir, 0, 0);
  const res = { map: toTex(ca, true, aniso), normalMap: toTex(cn, false, aniso), roughnessMap: toTex(cr, false, aniso) };
  sets.set(key, res); return res;
}

// ---------------------------------------------------------------- Decals / Sprites (Canvas)
const SPR = {
  hole(ctx, S) { const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2); g.addColorStop(0, 'rgba(0,0,0,0.95)'); g.addColorStop(0.3, 'rgba(8,8,8,0.85)'); g.addColorStop(0.55, 'rgba(30,28,26,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1; for (let i = 0; i < 7; i++) { const a = i * 0.9 + 0.3, r = S * (0.3 + 0.18 * ((i * 37) % 5) / 5); ctx.beginPath(); ctx.moveTo(S / 2, S / 2); ctx.lineTo(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r); ctx.stroke(); } },
  soft(ctx, S) { const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, S, S); },
  smoke(ctx, S) { const img = ctx.createImageData(S, S), d = img.data; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S, v = y / S, r = Math.hypot(u - 0.5, v - 0.5) * 2, n = fbm(u, v, 4, 4, 17), a = clamp01((1 - r) * 1.6) * clamp01(0.25 + n * 1.1); const o = (y * S + x) * 4; d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = a * a * 255; } ctx.putImageData(img, 0, 0); },
  drop(ctx, S) { ctx.clearRect(0, 0, S, S); const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2); g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, S, S); },
};
const cache = new Map();
export function tex(name, size = 256, aniso = 8) {
  const key = name + size; if (cache.has(key)) return cache.get(key);
  let t;
  if (SPR[name]) { const [c, ctx] = mk(size); SPR[name](ctx, size); t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; }
  else t = texSet(name, size, aniso).map;
  cache.set(key, t); return t;
}
// Höhen-/Bump-Textur (Kompatibilität): Normalmap-Set wird bevorzugt, siehe texSet()
export function bump(name, size = 256) { return texSet(name, size).roughnessMap; }
