// STRYKE – Spiel-Client: Netzwerk, Prediction, Interpolation, Eingabe, Effekte
import { resolveKeys, actionKey } from '../shared/settings.js';
import * as THREE from 'three';
import { World } from '../shared/world.js';
import { stepPlayer, newMoveState, stepDrone } from '../shared/move.js';
import { PLAYER, WEAPONS, OPERATORS, GADGETS, RULES, TEAM_NAMES, moveMul, clamp } from '../shared/data.js';
import { PlayerModel, buildDrone, buildGadget, orientToNormal } from './models.js';
import { ViewModel } from './viewmodel.js';
import { applyLoadoutToModel, playEmote, updateEmote, normalizeLoadout, EMOTES } from './cosmetics.js';
import { ITEM } from '../shared/shop.js';
import { esc } from './hud.js';

const SIDE_COL = ['#38a8ff', '#ff7a30'];
const lerpAng = (a, b, t) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * t; };
// Optik-Zoom beim Zielen (ov: Zielfernrohr mit Absehen-Overlay)
const SCOPES = { longview: { z: 3.5, ov: 1 }, sage_m: { z: 2.5, ov: 1 }, volt_c: { z: 1.8 }, maul: { z: 1.8 } };
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export class Game {
  constructor({ gfx, audio, hud, net, settings, ui }) {
    Object.assign(this, { gfx, audio, hud, net, settings, ui });
    this.applyKeys();
    this.vm = new ViewModel(gfx); this.vm.setVisible(false);
    this.world = null; this.active = false; this.me = { id: 0 }; this.roster = new Map(); this.picks = new Map();
    this.phase = 'lobby'; this.tl = 0; this.round = 0; this.score = [0, 0]; this.swapped = false; this.site = null; this.siteName = ''; this.mapName = '';
    this.yaw = 0; this.pitch = 0; this.recoilAcc = 0; this.seq = 0; this.pending = []; this.sendBuf = []; this.sendT = 0;
    this.pred = newMoveState(); this.err = V3(); this.dp = null; this.derr = V3(); this.keys = {}; this.mouse = { l: false, r: false, dx: 0, dy: 0 }; this.actQ = []; this.fireT = 0; this.fireHeld = false; this.camY = 1.68; this.bobT = 0;
    this.snaps = []; this.players = new Map(); this.drones = new Map(); this.gadgetMeshes = new Map(); this.projMeshes = new Map(); this.camMeshes = new Map(); this.pings = []; this.tracers = []; this.marked = new Set(); this.spotted = new Set();
    this.snap = null; this.flashT = 0; this.kills = []; this.stats = []; this.dead = false; this.specIdx = 0; this.shake = 0; this.devYaw = 0; this.lastSend = 0; this.clockOffset = 0; this.latency = 0;
    this.sonarRings = []; this.smokes = new Map(); this.chatOpen = false; this.sb = false; this.mapOpen = false; this.lean = 0; this.leanV = 0; this.lastStepT = 0; this.reloadTotal = 1; this.prevRl = 0; this.interactTarget = null;
    this.gfx.scene.add(this.tracerGroup = new THREE.Group()); this.camera = gfx.camera;
    this._bind();
  }

  // ------------------------------------------------------------ Start / Ende
  startMatch(mapId) {
    this.world = new World(mapId); this.gfx.buildWorld(this.world); this.mapName = this.world.meta.name; this.active = true;
    try { this.gfx.renderer.compile(this.gfx.scene, this.gfx.camera); } catch { /* Shader schon beim Laden kompilieren statt mitten im Spiel (Ruckler beim ersten Anblick) */ }
    for (const m of this.players.values()) this.gfx.scene.remove(m.model.root); this.players.clear(); this.snaps = []; this.clearDyn();
    this.audio.init();
  }
  stop() { this.active = false; this.vm.setVisible(false); this.audio.hum(false); for (const m of this.players.values()) this.gfx.scene.remove(m.model.root); this.players.clear(); this.clearDyn(); document.exitPointerLock && document.exitPointerLock(); }
  clearDyn() {
    for (const m of this.gadgetMeshes.values()) this.gfx.scene.remove(m.obj); this.gadgetMeshes.clear();
    for (const m of this.projMeshes.values()) this.gfx.scene.remove(m); this.projMeshes.clear();
    for (const m of this.drones.values()) this.gfx.scene.remove(m.obj); this.drones.clear();
    for (const m of this.camMeshes.values()) this.gfx.scene.remove(m.obj); this.camMeshes.clear();
    this.pings = []; this.marked.clear(); this.smokes.forEach(s => s.dead = true); this.smokes.clear(); this.sonarRings = [];
  }

  newRound(m) {
    this.round = m.round; this.score = m.score; this.swapped = m.swapped; this.site = this.world.meta.sites[m.site]; this.siteName = m.siteName;
    this.world.reset(); this.gfx.syncAll(); this.clearDyn(); this.dead = false; this.pending = []; this.snaps = this.snaps.slice(-1);
    for (const p of this.players.values()) { p.model.dead = false; }
    this.buildCams();
  }
  buildCams() {
    for (const c of this.world.meta.cameras) {
      const g = buildGadget('cam', 1); g.position.set(c.x, c.y, c.z); g.rotation.set(0, c.yaw, 0, 'YXZ'); this.gfx.scene.add(g); this.camMeshes.set('m' + this.world.meta.cameras.indexOf(c), { obj: g, base: c, yaw: c.yaw, pitch: c.pitch, dis: 0 });
    }
  }

  get side() { const p = this.roster.get(this.me.id); const pk = this.picks.get(this.me.id); return pk ? pk.side : (p ? 0 : 0); }
  get opId() { const pk = this.picks.get(this.me.id); return pk ? pk.op : null; }
  get alive() { return this.snap && this.snap.me.alive === 1; }

  // ------------------------------------------------------------ Eingabe
  // Tastenbelegung aus den Einstellungen (jede Aktion hat bis zu 2 Tasten/Maustasten); wird bei jeder Änderung neu aufgebaut
  applyKeys() {
    this.bind = resolveKeys(this.settings.keys); this.codeActs = new Map();
    for (const [a, v] of Object.entries(this.bind)) for (const c of v) if (c) { if (!this.codeActs.has(c)) this.codeActs.set(c, []); this.codeActs.get(c).push(a); }
    if (!this.keys) this.keys = {};
  }
  held(a) { const v = this.bind[a]; return !!((v[0] && this.keys[v[0]]) || (v[1] && this.keys[v[1]])); }
  K(a) { return actionKey(this.bind, a); }   // Tastenname für Anzeigen im Spiel
  _press(code, e) {
    const acts = this.codeActs.get(code); if (!acts) return;
    const me = this.snap && this.snap.me;
    for (const a of acts) {
      if (this.phase === 'pick') { if (a === 'sb') e.preventDefault(); continue; }
      switch (a) {
        case 'reload': this.actQ.push('reload'); break; case 'w0': this.actQ.push('w0'); break; case 'w1': this.actQ.push('w1'); break;
        case 'g1': this.actQ.push('g1'); if (me && this.phase === 'action') this.vm.doThrow(this._gThrow(me.g1)); break;
        case 'g2': this.actQ.push('g2'); if (me && this.phase === 'action') this.vm.doThrow(this._gThrow(me.g2)); break;
        case 'melee': this.actQ.push('melee'); break; case 'use': this.actQ.push('use'); break;
        case 'emote': if (me && me.alive && !me.dev) this.actQ.push('emote'); break;
        case 'device': this.actQ.push('device'); this.devYaw = null; break; case 'ping': this.actQ.push('ping'); break;
        case 'leanL': if (me && me.dev === 'cam') this.actQ.push('camp'); break; case 'leanR': if (me && me.dev === 'cam') this.actQ.push('camn'); break;
        case 'sb': e.preventDefault(); this.sb = true; this.hud.sb.classList.remove('hidden'); break;
        case 'map': this.mapOpen = !this.mapOpen; this.hud.mapov.classList.toggle('hidden', !this.mapOpen); break;
        case 'chat': e.preventDefault(); this._chatOpenBox(); break;
      }
    }
  }
  _bind() {
    const kd = e => {
      if (!this.active) return; if (this.chatOpen) { if (e.code === 'Enter') { this._chatSend(); } else if (e.code === 'Escape') this._chatClose(); return; }
      if (e.repeat) return; this.keys[e.code] = true; this._press(e.code, e);
    };
    const ku = e => { this.keys[e.code] = false; if ((this.codeActs.get(e.code) || []).includes('sb')) { this.sb = false; this.hud.sb.classList.add('hidden'); } };
    addEventListener('keydown', kd); addEventListener('keyup', ku);
    addEventListener('mousemove', e => { if (document.pointerLockElement && this.active && Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) { this.mouse.dx += e.movementX; this.mouse.dy += e.movementY; } });
    addEventListener('mousedown', e => { if (!this.active || !document.pointerLockElement) return; const c = 'Mouse' + e.button; if (e.button === 1) e.preventDefault(); this.keys[c] = true; this._press(c, e); });
    addEventListener('mousedown', e => { if (this.active && e.button === 0 && this.dead) this.specIdx++; });
    addEventListener('mouseup', e => { this.keys['Mouse' + e.button] = false; });
    addEventListener('contextmenu', e => { if (this.active) e.preventDefault(); });
    addEventListener('wheel', e => { if (this.active && this.snap && this.snap.me.dev === 'cam') this.actQ.push(e.deltaY > 0 ? 'camn' : 'camp'); });
    addEventListener('blur', () => { this.keys = {}; this.mouse.l = this.mouse.r = false; if (this.sb) { this.sb = false; this.hud.sb.classList.add('hidden'); } });
    this.hud.chatIn.addEventListener('keydown', e => { e.stopPropagation(); if (e.code === 'Enter') this._chatSend(); if (e.code === 'Escape') this._chatClose(); });
  }
  _scopeOverlay(on) {
    let e = this._scopeEl;
    if (!e) {
      e = this._scopeEl = document.createElement('div');
      e.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:4;display:none;background:radial-gradient(circle at center,transparent 0,transparent 31vmin,rgba(0,0,0,.55) 33vmin,#000 36vmin)';
      e.innerHTML = '<div style="position:absolute;left:50%;top:50%;width:62vmin;height:1px;margin-left:-31vmin;background:rgba(0,0,0,.85)"></div><div style="position:absolute;left:50%;top:50%;height:62vmin;width:1px;margin-top:-31vmin;background:rgba(0,0,0,.85)"></div><div style="position:absolute;left:50%;top:50%;width:7px;height:7px;margin:-3.5px;border-radius:50%;background:rgba(255,40,30,.9)"></div>';
      document.body.appendChild(e);
    }
    if (this._scopeOn !== on) { this._scopeOn = on; e.style.display = on ? 'block' : 'none'; }
  }
  _gThrow(g) { if (!g || g[1] <= 0) return null; return ['flash', 'smoke', 'emp', 'blast', 'impact', 'sonar'].includes(g[0]) ? g[0] : g[0] === 'stim' ? null : null; }
  _chatOpenBox() { this.chatOpen = true; this.hud.chatIn.classList.remove('hidden'); this.hud.chatIn.value = ''; document.exitPointerLock(); setTimeout(() => this.hud.chatIn.focus(), 0); }
  _chatClose() { this.chatOpen = false; this.hud.chatIn.classList.add('hidden'); this.hud.chatIn.blur(); this.ui.lock(); }
  _chatSend() { const t = this.hud.chatIn.value.trim(); if (t) this.net.send({ t: 'chat', text: t, team: true }); this._chatClose(); }

  // ------------------------------------------------------------ Netzwerk-Nachrichten
  onSnap(m) {
    const now = performance.now(); m._t = now; this.snaps.push(m); if (this.snaps.length > 30) this.snaps.shift(); this.snap = m;
    const me = m.me; this.phase = m.ph; this.tl = m.tl; this.score = m.sc;
    const oldDp = this.dp ? V3(this.dp.x, this.dp.y, this.dp.z) : null;   // Position vor dem Abgleich
    // Reconciliation
    if (me.alive) {
      const old = V3(this.pred.x, this.pred.y, this.pred.z);
      Object.assign(this.pred, { x: me.x, y: me.y, z: me.z, vx: me.vx, vy: me.vy, vz: me.vz, ground: !!me.g, crouch: !!me.c, h: me.h });
      this.pending = this.pending.filter(c => c.s > me.ack);
      for (const c of this.pending) this._simulate(c, me);
      const d = V3(this.pred.x, this.pred.y, this.pred.z).sub(old);
      if (d.length() < 2.5) this.err.sub(d); else this.err.set(0, 0, 0);
    } else { this.pending = []; Object.assign(this.pred, { x: me.x, y: me.y, z: me.z }); }
    // Drohne: lokale Vorhersage mit Server-Abgleich (kein Warten auf 20-Hz-Snapshots)
    if (me.alive && me.dev === 'drone' && me.dr && me.dr.al) {
      const old = oldDp;
      this.dp = { x: me.dr.x, y: me.dr.y, z: me.dr.z, vx: me.dr.vx || 0, vy: me.dr.vy || 0, vz: me.dr.vz || 0 };
      for (const c of this.pending) this._simulate(c, me);
      if (old) { const d = V3(this.dp.x, this.dp.y, this.dp.z).sub(old); if (d.length() < 2.5) this.derr.sub(d); else this.derr.set(0, 0, 0); } else this.derr.set(0, 0, 0);
    } else { this.dp = null; this.derr.set(0, 0, 0); }
    this.marked = new Set(m.rv);
    if (this.dead && me.alive) this.dead = false;
    if (!me.alive && !this.dead && this.phase !== 'pick') { this.dead = true; this.specIdx = 0; }
  }

  _mul() { const pk = this.picks.get(this.me.id); const w = this.snap ? this.snap.me : null; if (!pk || !w) return 1; const wid = this.currentWeaponId(); return moveMul(pk.op, wid); }
  currentWeaponId() { const op = OPERATORS[this.opId]; if (!op || !this.snap) return null; return this.snap.me.cur === 0 ? op.primary : op.secondary; }
  _simulate(c, me) {
    me = me || this.snap.me; if (this.phase === 'pick') return;
    if (me.dev === 'drone') { if (this.dp && me.dr) stepDrone(this.world, this.dp, { yaw: c.yaw, f: c.f, r: c.r, b: c.b }, c.dt, !!me.dr.j); return; }
    if (me.dev) return;
    const mul = this._mul();
    this.pred.slow = me.sl ? 0.4 : 1;
    stepPlayer(this.world, this.pred, { f: c.f, r: c.r, yaw: c.yaw, jump: c.b & 1, crouch: c.b & 2, sprint: c.b & 4, ads: !!(c.b & 16), dt: c.dt }, mul);
  }

  onEvents(list) {
    for (const e of list) { try { this.onEvent(e); } catch (err) { console.error('event', e, err); } }
  }
  mine(id) { return id === this.me.id; }
  onEvent(e) {
    const W = this.world, A = this.audio, G = this.gfx; if (!W) return;
    switch (e.e) {
      case 'gt': case 'pd': case 'gl': case 'dr': case 'dd': case 'rf': case 'rod': case 'rodx': case 'bar': case 'barx': case 'shd': case 'shx': {
        W.apply(e); G.onWorldEvent(e, G);
        const o = e.e === 'dr' || e.e === 'dd' ? W.openings[e.id] : null;
        if (e.e === 'pd') { const b = W.boxes[e.id]; A.wallBreak && this._near(b, 28) && A.wallBreak({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, z: (b.z0 + b.z1) / 2 }); }
        if (e.e === 'gl') { const b = W.boxes[e.id]; A.glass({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, z: (b.z0 + b.z1) / 2 }); }
        if (o && e.e === 'dr') A.door({ x: o.x, y: o.y + 1, z: o.z }, e.open); if (o && e.e === 'dd') A.wallBreak({ x: o.x, y: o.y + 1, z: o.z });
        if (e.e === 'rf') { const u = W.units[e.id]; A.impact({ x: u.wx, y: u.y0 + 1.5, z: u.wz }, 'steel'); A.tone && 0; }
        break;
      }
      case 'shot': this._shot(e); break;
      case 'rl': if (!this.mine(e.p)) { const m = this.players.get(e.p); if (m) A.reload(m.model.root.position, false); } else { A.reload(null, true); this.vm.doReload(WEAPONS[e.w].reload); this.reloadTotal = WEAPONS[e.w].reload; } break;
      case 'emo': { const m = this.players.get(e.p); if (m) playEmote(m.model, e.a); if (this.mine(e.p)) { const r = this.roster.get(e.p); this.hud.chat(r ? r.name : 'Du', '* ' + (EMOTES[e.a] || 'Emote') + ' *', false); } break; }
      case 'mel': { const m = this.players.get(e.p); if (this.mine(e.p)) { this.vm.doMelee(); A.melee(null); } else if (m) A.melee(m.model.root.position); break; }
      case 'thr': if (!this.mine(e.p)) { const m = this.players.get(e.p); if (m) A.throwSnd(); } else A.throwSnd(); break;
      case 'dmg': { const ang = this._dmgAngle(e.from); this.hud.damage(ang); A.hurt(); this.shake = Math.min(1, this.shake + e.amt / 60); break; }
      case 'hit': A.hitMarker(e.head, e.kill); this.hud.hit(e.head, e.kill); break;
      case 'kill': this._kill(e); break;
      case 'gad': this._gadget(e); break;
      case 'gadx': { const g = this.gadgetMeshes.get(e.id); if (g) { this.gfx.scene.remove(g.obj); this.gadgetMeshes.delete(e.id); if (e.d) { G.debris(g.obj.position.x, g.obj.position.y, g.obj.position.z, 0x555555, 8, 3); G.puff(g.obj.position.x, g.obj.position.y, g.obj.position.z, { life: 0.4, r: 1, g: 0.8, b: 0.3, s: 0.4, grow: 1 }); A.impact(g.obj.position, 'metal'); } } break; }
      case 'gads': { const g = this.gadgetMeshes.get(e.id); if (g) g.dis = performance.now() + e.dis * 1000; break; }
      case 'cams': { const c = this.camMeshes.get(e.id); if (c) c.dis = performance.now() + e.dis * 1000; break; }
      case 'camx': { const c = this.camMeshes.get(e.id); if (c) { this.gfx.scene.remove(c.obj); this.camMeshes.delete(e.id); G.debris(c.obj.position.x, c.obj.position.y, c.obj.position.z, 0x444444, 8); A.impact(c.obj.position, 'metal'); } break; }
      case 'boom': this._boom(e); break;
      case 'fizz': G.puff(e.x, e.y, e.z, { life: 0.6, r: 1, g: 0.9, b: 0.4, s: 0.5, grow: 1 }); for (let i = 0; i < 12; i++) G.puff(e.x, e.y, e.z, { vx: (Math.random() - 0.5) * 4, vy: Math.random() * 3, vz: (Math.random() - 0.5) * 4, life: 0.5, r: 1, g: 0.9, b: 0.4, s: 0.06, grav: 8 }); A.emp(V3(e.x, e.y, e.z)); break;
      case 'flash': this.flashT = Math.max(this.flashT, e.dur); this.flashMax = e.dur; A.ringing(e.dur); break;
      case 'sonar': { const g = this.gadgetMeshes.get(e.id); if (g) { this.sonarRings.push({ x: g.obj.position.x, y: g.obj.position.y, z: g.obj.position.z, t: 0 }); A.sonar(g.obj.position); } break; }
      case 'mark': A.mark(); this.hud.say && 0; break;
      case 'spot': A.beep(1200, 0.12, 0.2); break;
      case 'ping': this.pings.push({ x: e.x, y: e.y, z: e.z, t: performance.now(), from: e.p }); A.beep(1000, 0.1, 0.22); break;
      case 'stim': { G.puff(e.x, e.y, e.z, { life: 0.8, r: 0.3, g: 1, b: 0.5, s: 0.9, grow: 1.4, vy: 0.8 }); A.beep(700, 0.2, 0.15); break; }
      case 'drx': { G.explosion(e.x, e.y, e.z, 1, 'blast'); G.debris(e.x, e.y, e.z, 0x333333, 10); A.explosion(V3(e.x, e.y, e.z), 0.3); break; }
    }
  }
  _near(b, d) { const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2; return Math.hypot(cx - this.camera.position.x, cz - this.camera.position.z) < d; }
  _dmgAngle(from) { const c = this.camera.position; const dx = from[0] - c.x, dz = from[2] - c.z; return this.yaw - Math.atan2(-dx, -dz); }

  _shot(e) {
    const A = this.audio, G = this.gfx, w = WEAPONS[e.w]; const own = this.mine(e.p);
    const o = V3(e.o[0], e.o[1], e.o[2]), d = V3(e.d[0], e.d[1], e.d[2]);
    const pm = this.players.get(e.p);
    if (e.w === 'knife') { if (e.k && e.n) { G.impact(d.x, d.y, d.z, e.n, e.m); A.impact(d, e.m); } return; }
    if (!own) {
      A.shot(w ? w.type : 'ar', o, false);
      if (pm) { pm.flashT = 0.06; const mz = pm.model.weapon && pm.model.weapon.getObjectByName('muzzle'); if (mz) { mz.getWorldPosition(o); } }
      this._muzzle(o);
    }
    // Leuchtspur
    const origin = own ? (this.vm.muzzleWorld ? this._vmMuzzleToWorld() : o) : o;
    if (e.i === 0 || (w && w.pellets)) this._tracer(origin, d, e.k === 2);
    if (e.k && e.n) {
      G.impact(d.x, d.y, d.z, e.n, e.m); if (e.k === 1) G.decal(d.x, d.y, d.z, e.n, e.m);
      if (e.m === 'flesh') A.flesh(d); else if (e.i === 0 || Math.random() < 0.3) A.impact(d, e.m);
    }
    // Spielerreaktion
    void pm;
  }
  _muzzle(p) { const L = this.gfx.muzzleLight; L.position.copy(p); L.intensity = 12; clearTimeout(this._mlt); this._mlt = setTimeout(() => { L.intensity = 0; }, 40); }
  _vmMuzzleToWorld() { const mz = this.vm.muzzleWorld; if (!mz) return this.camera.position; const w = mz.clone(); return this.camera.localToWorld(w); }
  _tracer(a, b, flesh) {
    const len = a.distanceTo(b); if (len < 2) return; const g = new THREE.Mesh(this._trGeo || (this._trGeo = new THREE.BoxGeometry(0.012, 0.012, 1)), new THREE.MeshBasicMaterial({ color: flesh ? 0xffc0a0 : 0xffe0a0, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    g.position.copy(a).lerp(b, 0.5); g.scale.z = len; g.lookAt(b); this.tracerGroup.add(g); this.tracers.push({ m: g, t: 0.07 });
  }
  _kill(e) {
    const names = id => { const p = this.roster.get(id); return p ? p.name : '???'; }; const mySide = this.side;
    const kp = this.picks.get(e.k), vp = this.picks.get(e.v);
    const cls = e.k === this.me.id ? 'me' : (vp && vp.side === mySide ? 'enemy' : 'ally');
    this.hud.killfeed(`<b>${esc(e.k ? names(e.k) : '☠')}</b> ${e.hs ? '⌖' : '▸'} <b>${esc(names(e.v))}</b> <small style="opacity:.6">${e.w}</small>`, cls);
    if (e.v === this.me.id) { this.hud.say('AUSGESCHALTEN', e.k ? 'von ' + esc(names(e.k)) : '', 2400, '#ff6b5a'); this.audio.beep(180, 0.5, 0.25); }
    const pm = this.players.get(e.v); if (pm) { pm.model.setGhost(false); }
    void kp;
  }
  _boom(e) {
    const p = V3(e.x, e.y, e.z); this.gfx.explosion(e.x, e.y, e.z, e.r, e.fx);
    const d = this.camera.position.distanceTo(p);
    if (e.fx === 'flash') this.audio.flashbang(p); else if (e.fx === 'emp') this.audio.emp(p); else { this.audio.explosion(p, e.r > 3 ? 1 : 0.7); this.shake = Math.min(1.4, this.shake + Math.max(0, 1 - d / 22) * 1.1); }
    if (e.fx === 'shock') for (let i = 0; i < 14; i++) this.gfx.puff(e.x, e.y + 0.3, e.z, { vx: (Math.random() - 0.5) * 6, vy: Math.random() * 4, vz: (Math.random() - 0.5) * 6, life: 0.4, r: 0.5, g: 0.8, b: 1, s: 0.07, grav: 6 });
  }

  _gadget(e) {
    const t = e.type; if (t === 'smoke') { this.smokes.set(e.id, { x: e.x, y: e.y, z: e.z, t: 0, dead: false }); return; }
    const obj = buildGadget(t === 'sentry' ? 'cam' : t, e.side); obj.position.set(e.x, e.y, e.z);
    if (t === 'wire' || t === 'mine') { obj.rotation.y = Math.random() * 6; } else if (t === 'sentry') { obj.rotation.set(0, e.yaw, 0); } else orientToNormal(obj, e.n);
    this.gfx.scene.add(obj); this.gadgetMeshes.set(e.id, { obj, type: t, side: e.side, dis: 0, owner: e.owner }); this.audio.impact(obj.position, 'metal');
  }

  // ------------------------------------------------------------ Frame
  frame(dt, now) {
    if (!this.active || !this.world) return;
    const me = this.snap ? this.snap.me : null;
    this._input(dt, now, me);
    this._interpolate(dt, now);
    this._camera(dt, now, me);
    this._updateEntities(dt, now);
    this._effects(dt);
    this._hud(dt, me);
    this.gfx.updateDoors(dt); this.gfx.updateLamps(this.camera.position);
  }

  _input(dt, now, me) {
    // Maus → Blick
    // Empfindlichkeit: Maus (gesamt) × horizontal/vertikal getrennt; beim Zielen × Zielempfindlichkeit; in Drohne/Kamera × Gerätegeschwindigkeit (Kamera-Drehgeschwindigkeit)
    const st = this.settings, sens = st.sens * 0.0022 * (this.snap && this.snap.me.dev ? st.devSens : 1) * (this.adsK > 0.5 ? st.adsSens * 0.7 / Math.sqrt(this.scopeZoom || 1) : 1);
    this.mouse.l = this.held('fire'); this.mouse.r = this.held('aim');   // Schießen/Zielen sind frei belegbar (auch auf Tasten)
    const locked = !!document.pointerLockElement && !this.chatOpen && this.phase !== 'pick';
    const dx = locked ? this.mouse.dx : 0, dy = locked ? this.mouse.dy : 0; const mdx = this.mouse.dx, mdy = this.mouse.dy; this.mouse.dx = this.mouse.dy = 0;
    this.yaw -= dx * sens * st.sensX; this.pitch = clamp(this.pitch - dy * sens * st.sensY * (st.invert ? -1 : 1), -1.5, 1.5);
    this._mdx = mdx; this._mdy = mdy;
    // Rückstoß-Erholung
    if (this.recoilAcc > 0) { const r = this.recoilAcc * (1 - Math.exp(-dt * 3.2)) * 0.5; this.pitch -= r; this.recoilAcc -= r; }
    if (!me || !me.alive) { this.pending = []; return; }
    const H = a => this.held(a) ? 1 : 0;
    const ads = this.mouse.r && locked && !me.dev;
    let b = 0; if (H('jump')) b |= 1; if (H('crouch')) b |= 2; if (H('sprint')) b |= 4; if (this.mouse.l && locked) b |= 8; if (ads) b |= 16; if (H('build')) b |= 32;
    const frozen = this.phase === 'pick';
    const f = frozen ? 0 : H('forward') - H('back'), r = frozen ? 0 : H('right') - H('left');
    const leanT = me.dev ? 0 : -H('leanL') + H('leanR'); this.lean += (leanT - this.lean) * Math.min(1, dt * 9);
    const cmd = { s: ++this.seq, dt: Math.min(0.05, dt), f, r, yaw: this.yaw, pitch: this.pitch, b, a: this.actQ.splice(0, 8), lean: Math.round(this.lean * 100) / 100 };
    this.adsK = ads ? 1 : 0;
    if (!frozen) this._simulate(cmd, me); this.pending.push(cmd); if (this.pending.length > 120) this.pending.shift();
    this.sendBuf.push({ ...cmd }); this.sendT += dt;
    if (this.sendT >= 0.033 || this.sendBuf.length >= 3) { this.net.send({ t: 'in', c: this.sendBuf }); this.sendBuf = []; this.sendT = 0; }
    // Lokales Feuern (Visuals / Ton) – Server entscheidet Schaden
    this._localFire(dt, me, ads, locked);
    this.sprinting = !!(b & 4) && f > 0.1 && !ads;
  }

  _localFire(dt, me, ads, locked) {
    const wid = this.currentWeaponId(); const w = WEAPONS[wid]; if (!w) return;
    this.fireT -= dt; const pressed = this.mouse.l && !this.fireHeld; this.fireHeld = this.mouse.l;
    if (me.dev || !locked || this.phase === 'pick' || this.phase === 'roundend') return;
    if (this.mouse.l && this.fireT <= 0 && me.rl <= 0 && !me.sw && me.ammo > 0 && !this.sprinting && (w.auto || pressed) && this.phase === 'action') {
      this.fireT = 60 / w.rpm; this.vm.fire(this.adsK);
      this.audio.shot(w.type, null, true);
      const kick = w.kick * 0.0085 * (this.adsK ? 0.75 : 1) * (this.pred.crouch ? 0.8 : 1);
      this.pitch += kick; this.recoilAcc += kick; this.yaw += (Math.random() - 0.5) * kick * 0.7; this.shake = Math.min(1, this.shake + w.kick * 0.015);
      const mz = this.vm.muzzleWorld; if (mz) this._muzzle(this.camera.localToWorld(mz.clone()));
      me.ammo--;
    } else if (this.mouse.l && pressed && me.ammo <= 0 && me.rl <= 0) { this.audio.click(null); }
  }

  _interpolate(dt, now) {
    const rt = now - 100; const s = this.snaps; if (s.length < 1) return;
    let a = s[0], b = s[s.length - 1], i = s.length - 1; while (i > 0 && s[i]._t > rt) i--; a = s[i]; b = s[Math.min(i + 1, s.length - 1)];
    const k = a === b ? 1 : clamp((rt - a._t) / Math.max(1, b._t - a._t), 0, 1.2);
    const ids = new Set(); const mapB = new Map(b.n.map(p => [p.i, p]));
    for (const pa of a.n) {
      const pb = mapB.get(pa.i) || pa; ids.add(pa.i);
      const st = { id: pa.i, x: pa.x + (pb.x - pa.x) * k, y: pa.y + (pb.y - pa.y) * k, z: pa.z + (pb.z - pa.z) * k, yaw: lerpAng(pa.a, pb.a, k), pitch: pa.p + (pb.p - pa.p) * k, f: pb.f, v: pb.v, w: pb.w, l: pb.l, hp: pb.hp, side: pb.s };
      this._player(st);
    }
    for (const [id, m] of this.players) if (!ids.has(id)) { this.gfx.scene.remove(m.model.root); this.players.delete(id); }
    // Drohnen
    const seen = new Set();
    for (const d of b.dr) { seen.add(d.i); let m = this.drones.get(d.i); if (!m) { const obj = buildDrone(d.s); this.gfx.scene.add(obj); m = { obj, p: V3(d.x, d.y, d.z) }; this.drones.set(d.i, m); } m.tgt = V3(d.x, d.y, d.z); m.yaw = d.a; m.jam = d.j; m.side = d.s; m.owner = d.i; }
    for (const [id, m] of this.drones) if (!seen.has(id)) { this.gfx.scene.remove(m.obj); this.drones.delete(id); }
    // Projektile
    const ps = new Set(); for (const p of b.pj) { ps.add(p[0]); let m = this.projMeshes.get(p[0]); if (!m) { m = buildGadget(p[1], 0); m.scale.setScalar(1.5); this.gfx.scene.add(m); this.projMeshes.set(p[0], m); } m.position.set(p[2], p[3], p[4]); m.rotation.x += dt * 8; m.rotation.z += dt * 5; }
    for (const [id, m] of this.projMeshes) if (!ps.has(id)) { this.gfx.scene.remove(m); this.projMeshes.delete(id); }
    // Kameras
    for (const c of b.cm) { const m = this.camMeshes.get(c[0]); if (m && !m.fixed) { m.yaw = c[1]; m.pitch = c[2]; m.obj.rotation.set(m.pitch, m.yaw, 0, 'YXZ'); } }
  }

  _player(st) {
    const rosterP = this.roster.get(st.id), pk = this.picks.get(st.id); if (!pk || !pk.op) return;
    let m = this.players.get(st.id);
    if (st.id === this.me.id) { if (m) { this.gfx.scene.remove(m.model.root); this.players.delete(st.id); } return; }
    if (m && m.op !== pk.op) { this.gfx.scene.remove(m.model.root); m = null; }
    if (!m) {
      const ally = pk.side === this.side; const model = new PlayerModel(pk.op, pk.side, ally, rosterP ? rosterP.name : ''); this.gfx.scene.add(model.root);
      if (ally) model.nameTag(rosterP ? rosterP.name : ''); model.stepCb = (s, sp, cr) => { if (!cr) this.audio.step(V3(s.x, s.y + 0.1, s.z), sp > 5 ? 0.5 : 0.32, false); };
      m = { model, op: pk.op, flashT: 0 }; this.players.set(st.id, m);
    }
    applyLoadoutToModel(m.model, pk.sk);   // Skins/Outfit/Anhänger anderer Spieler (nur bei Änderung)
    m.model.setWeapon(st.w || null);
    const alive = !!(st.f & 1);
    m.model.stepCb = alive ? (s, sp, cr) => { const p = V3(st.x, st.y + 0.1, st.z); this.audio.step(p, sp > 5 ? 0.5 : 0.32, cr); } : null;
    m.model.update({ x: st.x, y: st.y, z: st.z, yaw: st.yaw, pitch: st.pitch, crouch: !!(st.f & 2), speed: st.v, alive, firing: m.flashT > 0 || !!(st.f & 8), air: !!(st.f & 128), lean: st.l, sprint: st.v > 5.2 }, 1 / 60);
    updateEmote(m.model, 1 / 60);
    if (m.flashT > 0) m.flashT -= 1 / 60;
    const reveal = alive && (this.marked.has(st.id) && pk.side !== this.side);
    m.model.setGhost(reveal);
    m.model.root.visible = true;
    m.lastState = st;
  }

  _camera(dt, now, me) {
    const cam = this.camera, G = this.gfx; const fovBase = this.settings.fov;
    let pos = V3(), yaw = this.yaw, pitch = this.pitch, roll = 0, fov = fovBase; this.vm.setVisible(false); G.flash.visible = false; this.specName = null; this._ovWant = false; this.scopeZoom = 1;
    this.err.multiplyScalar(Math.max(0, 1 - dt * 12));
    if (me && me.alive && me.dev === 'drone' && me.dr) {
      const dp = this.dp || me.dr; this.derr.multiplyScalar(Math.max(0, 1 - dt * 14));
      pos.set(dp.x + this.derr.x, dp.y + this.derr.y, dp.z + this.derr.z); fov = 95;
      if (this.devYaw === null) { this.devYaw = 0; }
    } else if (me && me.alive && me.dev === 'cam') {
      const cs = this._camList(); const c = cs[clamp(me.ci, 0, cs.length - 1)];
      if (c) { pos.set(c.x, c.y, c.z); fov = 78; const base = c.yaw; this.yaw = base + clamp(angD(this.yaw, base), -1.0, 1.0); this.pitch = clamp(this.pitch, -0.9, 0.5); yaw = this.yaw; pitch = this.pitch; }
    } else if (me && me.alive) {
      const eyeT = this.pred.crouch ? PLAYER.crouchEye : PLAYER.eye; this.camY += (eyeT - this.camY) * Math.min(1, dt * 12);
      const sp = Math.hypot(this.pred.vx, this.pred.vz); const moving = this.pred.ground ? Math.min(1, sp / 4.5) : 0; this.bobT += dt * (this.sprinting ? 11 : 8) * moving;
      const bobY = Math.sin(this.bobT * 2) * 0.014 * moving * (1 - this.adsK * 0.7), bobX = Math.cos(this.bobT) * 0.01 * moving * (1 - this.adsK * 0.7);
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);
      const bx = this.pred.x + this.err.x, by = this.pred.y + this.err.y + this.camY + bobY, bz = this.pred.z + this.err.z;
      // seitliche Lehnbewegung nicht durch Wände/Möbel schieben
      let off = this.lean * 0.34 + bobX;
      if (this.world && Math.abs(off) > 0.001) { const s = Math.sign(off), h = this.world.raycast(bx, by, bz, rx * s, 0, rz * s, Math.abs(off) + 0.16, b => b.k === 'glass'); if (h) off = s * Math.max(0, h.t - 0.16); }
      pos.set(bx + rx * off, by, bz + rz * off);
      roll = -this.lean * 0.14; this.adsK = this.adsK ?? 0;
      this.adsSmooth = (this.adsSmooth || 0) + ((this.mouse.r && document.pointerLockElement ? 1 : 0) - (this.adsSmooth || 0)) * Math.min(1, dt * 12);
      // Zielen: Optiken vergrößern wirklich (Zoom über Sichtfeld); Zielfernrohre blenden das Waffenmodell aus und zeigen ein Absehen
      const sc = SCOPES[this.currentWeaponId()], k = this.adsSmooth;
      this.scopeZoom = sc ? 1 + (sc.z - 1) * k : 1;
      if (sc) fov = 2 * Math.atan(Math.tan(fovBase * Math.PI / 360) / this.scopeZoom) * 180 / Math.PI; else fov = fovBase - k * (fovBase * 0.3);
      const ov = !!(sc && sc.ov && k > 0.9);
      this._ovWant = ov; this.vm.setVisible(!ov);
      { const wid0 = this.currentWeaponId(); if (wid0) { { const sk = normalizeLoadout((this.picks.get(this.me.id) || {}).sk); this.vm.setOp(this.opId, this.side); this.vm.setCosmetics(sk.wskin, sk.charm, sk.cskin); } this.vm.setWeapon(wid0); } else this.vm.setVisible(false); }
      if (G.flash) { G.flash.visible = !!this.flashlight; }
    } else {
      // Zuschauen
      const al = this._spectateList(); const t = al.length ? al[this.specIdx % al.length] : null;
      if (t && t.lastState) { const s = t.lastState; pos.set(s.x, s.y + ((s.f & 2) ? 1.1 : 1.65), s.z); yaw = s.yaw; pitch = s.pitch; this.specName = t.name; }
      else { pos.set(this.pred.x, this.pred.y + 2.0, this.pred.z); }
    }
    // Wackeln
    this.shake = Math.max(0, this.shake - dt * 2.5); const sh = this.shake * this.shake * 0.04; const tt = now * 0.05;
    if (window.__fc) { const f = window.__fc; pos.set(f.x, f.y, f.z); yaw = f.yaw || 0; pitch = f.pitch || 0; roll = 0; }  // Entwickler-Freikamera
    cam.position.copy(pos); cam.rotation.set(pitch + Math.sin(tt * 2.1) * sh, yaw + Math.cos(tt * 1.7) * sh, roll, 'YXZ');
    if (me && me.dev === 'drone') cam.rotation.set(pitch, yaw, 0, 'YXZ');
    this._scopeOverlay(this._ovWant);
    cam.fov = fov; cam.updateProjectionMatrix(); this.curPitch = pitch;
    const fwd = V3(0, 0, -1).applyEuler(cam.rotation); this.audio.setListener(pos, fwd);
    // Viewmodel
    if (this.vm.visible) {
      let wp = 0; if (this.world && me && me.alive) { const fd = V3(0, 0, -1).applyEuler(cam.rotation); const h = this.world.raycast(pos.x, pos.y, pos.z, fd.x, fd.y, fd.z, 1.1, b => b.k === 'glass'); if (h) wp = clamp((0.95 - h.t) / 0.55, 0, 1); }
      this._wp = (this._wp || 0) + (wp - (this._wp || 0)) * Math.min(1, dt * 14); this.vm.wallPush = this._wp;
      const sp = Math.hypot(this.pred.vx, this.pred.vz);
      this.vm.update(dt, { ads: this.mouse.r && !!document.pointerLockElement, sprint: this.sprinting, speed: sp, ground: this.pred.ground, rl: me ? me.rl : 0, lean: this.lean, crouch: this.pred.crouch, mx: this._mdx || 0, my: this._mdy || 0 });
      G.vmCamera.fov = 58; G.vmCamera.updateProjectionMatrix(); G.vmCamera.position.set(0, 0, 0); G.vmCamera.rotation.set(0, 0, 0);
      G.vmVisible = true;
    } else G.vmVisible = false;
    // Unschärfe/Hum
    this.audio.hum(!!(me && me.alive && me.dev), me && me.dev);
  }

  _camList() {
    const out = []; for (const [id, c] of this.camMeshes) out.push({ id, x: c.obj.position.x, y: c.obj.position.y, z: c.obj.position.z, yaw: c.base ? c.base.yaw : c.obj.rotation.y, name: c.base ? c.base.name : 'SENTRY', dis: c.dis });
    for (const [id, g] of this.gadgetMeshes) if (g.type === 'sentry' && g.side === 1) out.push({ id: 'g' + id, x: g.obj.position.x, y: g.obj.position.y, z: g.obj.position.z, yaw: g.obj.rotation.y, name: 'SENTRY', dis: g.dis });
    // Reihenfolge wie Server: Karten-Kameras zuerst, dann Sentries nach Gadget-ID
    out.sort((a, b) => { const ma = String(a.id).startsWith('m'), mb = String(b.id).startsWith('m'); if (ma !== mb) return ma ? -1 : 1; return String(a.id).localeCompare(String(b.id), undefined, { numeric: true }); });
    return out;
  }
  _spectateList() { return [...this.players.values()].filter(p => p.lastState && (p.lastState.f & 1) && p.model.side === this.side); }

  _updateEntities(dt, now) {
    for (const [id, m] of this.drones) {
      m.p.lerp(m.tgt, Math.min(1, dt * 12)); m.obj.position.copy(m.p); m.obj.visible = !(this.snap && this.snap.me.dev === 'drone' && id === this.me.id); m.obj.rotation.y = m.yaw; for (const r of m.obj.userData.rotors) r.rotation.y += dt * 60; m.obj.position.y += Math.sin(now * 0.004 + id) * 0.01;
      m.obj.visible = !(id === this.me.id && this.snap && this.snap.me.dev === 'drone');
    }
    for (const m of this.gadgetMeshes.values()) { const dis = m.dis > now; for (const led of m.obj.userData.leds || []) led.visible = !dis && (Math.floor(now / 400) % 2 === 0 || m.type === 'mine'); }
    for (const [id, c] of this.camMeshes) { const dis = c.dis > now; for (const led of c.obj.userData.leds || []) led.visible = !dis && Math.floor(now / 500) % 2 === 0; }
    for (const [id, s] of this.smokes) { s.t += dt; if (s.t < 16) { if (Math.random() < dt * 12) this.gfx.smokePuff(s.x, s.y, s.z, 3.2); } }
    // Ringe
    for (let i = this.sonarRings.length - 1; i >= 0; i--) { const r = this.sonarRings[i]; r.t += dt; if (r.t > 1) this.sonarRings.splice(i, 1); }
    for (let i = this.tracers.length - 1; i >= 0; i--) { const t = this.tracers[i]; t.t -= dt; t.m.material.opacity = Math.max(0, t.t / 0.07) * 0.9; if (t.t <= 0) { this.tracerGroup.remove(t.m); t.m.material.dispose(); this.tracers.splice(i, 1); } }
    this.pings = this.pings.filter(p => now - p.t < 9000);
  }

  _effects(dt) { if (this.flashT > 0) this.flashT -= dt; }

  mapMarkers() {
    const out = []; const mySide = this.side;
    out.push({ kind: 'me', x: this.pred.x, y: this.pred.y, z: this.pred.z, yaw: this.yaw, col: '#ffb020' });
    for (const p of this.players.values()) { const s = p.lastState; if (!s || !(s.f & 1)) continue; if (p.model.side === mySide) out.push({ kind: 'ally', x: s.x, y: s.y, z: s.z, col: '#3ddc84' }); else if (this.marked.has(s.id)) out.push({ kind: 'enemy', x: s.x, y: s.y, z: s.z, col: '#ff4d4d' }); }
    for (const [id, d] of this.drones) if (d.side === mySide) out.push({ kind: 'drone', x: d.p.x, y: d.p.y, z: d.p.z, col: '#30d0ff' });
    if (mySide === 1) for (const c of this._camList()) out.push({ kind: 'cam', x: c.x, y: c.y, z: c.z, col: '#7dffb0' });
    for (const p of this.pings) out.push({ kind: 'ping', x: p.x, y: p.y, z: p.z, col: '#ffb020' });
    return out;
  }

  _hud(dt, me) {
    const hud = this.hud, now = performance.now(); const W = this.world; const mySide = this.side;
    const roster = []; for (const [id, r] of this.roster) { const pk = this.picks.get(id); if (!pk || pk.side !== mySide) continue; const s = this.snap && this.snap.n.find(p => p.i === id); roster.push({ id, name: r.name, op: pk.op, hp: s ? s.hp : 100, mhp: pk.op ? OPERATORS[pk.op].hp : 100, alive: s ? !!(s.f & 1) : true }); }
    const dev = me && me.dev; const wid = this.currentWeaponId(); const w = WEAPONS[wid];
    let gap = 6; if (w && me) { const base = this.mouse.r ? w.ads : w.hip; gap = 4 + base * 6 + Math.hypot(this.pred.vx, this.pred.vz) * 1.3 + this.vm.p.kick * 400; }
    // Interaktions-Hinweise
    let prompt = ''; if (me && me.alive && !dev && this.phase === 'action') prompt = this._prompt(me);
    const left = mySide === 0 ? 0 : 1; const sL = this.score[this.swapped ? 1 : 0] * 0, a = this.score[0], b = this.score[1];
    // Links = eigenes Team
    const myTeam = (mySide ^ (this.swapped ? 1 : 0)); const scoreL = this.score[myTeam], scoreR = this.score[1 - myTeam];
    const f = {
      keys: { g1: this.K('g1'), g2: this.K('g2'), build: this.K('build'), device: this.K('device') }, tl: this.tl, phase: this.phase, scoreL, scoreR, colL: SIDE_COL[mySide], colR: SIDE_COL[1 - mySide], cap: this.snap ? this.snap.cap : 0, capState: this.snap ? this.snap.cs : 0, siteName: this.siteName,
      phaseLabel: { warm: 'VORBEREITUNG', pick: 'OPERATOR-AUSWAHL', action: mySide === 0 ? 'ANGRIFF' : 'VERTEIDIGUNG', roundend: 'RUNDE BEENDET' }[this.phase] || '',
      roster, me, op: this.opId, weapon: wid, side: mySide, reload: me && me.rl > 0 ? 1 - me.rl / this.reloadTotal : 0, gap, showCross: !!(me && me.alive && !dev && this.phase !== 'pick'), prompt,
      build: me && me.bp > 0 ? me.bp : 0, device: dev, jam: dev === 'drone' && me.dr && me.dr.j, flash: this.flashT > 0 ? Math.min(1, this.flashT / Math.max(0.3, this.flashMax || 1) * 1.2) : 0,
      deviceLabel: dev === 'drone' ? `AUFKLÄRUNGSDROHNE<small>${this.K('forward')}${this.K('left')}${this.K('back')}${this.K('right')} Fliegen · ${this.K('jump')}/${this.K('crouch')} Höhe · ${this.K('fire')} Gegner markieren · ${this.K('device')} Beenden</small>` : dev === 'cam' ? `${(this._camList()[clamp(me.ci, 0, 99)] || {}).name || 'KAMERA'} · ${me.ci + 1}/${this._camList().length}<small>Maus: Schwenken · ${this.K('leanL')}/${this.K('leanR')}: Kamera wechseln · ${this.K('device')} Beenden</small>` : '',
      spec: this.specName ? `ZUSCHAUEN: ${esc(this.specName)}<small>Klick: nächster Spieler</small>` : (me && !me.alive && this.phase !== 'pick' ? 'AUSGESCHIEDEN' : ''),
      hint: this.phase === 'pick' ? '' : '',
    };
    hud.update(f);
    // Overlay-Canvas
    this._overlay(me, now);
    if (this.sb && now - (this._sbT || 0) > 400) { this._sbT = now; hud.scoreboard(this.stats.length ? this.stats : [], this.me.id, this.score, { round: this.round, mapName: this.mapName, teamNames: this.teamNames() }); }
    if (this.mapOpen && now - (this._mapT || 0) > 100) { this._mapT = now; hud.drawMap(this); }
  }
  teamNames() { return this.swapped ? [TEAM_NAMES[1], TEAM_NAMES[0]] : [TEAM_NAMES[0], TEAM_NAMES[1]]; }

  _prompt(me) {
    const W = this.world, p = this.pred, yaw = this.yaw; const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    // Tür in der Nähe?
    let best = null, bs = -1;
    for (const o of W.openings) { if (Math.abs(o.y + 1.2 - (p.y + 1.6)) > 2.2) continue; const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz); if (d > 2.3) continue; const dot = (dx * fx + dz * fz) / Math.max(d, 0.01); if (dot < 0.55) continue; const sc = dot - d * 0.15; if (sc > bs) { bs = sc; best = o; } }
    const side = this.side;
    if (best) {
      if (best.t === 'door' && !best.destroyed && !best.barr) return `[${this.K('use')}] Tür ${best.open ? 'schließen' : 'öffnen'}` + (side === 1 && me.br > 0 ? ` · [${this.K('build')}] halten: Barrikade` : '');
      if (best.barr && side === 1) return `[${this.K('use')}] Barrikade entfernen`;
      if (!best.barr && side === 1 && me.br > 0 && !best.destroyed) return `[${this.K('build')}] halten: Barrikade errichten`;
      if (best.barr && side === 0) return `[${this.K('melee')}] Barrikade zerstören`;
    }
    // Wand zum Verstärken
    if (side === 1 && this.phase === 'action' && me.rf > 0) {
      const d = V3(0, 0, -1).applyEuler(this.camera.rotation); const eye = this.camera.position; const h = W.raycast(eye.x, eye.y, eye.z, d.x, d.y, d.z, 3.0, b => b.k === 'glass');
      if (h && h.box.k === 'panel' && !W.units[h.box.unit].rf) return `[${this.K('build')}] halten: Wand verstärken`;
    }
    return '';
  }

  _overlay(me, now) {
    const c = this.hud.ctx, cv = this.hud.cv; c.clearRect(0, 0, cv.width, cv.height); if (!me) return;
    const cam = this.camera; const w = cv.width, h = cv.height;
    const proj = (x, y, z) => { const v = V3(x, y, z).project(cam); if (v.z > 1) return null; return [(v.x * 0.5 + 0.5) * w, (-v.y * 0.5 + 0.5) * h, v.z]; };
    const eye = cam.position; const mySide = this.side; c.font = '600 13px Bahnschrift, Arial'; c.textAlign = 'center';
    const icon = (x, y, col, label, dist, shape) => {
      c.save(); c.translate(x, y); c.fillStyle = col; c.strokeStyle = 'rgba(0,0,0,.85)'; c.lineWidth = 2;
      c.beginPath(); if (shape === 'tri') { c.moveTo(0, 8); c.lineTo(8, -6); c.lineTo(-8, -6); } else { c.moveTo(0, -9); c.lineTo(8, 0); c.lineTo(0, 9); c.lineTo(-8, 0); } c.closePath(); c.stroke(); c.fill();
      c.fillStyle = '#fff'; c.shadowColor = '#000'; c.shadowBlur = 4; if (label) c.fillText(label + (dist ? ` ${Math.round(dist)}m` : ''), 0, shape === 'tri' ? -12 : -14); c.restore();
    };
    // Markierte Gegner (durch Wände)
    for (const p of this.players.values()) {
      const s = p.lastState; if (!s || !(s.f & 1)) continue; const pk = this.picks.get(s.id);
      const d = Math.hypot(s.x - eye.x, s.y - eye.y, s.z - eye.z);
      if (pk.side !== mySide && this.marked.has(s.id)) { const q = proj(s.x, s.y + 2.2, s.z); if (q) icon(q[0], q[1], '#ff4d4d', '', d, 'tri'); }
      else if (pk.side === mySide && d > 4) { const q = proj(s.x, s.y + 2.1, s.z); if (q) { c.save(); c.fillStyle = 'rgba(61,220,132,.9)'; c.beginPath(); c.moveTo(q[0], q[1] + 6); c.lineTo(q[0] + 5, q[1] - 3); c.lineTo(q[0] - 5, q[1] - 3); c.fill(); c.restore(); } }
    }
    // Pings
    for (const p of this.pings) { const q = proj(p.x, p.y, p.z); const d = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z); if (q) { const a = 1 - (now - p.t) / 9000; c.globalAlpha = Math.max(0.3, a); icon(q[0], q[1], '#ffb020', 'PING', d); c.globalAlpha = 1; } }
    // Ziel
    if (this.site && this.phase === 'action') { const q = proj(this.site.x, this.site.y + 1.2, this.site.z); const d = Math.hypot(this.site.x - eye.x, this.site.y - eye.y, this.site.z - eye.z); if (q) { c.save(); c.translate(q[0], q[1]); c.strokeStyle = '#ffb020'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 12, 0, 7); c.stroke(); c.fillStyle = '#ffb020'; c.fillText(this.siteName + ' ' + Math.round(d) + 'm', 0, -20); c.restore(); } }
    // Sonar-Ringe
    for (const r of this.sonarRings) { const q = proj(r.x, r.y, r.z); if (q) { c.strokeStyle = `rgba(48,208,255,${1 - r.t})`; c.lineWidth = 2; c.beginPath(); c.arc(q[0], q[1], r.t * 160, 0, 7); c.stroke(); } }
    // Kameras (Verteidiger) – Markierungen im Bild
    if (me.dev === 'cam') { c.strokeStyle = 'rgba(125,255,176,.6)'; c.lineWidth = 2; c.strokeRect(40, 40, w - 80, h - 80); }
  }
}
function angD(a, b) { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }
