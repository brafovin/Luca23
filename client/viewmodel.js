// FRACTURE POINT – Ego-Perspektive: Waffe, Arme, Animationen (prozedural)
import * as THREE from 'three';
import { buildWeapon, solveArm, buildKnife, buildGadget, buildHand, buildLimb, fabric, paint } from './models.js';
import { WEAPONS, OPERATORS } from '../shared/data.js';
import { applyWeaponSkin, attachCharm, swingCharm } from './cosmetics.js';
import { ITEM } from '../shared/shop.js';

const V = () => new THREE.Vector3();
const POS = { pistol: [0.09, -0.12, -0.38], smg: [0.11, -0.13, -0.32], ar: [0.11, -0.13, -0.36], lmg: [0.12, -0.15, -0.36], shotgun: [0.12, -0.13, -0.34], dmr: [0.12, -0.14, -0.34] };
const RELIEF = { pistol: 0.52, smg: 0.38, ar: 0.4, lmg: 0.4, shotgun: 0.42, dmr: 0.12 };
const smooth = t => t * t * (3 - 2 * t);
const L1 = 0.45, L2 = 0.45;

export class ViewModel {
  constructor(gfx) {
    this.gfx = gfx; this.root = new THREE.Group(); gfx.vmScene.add(this.root);
    this.rig = new THREE.Group(); this.root.add(this.rig); // Waffen-Rig
    this.weapon = null; this.weaponId = null; this.op = null;
    this.wallPush = 0;   // 0..1, von game.js gesetzt: Wand dicht vor der Kamera
    this.sleeve = fabric(0x2b3340, 0.92, 1.1); this.accent = paint(0x38a8ff, 0.55, 0.1);
    this.arms = [0, 1].map(i => {
      const up = buildLimb(0.052, 0.046, null, this.sleeve, false), fo = buildLimb(0.046, 0.038, this.accent, this.sleeve, true);
      const joint = new THREE.Mesh(new THREE.SphereGeometry(0.052, 14, 10), this.sleeve); joint.scale.set(1, 1, 1 / L1); joint.position.z = 0.5; up.add(joint);
      const hands = i === 0 ? { R: buildHand('R') } : { Lu: buildHand('Lu'), Ls: buildHand('Ls') };
      this.root.add(up, fo); for (const h of Object.values(hands)) this.root.add(h);
      return { up, fo, hands, side: i === 0 ? 1 : -1 };
    });
    this.knife = buildKnife(); this.knife.visible = false; this.root.add(this.knife);
    this.gadget = null;
    this.p = { kick: 0, kickR: 0, swayX: 0, swayY: 0, bob: 0, ads: 0, sprint: 0, reload: 0, swap: 1, melee: 0, throwT: 0, lean: 0, crouch: 0, wall: 0 };
    this.flashT = 0; this.muzzleMesh = null; this.pos = V(); this.rot = V(); this.tmp = V(); this.reloadTotal = 1; this.swapT = 0; this.meleeT = 0; this.throwT = 0; this.meleeActive = false;
    this.visible = true; this._q = new THREE.Quaternion();
    this.cos = { wskin: null, charm: null, cskin: null }; this.charm = null; this.skinSleeve = null;
  }
  // Kosmetik des eigenen Spielers: Waffen-Skin, Anhänger, Charakter-Skin (Ärmelfarbe)
  setCosmetics(wskin, charm, cskin) {
    const c = this.cos; if (c.wskin === wskin && c.charm === charm && c.cskin === cskin) return; c.wskin = wskin; c.charm = charm; c.cskin = cskin;
    const L = cskin && cskin !== 'c_default' && ITEM[cskin] ? ITEM[cskin].look : null; this.skinSleeve = L ? L.suit : null; if (L) this.sleeve.color.set(L.suit);
    this._applyCos();
  }
  _applyCos() { if (!this.weapon) return; applyWeaponSkin(this.weapon, this.cos.wskin); this.charm = attachCharm(this.weapon, this.cos.charm); }
  setOp(opId, side) { this.op = OPERATORS[opId]; this.sleeve.color.set(this.skinSleeve != null ? this.skinSleeve : side === 0 ? 0x2b3340 : 0x3a342c); this.accent.color.set(side === 0 ? 0x38a8ff : 0xff7a30); }
  setWeapon(id) {
    if (this.weaponId === id) return; this.weaponId = id; if (this.weapon) this.rig.remove(this.weapon);
    const acc = new THREE.Color(this.op ? this.op.color : '#c0a060').getHex(); this.weapon = buildWeapon(id, acc); this.rig.add(this.weapon);
    this.weapon.traverse(o => { if (o.isMesh) o.castShadow = false; });
    const mz = this.weapon.getObjectByName('muzzle'); if (!this.muzzleMesh) { this.muzzleMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), new THREE.MeshBasicMaterial({ map: this._flashTex(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); }
    mz.add(this.muzzleMesh); this.muzzleMesh.visible = false; this.muzzleMesh.rotation.set(0, 0, 0); this.muzzleMesh.position.z = -0.03;
    this.swapT = 0.01; this.p.swap = 0; this._applyCos();
    // Linsen/Gläser der Optik: beim Zielen fast unsichtbar, sonst verschleiert die getönte Scheibe die Sicht
    this._glass = []; this.weapon.traverse(o => { if (o.isMesh && o.material && o.material.transparent && o.material.opacity < 0.5 && !this._glass.some(g => g.m === o.material)) this._glass.push({ m: o.material, o: o.material.opacity }); });
  }
  _flashTex() {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,230,1)'); g.addColorStop(0.2, 'rgba(255,200,90,0.9)'); g.addColorStop(1, 'rgba(255,120,20,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    x.strokeStyle = 'rgba(255,230,160,0.9)'; x.lineWidth = 5; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + 0.3; x.beginPath(); x.moveTo(64, 64); x.lineTo(64 + Math.cos(a) * 62, 64 + Math.sin(a) * 62); x.stroke(); } return new THREE.CanvasTexture(c);
  }
  fire(adsK) { const w = WEAPONS[this.weaponId]; if (!w) return; const k = w.kick; this.p.kick += (0.012 + k * 0.006) * (1 - adsK * 0.5); this.p.kickR += (0.02 + k * 0.012) * (1 - adsK * 0.4); this.flashT = 0.05; this.muzzleMesh.visible = true; this.muzzleMesh.material.rotation = Math.random() * 6; this.muzzleMesh.scale.setScalar(0.7 + Math.random() * 0.7); }
  doReload(t) { this.reloadTotal = t; }
  doMelee() { this.meleeT = 0.001; }
  doThrow(type) { this.throwT = 0.001; if (this.gadget) { this.root.remove(this.gadget); this.gadget = null; } if (type) { this.gadget = buildGadget(type, 0); this.gadget.scale.setScalar(2.2); this.root.add(this.gadget); } }
  setVisible(v) { this.visible = v; this.root.visible = v; }

  // s: {ads, sprint, speed, ground, rl (Rest-Nachladezeit), swapping, lean, crouch, mx, my (Mausbewegung), alive}
  update(dt, s) {
    if (!this.weapon || !this.visible) return; const w = WEAPONS[this.weaponId], type = w.type, P = this.p;
    const lp = (a, b, k) => a + (b - a) * Math.min(1, k * dt);
    P.wall = lp(P.wall, THREE.MathUtils.clamp(this.wallPush || 0, 0, 1), 11); const wall = smooth(P.wall);
    P.ads = lp(P.ads, s.ads && !s.sprint && s.rl <= 0 && wall < 0.4 ? 1 : 0, 14); P.sprint = lp(P.sprint, s.sprint ? 1 : 0, 9); P.crouch = lp(P.crouch, s.crouch ? 1 : 0, 8);
    for (const g of this._glass || []) g.m.opacity = g.o * (1 - P.ads * 0.96);
    P.kick = lp(P.kick, 0, 16); P.kickR = lp(P.kickR, 0, 13);
    P.swayX = lp(P.swayX, 0, 8) - s.mx * 0.00045; P.swayY = lp(P.swayY, 0, 8) - s.my * 0.00045; P.swayX = THREE.MathUtils.clamp(P.swayX, -0.06, 0.06); P.swayY = THREE.MathUtils.clamp(P.swayY, -0.05, 0.05);
    const moving = Math.min(1, s.speed / 4.5) * (s.ground ? 1 : 0.1); P.bob += dt * (s.sprint ? 12 : 8.5) * moving; const bobA = (s.sprint ? 0.012 : 0.006) * moving * (1 - P.ads * 0.8);
    this.swapT += dt; P.swap = THREE.MathUtils.clamp(this.swapT / 0.4, 0, 1);
    let rt = 0; if (s.rl > 0) rt = 1 - s.rl / this.reloadTotal;
    const base = POS[type] || POS.ar; const ud = this.weapon.userData; const sy = ud.sightY || 0.08, sz = ud.sightZ || 0;
    // Ziel-Position (ADS: Visierlinie durch die Kamera, Augenabstand je Waffentyp)
    const adsX = 0, adsY = -sy - 0.003, adsZ = -(RELIEF[type] || 0.27) - sz;
    let px = base[0] + (adsX - base[0]) * P.ads, py = base[1] + (adsY - base[1]) * P.ads, pz = base[2] + (adsZ - base[2]) * P.ads;
    let rx = 0, ry = 0, rz = 0;
    px += P.swayX * (1 - P.ads * 0.7) + Math.sin(P.bob) * bobA; py += P.swayY * (1 - P.ads * 0.7) + Math.abs(Math.cos(P.bob)) * bobA * 1.4 - P.crouch * 0.01;
    pz += P.kick; rx += P.kickR - P.swayY * 1.6 * (1 - P.ads); ry += P.swayX * 1.4 * (1 - P.ads) * -1;
    // Sprint-Pose
    px += -0.1 * P.sprint; py += -0.06 * P.sprint; pz += 0.02 * P.sprint; ry += 0.65 * P.sprint; rx += -0.22 * P.sprint; rz += 0.2 * P.sprint;
    // Wand-Nähe: Waffe zurückziehen, senken, kippen (Low-Ready)
    const len = ud.len || 0.8; const wl = Math.min(1, 0.55 + len * 0.45);
    px += -0.02 * wall; py += -0.05 * wall * wl; pz += 0.1 * wall * wl; rx += -0.5 * wall * wl; ry += 0.28 * wall; rz += 0.0;
    // Wechsel
    const sw = 1 - smooth(P.swap); py += -0.35 * sw; rx += -0.7 * sw;
    // Reload
    let magOff = 0, handMag = 0;
    if (rt > 0) {
      const t = rt; const pose = t < 0.15 ? smooth(t / 0.15) : t > 0.85 ? smooth((1 - t) / 0.15) : 1;
      rx += 0.2 * pose; rz += -0.35 * pose; ry += 0.12 * pose; py += 0.07 * pose; px += -0.03 * pose; pz += 0.04 * pose;
      if (t > 0.2 && t < 0.4) magOff = smooth((t - 0.2) / 0.2); else if (t >= 0.4 && t < 0.55) magOff = 1; else if (t >= 0.55 && t < 0.72) magOff = 1 - smooth((t - 0.55) / 0.17);
      handMag = t > 0.1 && t < 0.8 ? 1 : 0;
      if (type === 'shotgun') { magOff = 0; handMag = 0.6 + Math.sin(t * 40) * 0.2; }
    }
    // Nahkampf
    let kp = 0;
    if (this.meleeT > 0) { this.meleeT += dt; kp = this.meleeT / 0.45; if (kp >= 1) { this.meleeT = 0; kp = 0; } }
    // Wurf
    let tp = 0; if (this.throwT > 0) { this.throwT += dt; tp = this.throwT / 0.7; if (tp >= 1) { this.throwT = 0; tp = 0; if (this.gadget) { this.root.remove(this.gadget); this.gadget = null; } } }
    if (kp > 0) { const k = Math.sin(kp * Math.PI); py -= 0.25 * k; rx -= 0.5 * k; }
    if (tp > 0) { const k = Math.sin(Math.min(1, tp * 1.2) * Math.PI); py -= 0.22 * k; pz += 0.1 * k; rx -= 0.35 * k; }
    this.rig.position.set(px, py, pz); this.rig.rotation.set(rx, ry, rz);
    this._ct = (this._ct || 0) + dt; swingCharm(this.charm, this._ct, P.swayX * 2, P.swayY * 2, P.kick);
    // Magazin animieren (zentriertes Mesh: Basisposition merken)
    const mag = ud.mag; if (mag) { if (!mag.userData.base) mag.userData.base = mag.position.clone(); mag.position.copy(mag.userData.base); mag.position.y -= magOff * 0.25; mag.rotation.x = -magOff * 0.1; mag.visible = magOff < 0.98; }
    // Mündungsfeuer
    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) this.muzzleMesh.visible = false; }
    // Messer
    this.knife.visible = kp > 0;
    if (kp > 0) { const k = kp; const a = -0.9 + k * 1.9; this.knife.position.set(0.25 - k * 0.45, -0.28 + Math.sin(k * Math.PI) * 0.1, -0.35 - Math.sin(k * Math.PI) * 0.2); this.knife.rotation.set(-0.3, 0.7 + a * 0.6, -0.9 + k * 1.2); }
    if (this.gadget) { const k = Math.min(1, tp * 1.3); this.gadget.position.set(0.18 - k * 0.1, -0.2 + Math.sin(k * 3) * 0.1, -0.3 - k * 0.5 * (tp > 0.5 ? (tp - 0.5) * 6 : 0)); this.gadget.visible = tp < 0.75; }
    // Arme / IK
    this.root.updateMatrixWorld(true);
    const gp = this.weapon.getObjectByName('grip'), fp = this.weapon.getObjectByName('fore'), magA = ud.mag;
    const rh = gp.getWorldPosition(V()), lh = fp.getWorldPosition(V());
    if (handMag > 0 && magA) { const mp = magA.getWorldPosition(V()); const k = Math.min(1, handMag); lh.lerp(mp.add(this.tmp.set(-0.035, -0.02 - magOff * 0.0, 0.0)), k); }
    if (kp > 0 || tp > 0.1) { const tgt = kp > 0 ? this.knife.position.clone().add(this.tmp.set(0, -0.03, 0.1)) : (this.gadget ? this.gadget.position.clone() : rh); rh.copy(tgt); }
    const q = this.rig.getWorldQuaternion(this._q);
    const pistol = type === 'pistol';
    const ends = [rh, lh];
    for (let i = 0; i < 2; i++) {
      const A = this.arms[i]; const key = i === 0 ? 'R' : (pistol ? 'Ls' : 'Lu'); let hand;
      for (const [k, h] of Object.entries(A.hands)) { h.visible = k === key; if (k === key) hand = h; }
      const hp = ends[i]; hand.position.copy(hp); hand.quaternion.copy(q);
      const wr = hand.userData.wrist.clone().applyQuaternion(q).add(hp);
      const sh = i === 0 ? this.tmp.set(0.3, -0.46, 0.26) : this.tmp.set(-0.3, -0.46, 0.12);
      solveArm(A.up, A.fo, sh.clone(), wr, i === 0 ? new THREE.Vector3(0.7, -1, 0.1) : new THREE.Vector3(-0.7, -1, 0.1), L1, L2);
    }
  }
  get muzzleWorld() { const mz = this.weapon && this.weapon.getObjectByName('muzzle'); return mz ? mz.getWorldPosition(V()) : null; }
}
