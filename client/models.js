// FRACTURE POINT – 3D-Modelle (prozedural): Waffen, Spieler, Drohnen, Gadgets
import * as THREE from 'three';
import { OPERATORS, WEAPONS } from '../shared/data.js';

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);
const SPH = new THREE.SphereGeometry(0.5, 14, 10);
const M = {};
export function mat(name) {
  if (M[name]) return M[name];
  const defs = { metal: [0x1d2024, 0.35, 0.85], poly: [0x2a2d31, 0.7, 0.1], steel: [0x6e757c, 0.3, 0.9], tan: [0x7d6f58, 0.75, 0.05], rubber: [0x111111, 0.95, 0], glove: [0x1a1a1a, 0.8, 0], skin: [0xb98a68, 0.8, 0], led: [0xff2a2a, 0.5, 0], cyan: [0x30d0ff, 0.5, 0], lens: [0x0a1822, 0.05, 0.9] };
  const d = defs[name] || [0x888888, 0.6, 0.1];
  const m = new THREE.MeshStandardMaterial({ color: d[0], roughness: d[1], metalness: d[2] });
  if (name === 'led') { m.emissive = new THREE.Color(0xff2020); m.emissiveIntensity = 2; }
  if (name === 'cyan') { m.emissive = new THREE.Color(0x20c0ff); m.emissiveIntensity = 2; }
  return (M[name] = m);
}
function bx(parent, w, h, d, x, y, z, m = 'metal', cast = true) {
  const o = new THREE.Mesh(BOX, typeof m === 'string' ? mat(m) : m); o.scale.set(w, h, d); o.position.set(x, y, z); o.castShadow = cast; parent.add(o); return o;
}
function cy(parent, r, len, x, y, z, m = 'metal', axis = 'z') {
  const o = new THREE.Mesh(CYL, typeof m === 'string' ? mat(m) : m); o.scale.set(r * 2, len, r * 2); if (axis === 'z') o.rotation.x = Math.PI / 2; else if (axis === 'x') o.rotation.z = Math.PI / 2; o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o;
}

// Waffe: -Z = Mündung. Anker: muzzle, grip (rechte Hand), fore (linke Hand), mag (Magazin), sight (Visierhöhe)
export function buildWeapon(id, accent = 0xc0a060) {
  const w = WEAPONS[id], g = new THREE.Group(); g.name = id;
  const acc = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.5, metalness: 0.4 });
  const anchor = (n, x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); o.name = n; g.add(o); return o; };
  let mag;
  switch (w.type) {
    case 'pistol': {
      bx(g, 0.032, 0.045, 0.2, 0, 0.02, -0.09, 'metal'); bx(g, 0.03, 0.02, 0.19, 0, 0.048, -0.09, 'steel'); bx(g, 0.028, 0.095, 0.05, 0, -0.045, -0.015, 'poly').rotation.x = -0.2;
      mag = bx(g, 0.024, 0.06, 0.036, 0, -0.1, -0.02, 'steel'); mag.rotation.x = -0.2; cy(g, 0.008, 0.07, 0, 0.02, -0.21, 'steel'); bx(g, 0.004, 0.012, 0.008, 0, 0.062, -0.18, acc); bx(g, 0.004, 0.012, 0.008, 0, 0.062, -0.005, acc);
      anchor('muzzle', 0, 0.02, -0.25); anchor('grip', 0, -0.03, 0.0); anchor('fore', 0.0, -0.08, -0.03); anchor('sight', 0, 0.06, -0.1); g.userData.sightY = 0.06; g.userData.len = 0.25;
      if (id === 'hornet') { bx(g, 0.03, 0.04, 0.1, 0, 0.0, -0.19, 'poly'); }
      if (id === 'magnum') { cy(g, 0.022, 0.1, 0, 0.0, -0.04, 'steel'); }
      break;
    }
    case 'smg': {
      bx(g, 0.05, 0.075, 0.3, 0, 0, -0.13, 'metal'); bx(g, 0.044, 0.05, 0.16, 0, 0.005, -0.34, 'poly'); cy(g, 0.01, 0.2, 0, 0.012, -0.48, 'steel'); cy(g, 0.017, 0.09, 0, 0.012, -0.55, 'metal');
      bx(g, 0.04, 0.07, 0.14, 0, 0.0, 0.1, 'poly'); bx(g, 0.03, 0.11, 0.05, 0, -0.085, -0.03, 'poly').rotation.x = -0.18; mag = bx(g, 0.032, 0.17, 0.05, 0, -0.14, -0.18, 'metal'); mag.rotation.x = 0.08;
      bx(g, 0.03, 0.05, 0.06, 0, -0.06, -0.33, 'poly'); bx(g, 0.04, 0.025, 0.12, 0, 0.055, -0.14, 'steel'); bx(g, 0.05, 0.05, 0.05, 0, 0.1, -0.12, 'poly'); bx(g, 0.04, 0.003, 0.003, 0, 0.1, -0.12, acc);
      anchor('muzzle', 0, 0.012, -0.6); anchor('grip', 0, -0.07, -0.03); anchor('fore', 0, -0.07, -0.34); anchor('sight', 0, 0.105, -0.12); g.userData.sightY = 0.105; g.userData.len = 0.6; break;
    }
    case 'ar': {
      bx(g, 0.05, 0.085, 0.36, 0, 0, -0.1, 'metal'); bx(g, 0.048, 0.055, 0.3, 0, 0.0, -0.42, 'poly'); cy(g, 0.009, 0.28, 0, 0.015, -0.72, 'steel'); cy(g, 0.016, 0.08, 0, 0.015, -0.84, 'metal');
      bx(g, 0.044, 0.1, 0.2, 0, -0.01, 0.2, 'poly'); bx(g, 0.04, 0.03, 0.09, 0, 0.04, 0.32, 'poly'); bx(g, 0.03, 0.12, 0.05, 0, -0.09, 0.02, 'poly').rotation.x = -0.25;
      mag = bx(g, 0.034, 0.17, 0.065, 0, -0.14, -0.14, 'metal'); mag.rotation.x = 0.12;
      bx(g, 0.03, 0.02, 0.4, 0, 0.055, -0.15, 'steel'); bx(g, 0.05, 0.06, 0.1, 0, 0.1, -0.1, 'poly'); cy(g, 0.022, 0.06, 0, 0.1, -0.05, 'lens'); bx(g, 0.004, 0.02, 0.004, 0, 0.1, -0.16, acc); bx(g, 0.035, 0.035, 0.1, 0, -0.045, -0.55, 'poly');
      anchor('muzzle', 0, 0.015, -0.9); anchor('grip', 0, -0.08, 0.0); anchor('fore', 0, -0.05, -0.5); anchor('sight', 0, 0.1, -0.1); g.userData.sightY = 0.1; g.userData.len = 0.9;
      if (id === 'volt_c') g.scale.z = 0.88; break;
    }
    case 'lmg': {
      bx(g, 0.06, 0.1, 0.4, 0, 0, -0.12, 'metal'); bx(g, 0.055, 0.07, 0.34, 0, 0.0, -0.5, 'poly'); cy(g, 0.012, 0.4, 0, 0.02, -0.9, 'steel'); cy(g, 0.02, 0.1, 0, 0.02, -1.08, 'metal');
      bx(g, 0.05, 0.12, 0.22, 0, -0.01, 0.22, 'poly'); bx(g, 0.032, 0.12, 0.05, 0, -0.1, 0.02, 'poly').rotation.x = -0.25;
      mag = bx(g, 0.1, 0.12, 0.14, 0, -0.14, -0.13, 'poly'); bx(g, 0.03, 0.03, 0.4, 0, 0.07, -0.2, 'steel'); bx(g, 0.04, 0.07, 0.04, 0, 0.12, -0.35, 'metal'); bx(g, 0.05, 0.06, 0.12, 0, 0.11, -0.05, 'poly'); cy(g, 0.022, 0.06, 0, 0.11, 0, 'lens');
      for (const sx of [-1, 1]) { const l = bx(g, 0.01, 0.2, 0.01, sx * 0.04, -0.1, -0.78, 'steel'); l.rotation.z = sx * 0.4; l.rotation.x = 0.3; }
      anchor('muzzle', 0, 0.02, -1.14); anchor('grip', 0, -0.09, 0.0); anchor('fore', 0, -0.05, -0.55); anchor('sight', 0, 0.12, -0.05); g.userData.sightY = 0.12; g.userData.len = 1.14; break;
    }
    case 'shotgun': {
      bx(g, 0.05, 0.08, 0.34, 0, 0, -0.1, 'metal'); cy(g, 0.017, 0.6, 0, 0.02, -0.55, 'steel'); cy(g, 0.016, 0.5, 0, -0.025, -0.5, 'steel'); bx(g, 0.05, 0.055, 0.2, 0, -0.025, -0.46, 'poly');
      bx(g, 0.044, 0.11, 0.24, 0, -0.02, 0.2, 'poly'); bx(g, 0.03, 0.11, 0.05, 0, -0.09, 0.02, 'poly').rotation.x = -0.25; mag = bx(g, 0.04, 0.02, 0.1, 0, -0.06, -0.1, 'steel');
      bx(g, 0.006, 0.02, 0.006, 0, 0.045, -0.82, acc); bx(g, 0.02, 0.012, 0.04, 0, 0.06, -0.1, 'steel');
      anchor('muzzle', 0, 0.02, -0.88); anchor('grip', 0, -0.08, 0.0); anchor('fore', 0, -0.04, -0.46); anchor('sight', 0, 0.07, -0.1); g.userData.sightY = 0.07; g.userData.len = 0.88; break;
    }
    case 'dmr': {
      bx(g, 0.05, 0.08, 0.4, 0, 0, -0.1, 'metal'); bx(g, 0.044, 0.05, 0.34, 0, 0, -0.5, 'poly'); cy(g, 0.01, 0.4, 0, 0.012, -0.9, 'steel'); cy(g, 0.017, 0.14, 0, 0.012, -1.1, 'metal');
      bx(g, 0.044, 0.11, 0.26, 0, -0.005, 0.24, 'poly'); bx(g, 0.04, 0.03, 0.1, 0, 0.055, 0.28, 'poly'); bx(g, 0.03, 0.11, 0.05, 0, -0.09, 0.02, 'poly').rotation.x = -0.25;
      mag = bx(g, 0.032, 0.12, 0.06, 0, -0.1, -0.15, 'metal'); cy(g, 0.03, 0.32, 0, 0.1, -0.12, 'poly'); cy(g, 0.04, 0.08, 0, 0.1, -0.3, 'poly'); cy(g, 0.036, 0.06, 0, 0.1, 0.06, 'poly'); cy(g, 0.026, 0.005, 0, 0.1, 0.095, 'lens'); bx(g, 0.02, 0.05, 0.14, 0, 0.065, -0.12, 'steel'); bx(g, 0.003, 0.003, 0.4, 0, 0.1, -0.12, acc);
      for (const sx of [-1, 1]) { const l = bx(g, 0.008, 0.2, 0.008, sx * 0.03, -0.08, -0.85, 'steel'); l.rotation.z = sx * 0.3; l.rotation.x = 0.25; }
      anchor('muzzle', 0, 0.012, -1.18); anchor('grip', 0, -0.08, 0.0); anchor('fore', 0, -0.045, -0.5); anchor('sight', 0, 0.1, 0.0); g.userData.sightY = 0.1; g.userData.len = 1.18; break;
    }
  }
  g.userData.mag = mag; g.traverse(o => { if (o.isMesh) o.receiveShadow = false; });
  return g;
}

// Zwei-Knochen-IK: setzt Ober-/Unterarm-Boxen von s nach h
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
export function solveArm(upper, fore, s, h, hint, L1 = 0.29, L2 = 0.27) {
  _a.copy(h).sub(s); let d = _a.length(); const maxD = L1 + L2 - 0.005; if (d > maxD) { _a.multiplyScalar(maxD / d); d = maxD; } if (d < 0.05) d = 0.05;
  _a.normalize(); const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  _b.copy(hint).addScaledVector(_a, -hint.dot(_a)).normalize(); // Knie-/Ellbogenrichtung ⟂ Achse
  const e = _c.copy(s).addScaledVector(_a, a).addScaledVector(_b, hh);
  place(upper, s, e); place(fore, e, new THREE.Vector3().copy(s).addScaledVector(_a, d));
}
function place(box, p0, p1) {
  const len = p0.distanceTo(p1); box.position.copy(p0).add(p1).multiplyScalar(0.5); box.scale.z = len; box.lookAt(p1);
}

const outlineMat = new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.85, depthFunc: THREE.GreaterDepth, depthWrite: false, depthTest: true });
const allyOutlineMat = new THREE.MeshBasicMaterial({ color: 0x35d07f, transparent: true, opacity: 0.7, depthFunc: THREE.GreaterDepth, depthWrite: false, depthTest: true });

// ---------------------------------------------------------------- Spieler-Modell
export class PlayerModel {
  constructor(opId, side, isAlly, name) {
    this.op = OPERATORS[opId]; this.side = side; this.ally = isAlly; this.name = name;
    const root = this.root = new THREE.Group();
    const base = side === 0 ? 0x2c3441 : 0x41372f; const accent = new THREE.Color(this.op ? this.op.color : '#888');
    const uni = new THREE.MeshStandardMaterial({ color: base, roughness: 0.85 }), vest = new THREE.MeshStandardMaterial({ color: new THREE.Color(base).multiplyScalar(0.55), roughness: 0.7 }), acc = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.6 });
    const skin = mat('skin'), boot = mat('rubber'), glove = mat('glove');
    this.hips = new THREE.Group(); this.hips.position.y = 0.92; root.add(this.hips);
    bx(this.hips, 0.34, 0.2, 0.2, 0, 0.05, 0, uni);
    this.torso = new THREE.Group(); this.torso.position.y = 0.12; this.hips.add(this.torso);
    bx(this.torso, 0.4, 0.5, 0.22, 0, 0.27, 0, vest); bx(this.torso, 0.42, 0.14, 0.24, 0, 0.1, 0, uni); bx(this.torso, 0.14, 0.1, 0.06, 0, 0.35, -0.13, acc); bx(this.torso, 0.1, 0.12, 0.06, 0.12, 0.12, -0.13, vest); bx(this.torso, 0.1, 0.12, 0.06, -0.12, 0.12, -0.13, vest);
    bx(this.torso, 0.3, 0.38, 0.1, 0, 0.3, 0.16, vest);
    this.head = new THREE.Group(); this.head.position.set(0, 0.62, 0); this.torso.add(this.head);
    bx(this.head, 0.1, 0.1, 0.1, 0, -0.04, 0, skin); const hs = new THREE.Mesh(SPH, skin); hs.scale.set(0.2, 0.23, 0.22); hs.position.y = 0.08; hs.castShadow = true; this.head.add(hs);
    const helm = new THREE.Mesh(SPH, vest); helm.scale.set(0.25, 0.2, 0.27); helm.position.set(0, 0.14, 0.01); helm.castShadow = true; this.head.add(helm);
    bx(this.head, 0.2, 0.06, 0.03, 0, 0.08, -0.115, mat('lens')); bx(this.head, 0.04, 0.03, 0.04, 0.1, 0.17, -0.02, acc);
    // Beine
    this.legs = [];
    for (const sx of [-1, 1]) {
      const hip = new THREE.Group(); hip.position.set(sx * 0.1, 0, 0); this.hips.add(hip);
      const th = bx(hip, 0.15, 0.46, 0.16, 0, -0.23, 0, uni); const knee = new THREE.Group(); knee.position.y = -0.46; hip.add(knee);
      bx(knee, 0.13, 0.44, 0.14, 0, -0.22, 0, uni); bx(knee, 0.16, 0.1, 0.22, 0, -0.45, -0.03, boot); bx(knee, 0.14, 0.14, 0.04, 0, -0.04, -0.08, vest);
      this.legs.push({ hip, knee, th });
    }
    // Arme (IK)
    this.arms = [];
    for (const sx of [1, -1]) {
      const sh = new THREE.Object3D(); sh.position.set(sx * 0.27, 0.45, 0); this.torso.add(sh);
      const up = bx(this.torso, 0.1, 0.1, 1, 0, 0, 0, uni), fo = bx(this.torso, 0.085, 0.085, 1, 0, 0, 0, glove); const hand = bx(this.torso, 0.09, 0.09, 0.1, 0, 0, 0, glove);
      this.arms.push({ sh, up, fo, hand, sx });
    }
    this.weaponId = null; this.weapon = null; this.gunAnchor = new THREE.Group(); this.torso.add(this.gunAnchor); this.gunAnchor.position.set(0.1, 0.38, -0.24);
    this.phase = 0; this.t = 0; this.dead = false; this.deadT = 0; this.crouch = 0; this.pitch = 0;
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
    if (!id) return; const gw = buildWeapon(id, new THREE.Color(this.op ? this.op.color : '#c0a060').getHex()); this.weapon = gw; this.gunAnchor.add(gw);
    const gl = []; gw.traverse(o => { if (o.isMesh) gl.push(o); });
    for (const o of gl) { const g = new THREE.Mesh(o.geometry, this.ally ? allyOutlineMat : outlineMat); g.userData.isGhost = true; g.visible = this.ghost; g.renderOrder = 50; o.add(g); this._ghosts.push(g); }
    const isPistol = WEAPONS[id].type === 'pistol'; this.gunAnchor.userData.pistol = isPistol; this.gunAnchor.scale.setScalar(1);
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
      root.rotation.set(-Math.PI / 2 * k * 0.97, st.yaw, 0, 'YXZ'); root.position.y = st.y + 0.12 * k; root.position.x += Math.sin(st.yaw) * 0.0; this.setGhost(false); return;
    }
    if (this.dead) { this.dead = false; this.deadT = 0; }
    root.rotation.set(0, st.yaw, 0, 'YXZ');
    const target = st.crouch ? 1 : 0; this.crouch += (target - this.crouch) * Math.min(1, dt * 12);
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
    this.torso.rotation.y = Math.sin(this.phase) * 0.06 * Math.min(1, sp / 4);
    this.head.rotation.x = st.pitch * 0.6;
    // Waffe halten
    this.recoil *= Math.pow(0.001, dt); if (st.firing) this.recoil = 1;
    const wp = this.weapon; if (wp) {
      const pistol = this.gunAnchor.userData.pistol;
      this.gunAnchor.position.set(pistol ? 0.06 : 0.1, 0.38, pistol ? -0.3 : -0.22 + this.recoil * 0.03);
      this.gunAnchor.rotation.set(st.pitch * 0.6 + this.recoil * 0.05, 0, 0);
      if (st.sprint && !pistol) this.gunAnchor.rotation.x = -0.5;
      this.gunAnchor.updateMatrixWorld(true);
      // Handziele im Torso-Raum
      const grip = wp.getObjectByName('grip'), fore = wp.getObjectByName('fore');
      for (const A of this.arms) {
        const tgt = A.sx === 1 ? grip : (pistol ? grip : fore); const hp = new THREE.Vector3(); tgt.getWorldPosition(hp); this.torso.worldToLocal(hp);
        if (pistol && A.sx === -1) hp.x -= 0.0, hp.y -= 0.02;
        const s = A.sh.position; solveArm(A.up, A.fo, s, hp, new THREE.Vector3(A.sx * 0.5, -1, 0.2)); A.hand.position.copy(hp); A.hand.lookAt(hp.x, hp.y, hp.z - 1);
        A.up.visible = A.fo.visible = A.hand.visible = true;
      }
    }
  }
  pitchTorso(p) { return Math.max(-0.5, Math.min(0.5, p)); }
  dispose() { this.root.parent && this.root.parent.remove(this.root); }
}

// ---------------------------------------------------------------- Drohne
export function buildDrone(side) {
  const g = new THREE.Group(); const col = side === 0 ? 0x30a0ff : 0xff8030;
  bx(g, 0.22, 0.06, 0.22, 0, 0, 0, 'poly'); bx(g, 0.1, 0.05, 0.1, 0, -0.045, -0.04, 'lens'); const led = bx(g, 0.04, 0.02, 0.02, 0, 0.035, -0.1, new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 3 }));
  g.userData.rotors = []; g.userData.led = led;
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const arm = bx(g, 0.2, 0.02, 0.025, sx * 0.14, 0, sz * 0.14, 'metal'); arm.rotation.y = sx * sz * Math.PI / 4;
    const r = cy(g, 0.11, 0.004, sx * 0.2, 0.03, sz * 0.2, new THREE.MeshStandardMaterial({ color: 0x889099, transparent: true, opacity: 0.35, roughness: 0.3 }), 'y'); g.userData.rotors.push(r); cy(g, 0.016, 0.04, sx * 0.2, 0.012, sz * 0.2, 'steel', 'y');
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; }); return g;
}

// ---------------------------------------------------------------- Gadgets & Projektile
const ledMats = {};
function ledMat(c) { return ledMats[c] || (ledMats[c] = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 3 })); }
export function buildGadget(type, side) {
  const g = new THREE.Group(); g.userData.leds = [];
  const led = (x, y, z, c = 0xff2020, s = 0.025) => { const m = new THREE.Mesh(SPH, ledMat(c)); m.scale.setScalar(s); m.position.set(x, y, z); g.add(m); g.userData.leds.push(m); return m; };
  switch (type) {
    case 'charge': bx(g, 0.2, 0.2, 0.05, 0, 0, 0.025, 'steel'); bx(g, 0.14, 0.14, 0.03, 0, 0, 0.065, 'poly'); led(0.05, 0.05, 0.09); led(-0.05, 0.05, 0.09); break;
    case 'sonar': cy(g, 0.07, 0.05, 0, 0, 0.025, 'poly'); cy(g, 0.045, 0.02, 0, 0, 0.06, ledMat(0x30c0ff)); break;
    case 'mine': cy(g, 0.12, 0.04, 0, 0.02, 0, 'poly', 'y'); cy(g, 0.05, 0.02, 0, 0.05, 0, 'steel', 'y'); led(0, 0.07, 0, 0xffb020, 0.03); break;
    case 'wire': for (let i = 0; i < 9; i++) { const r = bx(g, 0.5, 0.012, 0.012, 0, 0.08 + (i % 3) * 0.1, (i - 4) * 0.07, 'steel'); r.rotation.y = (i % 2 ? 1 : -1) * 0.25; } for (const z of [-0.35, 0.35]) bx(g, 0.03, 0.35, 0.03, 0, 0.17, z, 'metal'); break;
    case 'sentry': bx(g, 0.1, 0.08, 0.16, 0, 0, 0.08, 'poly'); cy(g, 0.03, 0.05, 0, 0, -0.02, 'lens'); led(0.04, 0.04, 0.0, 0x40ff80, 0.015); break;
    case 'rod': cy(g, 0.012, 0.6, 0, 0, 0.3, 'steel'); for (let i = 0; i < 3; i++) cy(g, 0.03, 0.04, 0, 0, 0.12 + i * 0.15, ledMat(0xffd020)); bx(g, 0.1, 0.1, 0.03, 0, 0, 0.015, 'poly'); break;
    case 'jammer': bx(g, 0.2, 0.08, 0.14, 0, 0.04, 0, 'poly'); for (const x of [-0.07, 0.07]) cy(g, 0.008, 0.25, x, 0.2, 0, 'steel', 'y'); led(0, 0.09, 0.0, 0x40a0ff, 0.02); break;
    case 'cam': bx(g, 0.14, 0.12, 0.26, 0, 0, 0, 'poly'); cy(g, 0.05, 0.08, 0, 0, -0.16, 'lens'); bx(g, 0.04, 0.2, 0.04, 0, -0.14, 0.1, 'metal'); led(0.05, 0.05, -0.1, 0xff2020, 0.018); break;
    case 'flash': cy(g, 0.03, 0.12, 0, 0, 0, 'steel', 'y'); cy(g, 0.032, 0.03, 0, 0.02, 0, ledMat(0xffee50), 'y'); break;
    case 'smoke': cy(g, 0.035, 0.14, 0, 0, 0, 'tan', 'y'); break;
    case 'emp': { const s = new THREE.Mesh(SPH, new THREE.MeshStandardMaterial({ color: 0x1a2a40, metalness: 0.8, roughness: 0.3 })); s.scale.setScalar(0.1); g.add(s); led(0, 0.06, 0, 0x40c0ff, 0.02); break; }
    case 'blast': case 'impact': { const s = new THREE.Mesh(SPH, new THREE.MeshStandardMaterial({ color: type === 'blast' ? 0x7a2a22 : 0x555a30, metalness: 0.4, roughness: 0.5 })); s.scale.setScalar(0.1); g.add(s); led(0, 0.06, 0, 0xff5020, 0.02); break; }
    default: bx(g, 0.1, 0.1, 0.1, 0, 0, 0, 'poly');
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

export function orientToNormal(obj, n) {
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(n[0], n[1], n[2]));
  obj.quaternion.copy(q);
}

// Messer (Ego)
export function buildKnife() { const g = new THREE.Group(); bx(g, 0.02, 0.035, 0.2, 0, 0, -0.12, 'steel'); bx(g, 0.03, 0.04, 0.12, 0, 0, 0.02, 'poly'); bx(g, 0.05, 0.015, 0.02, 0, 0, -0.02, 'metal'); return g; }
