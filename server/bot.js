// STRYKE – Bot-KI (nutzt dieselben Kommandos wie menschliche Spieler)
import { WEAPONS, OPERATORS, PLAYER, clamp, TEAM_ATK, TEAM_DEF } from '../shared/data.js';
import { getNav } from '../shared/nav.js';

const DT = 1 / 30;
const ang = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const rnd = (a, b) => a + Math.random() * (b - a);

export class Bot {
  constructor() {
    this.skill = rnd(0.45, 0.85); this.path = null; this.pi = 0; this.goal = null; this.repath = 0; this.targetId = 0; this.react = 0;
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

    // ---- Wahrnehmung
    this.visT -= dt;
    if (this.visT <= 0) {
      this.visT = 0.12 + (1 - this.skill) * 0.12; this.visible = [];
      const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
      for (const q of room.players.values()) {
        if (!q.alive || q.side === p.side) continue;
        const dx = q.ms.x - ex, dz = q.ms.z - ez, dist = Math.hypot(dx, dz, q.ms.y - m.y); if (dist > 55) continue;
        const dot = (dx * fx + dz * fz) / Math.max(0.01, Math.hypot(dx, dz));
        if (dot < 0.1 && dist > 5) continue;
        const qh = q.ms.crouch ? 0.9 : 1.4;
        if (!(W.los(ex, ey, ez, q.ms.x, q.ms.y + qh, q.ms.z) || W.los(ex, ey, ez, q.ms.x, q.ms.y + 1.6, q.ms.z))) continue;
        if (this.smokeBlocks(room, ex, ey, ez, q.ms.x, q.ms.y + qh, q.ms.z)) continue;
        this.visible.push({ q, dist });
      }
      this.visible.sort((a, b) => a.dist - b.dist);
      const first = this.visible[0];
      if (first) {
        if (this.targetId !== first.q.id) { this.targetId = first.q.id; this.react = rnd(0.25, 0.55) * (1.3 - this.skill); this.errYaw = rnd(-0.12, 0.12); this.errPitch = rnd(-0.08, 0.08); }
        this.lastSeen = { x: first.q.ms.x, y: first.q.ms.y, z: first.q.ms.z }; this.lastSeenT = T;
      } else if (T - this.lastSeenT > 1.2) this.targetId = 0;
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
      // Rudel-Verhalten: nicht alleine vorpreschen
      if (!this.investigate && !seeing && Math.hypot(site.x - ex, site.z - ez) > 8) {
        const allies = [...room.players.values()].filter(q => q.alive && q.side === p.side && q.id !== p.id && Math.hypot(q.ms.x - ex, q.ms.z - ez) < 10).length;
        if (allies === 0 && T - room.phaseStart(this) > 0) { /* weiter */ }
      }
    } else {
      goal = this.investigate && T < this.invT ? this.investigate : (this.hold || { x: site.x, y: site.y, z: site.z });
      if (this.investigate && (T >= this.invT || Math.hypot(this.investigate.x - ex, this.investigate.z - ez) < 2)) this.investigate = null;
      if (!this.investigate && this.hold && Math.hypot(this.hold.x - ex, this.hold.z - ez) < 4 && Math.random() < dt * 0.05) this.hold = { x: this.hold.x + rnd(-3, 3), y: this.hold.y, z: this.hold.z + rnd(-3, 3) };
    }
    const gDist = goal ? Math.hypot(goal.x - ex, goal.z - ez) : 0;

    // ---- Bewegung
    let wishX = 0, wishZ = 0, moving = false;
    const holdPos = p.side === TEAM_DEF && !this.investigate && gDist < 1.8;
    const atObjective = p.side === TEAM_ATK && gDist < 1.8 && !this.investigate;
    if (goal && !holdPos && !atObjective && !(seeing && p.side === TEAM_DEF && gDist < 14)) {
      this.repath -= dt; this.noPathT = (this.noPathT || 0) - dt;
      if ((this.noPathT <= 0) && (!this.path || this.repath <= 0 || (this.goal && Math.hypot(this.goal.x - goal.x, this.goal.z - goal.z) > 3))) {
        // Wegsuche ist begrenzt: höchstens eine pro Server-Tick (Rest wartet einen Tick), damit der Tick nie hängt
        if (room.pathBudget === undefined || room.pathBudget > 0) {
          if (room.pathBudget !== undefined) room.pathBudget--;
          this.path = nav.path({ x: ex, y: m.y, z: ez }, goal); this.pi = 0; this.goal = goal; this.repath = 2 + Math.random();
          if (!this.path) this.noPathT = 1.5 + Math.random();   // Ziel nicht erreichbar: nicht jeden Tick neu suchen
        }
      }
      if (this.path) {
        while (this.pi < this.path.length - 1 && Math.hypot(this.path[this.pi].x - ex, this.path[this.pi].z - ez) < 0.5 && Math.abs(this.path[this.pi].y - m.y) < 0.9) this.pi++;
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
      const head = Math.random() < 0.18 * this.skill; const ty = ty0 + (head ? 1.55 : 1.15);
      const dx = tx - ex, dz = tz - ez, dy = ty - ey, hd = Math.hypot(dx, dz);
      this.errYaw *= Math.pow(0.35, dt); this.errPitch *= Math.pow(0.35, dt);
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
      // Strafen
      if (seeing) {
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
    const turn = (aimYaw !== null && target && seeing ? 9 : 5) * (0.6 + this.skill * 0.6) * dt;
    if (aimYaw !== null) { const d = ang(aimYaw, p.yaw); p.yaw += clamp(d, -turn, turn); }
    if (aimPitch !== null) { p.pitch += clamp(aimPitch - p.pitch, -turn, turn); } else p.pitch *= 0.9;
    cmd.yaw = p.yaw; cmd.pitch = p.pitch;
    if (moving) {
      const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
      cmd.f = clamp(wishX * fx + wishZ * fz, -1, 1); cmd.r = clamp(wishX * rx + wishZ * rz, -1, 1);
      if (!seeing && cmd.f > 0.5 && !target) cmd.b |= 4; // sprinten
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
