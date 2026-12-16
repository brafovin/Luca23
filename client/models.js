// STRYKE – 3D-Modelle (prozedural): Waffen, Hände, Spieler, Drohnen, Gadgets
// Alle Teile werden pro Material zu wenigen Meshes zusammengeführt (Performance).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { OPERATORS, WEAPONS } from '../shared/data.js';

// ---------------------------------------------------------------- Materialien
let _noise = null;
function noiseTex(rep = 5, base = 128, amp = 60) {
  if (_noise) return _noise;
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'); const im = x.createImageData(S, S);
  let s = 1234567; const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < S * S; i++) { const v = base + (r() - 0.5) * amp; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
  x.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); return (_noise = t);
}
const M = {};
export function mat(name) {
  if (M[name]) return M[name];
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const D = {
    gm: () => std({ color: 0x40454b, roughness: 0.42, metalness: 0.7, bumpMap: noiseTex(), bumpScale: 0.35 }),
    metal: () => mat('gm'),
    blk: () => std({ color: 0x23262a, roughness: 0.5, metalness: 0.5, bumpMap: noiseTex(), bumpScale: 0.25 }),
    poly: () => std({ color: 0x33373c, roughness: 0.74, metalness: 0.04, bumpMap: noiseTex(8), bumpScale: 0.9 }),
    tan: () => std({ color: 0xa08a60, roughness: 0.68, metalness: 0.03, bumpMap: noiseTex(8), bumpScale: 0.8 }),
    steel: () => std({ color: 0x9aa1a8, roughness: 0.24, metalness: 1.0 }),
    brass: () => std({ color: 0xb08a3a, roughness: 0.3, metalness: 1.0 }),
    rubber: () => std({ color: 0x0d0d0e, roughness: 0.96, metalness: 0, bumpMap: noiseTex(10), bumpScale: 0.8 }),
    wood: () => std({ color: 0x6a4630, roughness: 0.46, metalness: 0, bumpMap: noiseTex(3), bumpScale: 0.3 }),
    glove: () => std({ color: 0x1b1c1e, roughness: 0.86, metalness: 0, bumpMap: noiseTex(14, 128, 110), bumpScale: 1.2 }),
    pad: () => std({ color: 0x0f1011, roughness: 0.6, metalness: 0.05 }),
    skin: () => std({ color: 0xb98a68, roughness: 0.8 }),
    led: () => std({ color: 0xff2a2a, emissive: 0xff2020, emissiveIntensity: 2, roughness: 0.5 }),
    cyan: () => std({ color: 0x30d0ff, emissive: 0x20c0ff, emissiveIntensity: 2, roughness: 0.5 }),
    dot: () => new THREE.MeshBasicMaterial({ color: 0xff3a2a, toneMapped: false }),
    lens: () => std({ color: 0x080f16, roughness: 0.04, metalness: 0.7 }),
    glass: () => new THREE.MeshPhysicalMaterial({ color: 0xcfe0ea, roughness: 0.03, metalness: 0.1, transparent: true, opacity: 0.12, envMapIntensity: 3, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide }),
    coat: () => std({ color: 0x3a1a60, roughness: 0.03, metalness: 0.9, envMapIntensity: 3 }),
    fiber: () => std({ color: 0xff7a20, emissive: 0xff5a10, emissiveIntensity: 1.5, roughness: 0.4 }),
  };
  return (M[name] = (D[name] || (() => std({ color: 0x888888, roughness: 0.6, metalness: 0.1 })))());
}
// Vertexfarben-Materialien: viele Farben/Teile → wenige Draw Calls (Charaktere, Hände, Ärmel)
const FAB = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.92, metalness: 0, bumpMap: noiseTex(12, 128, 100), bumpScale: 1.1 });
const HARD = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.5, metalness: 0.15, bumpMap: noiseTex(6), bumpScale: 0.3 });
export const F = c => ({ b: FAB, c });
export const H = c => ({ b: HARD, c });
const LOD_MAP = { blk: 'gm', pad: 'gm', rubber: 'gm', steel: 'gm', coat: 'gm', lens: 'gm', fiber: 'dot', brass: 'gm', cyan: 'dot' };
const matOf = m => (typeof m === 'string' ? mat(LODL && LOD_MAP[m] ? LOD_MAP[m] : m) : m);

// ---------------------------------------------------------------- Geometrie-Werkzeuge
const gc = new Map();
const G = (k, f) => { let g = gc.get(k); if (!g) gc.set(k, g = f()); return g; };
const UB = new THREE.BoxGeometry(1, 1, 1);
let LODL = 0; // 0 = Ego/Detail, 1 = Dritte Person (weniger Details)
const RBG = (w, h, d, r, lod = 0) => { const sg = (lod || LODL) ? 1 : (Math.min(w, h, d) > 0.03 ? 2 : 1); return G(`rb${w}|${h}|${d}|${r}|${sg}`, () => { const m = Math.min(w, h, d) / 2 - 1e-4; return new RoundedBoxGeometry(w, h, d, sg, Math.min(r, m)); }); };
// Zylinder entlang Z: rRear bei +z, rFront bei -z (Mündungsseite)
const CZG = (rRear, rFront, len, seg = 16) => G(`cz${rRear}|${rFront}|${len}|${seg}`, () => new THREE.CylinderGeometry(rFront, rRear, len, seg).rotateX(-Math.PI / 2));
const CXG = (r, len, seg = 14) => G(`cx${r}|${len}|${seg}`, () => new THREE.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2));
const CYG = (rt, rb, len, seg = 14) => G(`cy${rt}|${rb}|${len}|${seg}`, () => new THREE.CylinderGeometry(rt, rb, len, seg));
const SPG = (r, w = 14, h = 10) => G(`sp${r}|${w}|${h}`, () => new THREE.SphereGeometry(r, w, h));
// Lathe: Profil [[radius, z-Richtung Mündung(+)]]
const LZG = (pts, seg = 20) => new THREE.LatheGeometry(pts.slice().reverse().map(([r, y]) => new THREE.Vector2(r, y)), seg).rotateX(-Math.PI / 2);

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3();
class Parts {
  constructor() { this.map = new Map(); }
  _push(g, m) {
    let k;
    if (m && m.c !== undefined) { k = m.b; const col = new THREE.Color(m.c), n = g.attributes.position.count, arr = new Float32Array(n * 3); for (let i = 0; i < n; i++) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; } g.setAttribute('color', new THREE.BufferAttribute(arr, 3)); }
    else k = matOf(m);
    let a = this.map.get(k); if (!a) this.map.set(k, a = []); a.push(g);
  }
  _prep(geo) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    return g;
  }
  add(geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const g = this._prep(geo); _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz)); g.applyMatrix4(_m); this._push(g, m); return this;
  }
  addQ(geo, m, p, q, sc = null) { const g = this._prep(geo); _m.compose(p, q, sc || _s.set(1, 1, 1)); g.applyMatrix4(_m); this._push(g, m); return this; }
  // Kapsel zwischen zwei Punkten
  cap(m, a, b, r, seg = 8) {
    _d.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const L = _d.length(); if (L < 1e-5) return this; _d.normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(_y, _d); const g = G(`cap${r}|${L.toFixed(4)}|${seg}`, () => new THREE.CapsuleGeometry(r, L, seg > 6 ? 3 : 2, seg));
    return this.addQ(g, m, new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q);
  }
  empty() { return this.map.size === 0; }
  build(into = new THREE.Group(), cast = true) {
    for (const [m, list] of this.map) { const mg = mergeGeometries(list, false); const me = new THREE.Mesh(mg, m); me.castShadow = cast; me.receiveShadow = false; into.add(me); }
    return into;
  }
  // zentrierte Einzel-Mesh-Variante (für bewegliche Teile wie Magazine)
  buildCentered(cast = false) {
    const geos = []; for (const [, l] of this.map) geos.push(...l);
    const mg = mergeGeometries(geos, false); mg.computeBoundingBox(); const c = mg.boundingBox.getCenter(new THREE.Vector3()); mg.translate(-c.x, -c.y, -c.z);
    const first = this.map.keys().next().value; const me = new THREE.Mesh(mg, first); me.position.copy(c); me.castShadow = cast; return me;
  }
}
// kurze Helfer, die an ein Parts-Objekt gebunden sind
function tools(P, lod = 0) {
  return {
    P,
    rb: (w, h, d, x, y, z, m, r = 0.003, rx = 0, ry = 0, rz = 0) => P.add(r > 0 ? RBG(w, h, d, r, lod) : UB, m, x, y, z, rx, ry, rz, r > 0 ? 1 : w, r > 0 ? 1 : h, r > 0 ? 1 : d),
    bx: (w, h, d, x, y, z, m, rx = 0, ry = 0, rz = 0) => P.add(UB, m, x, y, z, rx, ry, rz, w, h, d),
    cz: (r, len, x, y, z, m, seg = 16, rf = r) => P.add(CZG(r, rf, len, seg), m, x, y, z),
    cx: (r, len, x, y, z, m, seg = 12) => P.add(CXG(r, len, seg), m, x, y, z),
    cy: (r, len, x, y, z, m, seg = 12, rb = r) => P.add(CYG(r, rb, len, seg), m, x, y, z),
    sp: (r, x, y, z, m, sx = 1, sy = 1, sz = 1) => P.add(SPG(r), m, x, y, z, 0, 0, 0, sx, sy, sz),
    lz: (pts, seg, x, y, z, m) => P.add(LZG(pts, seg), m, x, y, z),
    cap: (m, a, b, r) => P.cap(m, a, b, r),
    tg: (x, y, z, rad = 0.02) => P.add(G(`tg${rad}`, () => new THREE.TorusGeometry(rad, 0.0028, 6, 14, Math.PI)), 'blk', x, y, z, 0, Math.PI / 2, Math.PI),
  };
}
// Picatinny-Schiene
function rail(t, z0, z1, y, w = 0.021, m = 'blk') {
  const len = Math.abs(z1 - z0), zc = (z0 + z1) / 2; t.rb(w, 0.007, len, 0, y, zc, m, 0.0015);
  if (LODL) { t.bx(w * 0.98, 0.0045, len, 0, y + 0.0055, zc, m); return; }
  for (let z = Math.min(z0, z1) + 0.006; z < Math.max(z0, z1) - 0.003; z += 0.0105) t.bx(w * 0.98, 0.0045, 0.0048, 0, y + 0.0055, z, m);
}
// Rotpunkt-/Reflexvisier (offener Rahmen)
function reflex(t, z, y, big = false) {
  const w = big ? 0.044 : 0.036, hh = big ? 0.044 : 0.036, dd = big ? 0.07 : 0.056, cy = y + 0.012 + hh / 2;
  t.rb(0.03, 0.012, dd, 0, y + 0.006, z, 'blk', 0.002); // Fuß
  t.rb(0.005, hh, dd, w / 2 - 0.0025, cy, z, 'blk', 0.0015); t.rb(0.005, hh, dd, -w / 2 + 0.0025, cy, z, 'blk', 0.0015); // Seitenwände
  t.rb(w, 0.006, dd + 0.004, 0, cy + hh / 2, z, 'blk', 0.002); // Dach
  t.bx(w - 0.01, hh - 0.008, 0.0015, 0, cy - 0.003, z - 0.004, 'glass'); // Scheibe
  t.bx(w - 0.012, 0.002, 0.0016, 0, cy - 0.003 + (hh - 0.008) / 2, z - 0.004, 'coat');
  t.sp(0.0016, 0, cy - 0.003, z + 0.004, 'dot'); t.cy(0.003, 0.004, 0, cy + hh / 2 + 0.003, z + dd / 2 - 0.01, 'steel', 8); // Dot + Helligkeitsrad
}
// ACOG-artiges Visier (durchsichtig: Rohr ohne Verschlussscheiben)
function acog(t, z, y) {
  t.rb(0.028, 0.012, 0.1, 0, y + 0.006, z, 'blk', 0.002);
  t.lz([[0.0215, 0.0], [0.0195, 0.01], [0.019, 0.1], [0.021, 0.11], [0.0245, 0.118], [0.0275, 0.135], [0.0305, 0.15], [0.0305, 0.17]], 22, 0, y + 0.036, z + 0.08, 'blk');
  t.cz(0.0243, 0.002, 0, y + 0.036, z - 0.0905, 'glass', 20); t.cz(0.0185, 0.002, 0, y + 0.036, z + 0.0825, 'glass', 16);
  t.cap('fiber', [0.0, y + 0.064, z - 0.055], [0.0, y + 0.066, z + 0.02], 0.0035); t.rb(0.012, 0.016, 0.03, 0, y + 0.054, z - 0.02, 'blk', 0.003);
  t.cy(0.0075, 0.012, 0.0, y + 0.06, z + 0.02, 'gm', 10); t.cx(0.0075, 0.012, 0.027, y + 0.036, z + 0.02, 'gm', 10);
}
// Zielfernrohr (Rohr offen, Linsen transparent)
const OPEN_CZ = (r, len, seg) => G(`ocz${r}|${len}|${seg}`, () => new THREE.CylinderGeometry(r, r, len, seg, 1, true).rotateX(-Math.PI / 2));
function scope(t, z, y, len = 0.3, big = false) {
  const R = big ? 0.0235 : 0.019, ob = big ? 0.036 : 0.029, cyy = y + 0.032;
  t.P.add(OPEN_CZ(R, len, 22), 'blk', 0, cyy, z);
  t.lz([[ob * 0.7, 0], [ob, 0.01], [ob, 0.075], [R, 0.095]], 22, 0, cyy, z - len / 2 + 0.02, 'blk');
  t.cz(ob * 0.94, 0.003, 0, cyy, z - len / 2 - 0.074, 'glass', 20);
  t.lz([[R * 1.25, 0], [R * 1.4, 0.01], [R * 1.2, 0.05], [R, 0.07]], 20, 0, cyy, z + len / 2 + 0.05, 'blk');
  t.cz(R * 1.12, 0.002, 0, cyy, z + len / 2 + 0.05, 'glass', 16);
  t.cy(0.011, 0.02, 0, cyy + R + 0.008, z - 0.01, 'gm', 12); t.cx(0.011, 0.02, R + 0.01, cyy, z - 0.01, 'gm', 12);
  for (const dz of [-0.06, 0.07]) t.rb(0.026, 0.0095, 0.014, 0, y + 0.0085, z + dz, 'blk', 0.002);
  t.rb(0.02, 0.012, len * 0.5, 0, y + 0.006, z, 'blk', 0.002);
}
// Mündungsfeuerdämpfer / Kompensator / Schalldämpfer
function flashHider(t, z, r = 0.0125, len = 0.07) {
  t.cz(r, len, 0, 0, z, 'blk', 16);
  if (!LODL) for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; t.bx(0.004, 0.003, len * 0.55, Math.cos(a) * r, Math.sin(a) * r, z - len * 0.1, 'pad', 0, 0, a + Math.PI / 2); }
  t.cz(r * 0.55, 0.004, 0, 0, z - len / 2 - 0.001, 'pad', 10);
}
function suppressor(t, z, len = 0.2, r = 0.0225) {
  t.lz([[0.001, 0], [r * 0.8, 0], [r, 0.006], [r, len - 0.006], [r * 0.85, len], [r * 0.4, len], [0.001, len]], 22, 0, 0, z + len / 2, 'blk');
  t.cz(r * 1.02, 0.01, 0, 0, z + len * 0.2 - len / 2 + len * 0.6, 'gm', 22); t.cz(r * 1.02, 0.008, 0, 0, z - len / 2 + len * 0.2, 'gm', 22);
}
// Seitenprofil [[z,y],...] zu Körper der Breite width extrudieren (x = Breite)
const PROF = (key, pts, width, bev = 0.002) => G('pf' + key, () => {
  const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: width - bev * 2, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: 2, curveSegments: 1 });
  g.translate(0, 0, -(width - bev * 2) / 2); g.rotateY(-Math.PI / 2); return g;
});
// Rillen-Bänder entlang der (geneigten) Griffachse
function gripBands(t, cx, cy, cz, tilt, len, w, d, n, mat = 'pad') {
  if (LODL) return;
  for (let i = 0; i < n; i++) { const a = (i / (n - 1) - 0.5) * len; t.bx(w, 0.0022, d, cx, cy + Math.cos(tilt) * a, cz + Math.sin(tilt) * a, mat, tilt); }
}
function curvedMagGeo(width, len, thick, curve, taper = 1.0) {
  const N = 10, L = [], R = [];
  for (let i = 0; i <= N; i++) { const u = i / N, zc = curve * u * u, y = -len * u, th = thick * (1 + (taper - 1) * u) / 2; L.push([zc - th, y]); R.push([zc + th, y]); }
  const sh = new THREE.Shape(); sh.moveTo(L[0][0], L[0][1]); for (const p of L) sh.lineTo(p[0], p[1]); for (let i = R.length - 1; i >= 0; i--) sh.lineTo(R[i][0], R[i][1]); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: width, bevelEnabled: true, bevelSize: 0.0018, bevelThickness: 0.0018, bevelSegments: 1, curveSegments: 1 });
  g.translate(0, 0, -width / 2); g.rotateY(-Math.PI / 2); return g;
}
function addMag(P, key, w, len, th, curve, x, y, z, m = 'blk', taper = 1.0, tilt = 0) { return P.add(G(key, () => curvedMagGeo(w, len, th, curve, taper)), m, x, y, z, tilt); }

// ---------------------------------------------------------------- Waffen
// Waffe: -Z = Mündung, Bohrungsachse y = 0. Anker: muzzle, grip (rechte Hand), fore (linke Hand), sight; userData: mag, sightY, len, sightZ
const BUILD = {};

function stockGen(t, z0, len, hF, hR, bF, bR, width, mat) {
  t.P.add(PROF(`sg${z0}|${len}|${hF}|${hR}|${bF}|${bR}|${width}`, [[0, hF], [len * 0.55, (hF + hR) / 2 + 0.004], [len, hR], [len + 0.002, bR + 0.01], [len - 0.012, bR], [len * 0.6, (bF + bR) / 2], [0, bF]], width, 0.004), mat, 0, 0, z0);
  t.rb(width + 0.002, hR - bR, 0.016, 0, (hR + bR) / 2, z0 + len + 0.008, 'rubber', 0.006);
}
function m4lower(t, P, o = {}) {
  t.rb(0.05, 0.064, 0.2, 0, -0.047, -0.04, 'blk', 0.005); t.rb(0.044, 0.05, 0.075, 0, -0.085, -0.08, 'blk', 0.004);
  t.rb(0.034, 0.115, 0.05, 0, -0.105, 0.045, 'poly', 0.011, -0.32); gripBands(t, 0, -0.105, 0.045, -0.32, 0.09, 0.0352, 0.0515, 6);
  t.tg(0, -0.078, -0.052, 0.022); t.rb(0.006, 0.024, 0.008, 0, -0.07, -0.048, 'blk', 0.002, 0.25); t.bx(0.005, 0.014, 0.012, 0.027, -0.043, -0.07, 'steel'); t.bx(0.006, 0.02, 0.014, -0.027, -0.04, -0.092, 'steel');
}
function m4stock(t, z0 = 0.1, o = {}) {
  t.cz(0.0125, 0.2, 0, -0.006, z0 + 0.1, 'blk', 14);
  t.P.add(PROF('m4s', [[0, 0.028], [0.08, 0.034], [0.15, 0.04], [0.208, 0.046], [0.21, -0.09], [0.19, -0.094], [0.1, -0.055], [0.0, -0.034]], 0.038, 0.004), 'poly', 0, 0, z0 + 0.06);
  t.rb(0.04, 0.115, 0.02, 0, -0.022, z0 + 0.274, 'rubber', 0.007, -0.1); t.bx(0.004, 0.012, 0.09, 0.0205, -0.02, z0 + 0.17, 'pad'); t.bx(0.004, 0.012, 0.09, -0.0205, -0.02, z0 + 0.17, 'pad');
}
function mlokHandguard(t, z0, z1, r = 0.029, sides = 8) {
  const len = z1 - z0, zc = (z0 + z1) / 2; t.cz(r, len, 0, 0, zc, 'blk', sides);
  if (!LODL) for (let k = 0; k < Math.floor(len / 0.034); k++) { const z = z0 + 0.025 + k * 0.034; for (const [x, y, rz] of [[r * 0.93, 0.0, 0], [-r * 0.93, 0.0, 0]]) t.bx(0.004, 0.01, 0.024, x, y, z + 0.002, 'pad'); t.bx(0.01, 0.004, 0.024, 0, -r * 0.93, z + 0.002, 'pad'); }
  t.cz(r * 1.12, 0.012, 0, 0, z1 + 0.006, 'gm', 14);
}

BUILD.k16 = (P, MG, t, acc, o) => {
  // Oberer Receiver + Griff + Kolben (M4-artig)
  t.rb(0.05, 0.062, 0.27, 0, 0.004, -0.07, 'blk', 0.006); t.rb(0.0045, 0.022, 0.056, 0.0275, 0.002, -0.05, 'gm', 0.001); t.cx(0.004, 0.012, 0.03, 0.01, -0.1, 'steel', 8);
  t.rb(0.026, 0.016, 0.034, 0, 0.034, 0.075, 'blk', 0.004); t.rb(0.006, 0.016, 0.01, 0.015, 0.034, 0.093, 'gm', 0.002);
  rail(t, -0.31, 0.09, 0.0385);
  m4lower(t, P); m4stock(t, 0.1);
  mlokHandguard(t, -0.52, -0.2, 0.0295, 10); t.rb(0.052, 0.054, 0.012, 0, 0.0, -0.205, 'gm', 0.004);
  t.cz(0.0085, 0.2, 0, 0.0, -0.62, 'gm', 12); t.rb(0.026, 0.034, 0.038, 0, 0.002, -0.585, 'gm', 0.004); t.rb(0.007, 0.036, 0.012, 0, 0.034, -0.585, 'gm', 0.002);
  flashHider(t, -0.755, 0.0125, 0.07);
  reflex(t, -0.07, 0.0425); t.rb(0.016, 0.02, 0.07, 0, 0.056, -0.28, 'poly', 0.004); // Flip-up Backup
  addMag(MG, 'magSTD', 0.032, 0.17, 0.034, 0.03, 0, -0.07, -0.08, 'blk');
  t.bx(0.032, 0.006, 0.04, 0, -0.245, -0.07, 'rubber');
  o.sightY = 0.07; o.len = 0.78; o.muzzle = [0, 0, -0.795]; o.grip = [0, -0.085, 0.04]; o.fore = [0, -0.032, -0.38]; o.sight = [0, 0.07, -0.07];
};
BUILD.volt_c = (P, MG, t, acc, o) => {
  t.rb(0.05, 0.062, 0.26, 0, 0.004, -0.06, 'tan', 0.006); t.rb(0.0045, 0.022, 0.056, 0.0275, 0.002, -0.04, 'gm', 0.001); rail(t, -0.26, 0.09, 0.0385, 0.021, 'tan');
  m4lower(t, P); m4stock(t, 0.1); mlokHandguard(t, -0.4, -0.18, 0.031, 8);
  suppressor(t, -0.52, 0.2, 0.024); t.cz(0.0085, 0.1, 0, 0, -0.46, 'gm', 10);
  acog(t, -0.06, 0.0425);
  t.rb(0.02, 0.032, 0.028, 0.03, 0.0, -0.3, 'blk', 0.004); t.cz(0.007, 0.03, 0.03, 0.0, -0.3, 'cyan', 8); // Laser/Licht
  addMag(MG, 'magSTD2', 0.032, 0.17, 0.034, 0.03, 0, -0.07, -0.08, 'tan'); t.bx(0.032, 0.006, 0.04, 0, -0.245, -0.07, 'rubber');
  o.sightY = 0.085; o.len = 0.72; o.muzzle = [0, 0, -0.72]; o.grip = [0, -0.085, 0.04]; o.fore = [0, -0.032, -0.32]; o.sight = [0, 0.085, -0.06];
};
BUILD.aegis18 = (P, MG, t, acc, o) => {
  // Kalaschnikow-Silhouette mit Holz
  t.rb(0.048, 0.07, 0.3, 0, 0.0, -0.08, 'gm', 0.006); t.rb(0.052, 0.012, 0.28, 0, 0.032, -0.08, 'blk', 0.003); t.bx(0.004, 0.02, 0.08, 0.025, 0.006, -0.08, 'blk');
  t.rb(0.04, 0.06, 0.12, 0, -0.045, -0.08, 'gm', 0.005); t.tg(0, -0.076, -0.03, 0.026); t.rb(0.006, 0.024, 0.008, 0, -0.067, -0.025, 'blk', 0.002, 0.2);
  t.rb(0.034, 0.1, 0.045, 0, -0.095, 0.05, 'wood', 0.01, -0.28);
  stockGen(t, 0.06, 0.3, 0.03, 0.04, -0.03, -0.1, 0.04, 'wood'); t.rb(0.032, 0.014, 0.03, 0, 0.044, 0.04, 'blk', 0.003);
  t.cz(0.0155, 0.32, 0, 0.012, -0.36, 'wood', 14, 0.0155); t.rb(0.046, 0.046, 0.15, 0, -0.012, -0.42, 'wood', 0.01);
  t.cz(0.008, 0.45, 0, 0.0, -0.45, 'gm', 12); t.cz(0.0075, 0.3, 0, 0.0295, -0.4, 'steel', 10); t.rb(0.018, 0.042, 0.034, 0, 0.022, -0.665, 'gm', 0.003); t.rb(0.008, 0.026, 0.01, 0, 0.056, -0.665, 'gm', 0.002);
  t.cz(0.013, 0.04, 0, 0.0, -0.72, 'blk', 14); t.cz(0.016, 0.012, 0, 0.0, -0.705, 'blk', 14); t.rb(0.012, 0.018, 0.02, 0, 0.044, -0.06, 'steel', 0.002);
  addMag(MG, 'magAK', 0.034, 0.21, 0.036, -0.075, 0, -0.06, -0.12, 'tan', 1.05);
  t.rb(0.018, 0.02, 0.07, 0, 0.044, -0.22, 'blk', 0.003); reflex(t, -0.1, 0.05);
  o.sightY = 0.085; o.len = 0.74; o.muzzle = [0, 0, -0.74]; o.grip = [0, -0.085, 0.045]; o.fore = [0, -0.012, -0.42]; o.sight = [0, 0.085, -0.1];
};

BUILD.orbit9 = (P, MG, t, acc, o) => {
  // Schlanke SMG mit integriertem Dämpfer, Klappschaft
  t.rb(0.046, 0.066, 0.26, 0, 0.0, -0.1, 'blk', 0.007); t.rb(0.044, 0.05, 0.2, 0, 0.002, -0.33, 'gm', 0.01);
  for (let k = 0; k < 7; k++) { const z = -0.24 - k * 0.025; t.bx(0.046, 0.008, 0.012, 0, 0.0, z, 'pad'); }
  t.cz(0.0225, 0.2, 0, 0.003, -0.52, 'blk', 18); t.cz(0.0235, 0.014, 0, 0.003, -0.42, 'gm', 18); t.cz(0.0235, 0.008, 0, 0.003, -0.62, 'gm', 18);
  rail(t, -0.24, 0.05, 0.036); t.rb(0.03, 0.054, 0.15, 0, 0.012, 0.12, 'blk', 0.008); // Hinterteil
  t.rb(0.034, 0.1, 0.044, 0, -0.082, 0.03, 'poly', 0.01, -0.25); gripBands(t, 0, -0.082, 0.03, -0.25, 0.07, 0.0352, 0.0455, 5);
  t.tg(0, -0.052, -0.05, 0.019);
  addMag(MG, 'magSMG', 0.028, 0.16, 0.038, 0.02, 0, -0.04, -0.12, 'blk');
  // Klappschaft: Draht + Polster
  t.cap('steel', [0.012, 0.01, 0.19], [0.012, 0.01, 0.34], 0.0035); t.cap('steel', [-0.012, 0.01, 0.19], [-0.012, 0.01, 0.34], 0.0035); t.cap('steel', [0.012, 0.01, 0.34], [-0.012, 0.01, 0.34], 0.0035); t.rb(0.03, 0.07, 0.016, 0, 0.0, 0.34, 'rubber', 0.006);
  t.rb(0.022, 0.042, 0.03, 0, -0.04, -0.28, 'poly', 0.006); t.rb(0.02, 0.014, 0.05, 0, 0.026, -0.3, 'blk', 0.003);
  reflex(t, -0.05, 0.0385); t.rb(0.012, 0.01, 0.05, 0, 0.044, -0.52, 'gm', 0.002);
  o.sightY = 0.065; o.len = 0.64; o.muzzle = [0, 0.003, -0.625]; o.grip = [0, -0.07, 0.035]; o.fore = [0, -0.03, -0.3]; o.sight = [0, 0.065, -0.05];
};
BUILD.vx9 = (P, MG, t, acc, o) => {
  // Kompakte SMG, Tan/Schwarz, Vorderschaft
  t.rb(0.048, 0.07, 0.28, 0, 0.0, -0.09, 'tan', 0.008); t.rb(0.046, 0.06, 0.22, 0, -0.005, -0.31, 'blk', 0.01); rail(t, -0.4, 0.04, 0.037);
  for (let k = 0; k < 6; k++) { t.bx(0.048, 0.01, 0.012, 0, -0.005, -0.23 - k * 0.026, 'pad'); }
  t.cz(0.009, 0.12, 0, 0.004, -0.5, 'gm', 12); t.cz(0.015, 0.06, 0, 0.004, -0.56, 'blk', 14); for (let i = 0; i < 3; i++) t.bx(0.032, 0.005, 0.008, 0, 0.004 + 0.012, -0.54 - i * 0.015, 'pad');
  t.rb(0.034, 0.11, 0.046, 0, -0.088, 0.03, 'poly', 0.01, -0.22); gripBands(t, 0, -0.088, 0.03, -0.22, 0.08, 0.0352, 0.0475, 5);
  t.tg(0, -0.06, -0.05, 0.02);
  t.rb(0.032, 0.09, 0.034, 0, -0.1, -0.34, 'poly', 0.01); t.rb(0.034, 0.014, 0.052, 0, -0.05, -0.34, 'blk', 0.004);
  addMag(MG, 'magVX', 0.03, 0.2, 0.038, 0.0, 0, -0.06, -0.13, 'blk', 1.0, 0.08);
  t.rb(0.03, 0.07, 0.2, 0, 0.002, 0.18, 'poly', 0.01); t.rb(0.034, 0.09, 0.02, 0, 0.0, 0.29, 'rubber', 0.006); t.rb(0.028, 0.03, 0.12, 0, 0.034, 0.14, 'poly', 0.008);
  reflex(t, -0.1, 0.0425, true);
  o.sightY = 0.075; o.len = 0.6; o.muzzle = [0, 0.004, -0.59]; o.grip = [0, -0.07, 0.035]; o.fore = [0, -0.07, -0.34]; o.sight = [0, 0.075, -0.1];
};

function pistolFrame(t, P, o, { slideL = 0.19, slideH = 0.034, mag = 15 } = {}) {
  t.rb(0.031, slideH, slideL, 0, 0.022, -0.085, 'gm', 0.006); t.rb(0.025, 0.008, slideL - 0.01, 0, 0.022 + slideH / 2, -0.085, 'blk', 0.003);
  for (let i = 0; i < 6; i++) t.bx(0.033, 0.026, 0.0028, 0, 0.022, 0.0 + i * 0.0065 - 0.012 + 0.0, 'pad');
  for (let i = 0; i < 4; i++) t.bx(0.033, 0.026, 0.0028, 0, 0.022, -0.115 - i * 0.0065, 'pad');
  t.bx(0.002, 0.014, 0.045, 0.0156, 0.028, -0.075, 'pad'); // Auswurffenster
  t.rb(0.027, 0.03, 0.14, 0, -0.008, -0.07, 'poly', 0.005); t.bx(0.027, 0.004, 0.03, 0, -0.025, -0.125, 'blk');
  t.rb(0.031, 0.105, 0.05, 0, -0.062, 0.0, 'poly', 0.01, -0.2); gripBands(t, 0, -0.062, 0.0, -0.2, 0.085, 0.0325, 0.0515, 6);
  t.tg(0, -0.018, -0.06, 0.02); t.rb(0.006, 0.022, 0.007, 0, -0.012, -0.048, 'blk', 0.002, 0.3);
  t.rb(0.006, 0.012, 0.012, 0, 0.0485, -0.168, 'blk', 0.002); t.rb(0.02, 0.01, 0.012, 0, 0.0485, 0.004, 'blk', 0.002); t.bx(0.002, 0.006, 0.002, 0, 0.0562, -0.168, 'steel');
  t.bx(0.002, 0.004, 0.002, 0.007, 0.0545, 0.004, 'steel'); t.bx(0.002, 0.004, 0.002, -0.007, 0.0545, 0.004, 'steel');
  P.add(RBG(0.025, 0.1, 0.044, 0.006), 'blk', 0, -0.07, 0.007, -0.2);
}
BUILD.p20 = (P, MG, t, acc, o) => {
  pistolFrame(t, P, o); t.cz(0.0055, 0.014, 0, 0.022, -0.182, 'steel', 10);
  t.rb(0.034, 0.008, 0.056, 0, -0.1, -0.003, 'rubber', 0.003, -0.2);
  t.bx(0.0026, 0.004, 0.0026, 0, 0.0555, -0.172, 'dot');
  P.add(RBG(0.024, 0.1, 0.042, 0.005), 'blk', 0, -0.078, 0.0, -0.2); // Magazin-Kern im Griff
  MG.add(RBG(0.022, 0.07, 0.04, 0.004), 'steel', 0, -0.1, 0.0, -0.2); MG.add(RBG(0.034, 0.01, 0.054, 0.003), 'rubber', 0, -0.137, -0.012, -0.2);
  o.sightY = 0.058; o.len = 0.19; o.muzzle = [0, 0.022, -0.19]; o.grip = [0, -0.04, 0.004]; o.fore = [-0.002, -0.07, -0.01]; o.sight = [0, 0.058, -0.08];
};
BUILD.hornet = (P, MG, t, acc, o) => {
  pistolFrame(t, P, o, { slideL: 0.2 });
  // Kompensator + verlängertes Magazin + Mini-Reflex
  t.rb(0.03, 0.03, 0.03, 0, 0.022, -0.198, 'blk', 0.005); for (let i = 0; i < 3; i++) t.bx(0.032, 0.004, 0.006, 0, 0.0375, -0.19 - i * 0.01, 'pad');
  t.rb(0.02, 0.018, 0.034, 0, 0.0585, -0.06, 'blk', 0.003); t.bx(0.014, 0.01, 0.0014, 0, 0.066, -0.0775, 'glass'); t.sp(0.0013, 0, 0.066, -0.05, 'dot');
  t.rb(0.012, 0.02, 0.05, 0, -0.03, -0.165, 'blk', 0.003);
  MG.add(RBG(0.022, 0.12, 0.04, 0.004), 'blk', 0, -0.13, 0.005, -0.2); MG.add(RBG(0.034, 0.01, 0.054, 0.003), 'rubber', 0, -0.195, -0.01, -0.2);
  o.sightY = 0.07; o.len = 0.21; o.muzzle = [0, 0.022, -0.215]; o.grip = [0, -0.04, 0.004]; o.fore = [-0.002, -0.07, -0.01]; o.sight = [0, 0.066, -0.06];
};
BUILD.magnum = (P, MG, t, acc, o) => {
  // Revolver
  t.rb(0.028, 0.06, 0.11, 0, 0.0, -0.01, 'steel', 0.008); t.rb(0.03, 0.05, 0.09, 0, 0.012, 0.045, 'steel', 0.01);
  t.lz([[0.001, 0], [0.0295, 0], [0.0305, 0.003], [0.0305, 0.055], [0.0295, 0.058], [0.001, 0.058]], 18, 0, 0.012, -0.045, 'steel');
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; t.cz(0.0075, 0.004, Math.cos(a) * 0.0185, 0.012 + Math.sin(a) * 0.0185, -0.073, 'pad', 8); t.bx(0.003, 0.003, 0.04, Math.cos(a + 0.52) * 0.0305, 0.012 + Math.sin(a + 0.52) * 0.0305, -0.045, 'pad', 0, 0, a + 0.52); }
  t.cz(0.0095, 0.17, 0, 0.026, -0.17, 'steel', 14); t.rb(0.012, 0.026, 0.17, 0, 0.005, -0.15, 'steel', 0.004); t.rb(0.014, 0.012, 0.17, 0, 0.044, -0.155, 'blk', 0.003);
  t.rb(0.006, 0.018, 0.012, 0, 0.056, -0.232, 'steel', 0.002); t.cz(0.012, 0.005, 0, 0.026, -0.258, 'steel', 12); t.rb(0.006, 0.012, 0.012, 0, 0.043, 0.07, 'blk', 0.002);
  t.rb(0.008, 0.026, 0.02, 0, 0.034, 0.085, 'steel', 0.003, 0.5); t.tg(0, -0.022, -0.012, 0.022);
  t.rb(0.036, 0.11, 0.065, 0, -0.065, 0.062, 'wood', 0.012, -0.34); t.rb(0.04, 0.014, 0.06, 0, -0.118, 0.073, 'steel', 0.004, -0.34);
  o.sightY = 0.056; o.len = 0.26; o.muzzle = [0, 0.026, -0.265]; o.grip = [0, -0.03, 0.05]; o.fore = [-0.002, -0.08, 0.045]; o.sight = [0, 0.056, 0.0];
};

BUILD.rampart = (P, MG, t, acc, o) => {
  // Vorderschaftrepetierer
  t.rb(0.048, 0.07, 0.3, 0, 0.0, -0.06, 'gm', 0.007); t.bx(0.004, 0.018, 0.06, 0.0245, 0.01, -0.0, 'pad'); t.rb(0.012, 0.016, 0.03, 0, 0.034, 0.04, 'gm', 0.003);
  t.cz(0.0175, 0.62, 0, 0.018, -0.57, 'gm', 18); t.cz(0.0165, 0.5, 0, -0.026, -0.51, 'blk', 16); t.rb(0.012, 0.01, 0.56, 0, 0.0385, -0.56, 'blk', 0.002);
  t.cz(0.0215, 0.012, 0, -0.026, -0.755, 'steel', 14);
  t.rb(0.05, 0.056, 0.2, 0, -0.026, -0.44, 'poly', 0.014); for (let i = 0; i < 7; i++) t.bx(0.052, 0.034, 0.004, 0, -0.026, -0.36 - i * 0.022, 'pad');
  t.rb(0.034, 0.1, 0.05, 0, -0.095, 0.04, 'poly', 0.01, -0.28); t.tg(0, -0.056, -0.04, 0.022);
  stockGen(t, 0.07, 0.32, 0.022, 0.03, -0.04, -0.11, 0.042, 'poly');
  t.sp(0.0045, 0, 0.0385 + 0.008, -0.86, 'steel', 1, 1, 1); t.cz(0.004, 0.03, 0, 0.048, -0.84, 'blk', 8);
  rail(t, -0.15, 0.1, 0.037);
  MG.add(RBG(0.034, 0.016, 0.05, 0.004), 'steel', 0, -0.052, -0.09, 0); // Ladeklappe / Patronenzuführung (animiertes Teil)
  o.sightY = 0.055; o.len = 0.9; o.muzzle = [0, 0.018, -0.885]; o.grip = [0, -0.085, 0.04]; o.fore = [0, -0.026, -0.44]; o.sight = [0, 0.055, 0.0];
};
BUILD.hex8 = (P, MG, t, acc, o) => {
  // Halbautomat mit Rohrmagazin, Taktikschaft, Rotpunkt
  t.rb(0.05, 0.074, 0.32, 0, 0.0, -0.05, 'blk', 0.008); t.rb(0.012, 0.014, 0.03, 0.028, 0.012, -0.02, 'steel', 0.003);
  t.cz(0.0175, 0.64, 0, 0.012, -0.55, 'blk', 18); t.cz(0.0175, 0.62, 0, -0.03, -0.52, 'blk', 16); t.rb(0.02, 0.012, 0.6, 0, 0.034, -0.56, 'tan', 0.003); rail(t, -0.1, 0.12, 0.0385, 0.021, 'blk');
  t.rb(0.056, 0.05, 0.24, 0, 0.0, -0.4, 'tan', 0.012); for (let i = 0; i < 6; i++) t.bx(0.058, 0.03, 0.004, 0, 0.0, -0.3 - i * 0.026, 'pad');
  t.cz(0.025, 0.04, 0, -0.03, -0.76, 'blk', 14); t.cz(0.0195, 0.015, 0, 0.012, -0.77, 'steel', 14);
  t.rb(0.034, 0.1, 0.05, 0, -0.095, 0.04, 'poly', 0.01, -0.28); t.tg(0, -0.056, -0.04, 0.022);
  stockGen(t, 0.07, 0.31, 0.024, 0.036, -0.04, -0.11, 0.04, 'tan');
  reflex(t, -0.0, 0.0425);
  MG.add(RBG(0.034, 0.016, 0.05, 0.004), 'steel', 0, -0.058, -0.1, 0);
  o.sightY = 0.07; o.len = 0.78; o.muzzle = [0, 0.012, -0.8]; o.grip = [0, -0.085, 0.04]; o.fore = [0, -0.012, -0.4]; o.sight = [0, 0.07, 0.0];
};

BUILD.maul = (P, MG, t, acc, o) => {
  // MG mit Gurtkasten, Tragegriff, Zweibein
  t.rb(0.06, 0.1, 0.42, 0, 0.0, -0.1, 'blk', 0.01); rail(t, -0.3, 0.1, 0.056, 0.024); t.rb(0.054, 0.024, 0.08, 0, 0.058, -0.46, 'blk', 0.005);
  t.rb(0.058, 0.07, 0.3, 0, 0.0, -0.46, 'gm', 0.012); for (let k = 0; k < 7; k++) { t.bx(0.06, 0.008, 0.014, 0, 0.0, -0.34 - k * 0.032, 'pad'); }
  t.cz(0.0125, 0.42, 0, 0.0, -0.8, 'gm', 14); t.cz(0.022, 0.2, 0, 0.0, -0.78, 'blk', 16); t.cz(0.024, 0.01, 0, 0.0, -0.82, 'gm', 16); t.cz(0.0205, 0.07, 0, 0.0, -1.0, 'blk', 14);
  t.cap('blk', [0, 0.068, -0.22], [0, 0.11, -0.3], 0.007); t.cap('blk', [0, 0.11, -0.3], [0, 0.11, -0.52], 0.007); t.cap('blk', [0, 0.11, -0.52], [0, 0.068, -0.6], 0.007);
  t.rb(0.024, 0.07, 0.034, 0, -0.07, -0.5, 'poly', 0.008); t.rb(0.022, 0.05, 0.04, 0, -0.095, 0.0, 'poly', 0.01, -0.2);
  t.rb(0.034, 0.11, 0.05, 0, -0.095, 0.04, 'poly', 0.01, -0.3); t.tg(0, -0.056, -0.05, 0.022);
  stockGen(t, 0.09, 0.34, 0.045, 0.07, -0.04, -0.12, 0.05, 'poly');
  for (const sx of [-1, 1]) { t.cap('steel', [sx * 0.025, -0.03, -0.82], [sx * 0.075, -0.19, -0.9], 0.005); t.cap('steel', [sx * 0.075, -0.19, -0.9], [sx * 0.078, -0.28, -0.91], 0.004); t.rb(0.014, 0.01, 0.02, sx * 0.078, -0.285, -0.91, 'rubber', 0.003); }
  t.rb(0.036, 0.03, 0.05, 0, -0.036, -0.82, 'blk', 0.005);
  acog(t, -0.02, 0.0585);
  // Gurtkasten (bewegtes Teil) + Gurt
  MG.add(RBG(0.07, 0.13, 0.16, 0.014), 'poly', 0, -0.14, -0.14, 0); MG.add(RBG(0.072, 0.012, 0.162, 0.004), 'blk', 0, -0.2, -0.14, 0); MG.add(UB, 'brass', 0.0, -0.11, -0.0, 0, 0, 0, 0.012, 0.04, 0.08);
  for (let i = 0; i < 6; i++) MG.add(RBG(0.012, 0.012, 0.016, 0.003), 'brass', 0.012, -0.09 - i * 0.011, -0.075 + i * 0.004, 0, 0, 0.3);
  o.sightY = 0.1; o.len = 1.02; o.muzzle = [0, 0, -1.03]; o.grip = [0, -0.085, 0.04]; o.fore = [0, -0.03, -0.5]; o.sight = [0, 0.1, -0.02];
};

BUILD.sage_m = (P, MG, t, acc, o) => {
  // Halbautomatisches Scharfschützengewehr mit Zielfernrohr
  t.rb(0.05, 0.07, 0.33, 0, 0.002, -0.1, 'blk', 0.006); rail(t, -0.4, 0.1, 0.0405); t.rb(0.0045, 0.022, 0.056, 0.0275, 0.002, -0.05, 'gm', 0.001);
  m4lower(t, P); t.cz(0.0125, 0.17, 0, -0.004, 0.19, 'blk', 12);
  stockGen(t, 0.08, 0.3, 0.034, 0.065, -0.03, -0.1, 0.04, 'poly');
  mlokHandguard(t, -0.66, -0.22, 0.0315, 10); t.cz(0.0095, 0.3, 0, 0.0, -0.78, 'gm', 12); suppressor(t, -0.95, 0.15, 0.021);
  scope(t, -0.12, 0.0455, 0.25, false);
  for (const sx of [-1, 1]) { t.cap('steel', [sx * 0.025, -0.035, -0.6], [sx * 0.06, -0.15, -0.68], 0.004); t.cap('steel', [sx * 0.06, -0.15, -0.68], [sx * 0.063, -0.22, -0.69], 0.0035); }
  addMag(MG, 'magDMR', 0.032, 0.12, 0.034, 0.0, 0, -0.08, -0.09, 'blk');
  o.sightY = 0.0455 + 0.032; o.len = 1.1; o.muzzle = [0, 0, -1.1]; o.grip = [0, -0.085, 0.04]; o.fore = [0, -0.032, -0.45]; o.sight = [0, 0.0775, 0.075];
};
BUILD.longview = (P, MG, t, acc, o) => {
  // Repetierer-Scharfschützengewehr mit Lochschaft und Zweibein
  t.rb(0.046, 0.06, 0.34, 0, 0.0, -0.08, 'blk', 0.007); rail(t, -0.3, 0.06, 0.034, 0.024); t.rb(0.012, 0.012, 0.06, 0.0, 0.01, -0.12, 'steel', 0.003);
  t.cx(0.004, 0.05, 0.043, 0.012, 0.0, 'steel', 8); t.cap('steel', [0.043, 0.012, 0.0], [0.07, -0.01, 0.03], 0.004); t.sp(0.0095, 0.072, -0.012, 0.032, 'blk'); // Verschlussgriff
  stockGen(t, 0.06, 0.3, 0.03, 0.065, -0.06, -0.14, 0.044, 'wood'); t.rb(0.044, 0.05, 0.4, 0, -0.056, -0.2, 'wood', 0.012);
  t.rb(0.036, 0.1, 0.05, 0, -0.1, 0.05, 'wood', 0.012, -0.3);
  t.tg(0, -0.04, -0.05, 0.022);
  t.cz(0.0125, 0.86, 0, 0.0, -0.65, 'gm', 16); t.cz(0.0155, 0.5, 0, 0.0, -0.6, 'blk', 16); t.lz([[0.001, 0], [0.018, 0], [0.019, 0.004], [0.019, 0.06], [0.014, 0.075], [0.001, 0.075]], 18, 0, 0, -1.0, 'blk');
  for (let i = 0; i < 5; i++) t.bx(0.04, 0.003, 0.003, 0, 0.0, -0.99 - i * 0.012, 'pad');
  scope(t, -0.1, 0.037, 0.34, true);
  for (const sx of [-1, 1]) { t.cap('steel', [sx * 0.022, -0.05, -0.7], [sx * 0.09, -0.2, -0.74], 0.005); t.cap('steel', [sx * 0.09, -0.2, -0.74], [sx * 0.095, -0.3, -0.75], 0.004); t.rb(0.012, 0.01, 0.024, sx * 0.095, -0.305, -0.75, 'rubber', 0.003); }
  t.rb(0.036, 0.034, 0.04, 0, -0.066, -0.7, 'blk', 0.004);
  MG.add(RBG(0.03, 0.06, 0.07, 0.004), 'blk', 0, -0.08, -0.07, 0); // Kastenmagazin
  o.sightY = 0.037 + 0.032; o.len = 1.1; o.muzzle = [0, 0, -1.075]; o.grip = [0, -0.07, 0.05]; o.fore = [0, -0.05, -0.34]; o.sight = [0, 0.069, 0.14];
};

export function buildWeapon(id, accent = 0xc0a060, lod = 0) {
  const w = WEAPONS[id], g = new THREE.Group(); g.name = id; LODL = lod;
  const P = new Parts(), MG = new Parts(), t = tools(P, lod), tm = tools(MG, lod);
  const acc = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.5, metalness: 0.4 });
  const o = { sightY: 0.07, len: 0.8, muzzle: [0, 0, -0.8], grip: [0, -0.08, 0.03], fore: [0, -0.03, -0.3], sight: [0, 0.07, 0] };
  (BUILD[id] || BUILD.k16)(P, MG, t, acc, o);
  // kleiner Akzent (Operator-Farbe) am Griff/Schaft
  t.bx(0.0042, 0.012, 0.03, 0.0185, o.fore[1] + 0.012, o.fore[2], acc);
  P.build(g, true); void tm;
  const anchor = (n, p) => { const a = new THREE.Object3D(); a.position.set(p[0], p[1], p[2]); a.name = n; g.add(a); return a; };
  anchor('muzzle', o.muzzle); anchor('grip', o.grip); anchor('fore', o.fore); anchor('sight', o.sight);
  let mag = null;
  if (!MG.empty()) { mag = MG.buildCentered(true); mag.name = 'mag'; g.add(mag); }
  g.userData.mag = mag; g.userData.sightY = o.sightY; g.userData.len = o.len; g.userData.sightZ = o.sight[2]; g.userData.type = w.type;
  g.traverse(m => { if (m.isMesh) m.receiveShadow = false; });
  LODL = 0; return g;
}

// ---------------------------------------------------------------- Hände
// kind: 'R' (Griffhand), 'Lu' (Stützhand unter dem Handschutz), 'Ls' (Stützhand seitlich am Pistolengriff)
// Ursprung = Position des Waffen-Ankers; userData.wrist = Handgelenk relativ dazu (Waffenraum)
const handCache = {};
export function buildHand(kind, lod = 0) {
  const key = kind; const P = new Parts(), t = tools(P, lod); const g = new THREE.Group();
  const G1 = F(0x1b1c1e), PD = lod ? F(0x0f1011) : H(0x0f1011), RB = lod ? F(0x0d0d0e) : H(0x0d0d0e); const cap = (m, a, b, r) => P.cap(m, a, b, r, lod ? 5 : 8);
  let wrist;
  if (kind === 'R') {
    t.rb(0.036, 0.086, 0.045, 0.012, 0.004, 0.034, G1, 0.014);              // Handballen
    t.rb(0.02, 0.078, 0.06, 0.03, 0.004, 0.008, G1, 0.01);                   // Handrücken
    for (let i = 0; i < 4; i++) { const y = 0.03 - i * 0.02, r = i === 3 ? 0.0085 : 0.0098; cap(G1, [0.026, y, 0.025], [0.026, y, -0.022], r); cap(G1, [0.026, y, -0.022], [-0.004, y, -0.03], r); cap(G1, [-0.004, y, -0.03], [-0.014, y, -0.018], r * 0.92); }
    cap(G1, [-0.005, 0.03, 0.036], [-0.023, 0.03, 0.0], 0.0115); cap(G1, [-0.023, 0.03, 0.0], [-0.024, 0.034, -0.03], 0.0105); // Daumen
    t.rb(0.02, 0.012, 0.034, 0.03, 0.04, -0.0, PD, 0.004); t.rb(0.003, 0.07, 0.04, 0.0425, 0.004, 0.012, PD, 0.001); // Knöchelschutz
    t.cz(0.032, 0.05, 0.016, -0.03, 0.082, G1, 14, 0.032); t.cz(0.0345, 0.012, 0.016, -0.03, 0.1, RB, 14, 0.0345);
    wrist = [0.016, -0.03, 0.09];
  } else if (kind === 'Lu') {
    t.rb(0.075, 0.03, 0.08, -0.004, -0.034, 0.0, G1, 0.012);
    for (let i = 0; i < 4; i++) { const z = 0.028 - i * 0.02, r = i === 3 ? 0.0085 : 0.0098; cap(G1, [-0.006, -0.034, z], [0.032, -0.034, z], r); cap(G1, [0.032, -0.034, z], [0.042, -0.006, z], r); cap(G1, [0.042, -0.006, z], [0.03, 0.016, z], r * 0.92); }
    cap(G1, [-0.03, -0.034, 0.04], [-0.038, -0.01, 0.01], 0.011); cap(G1, [-0.038, -0.01, 0.01], [-0.034, 0.012, -0.03], 0.0105);
    t.rb(0.012, 0.03, 0.06, -0.048, -0.02, 0.01, PD, 0.004);
    t.cz(0.033, 0.05, -0.02, -0.07, 0.095, G1, 14, 0.033); t.cz(0.0345, 0.012, -0.02, -0.07, 0.115, RB, 14, 0.0345);
    wrist = [-0.02, -0.075, 0.1];
  } else {
    t.rb(0.02, 0.07, 0.05, -0.034, -0.042, 0.0, G1, 0.01);
    for (let i = 0; i < 3; i++) { const y = -0.03 - i * 0.02, r = 0.0092; cap(G1, [-0.026, y, -0.01], [-0.026, y, -0.03], r); cap(G1, [-0.026, y, -0.03], [0.012, y, -0.04], r); cap(G1, [0.012, y, -0.04], [0.02, y, -0.03], r * 0.92); }
    cap(G1, [-0.03, -0.01, 0.0], [-0.03, -0.003, -0.04], 0.011); cap(G1, [-0.03, -0.003, -0.04], [-0.022, 0.0, -0.065], 0.0105);
    t.cz(0.031, 0.05, -0.05, -0.08, 0.05, G1, 14, 0.031);
    wrist = [-0.05, -0.09, 0.06];
  }
  P.build(g, true); g.userData.wrist = new THREE.Vector3(...wrist); g.userData.kind = kind; void key; void handCache;
  return g;
}

// ---------------------------------------------------------------- Gliedmaßen (Ärmel) – Länge 1 entlang +Z
const _limbCache = {};
export function buildLimb(r0, r1, accent, sleeve, cuff = true, lod = 0) {
  const P = new Parts(); const g = new THREE.Group(); const seg = lod ? 10 : 16;
  const SL = typeof sleeve === 'number' ? F(sleeve) : sleeve, AC = typeof accent === 'number' ? F(accent) : (accent || H(0x0f1011)), GL = typeof sleeve === 'number' ? F(0x1b1c1e) : 'glove';
  P.add(new THREE.CylinderGeometry(r1, r0, 1, seg, 1).rotateX(Math.PI / 2), SL);
  if (!lod) for (const u of [-0.25, 0.05, 0.3]) P.add(new THREE.CylinderGeometry(r0 + (r1 - r0) * (u + 0.5) + 0.0035, r0 + (r1 - r0) * (u + 0.5) + 0.0035, 0.012, seg).rotateX(Math.PI / 2), SL, 0, 0, u);
  if (cuff) { P.add(new THREE.CylinderGeometry(r1 + 0.005, r1 + 0.005, 0.07, seg).rotateX(Math.PI / 2), GL, 0, 0, 0.46); P.add(new THREE.CylinderGeometry(r1 + 0.0065, r1 + 0.0065, 0.022, seg).rotateX(Math.PI / 2), AC, 0, 0, 0.44); }
  P.build(g, true); return g;
}

// Zwei-Knochen-IK: setzt Ober-/Unterarm von s nach h
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _r = new THREE.Vector3();
export function solveArm(upper, fore, s, h, hint, L1 = 0.29, L2 = 0.27) {
  _a.copy(h).sub(s); let d = _a.length(); const maxD = L1 + L2 - 0.005; if (d > maxD) { _a.multiplyScalar(maxD / d); d = maxD; } if (d < 0.05) d = 0.05;
  _a.normalize(); const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  _b.copy(hint).addScaledVector(_a, -hint.dot(_a)).normalize();
  const e = _c.copy(s).addScaledVector(_a, a).addScaledVector(_b, hh);
  _r.copy(s).addScaledVector(_a, d);
  place(upper, s, e); place(fore, e, _r);
}
function place(box, p0, p1) {
  const len = p0.distanceTo(p1); box.position.copy(p0).add(p1).multiplyScalar(0.5); box.scale.z = len; box.lookAt(p1);
}

const outlineMat = new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.85, depthFunc: THREE.GreaterDepth, depthWrite: false, depthTest: true });
const allyOutlineMat = new THREE.MeshBasicMaterial({ color: 0x35d07f, transparent: true, opacity: 0.7, depthFunc: THREE.GreaterDepth, depthWrite: false, depthTest: true });

// ---------------------------------------------------------------- Spieler-Modell
const fabCache = {};
export function fabric(color, rough = 0.9, bump = 1.0) {
  const k = `${color}|${rough}|${bump}`; return fabCache[k] || (fabCache[k] = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, bumpMap: noiseTex(12, 128, 100), bumpScale: bump }));
}
export function paint(color, rough = 0.5, metal = 0.1) { const k = `p${color}|${rough}|${metal}`; return fabCache[k] || (fabCache[k] = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, bumpMap: noiseTex(6), bumpScale: 0.3 })); }

export class PlayerModel {
  constructor(opId, side, isAlly, name) {
    this.op = OPERATORS[opId]; this.side = side; this.ally = isAlly; this.name = name;
    const root = this.root = new THREE.Group();
    const teamAcc = side === 0 ? 0x38a8ff : 0xff7a30;
    const accHex = this.op ? new THREE.Color(this.op.color).getHex() : teamAcc;
    const uniC = side === 0 ? 0x232b37 : 0x2e2b25, vestC = side === 0 ? 0x171a20 : 0x1e1c18, gearC = side === 0 ? 0x101319 : 0x15130f;
    const uni = F(uniC), vest = F(vestC), gear = F(gearC), belt = F(0x0f1012), skin = F(0x17181a), boot = F(0x141414);
    const accM = F(teamAcc), opM = F(accHex), helm = H(side === 0 ? 0x1c2229 : 0x2a2620), plate = F(0x1a1c20), blk = F(0x131517), steel = F(0x8b9299), sole = F(0x0b0b0c), pad = F(0x0f1011), lensC = F(0x080f16);
    const visor = new THREE.MeshStandardMaterial({ color: 0x0b1218, roughness: 0.05, metalness: 1, envMapIntensity: 3 });
    // Ursprungsfarben (für Kosmetik-Umfärbung der Vertexfarben, siehe cosmetics.js)
    this.cols = { uni: uniC, vest: vestC, gear: gearC, helm: side === 0 ? 0x1c2229 : 0x2a2620, op: accHex }; this.cur = { ...this.cols }; this.team = teamAcc;
    this.hips = new THREE.Group(); this.hips.position.y = 0.92; root.add(this.hips);
    { // Becken, Gürtel, Holster
      const P = new Parts(), t = tools(P, 1);
      t.rb(0.33, 0.17, 0.2, 0, 0.04, 0, uni, 0.07); t.rb(0.35, 0.05, 0.215, 0, 0.1, 0, belt, 0.02);
      t.bx(0.03, 0.04, 0.006, 0, 0.1, -0.11, steel); t.rb(0.05, 0.15, 0.09, 0.205, -0.06, 0.0, gear, 0.015); t.rb(0.052, 0.03, 0.095, 0.205, 0.0, 0.0, gear, 0.01); t.bx(0.012, 0.03, 0.04, 0.2, 0.018, 0.04, blk);
      t.rb(0.07, 0.07, 0.06, -0.2, 0.0, 0.04, gear, 0.012); t.rb(0.07, 0.07, 0.06, -0.12, 0.02, 0.12, gear, 0.012);
      P.build(this.hips, true);
    }
    this.torso = new THREE.Group(); this.torso.position.y = 0.12; this.hips.add(this.torso);
    { // Oberkörper + Plattenträger
      const P = new Parts(), t = tools(P, 1);
      t.rb(0.37, 0.5, 0.21, 0, 0.27, 0, uni, 0.07);
      t.rb(0.34, 0.4, 0.08, 0, 0.3, -0.118, vest, 0.03); t.rb(0.3, 0.3, 0.012, 0, 0.32, -0.162, plate, 0.01);
      t.rb(0.32, 0.38, 0.07, 0, 0.3, 0.118, vest, 0.03); t.rb(0.4, 0.13, 0.235, 0, 0.1, 0, vest, 0.04);
      for (const sx of [-1, 1]) { t.rb(0.09, 0.045, 0.27, sx * 0.12, 0.52, 0.0, vest, 0.015); t.rb(0.045, 0.3, 0.19, sx * 0.205, 0.28, 0, gear, 0.015); }
      for (let i = -1; i <= 1; i++) { t.rb(0.065, 0.11, 0.045, i * 0.085, 0.17, -0.18, gear, 0.01); t.bx(0.06, 0.012, 0.01, i * 0.085, 0.222, -0.2, pad); }
      t.rb(0.1, 0.075, 0.05, 0.0, 0.4, -0.185, gear, 0.01); t.rb(0.11, 0.025, 0.012, 0.0, 0.445, -0.19, accM, 0.004);
      t.rb(0.06, 0.1, 0.04, 0.16, 0.31, -0.185, gear, 0.01); t.cap(blk, [-0.17, 0.5, 0.0], [-0.17, 0.66, 0.03], 0.0045); t.rb(0.05, 0.08, 0.035, -0.18, 0.48, 0.02, blk, 0.008);
      t.rb(0.27, 0.3, 0.09, 0, 0.32, 0.19, gear, 0.03); t.rb(0.2, 0.05, 0.02, 0, 0.45, 0.24, opM, 0.005);
      t.cy(0.048, 0.056, 0.1, 0, 0.58, 0, skin, 10);
      P.build(this.torso, true);
    }
    this.head = new THREE.Group(); this.head.position.set(0, 0.62, 0); this.torso.add(this.head);
    { // Kopf: Sturmhaube, Helm, Brille, Headset
      const P = new Parts(), t = tools(P, 1);
      P.add(SPG(0.098, 14, 10), skin, 0, 0.065, 0.0, 0, 0, 0, 1, 1.18, 1.1); P.add(SPG(0.07, 10, 8), skin, 0, 0.0, -0.03, 0, 0, 0, 1, 0.9, 1.0);
      P.add(new THREE.SphereGeometry(0.128, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), helm, 0, 0.1, 0.012, 0, 0, 0, 1, 0.95, 1.1);
      t.rb(0.07, 0.03, 0.04, 0, 0.205, -0.115, helm, 0.008); t.rb(0.056, 0.036, 0.03, 0, 0.17, -0.14, blk, 0.006); t.bx(0.02, 0.012, 0.02, 0, 0.17, -0.158, lensC);
      t.rb(0.012, 0.04, 0.14, 0.123, 0.155, 0.0, blk, 0.004); t.rb(0.012, 0.04, 0.14, -0.123, 0.155, 0.0, blk, 0.004);
      t.rb(0.19, 0.012, 0.012, 0, 0.116, -0.125, accM, 0.003);
      for (const sx of [-1, 1]) { t.cx(0.036, 0.03, sx * 0.108, 0.07, 0.0, blk, 10); t.cx(0.028, 0.008, sx * 0.126, 0.07, 0.0, opM, 10); }
      t.cap(blk, [0.11, 0.06, -0.03], [0.04, -0.01, -0.11], 0.004);
      P.build(this.head, true);
      const vg = new THREE.Mesh(new THREE.CylinderGeometry(0.119, 0.119, 0.05, 16, 1, true, Math.PI - 1.0, 2.0), visor); vg.position.y = 0.09; vg.scale.z = 0.98; vg.castShadow = true; this.head.add(vg);
    }
    // Beine
    this.legs = [];
    for (const sx of [-1, 1]) {
      const hip = new THREE.Group(); hip.position.set(sx * 0.1, 0, 0); this.hips.add(hip);
      const th = new THREE.Group(); hip.add(th); { const P = new Parts(), t = tools(P, 1);
        P.add(new THREE.CylinderGeometry(0.094, 0.068, 0.46, 12, 1).translate(0, -0.23, 0), uni); t.rb(0.04, 0.13, 0.1, sx * 0.086, -0.15, 0.0, gear, 0.014); t.rb(0.008, 0.1, 0.07, sx * 0.108, -0.15, 0.0, pad, 0.002);
        t.rb(0.1, 0.03, 0.14, 0, -0.012, 0, belt, 0.01); P.build(th, true); }
      const knee = new THREE.Group(); knee.position.y = -0.46; hip.add(knee); { const P = new Parts(), t = tools(P, 1);
        P.add(new THREE.CylinderGeometry(0.068, 0.046, 0.44, 12, 1).translate(0, -0.22, 0), uni); P.add(SPG(0.07, 10, 8), uni, 0, 0, 0, 0, 0, 0, 1, 0.9, 1); t.rb(0.11, 0.14, 0.05, 0, -0.03, -0.074, plate, 0.02); t.rb(0.1, 0.03, 0.04, 0, -0.1, -0.062, gear, 0.01);
        t.rb(0.098, 0.16, 0.11, 0, -0.36, 0.0, boot, 0.03); t.rb(0.1, 0.075, 0.27, 0, -0.425, -0.05, boot, 0.03); t.rb(0.108, 0.026, 0.29, 0, -0.462, -0.05, sole, 0.01); t.rb(0.09, 0.03, 0.05, 0, -0.43, -0.2, boot, 0.015); t.bx(0.1, 0.012, 0.01, 0, -0.33, -0.06, accM);
        P.build(knee, true); }
      this.legs.push({ hip, knee, th });
    }
    // Arme (IK)
    this.arms = [];
    for (const sx of [1, -1]) {
      const sh = new THREE.Object3D(); sh.position.set(sx * 0.225, 0.46, 0); this.torso.add(sh);
      const up = buildLimb(0.05, 0.043, opM.c, uniC, false, 1), fo = buildLimb(0.043, 0.034, teamAcc, uniC, true, 1);
      { const P = new Parts(); P.add(SPG(0.054, 10, 8), plate, 0, 0, -0.5, 0, 0, 0, 1, 1, 1 / 0.29); P.build(up, true); }
      const hand = buildHand(sx === 1 ? 'R' : 'Lu', 1); const handAlt = sx === -1 ? buildHand('Ls', 1) : null; if (handAlt) { handAlt.visible = false; }
      this.torso.add(up, fo, hand); if (handAlt) this.torso.add(handAlt);
      this.arms.push({ sh, up, fo, hand, handAlt, sx });
    }
    this.weaponId = null; this.weapon = null; this.gunAnchor = new THREE.Group(); this.torso.add(this.gunAnchor); this.gunAnchor.position.set(0.1, 0.38, -0.24);
    this.phase = 0; this.t = 0; this.dead = false; this.deadT = 0; this.crouch = 0; this.pitch = 0; this.adsK = 0;
    root.traverse(o => { if (o.isMesh) o.castShadow = true; });
    this.ghost = false; this._ghosts = []; this.mkGhosts();
    this.tag = null; this.hp = 100; this.recoil = 0; this.stepCb = null;
  }
  mkGhosts() {
    const list = []; this.root.traverse(o => { if (o.isMesh && !o.userData.isGhost && !o.userData.skipGhost) list.push(o); });
    for (const o of list) { const g = new THREE.Mesh(o.geometry, this.ally ? allyOutlineMat : outlineMat); g.userData.isGhost = true; g.visible = false; g.renderOrder = 50; o.add(g); this._ghosts.push(g); }
  }
  setGhost(on) { if (this.ghost === on) return; this.ghost = on; for (const g of this._ghosts) g.visible = on; }
  setWeapon(id) {
    if (this.weaponId === id) return; this.weaponId = id; if (this.weapon) { this.gunAnchor.remove(this.weapon); }
    if (!id) return; const gw = buildWeapon(id, new THREE.Color(this.op ? this.op.color : '#c0a060').getHex(), 1); this.weapon = gw; this.gunAnchor.add(gw);
    if (this.weaponHook) this.weaponHook(gw, id);   // Kosmetik (Waffen-Skin, Anhänger)
    const gl = []; gw.traverse(o => { if (o.isMesh) gl.push(o); });
    for (const o of gl) { const g = new THREE.Mesh(o.geometry, this.ally ? allyOutlineMat : outlineMat); g.userData.isGhost = true; g.visible = this.ghost; g.renderOrder = 50; o.add(g); this._ghosts.push(g); }
    const isPistol = WEAPONS[id].type === 'pistol'; this.gunAnchor.userData.pistol = isPistol; this.gunAnchor.scale.setScalar(1);
    const l = this.arms[1]; l.hand.visible = !isPistol; if (l.handAlt) l.handAlt.visible = isPistol;
  }
  nameTag(text) {
    if (this.tag || !text) return; const c = document.createElement('canvas'); c.width = 256; c.height = 48; const x = c.getContext('2d');
    x.font = 'bold 28px "Segoe UI", Arial'; x.textAlign = 'center'; x.fillStyle = 'rgba(0,0,0,0.55)'; const w = Math.min(250, x.measureText(text).width + 24); x.fillRect(128 - w / 2, 6, w, 36); x.fillStyle = '#7dffb0'; x.fillText(text, 128, 35);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true })); s.scale.set(1.0, 0.19, 1); s.position.set(0, 0.95, 0); s.renderOrder = 60; s.userData.skipGhost = true; this.head.add(s); this.tag = s;
  }
  // st: {x,y,z,yaw,pitch,crouch,speed,alive,firing,ads,air,reload,lean}
  update(st, dt) {
    const root = this.root; root.position.set(st.x, st.y, st.z); this.t += dt;
    if (!st.alive) {
      if (!this.dead) { this.dead = true; this.deadT = 0; this.fallDir = Math.random() < 0.5 ? 1 : -1; }
      this.deadT = Math.min(1, this.deadT + dt * 2.2); const k = this.deadT * this.deadT * (3 - 2 * this.deadT);
      root.rotation.set(-Math.PI / 2 * k * 0.97, st.yaw, 0, 'YXZ'); root.position.y = st.y + 0.12 * k; this.setGhost(false); return;
    }
    if (this.dead) { this.dead = false; this.deadT = 0; }
    root.rotation.set(0, st.yaw, 0, 'YXZ');
    const target = st.crouch ? 1 : 0; this.crouch += (target - this.crouch) * Math.min(1, dt * 12);
    this.adsK += ((st.ads ? 1 : 0) - this.adsK) * Math.min(1, dt * 10);
    const sp = st.speed || 0; const stride = sp > 0.3 ? 1 : 0;
    const prevPh = this.phase; this.phase += sp * dt * (st.crouch ? 2.6 : 1.9) * stride; const sw = Math.sin(this.phase) * Math.min(1, sp / 4) * (st.air ? 0.2 : 1);
    if (this.stepCb && stride && !st.air && Math.floor(prevPh / Math.PI) !== Math.floor(this.phase / Math.PI)) this.stepCb(st, sp, st.crouch);
    const cr = this.crouch;
    this.hips.position.y = 0.92 - cr * 0.34 + (Math.abs(Math.sin(this.phase)) * 0.025 * Math.min(1, sp / 4));
    for (let i = 0; i < 2; i++) {
      const L = this.legs[i], sgn = i === 0 ? 1 : -1;
      L.hip.rotation.x = sw * sgn * 0.8 - cr * 1.05 + (st.air ? -0.4 : 0); L.knee.rotation.x = Math.max(0, -sw * sgn) * 1.1 + cr * 1.7 + (st.air ? 0.7 : 0);
      L.hip.rotation.y = 0;
    }
    this.torso.rotation.set(Math.min(0.5, cr * 0.25) + this.pitchTorso(st.pitch) * 0.4, 0, (st.lean || 0) * -0.25, 'YXZ');
    this.torso.rotation.y = Math.sin(this.phase) * 0.06 * Math.min(1, sp / 4) - this.adsK * 0.08;
    this.head.rotation.set(st.pitch * 0.6, 0, 0);   // y/z jedes Bild zurücksetzen: Idle- und Emote-Überlagerungen addieren darauf, sonst summieren sie sich Bild für Bild auf (Kopf dreht durch)
    // Waffe halten
    this.recoil *= Math.pow(0.001, dt); if (st.firing) this.recoil = 1;
    const wp = this.weapon; if (wp) {
      const pistol = this.gunAnchor.userData.pistol, ak = this.adsK;
      this.gunAnchor.position.set((pistol ? 0.04 : 0.1) - ak * 0.08, (pistol ? 0.44 : 0.38) + ak * 0.1, (pistol ? -0.32 : -0.22) + this.recoil * 0.03 - ak * 0.06);
      this.gunAnchor.rotation.set(st.pitch * 0.6 + this.recoil * 0.05, 0, 0);
      if (st.sprint && !pistol) this.gunAnchor.rotation.x = -0.5;
      this.gunAnchor.updateMatrixWorld(true);
      const gq = this.gunAnchor.quaternion;
      const grip = wp.getObjectByName('grip'), fore = wp.getObjectByName('fore'), wv = new THREE.Vector3();
      for (const A of this.arms) {
        const hand = A.sx === -1 && pistol && A.handAlt ? A.handAlt : A.hand;
        const tgt = A.sx === 1 ? grip : fore; const hp = new THREE.Vector3(); tgt.getWorldPosition(hp); this.torso.worldToLocal(hp);
        hand.position.copy(hp); hand.quaternion.copy(gq); // Hand in Waffenorientierung (Torso-Raum)
        wv.copy(hand.userData.wrist).applyQuaternion(gq); const wr = hp.clone().add(wv);
        const s = A.sh.position; solveArm(A.up, A.fo, s, wr, new THREE.Vector3(A.sx * 0.5, -1, 0.2));
        A.hand.visible = hand === A.hand; if (A.handAlt) A.handAlt.visible = hand === A.handAlt; A.up.visible = A.fo.visible = true;
      }
    }
  }
  pitchTorso(p) { return Math.max(-0.5, Math.min(0.5, p)); }
  dispose() { this.root.parent && this.root.parent.remove(this.root); }
}

// ---------------------------------------------------------------- Drohne
export function buildDrone(side) {
  const g = new THREE.Group(); const col = side === 0 ? 0x30a0ff : 0xff8030; const P = new Parts(), t = tools(P);
  const body = paint(0x1d2024, 0.45, 0.4), shell = paint(0x2c3036, 0.35, 0.3), ledM = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 3 });
  t.rb(0.15, 0.05, 0.2, 0, 0, 0, shell, 0.02); t.rb(0.1, 0.03, 0.14, 0, 0.035, 0.0, body, 0.012); t.sp(0.036, 0, -0.04, -0.05, 'lens'); t.cy(0.03, 0.02, 0, -0.033, -0.05, 'coat', 12);
  t.bx(0.04, 0.012, 0.02, 0, 0.032, -0.105, ledM); t.rb(0.12, 0.022, 0.06, 0, -0.03, 0.07, body, 0.008);
  g.userData.rotors = [];
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const L = 0.17, a = Math.atan2(sz, sx); t.rb(0.03, 0.018, L, sx * 0.09, 0.0, sz * 0.09, body, 0.006, 0, -a + Math.PI / 2 + (sx * sz > 0 ? 0 : 0));
    t.cy(0.022, 0.04, sx * 0.17, 0.018, sz * 0.17, 'gm', 14, 0.026); t.cy(0.008, 0.008, 0.012, sx * 0.17, 0.045, sz * 0.17, 'steel', 8);
  }
  P.build(g, true);
  const bladeM = new THREE.MeshStandardMaterial({ color: 0x889099, transparent: true, opacity: 0.38, roughness: 0.3, side: THREE.DoubleSide, depthWrite: false });
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const r = new THREE.Mesh(new THREE.CircleGeometry(0.1, 20).rotateX(-Math.PI / 2), bladeM); r.position.set(sx * 0.17, 0.05, sz * 0.17); g.add(r); g.userData.rotors.push(r);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.002, 0.014), mat('blk')); b.position.y = 0.001; r.add(b);
  }
  const led = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.012, 0.02), ledM); led.position.set(0, 0.032, -0.105); g.add(led); g.userData.led = led;
  return g;
}

// ---------------------------------------------------------------- Gadgets & Projektile
const ledMats = {};
function ledMat(c) { return ledMats[c] || (ledMats[c] = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 3 })); }
const bodyM = (c, r = 0.5, m = 0.4) => paint(c, r, m);
export function buildGadget(type, side) {
  const g = new THREE.Group(); g.userData.leds = []; const P = new Parts(), t = tools(P);
  const led = (x, y, z, c = 0xff2020, s = 0.025) => { const m = new THREE.Mesh(SPG(1, 10, 8), ledMat(c)); m.scale.setScalar(s); m.position.set(x, y, z); g.add(m); g.userData.leds.push(m); return m; };
  switch (type) {
    case 'charge': t.rb(0.2, 0.2, 0.05, 0, 0, 0.025, 'steel', 0.012); t.rb(0.15, 0.15, 0.03, 0, 0, 0.062, bodyM(0xb04a20, 0.6, 0.2), 0.01); t.cap('brass', [-0.06, 0.0, 0.082], [0.06, 0.0, 0.082], 0.006); t.rb(0.05, 0.03, 0.02, 0, -0.04, 0.09, 'blk', 0.005); led(0.05, 0.05, 0.085); led(-0.05, 0.05, 0.085); break;
    case 'sonar': t.cz(0.07, 0.05, 0, 0, 0.025, 'poly', 22, 0.07); t.cz(0.05, 0.018, 0, 0, 0.056, bodyM(0x20b0e0, 0.3, 0.6), 22); t.cz(0.03, 0.01, 0, 0, 0.066, 'cyan', 16); break;
    case 'mine': t.cy(0.12, 0.04, 0, 0.02, 0, 'poly', 24, 0.13); t.cy(0.05, 0.026, 0, 0.052, 0, 'steel', 16); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; t.rb(0.02, 0.016, 0.03, Math.cos(a) * 0.09, 0.044, Math.sin(a) * 0.09, 'blk', 0.004, 0, -a); } led(0, 0.07, 0, 0xffb020, 0.03); break;
    case 'wire': for (let i = 0; i < 9; i++) { t.cap('steel', [-0.25, 0.08 + (i % 3) * 0.1, (i - 4) * 0.07], [0.25, 0.1 + (i % 3) * 0.1, (i - 4) * 0.07 + (i % 2 ? 0.02 : -0.02)], 0.004); } for (const z of [-0.35, 0.35]) t.rb(0.03, 0.35, 0.03, 0, 0.17, z, 'gm', 0.008); break;
    case 'sentry': t.rb(0.1, 0.08, 0.16, 0, 0, 0.08, 'poly', 0.014); t.cz(0.03, 0.05, 0, 0, -0.02, 'coat', 16); t.cz(0.038, 0.02, 0, 0, 0.0, 'blk', 16); led(0.04, 0.04, 0.0, 0x40ff80, 0.015); break;
    case 'rod': t.cap('steel', [0, 0, 0.02], [0, 0, 0.6], 0.012); for (let i = 0; i < 3; i++) t.cz(0.03, 0.04, 0, 0, 0.12 + i * 0.15, bodyM(0xffd020, 0.4, 0.3), 14); t.rb(0.1, 0.1, 0.03, 0, 0, 0.015, 'poly', 0.008); break;
    case 'jammer': t.rb(0.2, 0.08, 0.14, 0, 0.04, 0, 'poly', 0.014); for (const x of [-0.07, 0.07]) { t.cy(0.008, 0.25, x, 0.2, 0, 'steel', 8); t.cy(0.012, 0.03, x, 0.09, 0, 'blk', 8); } t.rb(0.08, 0.012, 0.06, 0, 0.088, 0.0, 'blk', 0.003); led(0, 0.09, 0.0, 0x40a0ff, 0.02); break;
    case 'cam': t.rb(0.14, 0.12, 0.26, 0, 0, 0, bodyM(0xd8dade, 0.4, 0.2), 0.02); t.cz(0.055, 0.07, 0, 0, -0.16, 'blk', 18); t.cz(0.042, 0.01, 0, 0, -0.2, 'coat', 18); t.rb(0.04, 0.2, 0.04, 0, -0.14, 0.1, 'gm', 0.008); t.rb(0.12, 0.012, 0.12, 0, 0.066, -0.0, 'blk', 0.003); led(0.05, 0.05, -0.1, 0xff2020, 0.018); break;
    case 'flash': t.cy(0.03, 0.12, 0, 0, 0, 'steel', 16); t.cy(0.032, 0.03, 0, 0.02, 0, ledMat(0xffee50), 16); t.cy(0.02, 0.016, 0, 0.07, 0, 'blk', 12); t.rb(0.004, 0.02, 0.02, 0.026, 0.05, 0, 'gm', 0.001); break;
    case 'smoke': t.cy(0.035, 0.14, 0, 0, 0, 'tan', 16); t.cy(0.025, 0.025, 0, 0.08, 0, 'steel', 12); t.cy(0.0365, 0.02, 0, 0.0, 0, 'blk', 16); break;
    case 'emp': { t.sp(0.1, 0, 0, 0, bodyM(0x1a2a40, 0.3, 0.8)); t.cz(0.03, 0.02, 0, 0.1, 0, 'steel', 12); t.cy(0.032, 0.02, 0, 0.095, 0, 'steel', 12); led(0, 0.0, 0.1, 0x40c0ff, 0.02); break; }
    case 'blast': case 'impact': { t.sp(0.1, 0, 0, 0, bodyM(type === 'blast' ? 0x7a2a22 : 0x555a30, 0.5, 0.4)); t.cy(0.03, 0.025, 0, 0.1, 0, 'steel', 12); led(0, 0.06, 0, 0xff5020, 0.02); break; }
    default: t.rb(0.1, 0.1, 0.1, 0, 0, 0, 'poly', 0.02);
  }
  P.build(g, true);
  return g;
}

export function orientToNormal(obj, n) {
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(n[0], n[1], n[2]));
  obj.quaternion.copy(q);
}

// Messer (Ego)
export function buildKnife() {
  const g = new THREE.Group(); const P = new Parts(), t = tools(P);
  const sh = new THREE.Shape(); sh.moveTo(0, -0.0); sh.lineTo(-0.16, 0.0); sh.lineTo(-0.2, 0.014); sh.lineTo(-0.16, 0.026); sh.lineTo(0, 0.026); sh.closePath();
  const bl = new THREE.ExtrudeGeometry(sh, { depth: 0.003, bevelEnabled: true, bevelSize: 0.001, bevelThickness: 0.0015, bevelSegments: 1 }); bl.translate(0, -0.013, -0.0015).rotateY(Math.PI / 2 * 0 + 0);
  bl.rotateY(Math.PI / 2); // Klinge zeigt nach -Z
  P.add(bl, 'steel', 0, 0, 0, 0, 0, 0, 1, 1, 1);
  t.rb(0.012, 0.03, 0.12, 0, 0, 0.06, 'rubber', 0.005); for (let i = 0; i < 6; i++) t.bx(0.013, 0.032, 0.004, 0, 0, 0.012 + i * 0.02, 'pad'); t.rb(0.014, 0.05, 0.012, 0, 0, -0.002, 'blk', 0.003); t.sp(0.009, 0, 0, 0.125, 'blk');
  P.build(g, true); g.rotation.z = 0; return g;
}
