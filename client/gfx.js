// FRACTURE POINT – Renderer: Szene, Welt, Licht, Partikel, Decals
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { tex, bump } from './textures.js';
import { FLOOR_H } from '../shared/world.js';

const MATS = {
  plaster: { tex: 'plaster', color: 0xffffff, rough: 0.92, uv: 1.0, bump: 0.5 },
  brick: { tex: 'brick', color: 0xffffff, rough: 0.9, uv: 1.0, bump: 1.4 },
  concrete: { tex: 'concrete', color: 0xffffff, rough: 0.95, uv: 0.5, bump: 0.8 },
  roof: { tex: 'roof', color: 0xffffff, rough: 0.9, uv: 0.5, bump: 0.5 },
  wood: { tex: 'wood', color: 0xffffff, rough: 0.7, uv: 1.0, bump: 0.5 },
  crate: { tex: 'crate', color: 0xffffff, rough: 0.85, uv: 1.0, bump: 0.8 },
  metal: { tex: 'metal', color: 0xffffff, rough: 0.5, metal: 0.7, uv: 0.8, bump: 0.4 },
  steel: { tex: 'steel', color: 0xffffff, rough: 0.35, metal: 0.9, uv: 0.5, bump: 0.8 },
  fabric: { tex: 'fabric', color: 0xffffff, rough: 1, uv: 1.5, bump: 0.3 },
  lab: { tex: 'lab', color: 0xffffff, rough: 0.35, metal: 0.1, uv: 1.0, bump: 0.2 },
  server: { tex: 'server', color: 0xffffff, rough: 0.4, metal: 0.6, uv: 1.0, bump: 0.1 },
  hedge: { tex: 'hedge', color: 0xffffff, rough: 1, uv: 1.0, bump: 1.0 },
  cont1: { tex: 'container', color: 0xffffff, rough: 0.6, metal: 0.5, uv: 0.5, bump: 0.8 },
  cont2: { tex: 'container', color: 0x4a78b8, rough: 0.6, metal: 0.5, uv: 0.5, bump: 0.8 },
  cont3: { tex: 'container', color: 0x4f8f5a, rough: 0.6, metal: 0.5, uv: 0.5, bump: 0.8 },
  forklift: { tex: 'metal', color: 0xe0a020, rough: 0.5, metal: 0.4, uv: 1, bump: 0.2 },
  frame: { tex: 'metal', color: 0x2c3036, rough: 0.5, metal: 0.6, uv: 1, bump: 0.1 },
  tree: { tex: 'wood', color: 0x5a4030, rough: 1, uv: 1, bump: 0.3 },
  car: { tex: 'metal', color: 0x8c2a2a, rough: 0.25, metal: 0.8, uv: 1, bump: 0.05 },
  car2: { tex: 'metal', color: 0x2d4e7a, rough: 0.25, metal: 0.8, uv: 1, bump: 0.05 },
  van: { tex: 'metal', color: 0xe8e8e8, rough: 0.3, metal: 0.6, uv: 1, bump: 0.05 },
};
const SPECIAL = new Set(['car', 'tree']);

// Triplanare Welt-UVs für instanzierte Boxen
function patchTriplanar(mat, scale) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uvScale = { value: scale };
    sh.vertexShader = sh.vertexShader.replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>\nuniform float uvScale;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
      {
        mat4 mI = mat4(1.0);
        #ifdef USE_INSTANCING
          mI = instanceMatrix;
        #endif
        vec4 wp4 = modelMatrix * mI * vec4(position, 1.0);
        vec3 an = abs(normalize(mat3(modelMatrix) * mat3(mI) * normal));
        vec2 tuv = an.y > 0.5 ? wp4.xz : (an.x > 0.5 ? wp4.zy : wp4.xy);
        tuv *= uvScale;
        #ifdef USE_MAP
          vMapUv = tuv;
        #endif
        #ifdef USE_BUMPMAP
          vBumpMapUv = tuv;
        #endif
      }`);
  };
  mat.customProgramCacheKey = () => 'tri' + scale;
}

export class Gfx {
  constructor(canvas, settings) {
    this.canvas = canvas; this.settings = settings;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace; this.renderer.autoClear = false;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.Fog(0x9fb4c8, 60, 190);
    this.camera = new THREE.PerspectiveCamera(80, 1, 0.05, 400);
    this.vmScene = new THREE.Scene(); this.vmCamera = new THREE.PerspectiveCamera(55, 1, 0.01, 10);
    this.scene.add(this.camera);
    this.aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    // Umgebung (PBR-Reflexe)
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.env = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
    this.scene.environment = this.env; this.scene.environmentIntensity = 0.32;
    this.vmScene.environment = this.env; this.vmScene.environmentIntensity = 0.6;
    // Licht
    this.hemi = new THREE.HemisphereLight(0xcfe3ff, 0x5a5448, 0.55); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff0d8, 3.0); this.sun.position.set(-40, 60, 25); this.scene.add(this.sun, this.sun.target);
    this.sun.castShadow = true; this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.04;
    this.vmHemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.1); this.vmScene.add(this.vmHemi);
    this.vmSun = new THREE.DirectionalLight(0xffffff, 2.2); this.vmSun.position.set(1, 2, 1.5); this.vmScene.add(this.vmSun);
    this.vmScene.add(this.vmCamera);
    this.lampPool = []; for (let i = 0; i < 6; i++) { const l = new THREE.PointLight(0xffe6c0, 0, 14, 1.6); this.scene.add(l); this.lampPool.push(l); }
    this.muzzleLight = new THREE.PointLight(0xffc070, 0, 9, 2); this.scene.add(this.muzzleLight);
    this.flash = new THREE.SpotLight(0xfff4e0, 0, 28, 0.5, 0.6, 1.2); this.flash.visible = false; this.camera.add(this.flash); this.camera.add(this.flash.target); this.flash.target.position.set(0, 0, -5);
    this.world = new THREE.Group(); this.scene.add(this.world);
    this.dyn = new THREE.Group(); this.scene.add(this.dyn);
    this._sky();
    this.matCache = new Map(); this.geoBox = new THREE.BoxGeometry(1, 1, 1);
    this.pending = new Set(); this.tmpM = new THREE.Matrix4(); this.zeroM = new THREE.Matrix4().makeScale(0, 0, 0);
    this.decals = []; this.decalIdx = 0; this.decalGroup = new THREE.Group(); this.scene.add(this.decalGroup);
    this.parts = null; this._initParticles(); this._initDebris();
    this.applySettings();
    window.addEventListener('resize', () => this.resize()); this.resize();
  }

  applySettings() {
    const s = this.settings, q = s.quality;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, q === 'low' ? 0.75 : q === 'med' ? 1 : 1.5));
    this.renderer.shadowMap.enabled = q !== 'low'; this.sun.castShadow = q !== 'low';
    const sz = q === 'high' ? 4096 : 2048; if (this.sun.shadow.mapSize.x !== sz) { this.sun.shadow.mapSize.set(sz, sz); if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; } }
    this.resize();
  }
  resize() { const w = innerWidth, h = innerHeight; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.vmCamera.aspect = w / h; this.camera.updateProjectionMatrix(); this.vmCamera.updateProjectionMatrix(); }

  _sky() {
    const geo = new THREE.SphereGeometry(300, 24, 16);
    const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { sunDir: { value: this.sun.position.clone().normalize() } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP; uniform vec3 sunDir; void main(){ vec3 d = normalize(vP); float h = clamp(d.y*1.2+0.1,0.,1.);
        vec3 hor = vec3(0.72,0.80,0.88), top = vec3(0.22,0.40,0.70); vec3 c = mix(hor, top, pow(h,0.6));
        float s = max(dot(d, sunDir),0.); c += vec3(1.0,0.85,0.6)*pow(s,300.)*3.0 + vec3(1.0,0.8,0.55)*pow(s,8.)*0.18;
        if (d.y<0.) c = mix(hor, vec3(0.35,0.4,0.35), clamp(-d.y*3.,0.,1.));
        gl_FragColor = vec4(c,1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>
      }` });
    this.sky = new THREE.Mesh(geo, mat); this.sky.renderOrder = -10; this.sky.frustumCulled = false; this.scene.add(this.sky);
  }

  mat(key) {
    if (this.matCache.has(key)) return this.matCache.get(key);
    const d = MATS[key] || MATS.concrete;
    const m = new THREE.MeshStandardMaterial({ map: tex(d.tex, 256, this.aniso), bumpMap: bump(d.tex, 256), bumpScale: d.bump || 0.3, color: d.color, roughness: d.rough, metalness: d.metal || 0 });
    patchTriplanar(m, d.uv); this.matCache.set(key, m); return m;
  }

  // ------------------------------------------------------------ Welt aufbauen
  clearWorld() {
    for (const g of [this.world, this.dyn]) { while (g.children.length) { const c = g.children.pop(); c.traverse?.(o => { if (o.geometry && o.geometry !== this.geoBox) o.geometry.dispose(); }); } }
    this.inst = new Map(); this.doors = []; this.windows = []; this.plates = new Map(); this.barrs = new Map(); this.shields = new Map(); this.camMeshes = new Map();
  }

  buildWorld(world) {
    this.clearWorld(); this.W = world; this.pending.clear();
    const groups = new Map();
    const add = (key, b) => { let a = groups.get(key); if (!a) groups.set(key, a = []); a.push(b); };
    const bb = world.meta.bounds;
    for (const b of world.boxes) {
      if (b.mat === 'invis' || b.k === 'door' || b.k === 'glass') continue;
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
    // Rahmen-Boxen als Kinder (Fenster/Türen)
    this._openings(world);
    this._ground(world, bb);
    this._decor(world);
    this._lamps(world);
    // Sonne auf Kartengröße
    const cx = (bb.x0 + bb.x1) / 2, cz = (bb.z0 + bb.z1) / 2, ext = Math.max(bb.x1 - bb.x0, bb.z1 - bb.z0) * 0.62;
    this.sun.position.set(cx - 38, 62, cz + 24); this.sun.target.position.set(cx, 0, cz);
    const sc = this.sun.shadow.camera; sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 5; sc.far = 190; sc.updateProjectionMatrix();
    this.sky.material.uniforms.sunDir.value.copy(this.sun.position).sub(this.sun.target.position).normalize();
    this.syncAll();
  }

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

  _openings(world) {
    const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xbfe0ee, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.22, envMapIntensity: 2.0, side: THREE.DoubleSide, depthWrite: false });
    const doorMat = new THREE.MeshStandardMaterial({ map: tex('wood', 256, this.aniso), bumpMap: bump('wood'), bumpScale: 0.6, color: 0xb08a5c, roughness: 0.6 });
    const handleMat = new THREE.MeshStandardMaterial({ color: 0xcfcfcf, roughness: 0.2, metalness: 1 });
    for (const o of world.openings) {
      if (o.t === 'window') {
        const g = new THREE.Mesh(new THREE.PlaneGeometry(o.w - 0.04, o.h1 - o.h0), glassMat);
        g.position.set(o.x, o.y + (o.h0 + o.h1) / 2, o.z); if (!o.alongX) g.rotation.y = Math.PI / 2; this.world.add(g); this.windows[o.id] = g;
        // Rahmen (4 Leisten)
        const fm = this.mat('frame');
        const parts = [[0, (o.h1 - o.h0) / 2, o.w, 0.06], [0, -(o.h1 - o.h0) / 2, o.w, 0.06], [-o.w / 2, 0, 0.06, o.h1 - o.h0], [o.w / 2, 0, 0.06, o.h1 - o.h0], [0, 0, o.w, 0.03], [0, 0, 0.03, o.h1 - o.h0]];
        for (const [px, py, sw, sh] of parts) { const f = new THREE.Mesh(this.geoBox, fm); f.scale.set(sw, sh, o.th + 0.04); f.position.set(px, py, 0); const grp = new THREE.Group(); grp.add(f); grp.position.set(o.x, o.y + (o.h0 + o.h1) / 2, o.z); if (!o.alongX) grp.rotation.y = Math.PI / 2; f.castShadow = true; this.world.add(grp); (this.windows[o.id].frames ||= []).push(grp); }
      } else if (o.t === 'door') {
        const pivot = new THREE.Group(); const hw = o.w / 2 - 0.02;
        const hingeSide = o.hinge ? 1 : -1;
        pivot.position.set(o.alongX ? o.x + hingeSide * hw : o.x, o.y, o.alongX ? o.z : o.z + hingeSide * hw);
        const door = new THREE.Mesh(this.geoBox, doorMat); door.scale.set(o.w - 0.04, 2.2, 0.06); door.position.set(-hingeSide * hw, 1.1, 0); door.castShadow = true; door.receiveShadow = true;
        const h = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), handleMat); h.position.set(-hingeSide * (o.w - 0.25), 1.05, 0.06); door.add(h);
        h.scale.set(1 / (o.w - 0.04), 1 / 2.2, 1 / 0.06);
        const inner = new THREE.Group(); inner.add(door); pivot.add(inner);
        pivot.rotation.y = o.alongX ? 0 : -Math.PI / 2; this.world.add(pivot);
        this.doors[o.id] = { pivot, inner, ang: 0, target: 0, sign: (o.sw || 1) * hingeSide * (o.alongX ? -1 : 1), mesh: door, rec: o };
      }
    }
  }

  _ground(world, bb) {
    const gt = tex('grass', 512, this.aniso).clone(); gt.needsUpdate = true; gt.repeat.set((bb.x1 - bb.x0 + 60) / 4, (bb.z1 - bb.z0 + 60) / 4); gt.wrapS = gt.wrapT = THREE.RepeatWrapping;
    const gm = new THREE.MeshStandardMaterial({ map: gt, roughness: 1, color: 0xb0c0a0 });
    const g = new THREE.Mesh(new THREE.PlaneGeometry(bb.x1 - bb.x0 + 60, bb.z1 - bb.z0 + 60), gm); g.rotation.x = -Math.PI / 2; g.position.set((bb.x0 + bb.x1) / 2, -0.02, (bb.z0 + bb.z1) / 2); g.receiveShadow = true; this.world.add(g);
    // Gebäude-Grundfläche aus Dach
    let r = null; for (const b of world.boxes) if (b.mat === 'roof') r = b;
    if (r) {
      const pad = (mat, x0, z0, x1, z1, rep, y = 0.0) => { const t = tex(mat, 256, this.aniso).clone(); t.needsUpdate = true; t.repeat.set((x1 - x0) / rep, (z1 - z0) / rep); const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, bumpMap: bump(mat), bumpScale: 0.5 })); m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); m.receiveShadow = true; this.world.add(m); };
      pad('asphalt', r.x0 - 7, r.z0 - 7, r.x1 + 7, r.z1 + 7, 3, 0.0);
      pad('concrete', r.x0 + 0.3, r.z0 + 0.3, r.x1 - 0.3, r.z1 - 0.3, 2, 0.006);
    }
  }

  _decor(world) {
    for (const d of world.meta.decor) {
      if (d.t !== 'floor') continue;
      const t = tex(d.mat, 256, this.aniso).clone(); t.needsUpdate = true; const sz = d.mat === 'tile' ? 2 : 3; t.repeat.set((d.x1 - d.x0) / sz, (d.z1 - d.z0) / sz);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(d.x1 - d.x0, d.z1 - d.z0), new THREE.MeshStandardMaterial({ map: t, bumpMap: bump(d.mat), bumpScale: 0.4, roughness: d.mat === 'tile' || d.mat === 'lab' ? 0.35 : 0.8, color: 0xd0d0d0 }));
      m.rotation.x = -Math.PI / 2; m.position.set((d.x0 + d.x1) / 2, d.y, (d.z0 + d.z1) / 2); m.receiveShadow = true; this.world.add(m);
    }
  }

  _lamps(world) {
    this.lamps = world.meta.lights;
    const em = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0d0, emissiveIntensity: 2.2 });
    const inst = new THREE.InstancedMesh(this.geoBox, em, this.lamps.length);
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
    this.clearDynamic();
    for (const u of W.units) if (u.rf) this._plate(u);
    for (const b of W.dyn.values()) { if (b.k === 'barr') this._barr(b); if (b.k === 'shield') this._shield(b); }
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

  // Lampen: nächste Lichter an Kamera
  updateLamps(pos) {
    if (!this.lamps) return;
    const near = this.lamps.map(l => ({ l, d: (l.x - pos.x) ** 2 + (l.y - pos.y) ** 2 + (l.z - pos.z) ** 2 })).filter(o => o.d < 400).sort((a, b) => a.d - b.d);
    this.lampPool.forEach((pl, i) => { const o = near[i]; if (o) { pl.position.set(o.l.x, o.l.y + 0.1, o.l.z); pl.intensity = 22; pl.distance = o.l.r + 3; } else pl.intensity = 0; });
  }

  // ------------------------------------------------------------ Decals & Partikel
  decal(x, y, z, n, mat) {
    if (!this._decalGeo) { this._decalGeo = new THREE.PlaneGeometry(0.14, 0.14); this._decalMat = new THREE.MeshBasicMaterial({ map: tex('hole', 64), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }); }
    let m = this.decals[this.decalIdx]; if (!m) { m = new THREE.Mesh(this._decalGeo, this._decalMat); this.decalGroup.add(m); this.decals[this.decalIdx] = m; }
    this.decalIdx = (this.decalIdx + 1) % 160;
    m.position.set(x + n[0] * 0.012, y + n[1] * 0.012, z + n[2] * 0.012); m.lookAt(x + n[0], y + n[1], z + n[2]); m.rotateZ(Math.random() * 6.28); m.scale.setScalar(0.7 + Math.random() * 0.7); m.visible = true;
  }

  _initParticles() {
    const N = 2500; this.pN = N;
    const geo = new THREE.BufferGeometry();
    this.pPos = new Float32Array(N * 3); this.pCol = new Float32Array(N * 4); this.pSize = new Float32Array(N);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(this.pCol, 4)); geo.setAttribute('size', new THREE.BufferAttribute(this.pSize, 1));
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: { scale: { value: 600 }, map: { value: tex('soft', 64) } },
      vertexShader: 'attribute vec4 color; attribute float size; varying vec4 vC; uniform float scale; void main(){ vC=color; vec4 mv = modelViewMatrix*vec4(position,1.0); gl_PointSize = size*scale/(-mv.z); gl_Position = projectionMatrix*mv; }',
      fragmentShader: 'varying vec4 vC; uniform sampler2D map; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC.rgb, vC.a*t.a); if (gl_FragColor.a < 0.01) discard; }' });
    this.parts = new THREE.Points(geo, mat); this.parts.frustumCulled = false; this.parts.renderOrder = 5; this.scene.add(this.parts);
    this.P = []; for (let i = 0; i < N; i++) this.P.push({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1, a: 1, s: 1, grow: 0, grav: 0, drag: 0 }); this.pi = 0;
  }
  puff(x, y, z, o) {
    const p = this.P[this.pi]; this.pi = (this.pi + 1) % this.pN;
    p.life = p.max = o.life || 1; p.x = x; p.y = y; p.z = z; p.vx = o.vx || 0; p.vy = o.vy || 0; p.vz = o.vz || 0; p.r = o.r ?? 1; p.g = o.g ?? 1; p.b = o.b ?? 1; p.a = o.a ?? 1; p.s = o.s || 0.3; p.grow = o.grow || 0; p.grav = o.grav || 0; p.drag = o.drag || 0;
  }
  updateParticles(dt) {
    const P = this.P, pos = this.pPos, col = this.pCol, siz = this.pSize;
    for (let i = 0; i < this.pN; i++) {
      const p = P[i];
      if (p.life <= 0) { siz[i] = 0; col[i * 4 + 3] = 0; continue; }
      p.life -= dt; p.vy -= p.grav * dt; const dr = Math.max(0, 1 - p.drag * dt); p.vx *= dr; p.vy *= dr; p.vz *= dr;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const k = Math.max(0, p.life / p.max);
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; col[i * 4] = p.r; col[i * 4 + 1] = p.g; col[i * 4 + 2] = p.b; col[i * 4 + 3] = p.a * Math.min(1, k * 2.5); siz[i] = p.s + p.grow * (1 - k);
    }
    const g = this.parts.geometry; g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = g.attributes.size.needsUpdate = true;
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

  render(dt) {
    this.updateParticles(dt);
    if (this.boomLight) { const b = this.boomLight; b.t -= dt; if (!this.bl) { this.bl = new THREE.PointLight(0xffa040, 0, 25, 2); this.scene.add(this.bl); } this.bl.position.set(b.x, b.y + 0.5, b.z); this.bl.color.set(b.color); this.bl.intensity = Math.max(0, b.t / 0.25) * b.i; if (b.t <= 0) { this.bl.intensity = 0; this.boomLight = null; } }
    this.renderer.clear(); this.renderer.render(this.scene, this.camera);
    if (this.vmVisible) { this.renderer.clearDepth(); this.renderer.render(this.vmScene, this.vmCamera); }
  }
}
export { FLOOR_H };
