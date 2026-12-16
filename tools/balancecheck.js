// Prüft Startpunkte, Lebenspunkte und die Bot-Balance ohne Netzwerk (Raum direkt mit Bots simulieren).
// Aufruf: node tools/balancecheck.js [Runden je Karte, Standard 16]
import { Room } from '../server/room.js';
import { OPERATORS, HP_SCALE, WEAPONS } from '../shared/data.js';
const ROUNDS = +(process.argv[2] || 16);
let fails = 0; const ok = (c, m) => { console.log((c ? ' ok   ' : ' FAIL ') + m); if (!c) fails++; };

// ---- Lebenspunkte / Schaden: Schüsse bis zum Abschuss (Körpertreffer, nahe Entfernung)
const ttk = id => Math.ceil(Math.round(Math.min(...Object.values(OPERATORS).map(o => o.hp)) * HP_SCALE) / WEAPONS[id].dmg);
const minHp = Math.round(Math.min(...Object.values(OPERATORS).map(o => o.hp)) * HP_SCALE);
ok(minHp >= 140, `Lebenspunkte: schwächster Operator ${minHp} HP (Faktor ${HP_SCALE})`);
const bodyShots = ['k16', 'orbit9', 'aegis18', 'maul'].map(id => `${WEAPONS[id].name}: ${ttk(id)} Treffer`);
ok(['k16', 'aegis18', 'orbit9'].every(id => ttk(id) >= 4), `Sturmgewehre/MPs brauchen ≥ 4 Körpertreffer (${bodyShots.join(', ')})`);

// ---- Startpunkte
for (const map of ['campus', 'villa', 'depot', 'lab']) {
  const r = new Room('BAL', () => {}); clearInterval(r.interval); const ws = { readyState: 1, send() {} }; const h = r.addHuman(ws, 'M'); h.team = 0; r.mapId = map; r.startMatch();
  let exposed = 0, total = 0, minGap = 1e9, dupes = 0, facing = 0, defTotal = 0;
  for (let i = 0; i < 40; i++) {
    r.startRound(); r.spawnAll(false);
    const atk = [...r.players.values()].filter(p => p.side === 0), def = [...r.players.values()].filter(p => p.side === 1);
    for (const a of atk) { total++; if (r.site.spawns.some(d => Math.hypot(a.ms.x - d[0], a.ms.z - d[2]) < 40 && r.world.los(a.ms.x, 1.6, a.ms.z, d[0], d[1] + 1.6, d[2]))) exposed++; }
    for (const grp of [atk, def]) for (let x = 0; x < grp.length; x++) for (let y = x + 1; y < grp.length; y++) { const d = Math.hypot(grp[x].ms.x - grp[y].ms.x, grp[x].ms.z - grp[y].ms.z); minGap = Math.min(minGap, d); if (d < 0.6) dupes++; }
    const cx = r.world.meta.attackerSpawns.reduce((a, s) => a + s.x, 0) / 5, cz = r.world.meta.attackerSpawns.reduce((a, s) => a + s.z, 0) / 5;
    for (const d of def) { defTotal++; const want = Math.atan2(-(cx - d.ms.x), -(cz - d.ms.z)); let df = Math.abs(d.yaw - want) % (2 * Math.PI); if (df > Math.PI) df = 2 * Math.PI - df; if (df < 1.0) facing++; }
  }
  ok(dupes === 0, `${map}: nie zwei Spieler auf demselben Punkt (kleinster Abstand ${minGap.toFixed(1)} m)`);
  ok(exposed / total < 0.12, `${map}: Angreifer-Startpunkte ohne Sichtlinie zu den Verteidigern (${Math.round(100 * exposed / total)} % einsehbar)`);
  ok(facing / defTotal > 0.9, `${map}: Verteidiger schauen zum Zugang der Angreifer (${Math.round(100 * facing / defTotal)} %)`);
  r.destroy();
}

// ---- Bot-Balance: Mensch als Bezugspunkt (unverwundbar, passiv) + 4 Mitspieler-Bots gegen 5 Gegner
const res = {};
for (const map of ['villa', 'campus']) {
  const rows = [];
  while (rows.length < ROUNDS) {
    const r = new Room('SIM', () => {}); clearInterval(r.interval); const ws = { readyState: 1, send() {} }; const h = r.addHuman(ws, 'M'); h.team = 0; r.mapId = map; r.startMatch();
    let t0 = null, g = 0, first = null;
    const ev0 = r.ev.bind(r); r.ev = (e, f) => { if (e.e === 'kill' && t0 !== null && first === null) first = r.time - t0; return ev0(e, f); };
    while (rows.length < ROUNDS && r.state === 'match' && g++ < 300000) {
      if (r.phase === 'pick' || r.phase === 'warm') r.phaseT = Math.min(r.phaseT, 0.1);
      if (r.phase === 'action' && t0 === null) { t0 = r.time; first = null; }
      h.hp = h.maxhp = 1e5; r.tick(1 / 30);
      if (r.phase === 'roundend' && t0 !== null) { const win0 = (r.roundResult.winSide === 0) === (r.sideOf(0) === 0); rows.push({ dur: r.time - t0, win0, att: r.sideOf(0) === 0, first }); t0 = null; }
    }
    r.destroy();
  }
  res[map] = rows;
  const w = rows.filter(x => x.win0).length / rows.length, dur = rows.reduce((a, x) => a + x.dur, 0) / rows.length, fk = rows.map(x => x.first ?? 99).sort((a, b) => a - b)[rows.length >> 1];
  console.log(`      ${map}: ${rows.length} Runden, Team der Mitspieler gewinnt ${Math.round(w * 100)} %, Ø Dauer ${dur.toFixed(0)} s, erster Abschuss im Median nach ${fk.toFixed(1)} s`);
  ok(w > 0.3 && w < 0.85, `${map}: Kämpfe sind ausgeglichen (Gewinnrate der Mitspieler ${Math.round(w * 100)} %, weder aussichtslos noch zu leicht)`);
  ok(fk >= 3, `${map}: kein Abschuss in den ersten 3 Sekunden (Median ${fk.toFixed(1)} s)`);
}
console.log(fails ? `\n${fails} Prüfung(en) fehlgeschlagen` : '\nalle Prüfungen bestanden'); process.exit(fails ? 1 : 0);
