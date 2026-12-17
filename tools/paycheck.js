// Prüft den kompletten Premium-Kauf gegen einen Stripe-SIMULATOR (kein echtes Geld, keine echten Schlüssel nötig):
// Checkout-Sitzung → Zahlung → serverseitige Prüfung (Rückkehr + Webhook) → Freischaltung → dauerhaft gespeichert (auch nach Neustart).
// Aufruf: node tools/paycheck.js
import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0; const ok = (c, m) => { console.log((c ? ' ok   ' : ' FAIL ') + m); if (!c) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const KEY = 'sk_test_' + 'x'.repeat(24), WHSEC = 'whsec_' + 'y'.repeat(24);

// ---------------------------------------------------------------- Stripe-Simulator
const sessions = new Map(); let sessionCalls = 0, lastBody = null, lastHeaders = null, badKey = 0;
const fake = http.createServer((req, res) => {
  let b = ''; req.on('data', d => b += d); req.on('end', () => {
    const send = (s, j) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(j)); };
    if (req.headers.authorization !== 'Bearer ' + KEY) { badKey++; return send(401, { error: { type: 'invalid_request_error', message: 'Invalid API Key' } }); }
    if (req.method === 'POST' && req.url === '/v1/checkout/sessions') {
      sessionCalls++; lastBody = new URLSearchParams(b); lastHeaders = req.headers; const idem = req.headers['idempotency-key'];
      for (const s of sessions.values()) if (s.idem === idem) return send(200, s.obj);
      const id = 'cs_test_' + crypto.randomBytes(12).toString('hex');
      const obj = { id, object: 'checkout.session', mode: 'payment', url: `http://127.0.0.1:${fake.address().port}/pay/${id}`, payment_status: 'unpaid', amount_total: +lastBody.get('line_items[0][price_data][unit_amount]'), currency: lastBody.get('line_items[0][price_data][currency]'), metadata: { acct: lastBody.get('metadata[acct]'), product: lastBody.get('metadata[product]') }, client_reference_id: lastBody.get('client_reference_id') };
      sessions.set(id, { obj, idem }); return send(200, obj);
    }
    const m = /^\/v1\/checkout\/sessions\/(cs_[A-Za-z0-9_]+)$/.exec(req.url);
    if (req.method === 'GET' && m) { const s = sessions.get(m[1]); return s ? send(200, s.obj) : send(404, { error: { type: 'invalid_request_error', message: 'No such checkout.session' } }); }
    send(404, { error: { message: 'unbekannt' } });
  });
});
await new Promise(r => fake.listen(0, '127.0.0.1', r));
const pay = id => { sessions.get(id).obj.payment_status = 'paid'; };

// ---------------------------------------------------------------- Spielserver
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stryke-pay-')); const DB = path.join(tmp, 'db.json'); const PORT = 3700 + Math.floor(Math.random() * 200);
const B = `http://localhost:${PORT}`; let srv = null;
const start = async (extra = {}) => {
  srv = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), FP_DB: DB, FP_TRUST_PROXY: '1', STRIPE_SECRET_KEY: KEY, STRIPE_WEBHOOK_SECRET: WHSEC, PUBLIC_URL: B, STRIPE_API_BASE: `http://127.0.0.1:${fake.address().port}/v1`, ...extra }, stdio: ['ignore', 'pipe', 'pipe'] });
  srv.out = ''; srv.stdout.on('data', d => srv.out += d); srv.stderr.on('data', d => srv.out += d);
  for (let i = 0; i < 80; i++) { try { const r = await fetch(B + '/api/status'); if (r.ok) return; } catch { /* startet */ } await sleep(100); }
  throw new Error('Server startet nicht: ' + srv.out);
};
const stop = async () => { if (srv) { srv.kill(); await sleep(300); srv = null; } };
const jar = { c: '' };
async function http_(method, p, body, headers = { 'X-FP': '1' }, j = jar) {
  const r = await fetch(B + p, { method, headers: { 'Content-Type': 'application/json', ...(j.c ? { Cookie: j.c } : {}), ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const kv = c.split(';')[0]; if (/^fp_sid=/.test(kv)) j.c = kv; }
  let t = await r.text(); let json = null; try { json = JSON.parse(t); } catch { /* kein JSON */ } return { s: r.status, j: json, t };
}
const sign = (raw, secret = WHSEC, t = Math.floor(Date.now() / 1000)) => `t=${t},v1=${crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`;
const hook = (ev, secret, t) => { const raw = JSON.stringify(ev); return http_('POST', '/api/pay/webhook', raw, { 'Stripe-Signature': sign(raw, secret, t) }, { c: '' }); };
const evOf = (obj, type = 'checkout.session.completed') => ({ id: 'evt_' + crypto.randomBytes(6).toString('hex'), object: 'event', type, data: { object: obj } });

try {
  // ---- 0) Ohne Stripe-Schlüssel: gesperrt und ehrlich
  await start({ STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '' });
  const st0 = (await http_('GET', '/api/status')).j; ok(st0.pay === false, 'Ohne STRIPE_SECRET_KEY meldet /api/status pay=false');
  ok(/Premium-Kauf AUS/.test(srv.out), 'Startmeldung nennt den Grund („Premium-Kauf AUS: STRIPE_SECRET_KEY fehlt“)');
  await http_('POST', '/api/register', { name: 'PayTest', email: 'pay@example.com', password: 'Sturm-Adler-47!', confirm: 'Sturm-Adler-47!' });
  await http_('POST', '/api/login', { email: 'pay@example.com', password: 'Sturm-Adler-47!', remember: true });
  let r = await http_('POST', '/api/pay/checkout', {}); ok(r.s === 503 && r.j.error === 'pay_off', 'Ohne Schlüssel: Checkout liefert 503 und schaltet nichts frei');
  ok((await http_('GET', '/api/me')).j.bp.premium === false, 'Premium bleibt aus');
  await stop();

  // ---- 1) Mit Schlüsseln
  await start();
  const st1 = (await http_('GET', '/api/status')).j; ok(st1.pay === true && st1.payMode === 'test' && st1.webhook === true, `Status: Zahlung aktiv, Testmodus, Webhook-Secret gesetzt`);
  ok(/Stripe aktiv \(Testmodus/.test(srv.out) && !srv.out.includes(KEY) && !srv.out.includes(WHSEC), 'Startmeldung zeigt den Modus, aber nie die Schlüssel');
  await http_('POST', '/api/login', { email: 'pay@example.com', password: 'Sturm-Adler-47!', remember: true });
  const me0 = (await http_('GET', '/api/me')).j; ok(me0.bp.premium === false, 'Konto startet ohne Premium'); const acct = me0.id;
  ok((await http_('POST', '/api/pay/checkout', {}, undefined, { c: '' })).s === 401, 'Checkout ohne Anmeldung: 401');
  ok((await http_('POST', '/api/pay/checkout', {}, {})).s === 403, 'Checkout ohne CSRF-Kopfzeile: 403');

  r = await http_('POST', '/api/pay/checkout', {}); ok(r.s === 200 && /^http:\/\/127\.0\.0\.1:\d+\/pay\/cs_test_/.test(r.j.url), 'Checkout liefert die Adresse der Stripe-Zahlungsseite');
  const sid = r.j.id; void sid;
  ok(lastBody.get('mode') === 'payment' && lastBody.get('line_items[0][price_data][unit_amount]') === '300' && lastBody.get('line_items[0][price_data][currency]') === 'eur', 'An Stripe gesendet: einmalige Zahlung (mode=payment), 300 Cent, EUR');
  ok(lastBody.get('success_url') === `${B}/play?pay=success&session_id={CHECKOUT_SESSION_ID}` && lastBody.get('cancel_url') === `${B}/play?pay=cancel`, 'Rückkehr-Adressen führen zurück ins Spiel (/play), nicht auf die Startseite');
  ok(lastBody.get('metadata[acct]') === acct && lastBody.get('client_reference_id') === acct, 'Sitzung ist dem Konto zugeordnet (metadata/client_reference_id)');
  ok(lastHeaders.authorization === 'Bearer ' + KEY && !!lastHeaders['idempotency-key'], 'Server-seitiger Aufruf mit Secret Key und Idempotency-Key (Schlüssel kommt nie vom Client)');
  const r2 = await http_('POST', '/api/pay/checkout', {}); ok(r2.j.id === r.j.id && sessions.size === 1, 'Mehrfaches Klicken erzeugt keine neuen Sitzungen (Idempotenz)');
  const cid = r.j.id;

  // ---- 2) Keine Freischaltung ohne Zahlung
  r = await http_('POST', '/api/pay/confirm', { session: cid }); ok(r.s === 402 && r.j.error === 'unpaid', 'Rückkehr ohne Zahlung: 402, nicht freigeschaltet');
  ok((await http_('GET', '/api/me')).j.bp.premium === false, 'Premium weiter aus (Sitzung unbezahlt)');
  ok((await http_('POST', '/api/pay/confirm', { session: 'cs_test_gibtesnicht1234' })).s === 404, 'Erfundene Sitzungs-ID: abgelehnt');
  ok((await http_('POST', '/api/pay/confirm', { session: 'x; DROP' })).s === 400, 'Ungültiges Sitzungsformat: 400');
  const fakeEv = evOf({ ...sessions.get(cid).obj, payment_status: 'paid' });
  ok((await hook(fakeEv, 'whsec_falsch_falsch_falsch')).s === 400, 'Webhook mit falscher Signatur: 400');
  ok((await hook(fakeEv, WHSEC, Math.floor(Date.now() / 1000) - 4000)).s === 400, 'Webhook mit alter Signatur (Replay): 400');
  { const raw = JSON.stringify(fakeEv); const rr = await http_('POST', '/api/pay/webhook', raw + ' ', { 'Stripe-Signature': sign(raw) }, { c: '' }); ok(rr.s === 400, 'Webhook mit verändertem Inhalt: 400'); }
  ok((await http_('GET', '/api/me')).j.bp.premium === false, 'Gefälschte Webhooks schalten nichts frei');
  ok((await hook(evOf({ ...sessions.get(cid).obj, payment_status: 'unpaid' }), WHSEC)).j.ignored === 'unpaid', 'Webhook „unbezahlt“ wird ignoriert');
  ok((await http_('GET', '/api/me')).j.bp.premium === false, 'Premium weiter aus nach Webhook ohne Zahlung');
  const wrong = { ...sessions.get(cid).obj, payment_status: 'paid', amount_total: 1 }; ok((await hook(evOf(wrong), WHSEC)).s === 400, 'Falscher Betrag (0,01 €) schaltet nicht frei');
  const wrongProd = { ...sessions.get(cid).obj, payment_status: 'paid', metadata: { acct, product: 'shop:irgendwas' } }; ok((await hook(evOf(wrongProd), WHSEC)).s === 400, 'Falsches Produkt schaltet nicht frei');
  ok((await http_('GET', '/api/me')).j.bp.premium === false, 'Premium weiter aus nach allen Manipulationsversuchen');

  // ---- 3) Echte Zahlung → Rückkehr-Seite
  pay(cid);
  r = await http_('POST', '/api/pay/confirm', { session: cid }); ok(r.s === 200 && r.j.profile.bp.premium === true, 'Nach bestätigter Zahlung schaltet die Rückkehr-Seite den Pass frei');
  r = await http_('POST', '/api/pay/confirm', { session: cid }); ok(r.s === 200 && r.j.profile.bp.premium === true, 'Wiederholte Bestätigung ist harmlos (idempotent)');
  ok((await hook(evOf(sessions.get(cid).obj), WHSEC)).s === 200, 'Danach eintreffender Webhook: kein Fehler, keine Doppelbuchung');
  ok((await http_('POST', '/api/pay/checkout', {})).s === 409, 'Zweiter Kauf wird verhindert (409 „bereits freigeschaltet“)');
  // fremdes Konto kann die Sitzung nicht für sich verwenden
  const j2 = { c: '' }; await http_('POST', '/api/register', { name: 'Fremder', email: 'other@example.com', password: 'Sturm-Adler-47!', confirm: 'Sturm-Adler-47!' }, undefined, j2); await http_('POST', '/api/login', { email: 'other@example.com', password: 'Sturm-Adler-47!' }, undefined, j2);
  const rf = await http_('POST', '/api/pay/confirm', { session: cid }, undefined, j2); ok(rf.s === 403 && (await http_('GET', '/api/me', undefined, undefined, j2)).j.bp.premium === false, 'Ein anderes Konto kann die bezahlte Sitzung nicht für sich nutzen (403)');
  const prem = (await http_('GET', '/api/me')).j; ok(prem.bp.premium === true, 'Profil zeigt Premium aktiv');
  const claim = await http_('POST', '/api/bp/claim', { track: 'prem', tier: 1 }); ok(claim.s === 400 || claim.s === 200, `Premium-Spur ist jetzt nutzbar (Antwort ${claim.s}: ${claim.j && claim.j.error || 'abgeholt'})`);

  // ---- 4) Dauerhaft gespeichert
  await stop(); await start();
  await http_('POST', '/api/login', { email: 'pay@example.com', password: 'Sturm-Adler-47!' });
  ok((await http_('GET', '/api/me')).j.bp.premium === true, 'Nach Server-Neustart ist Premium weiterhin freigeschaltet (dauerhaft in der Datenbank)');
  const dbj = JSON.parse(fs.readFileSync(DB, 'utf8')); const pays = Object.entries(dbj.payments || {});
  ok(pays.length === 1 && pays[0][0] === cid && pays[0][1].cents === 300 && pays[0][1].acct === acct, 'Zahlung ist genau einmal verbucht (Sitzung, Konto, 300 Cent)');
  ok(!fs.readFileSync(DB, 'utf8').includes(KEY), 'Der Stripe-Schlüssel steht nicht in der Datenbank');

  // ---- 5) Zahlung nur per Webhook (Browser nie zurückgekehrt)
  const j3 = { c: '' }; await http_('POST', '/api/register', { name: 'NurHook', email: 'hook@example.com', password: 'Sturm-Adler-47!', confirm: 'Sturm-Adler-47!' }, undefined, j3); await http_('POST', '/api/login', { email: 'hook@example.com', password: 'Sturm-Adler-47!' }, undefined, j3);
  const c3 = (await http_('POST', '/api/pay/checkout', {}, undefined, j3)).j; pay(c3.id);
  ok((await hook(evOf(sessions.get(c3.id).obj), WHSEC)).s === 200, 'Webhook mit gültiger Signatur und bezahlter Sitzung wird angenommen');
  ok((await http_('GET', '/api/me', undefined, undefined, j3)).j.bp.premium === true, 'Premium ist auch ohne Rückkehr in den Browser automatisch freigeschaltet (Webhook)');

  // ---- 6) Fehlkonfiguration / Stripe-Ausfall
  await stop(); await start({ STRIPE_SECRET_KEY: 'sk_test_' + 'z'.repeat(24) });
  await http_('POST', '/api/login', { email: 'other@example.com', password: 'Sturm-Adler-47!' });
  r = await http_('POST', '/api/pay/checkout', {}); ok(r.s === 502 && !r.t.includes('sk_test'), 'Ungültiger Schlüssel: 502 mit verständlicher Meldung, ohne Schlüssel im Text'); ok(/STRIPE_SECRET_KEY ungültig/.test(srv.out), 'Serverlog nennt die Ursache (Schlüssel ungültig)');
  await stop(); await start({ STRIPE_SECRET_KEY: 'sk_live_' + 'k'.repeat(24), PUBLIC_URL: '' });
  await http_('POST', '/api/login', { email: 'other@example.com', password: 'Sturm-Adler-47!' });
  r = await http_('POST', '/api/pay/checkout', {}); ok(r.s === 503 && r.j.error === 'pay_cfg', 'Live-Schlüssel ohne PUBLIC_URL (https): Checkout wird verweigert statt falsch umzuleiten');
  ok(/LIVE/.test(srv.out) && /PUBLIC_URL fehlt/.test(srv.out), 'Startmeldung warnt vor fehlender PUBLIC_URL im Live-Modus');
  // Legacy-Rückkehr-Adresse
  const lg = await fetch(B + '/?pay=success&session_id=cs_test_abc12345', { redirect: 'manual' }); ok(lg.status === 200 && /id="gl"/.test(await lg.text()), 'Alte Rückkehr-Adresse /?pay=… führt ins Spiel (nicht auf die Startseite)');
  const pg = await fetch(B + '/play?pay=success&session_id=cs_test_abc12345'); ok(pg.status === 200 && /id="gl"/.test(await pg.text()), '/play?pay=… liefert das Spiel');

  // ---- 7) Konfiguration über die Datei .env (auch beim Starter „npm run play“)
  await stop();
  const envFile = path.join(tmp, 'test.env'), P2 = PORT + 1;
  fs.writeFileSync(envFile, `# Testkonfiguration\nPORT=${P2}\nSTRIPE_SECRET_KEY=${KEY}\nSTRIPE_WEBHOOK_SECRET="${WHSEC}"  # Kommentar\nPUBLIC_URL=http://localhost:${P2}\nSTRIPE_API_BASE=http://127.0.0.1:${fake.address().port}/v1\n`);
  const env2 = { ...process.env, STRYKE_ENV_FILE: envFile, FP_DB: DB, FP_NO_OPEN: '1', FP_TRUST_PROXY: '1' }; for (const k of ['PORT', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'PUBLIC_URL', 'STRIPE_API_BASE']) delete env2[k];
  const play = spawn(process.execPath, ['scripts/play.mjs'], { cwd: ROOT, env: env2, stdio: ['ignore', 'pipe', 'pipe'] }); let pout = ''; play.stdout.on('data', d => pout += d); play.stderr.on('data', d => pout += d);
  let up = false; for (let i = 0; i < 100 && !up; i++) { try { up = (await fetch(`http://localhost:${P2}/api/status`)).ok; } catch { await sleep(150); } }
  await sleep(1200);   // der Starter meldet „Bereit“ erst nach seiner nächsten Abfrage
  ok(up && /Bereit: http:\/\/localhost:\d+/.test(pout), 'npm run play liest PORT aus .env und startet den Server dort');
  const st7 = up ? (await (await fetch(`http://localhost:${P2}/api/status`)).json()) : {}; ok(st7.pay === true && st7.payMode === 'test' && st7.webhook === true, '.env liefert Stripe-Schlüssel und Webhook-Secret (Zahlung aktiv, Testmodus)');
  ok(!pout.includes(KEY) && !pout.includes(WHSEC), 'Die Startausgabe des Starters enthält nie Schlüsselwerte');
  play.kill('SIGTERM'); await sleep(800);
  const direct = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: env2, stdio: ['ignore', 'pipe', 'pipe'] }); let dout = ''; direct.stdout.on('data', d => dout += d); direct.stderr.on('data', d => dout += d);
  for (let i = 0; i < 60 && !/Stripe aktiv/.test(dout); i++) await sleep(150);
  ok(/\.env gelesen: .*STRIPE_SECRET_KEY/.test(dout) && /Stripe aktiv \(Testmodus/.test(dout) && !dout.includes(KEY) && !dout.includes(WHSEC), 'npm start: Startmeldung nennt die aus .env gelesenen Namen und den Stripe-Modus, nie die Werte');
  direct.kill('SIGTERM'); await sleep(500);
} finally { await stop(); fake.close(); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* egal */ } }
console.log(fails ? `\n${fails} Prüfung(en) fehlgeschlagen` : '\nalle Prüfungen bestanden'); process.exit(fails ? 1 : 0);
