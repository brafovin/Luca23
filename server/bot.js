// STRYKE – Bot-KI (nutzt dieselben Kommandos wie menschliche Spieler)
import { WEAPONS, OPERATORS, PLAYER, clamp, TEAM_ATK, TEAM_DEF } from '../shared/data.js';
import { getNav } from '../shared/nav.js';

const DT = 1 / 30;
const ang = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const rnd = (a, b) => a + Math.random() * (b - a);
// Schwierigkeit: Aufschlag auf das Können der Mitspieler (+) bzw. Abschlag für die Gegner (−) eines Menschen
// (getrennt nach Seite: Verteidiger haben durch den Zeitablauf einen Vorteil, Angreifer brauchen mehr Unterstützung)
export const BALANCE = { allyAtk: 0.14, allyDef: -0.04, foeAtk: 0.08, foeDef: -0.08 };

export class Bot {
  constructor() {
    this.skill = rnd(0.5, 0.8); this.cover = null; this.coverUntil = 0; this.coverCd = 0; this.coverHold = 0; this.nextErr = 0; this.path = null; this.pi = 0; this.goal = null; this.repath = 0; this.targetId = 0; this.react = 0;
    this.lastSeen = null; this.lastSeenT = -99; this.strafe = 1; this.strafeT = 0; this.stuck = 0; this.lastPos = null; this.lastPosT = 0; this.seq = 0;
    this.burst = 0; this.pause = 0; this.fireToggle = 0; this.errYaw = 0; this.errPitch = 0; this.crouchT = 0; this.hold = null; this.visT = 0; this.visible = [];
    this.actQ = []; this.investigate = null; this.invT = 0; this.wantFlash = 0; this.meleeT = 0; this.reloadT = 0; this.viewYaw = null;
  }

  onPrep(room, p) {
    this.path = null; this.targetId = 0; this.lastSeen = null; this.investigate = null; this.viewYaw = null; this.hold = null;
    if (p.side !== TEAM_DEF) return;
    const W = room.world, site = room.site;
    // Verstärken: Wände nahe des Ziels
    const units = W.units.filter(u => !u.rf && Math.abs(u.y0 - site.y) < 1.5).map(u => ({ u, d: Math.hypot(u.wx - site.x, u.wz - site.z) })).sort((a, b) => a.d - b.d).slice(0, 18);
    let n = p.rf;
    while (n > 0 && units.length) {
      const k = Math.floor(Math.random() * Math.min(units.length, 10)); const { u } = units.splice(k, 1)[0];
      if (u.rf) continue; const e = { e: 'rf', id: u.id }; W.apply(e); room.ev(e, null); room.worldLog.push(e); n--; p.rf--;
      if (p.g1 && p.g1.id === 'rod' && p.g1.n > 0 && !u.rod) { u.rod = true; const e2 = { e: 'rod', id: u.id }; room.ev(e2, null); room.worldLog.push(e2);
        const g = room.addGadget({ type: 'rod', owner: p.id, side: p.side, x: u.wx, y: u.y0 + 1.5, z: u.wz, n: u.alongX ? [0, 0, 1] : [1, 0, 0], unit: u.id, hp: 40, r: 0.28, elec: true }); void g; p.g1.n--; }
    }
    // Fenster verbarrikadieren
    const ops = W.openings.filter(o => o.t === 'window' && !o.barr && Math.abs(o.y - site.y) < 1.5 && Math.hypot(o.x - site.x, o.z - site.z) < 15).sort(() => Math.random() - 0.5);
    for (const o of ops) { if (p.barr <= 0 || Math.random() < 0.35) continue; const id = W.nextDyn++; const e = { e: 'bar', id, op: o.id, hp: 260 }; W.apply(e); room.ev(e, null); room.worldLog.push(e); p.barr--; if (p.barr < 2) break; }
    // Fallen
    const doors = W.openings.filter(o => (o.t === 'door' || o.t === 'arch') && Math.abs(o.y - site.y) < 1.5 && Math.hypot(o.x - site.x, o.z - site.z) < 12).sort(() => Math.random() - 0.5);
    const place = (g, type, extra) => {
      for (const o of doors) {
        if (g.n <= 0) break;
        const dx = site.x - o.x, dz = site.z - o.z, dl = Math.hypot(dx, dz) || 1;
        const x = o.x + dx / dl * 1.1 + rnd(-0.3, 0.3), z = o.z + dz / dl * 1.1 + rnd(-0.3, 0.3);
        if (W.queryAABB(x - 0.3, o.y + 0.05, z - 0.3, x + 0.3, o.y + 1.0, z + 0.3, () => true)) continue;
        room.addGadget({ type, owner: p.id, side: p.side, x, y: o.y + 0.02, z, n: [0, 1, 0], ...extra }); g.n--;
        doors.splice(doors.indexOf(o), 1); if (Math.random() < 0.5) break;
      }
    };
    if (p.g1 && p.g1.id === 'mine') place(p.g1, 'mine', { hp: 20, r: 0.3, elec: true, armT: 1.5 });
    if (p.g1 && p.g1.id === 'jammer' && p.g1.n > 0) { room.addGadget({ type: 'jammer', owner: p.id, side: p.side, x: site.x + rnd(-2, 2), y: site.y + 0.02, z: site.z + rnd(-2, 2), n: [0, 1, 0], hp: 40, r: 0.3, elec: true }); p.g1.n--; }
    if (p.g2 && p.g2.id === 'wire') place(p.g2, 'wire', { hp: 30, r: 0.4 });
    // Halteposition
    const sp = site.spawns[Math.floor(Math.random() * site.spawns.length)];
    this.hold = { x: sp[0] + rnd(-1.5, 1.5), y: sp[1], z: sp[2] + rnd(-1.5, 1.5) };
  }

  eye(p) { return p.ms.y + (p.ms.crouch ? PLAYER.crouchEye : PLAYER.eye); }

  think(room, p, dt) {
    const W = room.world, nav = room.nav, ph = room.phase, m = p.ms;
    const cmd = { s: ++this.seq, dt, f: 0, r: 0, yaw: p.yaw, pitch: p.pitch, b: 0, a: [], lean: 0 };
    if (ph === 'pick' || ph === 'roundend' || ph === 'warm') return cmd;
    const T = room.time;
    if (p.flashT > 0) { // geblendet: ungezielt
      cmd.f = Math.random() < 0.5 ? -1 : 0; cmd.yaw += Math.sin(T * 5) * 0.03; return cmd;
    }
    const wdef = WEAPONS[p.weapons[p.cur].id], ws = p.weapons[p.cur];
    const ex = m.x, ey = this.eye(p), ez = m.z;
    // Schwierigkeit: Mitspieler eines Menschen zielen und reagieren besser, die Gegner etwas schwächer (nur wenn genau ein Team Menschen hat)
    const ally = room.ht && room.ht.size === 1 && room.ht.has(p.team), foe = room.ht && room.ht.size === 1 && !room.ht.has(p.team);
    const sk = clamp(this.skill + (ally ? (p.side === TEAM_ATK ? BALANCE.allyAtk : BALANCE.allyDef) : foe ? (p.side === TEAM_ATK ? BALANCE.foeAtk : BALANCE.foeDef) : 0), 0.3, 0.97);
    const humansHere = ally ? [...room.players.values()].filter(q => !q.bot && q.alive && q.side === p.side) : [];

    // ---- Wahrnehmung
    this.visT -= dt;
    if (this.visT <= 0) {
      this.visT = 0.12 + (1 - sk) * 0.12; this.visible = [];
      const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
      for (const q of room.players.values()) {
        if (!q.alive || q.side === p.side) continue;
        const dx = q.ms.x - ex, dz = q.ms.z - ez, dist = Math.hypot(dx, dz, q.ms.y - m.y); if (dist > 55) continue;
        const dot = (dx * fx + dz * fz) / Math.max(0.01, Math.hypot(dx, dz));
        if (dot < 0.25 && dist > 4) continue;   // Sichtfeld: Gegner seitlich/hinter dem Bot werden nicht sofort bemerkt
        const qh = q.ms.crouch ? 0.9 : 1.4;
        if (!(W.los(ex, ey, ez, q.ms.x, q.ms.y + qh, q.ms.z) || W.los(ex, ey, ez, q.ms.x, q.ms.y + 1.6, q.ms.z))) continue;
        if (this.smokeBlocks(room, ex, ey, ez, q.ms.x, q.ms.y + qh, q.ms.z)) continue;
        this.visible.push({ q, dist });
      }
      // Ziel-Priorität: nächster Gegner; Gegner, die einen Menschen aus dem eigenen Team bedrängen, zählen als näher (Mitspieler unterstützen)
      for (const v of this.visible) { v.pri = v.dist; for (const h of humansHere) if (Math.hypot(v.q.ms.x - h.ms.x, v.q.ms.z - h.ms.z) < 14) { v.pri -= 7; break; } }
      this.visible.sort((a, b) => a.pri - b.pri);
      const first = this.visible[0];
      if (first) {
        if (this.targetId !== first.q.id) { this.targetId = first.q.id; this.aimHead = Math.random() < 0.22 * sk * sk; this.react = rnd(0.35, 0.7) * (1.4 - sk) + first.dist / 70; const e0 = (1.25 - sk) * 0.1; this.errYaw = rnd(-1, 1) * e0; this.errPitch = rnd(-1, 1) * e0 * 0.6; }
        room.callouts && room.callouts[p.side].set(first.q.id, { x: first.q.ms.x, y: first.q.ms.y, z: first.q.ms.z, t: T });
        this.lastSeen = { x: first.q.ms.x, y: first.q.ms.y, z: first.q.ms.z }; this.lastSeenT = T;
      } else if (T - this.lastSeenT > 1.2) this.targetId = 0;
      // Teamaufklärung: gemeldete Gegner (Mensch, Drohne, andere Bots) ansteuern
      if (!first && !this.investigate && !this.cover && room.callouts && (ally || Math.random() < 0.5)) {
        let best = null, bd = 35; for (const c of room.callouts[p.side].values()) { if (T - c.t > 4) continue; const d = Math.hypot(c.x - ex, c.z - ez); if (d < bd && d > 4) { bd = d; best = c; } }
        if (best) { this.investigate = { x: best.x, y: best.y, z: best.z }; this.invT = T + 4; }
      }
      // Geräusche
      if (!first) for (const n of room.noises) {
        if (T - n.t > 0.8 || n.side === p.side) continue; if (Math.hypot(n.x - ex, n.z - ez) > n.r * 0.75) continue;
        if (!this.investigate || Math.random() < 0.3) { if (p.side === TEAM_ATK || Math.random() < 0.55) { this.investigate = { x: n.x, y: n.y, z: n.z }; this.invT = T + 5; } }
      }
    }
    const target = this.targetId ? room.players.get(this.targetId) : null;
    const seeing = target && target.alive && this.visible.some(v => v.q.id === target.id);

    // ---- Ziel / Pfad
    let goal = null;
    const site = room.site;
    if (p.side === TEAM_ATK) {
      goal = this.investigate && T < this.invT && Math.random() < 2 ? this.investigate : { x: site.x, y: site.y, z: site.z };
      if (this.investigate && T >= this.invT) this.investigate = null;
      if (this.investigate && Math.hypot(this.investigate.x - ex, this.investigate.z - ez) < 2) this.investigate = null;
      // Rudel-Verhalten: nicht alleine vorpreschen. Wer deutlich näher am Ziel ist als seine Gruppe (Mensch im Team bzw. Mitspieler in 30 m), wartet dort höchstens
      // 8 s (danach geht er weiter) – so entsteht Begleitschutz, aber kein Stillstand, wenn der Mensch zurückbleibt.
      if (!this.investigate && !seeing && T > (this.packCd || 0) && Math.hypot(site.x - ex, site.z - ez) > 10) {
        const squad = [...room.players.values()].filter(q => q.alive && q.side === p.side && q.id !== p.id && Math.hypot(q.ms.x - ex, q.ms.z - ez) < 30);
        const hum = squad.find(q => !q.bot);
        const ref = hum ? { x: hum.ms.x, y: hum.ms.y, z: hum.ms.z } : squad.length >= 2 ? { x: squad.reduce((a, q) => a + q.ms.x, 0) / squad.length, y: m.y, z: squad.reduce((a, q) => a + q.ms.z, 0) / squad.length } : null;
        if (ref) {
          const mySite = Math.hypot(site.x - ex, site.z - ez), refSite = Math.hypot(site.x - ref.x, site.z - ref.z), gap = ally ? 6 : 10;
          if (mySite < refSite - gap) {
            this.packWait = (this.packWait || 0) + dt; if (this.packWait > 8) { this.packCd = T + 25; this.packWait = 0; }
            if (!this.packGoal || T > this.packT || Math.hypot(this.packGoal.x - ref.x, this.packGoal.z - ref.z) > 6) { const near = nav.randomNear(ref.x + rnd(-2, 2), ref.y, ref.z + rnd(-2, 2), 3); this.packGoal = near ? { x: near.x, y: near.y, z: near.z } : ref; this.packT = T + 2.5; }   // nicht jeden Tick neu suchen
            goal = this.packGoal;
          } else this.packWait = Math.max(0, (this.packWait || 0) - dt);
        }
      }
    } else {
      goal = this.investigate && T < this.invT ? this.investigate : (this.hold || { x: site.x, y: site.y, z: site.z });
      if (this.investigate && (T >= this.invT || Math.hypot(this.investigate.x - ex, this.investigate.z - ez) < 2)) this.investigate = null;
      if (!this.investigate && this.hold && Math.hypot(this.hold.x - ex, this.hold.z - ez) < 4 && Math.random() < dt * 0.05) this.hold = { x: this.hold.x + rnd(-3, 3), y: this.hold.y, z: this.hold.z + rnd(-3, 3) };
    }
    // ---- Deckung: bei Beschuss, geringer Gesundheit oder beim Nachladen hinter eine nahe Ecke gehen (ohne Sichtlinie zum Gegner), kurz warten, dann weiterkämpfen
    if (this.cover && (T > this.coverUntil || !target)) { this.cover = null; }
    if (!this.cover && ph === 'action' && seeing && T > this.coverCd && (room.coverBudget === undefined || room.coverBudget > 0)) {
      const hurtNow = T - (p.lastHit || 0) < 1.0, lowHp = p.hp < p.maxhp * 0.45, reloading = !!p.reloadEnd;
      const d0 = Math.hypot(target.ms.x - ex, target.ms.z - ez);
      if (d0 > 3 && ((hurtNow && p.hp < p.maxhp * 0.8) || lowHp || reloading) && (ally || Math.random() < 0.7)) {
        if (room.coverBudget !== undefined) room.coverBudget--;   // höchstens zwei Deckungssuchen pro Tick
        const tx = target.ms.x, ty = target.ms.y + 1.4, tz = target.ms.z; let best = null, bs = 1e9;
        for (let k = 0; k < 14; k++) {
          const n = nav.randomNear(ex, m.y, ez, 9); if (!n || Math.abs(n.y - m.y) > 1) continue;
          const d = Math.hypot(n.x - ex, n.z - ez); if (d < 1.5) continue;
          if (W.los(n.x, n.y + 1.5, n.z, tx, ty, tz) || W.los(n.x, n.y + 0.9, n.z, tx, ty, tz)) continue;   // Deckung = keine Sichtlinie zum Gegner
          const towards = Math.hypot(n.x - tx, n.z - tz) < d0 - 2 ? 6 : 0;                                  // nicht auf den Gegner zu laufen
          const sc = d + towards; if (sc < bs) { bs = sc; best = n; }
        }
        if (best) { this.cover = { x: best.x, y: best.y, z: best.z }; this.coverUntil = T + rnd(2.2, 4.0); this.coverCd = T + 7; this.coverHold = 0; }
      }
    }
    if (this.cover) goal = this.cover;
    const gDist = goal ? Math.hypot(goal.x - ex, goal.z - ez) : 0;
    const inCover = !!this.cover && gDist < 1.0;

    // ---- Bewegung
    let wishX = 0, wishZ = 0, moving = false;
    const holdPos = inCover || (p.side === TEAM_DEF && !this.investigate && gDist < 1.8);
    const atObjective = p.side === TEAM_ATK && gDist < 1.8 && !this.investigate && !this.cover;
    if (goal && !holdPos && !atObjective && (this.cover || !(seeing && p.side === TEAM_DEF && gDist < 14))) {
      this.repath -= dt; this.noPathT = (this.noPathT || 0) - dt;
      if ((this.noPathT <= 0) && (!this.path || this.repath <= 0 || (this.goal && Math.hypot(this.goal.x - goal.x, this.goal.z - goal.z) > 3))) {
        // Wegsuche ist begrenzt: höchstens eine pro Server-Tick (Rest wartet einen Tick), damit der Tick nie hängt
        if (room.pathBudget === undefined || room.pathBudget > 0) {
          if (room.pathBudget !== undefined) room.pathBudget--;
          const tp = performance.now(); this.path = nav.path({ x: ex, y: m.y, z: ez }, goal); if (performance.now() - tp > 8) room.pathBudget = 0;
          /* teure Suche (> 8 ms): weitere Bots erst im nächsten Tick */
          this.pi = 0; this.goal = goal; this.repath = 2 + Math.random();
          if (!this.path) this.noPathT = 1.5 + Math.random();   // Ziel nicht erreichbar: nicht jeden Tick neu suchen
        }
      }
      if (this.path) {
        while (this.pi < this.path.length - 1 && Math.hypot(this.path[this.pi].x - ex, this.path[this.pi].z - ez) < (this.path[this.pi].step || Math.abs(this.path[this.pi].y - m.y) > 0.1 ? 0.28 : 0.5) && this.path[this.pi].y - m.y < 0.35) this.pi++;   // auf Treppen genau über die Stufen laufen, nicht seitlich abkürzen
        const n = this.path[Math.min(this.pi, this.path.length - 1)];
        // gerade Linie überspringen: nimm den entferntesten sichtbaren Knoten (näherungsweise)
        const dx = n.x - ex, dz = n.z - ez, dl = Math.hypot(dx, dz);
        if (dl > 0.15) { wishX = dx / dl; wishZ = dz / dl; moving = true; }
      }
    } else if (holdPos && seeing && Math.random() < dt * 0.4) this.crouchT = T + rnd(0.6, 1.8);

    // ---- Zielen & Schießen
    let aimYaw = null, aimPitch = null, fire = false;
    if (target && (seeing || T - this.lastSeenT < 0.6)) {
      const tx = (seeing ? target.ms.x : this.lastSeen.x), tz = (seeing ? target.ms.z : this.lastSeen.z), ty0 = seeing ? target.ms.y : this.lastSeen.y;
      const ty = ty0 + (this.aimHead ? 1.55 : 1.15);
      const dx = tx - ex, dz = tz - ez, dy = ty - ey, hd = Math.hypot(dx, dz);
      // Zielfehler: bleibt bestehen (halbiert sich in ~1,2 s) und bekommt laufend neues Rauschen – größer bei Entfernung, eigener Bewegung und schnellen Zielen.
      // So treffen Bots nicht sofort perfekt, sondern wie ein Mensch: erst ungenau, dann besser.
      { const spT = seeing ? Math.hypot(target.ms.vx || 0, target.ms.vz || 0) : 0, spM = Math.hypot(m.vx || 0, m.vz || 0); this.nextErr -= dt;
        if (this.nextErr <= 0) { this.nextErr = rnd(0.35, 0.7); const k = (1.25 - sk) * 0.08 * (0.5 + spT * 0.12 + spM * 0.1 + hd / 80); this.errYaw += rnd(-1, 1) * k; this.errPitch += rnd(-1, 1) * k * 0.6; } }
      this.errYaw *= Math.pow(0.55, dt); this.errPitch *= Math.pow(0.55, dt);
      aimYaw = Math.atan2(-dx, -dz) + this.errYaw; aimPitch = Math.atan2(dy, hd) + this.errPitch;
      if (this.react > 0) this.react -= dt;
      else if (seeing && !p.reloadEnd) {
        const err = Math.abs(ang(aimYaw, p.yaw)) + Math.abs(aimPitch - p.pitch);
        const dist = Math.hypot(dx, dy, dz);
        if (err < 0.06 + 1.2 / Math.max(6, dist)) {
          if (wdef.auto) { this.burst -= dt; if (this.burst < 0 && this.pause <= 0) { this.pause = rnd(0.15, 0.5); } if (this.pause > 0) { this.pause -= dt; if (this.pause <= 0) this.burst = rnd(0.4, 1.1) * (wdef.type === 'lmg' ? 2 : 1); } else fire = true; }
          else { this.fireToggle -= dt; if (this.fireToggle <= 0) { fire = true; this.fireToggle = (60 / wdef.rpm) + rnd(0.05, 0.25); } }
        }
      }
      // Strafen (nicht auf dem Weg in die Deckung)
      if (seeing && !this.cover) {
        this.strafeT -= dt; if (this.strafeT <= 0) { this.strafe = Math.random() < 0.5 ? -1 : 1; this.strafeT = rnd(0.5, 1.5); }
        const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
        const dist = Math.hypot(dx, dz);
        let fwdv = 0;
        if (p.side === TEAM_ATK && dist > 12) fwdv = 0.7; else if (dist < 5 && p.side === TEAM_DEF) fwdv = -0.4;
        wishX = fx * fwdv + rx * this.strafe * 0.8; wishZ = fz * fwdv + rz * this.strafe * 0.8; moving = true;
        if (p.side === TEAM_DEF && T < this.crouchT) cmd.b |= 2;
      }
    } else if (p.side === TEAM_DEF && !this.investigate && ph === 'action') {
      // Ecken sichern: langsam umsehen
      if (this.viewYaw === null || Math.random() < dt * 0.4) this.viewYaw = p.yaw + rnd(-1.2, 1.2);
      aimYaw = this.viewYaw; aimPitch = 0;
    }
    // Blickrichtung bei Bewegung
    if (aimYaw === null) {
      if (moving && (wishX || wishZ)) { aimYaw = Math.atan2(-wishX, -wishZ); aimPitch = 0; }
    }
    // sanftes Drehen
    const turn = (aimYaw !== null && target && seeing ? (foe ? 5.5 : 8) : 5) * (0.6 + sk * 0.6) * dt;
    if (aimYaw !== null) { const d = ang(aimYaw, p.yaw); p.yaw += clamp(d, -turn, turn); }
    if (aimPitch !== null) { p.pitch += clamp(aimPitch - p.pitch, -turn, turn); } else p.pitch *= 0.9;
    cmd.yaw = p.yaw; cmd.pitch = p.pitch;
    if (moving) {
      const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
      cmd.f = clamp(wishX * fx + wishZ * fz, -1, 1); cmd.r = clamp(wishX * rx + wishZ * rz, -1, 1);
      if (!seeing && cmd.f > 0.5 && !target && gDist > 22 && !this.cover) cmd.b |= 4; // sprinten nur auf langen Wegen (nahe am Gegner leise gehen)
    }
    // ---- Hänger / Türen
    if (moving) {
      this.lastPosT += dt;
      if (this.lastPosT > 0.5) {
        const moved = this.lastPos ? Math.hypot(m.x - this.lastPos.x, m.z - this.lastPos.z) : 9; this.lastPos = { x: m.x, z: m.z }; this.lastPosT = 0;
        if (moved < 0.25) this.stuck++; else this.stuck = 0;
      }
      if (this.stuck > 0) {
        // Tür?
        const f = [-Math.sin(p.yaw), -Math.cos(p.yaw)];
        let opened = false;
        for (const o of W.openings) if (o.t === 'door' && !o.open && !o.barr && !o.destroyed && Math.hypot(o.x - ex, o.z - ez) < 1.9 && Math.abs(o.y - m.y) < 1) { cmd.a.push('use'); opened = true; break; }
        if (!opened) {
          const h = W.raycast(ex, m.y + 0.9, ez, f[0], 0, f[1], 1.6, null);
          if (h && ['barr', 'door', 'glass', 'panel'].includes(h.box.k) && this.stuck > 1) { if (T > this.meleeT) { cmd.a.push('melee'); this.meleeT = T + 0.8; } }
          else if (this.stuck > 2) { cmd.b |= 1; this.path = null; }
          else if (h && h.box.k === 'prop') cmd.b |= 1;
        }
        if (this.stuck > 6) { this.path = null; this.stuck = 0; }
      }
    }
    // ---- Aktionen
    if (inCover) cmd.b |= 2;   // in Deckung ducken
    if (fire) cmd.b |= 8;
    if (ws.ammo === 0 && !p.reloadEnd && ws.reserve > 0) cmd.a.push('reload');
    else if (!target && ws.ammo < wdef.mag * 0.5 && !p.reloadEnd && ws.reserve > 0 && T > this.reloadT) { cmd.a.push('reload'); this.reloadT = T + 3; }
    if (ws.ammo === 0 && ws.reserve === 0 && p.cur === 0) cmd.a.push('w1');
    if (!target && p.cur === 1 && p.weapons[0].ammo > 0) cmd.a.push('w0');
    // Gadgets
    const g2 = p.g2, g1 = p.g1; this.wantFlash -= dt;
    if (p.side === TEAM_ATK && g2 && (g2.id === 'flash') && g2.n > 0 && !seeing && T - this.lastSeenT < 3 && this.lastSeen && this.wantFlash <= 0) {
      const d = Math.hypot(this.lastSeen.x - ex, this.lastSeen.z - ez); if (d > 3 && d < 14 && W.los(ex, ey, ez, this.lastSeen.x, ey, this.lastSeen.z)) {
        p.yaw = Math.atan2(-(this.lastSeen.x - ex), -(this.lastSeen.z - ez)); cmd.yaw = p.yaw; p.pitch = 0.18; cmd.pitch = 0.18; cmd.a.push('g2'); this.wantFlash = 6; }
    }
    if (g1 && g1.id === 'stim' && g1.n > 0 && T > (this.stimT || 0)) {
      for (const q of room.players.values()) if (q.alive && q.side === p.side && q.id !== p.id && q.hp < q.maxhp * 0.6 && Math.hypot(q.ms.x - ex, q.ms.z - ez) < 12 && W.los(ex, ey, ez, q.ms.x, q.ms.y + 1.2, q.ms.z)) {
        p.yaw = Math.atan2(-(q.ms.x - ex), -(q.ms.z - ez)); p.pitch = Math.atan2(q.ms.y + 1.2 - ey, Math.hypot(q.ms.x - ex, q.ms.z - ez)); cmd.yaw = p.yaw; cmd.pitch = p.pitch; cmd.a.push('g1'); this.stimT = T + 5; break;
      }
    }
    if (p.side === TEAM_ATK && g1 && (g1.id === 'blast') && g1.n > 0 && seeing && Math.random() < dt * 0.15 && this.visible[0].dist > 5 && this.visible[0].dist < 18 && T > (this.gT || 0)) { cmd.a.push('g1'); this.gT = T + 8; }
    return cmd;
  }

  smokeBlocks(room, ax, ay, az, bx, by, bz) {
    for (const g of room.gadgets.values()) {
      if (g.type !== 'smoke') continue;
      const dx = bx - ax, dy = by - ay, dz = bz - az, L2 = dx * dx + dy * dy + dz * dz; if (L2 < 1e-6) continue;
      let t = ((g.x - ax) * dx + (g.y + 1 - ay) * dy + (g.z - az) * dz) / L2; t = clamp(t, 0, 1);
      if (Math.hypot(ax + dx * t - g.x, ay + dy * t - g.y - 1, az + dz * t - g.z) < g.r * 0.9) return true;
    }
    return false;
  }
}
void OPERATORS; void getNav; void DT;
