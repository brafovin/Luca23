// STRYKE – Raum: Lobby, Match, Runden, Simulation (autoritativ)
import { World } from '../shared/world.js';
import { getNav } from '../shared/nav.js';
import { stepPlayer, newMoveState, stepFly, stepDrone, findDroneSpot } from '../shared/move.js';
import { moveMul, WEAPONS, OPERATORS, OP_LIST, opsOfTeam, RULES, HP_SCALE, PLAYER, BOT_NAMES, clamp, TEAM_ATK, TEAM_DEF } from '../shared/data.js';
import { MAP_IDS } from '../shared/maps.js';
import { Bot } from './bot.js';
import { ITEM } from '../shared/shop.js';

const DT = 1 / 30;
const r2 = v => Math.round(v * 100) / 100;
const fwd = (yaw, pitch) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];

// Vom Server gesetzt (Konto-System): (acctId, key, info) => Belohnung | null. Fehlt im Browser-Solo-Modus.
export const hooks = { award: null, match: null };
const MM_WAIT = 12, MM_MIN_LEFT = 4;   // Matchmaking: Start nach 12 s (oder sofort bei voller Lobby); neue Spieler verkürzen nicht unter 4 s
const WARM_ACTIONS = new Set(['reload', 'w0', 'w1', 'emote', 'use', 'ping']);

export class Room {
  constructor(code, onEmpty) {
    this.code = code; this.onEmpty = onEmpty; this.kind = 'group'; this.mmT = 0; this._mmSec = -1;
    this.players = new Map(); this.nextId = 1; this.host = null;
    this.state = 'lobby'; this.mapId = 'villa'; this.world = null;
    this.phase = 'lobby'; this.phaseT = 0; this.round = 0; this.swapped = false; this.score = [0, 0];
    this.time = 0; this.gadgets = new Map(); this.projs = []; this.nextGid = 1;
    this.evq = []; this.worldLog = []; this.noises = []; this.marks = [new Map(), new Map()];
    this.snapAcc = 0; this.capture = 0; this.site = null; this.siteIdx = 0; this.roundResult = null;
    this.interval = setInterval(() => this.tick(DT), 1000 / 30);
    this.lastTick = Date.now();
  }

  // ------------------------------------------------------------------ Verwaltung
  picksMsg() { return { t: 'picks', picks: [...this.players.values()].map(q => ({ id: q.id, op: q.op, side: q.side, sk: q.sk || null })) }; }
  humans() { return [...this.players.values()].filter(p => !p.bot); }
  send(p, msg) { if (p.ws && p.ws.readyState === 1) p.ws.send(JSON.stringify(msg)); }
  broadcast(msg, filter) { const s = JSON.stringify(msg); for (const p of this.players.values()) if (!p.bot && p.ws.readyState === 1 && (!filter || filter(p))) p.ws.send(s); }

  // Leere Zeichenkette = Beitritt möglich, sonst der Grund (wird dem Spieler angezeigt)
  joinError() {
    if (this.state === 'lobby') {
      const n = [0, 0]; for (const q of this.players.values()) n[q.team]++;
      if (this.humans().length >= 10 || (n[0] >= 5 && n[1] >= 5)) return 'Die Gruppe ist voll (max. 10 Spieler).';
      return '';
    }
    return [...this.players.values()].some(q => q.bot) ? '' : 'Das Match läuft bereits und ist voll.';
  }

  addHuman(ws, name) {
    const id = this.nextId++;
    const p = this.mkPlayer(id, name, false); p.ws = ws; ws.pid = id;
    // Team: weniger besetztes Team
    const cnt = [0, 0]; for (const q of this.players.values()) if (!q.bot || this.state === 'lobby') cnt[q.team]++;
    // Gruppen (Freunde) starten im selben Team (Team A, bis es voll ist); Matchmaking verteilt ausgeglichen
    p.team = cnt[0] >= 5 ? 1 : cnt[1] >= 5 ? 0 : (this.kind === 'group' && this.state === 'lobby') ? 0 : cnt[0] <= cnt[1] ? 0 : 1;
    if (this.kind === 'mm' && this.state === 'lobby') this.mmT = this.mmT > 0 ? Math.max(this.mmT, MM_MIN_LEFT) : MM_WAIT;
    if (this.state === 'match') {
      // Drop-in: ersetzt einen Bot im kleineren Team
      const cand = [...this.players.values()].filter(q => q.bot);
      const cnth = [0, 0]; for (const q of this.players.values()) if (!q.bot) cnth[q.team]++;
      const team = cnth[0] <= cnth[1] ? 0 : 1;
      const bot = cand.find(q => q.team === team) || cand[0];
      if (!bot) { return null; }
      this.players.delete(bot.id);
      Object.assign(p, { team: bot.team, side: bot.side, op: bot.op, ms: bot.ms, alive: bot.alive, hp: bot.hp, maxhp: bot.maxhp, weapons: bot.weapons, cur: bot.cur, g1: bot.g1, g2: bot.g2, rf: bot.rf, barr: bot.barr, yaw: bot.yaw, kills: bot.kills, deaths: bot.deaths, pts: bot.pts, hs: bot.hs, drone: bot.drone, drop: true }); p.rs.k0 = p.kills; p.rs.h0 = p.hs;
      if (p.drone) p.drone.owner = p.id;
    }
    this.players.set(id, p);
    if (!this.host) this.host = id;
    return p;
  }
  mkPlayer(id, name, bot) {
    return { id, name: String(name || 'Spieler').slice(0, 16), bot, team: 0, side: 0, op: null, ready: false, alive: false, hp: 100, maxhp: 100,
      ms: newMoveState(), yaw: 0, pitch: 0, lean: 0, weapons: [], cur: 0, g1: null, g2: null, rf: 0, barr: 0, kills: 0, deaths: 0, pts: 0, hs: 0, cmds: [], budget: 0.3, lastSeq: 0,
      clock: 0, nextFire: 0, reloadEnd: 0, swapEnd: 0, meleeEnd: 0, fireHeld: false, bloom: 0, device: null, camIdx: 0, drone: null, flashT: 0, buildT: 0, buildKey: '', bp: 0,
      acct: null, sk: null, rs: { k0: 0, h0: 0, marks: 0, rf: 0, act: 0 }, gadT: 0, lastHit: 0, firing: 0, ai: bot ? new Bot() : null, speed: 0, ping: 0, effects: {}, stimBusy: 0 };
  }
  removePlayer(id) {
    const p = this.players.get(id); if (!p) return;
    if (this.state === 'match' && !p.bot) {
      // durch Bot ersetzen
      const b = this.mkPlayer(this.nextId++, p.name + ' (Bot)', true); Object.assign(b, { team: p.team, side: p.side, op: p.op, ms: p.ms, alive: p.alive, hp: p.hp, maxhp: p.maxhp, weapons: p.weapons, cur: p.cur, g1: p.g1, g2: p.g2, rf: p.rf, barr: p.barr, yaw: p.yaw, pitch: p.pitch, kills: p.kills, deaths: p.deaths, pts: p.pts, hs: p.hs, drone: p.drone });
      if (b.drone) b.drone.owner = b.id;
      this.players.delete(id); this.players.set(b.id, b);
    } else this.players.delete(id);
    if (this.host === id) { const h = this.humans()[0]; this.host = h ? h.id : null; }
    if (!this.humans().length) { this.destroy(); return; }
    this.sendRoom();
  }
  destroy() { clearInterval(this.interval); this.onEmpty && this.onEmpty(this); }

  roomInfo() {
    return { t: 'room', code: this.code, host: this.host, map: this.mapId, state: this.state, kind: this.kind, mmT: this.kind === 'mm' && this.state === 'lobby' && this.mmT > 0 ? Math.max(0, Math.ceil(this.mmT)) : -1,
      maps: MAP_IDS.map(id => ({ id, name: World.nameOf(id) })),
      players: [...this.players.values()].map(p => ({ id: p.id, name: p.name, team: p.team, bot: p.bot, op: p.op, ready: p.ready, k: p.kills, d: p.deaths, pts: p.pts })) };
  }
  sendRoom() { this.broadcast(this.roomInfo()); }

  onMessage(p, m) {
    switch (m.t) {
      case 'in': { if (Array.isArray(m.c)) for (const c of m.c.slice(0, 12)) p.cmds.push(c); if (p.cmds.length > 40) p.cmds.splice(0, p.cmds.length - 40); break; }
      case 'team': if (this.state === 'lobby') { const team = m.team === 1 ? 1 : 0; const n = [...this.players.values()].filter(q => q.team === team && q.id !== p.id).length; if (n < 5 && p.team !== team) { p.team = team; this.sendRoom(); } } break;
      case 'kick': if (this.state === 'lobby' && p.id === this.host) { const t = this.players.get(+m.id); if (t && !t.bot && t.id !== p.id) { this.send(t, { t: 'kicked' }); if (t.ws) t.ws.room = null; this.players.delete(t.id); this.sendRoom(); } } break;
      case 'host': if (this.state === 'lobby' && p.id === this.host) { const t = this.players.get(+m.id); if (t && !t.bot && t.id !== p.id) { this.host = t.id; this.sendRoom(); } } break;
      case 'map': if (this.state === 'lobby' && p.id === this.host && MAP_IDS.includes(m.map) && m.map !== this.mapId) { this.mapId = m.map; this.sendRoom(); } break;
      case 'start': if (this.state === 'lobby' && p.id === this.host) this.startMatch(); break;
      case 'pick': this.pickOp(p, m.op); break;
      case 'ready': if (this.phase === 'pick') { p.ready = true; if (this.humans().every(h => h.ready)) this.phaseT = Math.min(this.phaseT, 0.3); } break;
      case 'dbg': if (typeof process !== 'undefined' && process.env && process.env.FP_DEBUG) { if (m.pos) { p.ms.x = m.pos[0]; p.ms.y = m.pos[1]; p.ms.z = m.pos[2]; } if (m.phase) { this.phaseT = 0.01; } if (m.hp) p.hp = m.hp; } break;
      case 'chat': { const text = String(m.text || '').slice(0, 120); if (!text) break; if (this.state === 'match' && m.team) this.broadcast({ t: 'chat', from: p.name, text, team: true, side: p.side }, q => q.side === p.side); else this.broadcast({ t: 'chat', from: p.name, text }); break; }
      case 'lobby': if (this.state === 'match' && p.id === this.host && m.back) { this.endMatch(true); } break;
    }
  }

  pickOp(p, op) {
    if (this.phase !== 'pick' || !OPERATORS[op] || OPERATORS[op].team !== p.side) return;
    for (const q of this.players.values()) if (q.id !== p.id && q.side === p.side && q.op === op) return;
    p.op = op; this.broadcast(this.picksMsg());
  }

  // ------------------------------------------------------------------ Match
  startMatch() {
    this.world = new World(this.mapId); this.nav = getNav(this.world);
    // Bots auffüllen
    for (let t = 0; t < 2; t++) {
      let n = [...this.players.values()].filter(p => p.team === t).length;
      while (n < 5) { const b = this.mkPlayer(this.nextId++, BOT_NAMES[(this.nextId * 7) % BOT_NAMES.length], true); b.team = t; b.ready = true; this.players.set(b.id, b); n++; }
    }
    this.state = 'match'; this.round = 0; this.score = [0, 0]; this.swapped = false; this.matchId = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    for (const p of this.players.values()) { p.kills = p.deaths = p.pts = p.hs = 0; p.op = null; p.mr = 0; }
    this.broadcast({ t: 'match', map: this.mapId, name: this.world.meta.name });
    this.sendRoom();
    this.startRound();
  }

  endMatch(force) {
    const w = this.score[0] > this.score[1] ? 0 : this.score[1] > this.score[0] ? 1 : -1;
    // Sieg/Niederlage für die Spielerstatistik: nur reguläres Ende, kein Unentschieden, nur wer mindestens 2 Runden aktiv mitgespielt hat
    if (!force && w !== -1 && hooks.match) for (const p of this.humans()) { if (p.acct && (p.mr || 0) >= 2) { try { hooks.match(p.acct, `${this.matchId}|m|${p.acct}`, { won: p.team === w }); } catch (e) { console.error('[match]', e); } } }
    this.broadcast({ t: 'matchend', winner: w, score: this.score, force: !!force, players: [...this.players.values()].map(p => ({ id: p.id, name: p.name, team: p.team, k: p.kills, d: p.deaths, pts: p.pts, bot: p.bot })) });
    // Bots entfernen, zurück in die Lobby
    for (const p of [...this.players.values()]) { if (p.bot) this.players.delete(p.id); else { p.ready = false; p.op = null; p.alive = false; } }
    this.state = 'lobby'; this.phase = 'lobby'; this.gadgets.clear(); this.projs.length = 0;
    if (this.kind === 'mm') { this.kind = 'group'; this.mmT = 0; }   // nach dem Match bleibt die Runde als Gruppe zusammen (kein automatischer Neustart)
    if (!this.humans().length) return this.destroy();
    this.sendRoom();
  }

  phaseStart() { return 0; }
  sideOf(team) { return (team ^ (this.swapped ? 1 : 0)) === 0 ? TEAM_ATK : TEAM_DEF; }

  startRound() {
    this.round++;
    if (this.round === RULES.swapAfter + 1) this.swapped = true;
    this.callouts = [new Map(), new Map()]; this.world.reset(); this.worldLog = []; this.gadgets.clear(); this.projs.length = 0; this.marks = [new Map(), new Map()]; this.capture = 0; this.roundResult = null; this.noises = [];
    this.siteIdx = Math.floor(Math.random() * this.world.meta.sites.length); this.site = this.world.meta.sites[this.siteIdx];
    for (const p of this.players.values()) {
      const side = this.sideOf(p.team);
      if (p.op && OPERATORS[p.op].team !== side) p.op = null;
      p.side = side; p.ready = !!p.bot; p.alive = false; p.rs = { k0: p.kills, h0: p.hs, marks: 0, rf: 0, act: 0 };
    }
    for (const p of this.players.values()) if (p.bot) p.op = null;
    this.broadcast({ t: 'round', round: this.round, score: this.score, swapped: this.swapped, site: this.siteIdx, siteName: this.site.name, map: this.mapId });
    this.enterPick();
  }

  enterPick() {
    this.setPhase('pick', RULES.pickTime);
    this.broadcast(this.picksMsg());
    // Spieler vorab platzieren
    this.spawnAll(true);
  }

  // Vorbereitungsphase (15 s, serverseitig) – die einzige Phase zwischen Operator-Wahl und Kampfrunde:
  // alle Spieler laufen frei im Freien, alle Gebäudeeingänge sind gesperrt, Waffen und Schaden sind aus.
  // Danach beginnt sofort die Kampfrunde (Bewegung bleibt bis zum Rundenende frei).
  beginWarm() {
    this.assignOps();                                  // nicht gewählte Operatoren zuteilen (Bots + untätige Spieler)
    this.broadcast(this.picksMsg());
    const sp = this.world.meta.attackerSpawns, all = [...this.players.values()];
    all.forEach((p, i) => {
      this.applyLoadout(p); p.ready = false; p.drone = null;
      const s = sp[i % sp.length], k = Math.floor(i / sp.length), a = k * 1.3;
      this.placePlayer(p, s.x + Math.cos(s.yaw) * a, s.y, s.z + Math.sin(s.yaw) * a, s.yaw);
    });
    this.broadcast({ t: 'loadout' });
    this.setGates(true);
    this.setPhase('warm', RULES.warmTime);
  }

  endWarm() {
    this.setGates(false);
    this.spawnAll(false);                              // Angreifer an ihre Startpunkte, Verteidiger ins Gebäude
    for (const p of this.players.values()) { this.applyLoadout(p); p.ready = false; p.cmds = []; }
    this.broadcast({ t: 'loadout' });
    for (const p of this.players.values()) if (p.bot) p.ai.onPrep(this, p);   // Bots (Verteidiger) verstärken automatisch
    this.beginAction();
  }

  // Eingänge sperren/freigeben. Das Ereignis geht an alle Clients; im Weltprotokoll bleibt nur der aktuelle Zustand,
  // damit Spieler, die später beitreten, die Sperren ebenfalls bekommen.
  setGates(on) {
    const e = { e: 'gt', on: !!on };
    this.world.apply(e); this.ev(e, null);
    this.worldLog = this.worldLog.filter(x => x.e !== 'gt');
    if (on) this.worldLog.push(e);
  }

  assignOps() {
    for (const side of [0, 1]) {
      const list = [...this.players.values()].filter(p => p.side === side);
      for (const p of list) if (!p.op || (OPERATORS[p.op] && OPERATORS[p.op].team !== side)) {
        const free = opsOfTeam(side).filter(o => !list.some(q => q.op === o)); p.op = free[Math.floor(Math.random() * free.length)];
      }
    }
  }

  setPhase(ph, dur) {
    this.phase = ph; this.phaseT = dur; this.broadcast({ t: 'phase', phase: ph, dur, round: this.round, score: this.score });
  }

  // Startpunkte: Angreifer bevorzugt an Punkten ohne Sichtlinie zu den Verteidiger-Startpunkten (kein Spawn-Beschuss), in zufälliger Reihenfolge;
  // Verteidiger nehmen zufällige Startpunkte des Ziels (nie dieselbe Stelle doppelt) und schauen zum Zugang der Angreifer.
  spawnAll(preview) {
    const sh = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const atk = sh([...this.players.values()].filter(p => p.side === TEAM_ATK)), def = sh([...this.players.values()].filter(p => p.side === TEAM_DEF));
    const W = this.world, sp = this.world.meta.attackerSpawns, dsp = this.site.spawns;
    const exposed = s => dsp.some(d => Math.hypot(s.x - d[0], s.z - d[2]) < 40 && W.los(s.x, 1.6, s.z, d[0], d[1] + 1.6, d[2]));
    const safe = sh(sp.filter(s => !exposed(s))), risky = sh(sp.filter(s => exposed(s))), order = safe.concat(risky);
    atk.forEach((p, i) => { const s = order[i % order.length]; const o = Math.floor(i / order.length) * 1.2; this.placePlayer(p, s.x + o, s.y, s.z, s.yaw); });
    const cx = sp.reduce((a, s) => a + s.x, 0) / sp.length, cz = sp.reduce((a, s) => a + s.z, 0) / sp.length;
    const spots = sh(dsp);
    def.forEach((p, i) => {
      const s = spots[i % spots.length], k = Math.floor(i / spots.length); let x = s[0], z = s[2];
      if (k) { x += Math.cos(k * 2.1) * 1.3; z += Math.sin(k * 2.1) * 1.3; }   // mehr Verteidiger als Startpunkte: seitlich versetzt
      const face = Math.atan2(-(cx - x), -(cz - z)) + (Math.random() - 0.5) * 1.2;
      this.placePlayer(p, x, s[1], z, face);
    });
  }
  placePlayer(p, x, y, z, yaw) { p.ms = newMoveState(x, y, z); p.yaw = yaw; p.pitch = 0; p.alive = true; p.hp = p.maxhp || 100; p.visible = true; p.device = null; }

  applyLoadout(p) {
    const op = OPERATORS[p.op || opsOfTeam(p.side)[0]]; p.op = op.id;
    p.maxhp = Math.round(op.hp * HP_SCALE * (p.bot && this.ht && this.ht.size === 1 && this.ht.has(p.team) ? 1.2 : 1)); p.hp = p.maxhp;   // Mitspieler-Bots: +20 % Lebenspunkte (überleben den ersten Kontakt) p.alive = true; p.cur = 0;
    p.weapons = [op.primary, op.secondary].map(id => ({ id, ammo: WEAPONS[id].mag, reserve: WEAPONS[id].reserve }));
    p.g1 = { id: op.g1[0], n: op.g1[1] }; p.g2 = { id: op.g2[0], n: op.g2[1] };
    p.rf = p.side === TEAM_DEF ? (op.rf || 2) : 0; p.barr = p.side === TEAM_DEF ? 3 : 0;
    p.device = null; p.flashT = 0; p.reloadEnd = 0; p.nextFire = 0; p.swapEnd = 0; p.buildT = 0; p.effects = {}; p.fireHeld = false; p.bloom = 0; p.chargeId = 0;
    p.ms.slow = 1; p.ms.vx = p.ms.vz = p.ms.vy = 0; p.camIdx = 0;
    if (p.side === TEAM_ATK) {
      const m = p.ms; p.drone = { x: m.x + Math.sin(p.yaw) * -1.2, y: m.y + 0.5, z: m.z - Math.cos(p.yaw) * 1.2, yaw: p.yaw, pitch: 0, hp: 25, alive: true, owner: p.id, off: 0, vx: 0, vy: 0, vz: 0 };
      // Drohne in freier Position starten (nie in Möbeln/Wänden)
      const spot = findDroneSpot(this.world, m.x, m.y, m.z); p.drone.x = spot.x; p.drone.y = spot.y; p.drone.z = spot.z;
    } else p.drone = null;
  }

  beginAction() { this.setPhase('action', RULES.actionTime); }

  endRound(winSide, reason) {
    if (this.phase === 'roundend') return;
    const winTeam = winSide === TEAM_ATK ? (this.swapped ? 1 : 0) : (this.swapped ? 0 : 1);
    this.score[winTeam]++;
    this.roundResult = { winSide, winTeam, reason };
    this.setPhase('roundend', RULES.endTime);
    this.broadcast({ t: 'roundend', winSide, winTeam, reason, score: this.score, players: this.scoreRows() });
    this.awardRound(winSide);
  }

  // Belohnungen: ausschließlich hier aus dem autoritativen Rundenergebnis berechnet (der Client kann nichts melden)
  awardRound(winSide) {
    if (!hooks.award || this.solo && false) return;
    for (const p of this.humans()) {
      if (!p.acct || p.rs.act < 4) continue;                         // nur wer tatsächlich mitgespielt hat
      p.mr = (p.mr || 0) + 1;                                        // aktiv gespielte Runden dieses Matches
      const info = { won: p.side === winSide, kills: p.kills - p.rs.k0, heads: p.hs - p.rs.h0, marks: p.rs.marks, rf: p.rs.rf };
      let r = null; try { r = hooks.award(p.acct, `${this.matchId}|${this.round}|${p.acct}`, info); } catch (e) { console.error('[award]', e); }
      if (r) this.send(p, { t: 'award', ...r, won: info.won, kills: info.kills });
    }
  }
  scoreRows() { return [...this.players.values()].map(p => ({ id: p.id, name: p.name, team: p.team, side: p.side, op: p.op, k: p.kills, d: p.deaths, pts: p.pts, bot: p.bot, alive: p.alive })); }

  checkRoundEnd() {
    if (this.phase !== 'action') return;
    const alive = [0, 0]; for (const p of this.players.values()) if (p.alive) alive[p.side]++;
    if (this.phase === 'action') {
      if (!alive[TEAM_DEF]) return this.endRound(TEAM_ATK, 'Alle Verteidiger ausgeschaltet');
      if (!alive[TEAM_ATK]) return this.endRound(TEAM_DEF, 'Alle Angreifer ausgeschaltet');
    }
  }

  // ------------------------------------------------------------------ Tick
  tick(dt) {
    const now = Date.now(); const real = Math.min(0.1, (now - this.lastTick) / 1000); this.lastTick = now;
    if (this.state === 'lobby' && this.kind === 'mm' && this.humans().length) {   // Matchmaking-Lobby: Countdown, dann Start (Rest füllen Bots)
      this.mmT -= dt; const sec = Math.max(0, Math.ceil(this.mmT));
      if (sec !== this._mmSec) { this._mmSec = sec; this.sendRoom(); }
      if (this.mmT <= 0 || this.humans().length >= 10) { this.mmT = 0; this.startMatch(); }
    }
    if (this.state !== 'match') { return; }
    this.time += dt;
    // Phasen
    this.phaseT -= dt;
    if (this.phaseT <= 0) {
      if (this.phase === 'pick') this.beginWarm();
      else if (this.phase === 'warm') this.endWarm();
      else if (this.phase === 'action') this.endRound(TEAM_DEF, 'Zeit abgelaufen');
      else if (this.phase === 'roundend') {
        const need = RULES.roundsToWin;
        if (this.score[0] >= need || this.score[1] >= need || this.round >= RULES.maxRounds) return this.endMatch();
        this.startRound();
      }
    }
    // Teamwissen: Menschen, Drohnen-Markierungen und Bots melden gesehene Gegner (Bots reagieren darauf – gemeinsame Aufklärung)
    this.ht = new Set(this.humans().map(h => h.team));
    this._coT = (this._coT || 0) - dt; if (this._coT <= 0) { this._coT = 0.4; this.updateCallouts(); }
    // Spieler
    this.pathBudget = 1; this.coverBudget = 2;   // Wegsuchen / Deckungssuchen pro Tick (siehe bot.js)
    for (const p of this.players.values()) {
      p.budget = Math.min(0.5, p.budget + real);
      if (p.bot) { if (p.alive && this.phase !== 'warm') this.botTick(p, dt); }
      else this.processCmds(p);
      if (p.alive) this.updatePlayer(p, dt);
    }
    this.updateProjectiles(dt);
    this.updateGadgets(dt);
    this.updateCameras(dt);
    this.updateCapture(dt);
    this.checkRoundEnd();
    this.flushEvents();
    this.snapAcc += dt; this.statsT = (this.statsT || 0) + dt; if (this.statsT > 1.5) { this.statsT = 0; this.broadcast({ t: 'stats', rows: this.scoreRows() }); }
    if (this.snapAcc >= 0.05) { this.snapAcc = 0; this.sendSnapshots(); }
  }

  // Gesehene Gegner je Seite: callouts[seite] = Map(gegnerId → {x,y,z,t}); Bots lesen daraus, Menschen und Drohnenmarkierungen liefern Daten
  updateCallouts() {
    if (this.phase !== 'action') return; const W = this.world, T = this.time;
    if (!this.callouts) this.callouts = [new Map(), new Map()];
    for (const m of this.callouts) for (const [id, c] of m) if (T - c.t > 6) m.delete(id);
    for (const h of this.humans()) {
      if (!h.alive) continue; const ex = h.ms.x, ey = this.eye(h), ez = h.ms.z;
      for (const q of this.players.values()) {
        if (!q.alive || q.side === h.side || Math.hypot(q.ms.x - ex, q.ms.z - ez) > 45) continue;
        if (W.los(ex, ey, ez, q.ms.x, q.ms.y + 1.4, q.ms.z)) this.callouts[h.side].set(q.id, { x: q.ms.x, y: q.ms.y, z: q.ms.z, t: T });
      }
    }
    for (const side of [0, 1]) for (const [id] of this.marks[side]) { const q = this.players.get(id); if (q && q.alive) this.callouts[side].set(id, { x: q.ms.x, y: q.ms.y, z: q.ms.z, t: T }); }
  }

  botTick(p, dt) {
    const cmd = p.ai.think(this, p, dt);
    if (cmd) this.applyCmd(p, cmd, true);
  }

  processCmds(p) {
    const list = p.cmds; p.cmds = [];
    for (const c of list) {
      if (typeof c.s !== 'number' || c.s <= p.lastSeq - 0) { if (c.s <= p.lastSeq) continue; }
      const dt = clamp(+c.dt || 0.016, 0.001, 0.05);
      if (p.budget < dt) { p.lastSeq = c.s; continue; }    // Speedhack-Schutz
      p.budget -= dt; c.dt = dt;
      p.lastSeq = c.s;
      if (p.alive) this.applyCmd(p, c, false);
    }
  }

  // Waffen, Nahkampf, Wurf-/Kampfgadgets und jeglicher Schaden sind nur in der Kampfrunde aktiv.
  combatLive() { return this.phase === 'action'; }

  frozen() { return this.phase === 'pick'; }

  applyCmd(p, c, isBot) {
    const dt = c.dt; p.clock += dt;
    p.yaw = +c.yaw || 0; p.pitch = clamp(+c.pitch || 0, -1.5, 1.5); p.lean = clamp(+c.lean || 0, -1, 1);
    const b = c.b | 0; const acts = c.a || [];
    const fireBit = !!(b & 8), ads = !!(b & 16);
    p.ads = ads; p.sprinting = !!(b & 4) && (c.f || 0) > 0.1 && !ads;
    const inPick = this.phase === 'pick';
    if (!isBot && (c.f || c.r || fireBit || p.device)) p.rs.act += dt;   // Teilnahme-Nachweis für Belohnungen
    if (p.device) {
      this.controlDevice(p, c, dt, b, fireBit);
    } else if (!inPick) {
      const op = OPERATORS[p.op]; const wdef = WEAPONS[p.weapons[p.cur].id];
      let mul = moveMul(p.op, p.weapons[p.cur].id); void op; void wdef;
      const prevY = p.ms.y;
      stepPlayer(this.world, p.ms, { f: c.f, r: c.r, yaw: p.yaw, jump: b & 1, crouch: b & 2, sprint: b & 4, ads, dt }, mul);
      void prevY;
      p.speed = Math.hypot(p.ms.vx, p.ms.vz);
      // Kampf
      if (this.combatLive()) this.handleFire(p, fireBit, dt);
      else { p.fireHeld = false; p.firing = 0; p.bloom = 0; }
      // Vorbereitungsphase: nur nicht-schädliche Aktionen (Waffenwechsel, Nachladen, Türen, Drohne/Kamera, Ping, Verstärken, Gadget-Platzierung)
      for (const a of acts) this.handleAction(p, a);
      if (this.phase === 'action') this.handleBuild(p, !!(b & 32), dt);
    }
    p.ms.slow = 1;
  }

  // ------------------------------------------------------------------ Waffen
  eye(p) { return p.ms.y + (p.ms.crouch ? PLAYER.crouchEye : PLAYER.eye); }

  handleFire(p, fireBit, dt) {
    const ws = p.weapons[p.cur], w = WEAPONS[ws.id];
    p.bloom = Math.max(0, p.bloom - dt * 5);
    // Nachladen abschließen
    if (p.reloadEnd && p.clock >= p.reloadEnd) {
      const need = w.mag - ws.ammo, take = Math.min(need, ws.reserve); ws.ammo += take; ws.reserve -= take; p.reloadEnd = 0;
    }
    const pressed = fireBit && !p.fireHeld; p.fireHeld = fireBit;
    if (!fireBit || p.reloadEnd || p.clock < p.swapEnd || p.clock < p.nextFire || p.stimBusy > p.clock) return;
    if (!w.auto && !pressed) return;
    if (p.sprinting) return;
    if (ws.ammo <= 0) { if (pressed) this.startReload(p); return; }
    ws.ammo--; p.nextFire = p.clock + 60 / w.rpm; p.firing = 0.15;
    this.shoot(p, ws, w);
    if (ws.ammo <= 0 && ws.reserve > 0) this.startReload(p);
  }

  startReload(p) {
    const ws = p.weapons[p.cur], w = WEAPONS[ws.id];
    if (p.reloadEnd || ws.ammo >= w.mag || ws.reserve <= 0) return;
    p.reloadEnd = p.clock + w.reload; this.ev({ e: 'rl', p: p.id, w: ws.id }, null);
  }

  shoot(p, ws, w) {
    const eyeY = this.eye(p), lean = p.lean || 0, ox = p.ms.x + Math.cos(p.yaw) * lean * 0.34, oz = p.ms.z - Math.sin(p.yaw) * lean * 0.34;
    const hspeed = p.speed || 0;
    const base = p.ads ? w.ads : w.hip;
    const deg = base * (1 + hspeed / 6 * 0.6) * (p.ms.ground ? 1 : 2.2) * (p.ms.crouch ? 0.8 : 1) + p.bloom * 0.35;
    p.bloom = Math.min(6, p.bloom + w.kick * 0.5);
    const pellets = w.pellets || 1; let lastEnd = null, kind = 0, nrm = null, mat = '';
    for (let i = 0; i < pellets; i++) {
      const ang = (Math.random() * 2 - 1) * deg * Math.PI / 180, ang2 = (Math.random() * 2 - 1) * deg * Math.PI / 180;
      const d = fwd(p.yaw + ang * (pellets > 1 ? 1.6 : 1), p.pitch + ang2 * (pellets > 1 ? 1.6 : 1));
      const r = this.traceBullet(p, ox, eyeY, oz, d, w, pellets);
      lastEnd = r.end; kind = r.kind; nrm = r.n; mat = r.mat;
      if (pellets > 1 || i === 0) this.ev({ e: 'shot', p: p.id, w: ws.id, o: [r2(ox), r2(eyeY), r2(oz)], d: [r2(r.end[0]), r2(r.end[1]), r2(r.end[2])], k: r.kind, n: r.n ? [r.n[0], r.n[1], r.n[2]] : 0, m: r.mat, i }, null);
    }
    void lastEnd; void kind; void nrm; void mat;
    this.noises.push({ x: ox, y: p.ms.y, z: oz, side: p.side, t: this.time, r: 38 });
  }

  // Ergebnis: {end:[x,y,z], kind:0 nichts|1 Wand|2 Körper|3 Gadget, n, mat}
  traceBullet(p, ox, oy, oz, d, w, pellets) {
    const W = this.world; let range = w.rng;
    // Glasscheiben zuerst
    for (let k = 0; k < 3; k++) {
      const wall = W.raycast(ox, oy, oz, d[0], d[1], d[2], range, b => b.k === 'glass' || (b.k === 'shield' && false));
      const gl = W.raycast(ox, oy, oz, d[0], d[1], d[2], range, b => b.k !== 'glass');
      const ent = this.entityHit(p, ox, oy, oz, d, range);
      const tw = wall ? wall.t : range, te = ent ? ent.t : range;
      if (gl && gl.t < tw && gl.t < te) { this.ev(...[{ e: 'gl', id: gl.box.id }, null]); W.apply({ e: 'gl', id: gl.box.id }); this.worldLog.push({ e: 'gl', id: gl.box.id }); this.noises.push({ x: ox, y: oy, z: oz, side: p.side, t: this.time, r: 30 }); continue; }
      if (ent && te < tw) {
        const hx = ox + d[0] * te, hy = oy + d[1] * te, hz = oz + d[2] * te;
        if (ent.p) {
          const q = ent.p; let dmg = w.dmg * (te < w.near ? 1 : te > w.far ? 0.55 : 1 - 0.45 * (te - w.near) / (w.far - w.near));
          if (ent.zone === 'head') dmg *= (w.headMul || 2.4); else if (ent.zone === 'leg') dmg *= 0.85;
          this.hurt(q, dmg, p, w.name, ent.zone === 'head', [ox, oy, oz]);
          return { end: [hx, hy, hz], kind: 2, n: [-d[0], -d[1], -d[2]], mat: 'flesh' };
        }
        if (ent.g) { this.hurtGadget(ent.g, w.dmg * (pellets > 1 ? 1 : 1), p); return { end: [hx, hy, hz], kind: 3, n: [-d[0], -d[1], -d[2]], mat: 'metal' }; }
        if (ent.cam) { this.hurtCam(ent.cam, w.dmg); return { end: [hx, hy, hz], kind: 3, n: [-d[0], -d[1], -d[2]], mat: 'metal' }; }
        if (ent.drone) { this.hurtDrone(ent.drone, w.dmg, p); return { end: [hx, hy, hz], kind: 3, n: [-d[0], -d[1], -d[2]], mat: 'metal' }; }
      }
      if (wall) {
        const b = wall.box; const hx = ox + d[0] * wall.t, hy = oy + d[1] * wall.t, hz = oz + d[2] * wall.t;
        const evs = W.damageBox(b, b.k === 'shield' ? w.dmg * 0.6 : w.struct, false);
        for (const e of evs) { this.ev(e, null); this.worldLog.push(e); }
        return { end: [hx, hy, hz], kind: 1, n: [wall.nx, wall.ny, wall.nz], mat: b.k === 'panel' && W.units[b.unit].rf ? 'steel' : b.mat || 'plaster' };
      }
      return { end: [ox + d[0] * range, oy + d[1] * range, oz + d[2] * range], kind: 0, n: null, mat: '' };
    }
    return { end: [ox + d[0] * range, oy + d[1] * range, oz + d[2] * range], kind: 0, n: null, mat: '' };
  }

  // Spieler-/Gadget-/Drohnen-Treffer
  entityHit(p, ox, oy, oz, d, range) {
    let best = null;
    const test = (b, info) => { const h = rayAABB(ox, oy, oz, d[0], d[1], d[2], b); if (h !== null && h < range && (!best || h < best.t)) best = { t: h, ...info }; };
    for (const q of this.players.values()) {
      if (!q.alive || q.side === p.side || q.id === p.id) continue;
      const m = q.ms, hh = m.crouch ? PLAYER.crouchH : PLAYER.height;
      const hx = 0.17, headC = m.y + hh - 0.17;
      test({ x0: m.x - hx, x1: m.x + hx, y0: headC - 0.17, y1: headC + 0.17, z0: m.z - hx, z1: m.z + hx }, { p: q, zone: 'head' });
      test({ x0: m.x - 0.3, x1: m.x + 0.3, y0: m.y + 0.55, y1: m.y + hh - 0.33, z0: m.z - 0.3, z1: m.z + 0.3 }, { p: q, zone: 'body' });
      test({ x0: m.x - 0.24, x1: m.x + 0.24, y0: m.y, y1: m.y + 0.55, z0: m.z - 0.24, z1: m.z + 0.24 }, { p: q, zone: 'leg' });
    }
    for (const g of this.gadgets.values()) {
      if (g.side === p.side || !g.hp) continue;
      const r = g.r || 0.25; test({ x0: g.x - r, x1: g.x + r, y0: g.y - r, y1: g.y + r, z0: g.z - r, z1: g.z + r }, { g });
    }
    if (p.side === TEAM_ATK) for (const c of this.cams()) { if (!c.map || c.dead) continue; test({ x0: c.x - 0.2, x1: c.x + 0.2, y0: c.y - 0.2, y1: c.y + 0.2, z0: c.z - 0.2, z1: c.z + 0.2 }, { cam: c }); }
    for (const q of this.players.values()) {
      const dr = q.drone; if (!dr || !dr.alive || q.side === p.side) continue;
      test({ x0: dr.x - 0.25, x1: dr.x + 0.25, y0: dr.y - 0.15, y1: dr.y + 0.15, z0: dr.z - 0.25, z1: dr.z + 0.25 }, { drone: dr });
    }
    return best;
  }

  hurt(q, amt, by, wname, head, from) {
    if (!q.alive || !this.combatLive()) return;   // Schaden nur in der Kampfphase (serverseitig)
    amt = Math.max(1, Math.round(amt)); q.hp -= amt; q.lastHit = this.time;
    this.ev({ e: 'dmg', to: q.id, from, amt, head: !!head }, p => p.id === q.id);
    if (by) this.ev({ e: 'hit', to: by.id, head: !!head, kill: q.hp <= 0, amt }, p => p.id === by.id);
    if (q.hp <= 0) this.kill(q, by, wname, head);
  }

  kill(q, by, wname, head) {
    q.alive = false; q.hp = 0; q.deaths++; if (q.device) q.device = null;
    if (by && by.id !== q.id) { by.kills++; by.pts += 100; if (head) { by.hs++; by.pts += 25; } }
    this.ev({ e: 'kill', k: by ? by.id : 0, v: q.id, w: wname || '', hs: !!head, x: q.ms.x, y: q.ms.y, z: q.ms.z, yaw: q.yaw }, null);
    // Gadgets des Spielers (Hohlladungen) verfallen nicht
  }

  hurtGadget(g, dmg, by) {
    if (g.hp === undefined || g.hp <= 0) return; g.hp -= dmg;
    if (g.hp <= 0) this.removeGadget(g, true);
  }
  hurtDrone(dr, dmg, by) {
    if (!dr.alive || !this.combatLive()) return; dr.hp -= dmg * 0.8; if (dr.hp <= 0) { dr.alive = false; const o = this.players.get(dr.owner); if (o && o.device === 'drone') o.device = null; this.ev({ e: 'drx', id: dr.owner, x: dr.x, y: dr.y, z: dr.z }, null); }
  }

  handleAction(p, a) {
    const clock = p.clock;
    if (this.phase === 'warm' && !WARM_ACTIONS.has(a)) return;   // Vorbereitung: keine Gadgets, Geräte oder Kampfaktionen
    switch (a) {
      case 'reload': this.startReload(p); break;
      case 'w0': case 'w1': { const i = a === 'w0' ? 0 : 1; if (p.cur !== i && !p.device) { p.cur = i; p.reloadEnd = 0; p.swapEnd = clock + 0.45; } break; }
      case 'g1': this.useGadget(p, p.g1, 1); break;
      case 'g2': this.useGadget(p, p.g2, 2); break;
      case 'melee': if (this.combatLive()) this.melee(p); break;
      case 'emote': if (p.alive && !p.device && this.time >= (p.emoT || 0)) { p.emoT = this.time + 3; const it = p.sk && ITEM[p.sk.emote]; this.ev({ e: 'emo', p: p.id, a: (it && it.look && it.look.anim) || 'wave' }, null); } break;
      case 'use': this.useInteract(p); break;
      case 'device': this.toggleDevice(p); break;
      case 'ping': this.doPing(p); break;
      case 'camn': if (p.device === 'cam') this.cycleCam(p, 1); break;
      case 'camp': if (p.device === 'cam') this.cycleCam(p, -1); break;
    }
  }

  melee(p) {
    if (p.clock < p.meleeEnd) return; p.meleeEnd = p.clock + 0.75; this.ev({ e: 'mel', p: p.id }, null);
    const d = fwd(p.yaw, p.pitch), ox = p.ms.x, oy = this.eye(p), oz = p.ms.z;
    const W = this.world; const wall = W.raycast(ox, oy, oz, d[0], d[1], d[2], 1.9, null);
    const ent = this.entityHit(p, ox, oy, oz, d, 1.9);
    if (ent && (!wall || ent.t < wall.t)) {
      if (ent.p) { const q = ent.p; const back = Math.cos(q.yaw - p.yaw) > 0.3; this.hurt(q, back ? 90 : 42, p, 'Messer', false, [ox, oy, oz]); }
      else if (ent.g) this.hurtGadget(ent.g, 60, p);
      else if (ent.drone) this.hurtDrone(ent.drone, 40, p);
      return;
    }
    if (wall) { const evs = W.damageBox(wall.box, 70, true); for (const e of evs) { this.ev(e, null); this.worldLog.push(e); } this.ev({ e: 'shot', p: p.id, w: 'knife', o: [ox, oy, oz], d: [ox + d[0] * wall.t, oy + d[1] * wall.t, oz + d[2] * wall.t], k: 1, n: [wall.nx, wall.ny, wall.nz], m: wall.box.mat || 'plaster', i: 0, melee: 1 }, null); }
  }

  openingNear(p, maxD = 2.4) {
    const ox = p.ms.x, oz = p.ms.z, oy = this.eye(p), d = fwd(p.yaw, 0); let best = null, bs = -1;
    for (const o of this.world.openings) {
      if (Math.abs(o.y + 1.2 - oy) > 2.2) continue;
      const dx = o.x - ox, dz = o.z - oz, dist = Math.hypot(dx, dz); if (dist > maxD) continue;
      const dot = (dx * d[0] + dz * d[2]) / Math.max(dist, 0.01); if (dot < 0.55) continue;
      const sc = dot - dist * 0.15; if (sc > bs) { bs = sc; best = o; }
    }
    return best;
  }

  useInteract(p) {
    const W = this.world; const d = fwd(p.yaw, p.pitch), oy = this.eye(p);
    const wall = W.raycast(p.ms.x, oy, p.ms.z, d[0], d[1], d[2], 2.6, b => b.k === 'glass');
    if (wall && wall.box.k === 'barr' && p.side === TEAM_DEF) { const e = { e: 'barx', id: wall.box.id }; W.apply(e); this.ev(e, null); this.worldLog.push(e); p.barr++; return; }
    const o = this.openingNear(p, 2.3);
    if (o && o.t === 'door' && !o.barr && !o.destroyed) {
      // blockiert eine Person die Tür beim Schließen? Erlaubt.
      const e = { e: 'dr', id: o.id, open: !o.open }; W.apply(e); this.ev(e, null); this.worldLog.push(e);
    }
  }

  handleBuild(p, held, dt) {
    if (!held || p.side !== TEAM_DEF || this.phase === 'roundend') { p.buildT = 0; p.buildKey = ''; p.bp = 0; return; }
    const W = this.world, d = fwd(p.yaw, p.pitch), oy = this.eye(p);
    let key = '', kind = '', need = 0;
    const hit = W.raycast(p.ms.x, oy, p.ms.z, d[0], d[1], d[2], 3.0, b => b.k === 'glass');
    if (hit && hit.box.k === 'panel' && this.phase === 'action' && p.rf > 0 && !W.units[hit.box.unit].rf) { key = 'u' + hit.box.unit; kind = 'rf'; need = 2.3; }
    else {
      const o = this.openingNear(p, 2.6);
      if (o && !o.barr && p.barr > 0 && !o.destroyed && !(o.t === 'window' && false)) { key = 'o' + o.id; kind = 'bar'; need = 1.5; p._bo = o; }
    }
    if (!key) { p.buildT = 0; p.buildKey = ''; p.bp = 0; return; }
    if (key !== p.buildKey) { p.buildKey = key; p.buildT = 0; }
    p.buildT += dt; p.bp = p.buildT / need; p.bk = kind;
    if (p.buildT >= need) {
      if (kind === 'rf') { const e = { e: 'rf', id: W.units[hit.box.unit].id }; W.apply(e); this.ev(e, null); this.worldLog.push(e); p.rf--; p.rs.rf++; }
      else { const o = p._bo; const id = W.nextDyn++; const e = { e: 'bar', id, op: o.id, hp: 260 }; W.apply(e); this.ev(e, null); this.worldLog.push(e); p.barr--; }
      p.buildT = 0; p.buildKey = ''; p.bp = 0;
    }
  }

  doPing(p) {
    const d = fwd(p.yaw, p.pitch); const oy = p.device ? p.drone && p.drone.y : this.eye(p);
    const ox = p.device === 'drone' ? p.drone.x : p.ms.x, oz = p.device === 'drone' ? p.drone.z : p.ms.z;
    if (p.clock < (p.pingEnd || 0)) return; p.pingEnd = p.clock + 0.8;
    const h = this.world.raycast(ox, oy, oz, d[0], d[1], d[2], 90, b => b.k === 'glass');
    if (!h) return; const x = ox + d[0] * h.t, y = oy + d[1] * h.t, z = oz + d[2] * h.t;
    this.ev({ e: 'ping', p: p.id, x: r2(x), y: r2(y), z: r2(z) }, q => q.side === p.side);
  }

  // ------------------------------------------------------------------ Gadgets
  useGadget(p, g, slot) {
    if (!g || g.n <= 0) {
      // Hohlladung zünden auch bei 0 Rest
      if (g && g.id === 'charge' && this.combatLive()) { this.detonateCharges(p); }
      return;
    }
    if (p.clock < p.gadT) return;
    const W = this.world, d = fwd(p.yaw, p.pitch), ex = p.ms.x, ey = this.eye(p), ez = p.ms.z;
    const type = g.id;
    const throwables = ['flash', 'smoke', 'emp', 'blast', 'impact', 'sonar'];
    // In der Vorbereitung sind Wurfgeräte, Heilung und Sprengladungen gesperrt; nur platzierbare Gadgets sind erlaubt
    if (!this.combatLive() && (throwables.includes(type) || type === 'stim' || type === 'charge')) return;
    if (type === 'charge') {
      if ([...this.gadgets.values()].some(q => q.type === 'charge' && q.owner === p.id)) { this.detonateCharges(p); return; }
    }
    if (throwables.includes(type)) {
      if (type === 'sonar' && false) return;
      g.n--; p.gadT = p.clock + 0.9;
      const sp = type === 'impact' || type === 'blast' ? 16 : 13;
      this.projs.push({ id: this.nextGid++, type, owner: p.id, side: p.side, x: ex + d[0] * 0.5, y: ey + d[1] * 0.5 - 0.1, z: ez + d[2] * 0.5, vx: d[0] * sp + p.ms.vx * 0.3, vy: d[1] * sp + 2.2, vz: d[2] * sp + p.ms.vz * 0.3, fuse: type === 'flash' ? 1.6 : type === 'smoke' ? 1.2 : 2.6, t: 0, stuck: false });
      this.ev({ e: 'thr', p: p.id, type }, null);
      return;
    }
    if (type === 'stim') {
      // Verbündeten im Fadenkreuz heilen
      let best = null, bt = 30;
      for (const q of this.players.values()) {
        if (!q.alive || q.side !== p.side || q.id === p.id || q.hp >= q.maxhp) continue;
        const m = q.ms, h = rayAABB(ex, ey, ez, d[0], d[1], d[2], { x0: m.x - 0.5, x1: m.x + 0.5, y0: m.y, y1: m.y + 1.9, z0: m.z - 0.5, z1: m.z + 0.5 });
        if (h !== null && h < bt && this.world.los(ex, ey, ez, m.x, m.y + 1.2, m.z)) { bt = h; best = q; }
      }
      const tgt = best || (p.hp < p.maxhp ? p : null); if (!tgt) return;
      g.n--; p.gadT = p.clock + 1.0; tgt.hp = Math.min(tgt.maxhp, tgt.hp + 40); p.pts += 20;
      this.ev({ e: 'stim', p: p.id, to: tgt.id, x: tgt.ms.x, y: tgt.ms.y + 1.2, z: tgt.ms.z }, null);
      return;
    }
    // Platzierbare Gadgets
    const reach = type === 'shield' ? 2.6 : 3.2;
    const hit = W.raycast(ex, ey, ez, d[0], d[1], d[2], reach, b => b.k === 'glass');
    if (type === 'shield') {
      const px = ex + d[0] * 1.6, pz = ez + d[2] * 1.6; const gy = p.ms.y;
      const ang = Math.round(p.yaw / (Math.PI / 2)) * (Math.PI / 2); // rastet an Achse ein
      const alongX = Math.abs(Math.sin(ang)) < 0.5; const hw = 0.9, th = 0.14;
      const x0 = alongX ? px - hw : px - th, x1 = alongX ? px + hw : px + th, z0 = alongX ? pz - th : pz - hw, z1 = alongX ? pz + th : pz + hw;
      if (W.queryAABB(x0, gy + 0.05, z0, x1, gy + 1.6, z1, () => true)) return;
      for (const q of this.players.values()) if (q.alive && Math.abs(q.ms.x - px) < 1.1 && Math.abs(q.ms.z - pz) < 1.1 && Math.abs(q.ms.y - gy) < 2) return;
      g.n--; p.gadT = p.clock + 1; const id = W.nextDyn++; const e = { e: 'shd', id, x0, y0: gy, z0, x1, y1: gy + 1.6, z1, owner: p.id, ang }; W.apply(e); this.ev(e, null); this.worldLog.push(e); return;
    }
    if (!hit) return;
    const hx = ex + d[0] * hit.t, hy = ey + d[1] * hit.t, hz = ez + d[2] * hit.t;
    const n = [hit.nx, hit.ny, hit.nz];
    if (type === 'charge') {
      if (hit.box.k !== 'panel' && hit.box.k !== 'door' && hit.box.k !== 'barr') return;
      const unit = hit.box.k === 'panel' ? hit.box.unit : -1;
      g.n--; p.gadT = p.clock + 0.8;
      const gad = this.addGadget({ type, owner: p.id, side: p.side, x: hx + n[0] * 0.05, y: hy, z: hz + n[2] * 0.05, n, unit, hp: 15, r: 0.2, boxId: hit.box.id });
      if (unit >= 0 && W.units[unit].rod && !this.gadgetDisabled(this.findRod(unit))) { gad.fizzle = true; }
      return;
    }
    if (type === 'rod') {
      if (hit.box.k !== 'panel') return; const u = W.units[hit.box.unit]; if (u.rod) return;
      g.n--; p.gadT = p.clock + 0.8; u.rod = true; const e = { e: 'rod', id: u.id }; W.apply(e); this.ev(e, null); this.worldLog.push(e);
      this.addGadget({ type, owner: p.id, side: p.side, x: hx + n[0] * 0.05, y: hy, z: hz + n[2] * 0.05, n, unit: u.id, hp: 40, r: 0.28, elec: true });
      return;
    }
    // Boden-/Wandgadgets
    const needFloor = type === 'wire' || type === 'mine';
    if (needFloor && n[1] < 0.5) return;
    if (type === 'sentry' || type === 'jammer') { if (hit.box.k === 'prop' && false) return; }
    g.n--; p.gadT = p.clock + 0.8;
    const cfg = { wire: { hp: 30, r: 0.4 }, mine: { hp: 20, r: 0.3, elec: true }, sentry: { hp: 30, r: 0.18, elec: true }, jammer: { hp: 40, r: 0.3, elec: true } }[type];
    this.addGadget({ type, owner: p.id, side: p.side, x: hx + n[0] * 0.04, y: hy + n[1] * 0.04, z: hz + n[2] * 0.04, n, ...cfg, armT: type === 'mine' ? 1.5 : 0, yaw: p.yaw });
  }

  findRod(unit) { for (const g of this.gadgets.values()) if (g.type === 'rod' && g.unit === unit) return g; return null; }
  gadgetDisabled(g) { return !g || (g.dis && g.dis > this.time); }

  addGadget(o) {
    const g = { id: this.nextGid++, hp: 20, r: 0.25, t: 0, ...o }; this.gadgets.set(g.id, g);
    this.ev({ e: 'gad', id: g.id, type: g.type, x: r2(g.x), y: r2(g.y), z: r2(g.z), n: g.n ? g.n.map(r2) : [0, 1, 0], side: g.side, owner: g.owner, yaw: g.yaw || 0 }, null);
    this.gadLog = this.gadLog || []; return g;
  }
  removeGadget(g, destroyed) {
    if (!this.gadgets.delete(g.id)) return;
    if (g.type === 'rod') { const u = this.world.units[g.unit]; if (u) { u.rod = false; this.ev({ e: 'rodx', id: u.id }, null); this.worldLog.push({ e: 'rodx', id: u.id }); } }
    this.ev({ e: 'gadx', id: g.id, d: !!destroyed }, null);
  }

  detonateCharges(p) {
    for (const g of [...this.gadgets.values()]) if (g.type === 'charge' && g.owner === p.id) this.explodeCharge(g);
  }
  explodeCharge(g) {
    const W = this.world; this.removeGadget(g, false);
    const rod = g.unit >= 0 ? this.findRod(g.unit) : null;
    if (g.fizzle || (rod && !this.gadgetDisabled(rod))) { this.ev({ e: 'fizz', x: g.x, y: g.y, z: g.z }, null); return; }
    if (g.unit >= 0) { for (const e of W.breachUnit(g.unit)) { this.ev(e, null); this.worldLog.push(e); } }
    else { const b = W.getBox(g.boxId); if (b && b.k === 'door') { const e = { e: 'dd', id: b.opening }; W.apply(e); this.ev(e, null); this.worldLog.push(e); } else if (b && b.k === 'barr') { const e = { e: 'barx', id: b.id }; W.apply(e); this.ev(e, null); this.worldLog.push(e); } }
    for (const e of W.explodeStructures(g.x - g.n[0] * 0.3, g.y, g.z - g.n[2] * 0.3, 1.5, 220, true)) { this.ev(e, null); this.worldLog.push(e); }
    this.explosion(g.x, g.y, g.z, 3.8, 85, g.owner, 'Hohlladung', 'charge');
  }

  explosion(x, y, z, r, maxDmg, owner, name, fx) {
    this.ev({ e: 'boom', x: r2(x), y: r2(y), z: r2(z), r, fx: fx || 'blast' }, null);
    this.noises.push({ x, y, z, side: -1, t: this.time, r: 45 });
    const by = this.players.get(owner);
    for (const q of this.players.values()) {
      if (!q.alive) continue;
      const cx = q.ms.x, cy = q.ms.y + 1.0, cz = q.ms.z; const dd = Math.hypot(cx - x, cy - y, cz - z); if (dd > r) continue;
      if (!this.world.los(x, y, z, cx, cy, cz) && !this.world.los(x, y, z, cx, q.ms.y + 1.6, cz)) continue;
      let dmg = maxDmg * (1 - dd / r); if (by && by.side === q.side && q.id !== by.id) dmg *= 0.3;
      this.hurt(q, dmg, by, name, false, [x, y, z]);
    }
    // Gadgets in der Nähe
    for (const g of [...this.gadgets.values()]) { if (g.hp && Math.hypot(g.x - x, g.y - y, g.z - z) < r * 0.8 && g.type !== 'charge' && g.side !== (by ? by.side : -9)) this.hurtGadget(g, 60, by); }
    for (const q of this.players.values()) { const dr = q.drone; if (dr && dr.alive && Math.hypot(dr.x - x, dr.y - y, dr.z - z) < r) this.hurtDrone(dr, 40); }
  }

  updateProjectiles(dt) {
    const W = this.world;
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const pr = this.projs[i]; pr.t += dt;
      if (!pr.stuck) {
        pr.vy -= 14 * dt;
        const sp = Math.hypot(pr.vx, pr.vy, pr.vz), L = sp * dt;
        if (L > 1e-4) {
          const dx = pr.vx / sp, dy = pr.vy / sp, dz = pr.vz / sp;
          const h = W.raycast(pr.x, pr.y, pr.z, dx, dy, dz, L + 0.1, null);
          if (h && h.t <= L + 0.08) {
            if (h.box.k === 'glass') { const e = { e: 'gl', id: h.box.id }; W.apply(e); this.ev(e, null); this.worldLog.push(e); pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.z += pr.vz * dt; }
            else {
              pr.x += dx * Math.max(0, h.t - 0.05); pr.y += dy * Math.max(0, h.t - 0.05); pr.z += dz * Math.max(0, h.t - 0.05);
              const n = [h.nx, h.ny, h.nz];
              if (pr.type === 'sonar') { pr.stuck = true; pr.n = n; }
              else if (pr.type === 'blast' || pr.type === 'impact') { pr.fuse = 0; }
              else {
                const vn = pr.vx * n[0] + pr.vy * n[1] + pr.vz * n[2];
                pr.vx -= 1.5 * vn * n[0]; pr.vy -= 1.5 * vn * n[1]; pr.vz -= 1.5 * vn * n[2];
                pr.vx *= 0.55; pr.vy *= 0.55; pr.vz *= 0.55;
                if (n[1] > 0.5 && Math.abs(pr.vy) < 1.2) { pr.vy = 0; pr.vx *= 0.6; pr.vz *= 0.6; }
              }
            }
          } else { pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.z += pr.vz * dt; }
        }
        if (pr.y < 0.08) { pr.y = 0.08; pr.vy = Math.abs(pr.vy) * 0.3; pr.vx *= 0.7; pr.vz *= 0.7; if (pr.type === 'blast' || pr.type === 'impact') pr.fuse = 0; }
      }
      pr.fuse -= dt;
      if (pr.type === 'sonar' && pr.stuck) { this.projs.splice(i, 1); this.addGadget({ type: 'sonar', owner: pr.owner, side: pr.side, x: pr.x, y: pr.y, z: pr.z, n: pr.n, hp: 20, r: 0.2, elec: true, life: 10, armT: 0.5 }); continue; }
      if (pr.fuse <= 0) {
        this.projs.splice(i, 1);
        this.detonateProj(pr);
      }
    }
  }

  detonateProj(pr) {
    const W = this.world, x = pr.x, y = pr.y, z = pr.z;
    switch (pr.type) {
      case 'blast': { for (const e of W.explodeStructures(x, y, z, 3.4, 300, false)) { this.ev(e, null); this.worldLog.push(e); } this.explosion(x, y, z, 4.2, 85, pr.owner, 'Druckgranate', 'blast'); break; }
      case 'impact': { for (const e of W.explodeStructures(x, y, z, 2.3, 200, false)) { this.ev(e, null); this.worldLog.push(e); } this.explosion(x, y, z, 3.0, 60, pr.owner, 'Aufschlag-Granate', 'blast'); break; }
      case 'flash': {
        this.ev({ e: 'boom', x: r2(x), y: r2(y), z: r2(z), r: 2, fx: 'flash' }, null);
        for (const q of this.players.values()) {
          if (!q.alive) continue; const hx = q.ms.x, hy = this.eye(q), hz = q.ms.z; const dd = Math.hypot(hx - x, hy - y, hz - z); if (dd > 16) continue;
          if (!W.los(x, y, z, hx, hy, hz)) continue;
          const f = fwd(q.yaw, q.pitch); const dir = [(x - hx) / dd, (y - hy) / dd, (z - hz) / dd]; const dot = f[0] * dir[0] + f[1] * dir[1] + f[2] * dir[2];
          const facing = clamp((dot + 0.35) / 1.35, 0.15, 1); const dur = clamp((1 - dd / 16) * 4.2 * facing + 0.3, 0.3, 4.5);
          q.flashT = Math.max(q.flashT, dur); this.ev({ e: 'flash', to: q.id, dur: r2(dur), i: r2(facing) }, p => p.id === q.id);
        }
        break;
      }
      case 'smoke': { const g = this.addGadget({ type: 'smoke', owner: pr.owner, side: pr.side, x, y, z, n: [0, 1, 0], hp: 0, life: 16, r: 3.2 }); void g; break; }
      case 'emp': {
        this.ev({ e: 'boom', x: r2(x), y: r2(y), z: r2(z), r: 8, fx: 'emp' }, null);
        for (const g of this.gadgets.values()) if (g.elec && g.side !== pr.side && Math.hypot(g.x - x, g.y - y, g.z - z) < 8) { g.dis = this.time + 12; this.ev({ e: 'gads', id: g.id, dis: 12 }, null); }
        for (const q of this.players.values()) { const dr = q.drone; if (dr && dr.alive && q.side !== pr.side && Math.hypot(dr.x - x, dr.y - y, dr.z - z) < 8) { dr.dis = this.time + 10; } }
        for (const c of this.cams()) if (!c.side || c.side !== pr.side) if (Math.hypot(c.x - x, c.y - y, c.z - z) < 8) { c.dis = this.time + 12; this.ev({ e: 'cams', id: c.cid, dis: 12 }, null); }
        break;
      }
    }
  }

  cams() {
    // Karten-Kameras + Sentry-Kameras (Verteidiger)
    if (!this._camsBase) { this._camsBase = this.world.meta.cameras.map((c, i) => ({ cid: 'm' + i, x: c.x, y: c.y, z: c.z, yaw: c.yaw, pitch: c.pitch, name: c.name, hp: 30, map: true, side: 0, dis: 0, dead: false, fov: 0.8, range: 28, vy: c.yaw, vp: c.pitch })); }
    if (this._camsRound !== this.round) { this._camsRound = this.round; this._camsBase.forEach(c => { c.hp = 30; c.dead = false; c.dis = 0; c.vy = c.yaw; c.vp = c.pitch; }); }
    const out = this._camsBase.filter(c => !c.dead);
    for (const g of this.gadgets.values()) if (g.type === 'sentry') out.push(g.cam || (g.cam = { cid: 'g' + g.id, x: g.x, y: g.y, z: g.z, yaw: g.yaw || 0, pitch: -0.2, name: 'SENTRY', hp: 30, side: 1, dis: 0, fov: 0.75, range: 20, g, vy: g.yaw || 0, vp: -0.2 }));
    for (const c of out) if (c.g) c.dis = c.g.dis || 0;
    return out;
  }

  updateGadgets(dt) {
    const T = this.time;
    for (const g of [...this.gadgets.values()]) {
      g.t += dt;
      if (g.life && g.t > g.life) { this.removeGadget(g, false); continue; }
      if (g.type === 'mine') {
        if (!this.combatLive() || g.t < g.armT || this.gadgetDisabled(g)) continue;
        for (const q of this.players.values()) if (q.alive && q.side !== g.side && Math.hypot(q.ms.x - g.x, q.ms.z - g.z) < 1.6 && Math.abs(q.ms.y - g.y) < 1.5) {
          this.removeGadget(g, false); this.explosion(g.x, g.y + 0.2, g.z, 3.2, 75, g.owner, 'Schockmine', 'shock'); break;
        }
      } else if (g.type === 'wire') {
        if (this.combatLive()) for (const q of this.players.values()) if (q.alive && q.side !== g.side && Math.hypot(q.ms.x - g.x, q.ms.z - g.z) < 1.0 && Math.abs(q.ms.y - g.y) < 0.6) { q.ms.slow = 0.4; q.wireT = T; this.hurtSlow(q, g, dt); }
      } else if (g.type === 'sonar') {
        if (g.t < g.armT || this.gadgetDisabled(g) || this.jammed(g)) continue;
        if (!g.pulseT || T - g.pulseT > 1.0) { g.pulseT = T; this.ev({ e: 'sonar', id: g.id }, null);
          for (const q of this.players.values()) if (q.alive && q.side !== g.side && Math.hypot(q.ms.x - g.x, q.ms.y + 1 - g.y, q.ms.z - g.z) < 11) { this.marks[g.side].set(q.id, T + 1.4); } }
      } else if (g.type === 'jammer') { /* wirkt passiv */ }
    }
    // Drohnen-Störung
    for (const q of this.players.values()) { const dr = q.drone; if (!dr || !dr.alive) continue; dr.jam = this.jammedPos(dr.x, dr.y, dr.z, q.side) || (dr.dis && dr.dis > T); if (this.combatLive() && this.jammedPos(dr.x, dr.y, dr.z, q.side)) { dr.hp -= 6 * dt; if (dr.hp <= 0) this.hurtDrone(dr, 99); } }
    // Marken abräumen
    for (const m of this.marks) for (const [k, t] of m) if (t < T) m.delete(k);
    // Nachladen / Effekte
    for (const q of this.players.values()) { if (q.flashT > 0) q.flashT -= dt; if (q.firing > 0) q.firing -= dt; }
  }
  hurtSlow(q, g, dt) { q.wireDmg = (q.wireDmg || 0) + dt * 6; if (q.wireDmg >= 1) { const a = Math.floor(q.wireDmg); q.wireDmg -= a; const by = this.players.get(g.owner); this.hurt(q, a, by, 'Stacheldraht', false, [g.x, g.y, g.z]); } }
  jammedPos(x, y, z, side) { for (const g of this.gadgets.values()) if (g.type === 'jammer' && g.side !== side && !this.gadgetDisabled(g) && Math.hypot(g.x - x, g.y - y, g.z - z) < 9) return true; return false; }
  jammed(g) { return this.jammedPos(g.x, g.y, g.z, g.side); }

  // ------------------------------------------------------------------ Geräte (Drohne / Kamera)
  toggleDevice(p) {
    if (p.device) { p.device = null; return; }
    if (p.side === TEAM_ATK) { if (p.drone && p.drone.alive) { p.device = 'drone'; p.drone.yaw = p.yaw; } }
    else { const cs = this.cams(); if (cs.length) { p.device = 'cam'; p.camIdx = clamp(p.camIdx, 0, cs.length - 1); } }
  }
  cycleCam(p, d) { const cs = this.cams(); if (!cs.length) return; p.camIdx = (p.camIdx + d + cs.length) % cs.length; }

  controlDevice(p, c, dt, b, fireBit) {
    const acts = c.a || [];
    for (const a of acts) { if (a === 'device') { p.device = null; return; } if (a === 'camn') this.cycleCam(p, 1); if (a === 'camp') this.cycleCam(p, -1); if (a === 'ping') this.handleAction(p, 'ping'); }
    if (p.device === 'drone') {
      const dr = p.drone; if (!dr || !dr.alive) { p.device = null; return; }
      dr.yaw = p.yaw; dr.pitch = p.pitch;
      stepDrone(this.world, dr, { yaw: p.yaw, f: c.f, r: c.r, b }, dt, !!(dr.jam || (dr.dis && dr.dis > this.time)));
      if (dr.jam || (dr.dis && dr.dis > this.time)) return;
      // Markieren
      const pressed = fireBit && !p.fireHeld; p.fireHeld = fireBit;
      if (pressed) this.droneMark(p, dr);
    } else if (p.device === 'cam') {
      const cs = this.cams(); const cam = cs[clamp(p.camIdx, 0, cs.length - 1)]; if (!cam) { p.device = null; return; }
      cam.vy = cam.yaw + clamp(angDiff(p.yaw, cam.yaw), -1.0, 1.0); cam.vp = clamp(p.pitch, -0.9, 0.5);
    }
  }
  droneMark(p, dr) {
    const d = fwd(dr.yaw, dr.pitch); let best = null, bt = 40;
    const wall = this.world.raycast(dr.x, dr.y, dr.z, d[0], d[1], d[2], 40, b => b.k === 'glass');
    if (wall) bt = wall.t;
    for (const q of this.players.values()) {
      if (!q.alive || q.side === p.side) continue; const m = q.ms;
      const h = rayAABB(dr.x, dr.y, dr.z, d[0], d[1], d[2], { x0: m.x - 0.45, x1: m.x + 0.45, y0: m.y, y1: m.y + 1.9, z0: m.z - 0.45, z1: m.z + 0.45 });
      if (h !== null && h < bt) { bt = h; best = q; }
    }
    if (best) { p.rs.marks++; this.marks[p.side].set(best.id, this.time + 11); this.ev({ e: 'mark', to: p.side, v: best.id }, q => q.side === p.side); p.pts += 10; }
  }

  updateCameras(dt) {
    this._camT = (this._camT || 0) + dt; if (this._camT < 0.25) return; this._camT = 0;
    const T = this.time; if (this.phase !== 'action') return;
    for (const c of this.cams()) {
      if (c.dead || (c.dis && c.dis > T)) continue;
      const f = fwd(c.vy, c.vp);
      for (const q of this.players.values()) {
        if (!q.alive || q.side === TEAM_DEF) continue;
        const tx = q.ms.x - c.x, ty = q.ms.y + 1.2 - c.y, tz = q.ms.z - c.z, dist = Math.hypot(tx, ty, tz); if (dist > c.range) continue;
        const dot = (tx * f[0] + ty * f[1] + tz * f[2]) / dist; if (Math.acos(clamp(dot, -1, 1)) > c.fov) continue;
        if (!this.world.los(c.x, c.y, c.z, q.ms.x, q.ms.y + 1.2, q.ms.z) && !this.world.los(c.x, c.y, c.z, q.ms.x, q.ms.y + 1.7, q.ms.z)) continue;
        if (!this.marks[TEAM_DEF].has(q.id)) this.ev({ e: 'spot', id: q.id }, p => p.side === TEAM_DEF);
        this.marks[TEAM_DEF].set(q.id, T + 3);
      }
    }
  }

  // Kameras beschädigen (Kugel-Treffer auf Karten-Kameras)
  hurtCam(c, dmg) { c.hp -= dmg; if (c.hp <= 0 && !c.dead) { c.dead = true; this.ev({ e: 'camx', id: c.cid }, null); } }

  // ------------------------------------------------------------------ Zielobjekt
  updateCapture(dt) {
    if (this.phase !== 'action') return;
    const s = this.site; let atkIn = 0, defIn = 0;
    for (const p of this.players.values()) if (p.alive && Math.hypot(p.ms.x - s.x, p.ms.z - s.z) < s.r && Math.abs(p.ms.y - s.y) < 2.2) { if (p.side === TEAM_ATK) atkIn++; else defIn++; }
    const prev = this.capture;
    if (atkIn && !defIn) this.capture += dt; else if (defIn) this.capture = Math.max(0, this.capture - dt * 0.5); else this.capture = Math.max(0, this.capture - dt * 0.25);
    this.capState = atkIn && !defIn ? 1 : defIn && atkIn ? 2 : 0;
    if (this.capture >= RULES.captureTime) {
      for (const p of this.players.values()) if (p.side === TEAM_ATK && p.alive) p.pts += 50;
      this.endRound(TEAM_ATK, 'Objekt gesichert');
    }
    void prev;
  }

  // ------------------------------------------------------------------ Bewegung pro Tick
  updatePlayer(p, dt) {
    // Kamera-/Drohnenmodus: Körper bleibt stehen
    if (p.device === 'drone' && (!p.drone || !p.drone.alive)) p.device = null;
    // Gravitation für ruhende Spieler (Bots/Idle) wird über Cmds erledigt
    if (p.alive && p.hp < p.maxhp * 0 ) p.hp = 0;
    // Hit-Treffer an Kameras: Kugeln zerstören Map-Kameras (in traceBullet über Gadgets nicht erfasst)
  }

  ev(e, filter) { this.evq.push([e, filter]); }
  flushEvents() {
    if (!this.evq.length) return;
    const all = [], targeted = new Map();
    for (const [e, f] of this.evq) {
      if (!f) all.push(e);
      else { for (const p of this.players.values()) if (!p.bot && f(p)) { let a = targeted.get(p.id); if (!a) targeted.set(p.id, a = []); a.push(e); } }
    }
    this.evq.length = 0;
    for (const p of this.players.values()) {
      if (p.bot || p.ws.readyState !== 1) continue; const t = targeted.get(p.id);
      const list = t ? all.concat(t) : all; if (list.length) p.ws.send(JSON.stringify({ t: 'ev', e: list }));
    }
    // Bots hören Ereignisse (Kampfgeräusche) – siehe this.noises
    if (this.noises.length > 60) this.noises.splice(0, this.noises.length - 60);
  }

  // ------------------------------------------------------------------ Snapshots
  sendSnapshots() {
    const T = this.time;
    const base = [];
    for (const p of this.players.values()) {
      const m = p.ms; let f = 0;
      if (p.alive) f |= 1; if (m.crouch) f |= 2; if (p.ads) f |= 4; if (p.firing > 0) f |= 8; if (p.reloadEnd) f |= 16; if (p.device) f |= 32; if (p.flashT > 0) f |= 64; if (!m.ground) f |= 128;
      base.push({ i: p.id, x: r2(m.x), y: r2(m.y), z: r2(m.z), a: r2(p.yaw), p: r2(p.pitch), f, v: r2(p.speed || 0), w: p.weapons[p.cur] ? p.weapons[p.cur].id : '', l: r2(p.lean || 0), hp: p.alive ? Math.round(p.hp) : 0, s: p.side });
    }
    const drones = []; for (const p of this.players.values()) { const d = p.drone; if (d && d.alive) drones.push({ i: p.id, x: r2(d.x), y: r2(d.y), z: r2(d.z), a: r2(d.yaw), s: p.side, j: d.jam || (d.dis && d.dis > T) ? 1 : 0 }); }
    const prj = this.projs.map(q => [q.id, q.type, r2(q.x), r2(q.y), r2(q.z)]);
    const cams = this.cams().map(c => [c.cid, r2(c.vy), r2(c.vp), c.dis > T ? 1 : 0]);
    const timeLeft = Math.max(0, this.phaseT);
    for (const p of this.players.values()) {
      if (p.bot || p.ws.readyState !== 1) continue;
      const w = p.weapons[p.cur] || {}; const m = p.ms;
      const marks = []; for (const [id, t] of this.marks[p.side]) marks.push(id);
      const me = { ack: p.lastSeq, x: m.x, y: m.y, z: m.z, vx: r2(m.vx), vy: r2(m.vy), vz: r2(m.vz), g: m.ground ? 1 : 0, c: m.crouch ? 1 : 0, h: m.h, hp: Math.round(p.hp), mhp: p.maxhp, alive: p.alive ? 1 : 0,
        cur: p.cur, ammo: w.ammo, res: w.reserve, rl: p.reloadEnd ? r2(p.reloadEnd - p.clock) : 0, g1: p.g1 ? [p.g1.id, p.g1.n] : 0, g2: p.g2 ? [p.g2.id, p.g2.n] : 0, rf: p.rf, br: p.barr,
        sl: this.time - (p.wireT || -9) < 0.3 ? 1 : 0, bp: r2(p.bp || 0), bk: p.bk || '', dev: p.device, ci: p.camIdx, ft: r2(p.flashT), sw: p.swapEnd > p.clock ? 1 : 0, ch: [...this.gadgets.values()].some(g => g.type === 'charge' && g.owner === p.id) ? 1 : 0,
        dr: p.drone ? { x: r2(p.drone.x), y: r2(p.drone.y), z: r2(p.drone.z), vx: r2(p.drone.vx), vy: r2(p.drone.vy), vz: r2(p.drone.vz), hp: Math.round(p.drone.hp), al: p.drone.alive ? 1 : 0, j: p.drone.jam || (p.drone.dis && p.drone.dis > T) ? 1 : 0 } : 0 };
      const snap = { t: 'snap', n: base, dr: drones, pj: prj, cm: cams, me, rv: marks, ph: this.phase, tl: r2(timeLeft), cap: r2(this.capture / RULES.captureTime), cs: this.capState || 0, sc: this.score };
      p.ws.send(JSON.stringify(snap));
    }
  }

  syncJoiner(p) {
    this.send(p, { t: 'match', map: this.mapId, name: this.world.meta.name, join: true });
    this.send(p, { t: 'round', round: this.round, score: this.score, swapped: this.swapped, site: this.siteIdx, siteName: this.site.name, map: this.mapId, join: true });
    this.send(p, { t: 'ev', e: this.worldLog.slice() });
    const gl = [...this.gadgets.values()].map(g => ({ e: 'gad', id: g.id, type: g.type, x: r2(g.x), y: r2(g.y), z: r2(g.z), n: g.n || [0, 1, 0], side: g.side, owner: g.owner, yaw: g.yaw || 0 }));
    if (gl.length) this.send(p, { t: 'ev', e: gl });
    this.send(p, { t: 'phase', phase: this.phase, dur: this.phaseT, round: this.round, score: this.score });
    this.send(p, this.picksMsg());
    if (this.phase !== 'pick') { this.applyLoadout(p); }
  }
}

function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }

export function rayAABB(ox, oy, oz, dx, dy, dz, b) {
  let tmin = -Infinity, tmax = Infinity;
  for (const [o, d, lo, hi] of [[ox, dx, b.x0, b.x1], [oy, dy, b.y0, b.y1], [oz, dz, b.z0, b.z1]]) {
    if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return null; }
    else { let t1 = (lo - o) / d, t2 = (hi - o) / d; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; } if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2; if (tmin > tmax) return null; }
  }
  if (tmax < 0) return null; return Math.max(0, tmin);
}
