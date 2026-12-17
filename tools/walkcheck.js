// Laufbarkeits-Test mit der echten Spielerbewegung (shared/move.js): Von zufälligen Punkten zu zufälligen Zielen entlang des Navigationsnetzes laufen
// (alle Türen geöffnet, wie ein Spieler sie öffnen würde). Wer nicht ankommt, bleibt irgendwo hängen: Ort wird gemeldet.
// Aufruf: node tools/walkcheck.js [Karte] [Anzahl Läufe]
import { World } from '../shared/world.js';
import { getNav } from '../shared/nav.js';
import { newMoveState, stepPlayer } from '../shared/move.js';
import { MAPS } from '../shared/maps.js';

let seed = 1234567; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const maps = process.argv[2] ? [process.argv[2]] : Object.keys(MAPS), N = +(process.argv[3] || 80);
let fails = 0; const ok = (c, m) => { console.log((c ? ' ok   ' : ' FAIL ') + m); if (!c) fails++; };
for (const id of maps) {
  const W = new World(id); for (const o of W.openings) if (o.t === 'door') W.apply({ e: 'dr', id: o.id, open: true }); const nav = getNav(W);
  // größte zusammenhängende Menge erreichbarer Knoten ab dem ersten Angreifer-Spawn
  const sp = W.meta.attackerSpawns[0], s0 = nav.nearest(sp.x, 0, sp.z), seen = new Set([s0.id]), q = [s0]; while (q.length) { const n = q.pop(); for (const [m] of n.adj) if (!seen.has(m)) { seen.add(m); q.push(nav.nodes[m]); } }
  const pool = [...seen].map(i => nav.nodes[i]); let done = 0, stuck = [], tried = 0;
  for (let k = 0; k < N; k++) {
    const a = pool[Math.floor(rnd() * pool.length)], b = pool[Math.floor(rnd() * pool.length)]; if (Math.hypot(a.x - b.x, a.z - b.z) < 8) { continue; }
    const path = nav.path(a, b); if (!path) continue; tried++;
    const s = newMoveState(a.x, a.y, a.z); let pi = 0, t = 0, still = 0, last = { x: s.x, z: s.z }, lastT = 0, reached = false, jumpT = 0;
    const lim = path.length * 0.5 / 3.2 * 2.5 + 8;
    while (t < lim) {
      while (pi < path.length - 1 && Math.hypot(path[pi].x - s.x, path[pi].z - s.z) < (path[pi].step || Math.abs(path[pi].y - s.y) > 0.1 ? 0.28 : 0.5) && path[pi].y - s.y < 0.35) pi++;
      const n = path[Math.min(pi, path.length - 1)], tgt = Math.hypot(path[path.length - 1].x - s.x, path[path.length - 1].z - s.z) < 0.5 ? null : n;
      if (!tgt) { reached = true; break; }
      const yaw = Math.atan2(-(n.x - s.x), -(n.z - s.z)); const jump = (jumpT > 0) ? 1 : 0; jumpT -= 1 / 60;
      stepPlayer(W, s, { f: 1, r: 0, yaw, jump, dt: 1 / 60 }, 1); t += 1 / 60;
      if (t - lastT > 0.6) { const mv = Math.hypot(s.x - last.x, s.z - last.z); still = mv < 0.25 ? still + 1 : 0; last = { x: s.x, z: s.z }; lastT = t; if (still >= 1 && process.env.JUMP) jumpT = 0.25; if (still >= 2) break; }   // wie ein Spieler: bei Stillstand springen
    }
    if (reached || Math.hypot(path[path.length - 1].x - s.x, path[path.length - 1].z - s.z) < 0.8) done++; else {
      const hits = []; W.queryAABB(s.x - 0.42, s.y + 0.02, s.z - 0.42, s.x + 0.42, s.y + 1.7, s.z + 0.42, bx => { hits.push(bx.k + (bx.decor ? ':' + bx.decor : '') + (bx.step ? '(Stufe)' : '')); return false; });
      const nxt = path[Math.min(pi, path.length - 1)];
      if (process.env.DUMP && stuck.length === 0) console.log('PFAD nahe:', path.filter(n => Math.hypot(n.x - s.x, n.z - s.z) < 3.5).map(n => `(${n.x.toFixed(2)},${n.y.toFixed(2)},${n.z.toFixed(2)})`).join(' '));
      stuck.push(`(${s.x.toFixed(1)}, ${s.y.toFixed(1)}, ${s.z.toFixed(1)}) → Knoten (${nxt.x.toFixed(1)}, ${nxt.y.toFixed(1)}, ${nxt.z.toFixed(1)}) · berührt: ${[...new Set(hits)].join(', ') || '–'} · Weg ${a.x.toFixed(0)},${a.z.toFixed(0)} → ${b.x.toFixed(0)},${b.z.toFixed(0)}`);
    }
  }
  console.log(`      ${id}: ${done}/${tried} Läufe angekommen` + (stuck.length ? '\n        hängen geblieben bei: ' + stuck.slice(0, 8).join('\n                              ') : ''));
  ok(tried > 10 && done / tried >= 0.97, `${id}: Spieler erreichen ihr Ziel ohne an Gegenständen hängen zu bleiben (${done}/${tried})`);
}
console.log(fails ? `\n${fails} Prüfung(en) fehlgeschlagen` : '\nalle Prüfungen bestanden'); process.exit(fails ? 1 : 0);
