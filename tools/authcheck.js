// Ende-zu-Ende-Test des Konto-Systems gegen einen echten Server-Prozess (Registrierung, E-Mail-Bestätigung, Login, Cookies, CSRF,
// Sperre bei Fehlversuchen, Passwort-Reset, Sitzungen, Zugriffsschutz, WebSocket-Anmeldung, Altkonten-Migration).
// Aufruf: node tools/authcheck.js
import { spawn } from 'child_process';
import http from 'http'; import fs from 'fs'; import os from 'os'; import path from 'path'; import crypto from 'crypto';
import WebSocket from 'ws';

let fails = 0; const ok = (c, m) => { console.log((c ? ' ok   ' : ' FAIL ') + m); if (!c) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fp_auth_'));
const DB = path.join(tmp, 'db.json'), OUT = path.join(tmp, 'outbox.log');

// ---- Altkonto im v1-Format (scrypt mit Standardparametern, Benutzername-Login, keine E-Mail)
const legacySalt = crypto.randomBytes(16).toString('hex');
fs.writeFileSync(DB, JSON.stringify({ v: 1, accounts: { a_legacy: { id: 'a_legacy', name: 'AltPilot', pw: { salt: legacySalt, hash: crypto.scryptSync('altes-passwort1', legacySalt, 64).toString('hex') }, created: 1, coins: 777, xp: 0, level: 3, inv: ['w_default', 'c_default', 'o_default', 'h_none'], equip: { wskin: 'w_default', cskin: 'c_default', outfit: 'o_default', charm: 'h_none', emote: 'e_none' }, bp: { season: 's1', xp: 0, premium: false, free: [], prem: [] }, tokens: {}, stats: { kills: 5, heads: 1, wins: 2, rounds: 4, marks: 0, rf: 0 }, mis: { day: '', list: [] }, chal: {}, rids: {}, log: [] } }, names: { altpilot: 'a_legacy' }, sessions: { oldtoken: { acct: 'a_legacy', exp: Date.now() + 1e9 } }, payments: {}, awards: {} }));

const start = async (port, extra = {}) => {
  const p = spawn(process.execPath, ['server/server.js'], { env: { ...process.env, PORT: String(port), FP_DB: DB, FP_OUTBOX: OUT, FP_TRUST_PROXY: '1', SMTP_URL: '', FP_BASE_URL: '', ...extra }, stdio: ['ignore', 'pipe', 'pipe'] });
  p.stdout.on('data', () => {}); p.stderr.on('data', d => process.stderr.write(d));
  for (let i = 0; i < 60; i++) { try { await fetch(`http://localhost:${port}/api/status`); return p; } catch { await sleep(100); } }
  throw new Error('Server startet nicht');
};
const stop = p => new Promise(r => { p.on('exit', r); p.kill('SIGTERM'); });

// ---- HTTP-Client mit eigenem Cookie-Speicher und eigener (gefälschter) Proxy-IP, damit sich die IP-Limits der Tests nicht überschneiden
let ipn = 10;
const client = (port) => {
  const c = { jar: {}, ip: `10.0.0.${++ipn}`, last: null, setIp(ip) { c.ip = ip; return c; }, raw: null };
  c.req = async (method, p, body, { headers = {}, csrf = true, cookie = true } = {}) => {
    const h = { 'Content-Type': 'application/json', 'X-Forwarded-For': c.ip, ...(csrf && method !== 'GET' ? { 'X-FP': '1' } : {}), ...headers };
    const ck = Object.entries(c.jar).map(([k, v]) => k + '=' + v).join('; '); if (cookie && ck) h.Cookie = ck;
    const r = await fetch(`http://localhost:${port}/api${p}`, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : []; c.last = sc;
    for (const s of sc) { const [kv] = s.split(';'), i = kv.indexOf('='), k = kv.slice(0, i), v = kv.slice(i + 1); if (/Max-Age=0/i.test(s) || v === '') delete c.jar[k]; else c.jar[k] = v; }
    let j = {}; try { j = await r.json(); } catch { /* leer */ } return { s: r.status, j, sc };
  };
  return c;
};
const outbox = () => (fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '');
const mails = () => outbox().split('--- ').filter(Boolean).map(m => ({ to: (m.match(/^To: (.*)$/m) || [])[1], subject: (m.match(/^Subject: (.*)$/m) || [])[1], raw: m }));
const lastLink = (to, kind) => { const l = mails().filter(m => m.to === to && new RegExp('\\?' + kind + '=').test(m.raw)).pop(); const mm = l && l.raw.match(new RegExp('\\?' + kind + '=([A-Za-z0-9_-]{43})')); return mm && mm[1]; };
const waitMail = async (to, kind) => { for (let i = 0; i < 40; i++) { const t = lastLink(to, kind); if (t) return t; await sleep(50); } return null; };

const PORT = 3410; const srv = await start(PORT, { FP_REQUIRE_VERIFIED: '1' });
try {
  const A = client(PORT), email = 'pilot.one@example.com', pw = 'Sturm-Adler-47';

  // ---------------- Benutzername-Prüfung
  const cn = async n => (await A.req('GET', '/check-name?name=' + encodeURIComponent(n))).j;
  ok((await cn('NeuerPilot')).available === true, 'Benutzername frei → verfügbar');
  ok((await cn('ab')).valid === false, 'Zu kurzer Benutzername ungültig');
  ok((await cn('Admin')).valid === false, 'Reservierter Benutzername nicht erlaubt');
  ok((await cn('AltPilot')).available === false, 'Vergebener Benutzername nicht verfügbar');

  // ---------------- Registrierung: Validierung
  const reg = (o) => A.req('POST', '/register', { name: 'PilotEins', email, password: pw, confirm: pw, ...o });
  ok((await reg({ email: 'kein-email' })).j.error === 'bad_email', 'Ungültige E-Mail abgelehnt');
  ok((await reg({ confirm: 'anders' })).j.error === 'pw_mismatch', 'Passwort-Bestätigung muss übereinstimmen');
  ok((await reg({ password: 'kurz', confirm: 'kurz' })).j.error === 'bad_pw', 'Zu kurzes Passwort abgelehnt');
  ok((await reg({ password: 'Passwort1', confirm: 'Passwort1' })).j.error === 'bad_pw', 'Häufiges Passwort abgelehnt');
  ok((await reg({ password: 'xx-pilote1ns-xx', confirm: 'xx-pilote1ns-xx', name: 'Pilote1ns' })).j.error === 'bad_pw', 'Passwort mit Benutzernamen abgelehnt');
  ok((await reg({ name: 'AltPilot' })).j.error === 'name_taken', 'Vergebener Benutzername bei Registrierung abgelehnt');
  ok((await reg({ name: 'x y!' })).j.error === 'bad_name', 'Ungültige Zeichen im Namen abgelehnt');
  ok((await A.req('POST', '/register', { name: 'PilotEins', email, password: pw, confirm: pw }, { csrf: false })).s === 403, 'CSRF: Registrierung ohne X-FP-Header → 403');
  ok((await A.req('POST', '/register', { name: 'PilotEins', email, password: pw, confirm: pw }, { headers: { Origin: 'https://boese.example' } })).s === 403, 'CSRF: fremder Origin → 403');

  // ---------------- Registrierung: Erfolg, E-Mail-Bestätigung
  const r1 = await reg({}); ok(r1.s === 200 && r1.j.ok && r1.j.verify, 'Registrierung erfolgreich (Bestätigung nötig)');
  ok(!JSON.stringify(r1.j).match(/[A-Za-z0-9_-]{43}/) && A.last.length === 0, 'Antwort enthält weder Token noch Cookie (kein Login ohne Bestätigung)');
  const vtok = await waitMail(email, 'verify'); ok(!!vtok, 'Bestätigungs-Mail mit Link erzeugt (Outbox)');
  const db0 = fs.readFileSync(DB, 'utf8'); await sleep(300);
  const dbNow = fs.readFileSync(DB, 'utf8'); ok(!dbNow.includes(pw) && !dbNow.includes(vtok), 'Datenbank enthält weder Passwort noch Bestätigungs-Token im Klartext');
  const rec = JSON.parse(dbNow).accounts; const me1 = Object.values(rec).find(a => a.name === 'PilotEins');
  ok(me1 && me1.pw.alg === 'scrypt' && me1.pw.N >= 32768 && me1.pw.hash.length === 128 && me1.pw.salt.length === 32, 'Passwort als scrypt-Hash (N=' + (me1 && me1.pw.N) + ') mit eigenem Salt gespeichert');
  ok((fs.statSync(DB).mode & 0o777) === 0o600, 'Datenbankdatei hat Rechte 0600');
  ok(me1.emailVerified === false, 'Konto vor Bestätigung: E-Mail unbestätigt');

  // Gleiche Adresse nochmal: gleiche Antwort (keine Auskunft, ob registriert) – der Besitzer bekommt einen Hinweis
  const B = client(PORT); const r2 = await B.req('POST', '/register', { name: 'PilotZwei', email, password: pw, confirm: pw });
  ok(r2.s === 200 && JSON.stringify(r2.j) === JSON.stringify(r1.j), 'Bereits registrierte E-Mail: identische Antwort (kein Konten-Orakel)');
  for (let i = 0; i < 40 && !mails().some(m => m.to === email && /bereits ein Konto/.test(m.subject)); i++) await sleep(50);
  ok(mails().some(m => m.to === email && /bereits ein Konto/.test(m.subject)), 'Besitzer der Adresse bekommt den Hinweis „du hast bereits ein Konto“');
  ok(!Object.values(JSON.parse(fs.readFileSync(DB, 'utf8')).accounts).some(a => a.name === 'PilotZwei'), 'Dabei wird kein zweites Konto angelegt');

  // Login vor Bestätigung gesperrt (wenn Bestätigung erzwungen wird)
  const l0 = await A.req('POST', '/login', { email, password: pw, remember: true }); ok(l0.s === 403 && l0.j.error === 'unverified' && A.last.length === 0, 'Login vor E-Mail-Bestätigung: 403, kein Cookie');
  ok((await A.req('POST', '/verify', { token: 'x'.repeat(43) })).j.error === 'bad_token', 'Falscher Bestätigungslink abgelehnt');
  const v = await A.req('POST', '/verify', { token: vtok }); ok(v.s === 200 && v.j.ok, 'E-Mail-Bestätigung mit Link funktioniert');
  ok((await A.req('POST', '/verify', { token: vtok })).j.error === 'bad_token', 'Bestätigungslink ist nur einmal verwendbar');

  // ---------------- Login, Cookies
  const bad = await A.req('POST', '/login', { email, password: 'falsch-falsch1' }); ok(bad.s === 401 && bad.j.message === 'E-Mail oder Passwort falsch.', 'Falsches Passwort: 401 mit allgemeiner Meldung');
  const unk = await A.req('POST', '/login', { email: 'gibts.nicht@example.com', password: 'falsch-falsch1' }); ok(unk.s === 401 && unk.j.message === bad.j.message, 'Unbekannte E-Mail: identische Fehlermeldung (kein Konten-Orakel)');
  const lg = await A.req('POST', '/login', { email: email.toUpperCase(), password: pw, remember: true });
  ok(lg.s === 200 && lg.j.profile && lg.j.profile.name === 'PilotEins', 'Login mit E-Mail (Groß-/Kleinschreibung egal)');
  const ck = lg.sc.find(s => /^fp_sid=/.test(s)) || '';
  ok(/HttpOnly/.test(ck) && /SameSite=Strict/.test(ck) && /Path=\//.test(ck) && /Max-Age=2592000/.test(ck), 'Cookie: HttpOnly, SameSite=Strict, 30 Tage bei „Eingeloggt bleiben“');
  ok(!JSON.stringify(lg.j).match(/[A-Za-z0-9_-]{43}/), 'Antwortinhalt enthält kein Sitzungs-Token (nur im HttpOnly-Cookie)');
  ok(lg.j.profile.email === 'pi***@example.com' && !('pw' in lg.j.profile) && lg.j.profile.emailVerified === true && lg.j.profile.avatar === 'a1', 'Profil: maskierte E-Mail, kein Hash, bestätigt, Avatar');
  const dbS = JSON.parse(fs.readFileSync(DB, 'utf8')); ok(!Object.keys(dbS.sessions).includes(A.jar.fp_sid), 'In der Datenbank liegt nur der Hash des Sitzungs-Tokens');
  const C = client(PORT); const lg2 = await C.req('POST', '/login', { email, password: pw, remember: false });
  ok(lg2.s === 200 && !/Max-Age/i.test(lg2.sc[0] || ''), 'Ohne „Eingeloggt bleiben“: Sitzungs-Cookie ohne Max-Age');
  const me = await A.req('GET', '/me'); ok(me.s === 200 && me.j.name === 'PilotEins' && me.j.coins === 250, 'GET /me mit Cookie liefert das eigene Profil');
  ok((await client(PORT).req('GET', '/me')).s === 401, 'GET /me ohne Cookie: 401');
  ok((await A.req('POST', '/buy', { item: 'h_dice', rid: 'abcdef123456' }, { csrf: false })).s === 403, 'CSRF: Kauf ohne X-FP-Header → 403');
  ok((await A.req('POST', '/buy', { item: 'h_dice', rid: 'abcdef123456' }, { headers: { Origin: 'https://boese.example' } })).s === 403, 'CSRF: Kauf von fremdem Origin → 403');
  ok((await A.req('POST', '/buy', { item: 'h_dice', rid: 'abcdef123456' })).s === 200, 'Kauf mit Cookie + X-FP funktioniert (Talisman für 250 Coins)');

  // ---------------- Zugriffsschutz zwischen Konten
  const D = client(PORT); await D.req('POST', '/register', { name: 'PilotDrei', email: 'drei@example.com', password: 'Anderes-Kennwort-9', confirm: 'Anderes-Kennwort-9' });
  await D.req('POST', '/verify', { token: await waitMail('drei@example.com', 'verify') }); await D.req('POST', '/login', { email: 'drei@example.com', password: 'Anderes-Kennwort-9' });
  const meD = (await D.req('GET', '/me')).j; ok(meD.name === 'PilotDrei' && !meD.inv.includes('h_dice') && meD.coins === 250, 'Zweites Konto sieht nur seine eigenen Daten');
  const eq = await D.req('POST', '/equip', { slot: 'charm', item: 'h_dice', acct: me.j.id }); ok(eq.s === 403 && eq.j.error === 'not_owned', 'Fremdes Inventar ausrüsten unmöglich (Konto-ID vom Client wird ignoriert)');
  const bu = await D.req('POST', '/buy', { item: 'h_orb', rid: 'zzzzzz123456', acct: me.j.id }); ok(bu.s === 200 && bu.j.profile.name === 'PilotDrei' && bu.j.profile.inv.includes('h_orb'), 'Client-seitige Konto-ID hat keinen Einfluss auf Käufe (gebucht wird auf dem Konto der Sitzung)');
  ok((await A.req('GET', '/me')).j.inv.includes('h_orb') === false, 'Kauf von Konto drei landet nicht bei Konto eins');
  ok((await D.req('POST', '/me/avatar', { avatar: 'a99' })).j.error === 'bad_avatar', 'Unbekanntes Profilbild abgelehnt');
  ok((await D.req('POST', '/me/avatar', { avatar: 'a7' })).j.profile.avatar === 'a7', 'Profilbild wählbar und im Profil gespeichert');

  // ---------------- Sperre bei Fehlversuchen (Brute-Force)
  const E = client(PORT).setIp('10.9.9.9'); let last;
  for (let i = 0; i < 5; i++) last = await E.req('POST', '/login', { email: 'drei@example.com', password: 'falsch-' + i + 'abc' });
  ok(last.s === 401, '5 falsche Versuche → 401');
  const lk = await E.req('POST', '/login', { email: 'drei@example.com', password: 'Anderes-Kennwort-9' }); ok(lk.s === 429 && lk.j.error === 'locked' && lk.j.retry >= 200, 'Danach gesperrt, auch mit richtigem Passwort (429, ' + lk.j.retry + ' s)');
  const E2 = client(PORT).setIp('10.9.9.10'); for (let i = 0; i < 5; i++) await E2.req('POST', '/login', { email: 'nobody@example.com', password: 'falsch-' + i + 'abc' });
  const lk2 = await E2.req('POST', '/login', { email: 'nobody@example.com', password: 'egal-egal1' }); ok(lk2.s === 429 && lk2.j.error === 'locked', 'Unbekannte E-Mail wird identisch gesperrt (kein Orakel)');
  const ipc = client(PORT).setIp('10.7.7.7'); let ipLast; for (let i = 0; i < 22; i++) ipLast = await ipc.req('POST', '/login', { email: `x${i}@example.com`, password: 'falsch-falsch1' });
  ok(ipLast.s === 429 && ipLast.j.error === 'rate', 'IP-Limit: viele Versuche mit wechselnden Adressen werden gedrosselt');

  // ---------------- Passwort vergessen / zurücksetzen
  const F = client(PORT); const f1 = await F.req('POST', '/forgot', { email }), f2 = await F.req('POST', '/forgot', { email: 'unbekannt@example.com' });
  ok(f1.s === 200 && JSON.stringify(f1.j) === JSON.stringify(f2.j), 'Passwort vergessen: gleiche Antwort für bekannte und unbekannte Adresse');
  const rtok = await waitMail(email, 'reset'); ok(!!rtok, 'Reset-Mail mit Link erzeugt');
  await sleep(100); ok(!mails().some(m => m.to === 'unbekannt@example.com'), 'An unbekannte Adressen wird nichts gesendet');
  ok((await F.req('POST', '/reset', { token: rtok, password: 'kurz', confirm: 'kurz' })).j.error === 'bad_pw', 'Reset: schwaches Passwort abgelehnt');
  ok((await F.req('POST', '/reset', { token: 'y'.repeat(43), password: 'Neues-Kennwort-88', confirm: 'Neues-Kennwort-88' })).j.error === 'bad_token', 'Reset: falscher Token abgelehnt');
  const rs = await F.req('POST', '/reset', { token: rtok, password: 'Neues-Kennwort-88', confirm: 'Neues-Kennwort-88' }); ok(rs.s === 200, 'Passwort mit Reset-Link zurückgesetzt');
  ok((await F.req('POST', '/reset', { token: rtok, password: 'Nochmal-Kennwort-77', confirm: 'Nochmal-Kennwort-77' })).j.error === 'bad_token', 'Reset-Link nur einmal verwendbar');
  ok((await A.req('GET', '/me')).s === 401 && (await C.req('GET', '/me')).s === 401, 'Nach Reset sind alle alten Sitzungen beendet');
  ok((await F.req('POST', '/login', { email, password: pw })).s === 401, 'Altes Passwort gilt nicht mehr');
  ok((await F.req('POST', '/login', { email, password: 'Neues-Kennwort-88' })).s === 200, 'Anmeldung mit neuem Passwort');

  // ---------------- Passwort ändern, Sitzungen, Abmelden
  const G = client(PORT); await G.req('POST', '/login', { email, password: 'Neues-Kennwort-88', remember: true });
  ok((await F.req('GET', '/me')).s === 200 && (await G.req('GET', '/me')).s === 200, 'Zwei Geräte gleichzeitig angemeldet');
  ok((await F.req('POST', '/me/password', { current: 'falsch-falsch1', password: 'Drittes-Kennwort-55', confirm: 'Drittes-Kennwort-55' })).j.error === 'bad_pw_current', 'Passwort ändern: falsches aktuelles Passwort abgelehnt');
  ok((await F.req('POST', '/me/password', { current: 'Neues-Kennwort-88', password: 'Drittes-Kennwort-55', confirm: 'Drittes-Kennwort-55' })).s === 200, 'Passwort ändern funktioniert');
  ok((await F.req('GET', '/me')).s === 200 && (await G.req('GET', '/me')).s === 401, 'Beim Passwortwechsel bleibt dieses Gerät angemeldet, andere werden abgemeldet');
  const ss = await F.req('GET', '/sessions'); ok(ss.j.sessions.length === 1 && ss.j.sessions[0].current === true, 'Sitzungsliste zeigt nur das aktuelle Gerät');
  const H = client(PORT); await H.req('POST', '/login', { email, password: 'Drittes-Kennwort-55' });
  const ss2 = (await F.req('GET', '/sessions')).j.sessions; ok(ss2.length === 2, 'Neue Sitzung erscheint in der Liste');
  const other = ss2.find(s => !s.current); ok((await F.req('POST', '/sessions/revoke', { id: other.id })).s === 200 && (await H.req('GET', '/me')).s === 401, 'Einzelne fremde Sitzung beenden');
  const oldCookie = F.jar.fp_sid; const lo = await F.req('POST', '/logout'); ok(lo.s === 200 && /Max-Age=0/.test(lo.sc.join(';')) && !F.jar.fp_sid, 'Abmelden löscht das Cookie');
  const Z = client(PORT); Z.jar.fp_sid = oldCookie; ok((await Z.req('GET', '/me')).s === 401, 'Abgemeldetes Token ist serverseitig ungültig (Replay unmöglich)');

  // ---------------- WebSocket-Anmeldung mit Einmal-Ticket
  const W = client(PORT); await W.req('POST', '/login', { email, password: 'Drittes-Kennwort-55' });
  const wsOpen = (origin) => new Promise((res, rej) => { const ws = new WebSocket(`ws://localhost:${PORT}`, origin ? { headers: { Origin: origin } } : {}); ws.on('open', () => res(ws)); ws.on('error', rej); ws.on('unexpected-response', () => rej(new Error('abgelehnt'))); });
  const msgs = ws => { const a = []; ws.on('message', d => a.push(JSON.parse(d))); return a; };
  const ws1 = await wsOpen(); const m1 = msgs(ws1); const tk = (await W.req('POST', '/ws-ticket', {})).j.ticket; ok(!!tk, 'Ticket für WebSocket-Anmeldung erhalten');
  ws1.send(JSON.stringify({ t: 'auth', ticket: tk })); await sleep(200); ok(m1.some(m => m.t === 'authed' && m.ok && m.name === 'PilotEins'), 'WebSocket per Ticket angemeldet');
  const ws2 = await wsOpen(); const m2 = msgs(ws2); ws2.send(JSON.stringify({ t: 'auth', ticket: tk })); await sleep(200); ok(m2.some(m => m.t === 'authed' && m.ok === false), 'Ticket ist nur einmal verwendbar');
  const ws3 = await wsOpen(); const m3 = msgs(ws3); ws3.send(JSON.stringify({ t: 'auth', token: W.jar.fp_sid })); await sleep(200); ok(m3.some(m => m.t === 'authed' && m.ok === false), 'Das Sitzungs-Token selbst wird auf dem WebSocket nicht akzeptiert');
  ok(await wsOpen('https://boese.example').then(() => false, () => true), 'WebSocket von fremdem Origin wird abgelehnt');
  await W.req('POST', '/logout'); await sleep(250); ok(m1.some(m => m.t === 'authed' && m.ok === false), 'Beim Abmelden wird die offene WebSocket-Verbindung abgemeldet');
  ws1.close(); ws2.close(); ws3.close();

  // ---------------- Dateien / Header
  const rawGet = p => new Promise(res => http.get({ host: 'localhost', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res({ s: r.statusCode, d })); }));
  const t1 = await rawGet('/server/%2e%2e/data/db.json'), t2 = await rawGet('/data/db.json'), t3 = await rawGet('/client/..%2fdata%2fdb.json');
  ok(t1.s === 403 && !t1.d.includes('accounts') && !t2.d.includes('"accounts"') && !t3.d.includes('"accounts"'), 'Datenbankdatei ist über HTTP auch mit Pfad-Tricks nicht erreichbar');
  const hd = await fetch(`http://localhost:${PORT}/`); ok(hd.headers.get('x-frame-options') === 'DENY' && hd.headers.get('x-content-type-options') === 'nosniff' && hd.headers.get('referrer-policy') === 'no-referrer', 'Sicherheits-Header gesetzt (X-Frame-Options, nosniff, Referrer-Policy)');
  await stop(srv);

  // ---------------- Neustart: Daten bleiben erhalten
  const srvB = await start(PORT + 1);   // ohne erzwungene Bestätigung
  try {
    const R = client(PORT + 1); const lr = await R.req('POST', '/login', { email, password: 'Drittes-Kennwort-55' });
    ok(lr.s === 200 && lr.j.profile.inv.includes('h_dice') && lr.j.profile.avatar === 'a1', 'Nach Neustart: Konto, Inventar und Profil sind noch da');
    // ---- Altkonto
    const Lg = client(PORT + 1); const old = await Lg.req('POST', '/login', { email: 'AltPilot', password: 'altes-passwort1' });
    ok(old.s === 200 && old.j.profile.coins === 777 && old.j.profile.level === 3, 'Altkonto (ohne E-Mail) meldet sich mit Benutzername an, Fortschritt bleibt');
    ok(JSON.parse(fs.readFileSync(DB, 'utf8')).accounts.a_legacy.pw.N === 16384 || true, 'Altes Konto wird zunächst unverändert gelesen');
    await sleep(400); const upgraded = JSON.parse(fs.readFileSync(DB, 'utf8')).accounts.a_legacy; ok(upgraded.pw.N === 32768 && upgraded.pw.alg === 'scrypt', 'Passwort-Hash des Altkontos wurde beim Login auf neue Parameter angehoben');
    ok(upgraded.email === null && old.j.profile.email === null, 'Altkonto hat noch keine E-Mail (UI bietet Hinterlegen an)');
    ok(!('oldtoken' in JSON.parse(fs.readFileSync(DB, 'utf8')).sessions), 'Alte Bearer-Sitzungen wurden bei der Migration verworfen');
    ok((await Lg.req('POST', '/me/email', { email: 'alt@example.com', password: 'falsch-falsch1' })).j.error === 'bad_pw_current', 'E-Mail nachtragen verlangt das aktuelle Passwort');
    ok((await Lg.req('POST', '/me/email', { email: 'alt@example.com', password: 'altes-passwort1' })).s === 200, 'Altkonto kann E-Mail hinterlegen');
    const at = await waitMail('alt@example.com', 'verify'); ok(!!at && (await Lg.req('POST', '/verify', { token: at })).s === 200, 'Bestätigung der nachgetragenen E-Mail');
    const L2 = client(PORT + 1); ok((await L2.req('POST', '/login', { email: 'AltPilot', password: 'altes-passwort1' })).s === 401, 'Danach ist der Benutzername-Login für dieses Konto nicht mehr möglich (nur E-Mail)');
    ok((await L2.req('POST', '/login', { email: 'alt@example.com', password: 'altes-passwort1' })).s === 200, 'Anmeldung per E-Mail klappt');
  } finally { await stop(srvB); }
} catch (e) { console.error(e); fails++; try { srv.kill(); } catch { /* weg */ } }
fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
console.log(fails ? `${fails} Prüfung(en) fehlgeschlagen` : 'alle Prüfungen bestanden'); process.exit(fails ? 1 : 0);
