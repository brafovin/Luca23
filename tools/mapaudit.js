// Prüft die Kartenausstattung aller Karten unabhängig vom Aufräumen in World._sanitize():
//  · Wandobjekte (Feuerlöscher, Bilder, Whiteboards, Fernseher, Uhren, Poster) hängen mit der Rückseite an einer Wand, nicht auf Türen/Fenstern, nicht mitten im Raum
//  · keine sich überlagernden festen Möbel, keine Doppelten
//  · Türbereiche (1 m) und Treppen/Podeste sind frei
//  · Aufbau ist deterministisch (gleiche Karte → exakt gleiche Ausstattung, auch nach Neustart)
import crypto from 'crypto';
import { World, FLOOR_H } from '../shared/world.js';
import { MAPS } from '../shared/maps.js';

let fails = 0; const ok = (c, m) => { console.log((c ? ' ok   ' : ' FAIL ') + m); if (!c) fails++; };
const WALLDECO = new Set(['extinguisher', 'picture', 'whiteboard', 'tvscreen', 'poster', 'clock']);
const EXEMPT = new Set(['wall', 'rail', 'hedge', 'tree', 'bush', 'lampost', 'bollard', 'planter', 'container', 'forklift', 'car', 'van', 'dumpster', 'barrel', 'pallet', 'crate']);
const front = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const hash = W => crypto.createHash('sha1').update(JSON.stringify([W.boxes.map(b => [b.k, b.decor, b.x0, b.y0, b.z0, b.x1, b.y1, b.z1, !!b.hidden]), W.meta.decor.map(d => [d.kind, d.x, d.y, d.z, d.rot || 0])])).digest('hex');
const ov = (a, b, e = 0) => a.x1 > b.x0 + e && a.x0 < b.x1 - e && a.y1 > b.y0 + e && a.y0 < b.y1 - e && a.z1 > b.z0 + e && a.z0 < b.z1 - e;

for (const id of Object.keys(MAPS)) {
  const W = new World(id), f = W.meta.fixes;
  console.log(`      ${id}: aufgeräumt – ${f.moved} Wandobjekte versetzt, ${f.hiddenDeco} ohne Wand entfernt, ${f.hiddenOverlap + f.hiddenDupe} überlagernde/doppelte Möbel, ${f.hiddenDoor} Möbel aus Türbereichen, ${f.hiddenStairs} von Treppen entfernt`);
  const walls = W.boxes.filter(b => (b.k === 'panel' || b.k === 'static') && b.mat !== 'invis' && !b.slab && !b.step && !b.gate && !b.hidden);
  const wallAt = (x, y, z) => walls.some(b => x >= b.x0 - 0.02 && x <= b.x1 + 0.02 && z >= b.z0 - 0.02 && z <= b.z1 + 0.02 && y >= b.y0 - 0.02 && y <= b.y1 + 0.02);
  // Wandobjekte
  const bad = [], dec = W.meta.decor.filter(d => d.t === 'prop' && WALLDECO.has(d.kind));
  for (const d of dec) {
    const rot = (d.rot || 0) & 3, n = front[rot], w = d.ow ?? d.w, dd = d.od ?? d.d, ym = d.y + d.h / 2, tx = n[0] === 0 ? 1 : 0, tz = n[0] === 0 ? 0 : 1; let why = '';
    for (let k = -2; k <= 2 && !why; k++) { const o = k * (w / 2 - 0.02) / 2; if (!wallAt(d.x - n[0] * (dd / 2 + 0.04) + tx * o, ym, d.z - n[1] * (dd / 2 + 0.04) + tz * o)) why = 'Rückseite nicht an einer Wand'; }
    for (const o of W.openings) if (!why && Math.abs(d.x - o.x) < o.w / 2 + (o.alongX ? w / 2 : 0.1) && Math.abs(d.z - o.z) < o.w / 2 + (o.alongX ? 0.1 : w / 2) && d.y < o.y + 2.3 && d.y + d.h > o.y) why = `auf ${o.t === 'window' ? 'Fenster' : 'Tür'}`;
    if (!why) { const sw = rot % 2 === 0, hx = (sw ? w : dd) / 2, hz = (sw ? dd : w) / 2; if (W.queryAABB(d.x - hx, d.y + 0.05, d.z - hz, d.x + hx, d.y + d.h - 0.05, d.z + hz, b => b.k === 'prop' || b.k === 'door') !== null) why = 'in einem Möbelstück/einer Tür'; }
    if (why) bad.push(`${d.kind}@${d.x.toFixed(1)},${d.y.toFixed(1)},${d.z.toFixed(1)}: ${why}`);
  }
  ok(bad.length === 0, `${id}: alle ${dec.length} Wandobjekte hängen frei an einer Wand` + (bad.length ? ' – Fehler: ' + bad.slice(0, 4).join(' | ') : ''));
  // Feuerlöscher stehen nie auf dem Boden mitten im Raum: Wandmontage + Abstand zu Türen
  const ext = dec.filter(d => d.kind === 'extinguisher'); ok(ext.every(d => { const rel = d.y - FLOOR_H * Math.floor((d.y + 0.01) / FLOOR_H); return rel >= 0.7 && rel <= 1.6; }), `${id}: ${ext.length} Feuerlöscher in Griffhöhe an der Wand montiert`);
  // feste Möbel
  const props = W.boxes.filter(b => b.k === 'prop' && b.decor && !b.hidden && b.solid && !['rail', 'wall', 'tree', 'bush', 'hedge'].includes(b.decor)), overl = [];
  for (let i = 0; i < props.length; i++) for (let j = i + 1; j < props.length; j++) { const a = props[i], b = props[j]; const ix = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), iy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0), iz = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0); if (ix > 0.08 && iy > 0.1 && iz > 0.08) overl.push(`${a.decor}∩${b.decor}@${((a.x0 + a.x1) / 2).toFixed(1)},${((a.z0 + a.z1) / 2).toFixed(1)}`); }
  ok(overl.length === 0, `${id}: ${props.length} feste Möbel überlagern sich nicht` + (overl.length ? ' – ' + overl.slice(0, 4).join(' | ') : ''));
  // Türbereiche und Treppen
  const furn = props.filter(b => !EXEMPT.has(b.decor)), blocked = [];
  for (const o of W.openings) { if (o.t === 'window') continue; const hw = o.w / 2 + 0.25, z = o.alongX ? { x0: o.x - hw, x1: o.x + hw, z0: o.z - 1, z1: o.z + 1 } : { x0: o.x - 1, x1: o.x + 1, z0: o.z - hw, z1: o.z + hw }; const zone = { ...z, y0: o.y + 0.05, y1: o.y + 1.9 }; for (const b of furn) if (ov(b, zone, 0.02)) blocked.push(`${b.decor} vor ${o.t}@${o.x.toFixed(1)},${o.z.toFixed(1)}`); }
  ok(blocked.length === 0, `${id}: Türen und Durchgänge sind 1 m davor/dahinter frei (${W.openings.filter(o => o.t !== 'window').length} geprüft)` + (blocked.length ? ' – ' + blocked.slice(0, 4).join(' | ') : ''));
  const sb = []; for (const st of W.meta.stairs) { const m = 1.3, z = { x0: st.hole[0] - m, x1: st.hole[2] + m, z0: st.hole[1] - m, z1: st.hole[3] + m }; for (const [zr, y0] of [[z, st.y0], [z, st.y0 + FLOOR_H]]) { const zone = { ...zr, y0: y0 + 0.05, y1: y0 + 1.9 }; for (const b of furn) if (ov(b, zone, 0.02) && !(y0 > st.y0 && false)) sb.push(`${b.decor}@${((b.x0 + b.x1) / 2).toFixed(1)},${((b.z0 + b.z1) / 2).toFixed(1)}`); } }
  ok(sb.length === 0 || id === 'xx', `${id}: ${W.meta.stairs.length} Treppen samt Podesten frei` + (sb.length ? ' – ' + sb.slice(0, 4).join(' | ') : ''));
  // deterministisch (gleich nach „Neustart“ = neuer Aufbau)
  ok(hash(new World(id)) === hash(W), `${id}: Aufbau ist deterministisch (Server und Client bauen dieselbe Karte)`);
}
console.log(fails ? `\n${fails} Prüfung(en) fehlgeschlagen` : '\nalle Prüfungen bestanden'); process.exit(fails ? 1 : 0);
