// Prüft den Ein-Klick-Start (scripts/play.mjs) und dass alle API-Endpunkte und Spieldateien erreichbar sind.
// Aufruf: node tools/startcheck.js
import { spawn } from 'child_process'; import fs from 'fs'; import os from 'os'; import path from 'path'; import net from 'net';
let fails = 0; const ok = (c, m) => { console.log((c ? ' ok   ' : ' FAIL ') + m); if (!c) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fp_start_')), PORT = 3371, B = `http://localhost:${PORT}`;
const env = { ...process.env, PORT: String(PORT), FP_DB: path.join(tmp, 'db.json'), FP_OUTBOX: path.join(tmp, 'out.log'), FP_NO_OPEN: '1', SMTP_URL: '', FP_BASE_URL: '' };
const run = (args = []) => { const p = spawn(process.execPath, ['scripts/play.mjs', ...args], { env, stdio: ['ignore', 'pipe', 'pipe'] }); p.out = ''; p.stdout.on('data', d => p.out += d); p.stderr.on('data', d => p.out += d); return p; };
const exited = p => new Promise(r => p.exitCode !== null ? r(p.exitCode) : p.on('exit', r));

// ---- 1) Ein Befehl startet den Server von selbst
const p1 = run(); for (let i = 0; i < 150 && !/Bereit:/.test(p1.out); i++) await sleep(100);
ok(/Bereit:/.test(p1.out), 'scripts/play.mjs startet den Spielserver selbstständig und meldet „Bereit“');
// ---- 2) ein zweiter Start erkennt den laufenden Server
const p2 = run(); const c2 = await exited(p2); ok(c2 === 0 && /läuft bereits/.test(p2.out), 'Zweiter Start erkennt den laufenden Server (kein Doppelstart, Exit 0)');

// ---- 3) Spiel-Dateien erreichbar
for (const f of ['/', '/play', '/impressum', '/datenschutz', '/client/site/site.css', '/client/site/img/hero.jpg', '/index.html', '/client/main.js', '/client/api.js', '/client/menu.js', '/client/login.js', '/client/localapi.js', '/client/localdb.js', '/shared/shop.js', '/server/economy.js', '/three/build/three.module.js']) {
  const r = await fetch(B + f); ok(r.status === 200, `Datei ${f} → ${r.status}`);
}
const raw = await new Promise(res => { import('http').then(h => h.get({ host: 'localhost', port: PORT, path: '/server/%2e%2e/data/db.json' }, r => res(r.statusCode))); }); ok(raw === 403, 'Pfad-Trick auf die Datenbank → 403');

// ---- 4) API: jeder Endpunkt antwortet (nie 404/5xx/Verbindungsfehler), mit dem erwarteten Ergebnis
let jar = ''; const cnt = { n: 0 };
const call = async (method, p, body, expect, label) => {
  let r; try { r = await fetch(B + '/api' + p, { method, headers: { 'Content-Type': 'application/json', 'X-FP': '1', 'X-Forwarded-For': '10.1.1.1', ...(jar ? { Cookie: jar } : {}) }, body: body ? JSON.stringify(body) : undefined }); } catch (e) { return ok(false, `${method} ${p}: Verbindungsfehler ${e.message}`); }
  const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : []; for (const s of sc) { const [kv] = s.split(';'); if (/Max-Age=0/i.test(s)) jar = ''; else jar = kv; }
  let j = {}; try { j = await r.json(); } catch { /* leer */ }
  ok([].concat(expect).includes(r.status), `${method} /api${p}${label ? ' (' + label + ')' : ''} → ${r.status}${j.error ? ' ' + j.error : ''}`); cnt.n++; return j;
};
await call('GET', '/status', null, 200);
await call('GET', '/check-name?name=Tester1', null, 200);
const pw = 'Sturm-Adler-47!';
await call('POST', '/register', { name: 'StartTest', email: 'start@example.com', password: pw, confirm: pw }, 200);
await call('POST', '/forgot', { email: 'start@example.com' }, 200);
await call('POST', '/verify', { token: 'x'.repeat(43) }, 400, 'falscher Token');
await call('POST', '/reset', { token: 'x'.repeat(43), password: pw, confirm: pw }, 400, 'falscher Token');
await call('POST', '/pay/webhook', {}, [400, 503], 'ohne Stripe-Einrichtung: 503, mit Schlüssel aber ohne Signatur: 400');
await call('GET', '/me', null, 401, 'ohne Anmeldung');
const lg = await call('POST', '/login', { email: 'start@example.com', password: pw, remember: true }, 200);
const me = await call('GET', '/me', null, 200);
ok(me.coins === 250 && me.missions.length === 3 && me.bp.tier === 0 && Array.isArray(me.challenges), 'Profil: 250 Coins, 3 Missionen, Battle Pass Stufe 0, Herausforderungen');
await call('GET', '/sessions', null, 200); await call('POST', '/resend', {}, 200); await call('POST', '/ws-ticket', {}, 200);
await call('POST', '/me/avatar', { avatar: 'a3' }, 200);
const buy = await call('POST', '/buy', { item: 'h_dice', rid: 'start-buy-0001' }, 200); ok(buy.profile && buy.profile.coins === 0 && buy.profile.inv.includes('h_dice'), 'Shop: Kauf bucht 250 Coins ab und legt den Gegenstand ins Inventar');
await call('POST', '/buy', { item: 'h_dice', rid: 'start-buy-0001' }, 200, 'wiederholte Anfrage-ID');
await call('POST', '/buy', { item: 'h_dice', rid: 'start-buy-0002' }, 409, 'Doppelkauf');
await call('POST', '/equip', { slot: 'charm', item: 'h_dice' }, 200);
await call('POST', '/pack', { pack: 'standard', rid: 'start-pack-0001' }, 402, 'zu wenig Coins');
await call('POST', '/bp/claim', { track: 'free', tier: 1 }, 400, 'Stufe noch nicht erreicht');
await call('POST', '/bp/claimall', {}, 200);
const m = (await call('GET', '/me', null, 200)).missions[0]; await call('POST', '/mission/claim', { id: m.id }, 400, 'Mission noch nicht fertig');
await call('POST', '/challenge/claim', { id: me.challenges[0].id }, 400, 'noch nicht fertig');
await call('POST', '/pay/checkout', {}, 503, 'ohne Stripe-Schlüssel');
await call('POST', '/me/password', { current: pw, password: 'Neues-Kennwort-88', confirm: 'Neues-Kennwort-88' }, 200);
await call('POST', '/logout', {}, 200); await call('GET', '/me', null, 401, 'nach Abmelden');
ok(cnt.n >= 25, `${cnt.n} Endpunkt-Aufrufe ohne Verbindungsfehler`);

// ---- 5) Port durch fremdes Programm belegt: verständliche Meldung statt Absturz
p1.kill('SIGTERM'); await exited(p1); await sleep(300);
const blocker = net.createServer().listen(PORT); await sleep(200);
const p3 = run(); const c3 = await exited(p3); ok(c3 !== 0 && /wird von einem anderen Programm benutzt/.test(p3.out), 'Belegter Port: klare Fehlermeldung mit Hinweis auf PORT=…'); blocker.close();
fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
console.log(fails ? `${fails} Prüfung(en) fehlgeschlagen` : 'alle Prüfungen bestanden'); process.exit(fails ? 1 : 0);
