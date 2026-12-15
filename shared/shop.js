// FRACTURE POINT – Katalog: Kosmetik, Packs, Battle Pass, Missionen, Level-Kurve.
// Wird von Server (Preise/Regeln, maßgeblich) und Client (Anzeige/Darstellung) gemeinsam genutzt.
// Alle Inhalte sind eigene Entwürfe.

export const RARITY = {
  common: { name: 'Gewöhnlich', color: '#9aa7b5', order: 0, dupe: 20 },
  rare: { name: 'Selten', color: '#3aa0ff', order: 1, dupe: 60 },
  epic: { name: 'Episch', color: '#b45cff', order: 2, dupe: 150 },
  legendary: { name: 'Legendär', color: '#ffb020', order: 3, dupe: 400 },
};
export const CATS = { wskin: 'Waffen-Skins', cskin: 'Charakter-Skins', outfit: 'Outfits', charm: 'Waffenanhänger', emote: 'Emotes' };
export const SLOTS = ['wskin', 'cskin', 'outfit', 'charm', 'emote'];

// look: Darstellungsparameter für das Spiel (Farben als Hex-Zahl)
const W = (id, name, rarity, price, look, desc = '') => ({ id, cat: 'wskin', name, rarity, price, look, desc });
const C = (id, name, rarity, price, look, desc = '') => ({ id, cat: 'cskin', name, rarity, price, look, desc });
const O = (id, name, rarity, price, look, desc = '') => ({ id, cat: 'outfit', name, rarity, price, look, desc });
const H = (id, name, rarity, price, look, desc = '') => ({ id, cat: 'charm', name, rarity, price, look, desc });
const E = (id, name, rarity, price, look, desc = '') => ({ id, cat: 'emote', name, rarity, price, look, desc });

// price: null = nicht im Shop kaufbar (Standard, Battle Pass, Pack-/Belohnungs-Exklusiv)
export const ITEMS = [
  // ---- Waffen-Skins
  W('w_default', 'Werkslack', 'common', null, { base: 0x1a1c20, accent: 0x2a2e35, metal: 0.55, rough: 0.5, pattern: 'plain' }, 'Standard-Finish.'),
  W('w_slate', 'Schiefer', 'common', 350, { base: 0x4a525c, accent: 0x2b3037, metal: 0.5, rough: 0.55, pattern: 'plain' }),
  W('w_dune', 'Dünensand', 'common', 350, { base: 0xb59a6a, accent: 0x6b5a3a, metal: 0.35, rough: 0.6, pattern: 'plain' }),
  W('w_moss', 'Moos', 'common', 350, { base: 0x4d5a36, accent: 0x2b331d, metal: 0.35, rough: 0.6, pattern: 'plain' }),
  W('w_arctic', 'Polarlinie', 'rare', 900, { base: 0xdfe8ef, accent: 0x2f7fd0, metal: 0.4, rough: 0.35, pattern: 'stripes' }, 'Weißer Lack mit blauen Längsstreifen.'),
  W('w_ember', 'Glutlinie', 'rare', 900, { base: 0x24262b, accent: 0xff6a1a, metal: 0.5, rough: 0.4, pattern: 'stripes' }),
  W('w_urban', 'Stadttarn', 'rare', 900, { base: 0x6d737b, accent: 0x2c3036, metal: 0.3, rough: 0.7, pattern: 'camo' }),
  W('w_neon', 'Neonraster', 'epic', 1800, { base: 0x101418, accent: 0x18e0ff, metal: 0.7, rough: 0.3, pattern: 'hex', glow: 0.8 }, 'Leuchtendes Wabenmuster.'),
  W('w_carbon', 'Karbonader', 'epic', 1800, { base: 0x15161a, accent: 0xe02a2a, metal: 0.65, rough: 0.28, pattern: 'carbon', glow: 0.25 }),
  W('w_viper', 'Viperschuppe', 'epic', 1800, { base: 0x1d3a22, accent: 0x7cff5a, metal: 0.6, rough: 0.32, pattern: 'hex', glow: 0.3 }),
  W('w_solar', 'Sonnenbrand', 'legendary', 4000, { base: 0x3a1a05, accent: 0xffc030, metal: 0.9, rough: 0.2, pattern: 'flame', glow: 0.9 }, 'Goldene Flammen auf glühendem Metall.'),
  W('w_void', 'Leerenprisma', 'legendary', 4000, { base: 0x120a24, accent: 0xb86bff, metal: 0.95, rough: 0.15, pattern: 'hex', glow: 0.9 }),
  W('w_tempest', 'Sturmgold', 'legendary', null, { base: 0xc8a24a, accent: 0xfff0b0, metal: 1.0, rough: 0.18, pattern: 'stripes', glow: 0.5 }, 'Battle-Pass-Exklusiv (Premium).'),
  W('w_chrome', 'Gründer-Chrom', 'epic', null, { base: 0xcfd6dd, accent: 0x8a949e, metal: 1.0, rough: 0.1, pattern: 'plain' }, 'Battle-Pass-Belohnung.'),
  // ---- Charakter-Skins
  C('c_default', 'Standard-Ausrüstung', 'common', null, { suit: 0x3a4048, vest: 0x23272d, trim: 0x70808f }),
  C('c_night', 'Nachtwache', 'common', 500, { suit: 0x1d2433, vest: 0x12161f, trim: 0x4a6ea8 }),
  C('c_dune', 'Dünenläufer', 'common', 500, { suit: 0x8f7a52, vest: 0x5c4d33, trim: 0xd6c08a }),
  C('c_forest', 'Waldgeist', 'common', 500, { suit: 0x4a5a38, vest: 0x2e3822, trim: 0x9fb37a }),
  C('c_crimson', 'Purpurgarde', 'rare', 1200, { suit: 0x5a1f26, vest: 0x2a1013, trim: 0xe05a66 }),
  C('c_fox', 'Polarfuchs', 'rare', 1200, { suit: 0xc9d3db, vest: 0x7d8a95, trim: 0x2f7fd0 }),
  C('c_courier', 'Neonkurier', 'epic', 2400, { suit: 0x14181e, vest: 0x0b0e12, trim: 0x18e0ff, glow: 0.6 }),
  C('c_obsidian', 'Obsidian-Elite', 'epic', 2400, { suit: 0x0f0f12, vest: 0x1c1c22, trim: 0xb0b8c4 }),
  C('c_aurum', 'Aurum-Kommando', 'legendary', 5200, { suit: 0x24201a, vest: 0x15120d, trim: 0xffc030, glow: 0.5 }),
  C('c_vanguard', 'Vorhut-Weiß', 'legendary', null, { suit: 0xe8edf1, vest: 0x2a3340, trim: 0xffb020 }, 'Battle-Pass-Exklusiv (Premium).'),
  // ---- Outfits (Kopfbereich / Zubehör)
  O('o_default', 'Einsatzhelm', 'common', null, { head: 'helmet' }),
  O('o_beanie', 'Wollmütze', 'common', 400, { head: 'beanie', color: 0x2c3a4f }),
  O('o_cap', 'Feldkappe', 'common', 400, { head: 'cap', color: 0x4a5a38 }),
  O('o_balaclava', 'Sturmhaube', 'rare', 1000, { head: 'balaclava', color: 0x16181c }),
  O('o_headset', 'Funk-Headset', 'rare', 1000, { head: 'headset', color: 0x1a1c20, glow: 0.2 }),
  O('o_visor', 'Taktisches Visier', 'epic', 2000, { head: 'visor', color: 0x18e0ff, glow: 0.8 }),
  O('o_crown', 'Glutkrone', 'legendary', 4500, { head: 'crown', color: 0xffb020, glow: 0.9 }),
  O('o_halo', 'Prisma-Nimbus', 'legendary', null, { head: 'halo', color: 0xb86bff, glow: 1.0 }, 'Battle-Pass-Exklusiv (Premium).'),
  // ---- Waffenanhänger
  H('h_none', 'Kein Anhänger', 'common', null, { shape: 'none' }),
  H('h_dice', 'Würfel', 'common', 250, { shape: 'cube', color: 0xe8e8e8 }),
  H('h_orb', 'Glasperle', 'common', 250, { shape: 'sphere', color: 0x6ab0ff }),
  H('h_tag', 'Marke', 'rare', 700, { shape: 'tag', color: 0xc9d1d9 }),
  H('h_star', 'Stern', 'rare', 700, { shape: 'star', color: 0xffd24a }),
  H('h_skull', 'Totenkopf', 'epic', 1500, { shape: 'skull', color: 0xefe9d8 }),
  H('h_gem', 'Leerenkristall', 'epic', 1500, { shape: 'gem', color: 0xb86bff, glow: 0.9 }),
  H('h_bar', 'Goldbarren', 'legendary', 3200, { shape: 'bar', color: 0xffc030, glow: 0.4 }),
  // ---- Emotes
  E('e_wave', 'Winken', 'common', 300, { anim: 'wave' }),
  E('e_salute', 'Salut', 'common', 300, { anim: 'salute' }),
  E('e_point', 'Zeigen', 'rare', 800, { anim: 'point' }),
  E('e_flex', 'Muskelspiel', 'rare', 800, { anim: 'flex' }),
  E('e_dance', 'Siegestanz', 'epic', 1600, { anim: 'dance' }),
  E('e_spin', 'Pirouette', 'legendary', 3000, { anim: 'spin' }),
];
export const ITEM = Object.fromEntries(ITEMS.map(i => [i.id, i]));
export const DEFAULT_EQUIP = { wskin: 'w_default', cskin: 'c_default', outfit: 'o_default', charm: 'h_none', emote: 'e_wave' };
export const DEFAULT_OWNED = ['w_default', 'c_default', 'o_default', 'h_none'];

// ---------------------------------------------------------------- Packs
// Jedes Pack besteht aus Plätzen (slots). Pro Platz gelten feste, hier offen einsehbare Wahrscheinlichkeiten in % (Summe = 100).
// "Garantierte" Plätze sind einfach Plätze, deren Quoten nur höhere Seltenheiten enthalten – es gibt keine versteckten Anpassungen.
const OD = (common, rare, epic, legendary) => ({ common, rare, epic, legendary });
export const PACKS = {
  standard: { id: 'standard', name: 'Standard-Pack', price: 250, color: '#9aa7b5', desc: '3 Gegenstände.', slots: [{ n: 3, odds: OD(72, 24, 3.6, 0.4) }] },
  rare: { id: 'rare', name: 'Seltenes Pack', price: 700, color: '#3aa0ff', desc: '3 Gegenstände, davon 1 garantiert Selten oder besser.', slots: [{ n: 2, odds: OD(60, 33, 6, 1) }, { n: 1, odds: OD(0, 82, 15, 3) }] },
  epic: { id: 'epic', name: 'Episches Pack', price: 1500, color: '#b45cff', desc: '4 Gegenstände, davon 1 garantiert Episch oder besser.', slots: [{ n: 3, odds: OD(30, 50, 17, 3) }, { n: 1, odds: OD(0, 0, 83, 17) }] },
  legendary: { id: 'legendary', name: 'Legendäres Pack', price: 4500, color: '#ffb020', desc: '4 Gegenstände, davon 1 garantiert Legendär.', slots: [{ n: 3, odds: OD(10, 50, 33, 7) }, { n: 1, odds: OD(0, 0, 0, 100) }] },
};
export const packCards = p => p.slots.reduce((n, s) => n + s.n, 0);
// Doppelte Gegenstände werden automatisch in Coins umgewandelt (RARITY[...].dupe).
export const packPool = () => ITEMS.filter(i => i.price != null);

// ---------------------------------------------------------------- Level / Battle-Pass
export const LEVEL_MAX = 100;
export const levelXp = lv => 400 + lv * 60;                 // XP für Aufstieg von lv auf lv+1
export const levelReward = lv => (lv % 5 === 0 ? 200 : 60);  // Coins beim Erreichen von Level lv
export const BP_TIERS = 40, BP_XP_PER_TIER = 800;
export const PREMIUM_PRICE_CENTS = 300, PREMIUM_CURRENCY = 'eur';
export const BP_SEASON = { id: 's1', name: 'SAISON 1 · PRISMA' };
const R = (type, v, n = 1) => ({ type, v, n });   // coins | item | pack | xp
function buildBp() {
  const free = [], prem = [];
  for (let t = 1; t <= BP_TIERS; t++) { free.push(null); prem.push(null); }
  for (let t = 1; t <= BP_TIERS; t++) {
    free[t - 1] = t % 2 === 1 ? R('coins', 60 + t * 3) : null;
    prem[t - 1] = t % 4 === 0 ? R('pack', t >= 30 ? 'epic' : t >= 16 ? 'rare' : 'standard') : R('coins', 120 + t * 5);
  }
  const f = (t, r) => { free[t - 1] = r; }, p = (t, r) => { prem[t - 1] = r; };
  f(4, R('item', 'h_dice')); f(10, R('pack', 'standard')); f(14, R('item', 'e_salute')); f(20, R('item', 'w_chrome')); f(24, R('pack', 'rare')); f(30, R('item', 'c_forest')); f(36, R('coins', 400)); f(40, R('pack', 'epic'));
  p(1, R('item', 'o_beanie')); p(6, R('item', 'h_star')); p(10, R('item', 'w_ember')); p(15, R('item', 'c_crimson')); p(20, R('item', 'e_flex')); p(25, R('item', 'w_carbon')); p(30, R('item', 'c_vanguard')); p(35, R('item', 'o_halo')); p(40, R('item', 'w_tempest'));
  return { free, prem };
}
export const BP = buildBp();

// ---------------------------------------------------------------- Missionen & Herausforderungen
// stat: wird serverseitig aus dem Rundenergebnis berechnet (nie vom Client übernommen)
export const MISSION_POOL = [
  { id: 'm_win2', desc: 'Gewinne 2 Runden', stat: 'wins', goal: 2, coins: 90, xp: 200 },
  { id: 'm_rounds5', desc: 'Spiele 5 Runden', stat: 'rounds', goal: 5, coins: 70, xp: 150 },
  { id: 'm_kill8', desc: 'Erziele 8 Abschüsse', stat: 'kills', goal: 8, coins: 100, xp: 250 },
  { id: 'm_kill15', desc: 'Erziele 15 Abschüsse', stat: 'kills', goal: 15, coins: 160, xp: 400 },
  { id: 'm_head3', desc: 'Erziele 3 Kopfschüsse', stat: 'heads', goal: 3, coins: 110, xp: 250 },
  { id: 'm_mark4', desc: 'Markiere 4 Gegner mit Drohnen', stat: 'marks', goal: 4, coins: 90, xp: 200 },
  { id: 'm_rf6', desc: 'Verstärke 6 Wände', stat: 'rf', goal: 6, coins: 80, xp: 180 },
  { id: 'm_win1', desc: 'Gewinne eine Runde', stat: 'wins', goal: 1, coins: 60, xp: 120 },
];
export const CHALLENGES = [
  { id: 'ch_kill50', desc: 'Erziele insgesamt 50 Abschüsse', stat: 'kills', goal: 50, coins: 300, xp: 500 },
  { id: 'ch_kill250', desc: 'Erziele insgesamt 250 Abschüsse', stat: 'kills', goal: 250, coins: 900, xp: 1500 },
  { id: 'ch_win10', desc: 'Gewinne 10 Runden', stat: 'wins', goal: 10, coins: 400, xp: 600 },
  { id: 'ch_head25', desc: 'Erziele 25 Kopfschüsse', stat: 'heads', goal: 25, coins: 500, xp: 800 },
  { id: 'ch_mark20', desc: 'Markiere 20 Gegner mit Drohnen', stat: 'marks', goal: 20, coins: 400, xp: 600 },
  { id: 'ch_rounds40', desc: 'Spiele 40 Runden', stat: 'rounds', goal: 40, coins: 600, xp: 1000 },
];
export const ROUND_COINS = { win: 100, loss: 50 };
export const ROUND_XP = { win: 220, loss: 120, kill: 15 };
export const MAX_ROUND_AWARDS_PER_MATCH = 12;

// Profilbilder (werden im Client als Vektorgrafik gezeichnet; gespeichert wird nur die ID)
export const AVATARS = Array.from({ length: 12 }, (_, i) => 'a' + (i + 1));
export const DEFAULT_AVATAR = 'a1';
