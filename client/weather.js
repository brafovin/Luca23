// FRACTURE POINT – Himmel, Wetter und Tageslicht (Wolken, Regen, Nebel, Blitze)
import * as THREE from 'three';
import { pbr, MATERIAL_DEFS } from './materials.js';

// Presets: Sonne (Richtung = Elevation/Azimut, Farbe, Intensität), Himmelsfarben, Nebel, Belichtung, Regen
export const PRESETS = {
  golden: { name: 'Goldene Stunde', elev: 15, azim: -55, sunColor: 0xffb877, sunI: 3.6, sky: [0x315f9e, 0xe9b98a, 0xf4cf9a], cloud: 0.35, cloudDark: 0.15, stars: 0, hemi: [0xbad2f0, 0x6a5a48, 0.55], env: 0.55, fog: [0xd9b895, 0.0058], exposure: 1.05, rain: 0, wet: 0, bloom: 0.14 },
  overcast: { name: 'Bewölkt', elev: 42, azim: -35, sunColor: 0xe4ecf4, sunI: 1.5, sky: [0x7b8794, 0xb7c0c8, 0xc9d0d6], cloud: 0.92, cloudDark: 0.5, stars: 0, hemi: [0xc8d4e0, 0x5a5c5e, 0.9], env: 0.7, fog: [0xaeb8c2, 0.0075], exposure: 1.1, rain: 0, wet: 0.15, bloom: 0.12 },
  rain: { name: 'Regen', elev: 32, azim: -20, sunColor: 0xb8c8d8, sunI: 0.95, sky: [0x4c5663, 0x8b96a2, 0x99a3ad], cloud: 1.0, cloudDark: 0.85, stars: 0, hemi: [0x9fb0c2, 0x3c4146, 0.85], env: 0.6, fog: [0x78838e, 0.0125], exposure: 1.15, rain: 1, wet: 1, bloom: 0.15, lightning: 0.0 },
  storm: { name: 'Gewitter', elev: 26, azim: -20, sunColor: 0x9fb0c4, sunI: 0.7, sky: [0x2c333d, 0x5d6772, 0x6a747f], cloud: 1.0, cloudDark: 1.0, stars: 0, hemi: [0x8499b0, 0x30353a, 0.75], env: 0.5, fog: [0x59636e, 0.016], exposure: 1.2, rain: 1.6, wet: 1, bloom: 0.16, lightning: 1 },
  night: { name: 'Nacht', elev: 38, azim: 40, sunColor: 0x8aa6e6, sunI: 0.55, sky: [0x060b1c, 0x1c2a4a, 0x25365a], cloud: 0.4, cloudDark: 0.9, stars: 1, hemi: [0x3a4c78, 0x14161c, 0.55], env: 0.35, fog: [0x1b2540, 0.009], exposure: 1.35, rain: 0, wet: 0.4, bloom: 0.2 },
};
export const MAP_WEATHER = { villa: 'golden', depot: 'overcast', lab: 'night', campus: 'rain' };
const WET_MATS = ['asphalt', 'paving', 'concrete', 'concrete_dark', 'gravel', 'stone'];

const SKY_VS = 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }';
const SKY_FS = `varying vec3 vP;
uniform vec3 sunDir, cTop, cMid, cHor, sunCol; uniform float cloud, cloudDark, stars, time, flash, sunDisc;
float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=.5,t=0.; for(int i=0;i<5;i++){ t+=a*vn(p); p=p*2.03+vec2(7.1,3.7); a*=.5; } return t; }
void main(){
  vec3 d = normalize(vP); float y = d.y;
  float hh = clamp(y,0.,1.);
  vec3 c = mix(cHor, cMid, pow(smoothstep(0.,0.35,hh),0.7)); c = mix(c, cTop, pow(smoothstep(0.15,1.,hh),0.8));
  float s = max(dot(d, sunDir),0.);
  c += sunCol*(pow(s,600.)*6.0*sunDisc + pow(s,24.)*0.35 + pow(s,4.)*0.10);
  if (stars > 0.001 && y > 0.) { vec2 sp = d.xz/(y+0.3)*90.; float st = step(0.9965, h21(floor(sp))); c += vec3(st) * stars * smoothstep(0.05,0.4,y) * (0.5+0.5*h21(floor(sp)+3.)); }
  if (y > -0.02) {
    vec2 uv = d.xz/(y+0.12)*1.3 + vec2(time*0.004, time*0.0015);
    float n = fbm(uv*1.4), n2 = fbm(uv*3.2 + 11.);
    float cov = smoothstep(1.0-cloud-0.05, 1.05-cloud*0.7, n*0.75+n2*0.35);
    cov *= smoothstep(-0.02, 0.18, y);
    vec3 lit = mix(vec3(1.0), sunCol*1.2+0.35, pow(s,3.)*0.6);
    vec3 cc = mix(lit*vec3(0.95,0.96,1.0), vec3(0.22,0.25,0.30)*(0.6+0.4*(1.-cloudDark)), cloudDark*(0.35+0.65*n2));
    cc *= 0.55 + 0.6*length(cMid)*1.2;
    c = mix(c, cc*mix(1.0, 0.6, cloudDark), cov*(0.55+0.45*cloud));
  } else {
    c = mix(cHor*0.55, cHor*0.35, clamp(-y*3.,0.,1.));
  }
  c += vec3(0.75,0.8,1.0) * flash * (0.35 + 0.65*pow(max(y,0.),0.5));
  gl_FragColor = vec4(c, 1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;

export class Weather {
  constructor(gfx) {
    this.gfx = gfx; this.preset = null; this.rain = 0; this.rainTarget = 0; this.time = 0; this.indoor = 0; this.indoorTarget = 0; this.flashT = 0; this.nextBolt = 8; this.onThunder = null; this.wet = 0;
    const g = gfx;
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: SKY_VS, fragmentShader: SKY_FS,
      uniforms: { sunDir: { value: new THREE.Vector3(0, 1, 0) }, cTop: { value: new THREE.Color() }, cMid: { value: new THREE.Color() }, cHor: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() }, cloud: { value: 0.5 }, cloudDark: { value: 0.3 }, stars: { value: 0 }, time: { value: 0 }, flash: { value: 0 }, sunDisc: { value: 1 } } }));
    this.sky.renderOrder = -10; this.sky.frustumCulled = false; g.scene.add(this.sky);
    this._initRain();
    this._initDust();
  }

  // Himmelskuppel in PMREM-Umgebungsmap umrechnen (Reflexionen auf Glas/Metall)
  _bakeEnv() {
    const g = this.gfx, sc = new THREE.Scene(), sky = this.sky.clone(); sky.material = this.sky.material; sc.add(sky);
    const pm = new THREE.PMREMGenerator(g.renderer); this.sky.material.uniforms.sunDisc.value = 0.05; const rt = pm.fromScene(sc, 0.02, 0.1, 2000); this.sky.material.uniforms.sunDisc.value = 1;
    if (g.envRT) g.envRT.dispose(); g.envRT = rt; g.scene.environment = rt.texture; pm.dispose();
  }

  apply(id, override) {
    const key = override || MAP_WEATHER[id] || id, p = PRESETS[key] || PRESETS.overcast, g = this.gfx; this.preset = p; this.key = key;
    const u = this.sky.material.uniforms, el = p.elev * Math.PI / 180, az = p.azim * Math.PI / 180;
    this.sunDir = new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize();
    u.sunDir.value.copy(this.sunDir); u.cTop.value.set(p.sky[0]); u.cMid.value.set(p.sky[1]); u.cHor.value.set(p.sky[2]); u.sunCol.value.set(p.sunColor);
    u.cloud.value = p.cloud; u.cloudDark.value = p.cloudDark; u.stars.value = p.stars;
    g.sun.color.set(p.sunColor); g.sun.intensity = p.sunI; this.baseSun = p.sunI;
    g.hemi.color.set(p.hemi[0]); g.hemi.groundColor.set(p.hemi[1]); g.hemi.intensity = p.hemi[2]; this.baseHemi = p.hemi[2];
    g.scene.fog = new THREE.FogExp2(p.fog[0], p.fog[1]); g.renderer.toneMappingExposure = p.exposure; this.exposure = p.exposure;
    g.scene.environmentIntensity = p.env; g.vmScene.environmentIntensity = Math.max(0.5, p.env);
    g.bloomStrength = p.bloom; if (g.post) g.post.setBloom(p.bloom);
    this.rainTarget = p.rain; this.wet = p.wet; this.nextBolt = 6 + Math.random() * 8;
    this._bakeEnv(); g.vmScene.environment = g.scene.environment;
    for (const n of WET_MATS) { const m = pbr(n), d = MATERIAL_DEFS[n]; m.roughness = Math.max(0.42, d[2] * (1 - 0.55 * p.wet)); m.envMapIntensity = 1 + p.wet * 0.8; }
    this.rainMat.uniforms.col.value.set(p.sky[2]).lerp(new THREE.Color(1, 1, 1), 0.6);
    this.dust.visible = p.rain < 0.1;
  }

  // Regen: GPU-animierte Streifen in einer Box um die Kamera
  _initRain() {
    const N = 2600, pos = new Float32Array(N * 2 * 3), seed = new Float32Array(N * 2 * 4);
    for (let i = 0; i < N; i++) {
      const a = Math.random(), b = Math.random(), c = Math.random(), d = Math.random();
      for (let k = 0; k < 2; k++) { const o = (i * 2 + k); pos[o * 3] = k; seed[o * 4] = a; seed[o * 4 + 1] = b; seed[o * 4 + 2] = c; seed[o * 4 + 3] = d; }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    this.rainMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.NormalBlending,
      uniforms: { time: { value: 0 }, cam: { value: new THREE.Vector3() }, alpha: { value: 0 }, wind: { value: new THREE.Vector2(2.2, 0.6) }, col: { value: new THREE.Color(0.8, 0.85, 0.9) } },
      vertexShader: `attribute vec4 seed; uniform float time, alpha; uniform vec3 cam; uniform vec2 wind; varying float vA;
        void main(){ vec3 box = vec3(30., 22., 30.); float sp = 16. + seed.w*7.; vec3 w = vec3(wind.x, -sp, wind.y);
          vec3 p0 = vec3(seed.x, seed.y, seed.z)*box + w*time; p0 = mod(p0 - cam + box*0.5, box) - box*0.5; vec3 p = p0 + cam;
          float len = 0.7 + seed.w*0.5; p += (position.x) * normalize(-w) * len;
          float fade = 1.0 - smoothstep(10., 15., length(p0.xz)); vA = alpha * fade * (0.45 + 0.55*seed.z) * (position.x > 0.5 ? 0.25 : 1.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: 'uniform vec3 col; varying float vA; void main(){ gl_FragColor = vec4(col, vA); }' });
    this.rainMesh = new THREE.LineSegments(geo, this.rainMat); this.rainMesh.frustumCulled = false; this.rainMesh.renderOrder = 8; this.rainMesh.visible = false; this.gfx.scene.add(this.rainMesh);
  }
  // Staubpartikel in Innenräumen (sehr dezent)
  _initDust() {
    const N = 260, pos = new Float32Array(N * 3); for (let i = 0; i < N * 3; i++) pos[i] = Math.random();
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dustMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
      uniforms: { time: { value: 0 }, cam: { value: new THREE.Vector3() }, alpha: { value: 0 } },
      vertexShader: `uniform float time; uniform vec3 cam; uniform float alpha; varying float vA; void main(){ vec3 box = vec3(14., 5., 14.); vec3 p = position*box + vec3(sin(time*0.1+position.x*20.), time*0.03 + sin(time*0.2+position.z*30.)*0.2, cos(time*0.08+position.y*17.))*0.6;
        p = mod(p - cam + box*0.5, box) - box*0.5; float d = length(p); vA = alpha*(1.0 - smoothstep(3.5, 7., d)) * smoothstep(0.5, 1.2, d); gl_PointSize = 2.2; gl_Position = projectionMatrix * viewMatrix * vec4(p + cam, 1.0); }`,
      fragmentShader: 'varying float vA; void main(){ vec2 c = gl_PointCoord-0.5; float a = smoothstep(0.5, 0.1, length(c)); gl_FragColor = vec4(vec3(0.9,0.85,0.7), a*vA*0.35); }' });
    this.dust = new THREE.Points(geo, this.dustMat); this.dust.frustumCulled = false; this.dust.renderOrder = 7; this.gfx.scene.add(this.dust);
  }

  update(dt, camPos, world) {
    this.time += dt; const u = this.sky.material.uniforms; u.time.value = this.time;
    this.sky.position.copy(camPos);
    // drinnen? (Decke über dem Kopf)
    if (world && this.gfx.frame % 8 === 0) { const h = world.raycast(camPos.x, camPos.y + 0.2, camPos.z, 0, 1, 0, 14, b => b.k === 'prop' || b.mat === 'invis' || b.k === 'glass'); this.indoorTarget = h ? 1 : 0; }
    this.indoor += (this.indoorTarget - this.indoor) * Math.min(1, dt * 3); this.rain += (this.rainTarget - this.rain) * Math.min(1, dt * 0.5);
    const out = 1 - this.indoor;
    this.rainMesh.visible = this.rain > 0.02 && out > 0.02; this.rainMat.uniforms.time.value = this.time; this.rainMat.uniforms.cam.value.copy(camPos); this.rainMat.uniforms.alpha.value = Math.min(1, this.rain) * out;
    this.dustMat.uniforms.time.value = this.time; this.dustMat.uniforms.cam.value.copy(camPos); this.dustMat.uniforms.alpha.value = this.indoor;
    this.gfx.rainOut = this.rain * out; this.gfx.rainIn = this.rain * this.indoor;
    // Innenräume: weniger Himmelslicht (Kontrast, Raumstimmung durch Lampen)
    const hb = this.baseHemi * (1 - 0.45 * this.indoor); this.gfx.scene.environmentIntensity = this.preset.env * (1 - 0.6 * this.indoor);
    // Blitze
    const p = this.preset; if (p && p.lightning) {
      this.nextBolt -= dt; if (this.nextBolt <= 0) { this.flashT = 0.35; this.nextBolt = 7 + Math.random() * 14; const dist = 0.4 + Math.random() * 2.5; setTimeout(() => this.onThunder && this.onThunder(dist), dist * 1000); this._double = Math.random() < 0.5; }
    }
    if (this.flashT > 0) {
      this.flashT -= dt; let f = Math.max(0, this.flashT / 0.35); f = f > 0.6 ? 1 : f > 0.45 ? 0.15 : f > 0.3 ? 0.9 * (this._double ? 1 : 0.3) : f * 0.6;
      u.flash.value = f; this.gfx.sun.intensity = this.baseSun + f * 5; this.gfx.hemi.intensity = hb + f * 1.8; this.gfx.renderer.toneMappingExposure = this.exposure * (1 + f * 0.1);
    } else if (u.flash.value !== 0) { u.flash.value = 0; this.gfx.sun.intensity = this.baseSun; this.gfx.renderer.toneMappingExposure = this.exposure; }
    if (this.flashT <= 0) this.gfx.hemi.intensity = hb;
  }
}
