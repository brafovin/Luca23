// FRACTURE POINT – 3D-Lobby: animierter Operator mit Skins vor einem atmosphärischen Briefing-Hangar
// Eigener WebGL-Renderer/Canvas (läuft nur, solange sichtbar). Verwendung:
//   const lobby = new Lobby3D(document.body); lobby.setOperator('ram', 0); lobby.setLoadout({...}); lobby.show(true);
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { PlayerModel } from './models.js';
import { OPERATORS } from '../shared/data.js';
import { applyLoadoutToModel, playEmote, updateEmote, normalizeLoadout } from './cosmetics.js';

const SOFT = (() => { let t = null; return () => t || (t = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; return tx; })()); })();

// Lichtkegel (additiv, Verlauf vom Scheinwerfer zum Boden, Rand weich)
function lightCone(from, to, radius, color, strength = 0.2) {
  const dir = new THREE.Vector3().subVectors(to, from), len = dir.length(); dir.normalize();
  const geo = new THREE.ConeGeometry(radius, len, 40, 1, true); geo.translate(0, -len / 2, 0);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color(color) }, s: { value: strength }, L: { value: len } },
    vertexShader: 'varying float vH; varying vec3 vN; varying vec3 vV; uniform float L; void main(){ vH = -position.y / L; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 c; uniform float s; varying float vH; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(abs(dot(normalize(vN), normalize(vV))), 1.6); float a = pow(clamp(1.0 - vH, 0.0, 1.0), 1.4) * smoothstep(0.0, 0.08, vH) * f * s; gl_FragColor = vec4(c * a, a); }',
  });
  const mesh = new THREE.Mesh(geo, m); mesh.position.copy(from); mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir); mesh.renderOrder = 5; return mesh;
}

export class Lobby3D {
  constructor(containerEl = document.body) {
    this.canvas = document.createElement('canvas'); this.canvas.id = 'lobby3d';
    this.canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:none;z-index:0;touch-action:none;cursor:grab';
    const app = document.getElementById('app'); if (app && app.parentNode === containerEl) containerEl.insertBefore(this.canvas, app); else containerEl.appendChild(this.canvas);
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.0; this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x06080c); this.scene.fog = new THREE.FogExp2(0x070a10, 0.055);
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80); this.camera.position.set(0.0, 1.25, 4.5); this.camera.lookAt(0, 0.93, 0);
    const pm = new THREE.PMREMGenerator(this.renderer); this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; this.scene.environmentIntensity = 0.22; pm.dispose();
    this.q = 'med'; this.t = 0; this.visible = false; this.model = null; this.opId = null; this.side = 0; this.loadout = normalizeLoadout(null); this.drag = { on: false, yaw: 0, vel: 0 };
    this._build(); this._bind(); this.setQuality('med'); this.resize(); this._tick = this._tick.bind(this);
  }

  _build() {
    const S = this.scene;
    // ---- Licht
    this.hemi = new THREE.HemisphereLight(0x1e2c40, 0x050506, 0.25); S.add(this.hemi);
    this.key = new THREE.SpotLight(0xffe2bc, 150, 22, 0.42, 0.7, 1.6); this.key.position.set(2.6, 4.6, 4.0); this.key.target.position.set(0, 1.0, 0); this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048); this.key.shadow.bias = -0.0003; this.key.shadow.normalBias = 0.03; this.key.shadow.radius = 4; S.add(this.key, this.key.target);
    this.rimA = new THREE.SpotLight(0x5ab0ff, 150, 20, 0.5, 0.8, 1.6); this.rimA.position.set(-3.6, 3.6, -2.8); this.rimA.target.position.set(0, 1.1, 0); S.add(this.rimA, this.rimA.target);
    this.rimB = new THREE.SpotLight(0xff8a3a, 150, 20, 0.5, 0.8, 1.6); this.rimB.position.set(3.6, 3.2, -2.8); this.rimB.target.position.set(0, 1.1, 0); S.add(this.rimB, this.rimB.target);
    this.fill = new THREE.PointLight(0x7a9cd0, 6, 9, 1.8); this.fill.position.set(-2.6, 1.4, 3.0); S.add(this.fill);
    // ---- Boden: Spiegelung + dunkle halbtransparente Deckschicht (poliertes Metall/Beton)
    const W = innerWidth, H = innerHeight;
    this.mirror = new Reflector(new THREE.CircleGeometry(16, 64), { textureWidth: Math.max(256, W >> 1), textureHeight: Math.max(256, H >> 1), color: 0x7d838c, clipBias: 0.003 });
    this.mirror.rotation.x = -Math.PI / 2; S.add(this.mirror);
    const gt = (() => { const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'); x.fillStyle = '#0b0d11'; x.fillRect(0, 0, 512, 512); x.strokeStyle = 'rgba(120,140,170,0.22)'; x.lineWidth = 2; for (let i = 0; i <= 512; i += 128) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 512); x.moveTo(0, i); x.lineTo(512, i); x.stroke(); }
      for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(255,255,255,${Math.random() * 0.035})`; x.fillRect(Math.random() * 512, Math.random() * 512, 2, 2); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 6); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; })();
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(16, 64), new THREE.MeshStandardMaterial({ map: gt, transparent: true, opacity: 0.8, roughness: 0.32, metalness: 0.5 }));
    this.floor.rotation.x = -Math.PI / 2; this.floor.position.y = 0.002; this.floor.receiveShadow = true; S.add(this.floor);
    // ---- Rückwand mit Paneelen und Lichtleisten
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(34, 12), new THREE.MeshStandardMaterial({ color: 0x0c1017, roughness: 0.85, metalness: 0.2 })); wall.position.set(0, 6, -6.2); S.add(wall);
    const panelM = new THREE.MeshStandardMaterial({ color: 0x151a22, roughness: 0.45, metalness: 0.75 });
    this.strips = [];
    for (let i = -7; i <= 7; i++) {
      const h = 5.2 + ((i * 7) % 3) * 0.4, p = new THREE.Mesh(new THREE.BoxGeometry(1.15, h, 0.2), panelM); p.position.set(i * 1.28, h / 2, -6.0); S.add(p);
      if (i % 2 === 0) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.05, h - 0.6, 0.04), new THREE.MeshBasicMaterial({ color: i % 4 === 0 ? 0xffb060 : 0x70b8ff, toneMapped: false })); st.position.set(i * 1.28, h / 2, -5.88); S.add(st); this.strips.push(st); }
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(22, 0.07, 0.07), new THREE.MeshBasicMaterial({ color: 0xffd6a0, toneMapped: false })); bar.position.set(0, 5.6, -4.5); S.add(bar);
    for (const sx of [-1, 1]) { const col = new THREE.Mesh(new THREE.BoxGeometry(0.5, 9, 0.5), panelM); col.position.set(sx * 6.2, 4.5, -3.4); S.add(col); const st = new THREE.Mesh(new THREE.BoxGeometry(0.04, 7, 0.04), new THREE.MeshBasicMaterial({ color: sx < 0 ? 0x70b8ff : 0xff9a50, toneMapped: false })); st.position.set(sx * 5.95, 4.5, -3.4); S.add(st); }
    // ---- Plattform + Operator-Ring
    this.plat = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.28, 0.07, 64), new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: 0.3, metalness: 0.9 })); this.plat.position.y = 0.035; this.plat.receiveShadow = true; S.add(this.plat);
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0xc9602a, toneMapped: false }); const ring = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.012, 8, 96), this.ringMat); ring.rotation.x = Math.PI / 2; ring.position.y = 0.075; S.add(ring);
    this.ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.007, 6, 96, Math.PI * 1.55), this.ringMat); this.ring2.rotation.x = Math.PI / 2; this.ring2.position.y = 0.01; S.add(this.ring2);
    this.ring3 = new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.005, 6, 96, Math.PI * 0.9), this.ringMat); this.ring3.rotation.x = Math.PI / 2; this.ring3.position.y = 0.01; S.add(this.ring3);
    // ---- Volumetrische Lichtkegel
    S.add(lightCone(this.key.position, new THREE.Vector3(0, 0, 0), 1.7, 0xffe0b8, 0.13));
    S.add(lightCone(this.rimA.position, new THREE.Vector3(-0.3, 0, 0.2), 1.3, 0x6ab4ff, 0.12));
    S.add(lightCone(this.rimB.position, new THREE.Vector3(0.3, 0, 0.2), 1.3, 0xff9a50, 0.12));
    // ---- Staubpartikel
    const N = 260, pos = new Float32Array(N * 3), seed = new Float32Array(N); for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * 8; pos[i * 3 + 1] = Math.random() * 4.5; pos[i * 3 + 2] = (Math.random() - 0.5) * 7 - 0.5; seed[i] = Math.random() * 100; }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); this.dust = new THREE.Points(pg, new THREE.PointsMaterial({ map: SOFT(), size: 0.045, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xcfd8e8, fog: true })); this.dustSeed = seed; S.add(this.dust);
  }

  _bind() {
    const c = this.canvas;
    c.addEventListener('pointerdown', e => { this.drag.on = true; this.drag.x = e.clientX; c.style.cursor = 'grabbing'; try { c.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } });
    c.addEventListener('pointermove', e => { if (!this.drag.on) return; const d = e.clientX - this.drag.x; this.drag.x = e.clientX; this.drag.yaw += d * 0.008; this.drag.vel = d * 0.008; });
    const up = () => { this.drag.on = false; c.style.cursor = 'grab'; }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    this._onResize = () => this.resize(); addEventListener('resize', this._onResize);
  }

  setQuality(q) {
    this.q = q; const pr = Math.min(devicePixelRatio || 1, q === 'low' ? 0.8 : q === 'med' ? 1.25 : 2); this.renderer.setPixelRatio(pr);
    this.renderer.shadowMap.enabled = q !== 'low'; this.key.castShadow = q !== 'low'; this.key.shadow.mapSize.set(q === 'high' ? 2048 : 1024, q === 'high' ? 2048 : 1024); if (this.key.shadow.map) { this.key.shadow.map.dispose(); this.key.shadow.map = null; }
    this.useBloom = q !== 'low'; this.composer = null; this.resize();
  }
  resize() {
    const w = innerWidth, h = innerHeight; this.renderer.setSize(w, h, false); this.camera.aspect = w / h;
    // Operator rechts der Bildmitte, damit links/rechts Menüs liegen können
    this.camera.setViewOffset(w, h, -w * 0.12, 0, w, h); this.camera.updateProjectionMatrix();
    if (this.useBloom) {
      const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: this.q === 'high' ? 4 : 0 }); this.composer && this.composer.dispose();
      const c = this.composer = new EffectComposer(this.renderer, rt); c.setPixelRatio(this.renderer.getPixelRatio()); c.setSize(w, h);
      c.addPass(new RenderPass(this.scene, this.camera)); c.addPass(new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.34, 0.45, 1.25)); c.addPass(new OutputPass());
    }
    if (this.mirror) { const r = this.mirror.getRenderTarget(); r.setSize(Math.max(256, Math.floor(w * this.renderer.getPixelRatio() * 0.5)), Math.max(256, Math.floor(h * this.renderer.getPixelRatio() * 0.5))); }
  }

  setOperator(opId, side = 0) {
    const op = OPERATORS[opId] || OPERATORS[side === 0 ? 'ram' : 'bulwark'] || Object.values(OPERATORS)[0];
    this.opId = op.id; this.side = op.team;
    if (this.model) { this.scene.remove(this.model.root); this.model = null; }
    const m = this.model = new PlayerModel(op.id, op.team, true, ''); this.scene.add(m.root); m.root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
    this._skin(); m.setWeapon(op.primary);
    this.ringMat.color.set(op.color); this.rimB.color.set(op.color); this.dust.material.color.set(new THREE.Color(op.color).lerp(new THREE.Color(0xcfd8e8), 0.7));
    this.modelT = 0;
  }
  _skin() { if (this.model) { this.model.cosm = null; applyLoadoutToModel(this.model, this.loadout); this.model.root.traverse(o => { if (o.isMesh) o.castShadow = true; }); } }
  setLoadout(lo) { this.loadout = normalizeLoadout(lo); if (this.model) { this._skin(); } }
  playEmote(anim) { if (this.model) playEmote(this.model, anim || (this.loadout.emote && { e_wave: 'wave', e_salute: 'salute', e_point: 'point', e_flex: 'flex', e_dance: 'dance', e_spin: 'spin' }[this.loadout.emote]) || 'wave'); }

  show(v) {
    this.visible = !!v; this.canvas.style.display = v ? 'block' : 'none';
    if (v) { if (!this.model) this.setOperator(this.opId || 'ram', this.side); this._last = performance.now(); if (!this._raf) this._raf = requestAnimationFrame(this._tick); this.resize(); }
    else if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
  }
  _tick(now) {
    if (!this.visible) { this._raf = 0; return; } this._raf = requestAnimationFrame(this._tick);
    const dt = Math.min(0.05, (now - this._last) / 1000); this._last = now; this.t += dt;
    const m = this.model, t = this.t;
    if (m) {
      if (!this.drag.on) { this.drag.yaw += this.drag.vel; this.drag.vel *= Math.pow(0.04, dt); this.drag.yaw *= Math.pow(0.6, dt * 0.35); }   // Nachlaufen, dann sanft zurück zur Frontalansicht
      const yaw = Math.PI + 0.42 + Math.sin(t * 0.28) * 0.14 + this.drag.yaw;
      m.update({ x: 0, y: 0.07, z: 0, yaw, pitch: 0, crouch: false, speed: 0, alive: true, firing: false, ads: false, air: false, lean: 0, sprint: false }, dt);
      // Idle: Atmen, Gewichtsverlagerung, ruhiger Blick
      m.torso.rotation.x += Math.sin(t * 1.5) * 0.012; m.torso.rotation.z += Math.sin(t * 0.7) * 0.014; m.hips.position.x = Math.sin(t * 0.7) * 0.014; m.hips.position.y += Math.sin(t * 1.5) * 0.004;
      m.head.rotation.y += Math.sin(t * 0.45) * 0.12; m.head.rotation.x += Math.sin(t * 0.6) * 0.03;
      updateEmote(m, dt);
    }
    this.ring2.rotation.z = t * 0.35; this.ring3.rotation.z = -t * 0.22;
    const p = this.dust.geometry.attributes.position; for (let i = 0; i < p.count; i++) { let y = p.getY(i) + dt * (0.03 + (this.dustSeed[i] % 1) * 0.05); if (y > 4.6) y = 0; p.setY(i, y); p.setX(i, p.getX(i) + Math.sin(t * 0.3 + this.dustSeed[i]) * dt * 0.02); } p.needsUpdate = true;
    if (this.composer) this.composer.render(dt); else this.renderer.render(this.scene, this.camera);
  }
  dispose() { this.show(false); removeEventListener('resize', this._onResize); this.composer && this.composer.dispose(); this.renderer.dispose(); this.canvas.remove(); }
}
