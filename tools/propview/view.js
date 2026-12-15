import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildProp, PROP_KINDS, PROP_DEFAULTS } from './props.js';
const canvas = document.getElementById('c');
const R = new THREE.WebGLRenderer({ canvas, antialias: true }); R.setSize(1400, 800, false); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap;
R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.0;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x8a97a6);
const pm = new THREE.PMREMGenerator(R); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
const sun = new THREE.DirectionalLight(0xfff0dd, 2.2); sun.position.set(10, 20, 14); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
const sc = sun.shadow.camera; sc.left = -40; sc.right = 40; sc.top = 40; sc.bottom = -40; sc.far = 100; scene.add(sun);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0x777b80, roughness: 0.9 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
const cam = new THREE.PerspectiveCamera(40, 1400 / 800, 0.05, 300);
const sets = { // Zeilen
  furniture: ['desk', 'deskL', 'conftable', 'reception', 'counter', 'table', 'chair', 'armchair', 'sofa', 'bed'],
  storage: ['shelf', 'cabinet', 'locker', 'serverrack', 'copier', 'vending', 'fridge', 'plant', 'bin', 'bench'],
  outdoor: ['crate', 'pallet', 'barrel', 'dumpster', 'planter', 'lampost', 'bollard', 'car', 'car2', 'van', 'tree', 'bush'],
  deco: ['monitor', 'monitor2', 'laptop', 'keyboard', 'pc', 'phone', 'deskLamp', 'mug', 'papers', 'books', 'cable'],
  wall: ['whiteboard', 'picture', 'clock', 'sign', 'vent', 'pipe', 'cabletray', 'fixture', 'tvscreen', 'projector', 'extinguisher', 'exitsign', 'rug', 'poster', 'blinds'],
};
const root = new THREE.Group(); scene.add(root); window.THREE = THREE;
let stats = {};
window.show = (name, opts = {}) => {
  root.clear(); const kinds = sets[name]; let x = 0; const pad = opts.pad || 0.6;
  const mats = { car: 'car', car2: 'car2', van: 'van' };
  kinds.forEach((k, i) => {
    const [w, h, d] = PROP_DEFAULTS[k]; const g = buildProp(k, w, h, d, { mat: mats[k], text: 'B-204', len: w, v: i });
    let tri = 0; g.traverse(o => { if (o.isMesh) { const gm = o.geometry; tri += (gm.index ? gm.index.count : gm.attributes.position.count) / 3; } });
    stats[k] = Math.round(tri);
    const fw = k === 'tree' ? 3.2 : Math.max(w, d) + 0.2; g.position.set(x + fw / 2, ['fixture'].includes(k) ? 1.5 : (['monitor','monitor2','laptop','keyboard','pc','phone','deskLamp','mug','papers','books'].includes(k) ? 0.75 : 0), 0); x += fw + pad; root.add(g); (window.items ||= {})[k] = g.position.clone();
    if (['monitor','monitor2','laptop','keyboard','pc','phone','deskLamp','mug','papers','books'].includes(k)) { const t = new THREE.Mesh(new THREE.BoxGeometry(fw, 0.75, 1), new THREE.MeshStandardMaterial({ color: 0x8a6a4a })); t.position.set(g.position.x, 0.375, 0); t.receiveShadow = true; root.add(t); }
    if (['whiteboard','picture','clock','sign','vent','poster','extinguisher','exitsign','tvscreen','blinds'].includes(k)) g.position.y = 1.0;
  });
  window.total = x; return { x, stats };
};
window.view = (px, py, pz, tx, ty, tz, fov = 40) => { cam.fov = fov; cam.updateProjectionMatrix(); cam.position.set(px, py, pz); cam.lookAt(tx, ty, tz); R.render(scene, cam); return stats; };
window.focus = (k, ang, dist, hy = 1.2, fov = 40) => { const c = window.items[k]; const t = window.THREE; return window.view(c.x + Math.sin(ang) * dist, hy + c.y, c.z + Math.cos(ang) * dist, c.x, c.y + hy * 0.7, c.z, fov); };
window.ready = true;
