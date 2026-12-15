// Navigationsgitter für Bots (0.5 m Raster, mehrere Ebenen)
const STEP = 0.5;
const cache = new Map();

export class Nav {
  constructor(world) {
    this.world = world; const bd = world.meta.bounds;
    this.x0 = bd.x0; this.z0 = bd.z0; this.nx = Math.ceil((bd.x1 - bd.x0) / STEP); this.nz = Math.ceil((bd.z1 - bd.z0) / STEP);
    this.nodes = []; this.cellNodes = new Array(this.nx * this.nz);
    // Türen für den Aufbau passierbar machen
    const doors = world.openings.filter(o => o.t === 'door').map(o => world.boxes[o.box]);
    const saved = doors.map(d => d.solid); doors.forEach(d => d.solid = false);
    this._build();
    doors.forEach((d, i) => { d.solid = saved[i]; });
  }
  free(x, y, z) { return !this.world.queryAABB(x - 0.28, y + 0.02, z - 0.28, x + 0.28, y + 1.7, z + 0.28, b => !(b.step && b.y1 <= y + 0.5)); }
  _build() {
    const w = this.world;
    for (let i = 0; i < this.nx; i++) for (let j = 0; j < this.nz; j++) {
      const x = this.x0 + (i + 0.5) * STEP, z = this.z0 + (j + 0.5) * STEP;
      const hs = new Set([0]);
      w.queryAABB(x - 0.2, -1, z - 0.2, x + 0.2, 7.5, z + 0.2, b => { if (b.y1 < 6.0 && b.y1 > 0.05) hs.add(Math.round(b.y1 * 1000) / 1000); return false; });
      // Türen sind für die Abfrage nicht solid -> Schwellen nicht relevant
      const list = [];
      for (const h of [...hs].sort((a, b) => a - b)) {
        if (!this.free(x, h, z)) continue;
        // Untergrund prüfen
        if (h > 0.01 && !w.queryAABB(x - 0.2, h - 0.03, z - 0.2, x + 0.2, h + 0.001, z + 0.2, () => true)) continue;
        const n = { id: this.nodes.length, x, y: h, z, i, j, adj: [] };
        this.nodes.push(n); list.push(n);
      }
      this.cellNodes[i * this.nz + j] = list;
    }
    for (const n of this.nodes) {
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        if (!di && !dj) continue;
        const ci = n.i + di, cj = n.j + dj; if (ci < 0 || cj < 0 || ci >= this.nx || cj >= this.nz) continue;
        for (const m of this.cellNodes[ci * this.nz + cj]) {
          const dy = m.y - n.y; if (Math.abs(dy) > 0.42) continue;
          const y = Math.max(n.y, m.y);
          if (!this.free((n.x + m.x) / 2, y + (dy > 0 ? 0 : 0), (n.z + m.z) / 2)) continue;
          if (di && dj && (!this.free(n.x + di * STEP, y, n.z) || !this.free(n.x, y, n.z + dj * STEP))) continue;
          n.adj.push([m.id, Math.hypot(di, dj) * STEP + Math.abs(dy) * 0.5]);
        }
      }
    }
  }
  nearest(x, y, z) {
    const i = Math.floor((x - this.x0) / STEP), j = Math.floor((z - this.z0) / STEP);
    let best = null, bd = 1e9;
    for (let r = 0; r <= 3 && !best; r++) {
      for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) {
        const ci = i + di, cj = j + dj; if (ci < 0 || cj < 0 || ci >= this.nx || cj >= this.nz) continue;
        for (const n of this.cellNodes[ci * this.nz + cj]) {
          const d = Math.hypot(n.x - x, n.z - z) + Math.abs(n.y - y) * 3; if (d < bd) { bd = d; best = n; }
        }
      }
    }
    return best;
  }
  path(a, b) {
    const s = this.nearest(a.x, a.y, a.z), g = this.nearest(b.x, b.y, b.z); if (!s || !g) return null;
    if (s === g) return [g];
    const open = new Heap(), came = new Map(), gs = new Map([[s.id, 0]]);
    open.push(s.id, 0);
    const h = n => Math.hypot(n.x - g.x, n.y - g.y, n.z - g.z) + 0;
    let guard = 0;
    while (open.size && guard++ < 150000) {
      const cur = open.pop();
      if (cur === g.id) {
        const out = [g]; let c = cur; while (came.has(c)) { c = came.get(c); out.push(this.nodes[c]); }
        return out.reverse();
      }
      const cn = this.nodes[cur], cg = gs.get(cur);
      for (const [mid, cost] of cn.adj) {
        const ng = cg + cost; if (ng < (gs.get(mid) ?? 1e9)) { gs.set(mid, ng); came.set(mid, cur); open.push(mid, ng + h(this.nodes[mid])); }
      }
    }
    return null;
  }
  // zufälliger erreichbarer Knoten im Umkreis
  randomNear(x, y, z, r, rnd = Math.random) {
    for (let k = 0; k < 20; k++) {
      const a = rnd() * Math.PI * 2, d = rnd() * r; const n = this.nearest(x + Math.cos(a) * d, y, z + Math.sin(a) * d);
      if (n && Math.abs(n.y - y) < 1.5) return n;
    }
    return this.nearest(x, y, z);
  }
}

class Heap {
  constructor() { this.a = []; this.size = 0; }
  push(v, p) { const a = this.a; a.push([v, p]); let i = a.length - 1; while (i > 0) { const q = (i - 1) >> 1; if (a[q][1] <= a[i][1]) break; [a[q], a[i]] = [a[i], a[q]]; i = q; } this.size++; }
  pop() { const a = this.a, t = a[0][0], l = a.pop(); this.size--; if (a.length) { a[0] = l; let i = 0; for (;;) { let m = i; const L = 2 * i + 1, R = L + 1; if (L < a.length && a[L][1] < a[m][1]) m = L; if (R < a.length && a[R][1] < a[m][1]) m = R; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return t; }
}

export function getNav(world) {
  let n = cache.get(world.mapId);
  if (!n) { n = new Nav(world); cache.set(world.mapId, n); }
  n.world = world; return n;
}
