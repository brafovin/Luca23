// Browser-Test des Premium-Kaufs im Spiel gegen den Stripe-Simulator: Button → Zahlungsseite → Rückkehr → Freischaltung.
// Aufruf: node tools/payui.mjs   (benötigt Playwright)
import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const { chromium } = createRequire(ROOT + '/')('playwright');
let fails = 0; const ok = (c, m) => { console.log((c ? ' ok   ' : ' FAIL ') + m); if (!c) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms)); const KEY = 'sk_test_' + 'x'.repeat(24);
const sessions = new Map();
const fake = http.createServer((req, res) => {
  let b = ''; req.on('data', d => b += d); req.on('end', () => {
    const send = (s, j) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(j)); };
    const u = new URL(req.url, 'http://x');
    if (u.pathname.startsWith('/v1/')) {
      if (req.headers.authorization !== 'Bearer ' + KEY) return send(401, { error: { type: 'x', message: 'Invalid API Key' } });
      if (req.method === 'POST' && u.pathname === '/v1/checkout/sessions') { const p = new URLSearchParams(b), id = 'cs_test_' + crypto.randomBytes(12).toString('hex'); const o = { id, object: 'checkout.session', mode: 'payment', url: `http://127.0.0.1:${fake.address().port}/pay/${id}`, payment_status: 'unpaid', amount_total: +p.get('line_items[0][price_data][unit_amount]'), currency: p.get('line_items[0][price_data][currency]'), metadata: { acct: p.get('metadata[acct]'), product: p.get('metadata[product]') }, success: p.get('success_url'), cancel: p.get('cancel_url') }; sessions.set(id, o); return send(200, o); }
      const m = /^\/v1\/checkout\/sessions\/(cs_\w+)$/.exec(u.pathname); if (m && sessions.has(m[1])) { const { success, cancel, ...o } = sessions.get(m[1]); return send(200, o); }
      return send(404, { error: { message: 'nicht gefunden' } });
    }
    const m = /^\/pay\/(cs_\w+)(\/(complete|cancel))?$/.exec(u.pathname); const s = m && sessions.get(m[1]);
    if (!s) { res.writeHead(404); return res.end('?'); }
    if (m[3] === 'complete') { s.payment_status = 'paid'; res.writeHead(302, { Location: s.success.replace('{CHECKOUT_SESSION_ID}', s.id) }); return res.end(); }
    if (m[3] === 'cancel') { res.writeHead(302, { Location: s.cancel }); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(`<h1>Stripe-Simulator</h1><p>${s.amount_total / 100} ${s.currency}</p><a id="pay" href="/pay/${s.id}/complete">Bezahlen</a> <a id="cancel" href="/pay/${s.id}/cancel">Zurück</a>`);
  });
});
await new Promise(r => fake.listen(0, '127.0.0.1', r));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stryke-payui-')), PORT = 3900 + Math.floor(Math.random() * 90), B = `http://localhost:${PORT}`; let srv;
const start = async extra => { srv = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), FP_DB: path.join(tmp, 'db.json'), FP_TRUST_PROXY: '1', STRIPE_SECRET_KEY: KEY, STRIPE_WEBHOOK_SECRET: 'whsec_' + 'y'.repeat(24), PUBLIC_URL: B, STRIPE_API_BASE: `http://127.0.0.1:${fake.address().port}/v1`, ...extra }, stdio: 'ignore' }); for (let i = 0; i < 80; i++) { try { if ((await fetch(B + '/api/status')).ok) return; } catch { /* startet */ } await sleep(100); } };
const stop = async () => { if (srv) { srv.kill(); await sleep(300); srv = null; } };
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--enable-webgl'] });
const errs = []; const mk = async () => {
  const p = await (await b.newContext({ viewport: { width: 1100, height: 700 } })).newPage(); p.on('pageerror', e => errs.push(e.message));
  // Meldungen (Toasts) verschwinden nach ein paar Sekunden – der Test merkt sich alle, die jemals erschienen sind
  await p.addInitScript(() => { window.__toasts = []; new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.classList && n.classList.contains('toast')) window.__toasts.push(n.textContent); }).observe(document, { childList: true, subtree: true }); });
  return p; };
const toast = (p, re, ms = 30000) => p.waitForFunction(r => window.__toasts.some(t => new RegExp(r).test(t)), re.source, { timeout: ms });
const reg = async (p, n) => { await p.goto(B + '/play'); await p.waitForSelector('.authcard', { timeout: 60000 }); await p.evaluate(async n => { await fetch('/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-FP': '1' }, body: JSON.stringify({ name: n, email: n + '@example.com', password: 'Sturm-Adler-47!', confirm: 'Sturm-Adler-47!' }) }); }, n); await login(p, n); };
const login = async (p, n) => { await p.fill('#lm', n + '@example.com'); await p.fill('#lp', 'Sturm-Adler-47!'); await p.click('#lgo'); await p.waitForSelector('.home', { timeout: 60000 }); };
const premium = p => p.evaluate(async () => (await (await fetch('/api/me')).json()).bp.premium);
const toBp = async p => { await p.evaluate(() => [...document.querySelectorAll('.nav')].find(x => /BATTLE/i.test(x.textContent)).click()); await p.waitForSelector('#prem, .premon', { timeout: 15000 }); };
try {
  await start({});
  // ---- Kauf bis zum Ende
  let p = await mk(); await reg(p, 'PayUiA'); await toBp(p);
  ok(await p.textContent('#prem').then(t => /3,00/.test(t)), 'Battle-Pass-Seite zeigt „Premium freischalten · 3,00 €“');
  await p.click('#prem'); await p.waitForSelector('#go');
  const txt = await p.textContent('.mcard'); ok(/3,00/.test(txt) && /Testmodus/.test(txt) && /Stripe/.test(txt), 'Kaufdialog: Preis 3,00 €, Hinweis auf Stripe und Testmodus');
  await p.click('#go'); await p.waitForURL(/127\.0\.0\.1:\d+\/pay\/cs_test_/, { timeout: 30000 }); ok(true, 'Klick auf „Weiter zur Zahlung“ öffnet die Stripe-Zahlungsseite');
  ok(/3 eur/i.test(await p.textContent('p')), 'Zahlungsseite zeigt 3 EUR (vom Server so angefordert)');
  await p.click('#pay'); await p.waitForURL(`${B}/play**`, { timeout: 30000 }); await p.waitForSelector('.home', { timeout: 60000 });
  await toast(p, /freigeschaltet/, 30000); ok(true, 'Nach der Zahlung: Meldung „Premium Battle Pass freigeschaltet!“');
  ok(await premium(p), 'Server bestätigt: Premium ist freigeschaltet'); await p.waitForSelector('.premon', { timeout: 10000 }); ok(true, 'Battle Pass zeigt „PREMIUM AKTIV ✓“');
  ok(!/pay=/.test(p.url()), 'Zahlungs-Parameter sind aus der Adresszeile entfernt');
  await p.reload(); await p.waitForSelector('.home', { timeout: 60000 }); await toBp(p); ok(await p.evaluate(() => !!document.querySelector('.premon')), 'Nach Neuladen weiterhin Premium aktiv');
  await p.context().close();   // (Software-Rendering: offene Fenster bremsen die folgenden Tests)
  // ---- Abbruch
  p = await mk(); await reg(p, 'PayUiB'); await toBp(p); await p.click('#prem'); await p.click('#go'); await p.waitForURL(/\/pay\/cs_test_/, { timeout: 30000 }); await p.click('#cancel'); await p.waitForSelector('.home', { timeout: 60000 });
  await toast(p, /abgebrochen/, 20000); ok(true, 'Abbruch: „Zahlung abgebrochen – es wurde nichts berechnet.“');
  ok(!(await premium(p)), 'Nach Abbruch ist nichts freigeschaltet'); await p.context().close();
  // ---- Rückkehr ohne Anmeldung (Sitzung abgelaufen): wird nach dem Login verarbeitet
  const pc = await mk(); await reg(pc, 'PayUiC'); await toBp(pc); await pc.click('#prem'); await pc.click('#go'); await pc.waitForURL(/\/pay\/cs_test_/, { timeout: 30000 });
  const surl = pc.url(); const sid = surl.split('/pay/')[1]; await fetch(`http://127.0.0.1:${fake.address().port}/pay/${sid}/complete`, { redirect: 'manual' }); await pc.context().close();   // bezahlt, aber der Browser kehrt abgemeldet zurück
  const pd = await mk(); await pd.goto(`${B}/play?pay=success&session_id=${sid}`); await pd.waitForSelector('.authcard', { timeout: 60000 }); await login(pd, 'PayUiC');
  await toast(pd, /freigeschaltet/, 30000); ok(await premium(pd), 'Rückkehr vor der Anmeldung: nach dem Login wird die Zahlung automatisch verarbeitet und Premium freigeschaltet'); await pd.context().close();
  // ---- Fremde Sitzung
  const pe = await mk(); await reg(pe, 'PayUiD'); await pe.goto(`${B}/play?pay=success&session_id=${sid}`); await pe.waitForSelector('.home', { timeout: 60000 });
  await toast(pe, /anderen Konto|gehört/, 30000); ok(!(await premium(pe)), 'Fremde bezahlte Sitzung schaltet ein anderes Konto nicht frei (Meldung wird angezeigt)'); await pe.context().close();
  await stop();
  // ---- Ohne Stripe-Konfiguration
  await start({ STRIPE_SECRET_KEY: '' }); p = await mk(); await reg(p, 'PayUiE');
  await toBp(p); await p.click('#prem'); await p.waitForSelector('.mcard'); const t2 = await p.textContent('.mcard');
  ok(/noch nicht eingerichtet/.test(t2) && !(await p.$('#go')), 'Ohne Stripe-Schlüssel: ehrliche Meldung statt Kaufbutton (keine Täuschung)');
  ok(errs.length === 0, 'Keine Seitenfehler' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
} finally { await stop(); fake.close(); await b.close(); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* egal */ } }
console.log(fails ? `\n${fails} Prüfung(en) fehlgeschlagen` : '\nalle Prüfungen bestanden'); process.exit(fails ? 1 : 0);
