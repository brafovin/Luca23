// Prüft Karten: Spawns/Ziele frei & erreichbar, Räume erreichbar, Türen frei, keine schwebenden Props, Kameras, Performance, ASCII-Dump
// Aufruf: node tools/mapcheck.js [mapId] [--dump] [--floor=0|1]
import { World } from '../shared/world.js';
import { MAP_IDS, ROOMS } from '../shared/maps.js';
import { Nav } from '../shared/nav.js';
const args = process.argv.slice(2);
const dump = args.includes('--dump');
const only = args.find(a => !a.startsWith('--'));
const flArg = args.find(a => a.startsWith('--floor='));
let problems = 0;
for (const id of MAP_IDS) {
  if (only && only !== id) continue;
  const t0 = Date.now(); const w = new World(id); const tW = Date.now() - t0; const t1 = Date.now(); const nav = new Nav(w); const tN = Date.now() - t1;
  const kinds = {}; for (const b of w.boxes) kinds[b.k] = (kinds[b.k] || 0) + 1;
  console.log(`\n== ${id}: ${w.boxes.length} Boxen (${JSON.stringify(kinds)}), Welt ${tW} ms, ${nav.nodes.length} Navknoten (${tN} ms)`);
  const free = (x, y, z) => !w.queryAABB(x - 0.3, y + 0.02, z - 0.3, x + 0.3, y + 1.8, z + 0.3, bb => !(bb.step && bb.y1 <= y + 0.5));
  const a0 = w.meta.attackerSpawns[0]; const ref = nav.nearest(a0.x, a0.y, a0.z);
  const reach = new Set([ref.id]); const q = [ref.id];
  while (q.length) { const c = q.pop(); for (const [m] of nav.nodes[c].adj) if (!reach.has(m)) { reach.add(m); q.push(m); } }
  const bad = (msg) => { problems++; console.log('  !! ' + msg); };
  const chk = (name, x, y, z) => {
    const n = nav.nearest(x, y, z);
    const ok = free(x, y, z), rc = n && reach.has(n.id) && Math.hypot(n.x - x, n.z - z) < 1.2;
    if (!ok || !rc) { const hit = ok ? null : w.queryAABB(x - 0.3, y + 0.02, z - 0.3, x + 0.3, y + 1.8, z + 0.3, bb => !(bb.step && bb.y1 <= y + 0.5)); bad(`${name} (${x},${y},${z}) frei=${ok}${hit ? ' [' + hit.k + ':' + (hit.decor || hit.mat) + ']' : ''} erreichbar=${!!rc}`); }
  };
  w.meta.attackerSpawns.forEach((s, i) => chk('ATK' + i, s.x, s.y, s.z));
  w.meta.sites.forEach(s => { chk('SITE ' + s.name, s.x, s.y, s.z); s.spawns.forEach((p, i) => chk(`  DEF ${s.name}#${i}`, p[0], p[1], p[2])); });
  console.log(`  erreichbar: ${reach.size}/${nav.nodes.length} Knoten (${(100 * reach.size / nav.nodes.length).toFixed(1)} %)`);
  // Kameras frei
  w.meta.cameras.forEach(c => { if (w.queryAABB(c.x - 0.15, c.y - 0.15, c.z - 0.15, c.x + 0.15, c.y + 0.15, c.z + 0.15, () => true)) bad(`Kamera ${c.name} steckt in einer Box`); });
  // Räume (nur Karten mit Raumliste)
  const rooms = ROOMS[id];
  if (rooms) {
    let n = 0; for (const r of rooms) { n++; chk(`RAUM ${r.name}`, r.entry[0], r.floor * 3.2, r.entry[1]); }
    console.log(`  Räume geprüft: ${n}`);
  }
  // Türen/Durchgänge: beide Seiten frei begehbar
  let doorsBad = 0;
  for (const o of w.openings) {
    if (o.t === 'window') continue;
    const nx = o.alongX ? 0 : 1, nz = o.alongX ? 1 : 0;
    for (const s of [-1, 1]) {
      const x = o.x + nx * s * 0.8, z = o.z + nz * s * 0.8;
      if (!nav.free(x, o.y, z)) { doorsBad++; const hit = w.queryAABB(x - 0.28, o.y + 0.02, z - 0.28, x + 0.28, o.y + 1.7, z + 0.28, bb => !(bb.step && bb.y1 <= o.y + 0.5)); bad(`${o.t} #${o.id} bei (${o.x.toFixed(1)},${o.y.toFixed(1)},${o.z.toFixed(1)}) Seite ${s}: blockiert von ${hit ? hit.k + ':' + (hit.decor || hit.mat) : '?'}`); }
      else { const n = nav.nearest(x, o.y, z); if (!n || !reach.has(n.id) || Math.hypot(n.x - x, n.z - z) > 0.8) { doorsBad++; bad(`${o.t} #${o.id} bei (${o.x.toFixed(1)},${o.y.toFixed(1)},${o.z.toFixed(1)}) Seite ${s}: nicht erreichbar`); } }
    }
  }
  // Props: schweben nicht, überlappen keine Spawns
  let floaters = 0;
  for (const b of w.boxes) {
    if (b.k !== 'prop' || b.y0 < 0.01) continue;
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    const under = w.queryAABB(cx - 0.05, b.y0 - 0.06, cz - 0.05, cx + 0.05, b.y0 - 0.0, cz + 0.05, o => o !== b && o.y1 >= b.y0 - 0.03);
    if (!under) { floaters++; bad(`Prop ${b.decor} schwebt bei (${cx.toFixed(1)},${b.y0.toFixed(1)},${cz.toFixed(1)})`); }
  }
  // Props dürfen nicht in Wänden stecken (nur Boxen kind static/panel prüfen)
  let inWall = 0;
  for (const b of w.boxes) {
    if (b.k !== 'prop' || b.decor === 'rail' || b.decor === 'hedge' || b.decor === 'wall') continue;
    const hit = w.queryAABB(b.x0 + 0.03, b.y0 + 0.05, b.z0 + 0.03, b.x1 - 0.03, b.y1 - 0.05, b.z1 - 0.03, o => o !== b && (o.k === 'panel' || o.k === 'static' && !o.slab && !o.step) && o.mat !== 'invis');
    if (hit) { inWall++; if (inWall <= 15) bad(`Prop ${b.decor} (${((b.x0 + b.x1) / 2).toFixed(1)},${b.y0.toFixed(1)},${((b.z0 + b.z1) / 2).toFixed(1)}) steckt in ${hit.k}/${hit.mat}`); }
  }
  console.log(`  Türen/Durchgänge blockiert: ${doorsBad}, schwebende Props: ${floaters}, Props in Wänden: ${inWall}`);
  if (dump) {
    const floors = flArg ? [+flArg.split('=')[1]] : [0, 1];
    for (const fl of floors) {
      const y = fl * 3.2; const bd = w.meta.bounds; console.log('\nEbene', fl);
      for (let z = bd.z0; z < bd.z1; z += 1) {
        let line = '';
        for (let x = bd.x0; x < bd.x1; x += 1) {
          const b = w.queryAABB(x - 0.01, y + 0.9, z - 0.01, x + 0.01, y + 1.1, z + 0.01, () => true);
          line += b ? (b.k === 'panel' ? 'o' : b.k === 'glass' ? '=' : b.k === 'door' ? 'd' : b.k === 'prop' ? 'p' : b.step ? 's' : '#') : '.';
        }
        console.log(line);
      }
    }
  }
}
console.log(`\nProbleme gesamt: ${problems}`);
process.exit(problems ? 1 : 0);
