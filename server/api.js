// FRACTURE POINT – HTTP-API (/api/*): Konten, Shop, Packs, Battle Pass, Zahlung
import * as eco from './economy.js';
import { createCheckout, confirmSession, handleWebhook, payConfigured, webhookConfigured } from './pay.js';

const hits = new Map();      // einfache Ratenbegrenzung pro IP und Bucket
function limited(ip, bucket, max, windowMs) {
  const k = bucket + '|' + ip, t = Date.now(); const h = (hits.get(k) || []).filter(x => t - x < windowMs); h.push(t); hits.set(k, h);
  if (hits.size > 20000) hits.clear(); return h.length > max;
}
const send = (res, status, obj) => { const b = JSON.stringify(obj); res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(b); };
function readBody(req, max = 16384) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', c => { n += c.length; if (n > max) { reject(new eco.EcoError('too_big', 'Anfrage zu groß.', 413)); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8'))); req.on('error', reject);
  });
}
const bearer = req => { const h = req.headers.authorization || ''; return h.startsWith('Bearer ') ? h.slice(7) : ''; };

export async function handleApi(req, res) {
  const url = (req.url || '').split('?')[0]; const q = new URL(req.url, 'http://x').searchParams;
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim();
  try {
    if (req.method === 'GET' && url === '/api/status') return send(res, 200, { ok: true, pay: payConfigured(), webhook: webhookConfigured() });
    if (limited(ip, 'all', 240, 60000)) throw new eco.EcoError('rate', 'Zu viele Anfragen.', 429);
    // Stripe-Webhook: rohen Body für die Signaturprüfung verwenden, keine Konto-Anmeldung nötig
    if (req.method === 'POST' && url === '/api/pay/webhook') { const raw = await readBody(req, 262144); return send(res, 200, handleWebhook(raw, req.headers['stripe-signature'])); }
    if (req.method === 'POST' && (url === '/api/register' || url === '/api/login')) {
      if (limited(ip, 'auth', 12, 60000)) throw new eco.EcoError('rate', 'Zu viele Versuche. Bitte kurz warten.', 429);
      const b = JSON.parse((await readBody(req)) || '{}'); return send(res, 200, url === '/api/register' ? eco.register(b.name, b.password) : eco.login(b.name, b.password));
    }
    const token = bearer(req), acct = eco.authToken(token);
    if (!acct) throw new eco.EcoError('auth', 'Nicht angemeldet.', 401);
    if (req.method === 'GET' && url === '/api/me') return send(res, 200, eco.profile(acct));
    if (req.method !== 'POST') throw new eco.EcoError('method', 'Nicht erlaubt.', 405);
    const b = JSON.parse((await readBody(req)) || '{}');
    switch (url) {
      case '/api/logout': eco.logout(token); return send(res, 200, { ok: true });
      case '/api/buy': { const r = eco.buy(acct, b.item, b.rid); return send(res, 200, { ...r, profile: eco.profile(acct) }); }
      case '/api/pack': { const r = eco.openPack(acct, b.pack, b.rid, !!b.token); return send(res, 200, { ...r, profile: eco.profile(acct) }); }
      case '/api/equip': { eco.equip(acct, b.slot, b.item); return send(res, 200, { profile: eco.profile(acct) }); }
      case '/api/bp/claim': return send(res, 200, eco.claimBp(acct, b.track, b.tier));
      case '/api/bp/claimall': return send(res, 200, eco.claimAllBp(acct));
      case '/api/mission/claim': return send(res, 200, eco.claimMission(acct, b.id));
      case '/api/challenge/claim': return send(res, 200, eco.claimChallenge(acct, b.id));
      case '/api/pay/checkout': { const proto = req.headers['x-forwarded-proto'] || 'http'; return send(res, 200, await createCheckout(acct, `${proto}://${req.headers.host}`)); }
      case '/api/pay/confirm': { await confirmSession(acct, b.session); return send(res, 200, { profile: eco.profile(acct) }); }
    }
    throw new eco.EcoError('not_found', 'Unbekannte Route.', 404);
  } catch (e) {
    if (e instanceof eco.EcoError) return send(res, e.status, { error: e.code, message: e.message });
    if (e instanceof SyntaxError) return send(res, 400, { error: 'bad_json', message: 'Ungültige Anfrage.' });
    console.error('[api]', e); return send(res, 500, { error: 'server', message: 'Serverfehler.' });
  }
}
