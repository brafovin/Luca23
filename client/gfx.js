// STRYKE – Renderer: Szene, Welt, Licht, Partikel, Decals
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { tex } from './textures.js';
import { pbr, glass as glassMat, setTextureQuality } from './materials.js';
import { Weather, MAP_WEATHER } from './weather.js';
import { Post } from './post.js';
import { FLOOR_H } from '../shared/world.js';

const SPECIAL = new Set(['car', 'tree']);
const NOPROP = new Set(['rail', 'wall', 'hedge']);
// Sichtweite je Prop-Art (Meter): kleine Möbel müssen nicht über die ganze Karte gezeichnet werden – spart Millionen Dreiecke
const PROP_FAR = { chair: 45, armchair: 45, bin: 45, plant: 45, bench: 45, bollard: 45, barrel: 45, crate: 45, pallet: 45, copier: 45, fridge: 45, planter: 45, bush: 45,
  desk: 70, deskL: 70, table: 70, cabinet: 70, locker: 70, shelf: 70, sofa: 70, vending: 70, conftable: 70, counter: 70, reception: 70, serverrack: 70, server: 70, bed: 70 };


// Sammelt statische Geometrie und fasst sie je Raumzelle und Material zu wenigen Meshes zusammen (Frustum-Culling + wenige Draw-Calls)
class Merger {
  constructor(cell = 34) { this.cell = cell; this.b = new Map(); }
  _norm(g) {
    for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'uv') g.deleteAttribute(n);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.index) { const n = g.attributes.position.count, idx = new Uint32Array(n); for (let i = 0; i < n; i++) idx[i] = i; g.setIndex(new THREE.BufferAttribute(idx, 1)); }
    g.clearGroups(); return g;
  }
  addGeo(geo, mat, far = 100, shadow = true) {
    const g = this._norm(geo); g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3());
    far = far <= 45 ? 45 : far <= 70 ? 70 : far <= 140 ? 100 : 220;
    const key = `${Math.floor(c.x / this.cell)}_${Math.floor(c.z / this.cell)}_${mat.uuid}_${far}_${shadow ? 1 : 0}`;
    let e = this.b.get(key); if (!e) this.b.set(key, e = { mat, far, shadow, geos: [] }); e.geos.push(g);
  }
  addObject(obj, far = 100, shadow = true) {
    obj.updateMatrixWorld(true);
    obj.traverse(o => { if (!o.isMesh) return; const m = Array.isArray(o.material) ? o.material[0] : o.material; const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); this.addGeo(g, m, far, shadow && o.castShadow !== false); });
  }
  flush(parent, list) {
    for (const e of this.b.values()) {
      const geo = e.geos.length === 1 ? e.geos[0] : mergeGeometries(e.geos, false); if (!geo) continue;
      geo.computeBoundingSphere(); const mesh = new THREE.Mesh(geo, e.mat);
      mesh.castShadow = e.shadow && !e.mat.transparent; mesh.receiveShadow = true; mesh.userData.far = e.far; mesh.matrixAutoUpdate = false;
      parent.add(mesh); list.push(mesh);
    }
    this.b.clear();
  }
}

export class Gfx {
  constructor(canvas, settings) {
    this.canvas = canvas; this.settings = settings;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace; this.renderer.autoClear = false;
    this.renderer.shadowMap.type = THREE.PCFShadowMap; this.renderer.shadowMap.autoUpdate = false;   // Schattenkarte nur jedes 2. Bild neu zeichnen
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.Fog(0x9fb4c8, 60, 190);
    this.camera = new THREE.PerspectiveCamera(80, 1, 0.05, 400);
    this.vmScene = new THREE.Scene(); this.vmCamera = new THREE.PerspectiveCamera(55, 1, 0.01, 10);
    this.scene.add(this.camera);
    this.aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    setTextureQuality(settings.quality === 'high' ? 1024 : 512, this.aniso);
    this.frame = 0; this.rainOut = 0; this.rainIn = 0; this.propMeshes = [];
    // Licht (Sonne/Hemisphäre werden vom Wetter-Preset gesetzt)
    this.hemi = new THREE.HemisphereLight(0xcfe3ff, 0x5a5448, 0.55); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff0d8, 3.0); this.sun.position.set(-40, 60, 25); this.scene.add(this.sun, this.sun.target);
    this.sun.castShadow = true; this.sun.shadow.bias = -0.0003; this.sun.shadow.normalBias = 0.05; this.sun.shadow.radius = 2.5;
    this.vmHemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.1); this.vmScene.add(this.vmHemi);
    this.vmSun = new THREE.DirectionalLight(0xffffff, 2.2); this.vmSun.position.set(1, 2, 1.5); this.vmScene.add(this.vmSun);
    this.vmScene.add(this.vmCamera);
    this.lampPool = []; for (let i = 0; i < 6; i++) { const l = new THREE.PointLight(0xffe6c0, 0, 14, 1.6); this.scene.add(l); this.lampPool.push(l); }
    this.muzzleLight = new THREE.PointLight(0xffc070, 0, 9, 2); this.scene.add(this.muzzleLight);
    this.flash = new THREE.SpotLight(0xfff4e0, 0, 28, 0.5, 0.6, 1.2); this.flash.visible = false; this.camera.add(this.flash); this.camera.add(this.flash.target); this.flash.target.position.set(0, 0, -5);
    this.world = new THREE.Group(); this.scene.add(this.world);
    this.dyn = new THREE.Group(); this.scene.add(this.dyn);
    this.weather = new Weather(this); this.weather.apply('overcast');
    this.post = new Post(this.renderer, this.scene, this.camera, this.vmScene, this.vmCamera);
    import('./props.js').then(m => { this.buildProp = m.buildProp; this._setPropDetail = m.setPropDetail; m.setPropDetail(this._pd ?? 1); }).catch(() => { this.buildProp = null; });
    this.geoBox = new THREE.BoxGeometry(1, 1, 1);
    this.pending = new Set(); this.tmpM = new THREE.Matrix4(); this.zeroM = new THREE.Matrix4().makeScale(0, 0, 0);
    this.decals = []; this.decalIdx = 0; this.decalGroup = new THREE.Group(); this.scene.add(this.decalGroup);
    this.parts = null; this._initParticles(); this._initDebris();
    this.applySettings();
    window.addEventListener('resize', () => this.resize()); this.resize();
  }

  applySettings() {
    const q = this.settings.quality; this.q = q; this.dynScale = 1; this._pd = q === 'high' ? 2 : q === 'med' ? 1 : 0; this._setPropDetail && this._setPropDetail(this._pd); this._slow = 0; this._fast = 0;
    this.renderer.shadowMap.enabled = q !== 'low'; this.sun.castShadow = q !== 'low';
    const sz = q === 'high' ? 4096 : 2048; this.shadowExt = q === 'high' ? 42 : 48;
    if (this.sun.shadow.mapSize.x !== sz) { this.sun.shadow.mapSize.set(sz, sz); if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; } }
    const sc = this.sun.shadow.camera, e = this.shadowExt; sc.left = -e; sc.right = e; sc.top = e; sc.bottom = -e; sc.near = 1; sc.far = 300; sc.updateProjectionMatrix();
    this.farBase = this.farScale = q === 'low' ? 0.55 : q === 'med' ? 0.8 : 1; this.usePost = q !== 'low'; this.postQ = null; this.resize();
  }
  // Render-Auflösung: folgt der echten Bildschirmauflösung (devicePixelRatio) bis zu einer Obergrenze je Qualitätsstufe.
  // (Früher war „Mittel“ auf 1,0 gedeckelt und „Niedrig“ auf 0,75 – auf HiDPI-Bildschirmen wurde so mit halber Auflösung gerendert = verpixelt.)
  _pr() { const cap = this.q === 'low' ? 1 : this.q === 'med' ? 1.5 : 2; return Math.max(0.6, Math.min(devicePixelRatio || 1, cap) * this.dynScale); }
  resize() {
    const w = innerWidth, h = innerHeight, pr = this._pr(); this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.vmCamera.aspect = w / h; this.camera.updateProjectionMatrix(); this.vmCamera.updateProjectionMatrix();
    if (this.usePost) { if (this.postQ !== this.q) { this.post.build(this.q, w, h, pr); this.postQ = this.q; } else this.post.setSize(w, h, pr); }
  }
  // Adaptive Auflösung für stabile Bildrate
  // Dynamische Auflösung nur bei dauerhaft niedriger Bildrate (< 40 FPS über 2 s) und nie unter 75 % – vorher schon bei < 48 FPS bis auf 55 %,
  // wodurch das Bild schon bei kleinen Schwankungen sichtbar weich/verpixelt wurde. Zuerst sinkt die Sichtweite kleiner Objekte, dann die Auflösung.
  _adapt(dt) {
    if (dt > 1 / 40) { this._slow += dt; this._fast = 0; } else if (dt < 1 / 52) { this._fast += dt; this._slow = Math.max(0, this._slow - dt); } else { this._slow = Math.max(0, this._slow - dt * 0.5); this._fast = 0; }
    if (this._slow > 2 && this.farScale > 0.5) { this.farScale -= 0.1; this._slow = 0; }
    else if (this._slow > 2 && this.dynScale > 0.75) { this.dynScale = Math.max(0.75, this.dynScale - 0.1); this._slow = 0; this.resize(); }
    else if (this._fast > 4 && this.dynScale < 1) { this.dynScale = Math.min(1, this.dynScale + 0.1); this._fast = 0; this.resize(); }
    else if (this._fast > 8 && this.farScale < this.farBase) { this.farScale = Math.min(this.farBase, this.farScale + 0.1); this._fast = 0; }
  }

  mat(key) { return pbr(key); }

  // ------------------------------------------------------------ Welt aufbauen
  clearWorld() {
    if (this.gateGroup) { this.scene.remove(this.gateGroup); this.gateGroup = null; }
    for (const g of [this.world, this.dyn]) { while (g.children.length) { const c = g.children.pop(); c.traverse?.(o => { if (o.geometry && o.geometry !== this.geoBox) o.geometry.dispose(); }); } }
    this.inst = new Map(); this.doors = []; this.windows = []; this.plates = new Map(); this.barrs = new Map(); this.shields = new Map(); this.camMeshes = new Map();
  }

  buildWorld(world) {
    this.clearWorld(); this.W = world; this.pending.clear();
    const groups = new Map();
    const add = (key, b) => { let a = groups.get(key); if (!a) groups.set(key, a = []); a.push(b); };
    const bb = world.meta.bounds; this.propMeshes = []; const mer = this.mer = new Merger();
    for (const b of world.boxes) {
      if (b.mat === 'invis' || b.k === 'door' || b.k === 'glass' || b.hidden) continue;
      if (b.k === 'prop' && b.decor && !NOPROP.has(b.decor) && this.buildProp) {
        const o3 = this._mkProp(b.decor, b.ow ?? (b.x1 - b.x0), b.y1 - b.y0, b.od ?? (b.z1 - b.z0), b);
        if (o3) { o3.position.set((b.x0 + b.x1) / 2, b.y0, (b.z0 + b.z1) / 2); o3.rotation.y = (b.rot || 0) * Math.PI / 2; mer.addObject(o3, PROP_FAR[b.decor] || 100, true); continue; }
      }
      if (b.k === 'prop' && SPECIAL.has(b.decor)) { this._special(b); continue; }
      let key = b.mat; if (b.slab && key === 'concrete') key = 'concrete';
      add(key, b);
    }
    // Instanzen
    for (const [key, list] of groups) {
      const mesh = new THREE.InstancedMesh(this.geoBox, key === 'frame' ? this.mat('frame') : this.mat(key), list.length);
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
      const m = this.tmpM, col = new THREE.Color();
      list.forEach((b, i) => {
        m.makeScale(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0).setPosition((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);
        mesh.setMatrixAt(i, m); const v = 0.9 + Math.random() * 0.14; col.setRGB(v, v, v); mesh.setColorAt(i, col);
        if (b.id !== undefined) { b._im = mesh; b._ii = i; }
      });
      mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.world.add(mesh); this.inst.set(key, mesh);
    }
    this._openings(world, mer);
    this._ground(world, bb);
    this._decor(world, mer);
    this._surround(bb, mer);
    mer.flush(this.world, this.propMeshes);
    this._lamps(world);
    this.weather.apply(world.mapId, this.weatherOverride);
    this.syncAll();
  }

  _mkProp(kind, w, h, d, opts) { try { return this.buildProp(kind, w, h, d, opts); } catch (e) { console.warn('prop', kind, e); return null; } }

  _special(b) {
    const g = new THREE.Group(); const w = b.x1 - b.x0, d = b.z1 - b.z0, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    if (b.decor === 'car') {
      const body = new THREE.Mesh(this.geoBox, this.mat(b.mat)); body.scale.set(w, 0.7, d); body.position.y = 0.6; g.add(body);
      const cab = new THREE.Mesh(this.geoBox, this.mat(b.mat)); const along = b.along === 'x';
      cab.scale.set(along ? w * 0.5 : w * 0.9, 0.55, along ? d * 0.9 : d * 0.5); cab.position.set(0, 1.2, 0); g.add(cab);
      const glassM = new THREE.MeshStandardMaterial({ color: 0x223344, roughness: 0.05, metalness: 0.9 });
      const gl = new THREE.Mesh(this.geoBox, glassM); gl.scale.set(along ? w * 0.52 : w * 0.92, 0.38, along ? d * 0.92 : d * 0.52); gl.position.set(0, 1.22, 0); g.add(gl);
      const wm = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.8 });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.25, 14), wm); wh.rotation.z = along ? Math.PI / 2 : 0; wh.rotation.x = along ? 0 : Math.PI / 2; wh.position.set(along ? sx * w * 0.32 : sx * (w / 2 - 0.05), 0.34, along ? sz * (d / 2 - 0.05) : sz * d * 0.32); wh.rotation.set(along ? Math.PI / 2 : 0, 0, along ? 0 : Math.PI / 2); g.add(wh); }
    } else if (b.decor === 'tree') {
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 3.2, 8), this.mat('tree')); tr.position.y = 1.6; g.add(tr);
      const lm = new THREE.MeshStandardMaterial({ map: tex('hedge', 256), color: 0x6a9a50, roughness: 1 });
      for (let i = 0; i < 4; i++) { const s = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5 - i * 0.18, 1), lm); s.position.set((Math.random() - 0.5) * 0.8, 3.4 + i * 0.7, (Math.random() - 0.5) * 0.8); g.add(s); }
    }
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    g.position.set(cx, b.y0, cz); this.world.add(g);
  }

  _openings(world, mer) {
    const doorMat = pbr('wood_dark'), handleMat = pbr('chrome'), frameMat = pbr('painted_metal'), trimMat = pbr('plaster_grey'), sillMat = pbr('concrete');
    const gm = glassMat(0xa9c8d8, 0.16); const wins = world.openings.filter(o => o.t === 'window');
    this.glassInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), gm, Math.max(1, wins.length)); this.glassInst.frustumCulled = false; this.glassInst.renderOrder = 2;
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), SC = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
    const bx = (sx, sy, sz, x, y, z, rotY, ox, oz, mat, far = 120) => { const g = new THREE.BoxGeometry(sx, sy, sz); M.makeRotationY(rotY); const v = new THREE.Vector3(x, y, z).applyMatrix4(M); g.applyMatrix4(M.setPosition(v.x + ox, v.y, v.z + oz)); mer.addGeo(g, mat, far); };
    let wi = 0;
    for (const o of world.openings) {
      const rot = o.alongX ? 0 : Math.PI / 2, th = o.th + 0.04;
      if (o.t === 'window') {
        const gw = o.w - 0.04, gh = o.h1 - o.h0, cy = o.y + (o.h0 + o.h1) / 2, idx = wi++;
        const inst = this.glassInst; Q.setFromAxisAngle(Y, rot); V.set(o.x, cy, o.z); SC.set(gw, gh, 1); M.compose(V, Q, SC); inst.setMatrixAt(idx, M);
        const zero = new THREE.Matrix4().compose(V, Q, new THREE.Vector3(0, 0, 0)), full = M.clone();
        this.windows[o.id] = { set visible(v) { inst.setMatrixAt(idx, v ? full : zero); inst.instanceMatrix.needsUpdate = true; } };
        // Rahmen, Sprossen, Fensterbank
        const fw = 0.07, hh = gh / 2, ox = o.x, oz = o.z;
        bx(o.w, fw, th, 0, cy + hh, 0, rot, ox, oz, frameMat); bx(o.w, fw, th, 0, cy - hh, 0, rot, ox, oz, frameMat);
        bx(fw, gh, th, -o.w / 2 + fw / 2, cy, 0, rot, ox, oz, frameMat); bx(fw, gh, th, o.w / 2 - fw / 2, cy, 0, rot, ox, oz, frameMat);
        bx(o.w - fw, 0.035, 0.05, 0, cy, 0, rot, ox, oz, frameMat); if (o.w > 1.1) bx(0.035, gh - fw, 0.05, 0, cy, 0, rot, ox, oz, frameMat);
        bx(o.w + 0.16, 0.05, th + 0.16, 0, cy - hh - 0.04, 0, rot, ox, oz, sillMat);
      } else if (o.t === 'door') {
        const W = o.w - 0.04, hingeSide = o.hinge ? 1 : -1, hw = o.w / 2 - 0.02, ox = o.x, oz = o.z;
        // Zarge
        bx(0.06, 2.28, th + 0.02, -o.w / 2 - 0.0, o.y + 1.14, 0, rot, ox, oz, trimMat); bx(0.06, 2.28, th + 0.02, o.w / 2, o.y + 1.14, 0, rot, ox, oz, trimMat); bx(o.w + 0.12, 0.06, th + 0.02, 0, o.y + 2.25, 0, rot, ox, oz, trimMat);
        const pivot = new THREE.Group();
        pivot.position.set(o.alongX ? o.x + hingeSide * hw : o.x, o.y, o.alongX ? o.z : o.z + hingeSide * hw);
        const mesh = new THREE.Group(); mesh.position.set(-hingeSide * hw, 1.1, 0);
        const body = new THREE.Mesh(this._doorGeo(W, 2.2), doorMat); body.castShadow = body.receiveShadow = true; mesh.add(body);
        const hg = this._handleGeo(); for (const sz of [-1, 1]) { const h = new THREE.Mesh(hg, handleMat); h.position.set(-hingeSide * (W / 2 - 0.1), -0.05, sz * 0.045); h.scale.x = -hingeSide; if (sz < 0) h.rotation.y = Math.PI; h.castShadow = true; mesh.add(h); }
        const inner = new THREE.Group(); inner.add(mesh); pivot.add(inner);
        pivot.rotation.y = o.alongX ? 0 : -Math.PI / 2; this.world.add(pivot);
        this.doors[o.id] = { pivot, inner, ang: 0, target: 0, sign: (o.sw || 1) * hingeSide * (o.alongX ? -1 : 1), mesh, rec: o };
      }
    }
    this.world.add(this.glassInst);
  }
  _doorGeo(W, H) {
    const k = `${W.toFixed(2)}_${H}`; this._dg = this._dg || new Map(); if (this._dg.has(k)) return this._dg.get(k);
    const parts = []; const add = (sx, sy, sz, x, y, z) => { const g = new THREE.BoxGeometry(sx, sy, sz); g.translate(x, y, z); parts.push(g); };
    add(W, H, 0.04, 0, 0, 0);                                        // Türblatt
    for (const sz of [-1, 1]) {                                       // Füllungen (aufgesetzte Profile)
      const z = sz * 0.026; add(W * 0.72, 0.9, 0.012, 0, 0.5, z); add(W * 0.72, 0.62, 0.012, 0, -0.55, z);
      add(W * 0.72 + 0.04, 0.04, 0.016, 0, 0.5 + 0.47, z); add(W * 0.72 + 0.04, 0.04, 0.016, 0, 0.5 - 0.47, z); add(W * 0.72 + 0.04, 0.04, 0.016, 0, -0.55 + 0.33, z); add(W * 0.72 + 0.04, 0.04, 0.016, 0, -0.55 - 0.33, z);
      add(0.04, 0.98, 0.016, W * 0.36 + 0.02, 0.5, z); add(0.04, 0.98, 0.016, -W * 0.36 - 0.02, 0.5, z); add(0.04, 0.7, 0.016, W * 0.36 + 0.02, -0.55, z); add(0.04, 0.7, 0.016, -W * 0.36 - 0.02, -0.55, z);
    }
    const geo = mergeGeometries(parts.map(g => { g.deleteAttribute('uv'); return g; }), false); geo.computeBoundingSphere(); this._dg.set(k, geo); parts.forEach(g => g.dispose()); return geo;
  }
  _handleGeo() {
    if (this._hg) return this._hg; const parts = [];
    const rose = new THREE.CylinderGeometry(0.028, 0.028, 0.012, 14); rose.rotateX(Math.PI / 2); rose.translate(0, 0, 0.006); parts.push(rose);
    const neck = new THREE.CylinderGeometry(0.009, 0.009, 0.05, 8); neck.rotateX(Math.PI / 2); neck.translate(0, 0, 0.037); parts.push(neck);
    const lever = new THREE.CapsuleGeometry(0.0095, 0.115, 4, 8); lever.rotateZ(Math.PI / 2); lever.translate(0.05, 0, 0.062); parts.push(lever);
    parts.forEach(g => g.deleteAttribute('uv')); this._hg = mergeGeometries(parts, false); return this._hg;
  }

  _ground(world, bb) {
    const kind = world.def.ground || 'grass', W = bb.x1 - bb.x0 + 140, D = bb.z1 - bb.z0 + 140;
    const g = new THREE.Mesh(new THREE.PlaneGeometry(W, D), pbr(kind)); g.rotation.x = -Math.PI / 2; g.position.set((bb.x0 + bb.x1) / 2, -0.02, (bb.z0 + bb.z1) / 2); g.receiveShadow = true; this.world.add(g);
    let r = null; for (const b of world.boxes) if (b.mat === 'roof') r = b;
    if (r && !world.def.ground) {
      const pad = (mat, x0, z0, x1, z1, y) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), pbr(mat)); m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); m.receiveShadow = true; this.world.add(m); };
      pad('asphalt', r.x0 - 7, r.z0 - 7, r.x1 + 7, r.z1 + 7, 0.0); pad('paving', r.x0 + 0.3, r.z0 + 0.3, r.x1 - 0.3, r.z1 - 0.3, 0.006);
    }
  }

  _decor(world, mer) {
    for (const d of world.meta.decor) {
      if (d.t === 'floor') {
        const geo = new THREE.PlaneGeometry(d.x1 - d.x0, d.z1 - d.z0); geo.rotateX(-Math.PI / 2); geo.translate((d.x0 + d.x1) / 2, d.y, (d.z0 + d.z1) / 2);
        mer.addGeo(geo, pbr(d.mat), 140, false);
      } else if (d.t === 'prop' && this.buildProp) {
        const o3 = this._mkProp(d.kind, d.ow ?? d.w, d.h, d.od ?? d.d, d); if (!o3) continue;
        o3.position.set(d.x, d.y, d.z); o3.rotation.y = (d.rot || 0) * Math.PI / 2; mer.addObject(o3, ['cable', 'pipe', 'papers', 'books', 'mug', 'phone', 'keyboard', 'laptop', 'sign'].includes(d.kind) ? 28 : 45, d.d > 0.01 && !['sign', 'poster', 'picture'].includes(d.kind));
      }
    }
  }

  // Umgebung außerhalb der Karte: Randbebauung und Baumgruppen (keine Kollision, nur Kulisse)
  _surround(bb, mer) {
    const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    const cx = (bb.x0 + bb.x1) / 2, cz = (bb.z0 + bb.z1) / 2, hx = (bb.x1 - bb.x0) / 2, hz = (bb.z1 - bb.z0) / 2;
    // Randzone: dichte Baumreihen entlang der Außenseite der Begrenzung
    for (let i = 0; i < 180; i++) {
      const side = i % 4, t = rnd(), off = 5 + rnd() * 26; let x, z;
      if (side === 0) { x = bb.x0 + t * 2 * hx; z = bb.z0 - off; } else if (side === 1) { x = bb.x0 + t * 2 * hx; z = bb.z1 + off; } else if (side === 2) { x = bb.x0 - off; z = bb.z0 + t * 2 * hz; } else { x = bb.x1 + off; z = bb.z0 + t * 2 * hz; }
      const h = 6 + rnd() * 6, rr = 1.3 + rnd() * 0.9;
      const tr = new THREE.CylinderGeometry(0.2, 0.34, h * 0.55, 7); tr.translate(x, h * 0.27, z); mer.addGeo(tr, pbr('bark'), 400, false);
      for (let k = 0; k < 6; k++) {
        const r = rr * (0.55 + rnd() * 0.5); let l = mergeVertices(new THREE.IcosahedronGeometry(r, 2)); l.deleteAttribute('normal'); l.deleteAttribute('uv');
        const pa = l.attributes.position; for (let v = 0; v < pa.count; v++) { const f = 0.78 + rnd() * 0.44; pa.setXYZ(v, pa.getX(v) * f, pa.getY(v) * f * 0.85, pa.getZ(v) * f); }
        l.computeVertexNormals(); const a2 = rnd() * 6.28, rd = rnd() * rr * 0.9; l.translate(x + Math.cos(a2) * rd, h * 0.62 + rnd() * rr * 1.6, z + Math.sin(a2) * rd); mer.addGeo(l, pbr('foliage'), 400, false);
      }
    }
    // ferne Bebauung als dunstige Silhouette (weit hinter der Baumreihe)
    const R = Math.max(hx, hz) + 120, mats = [pbr('concrete_dark'), pbr('plaster_grey'), pbr('brick')];
    for (let i = 0; i < 28; i++) {
      const a = i / 28 * Math.PI * 2 + rnd() * 0.15, r = R + rnd() * 40, w = 18 + rnd() * 24, h = 12 + rnd() * 26, d = 16 + rnd() * 16;
      const g = new THREE.BoxGeometry(w, h, d); g.rotateY(a); g.translate(Math.cos(a) * r + cx, h / 2 - 0.5, Math.sin(a) * r + cz); mer.addGeo(g, mats[i % 3], 600, false);
    }
  }

  _lamps(world) {
    this.lamps = world.meta.lights; this.lampSel = [];
    if (world.meta.decor.some(d => d.kind === 'fixture')) return; // Leuchten kommen als detaillierte Props
    const em = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0d0, emissiveIntensity: 1.5 });
    const inst = new THREE.InstancedMesh(this.geoBox, em, Math.max(1, this.lamps.length));
    const m = new THREE.Matrix4(); this.lamps.forEach((l, i) => { m.makeScale(0.9, 0.06, 0.3).setPosition(l.x, l.y + 0.25, l.z); inst.setMatrixAt(i, m); });
    inst.frustumCulled = false; this.world.add(inst);
  }

  // ------------------------------------------------------------ Zustand
  syncAll() {
    const W = this.W;
    for (const b of W.boxes) if (b._im) this._setBox(b, b.solid);
    for (const [, m] of this.inst) { m.instanceMatrix.needsUpdate = true; }
    for (const o of W.openings) {
      if (o.t === 'door') { const d = this.doors[o.id]; d.target = o.open ? 1 : 0; d.ang = d.target; this._doorApply(d); d.mesh.visible = !o.destroyed; }
      if (o.t === 'window') { const w = this.windows[o.id]; w.visible = !o.broken; }
    }
    this.clearDynamic(); this._gates(false);
    for (const u of W.units) if (u.rf) this._plate(u);
    for (const b of W.dyn.values()) { if (b.k === 'barr') this._barr(b); if (b.k === 'shield') this._shield(b); }
  }
  // Absperrungen der Gebäudeeingänge (Vorbereitungsphase). Die Kollision kommt aus World ('gt'); hier nur die Darstellung.
  _gates(on) {
    const W = this.W; if (!W || !W.meta.gates) return;
    if (!this.gateGroup) {
      this.gateGroup = new THREE.Group(); this.gateGroup.visible = false; this.scene.add(this.gateGroup);
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256; const c = cv.getContext('2d');
      c.fillStyle = '#15191f'; c.fillRect(0, 0, 256, 256);
      c.save(); c.beginPath(); c.rect(0, 0, 256, 256); c.clip(); c.fillStyle = '#ff9b2e';
      for (let i = -256; i < 512; i += 48) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i + 24, 0); c.lineTo(i + 24 - 256, 256); c.lineTo(i - 256, 256); c.closePath(); c.fill(); }
      c.restore(); c.fillStyle = '#15191f'; c.fillRect(0, 84, 256, 88); c.fillStyle = '#ff9b2e'; c.font = '800 38px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('GESPERRT', 128, 128);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const panel = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0.35 }), steel = this.mat('steel');
      for (const g of W.meta.gates) {
        const o = new THREE.Group(); const hh = 2.3;
        const m = new THREE.Mesh(this.geoBox, panel); m.scale.set(g.w, hh, 0.07); m.position.y = hh / 2; m.castShadow = m.receiveShadow = true; o.add(m);
        for (const sx of [-1, 1]) { const f = new THREE.Mesh(this.geoBox, steel); f.scale.set(0.09, hh + 0.06, 0.12); f.position.set(sx * (g.w / 2 + 0.02), hh / 2, 0); o.add(f); }
        const t = new THREE.Mesh(this.geoBox, steel); t.scale.set(g.w + 0.2, 0.09, 0.12); t.position.y = hh; o.add(t);
        o.position.set(g.x + g.ox * 0.2, g.y, g.z + g.oz * 0.2); if (!g.alongX) o.rotation.y = Math.PI / 2;
        this.gateGroup.add(o);
      }
    }
    this.gateGroup.visible = !!on;
  }
  clearDynamic() {
    for (const m of this.plates.values()) this.dyn.remove(m); this.plates.clear();
    for (const m of this.barrs.values()) this.dyn.remove(m); this.barrs.clear();
    for (const m of this.shields.values()) this.dyn.remove(m); this.shields.clear();
  }
  _setBox(b, visible) {
    if (!b._im) return; this.tmpM.makeScale(visible ? b.x1 - b.x0 : 0, visible ? b.y1 - b.y0 : 0, visible ? b.z1 - b.z0 : 0).setPosition((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);
    b._im.setMatrixAt(b._ii, this.tmpM); b._im.instanceMatrix.needsUpdate = true;
  }
  _doorApply(d) { d.inner.rotation.y = d.sign * d.ang * 1.75; }
  _plate(u) {
    if (this.plates.has(u.id)) return;
    const m = new THREE.Mesh(this.geoBox, this.mat('steel')); const t = u.th + 0.07;
    m.scale.set(u.alongX ? u.len : t, 3.0, u.alongX ? t : u.len); m.position.set(u.wx, u.y0 + 1.5, u.wz); m.castShadow = m.receiveShadow = true; this.dyn.add(m); this.plates.set(u.id, m);
  }
  _barr(b) {
    if (this.barrs.has(b.id)) return; const g = new THREE.Group(); const o = this.W.openings[b.opening]; const X = o.alongX; const w = X ? b.x1 - b.x0 : b.z1 - b.z0, h = b.y1 - b.y0;
    const n = Math.max(3, Math.round(h / 0.32));
    for (let i = 0; i < n; i++) { const p = new THREE.Mesh(this.geoBox, this.mat('wood')); p.scale.set(w * (0.95 + Math.random() * 0.08), 0.2, 0.09); p.position.set((Math.random() - 0.5) * 0.06, -h / 2 + (i + 0.5) * h / n, (i % 2 ? 0.07 : -0.07)); p.rotation.z = (Math.random() - 0.5) * 0.06; p.castShadow = true; g.add(p); }
    g.position.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2); if (!X) g.rotation.y = Math.PI / 2; this.dyn.add(g); this.barrs.set(b.id, g);
  }
  _shield(b) {
    if (this.shields.has(b.id)) return; const g = new THREE.Group(); const sx = b.x1 - b.x0, sz = b.z1 - b.z0, sy = b.y1 - b.y0;
    const frame = new THREE.Mesh(this.geoBox, this.mat('frame')); frame.scale.set(sx, sy, sz); g.add(frame);
    const glass = new THREE.Mesh(this.geoBox, new THREE.MeshStandardMaterial({ color: 0x5aa0d0, transparent: true, opacity: 0.5, roughness: 0.1, metalness: 0.5 })); glass.scale.set(sx > sz ? sx * 0.9 : sx * 1.05, sy * 0.85, sx > sz ? sz * 1.05 : sz * 0.9); g.add(glass);
    g.position.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2); g.traverse(o => { o.castShadow = true; }); this.dyn.add(g); this.shields.set(b.id, g);
  }

  // Welt-Ereignis visualisieren (World.apply wurde bereits aufgerufen)
  onWorldEvent(ev, fx) {
    const W = this.W;
    switch (ev.e) {
      case 'pd': { const b = W.boxes[ev.id]; if (!b) break; this._setBox(b, false); const u = W.units[b.unit]; if (u && this.plates.has(u.id)) { this.dyn.remove(this.plates.get(u.id)); this.plates.delete(u.id); } fx && fx.debris((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2, b.mat === 'brick' ? 0x8a4a3a : 0xcfc8b8, 7); break; }
      case 'gt': this._gates(ev.on); break;
      case 'gl': { const b = W.boxes[ev.id]; const w = this.windows[b.opening]; if (w) { w.visible = false; fx && fx.glass((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2); } break; }
      case 'dr': { const d = this.doors[ev.id]; if (d) d.target = ev.open ? 1 : 0; break; }
      case 'dd': { const d = this.doors[ev.id]; if (d) { d.mesh.visible = false; fx && fx.debris(d.rec.x, d.rec.y + 1.1, d.rec.z, 0x8a6238, 12); } break; }
      case 'rf': this._plate(W.units[ev.id]); break;
      case 'bar': this._barr(W.getBox(ev.id)); break;
      case 'barx': { const g = this.barrs.get(ev.id); if (g) { fx && fx.debris(g.position.x, g.position.y, g.position.z, 0x7a5532, 10); this.dyn.remove(g); this.barrs.delete(ev.id); } break; }
      case 'shd': this._shield(W.getBox(ev.id)); break;
      case 'shx': { const g = this.shields.get(ev.id); if (g) { fx && fx.debris(g.position.x, g.position.y, g.position.z, 0x5aa0d0, 8); this.dyn.remove(g); this.shields.delete(ev.id); } break; }
    }
  }

  updateDoors(dt) { for (const d of this.doors) { if (!d) continue; if (d.ang !== d.target) { const s = 4 * dt; d.ang = Math.abs(d.target - d.ang) < s ? d.target : d.ang + Math.sign(d.target - d.ang) * s; this._doorApply(d); } } }

  // Lampen: die nächsten (gleiche Etage bevorzugt) Lichter bekommen echte Punktlichter
  updateLamps(pos) {
    if (!this.lamps) return;
    if (this.frame % 6 === 0) {
      const sel = [];
      for (const l of this.lamps) { const dy = Math.abs(l.y - pos.y), d = (l.x - pos.x) ** 2 + (l.z - pos.z) ** 2 + (dy > 2.2 ? dy * dy * 9 : dy * dy); if (d < 900) sel.push({ l, d }); }
      sel.sort((a, b) => a.d - b.d); this.lampSel = sel.slice(0, this.lampPool.length);
    }
    this.lampPool.forEach((pl, i) => { const o = this.lampSel[i]; if (o) { const k = this.lampK?.[i] ?? 0; pl.position.set(o.l.x, o.l.y - 0.4, o.l.z); pl.color.set(o.l.color ?? 0xffe6c0); pl.intensity = (o.l.int ?? 1) * 15 * Math.min(1, 1.2 - o.d / 900); pl.distance = o.l.r + 4; pl.decay = 1.7; } else pl.intensity = 0; });
  }

  // ------------------------------------------------------------ Decals & Partikel
  decal(x, y, z, n, mat) {
    if (!this._decalGeo) { this._decalGeo = new THREE.PlaneGeometry(0.14, 0.14); this._decalMat = new THREE.MeshBasicMaterial({ map: tex('hole', 64), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }); }
    let m = this.decals[this.decalIdx]; if (!m) { m = new THREE.Mesh(this._decalGeo, this._decalMat); this.decalGroup.add(m); this.decals[this.decalIdx] = m; }
    this.decalIdx = (this.decalIdx + 1) % 160;
    m.position.set(x + n[0] * 0.012, y + n[1] * 0.012, z + n[2] * 0.012); m.lookAt(x + n[0], y + n[1], z + n[2]); m.rotateZ(Math.random() * 6.28); m.scale.setScalar(0.7 + Math.random() * 0.7); m.visible = true;
  }

  _initParticles() {
    const N = 3000; this.pN = N;
    const geo = new THREE.BufferGeometry();
    this.pPos = new Float32Array(N * 3); this.pCol = new Float32Array(N * 4); this.pSize = new Float32Array(N); this.pRot = new Float32Array(N);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(this.pCol, 4)); geo.setAttribute('size', new THREE.BufferAttribute(this.pSize, 1)); geo.setAttribute('rot', new THREE.BufferAttribute(this.pRot, 1));
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: { scale: { value: 600 }, map: { value: tex('soft', 64) }, smoke: { value: tex('smoke', 128) }, amb: { value: 1 } },
      vertexShader: 'attribute vec4 color; attribute float size; attribute float rot; varying vec4 vC; varying float vR; varying float vK; uniform float scale; void main(){ vC=color; vR=abs(rot); vK = rot < 0. ? 1. : 0.; vec4 mv = modelViewMatrix*vec4(position,1.0); gl_PointSize = size*scale/(-mv.z); gl_Position = projectionMatrix*mv; }',
      fragmentShader: `varying vec4 vC; varying float vR; varying float vK; uniform sampler2D map, smoke; uniform float amb;
        void main(){ vec2 q = gl_PointCoord - 0.5; float cs = cos(vR), sn = sin(vR); vec2 uv = vec2(cs*q.x - sn*q.y, sn*q.x + cs*q.y) + 0.5;
          float a = vK > 0.5 ? texture2D(smoke, uv).a : texture2D(map, gl_PointCoord).a; float lit = vK > 0.5 ? (0.55 + 0.45*(1.0 - q.y*1.2)) * amb : 1.0;
          gl_FragColor = vec4(vC.rgb * lit, vC.a*a); if (gl_FragColor.a < 0.01) discard; }` });
    this.parts = new THREE.Points(geo, mat); this.parts.frustumCulled = false; this.parts.renderOrder = 5; this.scene.add(this.parts);
    this.P = []; for (let i = 0; i < N; i++) this.P.push({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1, a: 1, s: 1, grow: 0, grav: 0, drag: 0, rot: 0, rv: 0, k: 0 }); this.pi = 0;
  }
  puff(x, y, z, o) {
    const p = this.P[this.pi]; this.pi = (this.pi + 1) % this.pN;
    p.life = p.max = o.life || 1; p.x = x; p.y = y; p.z = z; p.vx = o.vx || 0; p.vy = o.vy || 0; p.vz = o.vz || 0; p.r = o.r ?? 1; p.g = o.g ?? 1; p.b = o.b ?? 1; p.a = o.a ?? 1; p.s = o.s || 0.3; p.grow = o.grow || 0; p.grav = o.grav || 0; p.drag = o.drag || 0;
    p.k = o.k ?? ((o.s || 0.3) >= 0.35 && !o.grav ? 1 : 0); p.rot = Math.random() * 6.28; p.rv = (Math.random() - 0.5) * 0.8;
  }
  updateParticles(dt) {
    const P = this.P, pos = this.pPos, col = this.pCol, siz = this.pSize;
    for (let i = 0; i < this.pN; i++) {
      const p = P[i];
      if (p.life <= 0) { siz[i] = 0; col[i * 4 + 3] = 0; continue; }
      p.life -= dt; p.vy -= p.grav * dt; const dr = Math.max(0, 1 - p.drag * dt); p.vx *= dr; p.vy *= dr; p.vz *= dr;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const k = Math.max(0, p.life / p.max);
      p.rot += p.rv * dt; this.pRot[i] = p.k ? -(Math.abs(p.rot) + 0.001) : Math.abs(p.rot); pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; col[i * 4] = p.r; col[i * 4 + 1] = p.g; col[i * 4 + 2] = p.b; col[i * 4 + 3] = p.a * Math.min(1, k * 2.5); siz[i] = p.s + p.grow * (1 - k);
    }
    const g = this.parts.geometry; g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = g.attributes.size.needsUpdate = g.attributes.rot.needsUpdate = true;
    this.parts.material.uniforms.scale.value = innerHeight * 0.9;
    // Trümmer
    for (const d of this.D) {
      if (d.life <= 0) continue; d.life -= dt; d.vy -= 14 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      if (d.y < d.s / 2) { d.y = d.s / 2; d.vy *= -0.3; d.vx *= 0.6; d.vz *= 0.6; }
      d.rx += d.wx * dt; d.ry += d.wy * dt; d.i === 0 || 0;
    }
    this._debrisUpdate();
  }
  _initDebris() {
    this.DN = 400; this.D = []; for (let i = 0; i < this.DN; i++) this.D.push({ life: 0, x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, wx: 0, wy: 0, s: 0.1, i });
    this.debrisMesh = new THREE.InstancedMesh(this.geoBox, new THREE.MeshStandardMaterial({ roughness: 0.9 }), this.DN); this.debrisMesh.frustumCulled = false; this.debrisMesh.castShadow = true;
    const c = new THREE.Color(); for (let i = 0; i < this.DN; i++) this.debrisMesh.setColorAt(i, c.set(0xffffff)); this.scene.add(this.debrisMesh); this.di = 0; this._dm = new THREE.Matrix4(); this._dq = new THREE.Quaternion(); this._de = new THREE.Euler(); this._ds = new THREE.Vector3(); this._dp = new THREE.Vector3();
  }
  _debrisUpdate() {
    for (let i = 0; i < this.DN; i++) { const d = this.D[i]; if (d.life <= 0) { this._dm.makeScale(0, 0, 0); } else { this._de.set(d.rx, d.ry, 0); this._dq.setFromEuler(this._de); const s = d.s * Math.min(1, d.life * 2); this._ds.set(s, s * 0.6, s); this._dp.set(d.x, d.y, d.z); this._dm.compose(this._dp, this._dq, this._ds); } this.debrisMesh.setMatrixAt(i, this._dm); }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
  }
  debris(x, y, z, color, n = 6, spd = 3) {
    const c = new THREE.Color(color);
    for (let k = 0; k < n; k++) {
      const d = this.D[this.di]; this.di = (this.di + 1) % this.DN;
      d.life = 2 + Math.random() * 1.5; d.x = x + (Math.random() - 0.5) * 0.4; d.y = y + (Math.random() - 0.5) * 0.4; d.z = z + (Math.random() - 0.5) * 0.4;
      d.vx = (Math.random() - 0.5) * spd; d.vy = Math.random() * spd; d.vz = (Math.random() - 0.5) * spd; d.s = 0.07 + Math.random() * 0.14; d.wx = (Math.random() - 0.5) * 12; d.wy = (Math.random() - 0.5) * 12;
      this.debrisMesh.setColorAt(this.D.indexOf(d), c);
    }
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
    for (let k = 0; k < 4; k++) this.puff(x, y, z, { vx: (Math.random() - 0.5), vy: Math.random() * 0.6, vz: (Math.random() - 0.5), life: 1.4, r: 0.8, g: 0.78, b: 0.72, a: 0.5, s: 0.5, grow: 1.4, drag: 1.5 });
  }
  glass(x, y, z) {
    for (let k = 0; k < 14; k++) this.puff(x + (Math.random() - 0.5) * 0.8, y + (Math.random() - 0.5) * 0.8, z, { vx: (Math.random() - 0.5) * 3, vy: Math.random() * 2, vz: (Math.random() - 0.5) * 3, life: 0.9, r: 0.8, g: 0.95, b: 1, a: 0.9, s: 0.07, grav: 9 });
  }
  impact(x, y, z, n, mat) {
    const col = { flesh: [0.6, 0.02, 0.02], metal: [1, 0.8, 0.4], steel: [1, 0.85, 0.5], wood: [0.5, 0.35, 0.2], brick: [0.6, 0.4, 0.35], concrete: [0.7, 0.7, 0.68], plaster: [0.85, 0.82, 0.74] }[mat] || [0.75, 0.72, 0.65];
    const sp = mat === 'metal' || mat === 'steel';
    for (let k = 0; k < (mat === 'flesh' ? 6 : 5); k++) this.puff(x, y, z, { vx: n[0] * 1.5 + (Math.random() - 0.5) * 2, vy: n[1] * 1.5 + Math.random() * 1.5, vz: n[2] * 1.5 + (Math.random() - 0.5) * 2, life: sp ? 0.25 : 0.7, r: col[0], g: col[1], b: col[2], a: sp ? 1 : 0.6, s: sp ? 0.05 : 0.18, grow: sp ? 0 : 0.5, grav: sp ? 8 : 1, drag: 2 });
  }
  explosion(x, y, z, r, kind) {
    const flash = kind === 'flash', emp = kind === 'emp';
    const n = emp ? 30 : 36;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, b = Math.random() * 3.14 - 1.57, s = (1 + Math.random() * 3) * r * 0.5;
      this.puff(x, y, z, { vx: Math.cos(a) * Math.cos(b) * s, vy: Math.sin(b) * s + 1, vz: Math.sin(a) * Math.cos(b) * s, life: flash ? 0.5 : 1.4 + Math.random(), r: emp ? 0.4 : flash ? 1 : 0.9, g: emp ? 0.7 : flash ? 1 : 0.55, b: emp ? 1 : flash ? 1 : 0.25, a: 0.9, s: 0.6, grow: flash ? 2 : 2.5, drag: 2.2 });
    }
    if (!flash && !emp) for (let i = 0; i < 24; i++) this.puff(x + (Math.random() - 0.5), y, z + (Math.random() - 0.5), { vx: (Math.random() - 0.5) * 2, vy: 0.5 + Math.random() * 1.5, vz: (Math.random() - 0.5) * 2, life: 2.5 + Math.random() * 1.5, r: 0.25, g: 0.24, b: 0.23, a: 0.65, s: 0.9, grow: 3, drag: 0.8 });
    this.boomLight = { t: 0.25, x, y, z, color: emp ? 0x6aa0ff : flash ? 0xffffff : 0xffa040, i: flash ? 300 : 160 };
  }
  smokePuff(x, y, z, r) { for (let i = 0; i < 3; i++) this.puff(x + (Math.random() - 0.5) * r, y + Math.random() * 2, z + (Math.random() - 0.5) * r, { vx: (Math.random() - 0.5) * 0.5, vy: 0.2 + Math.random() * 0.3, vz: (Math.random() - 0.5) * 0.5, life: 3.5, r: 0.8, g: 0.82, b: 0.85, a: 0.55, s: 1.6, grow: 2.2, drag: 0.4 }); }

  // Sonnenschatten folgt dem Spieler (hohe Auflösung nahe der Kamera), texelgenau gerastert
  _followSun(pos) {
    const sd = this.weather.sunDir, e = this.shadowExt, tex = (2 * e) / this.sun.shadow.mapSize.x;
    const r = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), sd).normalize(), u = new THREE.Vector3().crossVectors(sd, r).normalize();
    const pr = Math.round(pos.dot(r) / tex) * tex, pu = Math.round(pos.dot(u) / tex) * tex, pd = pos.dot(sd);
    const t = r.multiplyScalar(pr).add(u.multiplyScalar(pu)).add(sd.clone().multiplyScalar(pd));
    this.sun.target.position.copy(t); this.sun.position.copy(t).addScaledVector(sd, 140); this.sun.target.updateMatrixWorld();
  }

  render(dt) {
    this.frame++; this._adapt(dt); this.renderer.shadowMap.needsUpdate = (this.frame & 1) === 0 || this._shadowDirty;
    const cp = this.camera.position;
    this.weather.update(dt, cp, this.W);
    this._followSun(cp);
    if (this.frame % 4 === 0) for (const m of this.propMeshes) { const c = m.geometry.boundingSphere; const dx = c.center.x - cp.x, dz = c.center.z - cp.z, r = m.userData.far * this.farScale + c.radius; m.visible = dx * dx + dz * dz < r * r; }
    this.updateParticles(dt);
    if (this.boomLight) { const b = this.boomLight; b.t -= dt; if (!this.bl) { this.bl = new THREE.PointLight(0xffa040, 0, 25, 2); this.scene.add(this.bl); } this.bl.position.set(b.x, b.y + 0.5, b.z); this.bl.color.set(b.color); this.bl.intensity = Math.max(0, b.t / 0.25) * b.i; if (b.t <= 0) this.boomLight = null; }
    if (this.usePost && this.post.composer) { this.post.setVm(!!this.vmVisible); this.post.update(this, dt); this.post.render(dt); return; }
    this.renderer.clear(); this.renderer.render(this.scene, this.camera);
    if (this.vmVisible) { this.renderer.clearDepth(); this.renderer.render(this.vmScene, this.vmCamera); }
  }
}
export { FLOOR_H };
