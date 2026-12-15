// FRACTURE POINT – Kosmetik-Darstellung: Waffen-Skins (Shader-Muster), Charakter-Skins, Outfits, Anhänger, Emotes
// Datenquelle: shared/shop.js (look-Parameter je Gegenstand). Alles prozedural, ohne Bilddateien.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mat, solveArm } from './models.js';
import { ITEM, DEFAULT_EQUIP } from '../shared/shop.js';

export const EMOTES = { wave: 'Winken', salute: 'Salut', point: 'Zeigen', flex: 'Muskelspiel', dance: 'Siegestanz', spin: 'Pirouette' };
export const normalizeLoadout = sk => ({ ...DEFAULT_EQUIP, ...(sk || {}) });
const look = id => (ITEM[id] && ITEM[id].look) || {};

// ================================================================= Waffen-Skins
const PAT = { plain: 0, stripes: 1, camo: 2, hex: 3, carbon: 4, flame: 5 };
const GLSL = `
varying vec3 vObj; varying vec3 vObjN; uniform vec3 uAcc; uniform float uPat; uniform float uGlow; float skinM = 0.0;
float h31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
vec2 planar(vec3 p, vec3 n){ vec3 a = abs(n); if (a.x > a.y && a.x > a.z) return p.zy; if (a.y > a.z) return p.zx; return p.xy; }
float hexEdge(vec2 p){ p *= 62.0; const vec2 r = vec2(1.0, 1.7320508); vec2 h = r * 0.5; vec2 a = mod(p, r) - h, b = mod(p - h, r) - h; vec2 g = dot(a, a) < dot(b, b) ? a : b;
  vec2 q = abs(g); float e = max(dot(q, vec2(0.5, 0.8660254)), q.x); return smoothstep(0.40, 0.46, e); }
`;
const FRAG_COLOR = `
#include <color_fragment>
{
  vec3 p = vObj; float m = 0.0; vec2 q = planar(p, normalize(vObjN));
  if (uPat > 0.5 && uPat < 1.5) { float v = fract(p.y / 0.05 + 0.3); m = smoothstep(0.62, 0.66, v) * (1.0 - smoothstep(0.84, 0.88, v)); }
  else if (uPat > 1.5 && uPat < 2.5) { float n = vnoise(p * vec3(34.0, 34.0, 15.0)); float n2 = vnoise(p * vec3(70.0, 70.0, 32.0) + 9.0); m = step(0.56, n); diffuseColor.rgb *= 1.0 - 0.4 * step(0.6, n2) * (1.0 - m); }
  else if (uPat > 2.5 && uPat < 3.5) { m = hexEdge(q); diffuseColor.rgb *= 0.9; }
  else if (uPat > 3.5 && uPat < 4.5) { vec2 w = floor(q * 260.0); float ch = mod(w.x + w.y, 2.0); diffuseColor.rgb *= mix(0.62, 1.25, ch); m = step(0.965, fract((q.x + q.y) * 34.0)); }
  else if (uPat > 4.5) { float n = vnoise(vec3(p.z * 26.0, p.y * 16.0, p.x * 26.0)) * 0.75 + vnoise(vec3(p.z * 60.0, p.y * 40.0, p.x * 60.0)) * 0.25; float rise = clamp(0.55 - p.y * 7.0, -0.2, 1.0); m = smoothstep(0.45, 0.55, n * 0.8 + rise * 0.55); diffuseColor.rgb = mix(diffuseColor.rgb, uAcc * 0.35, smoothstep(0.1, 0.5, rise) * (1.0 - m) * 0.6); }
  skinM = clamp(m, 0.0, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, uAcc, skinM);
}`;
const skinMatCache = new Map();
const BODY = ['blk', 'poly', 'tan', 'gm'];
function skinMaterial(skinId, orig, name) {
  const key = skinId + '|' + name; let m = skinMatCache.get(key); if (m) return m;
  const L = look(skinId), pat = PAT[L.pattern] || 0, metalPart = name === 'gm';
  m = new THREE.MeshStandardMaterial({ color: new THREE.Color(L.base ?? 0x333333).multiplyScalar(metalPart ? 0.82 : 1), roughness: Math.min(1, (L.rough ?? 0.5) * (metalPart ? 0.9 : 1)), metalness: Math.min(1, (L.metal ?? 0.5) * (metalPart ? 1.05 : 0.9)),
    bumpMap: orig.bumpMap, bumpScale: orig.bumpScale, envMapIntensity: 1.3 });
  m.userData.skin = { acc: new THREE.Color(L.accent ?? 0x888888), pat, glow: L.glow || 0 };
  m.onBeforeCompile = sh => {
    const u = m.userData.skin; sh.uniforms.uAcc = { value: u.acc }; sh.uniforms.uPat = { value: u.pat }; sh.uniforms.uGlow = { value: u.glow };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj; varying vec3 vObjN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position; vObjN = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL).replace('#include <color_fragment>', FRAG_COLOR)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uAcc * skinM * uGlow;');
  };
  m.customProgramCacheKey = () => 'wskin' + pat;
  skinMatCache.set(key, m); return m;
}
// Färbt die Karosserie-Materialien (blk/poly/tan/gm) der Waffe um. Eigene Materialkopien – die geteilten Waffenmaterialien bleiben unberührt.
export function applyWeaponSkin(obj, skinId) {
  if (!obj) return; const byMat = new Map(BODY.map(n => [mat(n), n]));
  obj.traverse(o => {
    if (!o.isMesh || o.userData.isGhost) return;
    if (!o.userData.origMat) o.userData.origMat = o.material;     // Original merken (Standard-Skin stellt es wieder her)
    const orig = o.userData.origMat, name = byMat.get(orig);
    if (!skinId || skinId === 'w_default' || !name) { o.material = orig; return; }
    o.material = skinMaterial(skinId, orig, name);
  });
}

// ================================================================= Anhänger
const cm = (c, r = 0.35, m = 0.6, glow = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, emissive: glow ? c : 0x000000, emissiveIntensity: glow });
export function buildCharm(id) {
  const L = look(id), g = new THREE.Group(); g.name = 'charm'; if (!L.shape || L.shape === 'none') return null;
  const col = L.color ?? 0xcccccc, steel = cm(0x9aa1a8, 0.28, 1.0), hang = new THREE.Group(); g.add(hang);
  // Kette
  for (let i = 0; i < 4; i++) { const l = new THREE.Mesh(new THREE.TorusGeometry(0.0034, 0.0011, 5, 10), steel); l.position.y = -0.005 - i * 0.0062; l.rotation.y = i % 2 ? 0 : Math.PI / 2; hang.add(l); }
  const item = new THREE.Group(); item.position.y = -0.04; hang.add(item);
  const add = (geo, m, x = 0, y = 0, z = 0) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); item.add(me); return me; };
  switch (L.shape) {
    case 'cube': { add(new RoundedBoxGeometry(0.026, 0.026, 0.026, 2, 0.004), cm(col, 0.4, 0.05)); const pip = cm(0x101010, 0.6, 0); for (const [x, y] of [[-0.006, -0.006], [0.006, 0.006], [0.006, -0.006], [-0.006, 0.006], [0, 0]]) add(new THREE.SphereGeometry(0.0028, 8, 6), pip, x, y, 0.0132); for (const [x, z] of [[-0.005, -0.005], [0.005, 0.005]]) add(new THREE.SphereGeometry(0.0028, 8, 6), pip, x, 0.0132, z); item.rotation.set(0.3, 0.6, 0); break; }
    case 'sphere': { add(new THREE.SphereGeometry(0.014, 18, 14), new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.55, clearcoat: 1, envMapIntensity: 2 })); add(new THREE.SphereGeometry(0.0065, 12, 10), new THREE.MeshBasicMaterial({ color: col, toneMapped: false })); break; }
    case 'tag': { const sh = new THREE.Shape(); const w = 0.011, h = 0.019, r = 0.005; sh.moveTo(-w + r, -h); sh.lineTo(w - r, -h); sh.quadraticCurveTo(w, -h, w, -h + r); sh.lineTo(w, h - r); sh.quadraticCurveTo(w, h, w - r, h); sh.lineTo(-w + r, h); sh.quadraticCurveTo(-w, h, -w, h - r); sh.lineTo(-w, -h + r); sh.quadraticCurveTo(-w, -h, -w + r, -h);
      const hole = new THREE.Path(); hole.absarc(0, h - 0.006, 0.0025, 0, Math.PI * 2, true); sh.holes.push(hole);
      add(new THREE.ExtrudeGeometry(sh, { depth: 0.0022, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelSegments: 1 }), cm(col, 0.25, 1.0), 0, -0.012, -0.001);
      for (const y of [-0.016, -0.011, -0.006]) add(new THREE.BoxGeometry(0.012, 0.0012, 0.0006), cm(0x2a2e33, 0.5, 0.5), 0, y, 0.0022); break; }
    case 'star': { const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.0075 : 0.017; if (i) sh.lineTo(Math.cos(a) * r, Math.sin(a) * r); else sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); } sh.closePath();
      add(new THREE.ExtrudeGeometry(sh, { depth: 0.004, bevelEnabled: true, bevelSize: 0.0012, bevelThickness: 0.0012, bevelSegments: 2 }), cm(col, 0.22, 1.0, 0.15), 0, -0.006, -0.002); break; }
    case 'skull': { const bone = cm(col, 0.7, 0.0), dark = cm(0x0b0b0c, 0.9, 0); add(new THREE.SphereGeometry(0.0125, 14, 12), bone, 0, 0.003, 0); add(new THREE.BoxGeometry(0.014, 0.008, 0.011), bone, 0, -0.011, 0.0012);
      for (const sx of [-1, 1]) { add(new THREE.SphereGeometry(0.0033, 8, 6), dark, sx * 0.0052, 0.002, 0.0105); } add(new THREE.ConeGeometry(0.0013, 0.004, 4), dark, 0, -0.003, 0.0122).rotation.x = Math.PI; break; }
    case 'gem': { const gm = new THREE.Mesh(new THREE.OctahedronGeometry(0.0125, 0), new THREE.MeshPhysicalMaterial({ color: col, emissive: col, emissiveIntensity: (L.glow || 0.6) * 0.8, roughness: 0.08, metalness: 0.1, clearcoat: 1, flatShading: true, transparent: true, opacity: 0.92 })); gm.scale.set(0.8, 1.35, 0.8); gm.position.y = -0.008; item.add(gm); break; }
    case 'bar': { add(new RoundedBoxGeometry(0.04, 0.012, 0.022, 2, 0.003), cm(col, 0.2, 1.0, 0.1)); add(new THREE.BoxGeometry(0.024, 0.0012, 0.012), cm(0xfff0b0, 0.15, 1.0), 0, 0.0062, 0); item.rotation.y = 0.5; break; }
  }
  g.userData.hang = hang; hang.position.y = 0;
  return g;
}
// Hängt den Anhänger seitlich an den Waffenkörper (Waffenraum: -Z Mündung). Liefert das Charm-Objekt (oder null).
export function attachCharm(weapon, charmId) {
  if (!weapon) return null; const old = weapon.getObjectByName('charm'); if (old) weapon.remove(old);
  const c = buildCharm(charmId); if (!c) return null;
  const grip = weapon.getObjectByName('grip'), gp = grip ? grip.position : new THREE.Vector3(0, -0.08, 0.04);
  c.position.set(-0.026, gp.y + 0.075, gp.z - 0.07); c.scale.setScalar(1.5); weapon.add(c); return c;
}
// Sanftes Pendeln; sx/sy = Waffenbewegung, kick = Rückstoß
export function swingCharm(c, t, sx = 0, sy = 0, kick = 0) {
  if (!c || !c.userData.hang) return; const h = c.userData.hang;
  h.rotation.z = Math.sin(t * 2.3) * 0.08 + sx * 5; h.rotation.x = Math.sin(t * 1.7 + 1) * 0.06 - sy * 4 - kick * 9;
}

// ================================================================= Charakter-Skins & Outfits
const colKey = c => { const k = new THREE.Color(c); return `${Math.round(k.r * 1000)}|${Math.round(k.g * 1000)}|${Math.round(k.b * 1000)}`; };
function recolor(model, pairs) {      // pairs: [[altHex, neuHex]] – ersetzt Vertexfarben in allen Meshes des Modells
  const map = new Map(pairs.map(([a, b]) => [colKey(a), new THREE.Color(b)]));
  model.root.traverse(o => {
    if (!o.isMesh || o.userData.isGhost || !o.geometry.attributes.color) return; const ca = o.geometry.attributes.color; let ch = false;
    if (!o.userData.ownGeo) { o.geometry = o.geometry.clone(); o.userData.ownGeo = true; }
    const attr = o.geometry.attributes.color, last = { k: '', c: null };
    for (let i = 0; i < attr.count; i++) { const k = `${Math.round(attr.getX(i) * 1000)}|${Math.round(attr.getY(i) * 1000)}|${Math.round(attr.getZ(i) * 1000)}`; const n = k === last.k ? last.c : map.get(k); last.k = k; last.c = n; if (n) { attr.setXYZ(i, n.r, n.g, n.b); ch = true; } }
    if (ch) attr.needsUpdate = true; void ca;
  });
}
const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
export function applyCharSkin(model, cskinId) {
  if (!model || !model.cols) return; const L = look(cskinId), def = !cskinId || cskinId === 'c_default';
  const target = def ? { ...model.cols } : { uni: L.suit, vest: L.vest, gear: mix(L.vest, 0x000000, 0.35), helm: model.cur.helm, op: L.trim };
  recolor(model, ['uni', 'vest', 'gear', 'op'].filter(k => model.cur[k] !== target[k]).map(k => [model.cur[k], target[k]]));
  for (const k of ['uni', 'vest', 'gear', 'op']) model.cur[k] = target[k];
  // Leuchtstreifen (Brust/Schultern) bei Skins mit glow
  if (model._glow) { model._glow.parent && model._glow.parent.remove(model._glow); model._glow = null; }
  if (!def && L.glow) {
    const g = new THREE.Group(), bm = new THREE.MeshBasicMaterial({ color: L.trim, toneMapped: false });
    const add = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bm); m.position.set(x, y, z); m.userData.skipGhost = true; g.add(m); };
    add(0.15, 0.011, 0.006, 0, 0.485, -0.171); add(0.011, 0.14, 0.006, 0.07, 0.38, -0.171); add(0.011, 0.14, 0.006, -0.07, 0.38, -0.171);
    for (const sx of [-1, 1]) add(0.012, 0.012, 0.2, sx * 0.123, 0.548, 0);
    model.torso.add(g); model._glow = g;
  }
  model.cosm = Object.assign(model.cosm || {}, { cskin: cskinId });
}
const HEADS = {};
export function applyOutfit(model, outfitId) {
  if (!model || !model.cols) return; const L = look(outfitId), type = L.head || 'helmet', col = L.color ?? 0x222222;
  if (model._outfit) { model._outfit.parent && model._outfit.parent.remove(model._outfit); model._outfit = null; }
  // Helm-Kuppel (Vertexfarbe) nur bei Stoff-Kopfbedeckungen umfärben
  const wantHelm = ['beanie', 'cap', 'balaclava'].includes(type) ? col : model.cols.helm;
  if (model.cur.helm !== wantHelm) { recolor(model, [[model.cur.helm, wantHelm]]); model.cur.helm = wantHelm; }
  const g = new THREE.Group(), cloth = new THREE.MeshStandardMaterial({ color: col, roughness: 0.95, metalness: 0 });
  const glowM = new THREE.MeshBasicMaterial({ color: col, toneMapped: false, transparent: true, opacity: 0.92, side: THREE.DoubleSide });
  const add = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.rotation.set(rx, ry, rz); me.userData.skipGhost = true; me.castShadow = true; g.add(me); return me; };
  switch (type) {
    case 'beanie': add(new THREE.TorusGeometry(0.124, 0.021, 8, 28), cloth, 0, 0.1, 0.008, Math.PI / 2); add(new THREE.SphereGeometry(0.03, 10, 8), new THREE.MeshStandardMaterial({ color: mix(col, 0xffffff, 0.35), roughness: 0.95 }), 0, 0.245, 0.01); break;
    case 'cap': { add(new THREE.CylinderGeometry(0.15, 0.15, 0.008, 24, 1, false, Math.PI * 0.5 + 0.4 * Math.PI * 0, Math.PI), cloth, 0, 0.128, -0.1, 0.18).rotation.y = Math.PI; add(new THREE.TorusGeometry(0.124, 0.007, 6, 28), cloth, 0, 0.106, 0.01, Math.PI / 2); break; }
    case 'balaclava': add(new THREE.CylinderGeometry(0.104, 0.092, 0.11, 18, 1, true), cloth, 0, 0.01, 0.0).scale.z = 1.05; add(new THREE.CylinderGeometry(0.1, 0.108, 0.05, 18, 1, true), cloth, 0, -0.065, 0.0); break;
    case 'headset': {
      const dark = new THREE.MeshStandardMaterial({ color: col, roughness: 0.5, metalness: 0.4 });
      for (const sx of [-1, 1]) { add(new THREE.CylinderGeometry(0.046, 0.046, 0.034, 16), dark, sx * 0.128, 0.07, 0.0, 0, 0, Math.PI / 2); add(new THREE.CylinderGeometry(0.032, 0.032, 0.006, 12), new THREE.MeshBasicMaterial({ color: 0x35d07f, toneMapped: false }), sx * 0.147, 0.07, 0, 0, 0, Math.PI / 2); }
      add(new THREE.TorusGeometry(0.135, 0.0075, 6, 24, Math.PI), dark, 0, 0.07, 0.0, 0, 0, 0);
      add(new THREE.CapsuleGeometry(0.0035, 0.1, 3, 6), dark, 0.1, 0.0, -0.09, Math.PI / 2, 0, 0.5); add(new THREE.SphereGeometry(0.009, 8, 6), dark, 0.055, 0.0, -0.155); break; }
    case 'visor': { const v = add(new THREE.CylinderGeometry(0.1235, 0.1235, 0.048, 24, 1, true, Math.PI - 1.05, 2.1), glowM, 0, 0.088, 0.0); v.scale.z = 1.02; for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.006, 0.05, 0.02), new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.4, metalness: 0.7 }), sx * 0.121, 0.088, -0.045); break; }
    case 'crown': { const gold = new THREE.MeshStandardMaterial({ color: col, roughness: 0.25, metalness: 1.0, emissive: col, emissiveIntensity: 0.55 }); add(new THREE.TorusGeometry(0.098, 0.011, 8, 24), gold, 0, 0.205, 0.01, Math.PI / 2);
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; add(new THREE.ConeGeometry(0.0145, 0.075 + (i % 2) * 0.03, 6), gold, Math.cos(a) * 0.098, 0.245 + (i % 2) * 0.015, 0.01 + Math.sin(a) * 0.098); } break; }
    case 'halo': { const h = add(new THREE.TorusGeometry(0.155, 0.011, 10, 40), glowM, 0, 0.36, 0.01, Math.PI / 2 + 0.12); g.userData.spin = h; add(new THREE.TorusGeometry(0.155, 0.03, 8, 40), new THREE.MeshBasicMaterial({ color: col, toneMapped: false, transparent: true, opacity: 0.14, depthWrite: false }), 0, 0.36, 0.01, Math.PI / 2 + 0.12); break; }
    default: break;   // 'helmet': Standard
  }
  if (g.children.length) { model.head.add(g); model._outfit = g; }
  model.cosm = Object.assign(model.cosm || {}, { outfit: outfitId });
}
void HEADS;

// Komplettes Loadout auf ein PlayerModel anwenden (inkl. Waffe, auch bei späterem Waffenwechsel)
export function applyLoadoutToModel(model, sk) {
  model.cosm = model.cosm || {}; if (model.cosm.src === sk && model.cosm.src !== undefined) return; model.cosm.src = sk;
  const lo = normalizeLoadout(sk);
  if (model.cosm.key === JSON.stringify(lo)) return; model.cosm.key = JSON.stringify(lo);
  applyCharSkin(model, lo.cskin); applyOutfit(model, lo.outfit);
  model.cosm.emote = lo.emote;
  model.weaponHook = gw => { applyWeaponSkin(gw, lo.wskin); model.charm = attachCharm(gw, lo.charm); };
  if (model.weapon) model.weaponHook(model.weapon, model.weaponId);
}

// ================================================================= Emotes
const DUR = { wave: 2.8, salute: 2.2, point: 2.2, flex: 2.8, dance: 3.4, spin: 1.5 };
export function playEmote(model, anim) { if (!model || !model.arms) return; model.emote = { anim: DUR[anim] ? anim : 'wave', t: 0 }; }
const ss = x => x * x * (3 - 2 * x);
const REL = { p: [0.0, 0.05, -0.1], r: [-Math.PI / 2, 0, 0] };
const E = new THREE.Euler(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3();
// Handziele im Torso-Raum: Schulter ±0.225, 0.46 hoch; vorne = -Z
function targets(anim, t) {
  const s = Math.sin, c = Math.cos;
  const R = { p: [0.3, 0.2, -0.1], r: [-Math.PI / 2, 0, 0], hint: [0.8, -1, 0.3] }, Lh = { p: [-0.3, 0.2, -0.1], r: [-Math.PI / 2, 0, 0], hint: [-0.8, -1, 0.3] };
  const o = { R, L: Lh, torso: [0, 0, 0], head: [0, 0, 0], hipsY: 0, spin: 0, legs: 0 };
  switch (anim) {
    case 'wave': R.p = [0.34 + s(t * 9) * 0.07, 0.98 + s(t * 4.5) * 0.02, -0.1]; R.r = [Math.PI / 2, 0, -0.25 + s(t * 9) * 0.5]; R.hint = [0.9, -0.2, 0.2]; o.head = [0, -0.25, s(t * 1.5) * 0.05]; o.torso = [0, -0.08, 0]; break;
    case 'salute': R.p = [0.1, 1.04, -0.15]; R.r = [Math.PI / 2, 0.2, -0.9]; R.hint = [0.9, -0.1, 0.4]; o.torso = [-0.03, -0.1, 0]; o.head = [0.03, 0, 0]; break;
    case 'point': R.p = [0.22, 0.56, -0.62]; R.r = [-Math.PI / 2 * 0.02, 0, 0]; R.hint = [0.6, -1, 0.1]; o.torso = [0, -0.35, 0]; o.head = [0, 0.18, 0]; Lh.p = [-0.2, 0.2, -0.05]; break;
    case 'flex': { const b = 0.5 + 0.5 * s(t * 4); R.p = [0.36, 0.78 + b * 0.04, -0.12]; Lh.p = [-0.36, 0.78 + b * 0.04, -0.12]; R.r = [Math.PI / 2, 0, -0.5]; Lh.r = [Math.PI / 2, 0, 0.5]; R.hint = [0.4, -0.3, 0.9]; Lh.hint = [-0.4, -0.3, 0.9]; o.torso = [-0.12 - b * 0.04, 0, 0]; o.hipsY = -0.04 * b; o.head = [0.12, 0, 0]; break; }
    case 'dance': { const a = s(t * 6.5), b = s(t * 6.5 + Math.PI); R.p = [0.38, 0.75 + a * 0.38, -0.12 + c(t * 6.5) * 0.08]; Lh.p = [-0.38, 0.75 + b * 0.38, -0.12 + c(t * 6.5 + Math.PI) * 0.08]; R.r = [Math.PI / 2, 0, -0.2]; Lh.r = [Math.PI / 2, 0, 0.2]; R.hint = [0.8, -0.4, 0.3]; Lh.hint = [-0.8, -0.4, 0.3];
      o.torso = [0.05, s(t * 3.25) * 0.4, s(t * 6.5) * 0.12]; o.head = [0, 0, s(t * 6.5) * 0.12]; o.hipsY = -0.05 + Math.abs(s(t * 6.5)) * 0.06; o.legs = s(t * 6.5); break; }
    case 'spin': R.p = [0.5, 0.56, -0.05]; Lh.p = [-0.5, 0.56, -0.05]; R.r = [0, 0, -Math.PI / 2]; Lh.r = [0, 0, Math.PI / 2]; R.hint = [0.5, -0.8, 0.4]; Lh.hint = [-0.5, -0.8, 0.4]; o.spin = ss(Math.min(1, t / 1.1)) * Math.PI * 2; break;
  }
  return o;
}
// Pro Frame NACH model.update() aufrufen. Überlagert Arme/Oberkörper/Kopf (+Beine beim Tanzen) und blendet weich ein und aus.
export function updateEmote(model, dt) {
  if (model._outfit && model._outfit.userData.spin) model._outfit.userData.spin.rotation.z += dt * 1.2;
  if (model.charm) swingCharm(model.charm, (model._ct = (model._ct || 0) + dt), 0, 0, 0);
  const em = model.emote; if (!em) { if (model.gunAnchor && !model.gunAnchor.visible) model.gunAnchor.visible = true; return; }
  em.t += dt; const dur = DUR[em.anim] || 2.5;
  if (em.t >= dur) { model.emote = null; model.gunAnchor.visible = true; return; }
  const k = ss(Math.min(1, em.t / 0.3)) * ss(Math.min(1, (dur - em.t) / 0.35)), T = targets(em.anim, em.t);
  model.gunAnchor.visible = k < 0.4;
  model.torso.rotation.x += T.torso[0] * k; model.torso.rotation.y += T.torso[1] * k; model.torso.rotation.z += T.torso[2] * k;
  model.head.rotation.x += T.head[0] * k; model.head.rotation.y += T.head[1] * k; model.head.rotation.z += T.head[2] * k;
  model.hips.position.y += T.hipsY * k;
  if (T.legs) for (let i = 0; i < 2; i++) { const L = model.legs[i]; L.hip.rotation.x += (i ? -T.legs : T.legs) * 0.35 * k; L.knee.rotation.x += Math.max(0, i ? -T.legs : T.legs) * 0.5 * k; }
  if (T.spin) model.root.rotation.y += T.spin;
  model.torso.updateMatrixWorld(true);
  for (const A of model.arms) {
    const d = A.sx === 1 ? T.R : T.L, hand = A.hand.visible || !A.handAlt ? A.hand : A.handAlt, hh = (A.handAlt && A.handAlt.visible) ? A.handAlt : A.hand;
    void hand;
    // aktuelle Handgelenk-Position/Rotation (Waffenhaltung) → Ziel überblenden
    const wr0 = V1.copy(hh.userData.wrist).applyQuaternion(hh.quaternion).add(hh.position);
    const q0 = Q1.copy(hh.quaternion), q1 = Q2.setFromEuler(E.set(d.r[0], d.r[1], d.r[2]));
    const wr = new THREE.Vector3(d.p[0], d.p[1], d.p[2]).lerp(wr0, 1 - k);
    // Torso-Raum: Wert d.p relativ zum Körper, gedreht mit Torso nicht nötig (Arme sind Kinder des Torsos)
    const q = q0.clone().slerp(q1, k);
    // Linke Stützhand zeigt im Griff-Modus evtl. 'handAlt': beide Varianten setzen
    for (const hv of [A.hand, A.handAlt]) { if (!hv) continue; hv.quaternion.copy(q); hv.position.copy(wr).sub(V2.copy(hv.userData.wrist).applyQuaternion(q)); }
    const hand2 = (A.handAlt && A.handAlt.visible) ? A.handAlt : A.hand; void hand2;
    solveArm(A.up, A.fo, A.sh.position, wr, new THREE.Vector3(...d.hint));
    A.hand.visible = !(A.handAlt && A.handAlt.visible) ? true : A.hand.visible; if (k > 0.5 && A.handAlt) { A.handAlt.visible = false; A.hand.visible = true; }
  }
}
void REL;
