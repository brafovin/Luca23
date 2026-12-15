// FRACTURE POINT – E-Mail-Versand (Bestätigung, Passwort-Reset, Sicherheitshinweise).
// Mit SMTP_URL (z. B. smtps://user:pass@smtp.example.com) und MAIL_FROM wird echt versendet (nodemailer).
// Ohne SMTP wird NICHTS versendet: die Mail landet nur in data/outbox.log (Entwicklung). Die App weist darauf hin.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const mailConfigured = () => !!process.env.SMTP_URL;
const outbox = () => process.env.FP_OUTBOX || path.join(ROOT, 'data', 'outbox.log');
let transport = null;

// Links in Mails dürfen nie aus dem Host-Header der Anfrage gebaut werden (Host-Header-Injection beim Passwort-Reset).
export function baseUrl(req) {
  if (process.env.FP_BASE_URL) return process.env.FP_BASE_URL.replace(/\/+$/, '');
  if (mailConfigured()) throw new Error('FP_BASE_URL muss gesetzt sein, wenn SMTP_URL verwendet wird.');
  const host = (req && req.headers.host) || 'localhost:3000';
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) throw new Error('Ohne FP_BASE_URL sind Mail-Links nur für localhost möglich.');
  return 'http://' + host;
}

export async function sendMail({ to, subject, text, html }) {
  if (mailConfigured()) {
    if (!transport) { const nm = (await import('nodemailer')).default; transport = nm.createTransport(process.env.SMTP_URL); }
    await transport.sendMail({ from: process.env.MAIL_FROM || 'FRACTURE POINT <no-reply@localhost>', to, subject, text, html });
    return { sent: true };
  }
  const f = outbox(); fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 });
  fs.appendFileSync(f, `--- ${new Date().toISOString()}\nTo: ${to}\nSubject: ${subject}\n\n${text}\n\n`, { mode: 0o600 });
  console.log(`[mail] Kein SMTP konfiguriert: "${subject}" an ${to} wurde NICHT versendet, nur in ${f} geschrieben.`);
  return { sent: false };
}

const wrap = (title, body, cta, url) => `<div style="background:#0b0f14;padding:32px;font-family:Segoe UI,Arial,sans-serif;color:#d7dde6"><div style="max-width:520px;margin:auto;background:#121923;border:1px solid #243041;padding:28px"><div style="letter-spacing:.2em;font-weight:800;font-size:20px;color:#fff">FRACTURE<span style="color:#ff9b2e">POINT</span></div><h2 style="color:#fff;font-size:18px;letter-spacing:.06em">${title}</h2><p style="line-height:1.6;font-size:14px">${body}</p>${cta ? `<p><a href="${url}" style="display:inline-block;background:#ff9b2e;color:#111;text-decoration:none;font-weight:700;padding:12px 22px;letter-spacing:.08em">${cta}</a></p><p style="font-size:12px;color:#8693a5;word-break:break-all">Falls der Button nicht funktioniert: ${url}</p>` : ''}</div></div>`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const mails = {
  verify: (name, url) => ({ subject: 'Bestätige deine E-Mail-Adresse – FRACTURE POINT', text: `Hallo ${name},\n\nbitte bestätige deine E-Mail-Adresse, um dein Konto freizuschalten:\n${url}\n\nDer Link ist 48 Stunden gültig. Wenn du kein Konto erstellt hast, kannst du diese Mail ignorieren.`,
    html: wrap('E-Mail bestätigen', `Hallo ${esc(name)}, bitte bestätige deine E-Mail-Adresse, um dein Konto freizuschalten. Der Link ist 48 Stunden gültig. Wenn du kein Konto erstellt hast, ignoriere diese Mail.`, 'E-MAIL BESTÄTIGEN', url) }),
  reset: (name, url) => ({ subject: 'Passwort zurücksetzen – FRACTURE POINT', text: `Hallo ${name},\n\nfür dein Konto wurde ein neues Passwort angefordert:\n${url}\n\nDer Link ist 1 Stunde gültig und nur einmal verwendbar. Wenn du das nicht warst, ignoriere diese Mail – dein Passwort bleibt unverändert.`,
    html: wrap('Passwort zurücksetzen', `Hallo ${esc(name)}, für dein Konto wurde ein neues Passwort angefordert. Der Link ist 1 Stunde gültig und nur einmal verwendbar. Wenn du das nicht warst, ignoriere diese Mail.`, 'NEUES PASSWORT SETZEN', url) }),
  exists: (url) => ({ subject: 'Für diese Adresse gibt es bereits ein Konto – FRACTURE POINT', text: `Jemand hat versucht, mit dieser E-Mail-Adresse ein Konto zu erstellen. Du hast aber bereits eines.\n\nAnmelden oder Passwort zurücksetzen: ${url}\n\nWenn du das nicht warst, kannst du diese Mail ignorieren.`,
    html: wrap('Du hast bereits ein Konto', 'Jemand hat versucht, mit dieser E-Mail-Adresse ein Konto zu erstellen. Für diese Adresse gibt es aber bereits ein Konto oder eine offene Registrierung. Wenn du das nicht warst, ignoriere diese Mail.', 'ZUR ANMELDUNG', url) }),
  changed: (name) => ({ subject: 'Dein Passwort wurde geändert – FRACTURE POINT', text: `Hallo ${name},\n\ndein Passwort wurde soeben geändert und alle anderen Geräte wurden abgemeldet. Wenn du das nicht warst, setze dein Passwort sofort über „Passwort vergessen“ zurück.`,
    html: wrap('Passwort geändert', `Hallo ${esc(name)}, dein Passwort wurde soeben geändert und alle anderen Geräte wurden abgemeldet. Wenn du das nicht warst, setze dein Passwort sofort über „Passwort vergessen“ zurück.`) }),
};
