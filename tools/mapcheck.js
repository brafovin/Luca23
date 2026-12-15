// Prüft Karten: Spawns frei, Erreichbarkeit, ASCII-Dump
import { World } from '../shared/world.js';
import { MAP_IDS } from '../shared/maps.js';
import { Nav } from '../shared/nav.js';
const dump = process.argv.includes('--dump');
for (const id of MAP_IDS) {
  const w = new World(id); const t0 = Date.now(); const nav = new Nav(w);
  console.log(`\n== ${id}: ${nav.nodes.length} Navknoten (${Date.now() - t0} ms)`);
  const free = (x, y, z) => !w.queryAABB(x - 0.3, y + 0.02, z - 0.3, x + 0.3, y + 1.8, z + 0.3, () => true);
  const ref = nav.nearest(w.meta.sites[0].x, w.meta.sites[0].y, w.meta.sites[0].z);
  const reach = new Set([ref.id]); const q = [ref.id];
  while (q.length) { const c = q.pop(); for (const [m] of nav.nodes[c].adj) if (!reach.has(m)) { reach.add(m); q.push(m); } }
  const chk = (name, x, y, z) => {
    const n = nav.nearest(x, y, z);
    const ok = free(x, y, z), rc = n && reach.has(n.id) && Math.hypot(n.x - x, n.z - z) < 1.2;
    if (!ok || !rc) console.log(`  !! ${name} (${x},${y},${z}) frei=${ok} erreichbar=${!!rc}`);
  };
  w.meta.attackerSpawns.forEach((s, i) => chk('ATK' + i, s.x, s.y, s.z));
  w.meta.sites.forEach(s => { chk('SITE ' + s.name, s.x, s.y, s.z); s.spawns.forEach((p, i) => chk(`  DEF ${s.name}#${i}`, p[0], p[1], p[2])); });
  console.log(`  erreichbar: ${reach.size}/${nav.nodes.length} Knoten`);
  if (dump) for (const fl of [0, 1]) {
    const y = fl * 3.2; const bd = w.meta.bounds; console.log('\nEbene', fl);
    for (let z = bd.z0; z < bd.z1; z += 0.5) {
      let line = '';
      for (let x = bd.x0; x < bd.x1; x += 0.5) {
        const b = w.queryAABB(x - 0.01, y + 0.9, z - 0.01, x + 0.01, y + 1.1, z + 0.01, () => true);
        line += b ? (b.k === 'panel' ? 'o' : b.k === 'glass' ? '=' : b.k === 'door' ? 'd' : b.k === 'prop' ? 'p' : '#') : '.';
      }
      console.log(line);
    }
  }
}
