// STRYKE – prozedurale Audio-Engine (WebAudio)
export class Audio {
  constructor(settings) {
    this.s = settings; this.ctx = null; this.noise = null; this.lis = { x: 0, y: 0, z: 0 };
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    this.ctx = new C(); this.master = this.ctx.createGain(); this.master.gain.value = this.s.volume; this.master.connect(this.ctx.destination);
    this.comp = this.ctx.createDynamicsCompressor(); this.comp.connect(this.master);
    // Rauschpuffer
    const len = this.ctx.sampleRate * 2, b = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; this.noise = b;
    // Hall (einfacher Impuls)
    const rl = this.ctx.sampleRate * 1.4, rb = this.ctx.createBuffer(2, rl, this.ctx.sampleRate); for (let c = 0; c < 2; c++) { const rd = rb.getChannelData(c); for (let i = 0; i < rl; i++) rd[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / rl, 3.2); }
    this.reverb = this.ctx.createConvolver(); this.reverb.buffer = rb; this.revGain = this.ctx.createGain(); this.revGain.gain.value = 0.22; this.reverb.connect(this.revGain); this.revGain.connect(this.comp);
    this.ambient(); this._rainInit();
  }
  setVolume(v) { this.s.volume = v; if (this.master) this.master.gain.value = v; }
  // ------------------------------------------------------------ Musik (prozedural, eigener Lautstärkeregler – getrennt von den Effekten)
  setMusic(v) { this.s.music = v; if (this.musicG && this.ctx) this.musicG.gain.setTargetAtTime(v * 0.55, this.ctx.currentTime, 0.05); }
  // mode: 'menu' (ruhiger Pad-Teppich + Arpeggio) | 'match' (zusätzlich Puls, Bass und leise Percussion) | 'off'
  music(mode) {
    this._mmode = mode; if (!this.ctx) return;
    if (!this.musicG) this._musicInit();
    const t = this.ctx.currentTime, L = this._ml, on = mode !== 'off', m = mode === 'match';
    L.pad.gain.setTargetAtTime(on ? 0.5 : 0, t, 0.8); L.arp.gain.setTargetAtTime(on ? (m ? 0.22 : 0.4) : 0, t, 0.8);
    L.bass.gain.setTargetAtTime(m ? 0.7 : 0, t, 1.2); L.perc.gain.setTargetAtTime(m ? 0.5 : 0, t, 1.2);
  }
  _musicInit() {
    const c = this.ctx; this.musicG = c.createGain(); this.musicG.gain.value = (this.s.music ?? 0.35) * 0.55; this.musicG.connect(c.destination);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800; lp.connect(this.musicG);
    this._ml = {}; for (const k of ['pad', 'arp', 'bass', 'perc']) { const g = c.createGain(); g.gain.value = 0; g.connect(lp); this._ml[k] = g; }
    this._mstep = 0; this._mnext = c.currentTime + 0.1; this._mbpm = 84;
    const chords = [[57, 60, 64, 33], [53, 57, 60, 29], [60, 64, 67, 36], [55, 59, 62, 31]];   // Am – F – C – G (Akkordtöne + Bass-Grundton)
    const f = m => 440 * Math.pow(2, (m - 69) / 12);
    const tone = (fr, t, dur, type, vol, dest, att = 0.02, rel = 0.2, det = 0) => { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = fr; o.detune.value = det; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + att); g.gain.setTargetAtTime(0.0001, t + dur, rel); o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + rel * 6); };
    const noiseHit = (t, vol, dur, hp) => { const s = c.createBufferSource(); s.buffer = this.noise; const fl = c.createBiquadFilter(); fl.type = 'highpass'; fl.frequency.value = hp; const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(fl); fl.connect(g); g.connect(this._ml.perc); s.start(t, Math.random()); s.stop(t + dur + 0.02); };
    const sched = () => {
      if (!this.ctx) return; if (this._mmode === 'off') { this._mnext = c.currentTime + 0.1; return; }   // bei „aus“ nicht vorplanen (sonst Notenstau beim Wiedereinschalten)
      const sd = 60 / this._mbpm / 2;
      while (this._mnext < c.currentTime + 0.6) {
        const t = this._mnext, st = this._mstep, bar = Math.floor(st / 8), ch = chords[Math.floor(bar / 2) % 4], k = st % 8;
        if (st % 16 === 0) for (let i = 0; i < 3; i++) { tone(f(ch[i] - 12), t, sd * 16, 'sawtooth', 0.05, this._ml.pad, 1.6, 1.4, (i - 1) * 7); tone(f(ch[i]), t, sd * 16, 'triangle', 0.04, this._ml.pad, 2.2, 1.4, (1 - i) * 5); }
        if (k % 2 === 0 || this._mmode === 'menu') tone(f(ch[[0, 1, 2, 1, 2, 1, 0, 1][k] % 3] + 12), t, sd * 0.9, 'sine', 0.07, this._ml.arp, 0.01, 0.25);
        if (k % 4 === 0) { tone(f(ch[3]), t, sd * 3.4, 'sine', 0.2, this._ml.bass, 0.03, 0.3); tone(f(ch[3] + 12), t, sd * 1.2, 'triangle', 0.05, this._ml.bass, 0.02, 0.2); }
        if (k % 4 === 0) { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.16); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22); o.connect(g); g.connect(this._ml.perc); o.start(t); o.stop(t + 0.25); }
        if (k % 2 === 1) noiseHit(t, 0.05, 0.05, 7000);
        this._mnext += sd; this._mstep++;
      }
    };
    this._mtimer = setInterval(sched, 120); sched();
  }
  setListener(p, f) {
    if (!this.ctx) return; const l = this.ctx.listener; this.lis = p;
    if (l.positionX) { l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z; l.forwardX.value = f.x; l.forwardY.value = f.y; l.forwardZ.value = f.z; l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0; }
    else { l.setPosition(p.x, p.y, p.z); l.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
  }
  // Ausgabe-Knoten (räumlich oder 2D)
  out(pos, ref = 4, rev = 0.6) {
    const c = this.ctx; const g = c.createGain();
    if (pos) {
      const p = c.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.25; p.maxDistance = 200;
      if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z);
      // Entfernungsabhängiger Tiefpass
      const d = Math.hypot(pos.x - this.lis.x, pos.y - this.lis.y, pos.z - this.lis.z); const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.max(700, 16000 / (1 + d * 0.09));
      g.connect(lp); lp.connect(p); p.connect(this.comp); if (rev) { const rg = c.createGain(); rg.gain.value = rev; lp.connect(rg); rg.connect(this.reverb); }
    } else { g.connect(this.comp); }
    return g;
  }
  burst(dest, { dur = 0.2, f0 = 3000, f1 = 300, q = 0.7, vol = 1, type = 'lowpass', att = 0.002, start = 0 }) {
    const c = this.ctx, t = c.currentTime + start; const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur); const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  tone(dest, { f0 = 440, f1 = 440, dur = 0.2, vol = 0.3, type = 'sine', att = 0.005, start = 0 }) {
    const c = this.ctx, t = c.currentTime + start; const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  shot(type, pos, own, supp) {
    if (!this.ctx) return; const o = this.out(own ? null : pos, 5, own ? 0.5 : 0.9); const v = own ? 0.75 : 1;
    const P = { pistol: [0.14, 5200, 400, 0.7, 120], smg: [0.12, 6000, 500, 0.65, 130], ar: [0.2, 4600, 260, 0.9, 90], lmg: [0.24, 4200, 220, 1, 80], shotgun: [0.34, 3600, 160, 1.2, 70], dmr: [0.38, 4000, 180, 1.1, 75] }[type] || [0.2, 4000, 300, 1, 100];
    this.burst(o, { dur: P[0], f0: P[1], f1: P[2], vol: P[3] * v, att: 0.001 });
    this.burst(o, { dur: P[0] * 1.8, f0: 900, f1: 90, vol: P[3] * 0.8 * v, att: 0.002 });
    this.tone(o, { f0: P[4] * 1.8, f1: 38, dur: P[0] * 1.5, vol: 0.9 * v, type: 'sine' });
    if (!own) this.burst(o, { dur: 0.7, f0: 1200, f1: 200, vol: 0.18, att: 0.04, start: 0.02 });
  }
  step(pos, vol = 0.3, crouch) {
    if (!this.ctx) return; const o = this.out(pos, 2, 0.2); this.burst(o, { dur: 0.08, f0: 900 + Math.random() * 300, f1: 200, vol: vol * (crouch ? 0.4 : 1), att: 0.001 }); this.tone(o, { f0: 90, f1: 50, dur: 0.07, vol: vol * 0.7 });
  }
  reload(pos, own) { if (!this.ctx) return; const o = this.out(own ? null : pos, 3, 0.2); this.burst(o, { dur: 0.04, f0: 5000, f1: 2000, vol: 0.4, type: 'bandpass', q: 3 }); this.burst(o, { dur: 0.05, f0: 3500, f1: 1500, vol: 0.5, type: 'bandpass', q: 4, start: 0.9 }); this.burst(o, { dur: 0.06, f0: 2500, f1: 1000, vol: 0.5, type: 'bandpass', q: 3, start: 1.5 }); }
  click(pos) { if (!this.ctx) return; this.burst(this.out(pos, 3, 0.1), { dur: 0.03, f0: 4500, f1: 3000, vol: 0.4, type: 'bandpass', q: 6 }); }
  impact(pos, mat) {
    if (!this.ctx) return; const o = this.out(pos, 3, 0.4); const hard = mat === 'concrete' || mat === 'steel' || mat === 'metal' || mat === 'brick';
    this.burst(o, { dur: 0.12, f0: hard ? 5000 : 1800, f1: 200, vol: 0.5, att: 0.001 }); if (hard) this.tone(o, { f0: mat === 'steel' || mat === 'metal' ? 1700 : 600, f1: 300, dur: 0.1, vol: 0.12, type: 'triangle' });
  }
  flesh(pos) { if (!this.ctx) return; const o = this.out(pos, 3, 0.2); this.burst(o, { dur: 0.1, f0: 1200, f1: 150, vol: 0.5 }); this.tone(o, { f0: 140, f1: 60, dur: 0.12, vol: 0.4 }); }
  glass(pos) { if (!this.ctx) return; const o = this.out(pos, 5, 0.6); this.burst(o, { dur: 0.6, f0: 9000, f1: 2500, vol: 0.7, type: 'highpass', att: 0.001 }); for (let i = 0; i < 6; i++) this.tone(o, { f0: 2500 + Math.random() * 3500, f1: 1500, dur: 0.08, vol: 0.1, type: 'triangle', start: Math.random() * 0.4 }); }
  wallBreak(pos) { if (!this.ctx) return; const o = this.out(pos, 5, 0.6); this.burst(o, { dur: 0.35, f0: 1400, f1: 100, vol: 0.7, att: 0.002 }); this.tone(o, { f0: 110, f1: 40, dur: 0.3, vol: 0.5 }); }
  explosion(pos, big = 1) { if (!this.ctx) return; const o = this.out(pos, 9, 1.0); this.burst(o, { dur: 1.2 * big, f0: 2600, f1: 60, vol: 1.6, att: 0.002 }); this.tone(o, { f0: 90, f1: 22, dur: 1.2, vol: 1.6 }); this.burst(o, { dur: 1.8, f0: 600, f1: 60, vol: 0.5, att: 0.1, start: 0.1 }); }
  flashbang(pos) { if (!this.ctx) return; const o = this.out(pos, 8, 0.5); this.burst(o, { dur: 0.5, f0: 9000, f1: 800, vol: 1.2, att: 0.001 }); this.tone(o, { f0: 120, f1: 40, dur: 0.4, vol: 0.9 }); }
  ringing(dur) { if (!this.ctx) return; const o = this.out(null); this.tone(o, { f0: 3800, f1: 3700, dur: Math.min(5, dur + 1), vol: 0.07, type: 'sine', att: 0.1 }); }
  emp(pos) { if (!this.ctx) return; const o = this.out(pos, 6, 0.4); this.tone(o, { f0: 1800, f1: 120, dur: 0.6, vol: 0.4, type: 'sawtooth' }); this.burst(o, { dur: 0.5, f0: 8000, f1: 1000, vol: 0.4, type: 'bandpass', q: 1 }); }
  door(pos, open) { if (!this.ctx) return; const o = this.out(pos, 3, 0.4); this.burst(o, { dur: 0.25, f0: open ? 500 : 400, f1: 120, vol: 0.4, att: 0.02 }); this.tone(o, { f0: open ? 180 : 120, f1: 90, dur: 0.3, vol: 0.2, type: 'triangle' }); if (!open) this.burst(o, { dur: 0.06, f0: 2000, f1: 400, vol: 0.5, start: 0.22 }); }
  hitMarker(head, kill) { if (!this.ctx) return; const o = this.out(null); this.tone(o, { f0: head ? 2400 : 1500, f1: head ? 2200 : 1300, dur: 0.07, vol: 0.28, type: 'square' }); if (kill) this.tone(o, { f0: 700, f1: 700, dur: 0.18, vol: 0.2, type: 'triangle', start: 0.05 }); }
  hurt() { if (!this.ctx) return; const o = this.out(null); this.burst(o, { dur: 0.15, f0: 700, f1: 120, vol: 0.5 }); this.tone(o, { f0: 90, f1: 50, dur: 0.2, vol: 0.5 }); }
  beep(f = 880, dur = 0.08, vol = 0.18) { if (!this.ctx) return; this.tone(this.out(null), { f0: f, f1: f, dur, vol, type: 'sine' }); }
  sonar(pos) { if (!this.ctx) return; const o = this.out(pos, 6, 0.5); this.tone(o, { f0: 1500, f1: 900, dur: 0.5, vol: 0.18, type: 'sine', att: 0.01 }); }
  mark() { if (!this.ctx) return; this.tone(this.out(null), { f0: 1200, f1: 1800, dur: 0.12, vol: 0.2, type: 'triangle' }); this.tone(this.out(null), { f0: 1800, f1: 1800, dur: 0.1, vol: 0.2, type: 'triangle', start: 0.12 }); }
  ui() { if (!this.ctx) return; this.tone(this.out(null), { f0: 900, f1: 600, dur: 0.05, vol: 0.12, type: 'square' }); }
  horn() { if (!this.ctx) return; const o = this.out(null); this.tone(o, { f0: 220, f1: 220, dur: 0.7, vol: 0.18, type: 'sawtooth', att: 0.03 }); this.tone(o, { f0: 330, f1: 330, dur: 0.7, vol: 0.12, type: 'sawtooth', att: 0.03 }); }
  throwSnd() { if (!this.ctx) return; this.burst(this.out(null), { dur: 0.15, f0: 1500, f1: 400, vol: 0.2, type: 'bandpass', q: 1, att: 0.04 }); }
  melee(pos) { if (!this.ctx) return; this.burst(this.out(pos, 3, 0.2), { dur: 0.18, f0: 2500, f1: 500, vol: 0.35, type: 'bandpass', q: 1, att: 0.05 }); }
  ambient() {
    const c = this.ctx; const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380; const g = c.createGain(); g.gain.value = 0.05;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.12; const lg = c.createGain(); lg.gain.value = 0.03; lfo.connect(lg); lg.connect(g.gain); lfo.start(); s.connect(f); f.connect(g); g.connect(this.master); s.start();
  }
  // Regen: zwei Schichten (draußen hell/laut, drinnen gedämpft) + Donner
  _rainInit() {
    const c = this.ctx; this.rainG = [];
    for (const [type, freq, q] of [['highpass', 1800, 0.5], ['lowpass', 700, 0.7]]) {
      const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; s.loopStart = Math.random(); const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = c.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(this.master); s.start(); this.rainG.push(g);
    }
  }
  rain(out, inn) { if (!this.rainG) return; const t = this.ctx.currentTime; this.rainG[0].gain.setTargetAtTime(Math.min(1, out) * 0.16, t, 0.3); this.rainG[1].gain.setTargetAtTime(Math.min(1, inn) * 0.22 + Math.min(1, out) * 0.05, t, 0.3); }
  thunder(dist = 1) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime; const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(900 / (0.6 + dist), t); f.frequency.exponentialRampToValueAtTime(70, t + 3.5);
    const g = c.createGain(); const v = 0.5 / (0.5 + dist * 0.5); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.15); g.gain.setTargetAtTime(v * 0.5, t + 0.2, 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 4.2);
    s.connect(f); f.connect(g); g.connect(this.comp); g.connect(this.reverb); s.start(t); s.stop(t + 4.5);
  }
  // Dauerton für Drohne/Kamera
  hum(on, kind) {
    if (!this.ctx) return;
    if (!on) { if (this._hum) { try { this._hum.o.stop(); } catch (e) {} this._hum = null; } return; }
    if (this._hum && this._hum.kind === kind) return; if (this._hum) { try { this._hum.o.stop(); } catch (e) {} }
    const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = kind === 'drone' ? 180 : 60; const g = this.ctx.createGain(); g.gain.value = kind === 'drone' ? 0.03 : 0.015; const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600; o.connect(f); f.connect(g); g.connect(this.master); o.start(); this._hum = { o, kind };
  }
}
