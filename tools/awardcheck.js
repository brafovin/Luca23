// Ende-zu-Ende: Konto per HTTP, Spiel per WebSocket, Belohnung nach einer Runde.
// Start:  FP_DB=/tmp/x.json PORT=3320 FP_DEBUG=1 node server/server.js   dann   BASE=localhost:3320 node tools/awardcheck.js
import WebSocket from 'ws';
const BASE = process.env.BASE || 'localhost:3000'; let fails = 0;
const ok = (c, m) => { console.log((c ? ' ok   ' : ' FAIL ') + m); if (!c) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const http = async (method, path, body, token) => { const r = await fetch(`http://${BASE}/api${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json() }; };
const name = 'E2E' + Math.floor(Math.random() * 1e6);
const reg = await http('POST', '/register', { name, password: 'passwort1' }); ok(reg.s === 200 && reg.j.profile.coins === 250, 'Registrierung über HTTP');
const token = reg.j.token;
const play = async (tok, label) => {
  const ws = new WebSocket('ws://' + BASE); let phase = '', side = -1, me = 0, award = null, snap = null, seq = 0;
  await new Promise(r => ws.on('open', r)); if (tok) ws.send(JSON.stringify({ t: 'auth', token: tok })); await sleep(200);
  ws.on('message', d => { const m = JSON.parse(d); if (m.t === 'welcome') me = m.id; else if (m.t === 'phase') phase = m.phase; else if (m.t === 'picks') { const p = m.picks.find(x => x.id === me); if (p) side = p.side; } else if (m.t === 'award') award = m; else if (m.t === 'snap') snap = m; });
  ws.send(JSON.stringify({ t: 'solo', name: 'Gast', map: 'villa' }));
  while (phase !== 'pick') await sleep(50);
  ws.send(JSON.stringify({ t: 'pick', op: side === 0 ? 'ram' : 'bulwark' })); ws.send(JSON.stringify({ t: 'ready' }));
  while (phase !== 'prep' || !snap) await sleep(50);
  for (let i = 0; i < 160; i++) { ws.send(JSON.stringify({ t: 'in', c: [{ s: ++seq, dt: 0.033, f: 1, r: 0, yaw: 0, pitch: 0, b: 0, a: [] }] })); await sleep(33); }   // ≥ 4 s aktiv
  ws.send(JSON.stringify({ t: 'dbg', phase: 1 })); await sleep(400); ws.send(JSON.stringify({ t: 'dbg', phase: 1 })); await sleep(1200);   // Vorbereitung → Kampf → Rundenende
  for (let i = 0; i < 40 && !award; i++) await sleep(100);
  ws.close(); return award;
};
const aw = await play(token, 'angemeldet');
ok(aw && (aw.coins === 50 || aw.coins === 100), 'Angemeldeter Spieler erhält Rundenbelohnung (' + (aw ? aw.coins + ' Coins, ' + aw.xp + ' XP' : 'keine') + ')');
const me = await http('GET', '/me', null, token); ok(me.j.coins === 250 + (aw ? aw.coins : -999), 'Coins serverseitig gespeichert: ' + me.j.coins);
ok(me.j.stats.rounds === 1, 'Statistik: 1 Runde gezählt');
const guest = await play('', 'gast'); ok(!guest, 'Gast bekommt keine Belohnung');
const fake = await play('f'.repeat(64), 'fake'); ok(!fake, 'Gefälschtes Token bekommt keine Belohnung');
ok((await http('POST', '/buy', { item: 'w_slate', rid: 'abcdefgh1234' })).s === 401, 'Kauf ohne Anmeldung: 401');
const co = await http('POST', '/pay/checkout', {}, token); ok(co.s === 503, 'Zahlung ohne Stripe-Konfiguration: 503 (' + co.j.error + ') – kein Fake-Freischalten');
const pr = await http('POST', '/bp/claim', { track: 'prem', tier: 1 }, token); ok(pr.s === 402 || pr.s === 400, 'Premium-Belohnung ohne Zahlung gesperrt (' + pr.j.error + ')');
console.log(fails ? `${fails} Prüfung(en) fehlgeschlagen` : 'alle Prüfungen bestanden'); process.exit(fails ? 1 : 0);
