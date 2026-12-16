// Regressionstest: Vorbereitungsphase ohne Schaden/Waffen (serverseitig) + Drohne steuerbar.
// Start:  PORT=3300 FP_DEBUG=1 node server/server.js   dann   URL=ws://localhost:3300 node tools/phasecheck.js [map]
// (FP_DEBUG ist nötig, um die Phase zu überspringen und den Kampfteil zu prüfen.)
import WebSocket from 'ws';
const map = process.argv[2] || 'villa';
const ws = new WebSocket(process.env.URL || 'ws://localhost:3000');
let me = 0, seq = 0, phase = '', side = -1, snap = null; const evs = {}; let fails = 0;
const ok = (c, msg) => { console.log((c ? ' ok   ' : ' FAIL ') + msg); if (!c) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
ws.on('open', () => ws.send(JSON.stringify({ t: 'solo', name: 'Check', map })));
ws.on('message', d => {
  const m = JSON.parse(d);
  if (m.t === 'welcome') me = m.id; else if (m.t === 'phase') phase = m.phase;
  else if (m.t === 'picks') { const p = m.picks.find(x => x.id === me); if (p) side = p.side; }
  else if (m.t === 'ev') for (const e of m.e) { const k = phase + ':' + e.e; evs[k] = (evs[k] || 0) + 1; }
  else if (m.t === 'snap') snap = m;
});
const send = c => ws.send(JSON.stringify({ t: 'in', c: [{ s: ++seq, dt: 0.033, f: 0, r: 0, yaw: 0, pitch: 0, b: 0, a: [], ...c }] }));
let picked = false;
const iv = setInterval(() => { if (phase === 'pick' && !picked) { picked = true; ws.send(JSON.stringify({ t: 'pick', op: side === 0 ? 'ram' : 'bulwark' })); ws.send(JSON.stringify({ t: 'ready' })); } }, 100);
while (phase !== 'warm' || !snap) await sleep(100);
await sleep(500);
console.log(`Karte ${map}, Seite ${side === 0 ? 'Angreifer' : 'Verteidiger'}`);
// Vorbereitungsphase (15 s): kein Schaden, keine Waffen, keine Gadgets
const hp0 = snap.me.hp;
for (let i = 0; i < 90; i++) { send({ b: 8, a: i % 10 === 0 ? ['melee', 'g1', 'g2', 'device'] : [] }); await sleep(33); }
const bad = ['shot', 'dmg', 'hit', 'kill', 'mel', 'thr', 'boom'].filter(k => evs['warm:' + k]);
ok(bad.length === 0, 'Vorbereitung: keine Schüsse/Schaden/Nahkampf/Würfe' + (bad.length ? ' (' + bad.join(',') + ')' : ''));
ok(snap.me.hp === hp0 && snap.me.alive && snap.me.dev == null, 'Vorbereitung: HP unverändert, kein Gerät aktiv');
ws.send(JSON.stringify({ t: 'dbg', phase: 1 })); await sleep(600);
ok(phase === 'action', 'Auf die Vorbereitung folgt direkt die Kampfrunde');
if (phase === 'action') {
  if (side === 0) {
    const a = snap.me.dr; send({ a: ['device'] }); await sleep(300);
    ok(snap.me.dev === 'drone', 'Drohne startet (Z)');
    for (let i = 0; i < 20; i++) { send({ f: 1 }); await sleep(33); }
    const b = snap.me.dr; ok(Math.hypot(b.x - a.x, b.z - a.z) > 0.8, `Drohne fliegt (${Math.hypot(b.x - a.x, b.z - a.z).toFixed(1)} m)`);
    for (let i = 0; i < 20; i++) { send({ b: 1 }); await sleep(33); }
    ok(snap.me.dr.y > b.y + 0.8, 'Drohne steigt (Leertaste)');
    send({ a: ['device'] }); await sleep(300); ok(snap.me.dev === null, 'Drohne beenden (Z)');
  }
  for (let i = 0; i < 90; i++) { send({ b: 8 }); await sleep(33); }
  ok((evs['action:shot'] || 0) > 0, 'Kampfrunde: Schüsse sind aktiv');
} else console.log(' (Phasenwechsel nicht möglich – Server ohne FP_DEBUG; Kampfteil übersprungen)');
clearInterval(iv); ws.close(); console.log(fails ? `${fails} Prüfung(en) fehlgeschlagen` : 'alle Prüfungen bestanden'); process.exit(fails ? 1 : 0);
