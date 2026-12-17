// STRYKE – HTTP-API (/api/*): Konto, Anmeldung, Shop, Packs, Battle Pass, Zahlung
import * as eco from './economy.js';
import * as auth from './auth.js';
import { mailConfigured } from './mail.js';
import { createCheckout, confirmSession, handleWebhook, payConfigured, webhookConfigured, payStatus } from './pay.js';

const { EcoError } = eco;
const TRUST_PROXY = process.env.FP_TRUST_PROXY === '1';

// ---------------------------------------------------------------- Ratenbegrenzung pro IP und Bucket (gleitendes Fenster)
const hits = new Map();
function limited(ip, bucket, max, windowMs) {
  const k = bucket + '|' + ip, t = Date.now(); const h = (hits.get(k) || []).filter(x => t - x < windowMs); h.push(t); hits.set(k, h); return h.length > max;
}
setInterval(() => { const t = Date.now(); for (const [k, h] of hits) if (!h.length || t - h[h.length - 1] > 3600e3) hits.delete(k); }, 5 * 60e3).unref();
function guard(ip, bucket, max, windowMs, msg = 'Zu viele Anfragen. Bitte warte kurz.') { if (limited(ip, bucket, max, windowMs)) throw new EcoError('rate', msg, 429); }

// Die echte Client-IP: nur hinter einem vertrauenswürdigen Proxy (FP_TRUST_PROXY=1) aus X-Forwarded-For, sonst aus der Verbindung (nicht fälschbar)
let warnedProxy = false;
function clientIp(req) {
  if (!TRUST_PROXY && !warnedProxy && req.headers['x-forwarded-for']) { warnedProxy = true; console.warn('[api] X-Forwarded-For erkannt, aber FP_TRUST_PROXY=1 ist nicht gesetzt: Alle Nutzer teilen sich dann die Proxy-IP und die IP-Limits (Login, Registrierung) greifen für alle gemeinsam. Hinter einem Reverse-Proxy bitte FP_TRUST_PROXY=1 setzen.'); }
  if (TRUST_PROXY) { const x = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean); if (x.length) return x[x.length - 1]; }
  return req.socket.remoteAddress || '';
}
const isSecure = req => !!req.socket.encrypted || process.env.FP_COOKIE_SECURE === '1' || (TRUST_PROXY && req.headers['x-forwarded-proto'] === 'https');

// ---------------------------------------------------------------- Antworten / Cookies / CSRF
function send(res, status, obj) {
  const b = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' }); res.end(b);
}
function setSessionCookie(res, req, token, remember) {
  const sec = isSecure(req), p = [`${sec ? auth.COOKIE_SECURE : auth.COOKIE}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Strict'];
  if (sec) p.push('Secure'); if (remember) p.push(`Max-Age=${auth.CFG.sessRemember / 1000}`); res.setHeader('Set-Cookie', p.join('; '));
}
function clearSessionCookie(res, req) {
  const sec = isSecure(req); res.setHeader('Set-Cookie', [auth.COOKIE, ...(sec ? [auth.COOKIE_SECURE] : [])].map(n => `${n}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${n === auth.COOKIE_SECURE ? '; Secure' : ''}`));
}
// CSRF: Schreibende Anfragen brauchen den eigenen Header (Cross-Site-Formulare können ihn nicht setzen) und – falls vorhanden – einen passenden Origin
function csrf(req) {
  if (req.headers['x-fp'] !== '1') throw new EcoError('csrf', 'Ungültige Anfrage.', 403);
  const o = req.headers.origin; if (!o) return;
  let host = ''; try { host = new URL(o).host; } catch { throw new EcoError('csrf', 'Ungültige Anfrage.', 403); }
  const allowed = [req.headers.host]; if (process.env.FP_BASE_URL) try { allowed.push(new URL(process.env.FP_BASE_URL).host); } catch { /* ignorieren */ }
  if (!allowed.includes(host)) throw new EcoError('csrf', 'Anfrage von fremder Herkunft abgelehnt.', 403);
}
function readBody(req, max = 16384) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', c => { n += c.length; if (n > max) { reject(new EcoError('too_big', 'Anfrage zu groß.', 413)); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8'))); req.on('error', reject);
  });
}
async function body(req) { const t = await readBody(req); if (!t) return {}; const b = JSON.parse(t); if (!b || typeof b !== 'object' || Array.isArray(b)) throw new SyntaxError('body'); return b; }
const baseOf = req => process.env.FP_BASE_URL ? process.env.FP_BASE_URL.replace(/\/+$/, '') : `${isSecure(req) ? 'https' : 'http'}://${req.headers.host}`;

export async function handleApi(req, res) {
  const url = (req.url || '').split('?')[0], ip = clientIp(req), ctx = { req, ua: req.headers['user-agent'] || '' };
  try {
    if (req.method === 'GET' && url === '/api/status') return send(res, 200, { ok: true, pay: payConfigured(), payMode: payStatus().mode, webhook: webhookConfigured(), mail: mailConfigured(), verify: auth.verifyRequired() });
    guard(ip, 'all', 240, 60000);
    // Stripe-Webhook: rohen Body für die Signaturprüfung verwenden; keine Cookie-Anmeldung, die Signatur ist der Nachweis
    if (req.method === 'POST' && url === '/api/pay/webhook') { const raw = await readBody(req, 262144); return send(res, 200, handleWebhook(raw, req.headers['stripe-signature'])); }
    if (req.method === 'POST') csrf(req);
    else if (req.method !== 'GET') throw new EcoError('method', 'Nicht erlaubt.', 405);

    // ---- ohne Anmeldung
    if (req.method === 'GET' && url === '/api/check-name') { guard(ip, 'name', 60, 60000); return send(res, 200, auth.checkName(new URL(req.url, 'http://x').searchParams.get('name'))); }
    if (req.method === 'POST' && ['/api/register', '/api/login', '/api/forgot', '/api/reset', '/api/verify'].includes(url)) {
      const b = await body(req);
      switch (url) {
        case '/api/register': guard(ip, 'reg', 8, 3600e3, 'Zu viele Registrierungen von dieser Adresse. Bitte später erneut versuchen.'); return send(res, 200, await auth.register(b, ctx));
        case '/api/login': {
          guard(ip, 'login', 20, 600e3, 'Zu viele Anmeldeversuche. Bitte in ein paar Minuten erneut versuchen.');
          const r = await auth.login(b, ctx); setSessionCookie(res, req, r.token, r.remember); return send(res, 200, { profile: eco.profile(r.acct) });
        }
        case '/api/forgot': guard(ip, 'mail', 6, 3600e3, 'Zu viele Anfragen. Bitte später erneut versuchen.'); return send(res, 200, await auth.forgotPassword(b.email, ctx));
        case '/api/reset': guard(ip, 'tok', 30, 600e3); return send(res, 200, await auth.resetPassword(b));
        case '/api/verify': guard(ip, 'tok', 30, 600e3); return send(res, 200, await auth.verifyEmail(b.token));
      }
    }
    const au = auth.authFromRequest(req);
    if (req.method === 'POST' && url === '/api/resend') { guard(ip, 'mail', 6, 3600e3, 'Zu viele Anfragen. Bitte später erneut versuchen.'); const b = await body(req); return send(res, 200, await auth.resendVerification(b.email, ctx, au && au.acct)); }

    // ---- angemeldet: jede Route arbeitet ausschließlich auf dem Konto der Sitzung (nie auf einer vom Client genannten Konto-ID)
    if (!au) throw new EcoError('auth', 'Nicht angemeldet.', 401);
    const acct = au.acct;
    if (au.renewed && au.remember) setSessionCookie(res, req, au.token, true);
    if (req.method === 'GET') {
      if (url === '/api/me') return send(res, 200, eco.profile(acct));
      if (url === '/api/sessions') return send(res, 200, { sessions: auth.listSessions(acct, au.hash) });
      throw new EcoError('not_found', 'Unbekannte Route.', 404);
    }
    const b = await body(req);
    switch (url) {
      case '/api/logout': auth.logout(au.hash); clearSessionCookie(res, req); return send(res, 200, { ok: true });
      case '/api/logout-all': auth.dropSessions(acct.id); clearSessionCookie(res, req); return send(res, 200, { ok: true });
      case '/api/sessions/revoke': return send(res, 200, auth.revokeSession(acct, String(b.id || ''), au.hash));
      case '/api/ws-ticket': guard(ip, 'ticket', 60, 60000); return send(res, 200, { ticket: auth.wsTicket(acct, au.hash) });
      case '/api/me/settings': guard(ip, 'settings', 60, 60000); return send(res, 200, { settings: eco.setSettings(acct, b.settings, b.reset === true), profile: eco.profile(acct) });
      case '/api/me/avatar': return send(res, 200, { ...eco.setAvatar(acct, b.avatar), profile: eco.profile(acct) });
      case '/api/me/email': guard(ip, 'mail', 6, 3600e3, 'Zu viele Anfragen. Bitte später erneut versuchen.'); await auth.setEmail(acct, b, ctx); return send(res, 200, { ok: true, profile: eco.profile(acct) });
      case '/api/me/password': guard(ip, 'pwchg', 10, 3600e3); return send(res, 200, await auth.changePassword(acct, au.hash, b, ctx));
      case '/api/buy': { const r = eco.buy(acct, b.item, b.rid); return send(res, 200, { ...r, profile: eco.profile(acct) }); }
      case '/api/pack': { const r = eco.openPack(acct, b.pack, b.rid, !!b.token); return send(res, 200, { ...r, profile: eco.profile(acct) }); }
      case '/api/equip': { eco.equip(acct, b.slot, b.item); return send(res, 200, { profile: eco.profile(acct) }); }
      case '/api/bp/claim': return send(res, 200, eco.claimBp(acct, b.track, b.tier));
      case '/api/bp/claimall': return send(res, 200, eco.claimAllBp(acct));
      case '/api/mission/claim': return send(res, 200, eco.claimMission(acct, b.id));
      case '/api/challenge/claim': return send(res, 200, eco.claimChallenge(acct, b.id));
      case '/api/pay/checkout': guard(ip, 'checkout', 12, 3600e3, 'Zu viele Kaufversuche. Bitte später erneut versuchen.'); return send(res, 200, await createCheckout(acct, baseOf(req)));
      case '/api/pay/confirm': { guard(ip, 'payconfirm', 40, 3600e3); await confirmSession(acct, b.session); return send(res, 200, { profile: eco.profile(acct) }); }
    }
    throw new EcoError('not_found', 'Unbekannte Route.', 404);
  } catch (e) {
    if (e instanceof EcoError) return send(res, e.status, { error: e.code, message: e.message, ...(e.retry ? { retry: e.retry } : {}) });
    if (e instanceof SyntaxError) return send(res, 400, { error: 'bad_json', message: 'Ungültige Anfrage.' });
    console.error('[api]', e); return send(res, 500, { error: 'server', message: 'Serverfehler.' });
  }
}
