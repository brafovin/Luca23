// Regressionstest: Gruppen (erstellen, Code, beitreten, verwalten, gemeinsam ins Match) und Matchmaking – gegen einen laufenden Server.
// Start:  PORT=3300 node server/server.js   dann   URL=ws://localhost:3300 node tools/groupcheck.js
import WebSocket from 'ws';
const URL_ = process.env.URL || 'ws://localhost:3000';
let fails = 0;
const ok = (c, msg) => { console.log((c ? ' ok   ' : ' FAIL ') + msg); if (!c) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms = 3000) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await sleep(20); } return !!f(); };

let nextSlot = 0;
const mk = async name => {
  const c = { name, ws: new WebSocket(URL_), me: 0, code: '', kind: '', room: null, errs: [], match: false, phase: '', kicked: false, closed: false };
  // Der Server begrenzt schnelle Beitritts-Anfragen pro Verbindung (Doppelklick-Schutz) – der Test wartet entsprechend
  c.go = async msg => { await sleep(650); c.ws.send(JSON.stringify(msg)); };
  c.ws.on('message', d => {
    const m = JSON.parse(d);
    if (m.t === 'welcome') { c.me = m.id; c.code = m.code; c.kind = m.kind || ''; }
    else if (m.t === 'room') c.room = m;
    else if (m.t === 'error') c.errs.push(m.msg);
    else if (m.t === 'match') c.match = true;
    else if (m.t === 'phase') c.phase = m.phase;
    else if (m.t === 'kicked') c.kicked = true;
    else if (m.t === 'left') c.left = true;
    else if (m.t === 'dup') c.dup = true;
    else if (m.t === 'authed') c.authed = m.ok;
  });
  c.ws.on('close', () => { c.closed = true; });
  await new Promise(r => c.ws.on('open', r)); c.id = ++nextSlot; return c;
};
const origMk = mk;
const humans = c => (c.room ? c.room.players.filter(p => !p.bot) : []);

// ---------------------------------------------------------------- Erstellen + Codes
const A = await mk('Alpha');
await A.go({ t: 'create', name: 'Alpha', map: 'lab' });
ok(await until(() => A.room && A.code), 'Gruppe wird erstellt');
ok(/^[A-HJ-NP-Z2-9]{4}$/.test(A.code), `Code ist 4 Zeichen, eindeutig lesbar (${A.code})`);
ok(A.room.host === A.me && humans(A).length === 1 && A.room.map === 'lab' && A.room.kind === 'group', 'Ersteller ist Gruppenleiter, gewählte Karte übernommen');
// Eindeutigkeit über viele Gruppen
const many = []; for (let i = 0; i < 40; i++) many.push(await mk('G' + i));
for (const g of many) g.ws.send(JSON.stringify({ t: 'create', name: g.name }));
await until(() => many.every(g => g.code), 5000);
const codes = new Set([A.code, ...many.map(g => g.code)]);
ok(codes.size === 41, `41 Gruppen gleichzeitig: alle Codes verschieden (${codes.size})`);
for (const g of many) g.ws.close();

// ---------------------------------------------------------------- Beitreten
const B = await mk('Beta');
await B.go({ t: 'join', name: 'Beta', code: '  ' + A.code.toLowerCase() + ' ' });
ok(await until(() => humans(A).length === 2 && humans(B).length === 2), 'Beitritt per Code (Groß-/Kleinschreibung und Leerzeichen egal)');
ok(humans(A).map(p => p.name).sort().join() === 'Alpha,Beta' && A.room.host === A.me, 'Beide Mitglieder werden angezeigt, Leiter bleibt Alpha');
const err0 = B.errs.length;
await B.go({ t: 'join', name: 'Beta', code: 'ZZZZ' });
ok(await until(() => B.errs.length > err0), `Falscher Code → Fehlermeldung („${B.errs[B.errs.length - 1]}“)`);
ok(humans(B).length === 2 && B.room.code === A.code, 'Nach dem Fehlversuch bleibt Beta in der Gruppe');
const err1 = B.errs.length; await B.go({ t: 'join', code: 'AB' }); await until(() => B.errs.length > err1);
ok(B.errs.length > err1, 'Zu kurzer Code → Hinweis');
await B.go({ t: 'join', name: 'Beta', code: A.code }); await sleep(400);
ok(humans(A).length === 2, 'Erneuter Beitritt in dieselbe Gruppe erzeugt keinen Doppeleintrag');
// Doppelklick-Schutz
const C = await mk('Gamma'); C.ws.send(JSON.stringify({ t: 'create', name: 'Gamma' })); C.ws.send(JSON.stringify({ t: 'create', name: 'Gamma' })); C.ws.send(JSON.stringify({ t: 'create', name: 'Gamma' }));
await sleep(500);
ok(C.code && C.room && humans(C).length === 1, 'Schnelles Mehrfachklicken auf „Gruppe erstellen“ legt nur eine Gruppe an');
await C.go({ t: 'join', name: 'Gamma', code: A.code });
await until(() => humans(A).length === 3);
ok(humans(A).length === 3 && C.room.code === A.code, 'Dritter Spieler tritt bei und verlässt dabei seine eigene Gruppe');

// ---------------------------------------------------------------- Verwaltung
B.ws.send(JSON.stringify({ t: 'start' })); B.ws.send(JSON.stringify({ t: 'map', map: 'campus' })); B.ws.send(JSON.stringify({ t: 'kick', id: C.me }));
await sleep(400);
ok(A.room.state === 'lobby' && A.room.map === 'lab' && humans(A).length === 3, 'Nicht-Leiter können weder starten, noch Karte wählen, noch kicken');
A.ws.send(JSON.stringify({ t: 'map', map: 'depot' })); await until(() => B.room.map === 'depot');
ok(B.room.map === 'depot', 'Leiter wählt die Karte, alle sehen sie');
B.ws.send(JSON.stringify({ t: 'team', team: 1 })); await until(() => B.room.players.find(p => p.id === B.me).team === 1);
ok(A.room.players.find(p => p.id === B.me).team === 1, 'Teamwechsel wird allen angezeigt');
A.ws.send(JSON.stringify({ t: 'kick', id: C.me })); await until(() => C.kicked);
await sleep(200);
ok(C.kicked && humans(A).length === 2, 'Leiter kann ein Mitglied entfernen');
C.ws.send(JSON.stringify({ t: 'chat', text: 'x' })); await sleep(200);
ok(humans(A).length === 2, 'Entfernter Spieler hat keinen Zugriff mehr auf die Gruppe');
A.ws.send(JSON.stringify({ t: 'host', id: B.me })); await until(() => A.room.host === B.me);
ok(A.room.host === B.me && B.room.host === B.me, 'Leitung kann übergeben werden');
A.ws.send(JSON.stringify({ t: 'start' })); await sleep(300);
ok(A.room.state === 'lobby', 'Alter Leiter kann nach der Übergabe nicht mehr starten');
B.ws.send(JSON.stringify({ t: 'host', id: A.me })); await until(() => A.room.host === A.me);

// Volle Gruppe: 10 Spieler, 11. wird abgewiesen
const extra = []; for (let i = 0; i < 8; i++) { const e = await mk('E' + i); extra.push(e); await e.go({ t: 'join', name: 'E' + i, code: A.code }); }
await until(() => humans(A).length === 10, 6000);
ok(humans(A).length === 10, 'Gruppe füllt sich bis 10 Spieler');
ok(A.room.players.filter(p => p.team === 0).length <= 5 && A.room.players.filter(p => p.team === 1).length <= 5, 'Maximal 5 Spieler pro Team');
const F = await mk('Voll'); await F.go({ t: 'join', name: 'Voll', code: A.code }); await until(() => F.errs.length);
ok(F.errs.length > 0 && !F.room, `11. Spieler wird abgewiesen („${F.errs[0]}“)`);
for (const e of extra.slice(4)) e.ws.close();
await until(() => humans(A).length === 6, 4000);
for (const e of extra.slice(0, 4)) e.ws.close();
await until(() => humans(A).length === 2, 4000);

// ---------------------------------------------------------------- Gemeinsam ins Match
A.ws.send(JSON.stringify({ t: 'start' }));
ok(await until(() => A.match && B.match, 4000), 'Start durch den Leiter: alle Mitglieder gelangen gemeinsam ins Match');
await until(() => A.phase === 'pick' && B.phase === 'pick', 3000);
ok(A.phase === 'pick' && B.phase === 'pick', 'Beide starten in derselben Phase (Operator-Auswahl)');
ok(A.room.state === 'match' && A.room.players.length === 10 && humans(A).length === 2, 'Match: 2 Spieler + Bots auf 5 gegen 5');
A.ws.close(); await until(() => B.room && B.room.host === B.me, 3000);
ok(B.room.host === B.me, 'Verlässt der Leiter die Gruppe, übernimmt ein anderes Mitglied');
B.ws.close();


// ---------------------------------------------------------------- Verlassen, Leitungswechsel, Auflösen
{
  const L1 = await mk('L1'); await L1.go({ t: 'create', name: 'L1' }); await until(() => L1.code);
  const L2 = await mk('L2'); await L2.go({ t: 'join', name: 'L2', code: L1.code }); await until(() => humans(L1).length === 2);
  L1.ws.send(JSON.stringify({ t: 'leave' })); await until(() => L1.left && L2.room.host === L2.me);
  ok(L1.left === true && humans(L2).length === 1 && L2.room.host === L2.me, 'Leiter verlässt die Gruppe („leave“): Leitung geht automatisch an das andere Mitglied, alle sehen die neue Liste');
  await L1.go({ t: 'create', name: 'L1' }); await until(() => L1.room && L1.code !== L2.code);
  ok(L1.code !== L2.code && humans(L1).length === 1, 'Wer eine Gruppe verlassen hat, kann sofort eine neue erstellen (ohne neue Verbindung)');
  const oldCode = L2.code; L2.ws.send(JSON.stringify({ t: 'leave' })); await sleep(300);
  const L3 = await mk('L3'); await L3.go({ t: 'join', name: 'L3', code: oldCode }); await until(() => L3.errs.length);
  ok(L3.errs.length > 0 && !L3.room, 'Verlässt das letzte Mitglied die Gruppe, wird sie aufgelöst (Code ungültig)');
  for (const c of [L1, L2, L3]) c.ws.close();
}
// ---------------------------------------------------------------- Gleichzeitige Beitritte auf den letzten Platz
{
  const H = await mk('Host'); await H.go({ t: 'create', name: 'Host' }); await until(() => H.code);
  const fill = []; for (let i = 0; i < 8; i++) { const f = await mk('F' + i); fill.push(f); await f.go({ t: 'join', name: 'F' + i, code: H.code }); }
  await until(() => humans(H).length === 9, 8000);
  const racers = []; for (let i = 0; i < 6; i++) racers.push(await mk('R' + i));
  await sleep(650);
  for (const r of racers) r.ws.send(JSON.stringify({ t: 'join', name: r.name, code: H.code }));   // alle im selben Moment
  await sleep(1200);
  const winners = racers.filter(r => r.room), losers = racers.filter(r => !r.room && r.errs.length);
  ok(humans(H).length === 10 && winners.length === 1 && losers.length === 5, `6 gleichzeitige Beitritte auf den letzten Platz: genau 1 Erfolg, 5 verständliche Absagen (Gruppe ${humans(H).length}/10, Erfolge ${winners.length})`);
  const ids = new Set(H.room.players.map(p => p.id)); ok(ids.size === H.room.players.length, 'Keine doppelten Mitglieder-IDs in der Gruppenliste');
  for (const c of [H, ...fill, ...racers]) c.ws.close();
}
// ---------------------------------------------------------------- Ein Konto nie doppelt
{
  const base = URL_.replace('ws://', 'http://'); const jar = { c: '' };
  const api = async (m, p, b) => { const r = await fetch(base + '/api' + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-FP': '1', ...(jar.c ? { Cookie: jar.c } : {}) }, body: b ? JSON.stringify(b) : undefined }); for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) if (/^fp_sid=/.test(c)) jar.c = c.split(';')[0]; return r.json().catch(() => ({})); };
  const nm = 'Dup' + Date.now().toString(36).slice(-5); await api('POST', '/register', { name: nm, email: nm + '@example.com', password: 'Sturm-Adler-47!', confirm: 'Sturm-Adler-47!' }); await api('POST', '/login', { email: nm + '@example.com', password: 'Sturm-Adler-47!' });
  const authed = async () => { const c = await mk(nm); const t = (await api('POST', '/ws-ticket', {})).ticket; c.ws.send(JSON.stringify({ t: 'auth', ticket: t })); await until(() => c.authed !== undefined); return c; };
  const D1 = await authed(), D2 = await authed();
  if (D1.authed && D2.authed) {
    await D1.go({ t: 'create', name: nm }); await until(() => D1.code);
    const O = await mk('Other'); await O.go({ t: 'join', name: 'Other', code: D1.code }); await until(() => humans(O).length === 2);
    await D2.go({ t: 'join', name: nm, code: D1.code }); await until(() => D1.dup || D2.room, 3000); await sleep(400);
    const same = O.room.players.filter(p => p.name === nm && !p.bot).length;
    ok(D1.dup === true && same === 1, `Dasselbe Konto in zwei Fenstern: die ältere Verbindung wird aus der Gruppe genommen („dup“), die Liste zeigt das Konto nur einmal (${same}×)`);
    for (const c of [D1, D2, O]) c.ws.close();
  } else ok(false, 'WebSocket-Anmeldung mit Ticket funktioniert (Voraussetzung für den Konto-Test)');
}

// ---------------------------------------------------------------- Matchmaking
const P = await mk('Privat'); await P.go({ t: 'create', name: 'Privat' }); await until(() => P.code);
const M1 = await mk('Match1'), M2 = await mk('Match2');
await M1.go({ t: 'quick', name: 'Match1' }); await until(() => M1.code);
await M2.go({ t: 'quick', name: 'Match2' }); await until(() => M2.code);
ok(M1.code === M2.code && M1.code !== P.code, `Matchmaking führt Spieler zusammen (${M1.code}) und nie in private Gruppen (${P.code})`);
ok(M1.room && M1.room.kind === 'mm' && humans(M1).length === 2, 'Matchmaking-Lobby zeigt beide Spieler');
await sleep(1200);
ok(M1.room.mmT > 0 && M1.room.mmT <= 12, `Matchmaking-Countdown läuft (noch ${M1.room.mmT} s)`);
ok(await until(() => M1.match && M2.match, 14000), 'Nach dem Countdown startet das Match automatisch für alle');
const M3 = await mk('Match3'); await M3.go({ t: 'quick', name: 'Match3' }); await until(() => M3.code);
ok(M3.code && M3.code !== M1.code && M3.room && !M3.match, 'Spieler, die später suchen, kommen nicht in ein laufendes Match, sondern in eine neue Lobby');
// Matchmaking-Lobby vor Ablauf selbst starten ist dem Leiter erlaubt; Verlassen leert die Lobby
M3.ws.close(); P.ws.close(); M1.ws.close(); M2.ws.close();
console.log(fails ? `\n${fails} Prüfung(en) fehlgeschlagen` : '\nalle Prüfungen bestanden');
process.exit(fails ? 1 : 0);
