// STRYKE – detaillierte prozedurale Props (Möbel, Technik, Fahrzeuge, Pflanzen, Deko)
// API: buildProp(kind, w, h, d, opts) -> THREE.Group | null
//   Ursprung = Mitte der Grundfläche, y=0 Boden, Vorderseite = +Z. Das Modell füllt die Box w×h×d.
//   Breite Möbel (desk, shelf, cabinet …) mit d > 1.25·w werden entlang Z gebaut, Vorderseite dann +X (rot 0).
//   Ausnahmen: tree/bush dürfen horizontal über die Kollisionsbox hinausragen (Krone).
//   Deko: Rückseite bei z=-d/2 (Wandseite), blickt nach +Z.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { pbr, solid, glass, emissive, sign, MATERIAL_DEFS } from './materials.js';

// ------------------------------------------------------------------ Hilfen
const gcache = new Map();
const cached = (key, fn) => { let g = gcache.get(key); if (!g) { g = fn(); gcache.set(key, g); } return g; };
const tcache = new Map();
function canvasTex(key, w, h, draw) {
  if (tcache.has(key)) return tcache.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; tcache.set(key, t); return t;
}
function rng(seed) { let s = (seed >>> 0) || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
const mr = (name, fb) => pbr(name && MATERIAL_DEFS[name] ? name : fb);
const q = n => Math.round(n * 1000) / 1000;

function boxUV(geo) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ay >= ax && ay >= az) uv.setXY(i, p.getX(i), p.getZ(i)); else if (ax >= az) uv.setXY(i, p.getZ(i), p.getY(i)); else uv.setXY(i, p.getX(i), p.getY(i));
  }
  return geo;
}
// Detailstufe der Möbel-Geometrie: 2 = volle Fasen (Hoch), 1 = nur sichtbare Fasen (Mittel), 0 = fast nur Quader (Niedrig).
// Winzige Fasen (< 2 cm) kosten ~100 Dreiecke pro Quader, sind aber ab 1 m Abstand unsichtbar – ein Stuhl hatte so 2.700 Dreiecke.
let DETAIL = 1;
export function setPropDetail(n) { DETAIL = n; }
function rboxGeo(sx, sy, sz, r) {
  r = Math.min(r, Math.min(sx, sy, sz) / 2 - 0.0005);
  const thr = DETAIL >= 2 ? 0.008 : DETAIL === 1 ? 0.02 : 0.04, seg = r > 0.035 && DETAIL >= 2 ? 2 : 1;
  return cached(`rb${DETAIL}_${q(sx)}_${q(sy)}_${q(sz)}_${q(r)}`, () => boxUV(r < thr ? new THREE.BoxGeometry(sx, sy, sz) : new RoundedBoxGeometry(sx, sy, sz, seg, r)));
}
function mesh(g, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m; }
// Box um Mittelpunkt
const bx = (g, mat, x, y, z, sx, sy, sz, r = 0.008, rx = 0, ry = 0, rz = 0) => mesh(g, rboxGeo(sx, sy, sz, r), mat, x, y, z, rx, ry, rz);
// Box mit Unterkante y0
const bb = (g, mat, x, y0, z, sx, sy, sz, r = 0.008, rx = 0, ry = 0, rz = 0) => mesh(g, rboxGeo(sx, sy, sz, r), mat, x, y0 + sy / 2, z, rx, ry, rz);
function cyl(g, mat, x, y, z, rt, rb, h, seg = 16, rx = 0, ry = 0, rz = 0) {
  if (DETAIL < 2 && Math.max(rt, rb) < 0.08) seg = Math.max(DETAIL ? 7 : 6, Math.round(seg * (DETAIL ? 0.65 : 0.5)));   // dünne Teile (Stuhlbeine, Schrauben …): weniger Segmente
  return mesh(g, cached(`cy${q(rt)}_${q(rb)}_${q(h)}_${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg, 1)), mat, x, y, z, rx, ry, rz);
}
function lathe(g, mat, pts, x = 0, y = 0, z = 0, seg = 24, key) {
  const k = key || 'lt' + pts.map(p => q(p[0]) + ',' + q(p[1])).join(';') + seg;
  return mesh(g, cached(k, () => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg)), mat, x, y, z);
}
function tube(g, mat, pts, r, seg = 24, rs = 6, closed = false) {
  const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), closed);
  const m = new THREE.Mesh(new THREE.TubeGeometry(curve, seg, r, rs, closed), mat); g.add(m); return m;
}
function rrShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
}
const dbl = {};
function foliageMat(tint) {
  const key = 'f' + tint; if (dbl[key]) return dbl[key];
  const m = pbr('foliage').clone(); m.color.setHex(tint); m.side = THREE.DoubleSide; m.bumpScale = 0.3; dbl[key] = m; return m;
}
function paint(color, rough = 0.28) {
  const key = 'paint' + color; if (dbl[key]) return dbl[key];
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.3 }); dbl[key] = m; return m;
}
const BLACK = () => solid(0x0f1012, 0.5, 0.1), DARK = () => solid(0x23262a, 0.45, 0.3), CHROME = () => pbr('chrome'), STEEL = () => solid(0x9ca2a7, 0.32, 0.9), WHITE = () => solid(0xe9e9e6, 0.45, 0);

// ------------------------------------------------------------------ Texturen
function screenTex(v) {
  return canvasTex('scr' + (v % 3), 512, 288, (c, W, H) => {
    if (v % 3 === 0) { // Desktop
      const gr = c.createLinearGradient(0, 0, W, H); gr.addColorStop(0, '#0a2748'); gr.addColorStop(1, '#2a7fc0'); c.fillStyle = gr; c.fillRect(0, 0, W, H);
      c.fillStyle = '#e8eef5'; c.fillRect(60, 40, 250, 170); c.fillStyle = '#3a6ea5'; c.fillRect(60, 40, 250, 18);
      c.fillStyle = '#c9d4e0'; for (let i = 0; i < 7; i++) c.fillRect(72, 70 + i * 18, 80 + (i * 37) % 150, 7);
      c.fillStyle = '#f4f6f8'; c.fillRect(260, 110, 190, 120); c.fillStyle = '#5c8f4a'; c.fillRect(260, 110, 190, 16);
      c.fillStyle = '#10141a'; c.fillRect(0, H - 22, W, 22); c.fillStyle = '#4aa3ff'; for (let i = 0; i < 6; i++) c.fillRect(8 + i * 30, H - 17, 20, 12);
    } else if (v % 3 === 1) { // Code
      c.fillStyle = '#16181d'; c.fillRect(0, 0, W, H); const r = rng(7);
      for (let i = 0; i < 26; i++) { const ind = (r() * 4 | 0) * 22; let x = 40 + ind; c.fillStyle = '#2a2e36'; c.fillRect(8, 10 + i * 10, 22, 6);
        for (let k = 0; k < 4; k++) { const w = 20 + r() * 70; c.fillStyle = ['#7ec3ff', '#e8b86a', '#9bd16b', '#c792ea', '#d0d4dc'][r() * 5 | 0]; c.fillRect(x, 10 + i * 10, w, 6); x += w + 8; } }
    } else { // Dashboard
      c.fillStyle = '#0d1b26'; c.fillRect(0, 0, W, H); c.strokeStyle = '#2f9d7a'; c.lineWidth = 3; c.beginPath(); const r = rng(3);
      for (let i = 0; i < 40; i++) { const x = 20 + i * 11, y = 90 + Math.sin(i * 0.4) * 30 + r() * 20; i ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke();
      c.fillStyle = '#e8a23a'; for (let i = 0; i < 12; i++) c.fillRect(30 + i * 36, 250 - r() * 70, 22, 70);
      c.fillStyle = '#243746'; c.fillRect(20, 20, 150, 28); c.fillRect(190, 20, 150, 28);
    }
  });
}
function keyboardTex() {
  return canvasTex('kbd', 512, 160, (c, W, H) => {
    c.fillStyle = '#26282c'; c.fillRect(0, 0, W, H); const rows = [14, 14, 13, 12, 8];
    rows.forEach((n, j) => { const kw = (W - 24) / 14.2; let x = 12; for (let i = 0; i < n; i++) { const ww = j === 4 && i === 3 ? kw * 6 : kw; c.fillStyle = '#3b3e44'; c.fillRect(x + 1.5, 12 + j * 27, ww - 3, 22); c.fillStyle = '#4a4e55'; c.fillRect(x + 2.5, 13 + j * 27, ww - 5, 4); x += ww; } });
  });
}
function paintingTex(v) {
  return canvasTex('pic' + v, 256, 192, (c, W, H) => {
    const r = rng(11 + v * 5);
    if (v % 3 === 0) { const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#f0a060'); g.addColorStop(0.55, '#7a5a8a'); g.addColorStop(1, '#202840'); c.fillStyle = g; c.fillRect(0, 0, W, H); c.fillStyle = '#1b2236'; c.beginPath(); c.moveTo(0, H); for (let i = 0; i <= 8; i++) c.lineTo(i * W / 8, H * 0.6 + r() * 40); c.lineTo(W, H); c.fill(); }
    else if (v % 3 === 1) { c.fillStyle = '#e9e4d8'; c.fillRect(0, 0, W, H); for (let i = 0; i < 6; i++) { c.fillStyle = ['#2f4858', '#d1495b', '#edae49', '#00798c', '#30638e'][i % 5]; c.fillRect(r() * 180, r() * 130, 30 + r() * 70, 30 + r() * 60); } }
    else { c.fillStyle = '#1f3a3d'; c.fillRect(0, 0, W, H); for (let i = 0; i < 40; i++) { c.strokeStyle = `rgba(${150 + r() * 100 | 0},${200 + r() * 55 | 0},${180 + r() * 60 | 0},0.5)`; c.lineWidth = 1 + r() * 3; c.beginPath(); c.arc(r() * W, r() * H, 10 + r() * 60, 0, 6.28); c.stroke(); } }
  });
}
function whiteboardTex() {
  return canvasTex('wb', 512, 256, (c, W, H) => {
    c.fillStyle = '#f3f5f6'; c.fillRect(0, 0, W, H); const r = rng(5); c.lineCap = 'round';
    c.strokeStyle = '#2a63c4'; c.lineWidth = 3; c.beginPath(); c.moveTo(40, 50); c.lineTo(250, 50); c.stroke();
    for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(50, 90 + i * 30); c.lineTo(60 + r() * 220, 90 + i * 30 + r() * 6); c.stroke(); }
    c.strokeStyle = '#c4382a'; c.lineWidth = 3; c.strokeRect(320, 70, 150, 100); c.beginPath(); c.moveTo(320, 70); c.lineTo(470, 170); c.stroke();
    c.strokeStyle = '#1f8a4a'; c.beginPath(); c.arc(380, 200, 28, 0, 6.28); c.stroke();
  });
}
function clockTex() {
  return canvasTex('clk', 256, 256, (c, W) => {
    c.fillStyle = '#f2f1ec'; c.beginPath(); c.arc(128, 128, 126, 0, 6.28); c.fill(); c.fillStyle = '#16181b';
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; c.save(); c.translate(128, 128); c.rotate(a); c.fillRect(-3, -118, 6, i % 3 ? 16 : 28); c.restore(); }
  });
}
function exitTex() {
  return canvasTex('exit', 256, 128, (c, W, H) => {
    c.fillStyle = '#0a7a3a'; c.fillRect(0, 0, W, H); c.fillStyle = '#fff'; c.strokeStyle = '#fff'; c.lineWidth = 8; c.lineCap = 'round';
    c.beginPath(); c.arc(128, 36, 11, 0, 6.28); c.fill(); c.beginPath(); c.moveTo(112, 100); c.lineTo(124, 62); c.lineTo(146, 78); c.moveTo(124, 62); c.lineTo(104, 78); c.moveTo(124, 62); c.lineTo(146, 100); c.stroke();
    c.beginPath(); c.moveTo(190, 64); c.lineTo(235, 64); c.moveTo(220, 50); c.lineTo(236, 64); c.lineTo(220, 78); c.stroke();
    c.beginPath(); c.moveTo(70, 30); c.lineTo(70, 100); c.lineTo(36, 100); c.lineTo(36, 30); c.closePath(); c.stroke();
  });
}
function rugTex(v) {
  return canvasTex('rug' + v, 256, 256, (c, W) => {
    const cols = [['#5a2a2a', '#c9a45a', '#2a3a5a'], ['#2a4a5a', '#d8d2c0', '#8a3a3a']][v % 2];
    c.fillStyle = cols[0]; c.fillRect(0, 0, W, W); c.strokeStyle = cols[1]; c.lineWidth = 10; c.strokeRect(14, 14, W - 28, W - 28);
    c.strokeStyle = cols[2]; c.lineWidth = 6; c.strokeRect(34, 34, W - 68, W - 68);
    c.fillStyle = cols[1]; c.beginPath(); c.moveTo(128, 70); c.lineTo(186, 128); c.lineTo(128, 186); c.lineTo(70, 128); c.closePath(); c.fill();
    c.fillStyle = cols[0]; c.beginPath(); c.arc(128, 128, 20, 0, 6.28); c.fill();
    const r = rng(2); const im = c.getImageData(0, 0, W, W), d = im.data; for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * 24; d[i] += n; d[i + 1] += n; d[i + 2] += n; } c.putImageData(im, 0, 0);
  });
}
function posterTex(v) {
  return canvasTex('post' + (v % 3), 256, 360, (c, W, H) => {
    const r = rng(40 + v); const pal = [['#101820', '#f2aa4c'], ['#f4f0e6', '#1b4965'], ['#1c1c2b', '#e63946']][v % 3];
    c.fillStyle = pal[0]; c.fillRect(0, 0, W, H); c.fillStyle = pal[1]; c.fillRect(20, 20, W - 40, 12);
    c.beginPath(); c.arc(128, 150, 70, 0, 6.28); c.fill(); c.fillStyle = pal[0]; c.beginPath(); c.arc(150, 140, 60, 0, 6.28); c.fill();
    c.fillStyle = pal[1]; for (let i = 0; i < 5; i++) c.fillRect(30, 260 + i * 16, 60 + r() * 140, 6);
  });
}
function screenMat(v) {
  const key = 'screen' + (v % 3); if (dbl[key]) return dbl[key];
  const m = new THREE.MeshStandardMaterial({ color: 0x050505, emissive: 0xffffff, emissiveMap: screenTex(v), emissiveIntensity: 0.9, roughness: 0.15, metalness: 0 }); dbl[key] = m; return m;
}
function texMat(key, tex, rough = 0.7, extra = {}) { if (dbl[key]) return dbl[key]; const m = new THREE.MeshStandardMaterial({ map: tex, roughness: rough, ...extra }); dbl[key] = m; return m; }

// ------------------------------------------------------------------ Möbel
function desk(w, h, d, o) {
  const g = new THREE.Group(), top = mr(o.mat === 'wood' ? 'wood' : 'wood_light', 'wood_light'), pan = pbr('plastic_white');
  bb(g, top, 0, h - 0.035, 0, w, 0.035, d, 0.008);
  const sideH = h - 0.035;
  bb(g, pan, -w / 2 + 0.025, 0.02, -0.02, 0.03, sideH - 0.02, d - 0.1, 0.004);
  bb(g, pan, 0, 0.32, -d / 2 + 0.06, w - 0.5, 0.36, 0.02, 0.004);
  for (const sx of [-1, 1]) bb(g, DARK(), sx * (w / 2 - 0.025), 0, -0.02, 0.05, 0.02, d - 0.12, 0.004);
  // Schubladenblock rechts
  const pw = 0.42, px = w / 2 - pw / 2 - 0.02, ph = sideH - 0.04;
  bb(g, pan, px, 0.06, -0.03, pw, ph, d - 0.12, 0.006);
  for (let i = 0; i < 3; i++) {
    const fh = (ph - 0.04) / 3 - 0.008, y0 = 0.08 + i * (fh + 0.008);
    bb(g, top, px, y0, d / 2 - 0.085, pw - 0.03, fh, 0.018, 0.004);
    bb(g, CHROME(), px, y0 + fh - 0.045, d / 2 - 0.07, 0.16, 0.014, 0.014, 0.005);
  }
  cyl(g, BLACK(), -w * 0.25, h + 0.0, -d * 0.3, 0.032, 0.032, 0.008, 16);
  return g;
}
function deskL(w, h, d, o) {
  const g = new THREE.Group(), top = pbr('wood_light'), pan = pbr('plastic_white'), dm = d * 0.5, ww = w * 0.4;
  bb(g, top, 0, h - 0.035, -d / 2 + dm / 2, w, 0.035, dm, 0.008);
  bb(g, top, -w / 2 + ww / 2, h - 0.035, -d / 2 + dm + (d - dm) / 2, ww, 0.035, d - dm, 0.008);
  bb(g, pan, w / 2 - 0.025, 0.02, -d / 2 + dm / 2, 0.03, h - 0.055, dm - 0.06, 0.004);
  bb(g, pan, -w / 2 + ww - 0.03, 0.02, d / 2 - (d - dm) / 2, 0.03, h - 0.055, d - dm - 0.04, 0.004);
  bb(g, pan, -w / 2 + 0.03, 0.02, -d / 2 + dm / 2, 0.03, h - 0.055, dm - 0.06, 0.004);
  bb(g, pan, 0, 0.32, -d / 2 + 0.06, w - 0.4, 0.36, 0.02, 0.004);
  const px = w / 2 - 0.3;
  bb(g, pan, px, 0.06, -d / 2 + dm / 2, 0.4, h - 0.1, dm - 0.1, 0.006);
  for (let i = 0; i < 3; i++) { const fh = 0.185, y0 = 0.08 + i * 0.205; bb(g, top, px, y0, -d / 2 + dm - 0.055, 0.37, fh, 0.018, 0.004); bb(g, CHROME(), px, y0 + fh - 0.05, -d / 2 + dm - 0.04, 0.14, 0.014, 0.014, 0.005); }
  return g;
}
function conftable(w, h, d, o) {
  const g = new THREE.Group(), th = 0.05;
  const geo = cached(`ct${q(w)}_${q(d)}`, () => { const e = new THREE.ExtrudeGeometry(rrShape(w, d, Math.min(0.35, d * 0.3)), { depth: th, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, curveSegments: 8 }); e.rotateX(-Math.PI / 2); return boxUV(e), e; });
  const gm = geo.clone(); const p = gm.attributes.position; // UV world-planar
  const uv = gm.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getZ(i));
  mesh(g, gm, pbr('wood_dark'), 0, h - th - 0.006, 0);
  for (const sx of [-1, 1]) {
    bb(g, solid(0x24272c, 0.35, 0.8), sx * w * 0.3, 0.03, 0, 0.07, h - th - 0.04, d * 0.55, 0.01);
    bb(g, solid(0x24272c, 0.35, 0.8), sx * w * 0.3, 0, 0, 0.12, 0.03, d * 0.72, 0.012);
    bb(g, DARK(), sx * w * 0.3, h - th - 0.04, 0, 0.14, 0.03, d * 0.6, 0.006);
  }
  bb(g, DARK(), 0, h - th - 0.16, 0, w * 0.6, 0.06, 0.04, 0.006);
  for (let i = -1; i <= 1; i++) { bb(g, CHROME(), i * w * 0.2, h - 0.002, 0, 0.12, 0.004, 0.08, 0.01); bb(g, BLACK(), i * w * 0.2, h + 0.0, 0, 0.1, 0.002, 0.06, 0.005); bb(g, CHROME(), i * w * 0.2 + 0.07, h - 0.002, 0, 0.012, 0.005, 0.012, 0.003); }
  return g;
}
function reception(w, h, d, o) {
  const g = new THREE.Group(), wd = pbr('wood_dark'), stone = pbr('stone');
  bb(g, wd, 0, 0.06, d / 2 - 0.09, w, h - 0.1, 0.12, 0.01);                 // Frontpaneel
  bb(g, DARK(), 0, 0, d / 2 - 0.1, w - 0.04, 0.06, 0.2, 0.005);
  bb(g, stone, 0, h - 0.045, d / 2 - 0.15, w + 0.04, 0.045, 0.34, 0.01);     // hohe Ablage
  bb(g, wd, 0, 0.06, -d / 2 + 0.03, w - 0.06, 0.69, 0.06, 0.006);
  for (const sx of [-1, 1]) bb(g, wd, sx * (w / 2 - 0.03), 0.06, -0.06, 0.06, h - 0.1, d - 0.2, 0.008);
  bb(g, pbr('wood_light'), 0, 0.72, -0.1, w - 0.12, 0.04, d - 0.4, 0.008);   // tiefe Arbeitsfläche
  bb(g, emissive(0xffd9a0, 1.6, 0x332211), 0, 0.14, d / 2 + 0.002, w - 0.3, 0.02, 0.004, 0.003);
  bb(g, emissive(0xffd9a0, 1.2, 0x332211), 0, h - 0.06, d / 2 - 0.0, w - 0.3, 0.012, 0.004, 0.003);
  return g;
}
function counter(w, h, d, o) {
  const g = new THREE.Group(), body = mr(o.mat === 'wood' ? 'wood' : 'plastic_white', 'plastic_white'), kick = h * 0.11, wt = 0.04;
  bb(g, DARK(), 0, 0, -0.02, w - 0.04, kick, d - 0.1, 0.004);
  bb(g, body, 0, kick, -0.01, w, h - kick - wt, d - 0.04, 0.006);
  const n = Math.max(1, Math.round(w / 0.6)), dw = w / n;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + dw * (i + 0.5);
    bb(g, pbr('wood_light'), x, kick + 0.015, d / 2 - 0.018, dw - 0.012, h - kick - wt - 0.03, 0.018, 0.005);
    bb(g, CHROME(), x + (i % 2 ? -1 : 1) * (dw / 2 - 0.07), h - wt - 0.22, d / 2 + 0.006, 0.012, 0.16, 0.014, 0.005);
  }
  bb(g, pbr('stone'), 0, h - wt, 0.0, w + 0.02, wt, d + 0.02, 0.006);
  if (w > 1.2) { // Spüle + Armatur
    const sx = w * 0.22;
    bb(g, solid(0x8a9096, 0.25, 0.9), sx, h - 0.004, 0, 0.55, 0.006, 0.4, 0.004); bb(g, solid(0x15171a, 0.5, 0.2), sx, h + 0.0005, 0, 0.5, 0.005, 0.35, 0.004);
    cyl(g, CHROME(), sx, h + 0.15, -0.2, 0.012, 0.012, 0.3, 10); tube(g, CHROME(), [[sx, h + 0.3, -0.2], [sx, h + 0.36, -0.12], [sx, h + 0.3, -0.04]], 0.011, 10, 6);
  }
  return g;
}
function table(w, h, d, o) {
  const g = new THREE.Group(), wd = mr(o.mat, 'wood');
  bb(g, wd, 0, h - 0.04, 0, w, 0.04, d, 0.01);
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) cyl(g, wd, sx * (w / 2 - 0.06), (h - 0.04) / 2, sz * (d / 2 - 0.06), 0.022, 0.038, h - 0.04, 12);
  bb(g, wd, 0, h - 0.1, d / 2 - 0.06, w - 0.14, 0.07, 0.02, 0.004); bb(g, wd, 0, h - 0.1, -d / 2 + 0.06, w - 0.14, 0.07, 0.02, 0.004);
  bb(g, wd, w / 2 - 0.06, h - 0.1, 0, 0.02, 0.07, d - 0.14, 0.004); bb(g, wd, -w / 2 + 0.06, h - 0.1, 0, 0.02, 0.07, d - 0.14, 0.004);
  return g;
}
function chair(w, h, d, o) {
  const g = new THREE.Group(), K = DARK(), fab = pbr((o.v | 0) % 2 ? 'fabric_blue' : 'fabric_grey');
  const base = new THREE.Group(); g.add(base);
  cyl(base, solid(0x2c2f33, 0.4, 0.7), 0, 0.3, 0, 0.03, 0.03, 0.3, 12);
  cyl(base, CHROME(), 0, 0.4, 0, 0.042, 0.042, 0.16, 12);
  cyl(base, K, 0, 0.1, 0, 0.05, 0.05, 0.05, 12);
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * 2 / 5; const ex = Math.sin(a) * 0.27, ez = Math.cos(a) * 0.27;
    const arm = bx(base, K, ex / 2, 0.085, ez / 2, 0.045, 0.028, 0.28, 0.01, 0, a, -0.1);
    cyl(base, K, ex, 0.065, ez, 0.012, 0.012, 0.06, 8);
    mesh(base, cached('wheelc' + DETAIL, () => new THREE.SphereGeometry(0.026, DETAIL >= 2 ? 10 : 6, DETAIL >= 2 ? 8 : 4)), solid(0x1a1a1c, 0.6, 0), ex, 0.027, ez);
  }
  bx(g, K, 0, 0.5, 0, 0.3, 0.035, 0.3, 0.012);
  bx(g, fab, 0, 0.545, 0.01, 0.5, 0.075, 0.5, 0.03);
  bx(g, K, 0, 0.78, -0.235, 0.05, 0.3, 0.035, 0.01, -0.08);
  bx(g, fab, 0, 0.84, -0.255, 0.46, 0.46, 0.06, 0.028, -0.09);
  bx(g, K, 0, 1.07, -0.28, 0.2, 0.09, 0.05, 0.02, -0.09); // Kopfstütze-Rahmen
  for (const sx of [-1, 1]) {
    bx(g, K, sx * 0.27, 0.72, -0.05, 0.03, 0.2, 0.03, 0.008); bx(g, K, sx * 0.27, 0.68, -0.09, 0.03, 0.05, 0.16, 0.008, 0);
    bx(g, solid(0x161718, 0.8, 0), sx * 0.27, 0.835, 0.04, 0.06, 0.035, 0.26, 0.015);
  }
  g.scale.set(w / 0.62, h / 1.1, d / 0.62); return g;
}
function armchair(w, h, d, o) {
  const g = new THREE.Group(), fab = mr(o.mat, 'fabric_blue'), wd = pbr('wood_dark');
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) cyl(g, wd, sx * (w / 2 - 0.08), 0.07, sz * (d / 2 - 0.08), 0.018, 0.028, 0.14, 10);
  bb(g, fab, 0, 0.14, 0, w, 0.2, d, 0.05);
  bb(g, fab, 0, 0.3, 0.06, w - 0.3, 0.14, d - 0.2, 0.06);
  bx(g, fab, 0, 0.55, -d / 2 + 0.13, w - 0.26, 0.5, 0.2, 0.07, -0.14);
  for (const sx of [-1, 1]) bb(g, fab, sx * (w / 2 - 0.08), 0.14, 0.0, 0.16, h * 0.55 - 0.14, d - 0.04, 0.07);
  bb(g, fab, 0, 0.14, -d / 2 + 0.06, w, h - 0.14 - 0.1, 0.12, 0.05);
  return g;
}
function sofa(w, h, d, o) {
  const g = new THREE.Group(), fab = mr(o.mat, 'fabric_grey'), arm = 0.2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, BLACK(), sx * (w / 2 - 0.12), 0.05, sz * (d / 2 - 0.12), 0.02, 0.03, 0.1, 10);
  bb(g, fab, 0, 0.1, 0, w, 0.2, d, 0.05);
  const n = Math.max(2, Math.round((w - 2 * arm) / 0.75)), cw = (w - 2 * arm) / n;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + arm + cw * (i + 0.5);
    bb(g, fab, x, 0.3, 0.08, cw - 0.012, 0.16, d - 0.24, 0.07);
    bx(g, fab, x, 0.3 + (h - 0.3) * 0.55, -d / 2 + 0.2, cw - 0.014, h - 0.45, 0.2, 0.07, -0.16);
  }
  for (const sx of [-1, 1]) bb(g, fab, sx * (w / 2 - arm / 2), 0.2, 0.0, arm, h * 0.62 - 0.2, d, 0.07);
  bb(g, fab, 0, 0.2, -d / 2 + 0.06, w - 0.02, h - 0.3, 0.12, 0.05);
  return g;
}
function bed(w, h, d, o) {
  const g = new THREE.Group(), wd = pbr('wood_dark'), sheet = solid(0xe9e6df, 1, 0), blanket = pbr('fabric_blue');
  bb(g, wd, 0, 0.12, 0, w, 0.26, d, 0.02);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bb(g, wd, sx * (w / 2 - 0.04), 0, sz * (d / 2 - 0.04), 0.08, 0.12, 0.08, 0.01);
  bb(g, wd, 0, 0.1, -d / 2 + 0.03, w + 0.04, Math.max(h * 1.55, 0.95) - 0.1, 0.06, 0.012);
  bb(g, sheet, 0, 0.36, 0.02, w - 0.1, h - 0.38, d - 0.14, 0.07);
  bb(g, blanket, 0, 0.36 + 0.08, 0.38, w - 0.04, h - 0.36, d * 0.62, 0.05);
  bb(g, pbr('fabric_blue'), 0, 0.36 + 0.07, 0.07, w - 0.04, h - 0.34, 0.14, 0.04);
  for (const sx of [-1, 1]) bb(g, sheet, sx * w * 0.23, h - 0.02, -d / 2 + 0.3, w * 0.38, 0.12, 0.42, 0.06);
  return g;
}
function shelf(w, h, d, o) {
  const g = new THREE.Group(), wd = pbr('wood_dark'), r = rng(w * 100 + h * 10 + 3), t = 0.03;
  bb(g, wd, 0, 0, -d / 2 + 0.01, w - 0.02, h, 0.02, 0.004);
  for (const sx of [-1, 1]) bb(g, wd, sx * (w / 2 - t / 2), 0, 0, t, h, d, 0.006);
  const n = Math.max(3, Math.round(h / 0.38)), gap = (h - t) / n;
  const bookCols = [0x7a2e2e, 0x2e4a7a, 0x2f6b4a, 0xb08a3a, 0x4a3a6a, 0x8a8a84, 0x1f2a36, 0xa85a2a, 0xd8d2c0];
  for (let i = 0; i <= n; i++) bb(g, wd, 0, i * gap, 0, w - 0.02, t, d - 0.02, 0.005);
  for (let i = 0; i < n; i++) {
    const y0 = i * gap + t; let x = -w / 2 + t + 0.01; const maxH = gap - t - 0.03;
    const style = r();
    if (style < 0.75) while (x < w / 2 - t - 0.06) {
      const bw = 0.022 + r() * 0.03, bh = maxH * (0.6 + r() * 0.38), bd = d * (0.65 + r() * 0.25); if (x + bw > w / 2 - t - 0.01) break;
      const tilt = r() < 0.04 ? 0.25 : 0;
      bb(g, solid(bookCols[(r() * bookCols.length) | 0], 0.8, 0), x + bw / 2, y0, d / 2 - bd / 2 - 0.02, bw, bh, bd, 0.003, 0, 0, -tilt);
      x += bw + 0.002 + (tilt ? 0.07 : 0);
    } else { // Ordner / Kisten
      const cols = [0x2e4a7a, 0x6a2c2c, 0x2f5b45];
      while (x < w / 2 - t - 0.08) { const bw = 0.07; bb(g, solid(cols[(r() * 3) | 0], 0.6, 0), x + bw / 2, y0, d / 2 - 0.16, bw, maxH * 0.92, 0.28, 0.006); bb(g, WHITE(), x + bw / 2, y0 + maxH * 0.5, d / 2 - 0.015, bw - 0.02, 0.04, 0.002, 0.001); x += bw + 0.004; }
    }
  }
  return g;
}
function cabinet(w, h, d, o) {
  const g = new THREE.Group(), body = o.mat === 'wood' ? pbr('wood') : solid(0x6f767c, 0.42, 0.55), low = h < 1.4;
  bb(g, DARK(), 0, 0, 0, w - 0.04, 0.06, d - 0.04, 0.004);
  bb(g, body, 0, 0.06, -0.01, w, h - 0.06, d - 0.02, 0.008);
  if (low) {
    const n = Math.max(2, Math.round((h - 0.06) / 0.3)), fh = (h - 0.1) / n;
    for (let i = 0; i < n; i++) { const y0 = 0.07 + i * fh; bb(g, body, 0, y0, d / 2 - 0.012, w - 0.03, fh - 0.01, 0.02, 0.006); bb(g, CHROME(), 0, y0 + fh - 0.06, d / 2 + 0.006, w * 0.35, 0.016, 0.016, 0.006); bb(g, WHITE(), 0, y0 + fh - 0.11, d / 2 + 0.0, 0.1, 0.04, 0.004, 0.001); }
  } else {
    const nd = w > 0.7 ? 2 : 1, dw = w / nd;
    for (let i = 0; i < nd; i++) { const x = -w / 2 + dw * (i + 0.5); bb(g, body, x, 0.07, d / 2 - 0.012, dw - 0.012, h - 0.09, 0.02, 0.006); bb(g, CHROME(), x + (nd === 1 ? 0.2 : (i ? -1 : 1) * (dw / 2 - 0.05)) * (nd === 1 ? 1 : 1), h * 0.5, d / 2 + 0.006, 0.014, 0.18, 0.016, 0.006); }
  }
  return g;
}
function locker(w, h, d, o) {
  const g = new THREE.Group(), col = solid(0x59707f, 0.42, 0.55), n = Math.max(1, Math.round(w / 0.32)), dw = w / n;
  bb(g, DARK(), 0, 0, 0, w - 0.02, 0.1, d - 0.04, 0.005);
  bb(g, col, 0, 0.1, -0.01, w, h - 0.1, d - 0.02, 0.008);
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + dw * (i + 0.5);
    bb(g, col, x, 0.12, d / 2 - 0.012, dw - 0.014, h - 0.16, 0.022, 0.006);
    for (let s = 0; s < 5; s++) { bb(g, BLACK(), x, h - 0.2 - s * 0.022, d / 2 + 0.001, dw * 0.55, 0.008, 0.004, 0.002); bb(g, BLACK(), x, 0.2 + s * 0.022, d / 2 + 0.001, dw * 0.55, 0.008, 0.004, 0.002); }
    bb(g, CHROME(), x + dw * 0.28, h * 0.55, d / 2 + 0.012, 0.012, 0.1, 0.02, 0.005);
    bb(g, solid(0xd8d8d0, 0.5, 0.3), x, h * 0.55 + 0.2, d / 2 + 0.004, 0.06, 0.03, 0.004, 0.001);
  }
  return g;
}
function serverrack(w, h, d, o) {
  const g = new THREE.Group(), frame = solid(0x15171a, 0.4, 0.5), r = rng(21);
  bb(g, frame, 0, 0, 0, w, 0.08, d, 0.01); bb(g, frame, 0, h - 0.06, 0, w, 0.06, d, 0.01);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bb(g, frame, sx * (w / 2 - 0.02), 0.08, sz * (d / 2 - 0.02), 0.04, h - 0.14, 0.04, 0.004);
  for (const sx of [-1, 1]) bb(g, solid(0x1d2024, 0.5, 0.4), sx * (w / 2 - 0.006), 0.08, 0, 0.012, h - 0.14, d - 0.08, 0.003);
  bb(g, solid(0x1d2024, 0.5, 0.4), 0, 0.08, -d / 2 + 0.01, w - 0.04, h - 0.14, 0.012, 0.003);
  const fz = d / 2 - 0.09, U = 0.0445; let y = 0.12; const uw = w - 0.1;
  while (y < h - 0.3) {
    const u = [1, 1, 2, 1, 3, 1][(r() * 6) | 0], uh = u * U - 0.004, kind = r();
    if (kind < 0.18) { bb(g, DARK(), 0, y, fz, uw, uh, 0.02, 0.002); for (let k = 0; k < 24; k++) bb(g, k % 2 ? BLACK() : solid(0x2a2d31, 0.5, 0), -uw / 2 + 0.03 + k * (uw - 0.06) / 24, y + uh * 0.35, fz + 0.011, 0.016, 0.012, 0.004, 0.001); for (let k = 0; k < 6; k++) bb(g, emissive(r() < 0.5 ? 0x38ff72 : 0xffaa20, 3, 0x112211), -uw / 2 + 0.06 + k * 0.07, y + uh * 0.78, fz + 0.012, 0.01, 0.006, 0.003, 0.001); }
    else if (kind < 0.3) { bb(g, DARK(), 0, y, fz, uw, uh, 0.02, 0.002); }
    else { bb(g, solid(0x2b2f34, 0.4, 0.5), 0, y, fz, uw, uh, 0.04 + r() * 0.1, 0.002);
      for (let k = 0; k < 14; k++) bb(g, BLACK(), -uw / 2 + 0.05 + k * 0.012, y + uh * 0.5, fz + 0.03 + 0.04, 0.007, uh * 0.6, 0.003, 0.001);
      for (const sx of [-1, 1]) bb(g, CHROME(), sx * (uw / 2 + 0.01), y + uh * 0.5, fz + 0.012, 0.02, uh * 0.8, 0.01, 0.002);
      const nl = 2 + ((r() * 3) | 0); for (let k = 0; k < nl; k++) bb(g, emissive(r() < 0.8 ? 0x38ff72 : 0x4aa8ff, 3.5, 0x101820), uw / 2 - 0.05 - k * 0.018, y + uh * 0.5, fz + 0.025, 0.008, 0.008, 0.004, 0.001); }
    y += u * U;
  }
  for (let k = 0; k < 4; k++) { const x = -w * 0.28 + k * w * 0.18; tube(g, solid([0x2a2a2a, 0x1c4a8a, 0x8a2a2a, 0x2a2a2a][k], 0.7, 0), [[x, h - 0.06, -d * 0.15], [x + 0.02, h * 0.85, -d * 0.3], [x - 0.02, h * 0.65, -d * 0.4]], 0.012, 12, 6); }
  return g;
}
function copier(w, h, d, o) {
  const g = new THREE.Group(), wh = solid(0xdedcd6, 0.4, 0), gr = solid(0x6d7075, 0.5, 0.1);
  bb(g, DARK(), 0, 0, 0, w - 0.06, 0.06, d - 0.06, 0.005);
  bb(g, wh, 0, 0.06, 0, w, h * 0.7 - 0.06, d, 0.02);
  for (let i = 0; i < 3; i++) { bb(g, gr, -0.04, 0.1 + i * 0.17, d / 2 + 0.004, w - 0.14, 0.15, 0.012, 0.01); bb(g, DARK(), -0.04, 0.1 + i * 0.17 + 0.1, d / 2 + 0.012, 0.18, 0.012, 0.006, 0.003); }
  bb(g, wh, -0.03, h * 0.7, 0, w - 0.07, h * 0.3 - 0.05, d - 0.04, 0.02);
  bb(g, solid(0x1c2530, 0.05, 0.2), -0.03, h - 0.052, -0.02, w - 0.18, 0.004, d - 0.2, 0.002);
  bb(g, gr, -0.03, h - 0.05, 0, w - 0.06, 0.012, d - 0.04, 0.005);
  bx(g, DARK(), w / 2 - 0.2, h * 0.7 + 0.03, d / 2 - 0.1, 0.3, 0.1, 0.14, 0.01, -0.35);
  bx(g, screenMat(2), w / 2 - 0.2, h * 0.7 + 0.04, d / 2 - 0.045, 0.2, 0.002, 0.07, 0.001, -0.35);
  bb(g, wh, w / 2 - 0.02, h * 0.55, 0, 0.1, 0.05, d * 0.75, 0.01, 0, 0, 0.0);
  return g;
}
function vending(w, h, d, o) {
  const g = new THREE.Group(), red = paint(0xa31f26, 0.35), r = rng(17);
  bb(g, DARK(), 0, 0, 0, w - 0.04, 0.08, d - 0.06, 0.005);
  const gw = w * 0.66, gx = -w / 2 + gw / 2 + 0.05, wy0 = 0.35, wy1 = h - 0.17, tk = 0.05;
  bb(g, red, 0, 0.08, -d / 2 + 0.025, w, h - 0.08, 0.05, 0.01);                       // Rückwand
  bb(g, red, -w / 2 + tk / 2, 0.08, 0, tk, h - 0.08, d, 0.01); bb(g, red, w / 2 - tk / 2, 0.08, 0, tk, h - 0.08, d, 0.01);
  bb(g, red, 0, h - 0.17, 0, w, 0.17, d, 0.01); bb(g, red, 0, 0.08, 0, w, wy0 - 0.08, d, 0.01);   // Kopf / Sockelbereich
  bb(g, red, (gx + gw / 2 + w / 2) / 2, wy0, d / 2 - 0.08, w / 2 - gx - gw / 2, wy1 - wy0, 0.16, 0.01);  // Bedienspalte
  bb(g, solid(0x0b0c0e, 0.5, 0), gx, wy0, -d / 2 + 0.06, gw, wy1 - wy0, 0.02, 0.003);
  bb(g, solid(0x0b0c0e, 0.5, 0), gx, wy0, 0, gw, 0.01, d - 0.1, 0.003);
  const rows = 6;
  for (let i = 0; i < rows; i++) { const y = wy0 + 0.06 + i * ((wy1 - wy0 - 0.12) / rows);
    bb(g, STEEL(), gx, y, d / 2 - 0.12, gw - 0.06, 0.008, d * 0.35, 0.002);
    const cols = 6; for (let k = 0; k < cols; k++) { const c = [0xc02020, 0x2a6ac0, 0xe0c020, 0x30a050, 0xe0e0e0, 0xe07a20][(r() * 6) | 0];
      if (r() < 0.5) cyl(g, solid(c, 0.35, 0.5), gx - gw / 2 + 0.08 + k * ((gw - 0.14) / (cols - 1)), y + 0.09, d / 2 - 0.1, 0.032, 0.032, 0.17, 12);
      else bb(g, solid(c, 0.5, 0), gx - gw / 2 + 0.08 + k * ((gw - 0.14) / (cols - 1)), y + 0.008, d / 2 - 0.1, 0.07, 0.15, 0.04, 0.005); } }
  mesh(g, new THREE.PlaneGeometry(gw, wy1 - wy0), glass(0x9fc4d4, 0.12), gx, (wy0 + wy1) / 2, d / 2 - 0.006);
  const px = gx + gw / 2 + (w / 2 - gx - gw / 2) / 2; bb(g, DARK(), px, h * 0.55, d / 2 + 0.003, 0.12, h * 0.4, 0.01, 0.004);
  bb(g, emissive(0x38ff72, 2.5, 0x0a1a0a), px, h * 0.55 + 0.17, d / 2 + 0.01, 0.08, 0.04, 0.004, 0.002);
  for (let i = 0; i < 12; i++) bb(g, solid(0xcccccc, 0.4, 0.5), px - 0.025 + (i % 3) * 0.025, h * 0.55 + 0.05 - ((i / 3) | 0) * 0.04, d / 2 + 0.01, 0.018, 0.026, 0.006, 0.002);
  bb(g, BLACK(), px, h * 0.55 - 0.15, d / 2 + 0.01, 0.08, 0.012, 0.006, 0.002);
  bb(g, BLACK(), gx, 0.12, d / 2 + 0.004, gw * 0.7, 0.16, 0.02, 0.01);
  bb(g, WHITE(), 0, h - 0.1, d / 2 + 0.006, w - 0.1, 0.07, 0.004, 0.003);
  return g;
}
function fridge(w, h, d, o) {
  const g = new THREE.Group(), st = solid(0xb6babd, 0.3, 0.9);
  bb(g, DARK(), 0, 0, -0.01, w - 0.06, 0.06, d - 0.06, 0.004);
  bb(g, solid(0xcfd2d4, 0.4, 0.4), 0, 0.06, -0.02, w, h - 0.06, d - 0.04, 0.02);
  const split = h * 0.66;
  bb(g, st, 0, 0.065, d / 2 - 0.02, w - 0.01, split - 0.07, 0.03, 0.012); bb(g, st, 0, split + 0.01, d / 2 - 0.02, w - 0.01, h - split - 0.02, 0.03, 0.012);
  bb(g, CHROME(), -w / 2 + 0.06, split * 0.35, d / 2 + 0.02, 0.018, 0.5, 0.025, 0.008); bb(g, CHROME(), -w / 2 + 0.06, split + 0.12, d / 2 + 0.02, 0.018, 0.3, 0.025, 0.008);
  return g;
}
const LEAF = () => cached('leaf', () => {
  const geo = new THREE.PlaneGeometry(1, 1, 2, 6), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const t = p.getY(i) + 0.5, wd = Math.sin(Math.min(1, t * 1.05) * Math.PI) ** 0.7; p.setX(i, p.getX(i) * wd * 0.5); p.setZ(i, Math.pow(t, 2) * 0.3 - Math.abs(p.getX(i)) * 0.3); p.setY(i, t); }
  geo.computeVertexNormals(); return geo;
});
function plant(w, h, d, o) {
  const g = new THREE.Group(), r = rng(w * 50 + h * 7 + 1), ph = Math.min(0.32, h * 0.3), pr = Math.min(w, d) * 0.42;
  lathe(g, solid([0xe4ded0, 0xb5643a, 0x3a3f44][(o.v | 0) % 3], 0.45, 0.05), [[0.001, 0], [pr * 0.7, 0], [pr * 0.8, 0.01], [pr, ph * 0.95], [pr * 1.03, ph], [pr * 0.93, ph], [pr * 0.9, ph * 0.93], [0.001, ph * 0.93]], 0, 0, 0, 20, 'pot' + q(pr) + q(ph));
  cyl(g, solid(0x2a1f18, 1, 0), 0, ph * 0.93, 0, pr * 0.9, pr * 0.9, 0.012, 16);
  const n = 26, lm = foliageMat(0x6aa04a), lm2 = foliageMat(0x4c8a3c), top = h - ph;
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283, tilt = 0.25 + r() * 0.8, len = top * (0.45 + r() * 0.5), lw = len * (0.35 + r() * 0.2);
    const stem = new THREE.Group(); stem.position.set(0, ph * 0.93, 0); stem.rotation.set(0, a, 0); g.add(stem);
    const inner = new THREE.Group(); inner.rotation.x = tilt; stem.add(inner);
    cyl(inner, solid(0x3a6a2a, 0.8, 0), 0, len * 0.3, 0, 0.005, 0.008, len * 0.6, 5);
    const lf = mesh(inner, LEAF(), r() < 0.5 ? lm : lm2, 0, len * 0.55, 0); lf.scale.set(lw * 1.5, len * 0.6, lw * 1.5); lf.rotation.x = -0.2 - r() * 0.3;
  }
  return g;
}
function bin(w, h, d, o) {
  const g = new THREE.Group(), r = Math.min(w, d) / 2;
  lathe(g, solid(0x2c3034, 0.5, 0.6), [[0.001, 0.01], [r * 0.8, 0.01], [r * 0.9, h * 0.1], [r, h * 0.97], [r * 1.04, h], [r * 0.98, h]], 0, 0, 0, 20, 'bin' + q(r) + q(h));
  mesh(g, cached('binrim' + q(r), () => new THREE.TorusGeometry(r * 1.02, 0.012, 6, 20)), DARK(), 0, h, 0, Math.PI / 2);
  return g;
}
function bench(w, h, d, o) {
  const g = new THREE.Group(), wd = pbr('wood'), mt = solid(0x2b3035, 0.4, 0.8);
  for (let i = 0; i < 4; i++) bb(g, wd, 0, 0.4, d / 2 - 0.09 - i * 0.095, w - 0.12, 0.04, 0.085, 0.008);
  for (let i = 0; i < 3; i++) bx(g, wd, 0, 0.62 + i * 0.12, -d / 2 + 0.07 - i * 0.015, w - 0.12, 0.09, 0.03, 0.008, -0.12);
  for (const sx of [-1, 1]) { const x = sx * (w / 2 - 0.1);
    bb(g, mt, x, 0, d / 2 - 0.04, 0.05, 0.4, 0.04, 0.008); bb(g, mt, x, 0, -d / 2 + 0.12, 0.05, 0.4, 0.04, 0.008);
    bx(g, mt, x, 0.7, -d / 2 + 0.07, 0.05, 0.62, 0.035, 0.008, -0.12);
    bb(g, mt, x, 0.4 - 0.015, 0, 0.05, 0.03, d - 0.05, 0.008);
    bb(g, mt, x, 0.62, d / 2 - 0.2, 0.05, 0.035, 0.42, 0.008); cyl(g, mt, x, 0.52, d / 2 - 0.12, 0.018, 0.018, 0.2, 8);
    bb(g, DARK(), x, 0, 0.0, 0.14, 0.015, d - 0.05, 0.005);
  }
  return g;
}
function crate(w, h, d, o) {
  const g = new THREE.Group(), wd = pbr('wood'), pt = 0.07;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bb(g, pbr('wood_dark'), sx * (w / 2 - pt / 2), 0, sz * (d / 2 - pt / 2), pt, h, pt, 0.006);
  const n = Math.max(3, Math.round(h / 0.2)), sh = (h - 0.04) / n;
  for (let i = 0; i < n; i++) { const y0 = 0.02 + i * sh;
    for (const sz of [-1, 1]) bb(g, wd, 0, y0, sz * (d / 2 - 0.012), w - 0.02, sh - 0.018, 0.024, 0.004);
    for (const sx of [-1, 1]) bb(g, wd, sx * (w / 2 - 0.012), y0, 0, 0.024, sh - 0.018, d - 0.02, 0.004);
  }
  for (const sz of [-1, 1]) { const len = Math.hypot(w - pt * 2, h - 0.2); bx(g, pbr('wood_dark'), 0, h / 2, sz * (d / 2 + 0.002), len, 0.07, 0.016, 0.004, 0, 0, Math.atan2(h - 0.2, w - pt * 2)); }
  bb(g, wd, 0, h - 0.025, 0, w - 0.02, 0.025, d - 0.02, 0.004);
  return g;
}
function pallet(w, h, d, o) {
  const g = new THREE.Group(), wd = pbr('wood_light'), t = Math.min(0.025, h * 0.2);
  for (let i = 0; i < 5; i++) bb(g, wd, -w / 2 + (w - 0.1) * i / 4 + 0.05, h - t, 0, 0.1, t, d, 0.003);
  for (let i = 0; i < 3; i++) bb(g, pbr('wood'), 0, t, -d / 2 + 0.05 + (d - 0.1) * i / 2, w - 0.02, h - 2 * t, 0.09, 0.004);
  for (let i = 0; i < 3; i++) bb(g, wd, -w / 2 + 0.06 + (w - 0.12) * i / 2, 0, 0, 0.12, t, d, 0.003);
  return g;
}
function barrel(w, h, d, o) {
  const g = new THREE.Group(), r = Math.min(w, d) / 2, col = [0x2c5a8a, 0xa23a2a, 0x3a5a3a][(o.v | 0) % 3], m = solid(col, 0.5, 0.55);
  lathe(g, m, [[0.001, 0.01], [r * 0.93, 0.01], [r * 0.98, h * 0.05], [r, h * 0.3], [r * 1.04, h * 0.5], [r, h * 0.7], [r * 0.98, h * 0.95], [r * 0.95, h]], 0, 0, 0, 22, 'brl' + q(r) + q(h));
  for (const y of [0.15, 0.5, 0.85]) mesh(g, cached('rib' + q(r), () => new THREE.TorusGeometry(r * 1.01, 0.012, 6, 22)), m, 0, h * y, 0, Math.PI / 2).scale.setScalar(1 + (y === 0.5 ? 0.04 : y === 0.15 ? -0.02 : -0.02));
  cyl(g, solid(0x15171a, 0.4, 0.6), 0, h + 0.002, 0, r * 0.93, r * 0.93, 0.012, 20); cyl(g, CHROME(), r * 0.4, h + 0.01, r * 0.1, 0.035, 0.035, 0.012, 10);
  return g;
}
function dumpster(w, h, d, o) {
  const g = new THREE.Group(), gm = solid(0x2f5f3d, 0.6, 0.4), dk = solid(0x1c1e20, 0.8, 0);
  const prof = new THREE.Shape(); prof.moveTo(-d / 2, 0.18); prof.lineTo(d / 2 - 0.05, 0.18); prof.lineTo(d / 2, h * 0.78); prof.lineTo(d / 2 - 0.02, h * 0.82); prof.lineTo(-d / 2 + 0.02, h * 0.82); prof.lineTo(-d / 2, 0.18);
  const geo = cached(`dm${q(w)}${q(h)}${q(d)}`, () => { const e = new THREE.ExtrudeGeometry(prof, { depth: w - 0.04, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 }); e.translate(0, 0, -(w - 0.04) / 2); e.rotateY(-Math.PI / 2); return boxUV(e); });
  mesh(g, geo, gm, 0, 0, 0);
  for (let i = 0; i < Math.round(w / 0.3); i++) { const x = -w / 2 + 0.1 + i * (w - 0.2) / (Math.round(w / 0.3) - 1); bb(g, gm, x, 0.2, d / 2 + 0.005, 0.04, h * 0.6, 0.02, 0.006); }
  for (const sz of [-1, 1]) { bx(g, dk, 0, h * 0.84, sz * d * 0.25 - 0.0, w - 0.02, 0.03, d * 0.52, 0.01, sz * 0.12); }
  bb(g, dk, 0, h * 0.82, 0, w, 0.04, 0.05, 0.01);
  for (const sx of [-1, 1]) { cyl(g, dk, sx * (w / 2 - 0.12), 0.1, -d / 2 + 0.1, 0.1, 0.1, 0.06, 14, 0, 0, Math.PI / 2); bb(g, STEEL(), sx * (w / 2 - 0.1), 0.0, d / 2 - 0.2, 0.05, 0.18, 0.05, 0.005); }
  bb(g, STEEL(), 0, 0.18, 0, w - 0.1, 0.04, 0.06, 0.005);
  return g;
}
function planter(w, h, d, o) {
  const g = new THREE.Group(), c = pbr('concrete'), t = 0.1;
  bb(g, c, 0, 0, d / 2 - t / 2, w, h, t, 0.01); bb(g, c, 0, 0, -d / 2 + t / 2, w, h, t, 0.01);
  bb(g, c, w / 2 - t / 2, 0, 0, t, h, d - 2 * t, 0.01); bb(g, c, -w / 2 + t / 2, 0, 0, t, h, d - 2 * t, 0.01);
  bb(g, solid(0x2a1f18, 1, 0), 0, h * 0.7, 0, w - 2 * t, h * 0.2, d - 2 * t, 0.01);
  const r = rng(9); const lm = foliageMat(0x4f8a40);
  for (let i = 0; i < 5; i++) { const s = mesh(g, cached('blob', () => displacedIco(1, 2, 0.28, 5)), lm, -w / 2 + 0.25 + (w - 0.5) * i / 4, h + 0.2 + r() * 0.15, (r() - 0.5) * (d - 0.3)); s.scale.set(0.4 + r() * 0.15, 0.32 + r() * 0.15, 0.4 + r() * 0.15); }
  return g;
}
function lampost(w, h, d, o) {
  const g = new THREE.Group(), pole = solid(0x2d3136, 0.4, 0.8);
  bb(g, pole, 0, 0, 0, 0.26, 0.12, 0.26, 0.015); cyl(g, pole, 0, 0.3, 0, 0.065, 0.09, 0.36, 12);
  cyl(g, pole, 0, h / 2, 0, 0.04, 0.06, h - 0.1, 12);
  tube(g, pole, [[0, h - 0.1, 0], [0, h + 0.1, 0], [0.25, h + 0.3, 0], [0.7, h + 0.33, 0]], 0.035, 16, 8);
  bx(g, pole, 0.78, h + 0.31, 0, 0.45, 0.07, 0.2, 0.03); bx(g, emissive(0xfff2d0, 3, 0x222018), 0.78, h + 0.27, 0, 0.4, 0.015, 0.17, 0.005);
  return g;
}
function bollard(w, h, d, o) {
  const g = new THREE.Group(), r = Math.min(w, d) / 2;
  lathe(g, solid(0x40454a, 0.4, 0.8), [[0.001, 0], [r, 0], [r, h * 0.92], [r * 0.7, h * 0.97], [0.001, h]], 0, 0, 0, 18, 'bol' + q(r) + q(h));
  cyl(g, solid(0xe0b820, 0.4, 0.3), 0, h * 0.8, 0, r * 1.02, r * 1.02, 0.08, 18); cyl(g, solid(0xe0b820, 0.4, 0.3), 0, h * 0.65, 0, r * 1.02, r * 1.02, 0.05, 18);
  return g;
}

// ------------------------------------------------------------------ Natur
function displacedIco(rad, detail, amt, seed) {
  let geo = new THREE.IcosahedronGeometry(rad, detail); geo.deleteAttribute('normal'); geo.deleteAttribute('uv'); geo = mergeVertices(geo, 1e-4);
  const p = geo.attributes.position, v = new THREE.Vector3(), uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const nx = v.x, ny = v.y, nz = v.z;
    const n = Math.sin(nx * 5.1 + seed) * Math.cos(ny * 4.3 + seed * 2) + Math.sin(nz * 6.7 + seed * 3) * 0.7 + Math.sin((nx + nz) * 11 + seed) * 0.25;
    v.multiplyScalar(1 + n * amt * 0.5); p.setXYZ(i, v.x, v.y, v.z); uv[i * 2] = Math.atan2(nz, nx) * 1.2 + 3; uv[i * 2 + 1] = ny * 2.2 + 2;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.computeVertexNormals(); return geo;
}
function tree(w, h, d, o) {
  const g = new THREE.Group(), bark = pbr('bark'), r = rng(w * 133 + h * 17 + 4), th = h * 0.46;
  const trunkG = cached('tr' + q(w) + q(h), () => { const t = new THREE.CylinderGeometry(0.11, 0.2, th, 10, 4); const p = t.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1 + Math.max(0, 0.4 - y / th) * 0.5)); p.setZ(i, p.getZ(i) * (1 + Math.max(0, 0.4 - y / th) * 0.5)); } t.computeVertexNormals(); return t; });
  mesh(g, trunkG, bark, 0, th / 2, 0);
  const lm = [foliageMat(0x79ab55), foliageMat(0x64954a), foliageMat(0x8ab862)];
  const R = h * 0.26;
  for (let i = 0; i < 5; i++) { const a = i * 1.26 + r(), hy = th * (0.65 + r() * 0.35), len = R * (0.8 + r() * 0.5); const br = new THREE.Group(); br.position.set(0, hy, 0); br.rotation.set(0, a, 0); g.add(br);
    cyl(br, bark, len / 2, len * 0.22, 0, 0.035, 0.06, len, 6, 0, 0, -1.0); }
  for (let i = 0; i < 11; i++) {
    const a = r() * 6.283, rr = i === 0 ? 0 : R * (0.35 + r() * 0.5), hy = th + R * 0.35 + (i === 0 ? R * 0.5 : r() * R * 0.9);
    const s = mesh(g, cached('crown' + (i % 4), () => displacedIco(1, 2, 0.35, i * 3.1)), lm[i % 3], Math.cos(a) * rr, hy, Math.sin(a) * rr);
    const sc = R * (0.55 + r() * 0.35); s.scale.set(sc, sc * 0.8, sc);
  }
  return g;
}
function bush(w, h, d, o) {
  const g = new THREE.Group(), r = rng(w * 71 + 2), lm = [foliageMat(0x69a04c), foliageMat(0x578c3e), foliageMat(0x78b055)];
  for (let i = 0; i < 6; i++) { const s = mesh(g, cached('bush' + (i % 3), () => displacedIco(1, 2, 0.3, 4 + i)), lm[i % 3], (r() - 0.5) * (w * 0.55), h * (0.4 + r() * 0.15), (r() - 0.5) * (d * 0.55)); s.scale.set(w * (0.28 + r() * 0.1), h * (0.34 + r() * 0.12), d * (0.28 + r() * 0.1)); }
  return g;
}

// ------------------------------------------------------------------ Fahrzeuge
function carBuild(L, H, W, o, spec) {
  const g = new THREE.Group(), col = paint({ car: 0x8c2a2a, car2: 0x2d4e7a, van: 0xe6e6e2 }[o.mat] || spec.color);
  const cr = new THREE.CatmullRomCurve3(spec.pts.map(p => new THREE.Vector3(p[0], p[1], 0)), true, 'centripetal');
  const sp = cr.getPoints(90).map(v => new THREE.Vector2(v.x, v.y));
  const shape = new THREE.Shape(sp), depth = W * 0.9 - 0.16;
  const geo = cached('car' + spec.name, () => { const e = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.09, bevelSize: 0.09, bevelSegments: 4, curveSegments: 1 }); e.translate(0, 0, -depth / 2); return e; });
  mesh(g, geo, col, 0, 0, 0);
  const bz = depth / 2 + 0.09; // halbe Breite
  // Seitenfenster
  for (const win of spec.sideWin) { const s = new THREE.Shape(win.map(p => new THREE.Vector2(p[0], p[1]))); const gg = cached('cw' + spec.name + win.length + win[0], () => { const e = new THREE.ExtrudeGeometry(s, { depth: bz * 2 + 0.01, bevelEnabled: false }); e.translate(0, 0, -bz - 0.005); return e; }); mesh(g, gg, solid(0x14202b, 0.06, 0.5, { envMapIntensity: 2.4 })); }
  // Front-/Heckscheibe (Quad entlang der Profilgeraden, leicht nach außen versetzt)
  const gm = solid(0x14202b, 0.06, 0.5, { envMapIntensity: 2.4 });
  for (const [a, b2, dirX] of spec.screens) {
    const dx = b2[0] - a[0], dy = b2[1] - a[1], len = Math.hypot(dx, dy); let nx = dy / len, ny = -dx / len; if (nx * dirX < 0) { nx = -nx; ny = -ny; }
    const hz = W * 0.39, off = 0.05, v = [[a[0] + nx * off, a[1] + ny * off, -hz], [b2[0] + nx * off, b2[1] + ny * off, -hz], [b2[0] + nx * off, b2[1] + ny * off, hz], [a[0] + nx * off, a[1] + ny * off, hz]];
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(v.flat(), 3)); geo.setIndex([0, 1, 2, 0, 2, 3]); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x14202b, roughness: 0.06, metalness: 0.5, side: THREE.DoubleSide })); g.add(m);
  }
  // Räder
  const tireG = cached('tire', () => new THREE.LatheGeometry([[0.2, -0.11], [0.3, -0.11], [0.345, -0.075], [0.355, 0], [0.345, 0.075], [0.3, 0.11], [0.2, 0.11]].map(p => new THREE.Vector2(p[0], p[1])), 26));
  const tm = solid(0x151517, 0.85, 0), wr = STEEL();
  for (const wx of spec.wheels) for (const sz of [-1, 1]) {
    const wz = sz * (bz - 0.08), wg = new THREE.Group(); wg.position.set(wx, 0.355, wz); g.add(wg);
    const t = new THREE.Mesh(tireG, tm); t.rotation.x = Math.PI / 2; wg.add(t);
    cyl(wg, wr, 0, 0, sz * 0.02, 0.215, 0.215, 0.18, 22, Math.PI / 2);
    cyl(wg, DARK(), 0, 0, sz * 0.1, 0.17, 0.17, 0.02, 20, Math.PI / 2);
    for (let i = 0; i < 5; i++) { const a = i * 1.2566; bx(wg, CHROME(), Math.cos(a) * 0.11, Math.sin(a) * 0.11, sz * 0.105, 0.2, 0.03, 0.012, 0.004, 0, 0, a); }
    cyl(wg, CHROME(), 0, 0, sz * 0.112, 0.045, 0.045, 0.02, 12, Math.PI / 2);
    cyl(g, solid(0x040405, 1, 0), wx, 0.36, sz * (bz - 0.04), 0.35, 0.35, 0.02, 24, Math.PI / 2);
  }
  // Unterboden, Stoßfänger, Lichter, Kennzeichen, Spiegel, Türfugen
  bb(g, BLACK(), 0, 0.14, 0, L * 0.9, 0.12, W * 0.82, 0.02);
  bb(g, solid(0x1c1d20, 0.7, 0.1), spec.noseX - 0.04, 0.3, 0, 0.12, 0.2, W * 0.9, 0.04);
  bb(g, solid(0x1c1d20, 0.7, 0.1), spec.tailX + 0.04, 0.3, 0, 0.12, 0.2, W * 0.9, 0.04);
  bb(g, BLACK(), spec.noseX + 0.01, spec.grilleY, 0, 0.03, 0.14, W * 0.42, 0.015);
  for (const sz of [-1, 1]) {
    bx(g, solid(0xe8f0f8, 0.05, 0.1, { emissive: 0xfff4d8, emissiveIntensity: 1.2 }), spec.noseX - 0.02, spec.lightY, sz * W * 0.36, 0.06, 0.09, 0.3, 0.02, 0, 0, 0);
    bx(g, emissive(0xff2a1a, 1.4, 0x301008), spec.tailX + 0.02, spec.lightY + 0.04, sz * W * 0.38, 0.05, 0.08, 0.3, 0.02);
    bx(g, col, spec.mirrorX, spec.mirrorY, sz * (bz + 0.1), 0.13, 0.09, 0.17, 0.03); bx(g, BLACK(), spec.mirrorX + 0.02, spec.mirrorY - 0.03, sz * (bz - 0.02), 0.05, 0.03, 0.12, 0.01);
    for (const dx of spec.doorX) { bx(g, solid(0x050506, 0.9, 0), dx, (spec.beltY + 0.26) / 2 + 0.0, sz * (bz + 0.002), 0.008, spec.beltY - 0.3, 0.008, 0.001); }
    for (const hx of spec.handleX) bx(g, CHROME(), hx, spec.beltY - 0.02, sz * (bz + 0.012), 0.12, 0.022, 0.014, 0.006);
  }
  const pm = sign('FP 4417', { bg: '#ececec', fg: '#101010', w: 128, h: 32, font: 'bold 24px Arial' });
  mesh(g, new THREE.PlaneGeometry(0.5, 0.12), pm, spec.noseX + 0.06, 0.37, 0, 0, Math.PI / 2);
  mesh(g, new THREE.PlaneGeometry(0.5, 0.12), pm, spec.tailX - 0.06, spec.plateY, 0, 0, -Math.PI / 2);
  g.scale.set(1, 1, 1); g.userData = { L: spec.L, H: spec.H, W: spec.W }; return g;
}
const SEDAN = { name: 'sedan', L: 4.4, H: 1.45, W: 1.9, color: 0x8c2a2a, noseX: 2.2, tailX: -2.2, grilleY: 0.5, lightY: 0.62, plateY: 0.62, mirrorX: 0.72, mirrorY: 1.0, beltY: 0.95, doorX: [-0.45, 0.62], handleX: [-0.2, 0.9],
  pts: [[-2.2, 0.3], [-2.23, 0.55], [-2.15, 0.85], [-1.7, 0.93], [-1.25, 0.97], [-0.95, 1.25], [-0.55, 1.4], [0.1, 1.435], [0.55, 1.38], [0.95, 1.05], [1.15, 0.93], [1.55, 0.9], [2.1, 0.78], [2.22, 0.55], [2.18, 0.32], [1.9, 0.22], [-1.9, 0.22]],
  sideWin: [[[-0.88, 1.01], [-0.6, 1.32], [-0.05, 1.37], [-0.05, 1.01]], [[0.03, 1.01], [0.03, 1.37], [0.5, 1.32], [0.82, 1.01]]],
  screens: [[[0.58, 1.38], [1.0, 1.02], 1], [[-0.98, 1.0], [-0.6, 1.36], -1]], wheels: [-1.38, 1.4] };
const VAN = { name: 'van', L: 5.0, H: 1.95, W: 2.0, color: 0xe6e6e2, noseX: 2.5, tailX: -2.5, grilleY: 0.55, lightY: 0.7, plateY: 0.7, mirrorX: 1.45, mirrorY: 1.25, beltY: 1.1, doorX: [1.1, 0.4], handleX: [0.95, 0.55],
  pts: [[-2.5, 0.32], [-2.53, 0.7], [-2.52, 1.75], [-2.42, 1.92], [-2.0, 1.95], [1.0, 1.96], [1.5, 1.85], [1.9, 1.2], [2.0, 1.02], [2.4, 0.95], [2.52, 0.7], [2.47, 0.36], [2.2, 0.24], [-2.2, 0.24]],
  sideWin: [[[1.02, 1.2], [1.18, 1.75], [1.52, 1.75], [1.82, 1.2]]],
  screens: [[[1.55, 1.82], [1.92, 1.22], 1]], wheels: [-1.55, 1.6] };
function car(w, h, d, o) {
  // Ausrichtung allein aus den Abmessungen (Länge = längere Box-Seite). Die Drehung steckt in einer inneren Gruppe,
  // damit die spätere Karten-Rotation (root.rotation.y) sie nicht überschreibt – sonst passt Modell nicht zur Kollisionsbox.
  const spec = o.mat === 'van' ? VAN : SEDAN, g = carBuild(spec.L, spec.H, spec.W, o, spec), alongX = w >= d;
  const inner = new THREE.Group(); inner.add(g);
  const L = alongX ? w : d, Wd = alongX ? d : w;
  g.scale.set(L / spec.L, h / spec.H, Wd / spec.W);
  if (!alongX) inner.rotation.y = Math.PI / 2;
  const root = new THREE.Group(); root.add(inner);
  return root;
}

// ------------------------------------------------------------------ Deko
function monitor(w, h, d, o) {
  const g = new THREE.Group(), bz = solid(0x131416, 0.45, 0.2), sc = h * 0.72;
  bb(g, DARK(), 0, 0, 0.02, w * 0.4, 0.015, d * 0.55, 0.006); bb(g, DARK(), 0, 0.01, 0.0, w * 0.06, h * 0.4, 0.025, 0.006);
  const by = h * 0.28; bb(g, bz, 0, by, 0.0, w, sc, 0.035, 0.012);
  mesh(g, new THREE.PlaneGeometry(w - 0.03, sc - 0.03), screenMat(o.v | 0), 0, by + sc / 2, 0.0185);
  bb(g, bz, 0, by + 0.03, -0.035, w * 0.5, sc * 0.6, 0.035, 0.01);
  bb(g, emissive(0x38ff72, 2, 0x0a1a0a), w * 0.4, by + 0.006, 0.019, 0.006, 0.003, 0.002, 0.001);
  return g;
}
function monitor2(w, h, d, o) {
  const g = new THREE.Group(), mw = w / 2 - 0.02;
  for (const s of [-1, 1]) { const m = monitor(mw, h, d, { v: (o.v | 0) + (s > 0 ? 1 : 0) }); m.position.set(s * (mw / 2 + 0.005) * 0.98, 0, 0); m.rotation.y = -s * 0.28; g.add(m); }
  return g;
}
function laptop(w, h, d, o) {
  const g = new THREE.Group(), al = solid(0xa7acb1, 0.3, 0.9), bt = 0.018;
  bb(g, al, 0, 0, 0, w, bt, d, 0.006); mesh(g, new THREE.PlaneGeometry(w * 0.86, d * 0.4), texMat('kbmat', keyboardTex(), 0.6), 0, bt + 0.001, -d * 0.08, -Math.PI / 2);
  bb(g, solid(0x8a8e92, 0.4, 0.8), 0, bt, d * 0.3, w * 0.35, 0.001, d * 0.24, 0.001);
  const lid = new THREE.Group(); lid.position.set(0, bt, -d / 2); lid.rotation.x = -0.35; g.add(lid);
  bb(lid, al, 0, 0, -0.008, w, h - bt, 0.012, 0.005); mesh(lid, new THREE.PlaneGeometry(w - 0.025, h - bt - 0.025), screenMat((o.v | 0) + 1), 0, (h - bt) / 2, -0.001, 0, Math.PI);
  return g;
}
function keyboard(w, h, d, o) {
  const g = new THREE.Group();
  bb(g, solid(0x26282c, 0.5, 0.1), 0, 0, 0, w, h * 0.9, d, 0.006);
  mesh(g, new THREE.PlaneGeometry(w - 0.02, d - 0.02), texMat('kbmat', keyboardTex(), 0.6), 0, h * 0.9 + 0.001, 0, -Math.PI / 2);
  bx(g, solid(0x26282c, 0.5, 0.1), 0, h * 0.6, -d / 2 + 0.01, w, h * 0.7, 0.01, 0.004);
  return g;
}
function pc(w, h, d, o) {
  const g = new THREE.Group(), k = solid(0x1a1b1e, 0.4, 0.4);
  bb(g, k, 0, 0, 0, w, h, d, 0.012); bb(g, solid(0x2c2e33, 0.4, 0.5), 0, 0.02, d / 2 + 0.002, w * 0.86, h * 0.5, 0.006, 0.003);
  for (let i = 0; i < 12; i++) bb(g, BLACK(), 0, h * 0.5 + 0.03 - i * 0.007, d / 2 + 0.006, w * 0.82, 0.003, 0.002, 0.001);
  cyl(g, CHROME(), 0, h * 0.8, d / 2 + 0.005, 0.014, 0.014, 0.006, 12, Math.PI / 2); bb(g, emissive(0x4aa8ff, 3, 0x061018), w * 0.28, h * 0.8, d / 2 + 0.004, 0.012, 0.004, 0.003, 0.001);
  bb(g, DARK(), 0, h * 0.86, d / 2 + 0.005, w * 0.6, 0.03, 0.004, 0.002);
  return g;
}
function phone(w, h, d, o) {
  const g = new THREE.Group(), k = solid(0x1c1d20, 0.35, 0.1);
  bb(g, k, 0, 0, 0, w, h * 0.5, d, 0.015); bx(g, k, 0, h * 0.5 + 0.005, -d * 0.1, w * 0.95, h * 0.35, d * 0.32, 0.012, 0.05);
  for (let i = 0; i < 9; i++) bb(g, solid(0xcfd2d6, 0.4, 0.2), -0.025 + (i % 3) * 0.025, h * 0.5, d * 0.1 + ((i / 3) | 0) * 0.026, 0.018, 0.004, 0.018, 0.003);
  bb(g, emissive(0x4aa8ff, 1.5, 0x061018), 0, h * 0.5, -d * 0.18, w * 0.4, 0.004, d * 0.1, 0.002);
  return g;
}
function deskLamp(w, h, d, o) {
  const g = new THREE.Group(), m = solid(0x1c1d20, 0.35, 0.6);
  cyl(g, m, 0, 0.01, 0, w * 0.4, w * 0.45, 0.02, 20); bx(g, m, 0, h * 0.3, 0, 0.012, h * 0.55, 0.012, 0.004, 0, 0, 0.35); bx(g, m, w * 0.12, h * 0.72, 0, 0.012, h * 0.5, 0.012, 0.004, 0, 0, -0.55);
  const head = new THREE.Group(); head.position.set(w * 0.3, h * 0.9, 0); head.rotation.z = -0.5; g.add(head);
  cyl(head, m, 0, 0, 0, 0.012, 0.06, 0.1, 18); cyl(head, emissive(0xfff0c8, 3, 0x222018), 0, -0.052, 0, 0.056, 0.056, 0.006, 18);
  return g;
}
function mug(w, h, d, o) {
  const g = new THREE.Group(), r = Math.min(w, d) * 0.4, c = solid([0xf0f0ec, 0x2e5a8a, 0xb23a3a][(o.v | 0) % 3], 0.2, 0);
  lathe(g, c, [[0.001, 0], [r * 0.95, 0], [r, 0.005], [r * 1.05, h], [r * 0.95, h], [r * 0.9, h * 0.08], [0.001, h * 0.06]], 0, 0, 0, 16, 'mug' + q(r) + q(h));
  mesh(g, cached('mugh' + q(r), () => new THREE.TorusGeometry(h * 0.28, 0.006, 6, 12, Math.PI)), c, r * 1.05, h * 0.5, 0, 0, 0, -Math.PI / 2);
  cyl(g, solid(0x3a2418, 0.3, 0), 0, h * 0.84, 0, r * 0.92, r * 0.92, 0.003, 14);
  return g;
}
function papers(w, h, d, o) {
  const g = new THREE.Group(), r = rng(w * 30 + 1), n = Math.max(2, Math.round(h / 0.0012));
  for (let i = 0; i < Math.min(n, 12); i++) bb(g, solid(0xf4f2ea, 0.9, 0), (r() - 0.5) * 0.015, i * h / Math.min(n, 12), (r() - 0.5) * 0.015, w * 0.96, h / Math.min(n, 12) * 0.9, d * 0.96, 0.001, 0, (r() - 0.5) * 0.12, 0);
  bb(g, solid(0x2e4a7a, 0.6, 0), 0, h, 0, w * 0.5, 0.002, 0.012, 0.001);
  return g;
}
function books(w, h, d, o) {
  const g = new THREE.Group(), cols = [0x7a2e2e, 0x2e4a7a, 0x2f6b4a, 0xb08a3a, 0x4a3a6a], r = rng(w * 90 + 5); let y = 0, n = Math.max(2, Math.round(h / 0.035));
  for (let i = 0; i < n; i++) { const th = h / n * 0.94; bb(g, solid(cols[(r() * 5) | 0], 0.75, 0), (r() - 0.5) * 0.015, y, (r() - 0.5) * 0.012, w * (0.9 + r() * 0.1), th, d * (0.9 + r() * 0.1), 0.003, 0, (r() - 0.5) * 0.2, 0); bb(g, solid(0xece8dc, 0.9, 0), 0, y + th * 0.1, d * 0.03, w * 0.88, th * 0.8, d * 0.9, 0.001); y += h / n; }
  return g;
}
function cable(w, h, d, o) {
  const g = new THREE.Group(), len = o.len || w, r = rng(len * 11), sag = h > 0.05 ? h : 0.0, k = solid(0x0e0f10, 0.6, 0);
  const pts = [], n = 8;
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push([-len / 2 + len * t, sag ? -Math.sin(t * Math.PI) * sag : 0.011, sag ? 0 : Math.sin(t * 5 + r() * 0.5) * d * 0.5]); }
  tube(g, k, pts, 0.011, 28, 6);
  if (sag) { for (const s of [-1, 1]) cyl(g, DARK(), s * len / 2, 0, 0, 0.02, 0.02, 0.05, 8); }
  return g;
}
function whiteboard(w, h, d, o) {
  const g = new THREE.Group(), al = solid(0xb7bcc0, 0.3, 0.8);
  bb(g, al, 0, 0, -d / 2 + d * 0.3, w, h, d * 0.6, 0.008);
  mesh(g, new THREE.PlaneGeometry(w - 0.06, h - 0.06), texMat('wbmat', whiteboardTex(), 0.25, { envMapIntensity: 0.8 }), 0, h / 2, -d / 2 + d * 0.6 + 0.001);
  bb(g, al, 0, 0, d * 0.05, w * 0.7, 0.025, d * 0.5, 0.005);
  for (const [i, c] of [0x2a63c4, 0xc4382a, 0x1f8a4a].entries()) { cyl(g, solid(c, 0.4, 0), -w * 0.2 + i * 0.06, 0.036, d * 0.1, 0.009, 0.009, 0.12, 8, 0, 0, Math.PI / 2); }
  return g;
}
function picture(w, h, d, o) {
  const g = new THREE.Group(), fm = [pbr('wood_dark'), solid(0x181a1c, 0.4, 0.5), solid(0xc2a45a, 0.3, 0.8)][(o.v | 0) % 3], ft = Math.min(0.05, w * 0.07);
  bb(g, fm, 0, 0, -d / 2 + d * 0.5, w, ft, d, 0.005); bb(g, fm, 0, h - ft, -d / 2 + d * 0.5, w, ft, d, 0.005);
  bb(g, fm, -w / 2 + ft / 2, ft, -d / 2 + d * 0.5, ft, h - 2 * ft, d, 0.005); bb(g, fm, w / 2 - ft / 2, ft, -d / 2 + d * 0.5, ft, h - 2 * ft, d, 0.005);
  bb(g, WHITE(), 0, ft, -d / 2 + d * 0.3, w - 2 * ft, h - 2 * ft, 0.004, 0.001);
  mesh(g, new THREE.PlaneGeometry(w - 4.2 * ft, h - 4.2 * ft), texMat('picmat' + ((o.v | 0) % 3), paintingTex(o.v | 0), 0.6), 0, h / 2, -d / 2 + d * 0.3 + 0.003);
  return g;
}
function clock(w, h, d, o) {
  const g = new THREE.Group(), r = Math.min(w, h) / 2;
  cyl(g, solid(0x15171a, 0.4, 0.4), 0, r, -d / 2 + d / 2, r, r, d, 28, Math.PI / 2);
  const face = new THREE.Mesh(new THREE.CircleGeometry(r * 0.92, 28), texMat('clkmat', clockTex(), 0.4)); face.position.set(0, r, d + 0 - d / 2 + 0.001 + d * 0.0); face.position.z = d / 2 + 0.001; g.add(face);
  bx(g, BLACK(), 0, r + r * 0.2, d / 2 + 0.004, 0.012, r * 0.6, 0.004, 0.001, 0, 0, 0.5); bx(g, BLACK(), r * 0.18, r + r * 0.08, d / 2 + 0.008, 0.008, r * 0.85, 0.004, 0.001, 0, 0, -1.9);
  cyl(g, CHROME(), 0, r, d / 2 + 0.01, 0.012, 0.012, 0.01, 10, Math.PI / 2);
  return g;
}
function signP(w, h, d, o) {
  const g = new THREE.Group();
  bb(g, solid(0xb0b6bb, 0.3, 0.8), 0, 0, -d / 2 + d * 0.3, w, h, d * 0.6, 0.004);
  mesh(g, new THREE.PlaneGeometry(w - 0.012, h - 0.012), sign(String(o.text || '101'), { w: 256, h: Math.max(64, Math.round(256 * h / w)) }), 0, h / 2, -d / 2 + d * 0.6 + 0.001);
  return g;
}
function vent(w, h, d, o) {
  const g = new THREE.Group(), wm = solid(0xd8d8d4, 0.45, 0.3);
  bb(g, wm, 0, 0, -d / 2 + d / 2, w, h, d * 0.5, 0.004); bb(g, BLACK(), 0, 0.02, -d / 2 + d * 0.5, w - 0.04, h - 0.04, 0.004, 0.001);
  const n = Math.max(3, Math.round(h / 0.03)); for (let i = 0; i < n; i++) bx(g, wm, 0, 0.03 + i * (h - 0.06) / (n - 1), -d / 2 + d * 0.8, w - 0.04, 0.008, d * 0.3, 0.001, 0.5);
  return g;
}
function pipe(w, h, d, o) {
  const g = new THREE.Group(), len = o.len || w, r = h / 2, m = solid(o.color || 0x8a8f94, 0.35, 0.75);
  cyl(g, m, 0, r, 0, r, r, len, 14, 0, 0, Math.PI / 2);
  for (let x = -len / 2 + 0.2; x < len / 2; x += 1.2) { cyl(g, m, x, r, 0, r * 1.25, r * 1.25, 0.04, 14, 0, 0, Math.PI / 2); cyl(g, solid(0x2a2d30, 0.5, 0.6), x + 0.0, r, 0, r * 1.18, r * 1.18, 0.012, 14, 0, 0, Math.PI / 2); }
  return g;
}
function cabletray(w, h, d, o) {
  const g = new THREE.Group(), len = o.len || w, m = solid(0x9aa0a5, 0.4, 0.8), k = [0x1a1a1c, 0x1c4a8a, 0x8a2a2a, 0x2a2a2a];
  bb(g, m, 0, 0, -d / 2 + 0.01, len, h, 0.012, 0.002); bb(g, m, 0, 0, d / 2 - 0.01, len, h, 0.012, 0.002);
  for (let x = -len / 2 + 0.05; x < len / 2; x += 0.1) bb(g, m, x, 0, 0, 0.01, 0.008, d - 0.01, 0.001);
  for (let i = 0; i < 4; i++) cyl(g, solid(k[i], 0.7, 0), 0, 0.02 + (i % 2) * 0.012, -d * 0.3 + i * d * 0.2, 0.011, 0.011, len * 0.98, 8, 0, 0, Math.PI / 2);
  return g;
}
function fixture(w, h, d, o) {
  const g = new THREE.Group(), wm = solid(0xe4e4e0, 0.4, 0.2);
  bb(g, wm, 0, h * 0.3, 0, w, h * 0.7, d, 0.008);
  bb(g, emissive(0xfff2d6, 3.2, 0x333028), 0, 0.0, 0, w - 0.05, h * 0.32, d - 0.05, 0.006);
  bb(g, wm, 0, 0, 0, w, h * 0.12, 0.018, 0.003); bb(g, wm, 0, 0, d / 2 - 0.009, w, h * 0.12, 0.018, 0.003);
  for (const sx of [-1, 1]) bb(g, wm, sx * (w / 2 - 0.009), 0, 0, 0.018, h * 0.12, d, 0.003);
  return g;
}
function tvscreen(w, h, d, o) {
  const g = new THREE.Group();
  bb(g, solid(0x0e0f11, 0.35, 0.4), 0, 0, 0, w, h, d, 0.01);
  mesh(g, new THREE.PlaneGeometry(w - 0.03, h - 0.03), screenMat((o.v | 0) + 2), 0, h / 2, d / 2 + 0.001);
  bb(g, emissive(0x38ff72, 2, 0x0a1a0a), w * 0.46, 0.006, d / 2 + 0.001, 0.008, 0.003, 0.002, 0.001);
  return g;
}
function projector(w, h, d, o) {
  const g = new THREE.Group(), wm = solid(0xe0e0dc, 0.4, 0.2);
  bb(g, solid(0x888e92, 0.4, 0.8), 0, h * 0.7, 0, 0.05, h * 0.3, 0.05, 0.005);
  bb(g, wm, 0, 0, 0, w, h * 0.7, d, 0.03); cyl(g, BLACK(), 0, h * 0.3, d / 2 + 0.01, 0.05, 0.06, 0.05, 20, Math.PI / 2); cyl(g, solid(0x1c2a4a, 0.05, 0.9), 0, h * 0.3, d / 2 + 0.036, 0.04, 0.04, 0.004, 20, Math.PI / 2);
  for (let i = 0; i < 6; i++) bb(g, BLACK(), -w * 0.3, h * 0.45, -d * 0.2 + i * 0.012, w * 0.35, 0.003, 0.006, 0.001);
  return g;
}
function extinguisher(w, h, d, o) {
  const g = new THREE.Group(), r = Math.min(w, d) * 0.4, rd = paint(0xc2231c, 0.35);
  bb(g, DARK(), 0, h * 0.3, -d / 2 + 0.01, w * 0.7, 0.03, 0.02, 0.004);
  lathe(g, rd, [[0.001, 0.01], [r * 0.8, 0.01], [r, 0.04], [r, h * 0.65], [r * 0.6, h * 0.75], [r * 0.3, h * 0.78]], 0, 0, 0, 18, 'ext' + q(r) + q(h)).position.z = 0.0;
  cyl(g, BLACK(), 0, h * 0.85, 0, r * 0.25, r * 0.25, h * 0.12, 10); bb(g, BLACK(), 0, h * 0.9, 0, r * 1.1, 0.012, 0.02, 0.004); tube(g, BLACK(), [[r * 0.3, h * 0.86, 0], [r * 0.9, h * 0.75, 0.03], [r * 0.95, h * 0.5, 0.04]], 0.006, 14, 5);
  bb(g, WHITE(), 0, h * 0.4, r * 0.97, r * 1.3, h * 0.12, 0.002, 0.001);
  return g;
}
function exitsign(w, h, d, o) {
  const g = new THREE.Group();
  bb(g, solid(0x24272b, 0.4, 0.5), 0, 0, -d / 2 + d / 2, w, h, d, 0.01);
  const m = new THREE.MeshStandardMaterial({ color: 0x0a2a14, emissive: 0xffffff, emissiveMap: exitTex(), emissiveIntensity: 1.6, roughness: 0.4 });
  mesh(g, new THREE.PlaneGeometry(w - 0.03, h - 0.03), m, 0, h / 2, d / 2 + 0.001);
  return g;
}
function rug(w, h, d, o) {
  const g = new THREE.Group();
  const geo = cached('rug' + q(w) + q(d), () => { const e = new THREE.BoxGeometry(w, h, d); return e; });
  const top = new THREE.Mesh(new THREE.PlaneGeometry(w, d), texMat('rugmat' + ((o.v | 0) % 2), rugTex(o.v | 0), 1, { bumpScale: 0.2 })); top.rotation.x = -Math.PI / 2; top.position.y = h; g.add(top);
  bb(g, solid(0x3a2a2a, 1, 0), 0, 0, 0, w - 0.02, h * 0.9, d - 0.02, 0.003);
  const fr = solid(0xd8d2c0, 1, 0); for (const s of [-1, 1]) for (let i = 0; i < Math.round(w / 0.04); i++) bb(g, fr, -w / 2 + 0.02 + i * (w - 0.04) / (Math.round(w / 0.04) - 1), 0, s * (d / 2 + 0.03), 0.01, h * 0.5, 0.06, 0.001);
  return g;
}
function poster(w, h, d, o) {
  const g = new THREE.Group();
  mesh(g, new THREE.PlaneGeometry(w, h), texMat('postmat' + ((o.v | 0) % 3), posterTex(o.v | 0), 0.55), 0, h / 2, -d / 2 + d + 0.0005);
  bb(g, solid(0x15171a, 0.4, 0.3), 0, h - 0.008, -d / 2 + d * 0.5, w + 0.01, 0.012, d, 0.002); bb(g, solid(0x15171a, 0.4, 0.3), 0, 0, -d / 2 + d * 0.5, w + 0.01, 0.012, d, 0.002);
  return g;
}
function blinds(w, h, d, o) {
  const g = new THREE.Group(), m = solid(0xdad6ca, 0.55, 0.1), n = Math.min(70, Math.round(h / 0.027));
  bb(g, solid(0xc8c4b8, 0.4, 0.5), 0, h - 0.04, 0, w + 0.04, 0.04, d, 0.006);
  for (let i = 0; i < n; i++) bx(g, m, 0, (h - 0.06) * (1 - (i + 0.5) / n), 0, w - 0.02, 0.003, d * 0.9, 0.0005, 0.35);
  for (const s of [-1, 1]) cyl(g, solid(0xb8b4a8, 0.5, 0.1), s * w * 0.4, (h - 0.06) / 2, d * 0.45, 0.002, 0.002, h - 0.06, 4);
  bb(g, solid(0xc8c4b8, 0.4, 0.5), 0, 0, 0, w - 0.02, 0.012, d * 0.9, 0.003);
  return g;
}

// ------------------------------------------------------------------ Registrierung
const BUILD = { server: serverrack, desk, deskL, conftable, reception, counter, table, chair, armchair, sofa, bed, shelf, cabinet, locker, serverrack, copier, vending, fridge, plant, bin, bench, crate, pallet, barrel, dumpster, planter, lampost, bollard, car, car2: car, van: car, tree, bush,
  monitor, monitor2, laptop, keyboard, pc, phone, deskLamp, mug, papers, books, cable, whiteboard, picture, clock, sign: signP, vent, pipe, cabletray, fixture, tvscreen, projector, extinguisher, exitsign, rug, poster, blinds };
const WIDE = new Set(['desk', 'deskL', 'conftable', 'reception', 'counter', 'table', 'sofa', 'shelf', 'cabinet', 'locker', 'bench', 'bed']);
export const PROP_KINDS = Object.keys(BUILD);
export const PROP_DEFAULTS = {
  desk: [1.6, 0.75, 0.8], deskL: [1.8, 0.75, 1.6], conftable: [3.2, 0.75, 1.3], reception: [2.6, 1.1, 0.9], counter: [2.0, 0.92, 0.65], table: [1.5, 0.75, 0.85], chair: [0.62, 1.05, 0.62], armchair: [0.85, 0.85, 0.85], sofa: [2.2, 0.85, 0.95], bed: [1.4, 0.6, 2.0],
  shelf: [1.0, 2.0, 0.35], cabinet: [0.9, 1.9, 0.5], locker: [0.9, 1.85, 0.5], serverrack: [0.6, 2.0, 1.0], copier: [0.8, 1.1, 0.7], vending: [0.95, 1.85, 0.85], fridge: [0.7, 1.8, 0.7], plant: [0.55, 1.3, 0.55], bin: [0.38, 0.48, 0.38],
  bench: [1.8, 0.85, 0.55], crate: [1.2, 1.2, 1.2], pallet: [1.2, 0.15, 0.8], barrel: [0.6, 0.9, 0.6], dumpster: [1.8, 1.4, 1.0], planter: [1.6, 0.9, 0.8], lampost: [0.4, 4.5, 0.4], bollard: [0.2, 0.9, 0.2], car: [4.4, 1.45, 1.9], car2: [4.4, 1.45, 1.9], van: [5.0, 1.95, 2.0],
  tree: [0.6, 5.5, 0.6], bush: [1.2, 0.9, 1.2], monitor: [0.6, 0.42, 0.2], monitor2: [1.2, 0.42, 0.2], laptop: [0.34, 0.25, 0.24], keyboard: [0.44, 0.025, 0.14], pc: [0.2, 0.42, 0.45], phone: [0.2, 0.1, 0.2], deskLamp: [0.2, 0.45, 0.2], mug: [0.09, 0.1, 0.09],
  papers: [0.21, 0.03, 0.3], books: [0.2, 0.12, 0.26], cable: [2.0, 0.3, 0.1], whiteboard: [2.0, 1.2, 0.05], picture: [0.9, 0.65, 0.04], clock: [0.35, 0.35, 0.04], sign: [0.3, 0.15, 0.02], vent: [0.6, 0.3, 0.06], pipe: [3.0, 0.16, 0.16], cabletray: [3.0, 0.06, 0.3],
  fixture: [1.2, 0.1, 0.3], tvscreen: [1.4, 0.8, 0.05], projector: [0.38, 0.4, 0.3], extinguisher: [0.2, 0.55, 0.2], exitsign: [0.4, 0.2, 0.06], rug: [2.4, 0.02, 1.6], poster: [0.6, 0.85, 0.01], blinds: [1.6, 1.4, 0.06],
};

export function buildProp(kind, w, h, d, opts = {}) {
  const fn = BUILD[kind]; if (!fn) return null;
  let root;
  if (WIDE.has(kind) && d > w * 1.25) { // entlang Z gebaut, Front nach +X
    const inner = fn(d, h, w, opts); root = new THREE.Group(); inner.rotation.y = Math.PI / 2; root.add(inner);
  } else root = fn(w, h, d, opts);
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return root;
}
