// Regressionstest: Rundenablauf Auswahl → 15-s-Vorbereitung → Kampfrunde (keine zweite Vorbereitung, Bewegung bleibt frei),
// Eingänge gesperrt, serverseitiger Countdown, kein Kampf, Nachzügler.
// Teil 1 (offline, gemeinsamer Code): Sperren existieren, blockieren Durchgänge wirklich und geben sie danach frei.
// Teil 2 (Server):  PORT=3300 FP_DEBUG=1 node server/server.js   dann   URL=ws://localhost:3300 node tools/warmcheck.js [map]
import WebSocket from 'ws';
import { World } from '../shared/world.js';
import { MAPS } from '../shared/maps.js';
import { newMoveState, stepPlayer } from '../shared/move.js';
import { RULES } from '../shared/data.js';

let fails = 0;
const ok = (c, msg) => { console.log((c ? ' ok   ' : ' FAIL ') + msg); if (!c) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms = 3000) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await sleep(20); } return !!f(); };

// ---------------------------------------------------------------- Teil 1
// Läuft ein Spieler von draußen durch den Eingang? Gibt den Abstand zurück, den er über die Türebene hinaus kommt.
function walkIn(W, g, secs = 3) {
  const nx = -g.ox, nz = -g.oz;                       // nach innen
  const s = newMoveState(g.x + g.ox * 2.5, g.y, g.z + g.oz * 2.5);
  const yaw = Math.atan2(-nx, -nz);
  for (let i = 0; i < secs * 60; i++) stepPlayer(W, s, { f: 1, r: 0, yaw, dt: 1 / 60 }, 1);
  return (s.x - g.x) * nx + (s.z - g.z) * nz;        // > 0: drinnen
}
for (const id of Object.keys(MAPS)) {
  const W = new World(id), G = W.meta.gates;
  ok(G.length > 0, `${id}: ${G.length} Eingänge erkannt`);
  // Alle Türen öffnen, damit nur die Sperre blockieren kann
  for (const o of W.openings) if (o.t === 'door') W.apply({ e: 'dr', id: o.id, open: true });
  const solidOff = W.meta.gates.every(g => !W.boxes[g.id].solid);
  ok(solidOff, `${id}: Sperren standardmäßig inaktiv (Gebäude frei)`);
  const open = G.map(g => walkIn(W, g)), arches = G.filter(g => W.openings[g.op].t === 'arch');
  W.apply({ e: 'gt', on: true });
  const blocked = G.map(g => walkIn(W, g));
  const leaks = G.filter((g, i) => blocked[i] > 0.05);
  ok(leaks.length === 0, `${id}: mit Sperre kommt niemand hinein (${G.length - leaks.length}/${G.length} Eingänge dicht)` + (leaks.length ? ' – offen: ' + leaks.map(g => `${g.x},${g.z}`).join(' ') : ''));
  W.apply({ e: 'gt', on: false });
  const after = G.map(g => walkIn(W, g));
  const passable = G.filter((g, i) => after[i] > 0.5).length;
  ok(passable >= Math.ceil(G.length * 0.6), `${id}: nach der Phase wieder begehbar (${passable}/${G.length} Eingänge, geöffnete Türen)`);
  void open; void arches;
  // Reset (neue Runde) stellt den Ausgangszustand her
  W.apply({ e: 'gt', on: true }); W.reset();
  ok(W.meta.gates.every(g => !W.boxes[g.id].solid), `${id}: Rundenreset gibt die Gebäude frei`);
}

// ---------------------------------------------------------------- Teil 2
const map = process.argv[2] || 'villa';
const url = process.env.URL;
if (!url) { console.log('\n(Server-Teil übersprungen: URL=ws://localhost:PORT setzen, Server mit FP_DEBUG=1 starten)'); process.exit(fails ? 1 : 0); }
const mk = (name) => {
  const c = { ws: new WebSocket(url), me: 0, phase: '', dur: 0, t0: 0, snap: null, seq: 1000, evs: {}, log: [], room: '', side: -1, wl: [] };
  c.ws.on('message', d => {
    const m = JSON.parse(d);
    if (m.t === 'welcome') { c.me = m.id; c.room = m.code; }
    else if (m.t === 'phase') { c.phase = m.phase; c.dur = m.dur; c.t0 = Date.now(); c.log.push([m.phase, m.dur]); }
    else if (m.t === 'room') c.info = m;
    else if (m.t === 'picks') { const p = m.picks.find(x => x.id === c.me); if (p) c.side = p.side; }
    else if (m.t === 'ev') for (const e of m.e) { const k = c.phase + ':' + e.e; c.evs[k] = (c.evs[k] || 0) + 1; if (e.e === 'gt') c.wl.push(e.on); }
    else if (m.t === 'snap') c.snap = m;
  });
  c.send = o => c.ws.send(JSON.stringify({ t: 'in', c: [{ s: ++c.seq, dt: 0.033, f: 0, r: 0, yaw: 0, pitch: 0, b: 0, a: [], ...o }] }));
  c.open = new Promise(r => c.ws.on('open', r)); c.name = name; return c;
};
const A = mk('A'); await A.open; A.ws.send(JSON.stringify({ t: 'create', name: 'Warm', map })); await until(() => A.info);   // Gruppe (Solo-Räume sind nicht per Code beitretbar)
A.ws.send(JSON.stringify({ t: 'start' }));
while (A.phase !== 'pick' || !A.snap && false) await sleep(50);
A.ws.send(JSON.stringify({ t: 'pick', op: A.side === 0 ? 'ram' : 'bulwark' })); A.ws.send(JSON.stringify({ t: 'ready' }));
while (A.phase !== 'warm' || !A.snap || A.snap.ph !== 'warm') await sleep(50);
const tStart = Date.now();
ok(A.phase === 'warm' && A.dur > 14 && A.dur <= RULES.warmTime, `Vorbereitung beginnt sofort, Dauer ${A.dur.toFixed(2)} s (Soll ${RULES.warmTime})`);
ok(A.snap.ph === 'warm' && A.snap.tl <= RULES.warmTime && A.snap.tl > RULES.warmTime - 2, `Snapshot liefert die Restzeit vom Server (${A.snap.tl})`);
ok(A.snap.me.alive === 1, 'Spieler lebt und ist platziert');

// Freie Bewegung inkl. Springen
const p0 = { x: A.snap.me.x, z: A.snap.me.z };
let maxY = A.snap.me.y;
for (let i = 0; i < 40; i++) { A.send({ f: 1, b: i === 5 ? 1 : 0, yaw: 0 }); await sleep(33); maxY = Math.max(maxY, A.snap.me.y); }
const moved = Math.hypot(A.snap.me.x - p0.x, A.snap.me.z - p0.z);
ok(moved > 1.5, `Bewegung in der Vorbereitung möglich (${moved.toFixed(1)} m)`);
ok(maxY > p0.x * 0 + (A.snap.me.y) + 0.2 || maxY > 0.3, `Springen möglich (max. Höhe ${maxY.toFixed(2)})`);

// Nachzügler sieht die Restzeit und die Sperren
const left = A.snap.tl;
const B = mk('B'); await B.open; B.ws.send(JSON.stringify({ t: 'join', code: A.room, name: 'Spät' }));
const tj = Date.now(); while (B.phase !== 'warm') { if (Date.now() - tj > 4000) break; await sleep(30); }
ok(B.phase === 'warm' && B.dur < RULES.warmTime - 1 && Math.abs(B.dur - (left - (Date.now() - tj) / 1000 + 0.3)) < 2.5, `Nachzügler bekommt die verbleibende Zeit (${B.dur.toFixed(1)} s statt ${RULES.warmTime})`);
await sleep(300);
ok(B.snap && B.snap.ph === 'warm' && Math.abs(B.snap.tl - A.snap.tl) < 0.4, `Countdown synchron (A ${A.snap && A.snap.tl} / B ${B.snap && B.snap.tl})`);
ok(B.wl.includes(true), 'Nachzügler erhält die Eingangssperren');

// Eingang: Spieler 2,5 m vor jede Sperre stellen und hineinlaufen lassen (serverseitig)
const W = new World(map), G = W.meta.gates.slice(0, 5);   // (Zeit: die Phase dauert nur 15 s; alle Eingänge prüft Teil 1)
let leaks = 0;
for (const g of G) {
  const nx = -g.ox, nz = -g.oz, yaw = Math.atan2(-nx, -nz);
  A.ws.send(JSON.stringify({ t: 'dbg', pos: [g.x + g.ox * 2.5, g.y + 0.05, g.z + g.oz * 2.5] })); await sleep(100);
  for (let i = 0; i < 30; i++) { A.send({ f: 1, yaw }); await sleep(33); }
  const d = (A.snap.me.x - g.x) * nx + (A.snap.me.z - g.z) * nz;
  if (d > 0.05) { leaks++; console.log(`      Eingang ${g.x},${g.z}: ${d.toFixed(2)} m drinnen`); }
}
ok(leaks === 0, `Server: keiner der ${G.length} geprüften Eingänge ist in der Vorbereitung betretbar`);
ok(A.phase === 'warm', 'Phase läuft währenddessen weiter');

// Kein Kampf
const hp0 = A.snap.me.hp;
for (let i = 0; i < 30; i++) { A.send({ b: 8, a: i % 6 === 0 ? ['melee', 'g1', 'g2', 'device'] : [] }); await sleep(33); }
const bad = ['shot', 'dmg', 'hit', 'kill', 'mel', 'thr', 'boom'].filter(k => A.evs['warm:' + k]);
ok(bad.length === 0, 'Keine Schüsse/Schäden/Würfe in der Vorbereitung' + (bad.length ? ' (' + bad.join(',') + ')' : ''));
ok(A.snap.me.hp === hp0 && A.snap.me.dev == null, 'HP unverändert, kein Gerät aktiv');

// Ende nach 15 s → direkt die Kampfrunde
while (A.phase === 'warm') { if (Date.now() - tStart > 20000) break; await sleep(100); }
const dt = (Date.now() - tStart) / 1000;
ok(A.phase === 'action' && dt > 13.5 && dt < 17.5, `Vorbereitung endet automatisch nach ${dt.toFixed(1)} s → Kampfrunde`);
await sleep(400);
ok(A.dur === RULES.actionTime && A.snap.tl > RULES.actionTime - 3 && A.snap.ph === 'action', `Kampfrunde zeigt ihre eigene Zeit (${A.snap.tl} s von ${RULES.actionTime}), kein zweiter Vorbereitungs-Timer`);
ok(A.wl.includes(false) && B.phase === 'action', 'Gebäude werden freigegeben (Ereignis an alle)');
// Bewegung bleibt dauerhaft frei
const q0 = { x: A.snap.me.x, z: A.snap.me.z }; let path = 0, last = q0;
for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
  for (let i = 0; i < 25; i++) { A.send({ f: 1, yaw }); await sleep(33); const q = { x: A.snap.me.x, z: A.snap.me.z }; path += Math.hypot(q.x - last.x, q.z - last.z); last = q; }
}
ok(path > 3, `Bewegung direkt nach dem Countdown frei (${path.toFixed(1)} m zurückgelegt)`);
const tl1 = A.snap.tl, ph1 = A.phase; await sleep(2500);
if (ph1 === 'action' && A.phase === 'action') ok(A.snap.tl < tl1 - 2 && A.snap.tl > tl1 - 3.2, `Timer läuft stetig weiter (${tl1} → ${A.snap.tl}), keine neue Phase`);
else ok(A.log.some(x => x[0] === 'roundend'), 'Runde endete regulär durch Abschüsse der Bots (Rundenende statt Timer-Fehler)');
if (A.phase === 'action') ok(Math.abs(A.snap.tl - B.snap.tl) < 0.4, `Kampf-Timer synchron (A ${A.snap.tl} / B ${B.snap.tl})`);
const order = A.log.map(x => x[0]).join('>');
ok(/^pick>warm>action(>roundend)?$/.test(order), 'Phasenfolge (keine zweite Vorbereitung): ' + order);
console.log(fails ? `\n${fails} Prüfung(en) fehlgeschlagen` : '\nalle Prüfungen bestanden');
A.ws.close(); B.ws.close(); process.exit(fails ? 1 : 0);
