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
    this._components();
  }
  // Spielerkapsel: Radius 0,3, Höhe 1,8 – das Netz rechnet mit etwas Spiel (0,30 / 2,05: eine Stufe Reserve nach oben), damit Bots weder an Türrahmen noch mit dem Kopf an Treppendecken hängen bleiben
  // Zusammenhangskomponenten: Ziele in einer abgeschnittenen Ecke werden sofort erkannt (statt den ganzen Graphen vergeblich zu durchsuchen)
  _components() {
    let c = 0; for (const n of this.nodes) n.comp = -1;
    for (const n of this.nodes) { if (n.comp >= 0) continue; c++; n.comp = c; const st = [n]; while (st.length) { const a = st.pop(); for (const [m] of a.adj) { const b = this.nodes[m]; if (b.comp < 0) { b.comp = c; st.push(b); } } } }
    this.ncomp = c;
  }
  free(x, y, z) { return !this.world.queryAABB(x - 0.3, y + 0.02, z - 0.3, x + 0.3, y + 2.05, z + 0.3, b => !(b.step && b.y1 <= y + 0.5)); }
  _build() {
    const w = this.world;
    for (let i = 0; i < this.nx; i++) for (let j = 0; j < this.nz; j++) {
      const x = this.x0 + (i + 0.5) * STEP, z = this.z0 + (j + 0.5) * STEP;
      const hs = new Set([0]), stepH = new Set();
      w.queryAABB(x - 0.2, -1, z - 0.2, x + 0.2, 7.5, z + 0.2, b => { if (b.y1 < 6.0 && b.y1 > 0.05) { const h = Math.round(b.y1 * 1000) / 1000; hs.add(h); if (b.step) stepH.add(h); } return false; });
      // Türen sind für die Abfrage nicht solid -> Schwellen nicht relevant
      const list = [];
      for (const h of [...hs].sort((a, b) => a - b)) {
        if (!this.free(x, h, z)) continue;
        // Untergrund prüfen
        if (h > 0.01 && !w.queryAABB(x - 0.2, h - 0.03, z - 0.2, x + 0.2, h + 0.001, z + 0.2, () => true)) continue;
        const n = { id: this.nodes.length, x, y: h, z, i, j, adj: [], step: stepH.has(h) };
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
          // Treppen nur über die Stufen selbst betreten/verlassen: von der Seite aus Höhe 0 auf eine höhere Stufe ist unmöglich (maximal eine Stufe = 0,2 m)
          if ((n.step || m.step) && Math.abs(dy) > 0.26) continue;
          const y = Math.max(n.y, m.y);
          if (!this.free((n.x + m.x) / 2, y + (dy > 0 ? 0 : 0), (n.z + m.z) / 2)) continue;
          if (di && dj && (!this.free(n.x + di * STEP, y, n.z) || !this.free(n.x, y, n.z + dj * STEP))) continue;
          n.adj.push([m.id, Math.hypot(di, dj) * STEP + Math.abs(dy) * 0.5]);
        }
      }
    }
  }
  nearest(x, y, z, comp) {
    const i = Math.floor((x - this.x0) / STEP), j = Math.floor((z - this.z0) / STEP);
    let best = null, bd = 1e9;
    for (let r = 0; r <= (comp !== undefined ? 5 : 3) && !best; r++) {
      for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) {
        const ci = i + di, cj = j + dj; if (ci < 0 || cj < 0 || ci >= this.nx || cj >= this.nz) continue;
        for (const n of this.cellNodes[ci * this.nz + cj]) {
          if (comp !== undefined && n.comp !== comp) continue;
          const d = Math.hypot(n.x - x, n.z - z) + Math.abs(n.y - y) * 3; if (d < bd) { bd = d; best = n; }
        }
      }
    }
    return best;
  }
  // A* mit Typed Arrays (kein Map/Array-Allocieren pro Knoten), geschlossener Menge und leicht gewichteter Heuristik (Pfade werden
  // nicht länger als nötig, aber deutlich schneller gefunden). Früher durchsuchte eine Anfrage bis zu den ganzen Graphen mit Maps (60–80 ms).
  path(a, b) {
    const s = this.nearest(a.x, a.y, a.z); if (!s) return null;
    const g = this.nearest(b.x, b.y, b.z, s.comp) || this.nearest(b.x, b.y, b.z); if (!g || g.comp !== s.comp) return null;   // Ziel abgeschnitten: sofort aufgeben
    if (s === g) return [g];
    const N = this.nodes.length;
    if (!this._gs || this._gs.length !== N) { this._gs = new Float32Array(N); this._came = new Int32Array(N); this._seen = new Uint32Array(N); this._closed = new Uint32Array(N); this._run = 0; this._hv = []; this._hp = []; }
    const gs = this._gs, came = this._came, seen = this._seen, closed = this._closed, run = ++this._run, nodes = this.nodes, hv = this._hv, hp = this._hp;
    hv.length = 0; hp.length = 0;
    const push = (v, p) => { let i = hv.length; hv.push(v); hp.push(p); while (i > 0) { const q = (i - 1) >> 1; if (hp[q] <= p) break; hv[i] = hv[q]; hp[i] = hp[q]; i = q; } hv[i] = v; hp[i] = p; };
    const pop = () => {
      const top = hv[0], lv = hv.pop(), lp = hp.pop(); const n = hv.length;
      if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hp[c + 1] < hp[c]) c++; if (hp[c] >= lp) break; hv[i] = hv[c]; hp[i] = hp[c]; i = c; } hv[i] = lv; hp[i] = lp; }
      return top;
    };
    seen[s.id] = run; gs[s.id] = 0; came[s.id] = -1; push(s.id, 0);
    const gx = g.x, gy = g.y, gz = g.z, W = 1.3;
    let guard = 0;
    while (hv.length && guard++ < 70000) {
      const cur = pop();
      if (closed[cur] === run) continue;   // veralteter Heap-Eintrag
      closed[cur] = run;
      if (cur === g.id) {
        const out = [g]; let c = cur; while (came[c] >= 0) { c = came[c]; out.push(nodes[c]); }
        return this._doorCenters(out.reverse());
      }
      const cn = nodes[cur], cg = gs[cur], adj = cn.adj;
      for (let k = 0; k < adj.length; k++) {
        const mid = adj[k][0], ng = cg + adj[k][1];
        if (closed[mid] === run) continue;
        if (seen[mid] !== run || ng < gs[mid]) { seen[mid] = run; gs[mid] = ng; came[mid] = cur; const m = nodes[mid]; push(mid, ng + W * Math.hypot(m.x - gx, m.y - gy, m.z - gz)); }
      }
    }
    return null;
  }
  // Türen werden durch ihre Mitte durchlaufen: Das 0,5-m-Raster führt sonst oft außermittig an den Türrahmen entlang, wo Spieler/Bots hängen bleiben.
  _doorCenters(path) {
    if (!this._doors) this._doors = this.world.openings.filter(o => o.t !== 'window' && o.w <= 1.8);   // nur schmale Türen/Durchgänge – breite Bögen brauchen keine Mittellinie
    const out = [path[0]], used = new Set();
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, my = Math.min(a.y, b.y);
      for (const o of this._doors) {
        if (Math.abs(o.y - my) > 0.9 || used.has(o.id)) continue;
        const along = o.alongX ? mx - o.x : mz - o.z, across = o.alongX ? mz - o.z : mx - o.x;   // along: entlang der Wand, across: durch die Tür
        if (Math.abs(along) < o.w / 2 + 0.2 && Math.abs(across) < 0.75 && Math.abs((o.alongX ? b.z - a.z : b.x - a.x)) > 0.2) { used.add(o.id); out.push({ id: -1, x: o.x, y: my, z: o.z, adj: [], step: false, door: true }); break; }
      }
      out.push(b);
    }
    return out;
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
