// FRACTURE POINT – Echtgeld-Zahlung (Stripe Checkout). Der Premium-Pass wird NUR nach serverseitig verifizierter Zahlung freigeschaltet:
//  1) Webhook mit geprüfter Signatur (checkout.session.completed), oder
//  2) Rückkehr-Seite: der Server fragt die Sitzung selbst bei Stripe ab (nie dem Client glauben).
// Konfiguration (Umgebungsvariablen): STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, PUBLIC_URL (z. B. https://dein-spiel.de)
import crypto from 'crypto';
import { grantPremium, EcoError, premiumInfo } from './economy.js';
import { BP_SEASON } from '../shared/shop.js';

const API = 'https://api.stripe.com/v1';
export const payConfigured = () => !!process.env.STRIPE_SECRET_KEY;
export const webhookConfigured = () => !!process.env.STRIPE_WEBHOOK_SECRET;
const auth = () => ({ Authorization: 'Bearer ' + process.env.STRIPE_SECRET_KEY });

export async function createCheckout(acct, baseUrl) {
  if (!payConfigured()) throw new EcoError('pay_off', 'Zahlung ist auf diesem Server nicht eingerichtet (STRIPE_SECRET_KEY fehlt).', 503);
  if (acct.bp.premium) throw new EcoError('owned', 'Premium-Pass bereits freigeschaltet.', 409);
  const origin = (process.env.PUBLIC_URL || baseUrl).replace(/\/$/, '');
  const body = new URLSearchParams({
    mode: 'payment', 'payment_method_types[0]': 'card',
    success_url: origin + '/?pay=success&session_id={CHECKOUT_SESSION_ID}', cancel_url: origin + '/?pay=cancel',
    'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': premiumInfo.currency, 'line_items[0][price_data][unit_amount]': String(premiumInfo.cents),
    'line_items[0][price_data][product_data][name]': 'FRACTURE POINT Premium Battle Pass – ' + BP_SEASON.name,
    client_reference_id: acct.id, 'metadata[acct]': acct.id, 'metadata[product]': 'battlepass:' + BP_SEASON.id,
  });
  const r = await fetch(API + '/checkout/sessions', { method: 'POST', headers: { ...auth(), 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  const j = await r.json().catch(() => ({})); if (!r.ok || !j.url) throw new EcoError('pay_fail', 'Zahlungsanbieter hat die Sitzung abgelehnt.', 502);
  return { url: j.url, id: j.id };
}

// Prüft eine Checkout-Sitzung (Objekt von Stripe) und schaltet frei. Betrag, Währung, Produkt und Konto werden hart geprüft.
function applySession(s, expectedAcct) {
  if (!s || s.object !== 'checkout.session') throw new EcoError('bad_session', 'Ungültige Sitzung.');
  if (s.payment_status !== 'paid') throw new EcoError('unpaid', 'Zahlung noch nicht abgeschlossen.', 402);
  if (s.amount_total !== premiumInfo.cents || String(s.currency).toLowerCase() !== premiumInfo.currency) throw new EcoError('amount', 'Betrag/Währung stimmt nicht.');
  const acct = s.metadata && s.metadata.acct; if (!acct || s.metadata.product !== 'battlepass:' + BP_SEASON.id) throw new EcoError('meta', 'Sitzung gehört nicht zu diesem Produkt.');
  if (expectedAcct && acct !== expectedAcct) throw new EcoError('foreign', 'Sitzung gehört zu einem anderen Konto.', 403);
  return grantPremium(acct, s.id, { via: expectedAcct ? 'return' : 'webhook' });
}

export async function confirmSession(acct, sessionId) {
  if (!payConfigured()) throw new EcoError('pay_off', 'Zahlung ist auf diesem Server nicht eingerichtet.', 503);
  if (!/^cs_[A-Za-z0-9_]{8,200}$/.test(String(sessionId))) throw new EcoError('bad_session', 'Ungültige Sitzung.');
  const r = await fetch(API + '/checkout/sessions/' + sessionId, { headers: auth() }); const s = await r.json().catch(() => ({}));
  if (!r.ok) throw new EcoError('pay_fail', 'Sitzung nicht bei Stripe gefunden.', 404);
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
