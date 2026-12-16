// STRYKE – Konten, Coins, Shop, Packs, Battle Pass, Missionen (alles serverseitig maßgeblich)
import { db, save } from './db.js';
import { AVATARS, DEFAULT_AVATAR, ITEM, ITEMS, PACKS, RARITY, SLOTS, DEFAULT_EQUIP, DEFAULT_OWNED, BP, BP_TIERS, BP_XP_PER_TIER, BP_SEASON, LEVEL_MAX, levelXp, levelReward,
  MISSION_POOL, CHALLENGES, ROUND_COINS, ROUND_XP, MAX_ROUND_AWARDS_PER_MATCH, PREMIUM_PRICE_CENTS, PREMIUM_CURRENCY, packPool } from '../shared/shop.js';
import { sanitize as sanitizeSettings } from '../shared/settings.js';

export class EcoError extends Error { constructor(code, msg, status = 400) { super(msg); this.code = code; this.status = status; } }
// Zufall über WebCrypto (läuft identisch in Node und im Browser – die Wirtschaft kann auch im lokalen Browser-Modus laufen)
const rndBytes = n => globalThis.crypto.getRandomValues(new Uint8Array(n));
const hex = a => Array.from(a, b => b.toString(16).padStart(2, '0')).join('');
function randInt(min, max) {   // gleichverteilt in [min, max), ohne Modulo-Verzerrung
  const range = max - min, lim = Math.floor(4294967296 / range) * range; let x;
  do { x = globalThis.crypto.getRandomValues(new Uint32Array(1))[0]; } while (x >= lim);
  return min + (x % range);
}
const now = () => Date.now();
const STARTER_COINS = 250;
export const DAILY_ROUND_COIN_CAP = 1500;   // Schutz vor Coin-Farming (AFK/Bot-Runden): max. Coins aus Runden pro Tag (UTC)

// ---------------------------------------------------------------- Konten (Anmeldung/Sitzungen/Passwörter: siehe auth.js)
export const cleanName = n => String(n || '').trim().replace(/\s+/g, ' ');
export const validName = n => /^[A-Za-z0-9ÄÖÜäöüß_\- ]{3,16}$/.test(n);
const RESERVED = new Set(['admin', 'administrator', 'system', 'server', 'moderator', 'support', 'staff', 'root', 'gast', 'stryke', 'guest', 'spieler', 'fracturepoint', 'fracture point']);
export const reservedName = n => RESERVED.has(n.toLowerCase());

// Legt ein neues Konto mit Startwerten an. pw ist ein fertiger Passwort-Hash-Datensatz (auth.js), email wird dort geprüft.
export function createAccount(name, pw, email = null) {
  const key = name.toLowerCase(); if (Object.hasOwn(db.names, key)) throw new EcoError('name_taken', 'Dieser Benutzername ist bereits vergeben.', 409);
  const id = 'a_' + hex(rndBytes(8));
  const acct = { id, name, email, emailVerified: false, avatar: DEFAULT_AVATAR, pw, created: now(), lastLogin: null, coins: STARTER_COINS, xp: 0, level: 1, inv: [...DEFAULT_OWNED], equip: { ...DEFAULT_EQUIP },
    bp: { season: BP_SEASON.id, xp: 0, premium: false, free: [], prem: [] }, tokens: {}, stats: { kills: 0, heads: 0, wins: 0, rounds: 0, marks: 0, rf: 0, mp: 0, mw: 0, ml: 0 },
    mis: { day: '', list: [] }, chal: {}, rids: {}, log: [] };
  db.accounts[id] = acct; db.names[key] = id; log(acct, 'start', STARTER_COINS); save();
  return acct;
}
// Spieler-Einstellungen (Steuerung, Empfindlichkeit, Grafik, Audio) gehören zum Konto und werden serverseitig geprüft und gespeichert.
// patch = teilweises Objekt; null/{} setzt alles auf Standard zurück (reset).
export function setSettings(a, patch, reset = false) {
  const clean = sanitizeSettings(patch);
  a.settings = reset ? {} : { ...(a.settings || {}), ...clean };
  if (reset && Object.keys(clean).length) a.settings = clean;
  save(); return a.settings;
}
export function setAvatar(a, id) {
  if (!AVATARS.includes(id)) throw new EcoError('bad_avatar', 'Unbekanntes Profilbild.'); a.avatar = id; save(); return { avatar: id };
}
export const accountById = id => (Object.hasOwn(db.accounts, id) ? db.accounts[id] : null);

// ---------------------------------------------------------------- Hilfen
function log(a, what, delta, extra) { a.log.push({ t: now(), what, d: delta, ...(extra ? { x: extra } : {}) }); if (a.log.length > 60) a.log.shift(); }
function addCoins(a, n, what) { a.coins += n; log(a, what, n); }
const owns = (a, id) => a.inv.includes(id);
function giveItem(a, id) { if (owns(a, id)) { const c = RARITY[ITEM[id].rarity].dupe; addCoins(a, c, 'dupe:' + id); return { id, dupe: true, refund: c }; } a.inv.push(id); return { id, dupe: false, refund: 0 }; }
// Idempotenz: dieselbe Anfrage-ID (rid) wird nie zweimal ausgeführt, die erste Antwort wird wiederholt
function once(a, rid, fn) {
  if (typeof rid !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{7,63}$/.test(rid)) throw new EcoError('bad_rid', 'Ungültige Anfrage-ID.');
  if (Object.hasOwn(a.rids, rid)) return { ...a.rids[rid], repeated: true };
  const res = fn(); a.rids[rid] = res; const keys = Object.keys(a.rids); if (keys.length > 120) delete a.rids[keys[0]]; save(); return res;
}

// ---------------------------------------------------------------- Level / BP
export function addXp(a, xp) {
  const out = { levelUps: [], coins: 0 }; if (xp <= 0) return out;
  a.xp += xp;
  while (a.level < LEVEL_MAX && a.xp >= levelXp(a.level)) { a.xp -= levelXp(a.level); a.level++; const c = levelReward(a.level); addCoins(a, c, 'level:' + a.level); out.levelUps.push({ level: a.level, coins: c }); out.coins += c; }
  if (a.level >= LEVEL_MAX) a.xp = 0;
  if (a.bp.season === BP_SEASON.id) a.bp.xp = Math.min(BP_TIERS * BP_XP_PER_TIER, a.bp.xp + xp);
  return out;
}
const bpTier = a => Math.min(BP_TIERS, Math.floor(a.bp.xp / BP_XP_PER_TIER));

function grant(a, r) {
  if (r.type === 'coins') { addCoins(a, r.v, 'bp'); return { type: 'coins', v: r.v }; }
  if (r.type === 'item') return { type: 'item', ...giveItem(a, r.v) };
  if (r.type === 'pack') { a.tokens[r.v] = (a.tokens[r.v] || 0) + (r.n || 1); return { type: 'pack', v: r.v, n: r.n || 1 }; }
  throw new Error('reward');
}
export function claimBp(a, track, tier) {
  tier = tier | 0; if (!(tier >= 1 && tier <= BP_TIERS)) throw new EcoError('bad_tier', 'Ungültige Stufe.');
  if (track !== 'free' && track !== 'prem') throw new EcoError('bad_track', 'Ungültige Spur.');
  if (tier > bpTier(a)) throw new EcoError('locked', 'Stufe noch nicht erreicht.');
  if (track === 'prem' && !a.bp.premium) throw new EcoError('need_premium', 'Dafür wird der Premium-Pass benötigt.', 402);
  const claimed = a.bp[track]; if (claimed.includes(tier)) throw new EcoError('claimed', 'Bereits abgeholt.', 409);
  const r = BP[track][tier - 1]; if (!r) throw new EcoError('empty', 'Keine Belohnung auf dieser Stufe.');
  claimed.push(tier); const g = grant(a, r); save(); return { reward: g, profile: profile(a) };
}
export function claimAllBp(a) {
  const got = []; const t = bpTier(a);
  for (const track of ['free', 'prem']) { if (track === 'prem' && !a.bp.premium) continue; for (let i = 1; i <= t; i++) if (BP[track][i - 1] && !a.bp[track].includes(i)) { a.bp[track].push(i); got.push({ track, tier: i, ...grant(a, BP[track][i - 1]) }); } }
  save(); return { rewards: got, profile: profile(a) };
}

// ---------------------------------------------------------------- Missionen
const dayKey = (d = new Date()) => d.toISOString().slice(0, 10);
function seeded(str) { let h = 2166136261; for (const c of str) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; }; }
function ensureMissions(a) {
  const d = dayKey(); if (a.mis.day === d && a.mis.list.length) return;
  const rnd = seeded(d + a.id), pool = [...MISSION_POOL], pick = [];
  while (pick.length < 3 && pool.length) {
    const m = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
    if (!pick.some(p => MISSION_POOL.find(x => x.id === p.id).stat === m.stat)) pick.push({ id: m.id, prog: 0, claimed: false });   // jede Mission zählt eine andere Statistik
  }
  a.mis = { day: d, list: pick };
}
function addProgress(a, round) {
  ensureMissions(a);
  for (const m of a.mis.list) { const def = MISSION_POOL.find(x => x.id === m.id); if (def && !m.claimed) m.prog = Math.min(def.goal, m.prog + (round[def.stat] || 0)); }
  for (const k of Object.keys(a.stats)) a.stats[k] += round[k] || 0;
}
export function claimMission(a, id) {
  ensureMissions(a); const m = a.mis.list.find(x => x.id === id), def = MISSION_POOL.find(x => x.id === id);
  if (!m || !def) throw new EcoError('no_mission', 'Mission nicht gefunden.', 404);
  if (m.claimed) throw new EcoError('claimed', 'Bereits abgeholt.', 409); if (m.prog < def.goal) throw new EcoError('not_done', 'Mission noch nicht abgeschlossen.');
  m.claimed = true; addCoins(a, def.coins, 'mission:' + id); const lv = addXp(a, def.xp); save(); return { coins: def.coins, xp: def.xp, levelUps: lv.levelUps, profile: profile(a) };
}
export function claimChallenge(a, id) {
  const def = CHALLENGES.find(x => x.id === id); if (!def) throw new EcoError('no_chal', 'Herausforderung nicht gefunden.', 404);
  if (a.chal[id]) throw new EcoError('claimed', 'Bereits abgeholt.', 409); if ((a.stats[def.stat] || 0) < def.goal) throw new EcoError('not_done', 'Noch nicht abgeschlossen.');
  a.chal[id] = true; addCoins(a, def.coins, 'chal:' + id); const lv = addXp(a, def.xp); save(); return { coins: def.coins, xp: def.xp, levelUps: lv.levelUps, profile: profile(a) };
}

// ---------------------------------------------------------------- Shop
export function buy(a, itemId, rid) {
  return once(a, rid, () => {
    const it = ITEM[itemId]; if (!it) throw new EcoError('no_item', 'Gegenstand existiert nicht.', 404);
    if (it.price == null) throw new EcoError('not_for_sale', 'Dieser Gegenstand ist nicht kaufbar.');
    if (owns(a, itemId)) throw new EcoError('owned', 'Du besitzt diesen Gegenstand bereits.', 409);
    if (a.coins < it.price) throw new EcoError('coins', 'Nicht genug Coins.', 402);
    a.coins -= it.price; log(a, 'buy:' + itemId, -it.price); a.inv.push(itemId); return { item: itemId, price: it.price, coins: a.coins };
  });
}
// Fairer Zufall: kryptografisch, Quoten je Platz aus shared/shop.js (werden dem Spieler vor dem Kauf angezeigt)
function rollRarity(odds) {
  const order = Object.keys(RARITY); const tot = order.reduce((x, r) => x + odds[r], 0);
  let x = randInt(0, 1_000_000) / 1_000_000 * tot; for (const r of order) { if (odds[r] > 0 && x < odds[r]) return r; x -= odds[r]; }
  return order.reverse().find(r => odds[r] > 0);
}
function drawCards(pack) {
  const pool = packPool(), cards = [];
  for (const slot of pack.slots) for (let i = 0; i < slot.n; i++) { const rar = rollRarity(slot.odds), l = pool.filter(it => it.rarity === rar); cards.push(l[randInt(0, l.length)].id); }
  return cards;
}
export function openPack(a, packId, rid, useToken) {
  return once(a, rid, () => {
    const pack = PACKS[packId]; if (!pack) throw new EcoError('no_pack', 'Pack existiert nicht.', 404);
    if (useToken) { if (!(a.tokens[packId] > 0)) throw new EcoError('no_token', 'Kein Pack dieser Art im Inventar.', 409); a.tokens[packId]--; }
    else { if (a.coins < pack.price) throw new EcoError('coins', 'Nicht genug Coins.', 402); a.coins -= pack.price; log(a, 'pack:' + packId, -pack.price); }
    const cards = drawCards(pack).map(id => giveItem(a, id));
    return { pack: packId, cards, coins: a.coins };
  });
}
export function equip(a, slot, itemId) {
  if (!SLOTS.includes(slot)) throw new EcoError('bad_slot', 'Ungültiger Slot.'); const it = ITEM[itemId];
  if (!it || it.cat !== slot) throw new EcoError('bad_item', 'Gegenstand passt nicht zum Slot.'); if (!owns(a, itemId)) throw new EcoError('not_owned', 'Du besitzt diesen Gegenstand nicht.', 403);
  a.equip[slot] = itemId; save(); return { equip: a.equip };
}
export const loadoutById = id => (db.accounts[id] ? { ...db.accounts[id].equip } : null);

// ---------------------------------------------------------------- Premium-Pass (nur nach verifizierter Zahlung)
export function grantPremium(acctId, paymentId, info = {}) {
  const a = db.accounts[acctId]; if (!a) throw new EcoError('no_acct', 'Konto nicht gefunden.', 404);
  if (db.payments[paymentId]) return { already: true, acct: db.payments[paymentId].acct };   // idempotent (Webhook + Rückkehr-Seite)
  db.payments[paymentId] = { acct: acctId, at: now(), product: 'battlepass:' + BP_SEASON.id, cents: PREMIUM_PRICE_CENTS, ...info };
  a.bp.premium = true; log(a, 'premium', 0, paymentId); save(); return { already: false, acct: acctId };
}

// ---------------------------------------------------------------- Rundenbelohnung (vom Spielserver aufgerufen, nie vom Client)
const matchCounts = new Map();
export function awardRound(acctId, key, info) {
  const a = db.accounts[acctId]; if (!a) return null;
  if (db.awards[key]) return null;                                              // pro Konto+Runde nur einmal
  const mk = key.split('|')[0] + '|' + acctId; const n = (matchCounts.get(mk) || 0) + 1; if (n > MAX_ROUND_AWARDS_PER_MATCH) return null;
  matchCounts.set(mk, n); if (matchCounts.size > 5000) matchCounts.delete(matchCounts.keys().next().value);
  db.awards[key] = now(); const ks = Object.keys(db.awards); if (ks.length > 20000) for (const k of ks.slice(0, 5000)) delete db.awards[k];
  const kills = Math.max(0, Math.min(30, info.kills | 0));
  const day = new Date().toISOString().slice(0, 10); if (!a.earn || a.earn.day !== day) a.earn = { day, coins: 0 };
  const want = info.won ? ROUND_COINS.win : ROUND_COINS.loss, coins = Math.max(0, Math.min(want, DAILY_ROUND_COIN_CAP - a.earn.coins)); a.earn.coins += coins;
  const xp = (info.won ? ROUND_XP.win : ROUND_XP.loss) + kills * ROUND_XP.kill;
  if (coins) addCoins(a, coins, info.won ? 'round_win' : 'round_loss');
  addProgress(a, { rounds: 1, wins: info.won ? 1 : 0, kills, heads: Math.min(kills, info.heads | 0), marks: Math.min(20, info.marks | 0), rf: Math.min(20, info.rf | 0) });
  const lv = addXp(a, xp); save();
  return { coins, xp, levelUps: lv.levelUps, total: a.coins, level: a.level };
}

// Matchergebnis (Sieg/Niederlage) – nur vom Spielserver beim regulären Matchende, pro Konto und Match einmalig
export function recordMatch(acctId, key, info) {
  const a = db.accounts[acctId]; if (!a || db.awards[key]) return null;
  db.awards[key] = now(); a.stats.mp++; if (info.won) a.stats.mw++; else a.stats.ml++; save(); return { mw: a.stats.mw, ml: a.stats.ml };
}

// ---------------------------------------------------------------- Profil-Ansicht für den Client
const maskEmail = e => { if (!e) return null; const [l, d] = e.split('@'); return (l.length <= 2 ? l[0] : l.slice(0, 2)) + '***@' + d; };
export function profile(a) {
  ensureMissions(a);
  return { id: a.id, name: a.name, avatar: a.avatar || DEFAULT_AVATAR, settings: a.settings || {}, email: maskEmail(a.email), emailVerified: !!a.emailVerified, created: a.created, level: a.level, xp: a.xp, xpNext: a.level >= LEVEL_MAX ? 0 : levelXp(a.level), coins: a.coins, inv: a.inv, equip: a.equip, tokens: a.tokens,
    bp: { season: BP_SEASON.id, xp: a.bp.xp, tier: bpTier(a), premium: a.bp.premium, free: a.bp.free, prem: a.bp.prem },
    missions: a.mis.list.map(m => { const d = MISSION_POOL.find(x => x.id === m.id); return { id: m.id, desc: d.desc, goal: d.goal, prog: m.prog, coins: d.coins, xp: d.xp, claimed: m.claimed }; }),
    challenges: CHALLENGES.map(c => ({ id: c.id, desc: c.desc, goal: c.goal, prog: Math.min(c.goal, a.stats[c.stat] || 0), coins: c.coins, xp: c.xp, claimed: !!a.chal[c.id] })),
    stats: a.stats };
}
export const premiumInfo = { cents: PREMIUM_PRICE_CENTS, currency: PREMIUM_CURRENCY };
