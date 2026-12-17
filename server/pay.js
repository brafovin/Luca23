// STRYKE – Echtgeld-Zahlung (Stripe Checkout). Der Premium-Pass wird NUR nach serverseitig verifizierter Zahlung freigeschaltet:
//  1) Webhook mit geprüfter Signatur (checkout.session.completed), oder
//  2) Rückkehr-Seite: der Server fragt die Sitzung selbst bei Stripe ab (nie dem Client glauben).
// Konfiguration (Umgebungsvariablen oder Datei .env): STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, PUBLIC_URL (z. B. https://dein-spiel.de) – siehe .env.example
import crypto from 'crypto';
import { grantPremium, EcoError, premiumInfo } from './economy.js';
import { BP_SEASON } from '../shared/shop.js';

// ---------------------------------------------------------------- Konfiguration
const KEY_RE = /^(sk|rk)_(test|live)_[A-Za-z0-9]{10,}$/;
// STRIPE_API_BASE ist nur für Tests mit einem lokalen Stripe-Simulator gedacht (nur Loopback erlaubt); sonst immer die echte Stripe-API.
const apiBase = () => { const b = process.env.STRIPE_API_BASE; return b && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(b) ? b.replace(/\/+$/, '') : 'https://api.stripe.com/v1'; };
const key = () => String(process.env.STRIPE_SECRET_KEY || '').trim();
export const payConfigured = () => KEY_RE.test(key());
export const webhookConfigured = () => /^whsec_.{8,}$/.test(String(process.env.STRIPE_WEBHOOK_SECRET || '').trim());
export const publicUrl = () => String(process.env.PUBLIC_URL || process.env.FP_BASE_URL || '').trim().replace(/\/+$/, '');
const auth = () => ({ Authorization: 'Bearer ' + key(), 'Stripe-Version': '2024-06-20' });

// Zustand der Zahlungs-Einrichtung (für /api/status und die Startmeldung) – nie mit Schlüsselwerten
export function payStatus() {
  const k = key(), problems = [];
  if (!k) problems.push('STRIPE_SECRET_KEY fehlt');
  else if (!KEY_RE.test(k)) problems.push('STRIPE_SECRET_KEY hat nicht das Format sk_test_… / sk_live_…');
  const mode = KEY_RE.test(k) ? (k.includes('_live_') ? 'live' : 'test') : null;
  const url = publicUrl();
  if (mode && !url) problems.push(mode === 'live' ? 'PUBLIC_URL fehlt (Rückkehr-Adresse nach der Zahlung)' : 'PUBLIC_URL fehlt (es wird die Adresse der Anfrage verwendet)');
  if (url && !/^https?:\/\/[^\s/]+/.test(url)) problems.push('PUBLIC_URL ist keine gültige Adresse (z. B. https://dein-spiel.de)');
  if (mode === 'live' && url && !url.startsWith('https://')) problems.push('PUBLIC_URL muss im Live-Modus mit https:// beginnen');
  if (process.env.STRIPE_WEBHOOK_SECRET && !webhookConfigured()) problems.push('STRIPE_WEBHOOK_SECRET hat nicht das Format whsec_…');
  return { configured: payConfigured(), mode, webhook: webhookConfigured(), publicUrl: url || null, problems };
}

// ---------------------------------------------------------------- Checkout
async function stripe(path, opt = {}) {
  let r; try { r = await fetch(apiBase() + path, { ...opt, signal: AbortSignal.timeout(15000) }); }
  catch (e) { console.error('[zahlung] Stripe nicht erreichbar:', e.name === 'TimeoutError' ? 'Zeitüberschreitung' : e.message); throw new EcoError('pay_net', 'Der Zahlungsanbieter ist gerade nicht erreichbar. Bitte später erneut versuchen.', 502); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.error(`[zahlung] Stripe-Fehler ${r.status}: ${j && j.error ? j.error.type + ' – ' + j.error.message : 'unbekannt'}${r.status === 401 ? ' (STRIPE_SECRET_KEY ungültig oder widerrufen?)' : ''}`); }
  return { ok: r.ok, status: r.status, j };
}

export async function createCheckout(acct, baseUrl) {
  if (!payConfigured()) throw new EcoError('pay_off', 'Der Kauf ist auf diesem Server noch nicht eingerichtet (STRIPE_SECRET_KEY fehlt oder ist ungültig).', 503);
  if (acct.bp.premium) throw new EcoError('owned', 'Premium-Pass bereits freigeschaltet.', 409);
  const st = payStatus(); const live = st.mode === 'live';
  if (live && (!st.publicUrl || !st.publicUrl.startsWith('https://'))) throw new EcoError('pay_cfg', 'Zahlung falsch konfiguriert: PUBLIC_URL (https://…) fehlt.', 503);
  const origin = (st.publicUrl || baseUrl).replace(/\/+$/, '');
  const body = new URLSearchParams({
    mode: 'payment', locale: 'de',
    // Rückkehr ins Spiel (/play). {CHECKOUT_SESSION_ID} ersetzt Stripe; der Server fragt die Sitzung danach selbst bei Stripe ab.
    success_url: origin + '/play?pay=success&session_id={CHECKOUT_SESSION_ID}', cancel_url: origin + '/play?pay=cancel',
    'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': premiumInfo.currency, 'line_items[0][price_data][unit_amount]': String(premiumInfo.cents),
    'line_items[0][price_data][product_data][name]': 'STRYKE Premium Battle Pass – ' + BP_SEASON.name,
    'line_items[0][price_data][product_data][description]': 'Einmaliger Kauf, schaltet die Premium-Belohnungen aller Stufen frei. Keine Abo-Verlängerung.',
    client_reference_id: acct.id, 'metadata[acct]': acct.id, 'metadata[product]': 'battlepass:' + BP_SEASON.id,
  });
  // Idempotenz: mehrfaches Klicken innerhalb einer Minute liefert dieselbe Sitzung statt vieler neuer
  const { ok, j } = await stripe('/checkout/sessions', { method: 'POST', headers: { ...auth(), 'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': `stryke-bp-${acct.id}-${Math.floor(Date.now() / 60000)}` }, body });
  if (!ok || !j.url || !/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)/.test(j.url)) throw new EcoError('pay_fail', 'Der Zahlungsanbieter hat die Sitzung abgelehnt. Bitte später erneut versuchen.', 502);
  return { url: j.url, id: j.id };
}

// Prüft eine Checkout-Sitzung (Objekt von Stripe) und schaltet frei. Betrag, Währung, Produkt und Konto werden hart geprüft.
function applySession(s, expectedAcct) {
  if (!s || s.object !== 'checkout.session') throw new EcoError('bad_session', 'Ungültige Sitzung.');
  if (s.mode && s.mode !== 'payment') throw new EcoError('bad_session', 'Ungültige Sitzung.');
  if (s.payment_status !== 'paid') throw new EcoError('unpaid', 'Zahlung noch nicht abgeschlossen.', 402);
  if (s.amount_total !== premiumInfo.cents || String(s.currency).toLowerCase() !== premiumInfo.currency) throw new EcoError('amount', 'Betrag/Währung stimmt nicht.');
  const acct = s.metadata && s.metadata.acct; if (!acct || s.metadata.product !== 'battlepass:' + BP_SEASON.id) throw new EcoError('meta', 'Sitzung gehört nicht zu diesem Produkt.');
  if (expectedAcct && acct !== expectedAcct) throw new EcoError('foreign', 'Sitzung gehört zu einem anderen Konto.', 403);
  return grantPremium(acct, s.id, { via: expectedAcct ? 'return' : 'webhook' });
}

export async function confirmSession(acct, sessionId) {
  if (!payConfigured()) throw new EcoError('pay_off', 'Zahlung ist auf diesem Server nicht eingerichtet.', 503);
  if (!/^cs_[A-Za-z0-9_]{8,200}$/.test(String(sessionId))) throw new EcoError('bad_session', 'Ungültige Sitzung.');
  const { ok, j: s } = await stripe('/checkout/sessions/' + sessionId, { headers: auth() });
  if (!ok) throw new EcoError('pay_fail', 'Sitzung nicht bei Stripe gefunden.', 404);
  return applySession(s, acct.id);
}

// Stripe-Signatur: Header "t=…,v1=…"; v1 = HMAC-SHA256(secret, `${t}.${rawBody}`); Toleranz 5 Minuten (Replay-Schutz)
export function verifyWebhook(raw, header, secret = process.env.STRIPE_WEBHOOK_SECRET, tolerance = 300, nowSec = Math.floor(Date.now() / 1000)) {
  if (!secret) throw new EcoError('pay_off', 'Webhook-Secret fehlt.', 503);
  const parts = Object.fromEntries(String(header || '').split(',').map(p => p.split('=').map(x => x.trim())).filter(p => p.length === 2));
  const t = +parts.t; if (!t || !parts.v1) throw new EcoError('sig', 'Signatur fehlt.', 400);
  if (Math.abs(nowSec - t) > tolerance) throw new EcoError('sig_old', 'Signatur zu alt.', 400);
  const exp = crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex'); const a = Buffer.from(exp, 'hex'), b = Buffer.from(parts.v1, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new EcoError('sig', 'Signatur ungültig.', 400);
  return JSON.parse(raw);
}
export function handleWebhook(raw, header) {
  const ev = verifyWebhook(raw, header);
  if (ev.type === 'checkout.session.completed' || ev.type === 'checkout.session.async_payment_succeeded') { try { applySession(ev.data.object, null); } catch (e) { if (e.code === 'unpaid') return { ignored: 'unpaid' }; throw e; } return { ok: true }; }
  return { ignored: ev.type };
}
