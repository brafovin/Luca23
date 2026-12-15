// FRACTURE POINT – Nachbearbeitung: Ambient Occlusion (GTAO), Bloom, Tonemapping, Kantenglättung
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';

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
    c.addPass(new OutputPass());
    if (!high) c.addPass(new SMAAPass());
    this.composer = c;
  }
  setSize(w, h, pr) { if (this.composer) { this.composer.setPixelRatio(pr); this.composer.setSize(w, h); } }
  setVm(visible) { if (this.vmPass) this.vmPass.enabled = visible; }
  render(dt) { this.composer.render(dt); }
  dispose() { if (this.composer) { this.composer.dispose(); this.composer = null; } this.ao = null; this.bloom = null; }
}
