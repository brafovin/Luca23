// STRYKE – Welt: zerstörbare Geometrie, Raycasts, Kollision
import { MAPS } from './maps.js';

export const FLOOR_H = 3.2, WALL_H = 3.0, CELL = 2;
export const HP = { panel: 100, door: 110, barr: 260, glass: 1, shield: 600 };

export class World {
  static nameOf(id) { return MAPS[id].name; }
  constructor(mapId) {
    this.mapId = mapId;
    this.def = MAPS[mapId];
    this.boxes = [];            // statische Basis-Boxen, Index = id
    this.units = [];            // Wandabschnitte (zerstörbar)
    this.openings = [];         // Türen / Fenster / Durchgänge
    this.meta = { attackerSpawns: [], sites: [], cameras: [], lights: [], decor: [], name: this.def.name, bounds: null, stairs: [] };
    this.dyn = new Map();       // dynamische Boxen (Barrikaden, Schilde)
    this.nextDyn = 100000;
    this._stamp = 1;
    this.grid = new Map();
    this._build();
    this._buildGrid();
    this._buildGates();
    this.baseCount = this.boxes.length;
    this._snapshotBase();
    this._buildGrid();
  }

  // Eingangssperren: In jedem Durchgang zwischen Außenbereich und überdachtem Gebäude liegt eine
  // unsichtbare, standardmäßig nicht-solide Sperre. Das Ereignis { e: 'gt', on } schaltet alle gleichzeitig
  // (Server und Client identisch). Der Gebäudeteil wird daran erkannt, dass über dem Durchgang
  // auf einer Seite eine Decke bzw. ein Dach liegt und auf der anderen nicht.
  _buildGates() {
    this.meta.gates = [];
    const roofed = (x, z, y) => { let hit = false; this.queryAABB(x - 0.05, y + 2.6, z - 0.05, x + 0.05, y + 40, z + 0.05, b => { if (b.mat !== 'invis') { hit = true; return true; } }); return hit; };
    for (const o of this.openings) {
      if (o.t === 'window') continue;
      const n = o.alongX ? [0, 1] : [1, 0];
      const rp = roofed(o.x + n[0], o.z + n[1], o.y);
      if (rp === roofed(o.x - n[0], o.z - n[1], o.y)) continue;
      const sg = rp ? -1 : 1;   // Richtung nach draußen (zur nicht überdachten Seite)
      const hw = o.w / 2 + 0.06, t = 0.34, y1 = o.y + FLOOR_H;
      const b = o.alongX ? this._box('static', o.x - hw, o.y, o.z - t, o.x + hw, y1, o.z + t, 'invis', { gate: true }) : this._box('static', o.x - t, o.y, o.z - hw, o.x + t, y1, o.z + hw, 'invis', { gate: true });
      b.solid = false;
      this.meta.gates.push({ id: b.id, x: o.x, y: o.y, z: o.z, w: o.w, alongX: o.alongX, op: o.id, ox: n[0] * sg, oz: n[1] * sg });
    }
  }

  // ---------------------------------------------------------------- Aufbau
  _box(k, x0, y0, z0, x1, y1, z1, mat, extra) {
    const b = { id: this.boxes.length, k, x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1), solid: true, hp: 0, mat: mat || 'plaster' };
    if (extra) Object.assign(b, extra);
    this.boxes.push(b);
    return b;
  }

  _build() {
    const W = this;
    const B = {
      wall: (fl, x0, z0, x1, z1, type = 'soft', openings = [], mat) => W._wall(fl, x0, z0, x1, z1, type, openings, mat),
      slab: (y, x0, z0, x1, z1, holes = [], mat = 'concrete') => W._slab(y, x0, z0, x1, z1, holes, mat),
      box: (x0, y0, z0, x1, y1, z1, mat = 'concrete', k = 'static', extra) => W._box(k, x0, y0, z0, x1, y1, z1, mat, extra),
      prop: (kind, x, y, z, w, h, d, mat = 'wood', opts = {}) => W._box('prop', x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, mat, { decor: kind, ...opts }),
      stairs: (x, z, dir, w, y0 = 0) => W._stairs(x, z, dir, w, y0),
      attackerSpawn: (x, z, yaw = 0) => W.meta.attackerSpawns.push({ x, y: 0, z, yaw }),
      site: (name, x, y, z, spawns, r = 2.6) => W.meta.sites.push({ name, x, y, z, r, spawns }),
      camera: (x, y, z, yaw, pitch = -0.25, name = 'CAM') => W.meta.cameras.push({ x, y, z, yaw, pitch, name }),
      light: (x, y, z, int = 1, color = 0xfff1d6, r = 10) => W.meta.lights.push({ x, y, z, int, color, r }),
      decor: (o) => W.meta.decor.push(o),
      // reine Render-Deko ohne Kollision (Monitore, Bilder, Schilder, Kabel ...). rot = Vierteldrehungen (0..3)
      deco: (kind, x, y, z, w, h, d, mat, opts = {}) => W.meta.decor.push({ t: 'prop', kind, x, y, z, w, h, d, mat, ...opts }),
      bounds: (x0, z0, x1, z1) => { W.meta.bounds = { x0, z0, x1, z1 }; },
      FLOOR_H, WALL_H,
    };
    this.def.build(B);
    const bd = this.meta.bounds || { x0: -10, z0: -10, x1: 40, z1: 30 };
    this.meta.bounds = bd;
    // unsichtbare Außenbegrenzung
    const t = 1, h = 12;
    this._box('static', bd.x0 - t, 0, bd.z0 - t, bd.x1 + t, h, bd.z0, 'invis');
    this._box('static', bd.x0 - t, 0, bd.z1, bd.x1 + t, h, bd.z1 + t, 'invis');
    this._box('static', bd.x0 - t, 0, bd.z0, bd.x0, h, bd.z1, 'invis');
    this._box('static', bd.x1, 0, bd.z0, bd.x1 + t, h, bd.z1, 'invis');
  }

  _slab(y, x0, z0, x1, z1, holes, mat) {
    let rects = [[x0, z0, x1, z1]];
    for (const h of holes) {
      const out = [];
      for (const r of rects) {
        const ix0 = Math.max(r[0], h[0]), iz0 = Math.max(r[1], h[1]), ix1 = Math.min(r[2], h[2]), iz1 = Math.min(r[3], h[3]);
        if (ix0 >= ix1 || iz0 >= iz1) { out.push(r); continue; }
        if (iz0 > r[1]) out.push([r[0], r[1], r[2], iz0]);
        if (iz1 < r[3]) out.push([r[0], iz1, r[2], r[3]]);
        if (ix0 > r[0]) out.push([r[0], iz0, ix0, iz1]);
        if (ix1 < r[2]) out.push([ix1, iz0, r[2], iz1]);
      }
      rects = out;
    }
    for (const r of rects) this._box('static', r[0], y - 0.2, r[1], r[2], y, r[3], mat, { slab: true });
  }

  _stairs(x, z, dir, w, y0) {
    // (x,z) = Anfang (unten), Aufstieg in Richtung dir; Breite w quer dazu
    const steps = 16, rise = FLOOR_H / steps, tread = 0.29;
    const d = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[dir];
    for (let i = 0; i < steps; i++) {
      const a = i * tread, b = a + tread;
      let x0, x1, z0, z1;
      if (d[0] !== 0) { x0 = x + d[0] * a; x1 = x + d[0] * b; z0 = z - w / 2; z1 = z + w / 2; }
      else { z0 = z + d[1] * a; z1 = z + d[1] * b; x0 = x - w / 2; x1 = x + w / 2; }
      this._box('static', x0, y0, z0, x1, y0 + rise * (i + 1), z1, 'wood', { step: true });
    }
    const len = steps * tread;
    const hole = d[0] !== 0 ? [Math.min(x, x + d[0] * len), z - w / 2, Math.max(x, x + d[0] * len), z + w / 2] : [x - w / 2, Math.min(z, z + d[1] * len), x + w / 2, Math.max(z, z + d[1] * len)];
    this.meta.stairs.push({ x, z, dir, w, y0, len, hole });
    return hole;
  }

  _wall(fl, x0, z0, x1, z1, type, openings, mat) {
    const y0 = fl * FLOOR_H, H = type === 'hard' ? FLOOR_H : WALL_H;
    const alongX = Math.abs(z1 - z0) < 1e-6;
    const L = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
    const dirv = alongX ? Math.sign(x1 - x0) || 1 : Math.sign(z1 - z0) || 1;
    const th = type === 'hard' ? 0.42 : 0.28;
    const m = mat || (type === 'hard' ? 'concrete' : 'plaster');
    const cx = alongX ? 0 : x0, cz = alongX ? z0 : z0;
    // Hilfsfunktion: Box entlang der Wandachse s0..s1, Höhe ya..yb
    const mk = (k, s0, s1, ya, yb, extra, tt = th) => {
      const a = Math.min(s0, s1), b = Math.max(s0, s1);
      if (alongX) { const xa = x0 + dirv * a, xb = x0 + dirv * b; return this._box(k, xa, ya, z0 - tt / 2, xb, yb, z0 + tt / 2, m, extra); }
      const za = z0 + dirv * a, zb = z0 + dirv * b; return this._box(k, x0 - tt / 2, ya, za, x0 + tt / 2, yb, zb, m, extra);
    };
    const ops = openings.map(o => ({ t: o.t || 'door', d: o.d, w: o.w || (o.t === 'window' ? 1.5 : 1.2), sw: o.sw || 1, hinge: o.hinge || 0 })).sort((a, b) => a.d - b.d);
    // Pfeiler an Wandenden: überstehen leicht, damit Ecken dicht sind
    let s = 0;
    const solidSeg = (a, b) => {
      if (b - a < 0.02) return;
      if (type === 'hard') { mk('static', a, b, y0, y0 + H); return; }
      // weiche Wand → Einheiten ≤ 3 m, Paneele 1 m
      const n = Math.max(1, Math.ceil((b - a) / 3));
      const ul = (b - a) / n;
      for (let u = 0; u < n; u++) {
        const ua = a + u * ul, ub = ua + ul;
        const unit = { id: this.units.length, panels: [], rf: false, rod: false, alongX, dirv, wx: alongX ? x0 + dirv * (ua + ub) / 2 : x0, wz: alongX ? z0 : z0 + dirv * (ua + ub) / 2, y0, len: ul, th, mat: m, fl };
        const pn = Math.max(1, Math.round(ul)); const pw = ul / pn;
        for (let i = 0; i < pn; i++) for (let j = 0; j < 3; j++) {
          const bx = mk('panel', ua + i * pw, ua + (i + 1) * pw, y0 + j * (H / 3), y0 + (j + 1) * (H / 3), { hp: HP.panel, unit: unit.id });
          unit.panels.push(bx.id);
        }
        this.units.push(unit);
      }
    };
    for (const o of ops) {
      const a = o.d - o.w / 2, b = o.d + o.w / 2;
      solidSeg(s, a);
      const ox = alongX ? x0 + dirv * o.d : x0, oz = alongX ? z0 : z0 + dirv * o.d;
      const rec = { id: this.openings.length, t: o.t, x: ox, z: oz, y: y0, w: o.w, alongX, th, box: -1, open: false, barr: 0, sw: o.sw, hinge: o.hinge, fl, mat: m, broken: false };
      if (o.t === 'door') {
        mk('static', a, b, y0 + 2.2, y0 + H, { lintel: true });
        const db = mk('door', a + 0.02, b - 0.02, y0, y0 + 2.2, { hp: HP.door, opening: rec.id, thin: true }, 0.07);
        rec.box = db.id; rec.h0 = 0; rec.h1 = 2.2;
      } else if (o.t === 'window') {
        mk('static', a, b, y0, y0 + 0.95, { sill: true });
        mk('static', a, b, y0 + 2.2, y0 + H, { lintel: true });
        const gb = mk('glass', a + 0.02, b - 0.02, y0 + 0.95, y0 + 2.2, { hp: HP.glass, opening: rec.id, thin: true }, 0.05);
        rec.box = gb.id; rec.h0 = 0.95; rec.h1 = 2.2;
      } else { // arch / Durchgang
        mk('static', a, b, y0 + 2.4, y0 + H, { lintel: true });
        rec.h0 = 0; rec.h1 = 2.4;
      }
      this.openings.push(rec);
      s = b;
    }
    solidSeg(s, L);
    void cx; void cz;
  }

  _snapshotBase() {
    this.base = this.boxes.map(b => ({ solid: b.solid, hp: b.hp }));
    this.meta.cameras.forEach((c, i) => { c.id = i; });
  }

  _buildGrid() {
    this.grid = new Map();
    for (const b of this.boxes) this._gridAdd(b);
    for (const b of this.dyn.values()) this._gridAdd(b);
  }
  _key(ix, iz) { return (ix + 512) * 1024 + (iz + 512); }
  _gridAdd(b) {
    const i0 = Math.floor(b.x0 / CELL), i1 = Math.floor(b.x1 / CELL), j0 = Math.floor(b.z0 / CELL), j1 = Math.floor(b.z1 / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = this._key(i, j); let a = this.grid.get(k); if (!a) { a = []; this.grid.set(k, a); } a.push(b);
    }
  }

  reset() {
    this.boxes.length = this.baseCount;
    this.boxes.forEach((b, i) => { b.solid = this.base[i].solid; b.hp = this.base[i].hp; });
    this.dyn.clear();
    for (const u of this.units) { u.rf = false; u.rod = false; }
    for (const o of this.openings) { o.open = false; o.barr = 0; o.broken = false; o.destroyed = false; }
    this._buildGrid();
  }

  getBox(id) { return id < this.baseCount ? this.boxes[id] : this.dyn.get(id); }

  // ---------------------------------------------------------------- Abfragen
  queryAABB(x0, y0, z0, x1, y1, z1, fn) {
    const i0 = Math.floor(x0 / CELL), i1 = Math.floor(x1 / CELL), j0 = Math.floor(z0 / CELL), j1 = Math.floor(z1 / CELL);
    const st = ++this._stamp;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const a = this.grid.get(this._key(i, j)); if (!a) continue;
      for (let n = 0; n < a.length; n++) {
        const b = a[n];
        if (b._st === st || !b.solid) continue; b._st = st;
        if (b.x1 > x0 && b.x0 < x1 && b.y1 > y0 && b.y0 < y1 && b.z1 > z0 && b.z0 < z1) { if (fn(b) === true) return b; }
      }
    }
    return null;
  }

  // Strahl gegen Boxen – nächster Treffer. opts.skip(box) -> true überspringt
  raycast(ox, oy, oz, dx, dy, dz, maxD, skip) {
    let best = null, bt = maxD;
    const st = ++this._stamp;
    // 2D-DDA durch das Grid
    let ix = Math.floor(ox / CELL), iz = Math.floor(oz / CELL);
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const tdx = dx !== 0 ? Math.abs(CELL / dx) : Infinity, tdz = dz !== 0 ? Math.abs(CELL / dz) : Infinity;
    let tmx = dx !== 0 ? ((dx > 0 ? (ix + 1) * CELL - ox : ox - ix * CELL) / Math.abs(dx)) : Infinity;
    let tmz = dz !== 0 ? ((dz > 0 ? (iz + 1) * CELL - oz : oz - iz * CELL) / Math.abs(dz)) : Infinity;
    let guard = 0;
    for (;;) {
      const a = this.grid.get(this._key(ix, iz));
      if (a) for (let n = 0; n < a.length; n++) {
        const b = a[n];
        if (b._st === st || !b.solid) continue; b._st = st;
        if (skip && skip(b)) continue;
        const h = rayBox(ox, oy, oz, dx, dy, dz, b);
        if (h && h.t < bt) { bt = h.t; best = { box: b, t: h.t, nx: h.nx, ny: h.ny, nz: h.nz }; }
      }
      const tn = Math.min(tmx, tmz);
      if (tn > bt || tn > maxD || ++guard > 400) break;
      if (tmx < tmz) { ix += sx; tmx += tdx; } else { iz += sz; tmz += tdz; }
    }
    return best;
  }

  // freie Sichtlinie (Glas blockiert nicht, Türen schon)
  los(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az; const d = Math.hypot(dx, dy, dz); if (d < 1e-4) return true;
    const h = this.raycast(ax, ay, az, dx / d, dy / d, dz / d, d - 0.02, b => b.k === 'glass');
    return !h;
  }

  // ---------------------------------------------------------------- Änderungen
  addDyn(id, k, x0, y0, z0, x1, y1, z1, extra) {
    const b = { id, k, x0, y0, z0, x1, y1, z1, solid: true, hp: 0, mat: 'wood', dyn: true, ...extra };
    this.dyn.set(id, b); this._gridAdd(b); if (id >= this.nextDyn) this.nextDyn = id + 1; return b;
  }
  removeDyn(id) { const b = this.dyn.get(id); if (b) { b.solid = false; b.dead = true; this.dyn.delete(id); } }

  // Wende ein Welt-Ereignis an (Server und Client identisch)
  apply(ev) {
    switch (ev.e) {
      case 'gt': { for (const g of this.meta.gates) this.boxes[g.id].solid = !!ev.on; break; }
      case 'pd': { const b = this.boxes[ev.id]; if (b) { b.solid = false; b.hp = 0; } break; }
      case 'gl': { const b = this.boxes[ev.id]; if (b) { b.solid = false; this.openings[b.opening].broken = true; } break; }
      case 'dr': { const o = this.openings[ev.id]; if (o) { o.open = ev.open; this.boxes[o.box].solid = !ev.open; } break; }
      case 'dd': { const o = this.openings[ev.id]; if (o) { o.open = true; o.destroyed = true; this.boxes[o.box].solid = false; this.boxes[o.box].hp = 0; } break; }
      case 'rf': { const u = this.units[ev.id]; if (u) u.rf = true; break; }
      case 'rodx': { const u = this.units[ev.id]; if (u) u.rod = false; break; }
      case 'rod': { const u = this.units[ev.id]; if (u) u.rod = true; break; }
      case 'bar': { // Barrikade
        const o = this.openings[ev.op]; o.barr = ev.id; const h = o.h1 - o.h0;
        const hw = o.w / 2, t = 0.16;
        const [x0, x1, z0, z1] = o.alongX ? [o.x - hw, o.x + hw, o.z - t, o.z + t] : [o.x - t, o.x + t, o.z - hw, o.z + hw];
        this.addDyn(ev.id, 'barr', x0, o.y + o.h0, z0, x1, o.y + o.h0 + h, z1, { hp: ev.hp || HP.barr, opening: o.id, mat: 'wood' });
        if (o.t === 'door') { o.open = false; this.boxes[o.box].solid = !o.destroyed; }
        break;
      }
      case 'barx': { const b = this.dyn.get(ev.id); if (b) { this.openings[b.opening].barr = 0; this.removeDyn(ev.id); } break; }
      case 'shd': { this.addDyn(ev.id, 'shield', ev.x0, ev.y0, ev.z0, ev.x1, ev.y1, ev.z1, { hp: HP.shield, mat: 'metal', owner: ev.owner, ang: ev.ang }); break; }
      case 'shx': { this.removeDyn(ev.id); break; }
    }
  }

  // Schaden auf eine Box (nur Server). Gibt Ereignisliste zurück (bereits angewendet).
  damageBox(b, dmg, melee = false) {
    const out = []; const push = ev => { this.apply(ev); out.push(ev); };
    if (!b || !b.solid) return out;
    switch (b.k) {
      case 'panel': {
        const u = this.units[b.unit]; if (u.rf) break;
        b.hp -= dmg; if (b.hp <= 0) push({ e: 'pd', id: b.id });
        break;
      }
      case 'glass': push({ e: 'gl', id: b.id }); break;
      case 'door': b.hp -= dmg; if (b.hp <= 0) push({ e: 'dd', id: b.opening }); break;
      case 'barr': b.hp -= dmg * (melee ? 1 : 0.9); if (b.hp <= 0) push({ e: 'barx', id: b.id }); break;
      case 'shield': b.hp -= dmg; if (b.hp <= 0) push({ e: 'shx', id: b.id }); break;
    }
    return out;
  }

  // Explosion: zerstört weiche Paneele im Radius. hard=true: verstärkte Wände ebenfalls
  explodeStructures(x, y, z, r, power, hard) {
    const out = []; const push = ev => { this.apply(ev); out.push(ev); };
    this.queryAABB(x - r, y - r, z - r, x + r, y + r, z + r, b => {
      const cx = Math.max(b.x0, Math.min(x, b.x1)), cy = Math.max(b.y0, Math.min(y, b.y1)), cz = Math.max(b.z0, Math.min(z, b.z1));
      const d = Math.hypot(cx - x, cy - y, cz - z); if (d > r) return false;
      // Sicht prüfen, damit Explosionen nicht durch Wände greifen (Paneel selbst ausgenommen)
      const dmg = power * (1 - d / r);
      if (b.k === 'panel') {
        const u = this.units[b.unit];
        if (u.rf && !hard) return false;
        b.hp -= dmg; if (b.hp <= 0) push({ e: 'pd', id: b.id });
      } else if (b.k === 'glass') push({ e: 'gl', id: b.id });
      else if (b.k === 'door') { b.hp -= dmg; if (b.hp <= 0) push({ e: 'dd', id: b.opening }); }
      else if (b.k === 'barr') { b.hp -= dmg; if (b.hp <= 0) push({ e: 'barx', id: b.id }); }
      else if (b.k === 'shield') { b.hp -= dmg * 0.3; if (b.hp <= 0) push({ e: 'shx', id: b.id }); }
      return false;
    });
    return out;
  }

  // Hohlladung: gesamte Einheit auflösen
  breachUnit(uid) {
    const out = []; const u = this.units[uid];
    for (const id of u.panels) { const b = this.boxes[id]; if (b.solid) { this.apply({ e: 'pd', id }); out.push({ e: 'pd', id }); } }
    return out;
  }
}

export function rayBox(ox, oy, oz, dx, dy, dz, b) {
  let tmin = -Infinity, tmax = Infinity, nx = 0, ny = 0, nz = 0;
  // X
  if (Math.abs(dx) < 1e-9) { if (ox < b.x0 || ox > b.x1) return null; }
  else { let t1 = (b.x0 - ox) / dx, t2 = (b.x1 - ox) / dx, n = -1; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; n = 1; } if (t1 > tmin) { tmin = t1; nx = n; ny = 0; nz = 0; } if (t2 < tmax) tmax = t2; if (tmin > tmax) return null; }
  if (Math.abs(dy) < 1e-9) { if (oy < b.y0 || oy > b.y1) return null; }
  else { let t1 = (b.y0 - oy) / dy, t2 = (b.y1 - oy) / dy, n = -1; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; n = 1; } if (t1 > tmin) { tmin = t1; nx = 0; ny = n; nz = 0; } if (t2 < tmax) tmax = t2; if (tmin > tmax) return null; }
  if (Math.abs(dz) < 1e-9) { if (oz < b.z0 || oz > b.z1) return null; }
  else { let t1 = (b.z0 - oz) / dz, t2 = (b.z1 - oz) / dz, n = -1; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; n = 1; } if (t1 > tmin) { tmin = t1; nx = 0; ny = 0; nz = n; } if (t2 < tmax) tmax = t2; if (tmin > tmax) return null; }
  if (tmax < 0) return null;
  if (tmin < 0) return { t: 0, nx: 0, ny: 0, nz: 0 };
  return { t: tmin, nx, ny, nz };
}
