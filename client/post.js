// FRACTURE POINT – Nachbearbeitung: Ambient Occlusion (GTAO), Bloom, Tonemapping, Kantenglättung
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Filmisches Color Grading (linear, vor dem Tonemapping): Kontrast, Split-Toning, Sättigung, Vignette, Filmkorn,
// leichte chromatische Aberration an den Rändern und Lichtstrahlen (God Rays) zur Sonne hin.
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, sunUV: { value: new THREE.Vector2(0.5, 0.5) }, sunK: { value: 0 }, sunCol: { value: new THREE.Color(1, 0.85, 0.6) },
    lowTint: { value: new THREE.Vector3(1, 1, 1) }, highTint: { value: new THREE.Vector3(1, 1, 1) }, sat: { value: 1 }, contrast: { value: 1 }, vig: { value: 0.3 }, grain: { value: 0.02 }, ca: { value: 0.0015 }, aspect: { value: 1.7 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time, sunK, sat, contrast, vig, grain, ca, aspect; uniform vec2 sunUV; uniform vec3 sunCol, lowTint, highTint; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + time) * 43758.5453); }
    void main(){
      vec2 d = vUv - 0.5; float r2 = dot(d * vec2(aspect, 1.0), d * vec2(aspect, 1.0));
      vec2 off = d * ca * (0.3 + r2 * 2.5);
      vec3 c = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      if (sunK > 0.01) {
        vec2 dir = (sunUV - vUv) * (1.0 / 20.0); vec2 uv = vUv; float w = 1.0; vec3 acc = vec3(0.0);
        for (int i = 0; i < 20; i++) { uv += dir * 0.9; vec3 s = texture2D(tDiffuse, uv).rgb; float l = max(dot(s, vec3(0.3, 0.55, 0.15)) - 1.4, 0.0); acc += s * min(l, 2.0) * w; w *= 0.93; }
        c += acc * sunCol * sunK * 0.045;
      }
      float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = max((c - 0.18) * contrast + 0.18, 0.0);
      c *= mix(lowTint, highTint, smoothstep(0.04, 0.9, lum));
      float l2 = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l2), c, sat);
      c *= 1.0 - vig * smoothstep(0.12, 0.85, r2);
      c += (hash(vUv * 1000.0) - 0.5) * grain * (1.0 - clamp(l2, 0.0, 1.0) * 0.6);
      gl_FragColor = vec4(max(c, 0.0), 1.0);
    }`,
};
// Look je Wetter: [Schatten-Tint, Licht-Tint, Sättigung, Kontrast, Lichtstrahlen]
const GRADES = {
  golden: [[0.93, 0.98, 1.07], [1.07, 1.0, 0.88], 1.1, 1.1, 0.9],
  overcast: [[0.97, 1.0, 1.03], [1.02, 1.0, 0.98], 0.9, 1.06, 0.25],
  rain: [[0.93, 0.99, 1.06], [0.99, 1.0, 1.02], 0.84, 1.1, 0.2],
  storm: [[0.92, 0.98, 1.08], [0.98, 1.0, 1.04], 0.78, 1.14, 0.0],
  night: [[0.88, 1.0, 1.12], [0.96, 1.0, 1.06], 0.88, 1.1, 0.15],
};

export class Post {
  constructor(renderer, scene, camera, vmScene, vmCamera) {
    this.r = renderer; this.scene = scene; this.camera = camera; this.vmScene = vmScene; this.vmCamera = vmCamera;
    this.composer = null; this.quality = null; this.bloomStrength = 0.35;
  }
  setBloom(s) { this.bloomStrength = s; if (this.bloom) this.bloom.strength = s; }
  // quality: 'med' (Bloom + SMAA) | 'high' (+ GTAO Ambient Occlusion, MSAA)
  build(quality, w, h, pr) {
    this.dispose(); this.quality = quality;
    const high = quality === 'high';
    const size = this.r.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: high ? 4 : 0 });
    const c = new EffectComposer(this.r, rt); c.setPixelRatio(pr); c.setSize(w, h);
    c.addPass(new RenderPass(this.scene, this.camera));
    if (high) {
      this.ao = new GTAOPass(this.scene, this.camera, w * pr, h * pr);
      this.ao.output = GTAOPass.OUTPUT.Default;
      this.ao.updateGtaoMaterial({ radius: 0.7, distanceExponent: 1.4, thickness: 1.2, scale: 1.25, samples: 12, distanceFallOff: 1.0 });
      this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      this.ao.blendIntensity = 0.95; c.addPass(this.ao);
    }
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w * pr / 2, h * pr / 2), this.bloomStrength, 0.3, 1.1); c.addPass(this.bloom);
    // Ego-Waffe in zweiter Szene (Tiefe löschen), nach AO damit sie nicht verdunkelt wird
    const vm = new RenderPass(this.vmScene, this.vmCamera); vm.clear = false; vm.clearDepth = true; this.vmPass = vm; c.addPass(vm);
    this.grade = new ShaderPass(GradeShader); c.addPass(this.grade);
    c.addPass(new OutputPass());
    if (!high) c.addPass(new SMAAPass());
    this.composer = c;
  }
  setSize(w, h, pr) { if (this.composer) { this.composer.setPixelRatio(pr); this.composer.setSize(w, h); } }
  setVm(visible) { if (this.vmPass) this.vmPass.enabled = visible; }
  // Grading-Parameter je Frame: Wetter-Look, Sonnenposition auf dem Bildschirm (für Lichtstrahlen)
  update(gfx, dt) {
    const g = this.grade; if (!g) return; const u = g.uniforms, k = GRADES[gfx.weather.key] || GRADES.overcast;
    u.time.value = (u.time.value + dt) % 100; u.aspect.value = innerWidth / innerHeight;
    u.lowTint.value.set(...k[0]); u.highTint.value.set(...k[1]); u.sat.value = k[2]; u.contrast.value = k[3];
    const hi = this.quality === 'high'; u.grain.value = hi ? 0.022 : 0.014; u.ca.value = hi ? 0.0009 : 0.0005; u.vig.value = 0.34;
    const sd = this._sd || (this._sd = new THREE.Vector3()); sd.copy(gfx.sun.position).sub(gfx.sun.target.position).normalize();
    const p = this._sp || (this._sp = new THREE.Vector3()); p.copy(gfx.camera.position).addScaledVector(sd, 200).project(gfx.camera);
    const front = sd.dot(gfx.camera.getWorldDirection(this._wd || (this._wd = new THREE.Vector3()))) > 0;
    u.sunUV.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
    const edge = Math.max(0, 1 - Math.max(Math.abs(p.x), Math.abs(p.y)) * 0.8);
    u.sunK.value = hi && front ? k[4] * Math.min(1, edge * 1.4) * (1 - 0.9 * (gfx.weather.indoor || 0)) : 0;
    u.sunCol.value.copy(gfx.sun.color);
  }
  render(dt) { this.composer.render(dt); }
  dispose() { if (this.composer) { this.composer.dispose(); this.composer = null; } this.ao = null; this.bloom = null; this.grade = null; }
}
