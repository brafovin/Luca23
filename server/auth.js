// STRYKE – Benutzer-Authentifizierung: Registrierung, E-Mail-Bestätigung, Anmeldung, Sitzungen, Passwort-Reset, Brute-Force-Schutz.
// Sitzungs-Token liegen nur als HttpOnly-Cookie beim Client; in der Datenbank steht ausschließlich ihr SHA-256-Hash.
import crypto from 'crypto';
import { promisify } from 'util';
import { db, save } from './db.js';
import * as eco from './economy.js';
import { sendMail, mails, baseUrl, mailConfigured } from './mail.js';

const { EcoError } = eco;
const scrypt = promisify(crypto.scrypt);
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const now = () => Date.now();
const DAY = 864e5;

export const events = { onRevoke: null };           // server.js: (sel) => offene WebSocket-Verbindungen abmelden

export const CFG = {
  sessRemember: 30 * DAY, sessShort: 12 * 3600e3, sessAbsolute: 90 * DAY, maxSessions: 10,
  verifyTtl: 48 * 3600e3, resetTtl: 3600e3, lockAfter: 5, lockBase: 300e3, lockMax: 3600e3,
};
// Ohne funktionierenden Mail-Versand kann niemand einen Bestätigungslink erhalten; dann wird die Bestätigung nicht erzwungen.
export const verifyRequired = () => process.env.FP_REQUIRE_VERIFIED ? process.env.FP_REQUIRE_VERIFIED === '1' : mailConfigured();

// ---------------------------------------------------------------- Passwort-Hashing (scrypt, Parameter im Datensatz)
const PARAMS = { N: 32768, r: 8, p: 1, len: 64 };       // 32 MiB pro Hash (OWASP-Empfehlung: N≥2^17 bei r=8 oder N=2^15 mit höherem p; hier Kompromiss für Spielserver)
const LEGACY = { N: 16384, r: 8, p: 1, len: 64 };       // Konten aus der Zeit vor dem Konto-System-Ausbau
let active = 0; const waitq = [];
async function slot() { if (waitq.length > 24) throw new EcoError('busy', 'Der Server ist gerade ausgelastet. Bitte gleich noch einmal versuchen.', 503); if (active >= 3) await new Promise(r => waitq.push(r)); else active++; }
function release() { const n = waitq.shift(); if (n) n(); else active--; }
async function kdf(pw, salt, P) {
  await slot();
  try { return await scrypt(pw, salt, P.len, { N: P.N, r: P.r, p: P.p, maxmem: 256 * P.N * P.r }); } finally { release(); }
}
export async function hashPw(pw) { const salt = crypto.randomBytes(16).toString('hex'); return { alg: 'scrypt', ...PARAMS, salt, hash: (await kdf(pw, salt, PARAMS)).toString('hex') }; }
export async function checkPw(pw, rec) {
  const P = rec.N ? rec : LEGACY, h = await kdf(pw, rec.salt, P), b = Buffer.from(rec.hash, 'hex');
  return b.length === h.length && crypto.timingSafeEqual(h, b);
}
const needsRehash = rec => !rec.N || rec.N < PARAMS.N || rec.r < PARAMS.r;
const DUMMY = { alg: 'scrypt', ...PARAMS, salt: 'f'.repeat(32), hash: '0'.repeat(128) };   // gleiche Rechenzeit für unbekannte Konten

// ---------------------------------------------------------------- Prüfungen
export const normEmail = e => String(e ?? '').trim().toLowerCase();
export function validEmail(e) {
  return typeof e === 'string' && e.length <= 254 && !e.includes('..') && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,24}$/.test(e) && !e.startsWith('.') && !e.split('@')[0].endsWith('.');
}
const COMMON = new Set(['password', 'passwort', 'password1', 'passwort1', 'password123', 'passwort123', '12345678', '123456789', '1234567890', '123123123', '11111111', '00000000', 'qwertz123', 'qwerty123', 'qwertzui', 'qwertyui', 'abcd1234', 'abc12345', 'iloveyou', 'letmein1', 'welcome1', 'admin123', 'fracturepoint', 'fracture123', 'stryke', 'stryke123', 'stryke1234', 'siege1234', 'hallo1234', 'geheim123', 'test1234', 'testtest', 'master123', 'monkey123', 'dragon123']);
export function checkPassword(pw, { name = '', email = '' } = {}) {
  if (typeof pw !== 'string') throw new EcoError('bad_pw', 'Bitte ein Passwort eingeben.');
  if (pw.length < 8) throw new EcoError('bad_pw', 'Das Passwort muss mindestens 8 Zeichen lang sein.');
  if (pw.length > 100) throw new EcoError('bad_pw', 'Das Passwort darf höchstens 100 Zeichen lang sein.');
  const l = pw.toLowerCase(), local = email.split('@')[0];
  if (COMMON.has(l) || /^(.)\1+$/.test(pw) || /^(0123456789|1234567890|abcdefgh)/.test(l)) throw new EcoError('bad_pw', 'Dieses Passwort ist zu leicht zu erraten. Bitte wähle ein anderes.');
  if ((name.length >= 3 && l.includes(name.toLowerCase())) || (local.length >= 4 && l.includes(local))) throw new EcoError('bad_pw', 'Das Passwort darf deinen Benutzernamen oder deine E-Mail nicht enthalten.');
}
export function checkName(raw) {
  const name = eco.cleanName(raw);
  if (!eco.validName(name)) return { name, valid: false, available: false, message: 'Benutzername: 3–16 Zeichen (Buchstaben, Ziffern, Leerzeichen, _ und -).' };
  if (eco.reservedName(name)) return { name, valid: false, available: false, message: 'Dieser Benutzername ist reserviert.' };
  const taken = Object.hasOwn(db.names, name.toLowerCase());
  return { name, valid: true, available: !taken, message: taken ? 'Dieser Benutzername ist bereits vergeben.' : 'Benutzername ist frei.' };
}

// ---------------------------------------------------------------- Einmal-Tokens (E-Mail-Bestätigung, Passwort-Reset)
function issueToken(kind, acct, email) {
  for (const [k, t] of Object.entries(db.tokens)) if (t.exp < now() || (t.kind === kind && t.acct === acct.id)) delete db.tokens[k];
  const token = crypto.randomBytes(32).toString('base64url'); db.tokens[sha(token)] = { kind, acct: acct.id, email, exp: now() + (kind === 'verify' ? CFG.verifyTtl : CFG.resetTtl), at: now() };
  save(); return token;
}
const tokenOk = /^[A-Za-z0-9_-]{43}$/;
function readToken(kind, token) {
  if (typeof token !== 'string' || !tokenOk.test(token)) return null;
  const t = Object.hasOwn(db.tokens, sha(token)) ? db.tokens[sha(token)] : null;
  if (!t || t.kind !== kind || t.exp < now()) return null; const a = eco.accountById(t.acct); return a ? { t, a, key: sha(token) } : null;
}
const bg = (p, what) => p.catch(e => console.error('[mail]', what, e.message));   // Mailfehler dürfen die Antwortzeit nicht verraten und nichts abbrechen
async function mailVerify(req, a) { const url = `${baseUrl(req)}/play?verify=${issueToken('verify', a, a.email)}`; return sendMail({ to: a.email, ...mails.verify(a.name, url) }); }

// Wem gehört diese E-Mail-Adresse? Eine unbestätigte Registrierung hält die Adresse nur, solange ihr Bestätigungslink gilt (48 h) und sie nie benutzt wurde.
// Danach kann die Adresse neu registriert werden (Schutz davor, dass jemand fremde Adressen dauerhaft blockiert).
const stale = a => !a.emailVerified && !a.lastLogin && now() - a.created > CFG.verifyTtl;
function emailOwner(email) {
  const id = Object.hasOwn(db.emails, email) ? db.emails[email] : null, a = id && db.accounts[id]; if (!a) { if (id) delete db.emails[email]; return null; }
  if (stale(a)) { delete db.emails[email]; a.email = null; save(); return null; }
  return a;
}
// Räumt nie abgeschlossene Registrierungen auf (nie bestätigt, nie angemeldet, Link abgelaufen) und gibt Name und Adresse wieder frei
function purgeStale() {
  let n = 0; for (const a of Object.values(db.accounts)) if (a.email && stale(a)) { delete db.accounts[a.id]; delete db.names[a.name.toLowerCase()]; if (db.emails[a.email] === a.id) delete db.emails[a.email]; n++; }
  if (n) save(); return n;
}

// ---------------------------------------------------------------- Registrierung / Bestätigung
export async function register({ name, email, password, confirm }, ctx = {}) {
  const c = checkName(name); if (!c.valid) throw new EcoError('bad_name', c.message);
  email = normEmail(email); if (!validEmail(email)) throw new EcoError('bad_email', 'Bitte gib eine gültige E-Mail-Adresse ein.');
  password = String(password ?? ''); if (password !== String(confirm ?? '')) throw new EcoError('pw_mismatch', 'Die Passwörter stimmen nicht überein.');
  checkPassword(password, { name: c.name, email });
  if (!c.available) throw new EcoError('name_taken', 'Dieser Benutzername ist bereits vergeben.', 409);
  const pw = await hashPw(password);
  if (Object.hasOwn(db.names, c.name.toLowerCase())) throw new EcoError('name_taken', 'Dieser Benutzername ist bereits vergeben.', 409);   // erneut prüfen (Wettlauf)
  const owner = emailOwner(email);
  if (owner) {   // Antwort bleibt gleich: Ob eine Adresse registriert ist, erfährt nur ihr Besitzer (per Mail)
    bg(sendMail({ to: email, ...mails.exists(`${baseUrl(ctx.req)}/`) }), 'exists'); return { ok: true, verify: true, mail: mailConfigured() };
  }
  const a = eco.createAccount(c.name, pw, email); db.emails[email] = a.id; save();
  bg(mailVerify(ctx.req, a), 'verify');
  return { ok: true, verify: true, mail: mailConfigured() };
}
export async function verifyEmail(token) {
  const r = readToken('verify', token); if (!r) throw new EcoError('bad_token', 'Der Bestätigungslink ist ungültig oder abgelaufen.', 400);
  const { t, a, key } = r; const owner = Object.hasOwn(db.emails, t.email) ? db.accounts[db.emails[t.email]] : null;
  if (a.email !== t.email || (owner && owner.id !== a.id && owner.emailVerified)) { delete db.tokens[key]; save(); throw new EcoError('bad_token', 'Diese E-Mail-Adresse kann nicht bestätigt werden.', 409); }
  a.emailVerified = true; db.emails[t.email] = a.id; delete db.tokens[key]; save(); return { ok: true, name: a.name };
}
export async function resendVerification(email, ctx = {}, acct = null) {
  const a = acct || (validEmail(email = normEmail(email)) ? emailOwnerAny(email) : null);
  if (a && a.email && !a.emailVerified && !throttle(a, 'mailAt', 60e3, 5)) bg(mailVerify(ctx.req, a), 'verify');
  return { ok: true };
}
const emailOwnerAny = e => (Object.hasOwn(db.emails, e) ? db.accounts[db.emails[e]] || null : null);
function throttle(a, field, gapMs, perHour) {   // true = zu häufig (Mail wird nicht gesendet)
  a.sec = a.sec || {}; const t = now(), hist = (a.sec[field + 'H'] || []).filter(x => t - x < 3600e3);
  if ((a.sec[field] && t - a.sec[field] < gapMs) || hist.length >= perHour) return true;
  hist.push(t); a.sec[field] = t; a.sec[field + 'H'] = hist; save(); return false;
}
export async function setEmail(a, { email, password }, ctx = {}) {
  if (a.email) throw new EcoError('has_email', 'Für dieses Konto ist bereits eine E-Mail-Adresse hinterlegt.', 409);
  email = normEmail(email); if (!validEmail(email)) throw new EcoError('bad_email', 'Bitte gib eine gültige E-Mail-Adresse ein.');
  await requirePassword(a, password);
  if (emailOwner(email)) { bg(sendMail({ to: email, ...mails.exists(`${baseUrl(ctx.req)}/`) }), 'exists'); return { ok: true }; }
  a.email = email; a.emailVerified = false; db.emails[email] = a.id; save(); bg(mailVerify(ctx.req, a), 'verify'); return { ok: true };
}
async function requirePassword(a, password) {
  const lk = sha('pw|' + a.id), wait = lockLeft(lk); if (wait) throw lockedErr(wait);
  if (!(await checkPw(String(password ?? ''), a.pw))) { noteFail(lk); throw new EcoError('bad_pw_current', 'Das aktuelle Passwort ist falsch.', 403); }
  clearFails(lk);
}

// ---------------------------------------------------------------- Brute-Force-Schutz (pro Kennung; unbekannte Kennungen verhalten sich identisch)
const lockedErr = s => { const e = new EcoError('locked', `Zu viele Fehlversuche. Bitte versuche es in ${s > 90 ? Math.ceil(s / 60) + ' Minuten' : s + ' Sekunden'} erneut.`, 429); e.retry = s; return e; };
function lockLeft(key) { const l = Object.hasOwn(db.locks, key) ? db.locks[key] : null; return l && l.until > now() ? Math.ceil((l.until - now()) / 1000) : 0; }
function noteFail(key) {
  const l = Object.hasOwn(db.locks, key) ? db.locks[key] : (db.locks[key] = { fails: 0, until: 0, last: 0 });
  if (now() - l.last > DAY) l.fails = 0; l.fails++; l.last = now();
  if (l.fails >= CFG.lockAfter) l.until = now() + Math.min(CFG.lockMax, CFG.lockBase * 2 ** (l.fails - CFG.lockAfter));
  const ks = Object.keys(db.locks); if (ks.length > 20000) for (const k of ks.slice(0, 5000)) delete db.locks[k];
  save();
}
function clearFails(key) { if (Object.hasOwn(db.locks, key)) { delete db.locks[key]; save(); } }
export { purgeStale };
export const loginLockKey = ident => sha('login|' + ident);

// ---------------------------------------------------------------- Anmeldung / Sitzungen
export async function login({ email, password, remember }, ctx = {}) {
  const ident = String(email ?? '').trim().toLowerCase(); password = String(password ?? '');
  if (!ident || !password || ident.length > 254 || password.length > 200) throw new EcoError('bad_login', 'E-Mail oder Passwort falsch.', 401);
  const lk = loginLockKey(ident), wait = lockLeft(lk); if (wait) throw lockedErr(wait);
  let a = null;
  if (ident.includes('@')) a = emailOwnerAny(ident);
  else { const id = Object.hasOwn(db.names, ident) ? db.names[ident] : null, c = id && db.accounts[id]; if (c && !c.email) a = c; }   // Benutzername-Login nur für Altkonten ohne E-Mail
  const good = a ? await checkPw(password, a.pw) : (await checkPw(password, DUMMY), false);
  if (!a || !good) { noteFail(lk); throw new EcoError('bad_login', 'E-Mail oder Passwort falsch.', 401); }
  clearFails(lk);
  if (verifyRequired() && a.email && !a.emailVerified) { const e = new EcoError('unverified', 'Bitte bestätige zuerst deine E-Mail-Adresse. Wir haben dir einen Link geschickt.', 403); e.email = a.email; throw e; }
  if (needsRehash(a.pw)) a.pw = await hashPw(password);      // Hash auf aktuelle Parameter anheben
  a.lastLogin = now();
  return { ...createSession(a, { remember, ua: ctx.ua }), acct: a };
}
export function createSession(a, { remember = false, ua = '' } = {}) {
  const token = crypto.randomBytes(32).toString('base64url'), t = now();
  db.sessions[sha(token)] = { acct: a.id, id: crypto.randomBytes(6).toString('hex'), created: t, last: t, renewed: t, remember: !!remember, exp: t + (remember ? CFG.sessRemember : CFG.sessShort), ua: String(ua).slice(0, 160) };
  const mine = Object.entries(db.sessions).filter(([, s]) => s.acct === a.id).sort((x, y) => x[1].created - y[1].created);
  while (mine.length > CFG.maxSessions) delete db.sessions[mine.shift()[0]];
  for (const [k, s] of Object.entries(db.sessions)) if (s.exp < t) delete db.sessions[k];
  save(); return { token, remember: !!remember };
}
// Prüft ein Sitzungs-Token. Aktive Sitzungen werden gleitend verlängert (renewed = Cookie neu setzen).
export function sessionFromToken(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const hash = sha(token), s = Object.hasOwn(db.sessions, hash) ? db.sessions[hash] : null, t = now();
  if (!s || s.exp < t || t - s.created > CFG.sessAbsolute) { if (s) { delete db.sessions[hash]; save(); } return null; }
  const acct = db.accounts[s.acct]; if (!acct) return null;
  let renewed = false;
  if (t - s.renewed > DAY / 2) { s.renewed = t; s.exp = Math.min(s.created + CFG.sessAbsolute, t + (s.remember ? CFG.sessRemember : CFG.sessShort)); renewed = true; }
  if (t - s.last > 600e3) { s.last = t; save(); } else if (renewed) save();
  return { acct, sess: s, hash, renewed, remember: s.remember };
}
export function logout(hash) { if (Object.hasOwn(db.sessions, hash)) { delete db.sessions[hash]; save(); } revoke({ sid: hash }); }
function revoke(sel) { try { events.onRevoke && events.onRevoke(sel); } catch (e) { console.error(e); } }
export function dropSessions(acctId, exceptHash = null) {
  for (const [k, s] of Object.entries(db.sessions)) if (s.acct === acctId && k !== exceptHash) delete db.sessions[k];
  save(); revoke({ acct: acctId, except: exceptHash });
}
export function listSessions(a, curHash) {
  return Object.entries(db.sessions).filter(([, s]) => s.acct === a.id && s.exp > now()).sort((x, y) => y[1].last - x[1].last).map(([k, s]) => ({ id: s.id, ua: s.ua, created: s.created, last: s.last, remember: s.remember, current: k === curHash }));
}
export function revokeSession(a, id, curHash) {
  const e = Object.entries(db.sessions).find(([, s]) => s.acct === a.id && s.id === id); if (!e) throw new EcoError('no_session', 'Sitzung nicht gefunden.', 404);
  if (e[0] === curHash) throw new EcoError('current', 'Zum Abmelden dieses Geräts nutze „Abmelden“.');
  delete db.sessions[e[0]]; save(); revoke({ sid: e[0] }); return { ok: true };
}

// WebSocket-Anmeldung: kurzlebiges Einmal-Ticket statt Token im JavaScript (das Sitzungs-Cookie ist für Skripte unsichtbar)
const tickets = new Map();
export function wsTicket(a, hash) {
  const t = crypto.randomBytes(24).toString('base64url'); tickets.set(sha(t), { acct: a.id, sid: hash, exp: now() + 30e3 });
  for (const [k, v] of tickets) if (v.exp < now()) tickets.delete(k);
  return t;
}
export function redeemTicket(ticket) {
  if (typeof ticket !== 'string' || ticket.length > 80) return null; const k = sha(ticket), v = tickets.get(k); tickets.delete(k);
  if (!v || v.exp < now() || !Object.hasOwn(db.sessions, v.sid)) return null; const a = db.accounts[v.acct]; return a ? { id: a.id, name: a.name, sid: v.sid } : null;
}

// ---------------------------------------------------------------- Passwort ändern / vergessen / zurücksetzen
export async function changePassword(a, curHash, { current, password, confirm }, ctx = {}) {
  await requirePassword(a, current);
  password = String(password ?? ''); if (password !== String(confirm ?? '')) throw new EcoError('pw_mismatch', 'Die Passwörter stimmen nicht überein.');
  checkPassword(password, { name: a.name, email: a.email || '' });
  a.pw = await hashPw(password); save(); dropSessions(a.id, curHash);
  if (a.email) bg(sendMail({ to: a.email, ...mails.changed(a.name) }), 'changed'); return { ok: true };
}
export async function forgotPassword(email, ctx = {}) {
  email = normEmail(email);
  if (validEmail(email)) { const a = emailOwnerAny(email); if (a && !throttle(a, 'resetAt', 60e3, 5)) bg((async () => { const url = `${baseUrl(ctx.req)}/play?reset=${issueToken('reset', a, a.email)}`; await sendMail({ to: a.email, ...mails.reset(a.name, url) }); })(), 'reset'); }
  return { ok: true };       // immer dieselbe Antwort: keine Auskunft, ob die Adresse registriert ist
}
export async function resetPassword({ token, password, confirm }) {
  const r = readToken('reset', token); if (!r) throw new EcoError('bad_token', 'Der Link zum Zurücksetzen ist ungültig oder abgelaufen. Fordere einen neuen an.', 400);
  password = String(password ?? ''); if (password !== String(confirm ?? '')) throw new EcoError('pw_mismatch', 'Die Passwörter stimmen nicht überein.');
  checkPassword(password, { name: r.a.name, email: r.a.email || '' });
  const pw = await hashPw(password), again = readToken('reset', token); if (!again) throw new EcoError('bad_token', 'Der Link wurde bereits verwendet.', 400);   // Einmal-Token: Zweitverwendung im Wettlauf verhindern
  const a = r.a; delete db.tokens[r.key]; a.pw = pw;
  if (!a.emailVerified && a.email && (!Object.hasOwn(db.emails, a.email) || db.emails[a.email] === a.id)) { a.emailVerified = true; db.emails[a.email] = a.id; }   // der Link kam an dieser Adresse an
  clearFails(loginLockKey(a.email || a.name.toLowerCase())); clearFails(sha('pw|' + a.id)); save(); dropSessions(a.id);
  if (a.email) bg(sendMail({ to: a.email, ...mails.changed(a.name) }), 'changed'); return { ok: true };
}

// ---------------------------------------------------------------- Hilfen für HTTP-Schicht
export function parseCookies(h) { const o = {}; for (const part of String(h || '').split(';')) { const i = part.indexOf('='); if (i > 0) o[part.slice(0, i).trim()] = part.slice(i + 1).trim(); } return o; }
export const COOKIE = 'fp_sid', COOKIE_SECURE = '__Host-fp_sid';
export function authFromRequest(req) {
  const c = parseCookies(req.headers.cookie), tok = c[COOKIE_SECURE] || c[COOKIE], r = tok ? sessionFromToken(tok) : null; return r ? { ...r, token: tok } : null;
}
export function cleanupLoop() { purgeStale(); const t = setInterval(() => { purgeStale(); const n = now(); let ch = false; for (const [k, s] of Object.entries(db.sessions)) if (s.exp < n) { delete db.sessions[k]; ch = true; } for (const [k, v] of Object.entries(db.tokens)) if (v.exp < n) { delete db.tokens[k]; ch = true; } for (const [k, l] of Object.entries(db.locks)) if (n - l.last > DAY) { delete db.locks[k]; ch = true; } if (ch) save(); }, 10 * 60e3); t.unref(); }
