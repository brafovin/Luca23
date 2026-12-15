// Prüft Konto-/Shop-/Pack-/Battle-Pass-/Zahlungslogik serverseitig. Aufruf: node tools/economycheck.js
import os from 'os'; import path from 'path'; import fs from 'fs'; import crypto from 'crypto';
process.env.FP_DB = path.join(os.tmpdir(), 'fp_eco_test_' + process.pid + '.json');
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_secret';
const eco = await import('../server/economy.js'); const pay = await import('../server/pay.js'); const { db } = await import('../server/db.js');
const S = await import('../shared/shop.js');
let fails = 0; const ok = (c, m) => { console.log((c ? ' ok   ' : ' FAIL ') + m); if (!c) fails++; };
const throws = (fn, code) => { try { fn(); return false; } catch (e) { return e.code === code; } };
const rid = () => crypto.randomBytes(8).toString('hex');

// ---- Konto
const PW = { alg: 'scrypt', N: 16384, r: 8, p: 1, len: 64, salt: 'x', hash: 'y' };   // Passwort-Prüfung steht in tools/authcheck.js
const a = eco.createAccount('TestPilot', PW, 'pilot@example.com'); const profile = eco.profile(a);
ok(a.name === 'TestPilot' && profile.coins === 250 && profile.avatar === 'a1', 'Konto angelegt, Startguthaben 250 Coins');
ok(throws(() => eco.createAccount('testpilot', PW), 'name_taken'), 'Name nur einmal vergeben (ohne Groß/Klein)');
ok(!JSON.stringify(profile).includes('pilot@example.com') && profile.email === 'pi***@example.com', 'Profil enthält die E-Mail nur maskiert, nie den Passwort-Hash');
ok(!('pw' in profile), 'Profil enthält keinen Passwort-Hash');

// ---- Shop
a.coins = 1000;
const r1 = rid(); const b1 = eco.buy(a, 'w_slate', r1);
ok(b1.coins === 650 && a.inv.includes('w_slate'), 'Kauf zieht Preis ab (350)');
ok(eco.buy(a, 'w_slate', r1).repeated && a.coins === 650, 'Wiederholte Anfrage-ID bucht nicht doppelt');
ok(throws(() => eco.buy(a, 'w_slate', rid()), 'owned') && a.coins === 650, 'Doppelkauf desselben Gegenstands verhindert');
ok(throws(() => eco.buy(a, 'w_solar', rid()), 'coins') && !a.inv.includes('w_solar'), 'Zu wenig Coins: kein Kauf');
ok(throws(() => eco.buy(a, 'w_tempest', rid()), 'not_for_sale'), 'Exklusive Gegenstände nicht kaufbar');
ok(throws(() => eco.buy(a, 'gibtsnicht', rid()), 'no_item'), 'Unbekannter Gegenstand');
ok(throws(() => eco.buy(a, 'w_dune', 'kurz'), 'bad_rid'), 'Ungültige Anfrage-ID abgelehnt');
ok(eco.equip(a, 'wskin', 'w_slate').equip.wskin === 'w_slate', 'Ausrüsten eines besessenen Skins');
ok(throws(() => eco.equip(a, 'wskin', 'w_dune'), 'not_owned'), 'Nicht besessenen Skin ausrüsten verhindert');
ok(throws(() => eco.equip(a, 'cskin', 'w_slate'), 'bad_item'), 'Falscher Slot abgelehnt');

// ---- Packs: Quoten und Garantien statistisch prüfen
const N = 3000; const order = Object.keys(S.RARITY);
for (const pk of Object.values(S.PACKS)) {
  const cards = S.packCards(pk); const per = pk.slots.map(() => Object.fromEntries(order.map(o => [o, 0]))); let sizeOk = true;
  for (let i = 0; i < N; i++) {
    const acct = { coins: pk.price, inv: [], tokens: {}, rids: {}, log: [] };   // leichtes Konto-Objekt (kein scrypt je Durchlauf)
    const res = eco.openPack(acct, pk.id, rid(), false); if (res.cards.length !== cards) sizeOk = false;
    let k = 0; pk.slots.forEach((sl, si) => { for (let j = 0; j < sl.n; j++) per[si][S.ITEM[res.cards[k++].id].rarity]++; });
  }
  ok(sizeOk, `${pk.name}: immer ${cards} Karten`);
  pk.slots.forEach((sl, si) => { const tot = N * sl.n; const dev = Math.max(...order.map(o => Math.abs(per[si][o] / tot * 100 - sl.odds[o])));
    ok(dev < 1.6, `${pk.name} Platz-Gruppe ${si + 1}: ${order.map(o => (per[si][o] / tot * 100).toFixed(1)).join('/')} (Soll ${order.map(o => sl.odds[o]).join('/')})`); });
}
a.coins = 100; ok(throws(() => eco.openPack(a, 'standard', rid(), false), 'coins'), 'Pack ohne genug Coins abgelehnt');
a.coins = 250; const pr = rid(); eco.openPack(a, 'standard', pr, false); const c0 = a.coins; eco.openPack(a, 'standard', pr, false);
ok(a.coins === c0, 'Pack-Öffnen ist idempotent (keine zweite Abbuchung)');

// ---- Levels / Battle Pass / Belohnungen
const b = eco.createAccount('BPTester', PW);
const aw = eco.awardRound(b.id, 'm1|1|' + b.id, { won: true, kills: 3, heads: 1, marks: 0, rf: 2 });
ok(aw && aw.coins === 100 && b.coins === 350, 'Siegrunde: +100 Coins');
ok(eco.awardRound(b.id, 'm1|1|' + b.id, { won: true, kills: 3 }) === null && b.coins === 350, 'Dieselbe Runde zählt nur einmal');
const lo = eco.awardRound(b.id, 'm1|2|' + b.id, { won: false, kills: 0 }); ok(lo.coins === 50, 'Niederlage: +50 Coins');
let capped = 0; for (let r = 3; r < 30; r++) if (eco.awardRound(b.id, 'm1|' + r + '|' + b.id, { won: false, kills: 0 })) capped++;
ok(capped === 10, `Max. 12 belohnte Runden pro Match (weitere ${capped} + 2 = ${capped + 2})`);
b.bp.xp = 0; b.xp = 0; b.level = 1;
const lv = eco.addXp(b, 460); ok(b.level === 2 && lv.levelUps[0].coins === 60, 'Levelaufstieg gibt Coins');
b.bp.xp = 1700; ok(throws(() => eco.claimBp(b, 'free', 5), 'locked'), 'Stufe noch nicht erreicht');
const cf = eco.claimBp(b, 'free', 1); ok(cf.reward.type === 'coins', 'Freie Belohnung abgeholt (Stufe 1)');
ok(throws(() => eco.claimBp(b, 'free', 1), 'claimed'), 'Belohnung nur einmal abholbar');
ok(throws(() => eco.claimBp(b, 'prem', 1), 'need_premium'), 'Premium-Spur ohne Premium gesperrt');
// ---- Zahlung / Webhook
const body = id => JSON.stringify({ type: 'checkout.session.completed', data: { object: { id, object: 'checkout.session', payment_status: 'paid', amount_total: 300, currency: 'eur', metadata: { acct: b.id, product: 'battlepass:' + S.BP_SEASON.id } } } });
const sign = (raw, secret = 'whsec_test_secret', t = Math.floor(Date.now() / 1000)) => `t=${t},v1=${crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`;
const raw1 = body('cs_test_AAAAAAAAAAAA');
ok(throws(() => pay.handleWebhook(raw1, sign(raw1, 'falsches_secret')), 'sig') && !b.bp.premium, 'Webhook mit falscher Signatur abgelehnt');
ok(throws(() => pay.handleWebhook(raw1, sign(raw1, undefined, 1000)), 'sig_old') && !b.bp.premium, 'Veraltete Signatur (Replay) abgelehnt');
ok(throws(() => pay.handleWebhook(raw1 + ' ', sign(raw1)), 'sig') && !b.bp.premium, 'Manipulierter Body abgelehnt');
const bad = JSON.stringify({ type: 'checkout.session.completed', data: { object: { id: 'cs_test_BBBBBBBBBBBB', object: 'checkout.session', payment_status: 'paid', amount_total: 100, currency: 'eur', metadata: { acct: b.id, product: 'battlepass:' + S.BP_SEASON.id } } } });
ok(throws(() => pay.handleWebhook(bad, sign(bad)), 'amount') && !b.bp.premium, 'Falscher Betrag schaltet nicht frei');
const unpaid = raw1.replace('"paid"', '"unpaid"').replace('cs_test_AAAAAAAAAAAA', 'cs_test_CCCCCCCCCCCC');
ok(pay.handleWebhook(unpaid, sign(unpaid)).ignored === 'unpaid' && !b.bp.premium, 'Unbezahlte Sitzung wird ignoriert');
ok(pay.handleWebhook(raw1, sign(raw1)).ok && b.bp.premium, 'Gültiger Webhook schaltet Premium frei');
const bal = b.coins; ok(pay.handleWebhook(raw1, sign(raw1)).ok && Object.keys(db.payments).length === 1, 'Zahlung wird nicht doppelt verbucht (idempotent)');
const cp = eco.claimBp(b, 'prem', 1); ok(cp.reward.type === 'item' && b.inv.includes('o_beanie'), 'Premium-Belohnung (Stufe 1: Wollmütze) abholbar');
const all = eco.claimAllBp(b); ok(all.rewards.length > 0 && b.coins >= bal, 'Alle verfügbaren Belohnungen abholen');
// ---- Missionen
const m = eco.profile(b).missions; ok(m.length === 3, '3 tägliche Missionen');
const open = b.mis.list.find(x => x.prog < S.MISSION_POOL.find(d => d.id === x.id).goal) || (b.mis.list[0].prog = 0, b.mis.list[0]);
ok(throws(() => eco.claimMission(b, open.id), 'not_done'), 'Unfertige Mission nicht abholbar');
const def = S.MISSION_POOL.find(x => x.id === open.id); open.prog = def.goal; const cm = eco.claimMission(b, def.id);
ok(cm.coins === def.coins && throws(() => eco.claimMission(b, def.id), 'claimed'), 'Mission abholen, nur einmal');

// ---- Match-Statistik (Sieg/Niederlage)
const mk = eco.createAccount('MatchTester', PW); ok(eco.recordMatch(mk.id, 'mx|m|' + mk.id, { won: true }).mw === 1, 'Matchsieg gezählt');
ok(eco.recordMatch(mk.id, 'mx|m|' + mk.id, { won: true }) === null && mk.stats.mw === 1, 'Dasselbe Match zählt nur einmal');
eco.recordMatch(mk.id, 'my|m|' + mk.id, { won: false }); ok(mk.stats.mw === 1 && mk.stats.ml === 1 && mk.stats.mp === 2 && eco.profile(mk).stats.ml === 1, 'Niederlage gezählt, Profil zeigt Statistik');
ok(throws(() => eco.setAvatar(mk, 'zzz'), 'bad_avatar') && eco.setAvatar(mk, 'a5').avatar === 'a5', 'Profilbild nur aus der Liste wählbar');

// ---- Persistenz
const { flush } = await import('../server/db.js'); flush();
const saved = JSON.parse(fs.readFileSync(process.env.FP_DB, 'utf8'));
ok(saved.accounts[b.id].bp.premium === true && saved.accounts[b.id].inv.includes('o_beanie'), 'Premium + Inventar dauerhaft in der Datei gespeichert');
fs.rmSync(process.env.FP_DB, { force: true });
console.log(fails ? `${fails} Prüfung(en) fehlgeschlagen` : 'alle Prüfungen bestanden'); process.exit(fails ? 1 : 0);
