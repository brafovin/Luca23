// FRACTURE POINT – gemeinsame PBR-Materialbibliothek (prozedurale Texturen)
// Nutzung: import { pbr, solid } from './materials.js';  const m = pbr('wood_dark');
import * as THREE from 'three';
import { texSet } from './textures.js';

let TEX_SIZE = 512, ANISO = 8;
// vor dem ersten pbr()-Aufruf setzen: Texturauflösung (512/1024) und Anisotropie
export function setTextureQuality(size, aniso) { TEX_SIZE = size; ANISO = aniso; }

// name: [textur, farbton, roughness, metalness, uv-Skalierung(1/m), bumpScale]
export const MATERIAL_DEFS = {
  concrete: ['concrete', 0xffffff, 0.92, 0, 0.5, 0.3], concrete_dark: ['concrete', 0x8a8a88, 0.9, 0, 0.5, 0.3],
  plaster: ['plaster', 0xffffff, 0.9, 0, 1, 0.5], plaster_warm: ['plaster', 0xf0dcc0, 0.9, 0, 1, 0.5], plaster_grey: ['plaster', 0xc4c8cc, 0.9, 0, 1, 0.5],
  brick: ['brick', 0xffffff, 0.88, 0, 1, 1.4], stone: ['concrete', 0xb8b2a4, 0.8, 0, 0.7, 1.4],
  wood: ['wood', 0xffffff, 0.6, 0, 1, 0.5], wood_dark: ['wood', 0x6a4a34, 0.55, 0, 1, 0.5], wood_light: ['wood', 0xd8b890, 0.6, 0, 1, 0.5], parquet: ['parquet', 0xffffff, 0.45, 0, 0.5, 0.3],
  metal: ['metal', 0xffffff, 0.45, 0.8, 0.8, 0.3], steel: ['steel', 0xffffff, 0.3, 0.9, 0.5, 0.6], steel_dark: ['metal', 0x30343a, 0.4, 0.85, 0.8, 0.2],
  chrome: ['metal', 0xf0f0f0, 0.08, 1, 1, 0.05], painted_metal: ['metal', 0x8a96a0, 0.5, 0.5, 0.8, 0.2],
  plastic_black: ['metal', 0x151618, 0.45, 0.05, 1, 0.1], plastic_white: ['plaster', 0xeeeeee, 0.4, 0, 1, 0.05], rubber: ['asphalt', 0x1a1a1a, 0.95, 0, 1, 0.4],
  fabric: ['fabric', 0xffffff, 1, 0, 1.5, 0.3], fabric_grey: ['fabric', 0x9a9ea4, 1, 0, 1.5, 0.3], fabric_blue: ['fabric', 0x56708f, 1, 0, 1.5, 0.3], fabric_red: ['fabric', 0x8a3a3a, 1, 0, 1.5, 0.3],
  leather: ['carpet', 0x2a1d18, 0.5, 0.05, 1.5, 0.4], carpet: ['carpet', 0xffffff, 1, 0, 0.8, 0.5], carpet_blue: ['carpet', 0x4a5a78, 1, 0, 0.8, 0.5],
  tile: ['tile', 0xffffff, 0.3, 0, 0.5, 0.2], lab: ['lab', 0xffffff, 0.3, 0.05, 1, 0.2], metalfloor: ['metalfloor', 0xffffff, 0.5, 0.7, 0.5, 0.5],
  asphalt: ['asphalt', 0xffffff, 0.92, 0, 0.35, 0.6], grass: ['grass', 0xffffff, 1, 0, 0.25, 0.4], foliage: ['hedge', 0xffffff, 0.9, 0, 1, 0.5], bark: ['wood', 0x4a3a2c, 1, 0, 1, 0.8],
  server: ['server', 0xffffff, 0.4, 0.6, 1, 0.1], container: ['container', 0xffffff, 0.55, 0.5, 0.5, 0.8], paper: ['plaster', 0xf4f2ea, 0.9, 0, 1, 0.0], ceramic: ['plaster', 0xf2f2f0, 0.15, 0, 1, 0.0],
  paving: ['paving', 0xffffff, 0.85, 0, 0.35, 1.0], gravel: ['gravel', 0xffffff, 0.95, 0, 0.4, 1.0], paint: ['paint', 0xffffff, 0.7, 0, 1, 0.1], paintyellow: ['paint', 0xf2c230, 0.7, 0, 1, 0.1], marble: ['stone', 0xf4f1ea, 0.25, 0, 0.35, 0.1],
  cont1: ['container', 0xffffff, 0.55, 0.5, 0.5, 0.8], cont2: ['container', 0x4a78b8, 0.55, 0.5, 0.5, 0.8], cont3: ['container', 0x4f8f5a, 0.55, 0.5, 0.5, 0.8], forklift: ['metal', 0xe0a020, 0.5, 0.4, 1, 0.2], tree: ['bark', 0xffffff, 1, 0, 1, 0.8], crate: ['crate', 0xffffff, 0.85, 0, 1, 0.8],
  frame: ['metal', 0x2c3036, 0.5, 0.6, 1, 0.1], roof: ['roof', 0xffffff, 0.9, 0, 0.5, 0.5],
  car: ['metal', 0x8c2a2a, 0.22, 0.75, 1, 0.05], car2: ['metal', 0x2d4e7a, 0.22, 0.75, 1, 0.05], van: ['metal', 0xe8e8e8, 0.3, 0.6, 1, 0.05],
};
const cache = new Map();
// Triplanare Objekt-/Weltraum-UVs (Instanzmatrix eingerechnet): Texturen laufen auf Boxen und Props ohne UV-Verzerrung
function triplanar(mat, scale) {
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      {
        mat4 mI = mat4(1.0);
        #ifdef USE_INSTANCING
          mI = instanceMatrix;
        #endif
        vec4 op4 = mI * vec4(position, 1.0);
        vec3 an = abs(normalize(mat3(mI) * normal));
        vec2 tuv = an.y > 0.5 ? op4.xz : (an.x > 0.5 ? op4.zy : op4.xy);
        tuv *= ${scale.toFixed(4)};
        #ifdef USE_MAP
          vMapUv = tuv;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv = tuv;
        #endif
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv = tuv;
        #endif
      }`);
  };
  mat.customProgramCacheKey = () => 'tri' + scale;
}
export function pbr(name) {
  if (cache.has(name)) return cache.get(name);
  const d = MATERIAL_DEFS[name] || MATERIAL_DEFS.concrete, t = texSet(d[0], TEX_SIZE, ANISO);
  const m = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, normalScale: new THREE.Vector2(d[5] * 1.1, d[5] * 1.1), roughnessMap: t.roughnessMap, color: d[1], roughness: d[2], metalness: d[3], envMapIntensity: 1 });
  m.name = name; triplanar(m, d[4]); cache.set(name, m); return m;
}
// einfarbiges Material (ohne Textur), gecacht
export function solid(color, rough = 0.5, metal = 0, extra = {}) {
  const key = `s${color}_${rough}_${metal}_${JSON.stringify(extra)}`; if (cache.has(key)) return cache.get(key);
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra }); cache.set(key, m); return m;
}
// Glas: reflektierend, transparent
export function glass(tint = 0xbfe0ee, opacity = 0.22) {
  const key = `g${tint}_${opacity}`; if (cache.has(key)) return cache.get(key);
  const m = new THREE.MeshPhysicalMaterial({ color: tint, roughness: 0.03, metalness: 0, transparent: true, opacity, envMapIntensity: 2.5, side: THREE.DoubleSide, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.02 });
  cache.set(key, m); return m;
}
// leuchtende Fläche (Bildschirme, Lampen, LEDs)
export function emissive(color, intensity = 2, base = 0x111111) {
  const key = `e${color}_${intensity}`; if (cache.has(key)) return cache.get(key);
  const m = new THREE.MeshStandardMaterial({ color: base, emissive: color, emissiveIntensity: intensity, roughness: 0.4 }); cache.set(key, m); return m;
}
// Beschriftungsschild (Raumnummer etc.) als Material mit Canvas-Textur
export function sign(text, { bg = '#1d2a38', fg = '#f2f2f2', w = 256, h = 128, font = 'bold 72px Arial' } = {}) {
  const key = `sign${text}${bg}${fg}`; if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = fg; g.lineWidth = 4; g.strokeRect(6, 6, w - 12, h - 12);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  let px = +(/(\d+)px/.exec(font)?.[1] || 72); px = Math.min(px, Math.round(h * 0.62)); g.font = font.replace(/\d+px/, px + 'px'); while (px > 12 && g.measureText(text).width > w - 28) { px -= 4; g.font = font.replace(/\d+px/, px + 'px'); }
  g.fillText(text, w / 2, h / 2 + 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, metalness: 0.1 }); cache.set(key, m); return m;
}
