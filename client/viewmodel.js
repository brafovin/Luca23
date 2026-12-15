// FRACTURE POINT – Ego-Perspektive: Waffe, Arme, Animationen (prozedural)
import * as THREE from 'three';
import { buildWeapon, solveArm, buildKnife, buildGadget, mat } from './models.js';
import { WEAPONS, OPERATORS } from '../shared/data.js';

const BOX = new THREE.BoxGeometry(1, 1, 1);
const V = () => new THREE.Vector3();
const POS = { pistol: [0.13, -0.13, -0.28], smg: [0.15, -0.15, -0.2], ar: [0.16, -0.16, -0.12], lmg: [0.17, -0.17, -0.1], shotgun: [0.16, -0.15, -0.1], dmr: [0.16, -0.16, -0.05] };
const smooth = t => t * t * (3 - 2 * t);

export class ViewModel {
  constructor(gfx) {
    this.gfx = gfx; this.root = new THREE.Group(); gfx.vmScene.add(this.root);
    this.rig = new THREE.Group(); this.root.add(this.rig); // Waffen-Rig
    this.weapon = null; this.weaponId = null; this.op = null;
    this.sleeve = new THREE.MeshStandardMaterial({ color: 0x2c3441, roughness: 0.85 }); this.glove = mat('glove');
    this.arms = [0, 1].map(i => { const up = new THREE.Mesh(BOX, this.sleeve), fo = new THREE.Mesh(BOX, this.sleeve), hand = new THREE.Mesh(BOX, this.glove); up.scale.set(0.075, 0.075, 1); fo.scale.set(0.065, 0.065, 1); hand.scale.set(0.085, 0.07, 0.11); this.root.add(up, fo, hand); return { up, fo, hand }; });
    this.knife = buildKnife(); this.knife.visible = false; this.root.add(this.knife);
    this.gadget = null;
    this.p = { kick: 0, kickR: 0, swayX: 0, swayY: 0, bob: 0, ads: 0, sprint: 0, reload: 0, swap: 1, melee: 0, throwT: 0, lean: 0, crouch: 0 };
    this.flashT = 0; this.muzzleMesh = null; this.pos = V(); this.rot = V(); this.tmp = V(); this.reloadTotal = 1; this.swapT = 0; this.meleeT = 0; this.throwT = 0; this.meleeActive = false;
    this.visible = true;
  }
  setOp(opId, side) { this.op = OPERATORS[opId]; this.sleeve.color.set(side === 0 ? 0x2c3441 : 0x41372f); }
  setWeapon(id) {
    if (this.weaponId === id) return; this.weaponId = id; if (this.weapon) this.rig.remove(this.weapon);
    const acc = new THREE.Color(this.op ? this.op.color : '#c0a060').getHex(); this.weapon = buildWeapon(id, acc); this.rig.add(this.weapon);
    this.weapon.traverse(o => { if (o.isMesh) o.castShadow = false; });
    const mz = this.weapon.getObjectByName('muzzle'); if (!this.muzzleMesh) { this.muzzleMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), new THREE.MeshBasicMaterial({ map: this._flashTex(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); }
    mz.add(this.muzzleMesh); this.muzzleMesh.visible = false; this.muzzleMesh.rotation.set(0, 0, 0);
    this.swapT = 0.01; this.p.swap = 0;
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
    P.ads = lp(P.ads, s.ads && !s.sprint && s.rl <= 0 ? 1 : 0, 14); P.sprint = lp(P.sprint, s.sprint ? 1 : 0, 9); P.crouch = lp(P.crouch, s.crouch ? 1 : 0, 8);
    P.kick = lp(P.kick, 0, 16); P.kickR = lp(P.kickR, 0, 13);
    P.swayX = lp(P.swayX, 0, 8) - s.mx * 0.00045; P.swayY = lp(P.swayY, 0, 8) - s.my * 0.00045; P.swayX = THREE.MathUtils.clamp(P.swayX, -0.06, 0.06); P.swayY = THREE.MathUtils.clamp(P.swayY, -0.05, 0.05);
    const moving = Math.min(1, s.speed / 4.5) * (s.ground ? 1 : 0.1); P.bob += dt * (s.sprint ? 12 : 8.5) * moving; const bobA = (s.sprint ? 0.012 : 0.006) * moving * (1 - P.ads * 0.8);
    this.swapT += dt; P.swap = THREE.MathUtils.clamp(this.swapT / 0.4, 0, 1);
    // Nachladen: s.rl ist Restzeit
    let rt = 0; if (s.rl > 0) rt = 1 - s.rl / this.reloadTotal;
    const base = POS[type] || POS.ar; const sy = this.weapon.userData.sightY || 0.08;
    // Ziel-Position
    const hipX = base[0], hipY = base[1], hipZ = base[2];
    const adsX = 0, adsY = -sy - 0.012, adsZ = base[2] - 0.08 + (type === 'dmr' ? 0.12 : 0);
    let px = lp(0, 1, 1) * 0 + hipX + (adsX - hipX) * P.ads, py = hipY + (adsY - hipY) * P.ads, pz = hipZ + (adsZ - hipZ) * P.ads;
    let rx = 0, ry = 0, rz = 0;
    px += P.swayX * (1 - P.ads * 0.7) + Math.sin(P.bob) * bobA; py += P.swayY * (1 - P.ads * 0.7) + Math.abs(Math.cos(P.bob)) * bobA * 1.4 - P.crouch * 0.01;
    pz += P.kick; rx += P.kickR - P.swayY * 1.6 * (1 - P.ads); ry += P.swayX * 1.4 * (1 - P.ads) * -1;
    // Sprint-Pose
    px += -0.1 * P.sprint; py += -0.06 * P.sprint; pz += 0.02 * P.sprint; ry += 0.65 * P.sprint; rx += -0.22 * P.sprint; rz += 0.2 * P.sprint;
    // Wechsel
    const sw = 1 - smooth(P.swap); py += -0.35 * sw; rx += -0.7 * sw;
    // Reload
    let magOff = 0, handMag = 0;
    if (rt > 0) {
      const t = rt; const pose = t < 0.15 ? smooth(t / 0.15) : t > 0.85 ? smooth((1 - t) / 0.15) : 1;
      rx += 0.25 * pose; rz += -0.5 * pose; ry += 0.15 * pose; py += -0.04 * pose; px += -0.04 * pose;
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
    // Mag animieren
    const mag = this.weapon.userData.mag; if (mag) { if (!mag.userData.base) mag.userData.base = mag.position.clone(); mag.position.copy(mag.userData.base); mag.position.y -= magOff * 0.25; mag.visible = magOff < 0.98; }
    // Mündungsfeuer
    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) this.muzzleMesh.visible = false; }
    // Messer
    this.knife.visible = kp > 0;
    if (kp > 0) { const k = kp; const a = -0.9 + k * 1.9; this.knife.position.set(0.25 - k * 0.45, -0.28 + Math.sin(k * Math.PI) * 0.1, -0.35 - Math.sin(k * Math.PI) * 0.2); this.knife.rotation.set(-0.3, 0.7 + a * 0.6, -0.9 + k * 1.2); }
    if (this.gadget) { const k = Math.min(1, tp * 1.3); this.gadget.position.set(0.18 - k * 0.1, -0.2 + Math.sin(k * 3) * 0.1, -0.3 - k * 0.5 * (tp > 0.5 ? (tp - 0.5) * 6 : 0)); this.gadget.visible = tp < 0.75; }
    // Arme / IK
    this.root.updateMatrixWorld(true);
    const gp = this.weapon.getObjectByName('grip'), fp = this.weapon.getObjectByName('fore'), magA = this.weapon.userData.mag;
    const rh = gp.getWorldPosition(V()), lh = (type === 'pistol' ? gp : fp).getWorldPosition(V());
    if (type === 'pistol') lh.add(this.tmp.set(-0.005, -0.03, 0.02));
    if (handMag > 0 && magA) { const mp = magA.getWorldPosition(V()); mp.y -= magOff * 0.0; const k = Math.min(1, handMag); lh.lerp(mp.add(this.tmp.set(-0.02, -0.12 - magOff * 0.06, 0.02)), k); }
    if (kp > 0 || tp > 0.1) { // rechte Hand folgt Messer/Gadget
      const tgt = kp > 0 ? this.knife.position.clone().add(this.tmp.set(0, -0.03, 0.1)) : (this.gadget ? this.gadget.position.clone() : rh);
      rh.copy(tgt);
    }
    const lean = s.lean || 0;
    solveArm(this.arms[0].up, this.arms[0].fo, this.tmp.set(0.42, -0.75, 0.55).clone(), rh, new THREE.Vector3(0.6, -1, 0.1), 0.3, 0.3); this.arms[0].hand.position.copy(rh); this.arms[0].hand.rotation.set(rx * 0.5, ry, rz * 0.3);
    solveArm(this.arms[1].up, this.arms[1].fo, this.tmp.set(-0.45, -0.8, 0.55).clone(), lh, new THREE.Vector3(-0.6, -1, 0.1), 0.3, 0.3); this.arms[1].hand.position.copy(lh); this.arms[1].hand.rotation.set(rx * 0.5, ry * 0.4, rz * 0.3);
    void lean;
  }
  get muzzleWorld() { const mz = this.weapon && this.weapon.getObjectByName('muzzle'); return mz ? mz.getWorldPosition(V()) : null; }
}
