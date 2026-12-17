// STRYKE – Hauptmenü: Profil, Spielen/Gruppe, Operatoren, Shop, Packs, Inventar, Battle Pass, Missionen
import { OPERATORS, WEAPONS, GADGETS, opsOfTeam } from '../shared/data.js';
import { AVATARS, ITEMS, ITEM, CATS, SLOTS, RARITY, PACKS, packCards, BP, BP_TIERS, BP_XP_PER_TIER, BP_SEASON, PREMIUM_PRICE_CENTS, DEFAULT_EQUIP } from '../shared/shop.js';
import { itemIcon, packIcon, avatarIcon } from './icons.js';
import { strength } from './login.js';
import { api } from './api.js';
import { esc, el } from './hud.js';

const COIN = '<i class="coin"></i>';
const fmt = n => Number(n).toLocaleString('de-DE');
const eur = c => (c / 100).toFixed(2).replace('.', ',') + ' €';
const SHOP_CATS = [['all', 'Alle'], ['wskin', 'Waffen-Skins'], ['cskin', 'Charakter-Skins'], ['outfit', 'Outfits'], ['charm', 'Anhänger'], ['emote', 'Emotes'], ['pack', 'Packs']];
const TABS = [['play', 'Spielen'], ['ops', 'Operatoren'], ['shop', 'Shop'], ['inv', 'Inventar'], ['bp', 'Battle Pass'], ['mis', 'Missionen'], ['prof', 'Profil']];

export class Menu {
  constructor(ui, opts) {
    this.ui = ui; this.o = opts; this.tab = 'play'; this.shopCat = 'all'; this.invCat = 'wskin'; this.sel = null; this.opSide = 0; this.opSel = null; this.busy = false;
    this.preview = {}; this.node = null; this.lobby = null;
    api.onChange(() => { if (this.node) { if (this.tab === 'prof' && document.activeElement && document.activeElement.closest && document.activeElement.closest('.psec')) { this.renderTop(); return; } this.renderTop(); if (this.tab !== 'play' && this.tab !== 'ops') this.renderTab(true); this.syncLobby(); } });
  }
  setLobby(l) { this.lobby = l; this.syncLobby(); }
  loadout() { return { ...DEFAULT_EQUIP, ...((api.profile && api.profile.equip) || {}), ...this.preview }; }
  syncLobby() { if (this.lobby) { try { this.lobby.setLoadout(this.loadout()); } catch (e) { console.error(e); } } }
  toast(msg, kind = '') { const t = el('div', 'toast ' + kind); t.innerHTML = msg; document.body.appendChild(t); setTimeout(() => t.classList.add('out'), 3200); setTimeout(() => t.remove(), 3800); }

  // ------------------------------------------------------------ Gerüst
  show(err) {
    this.err = err || '';
    const n = el('div', 'home'); this.node = n; this.ui.put('menu', n);
    n.innerHTML = `<div class="topbar"></div><div class="bnr"></div><div class="tabbody"></div><div class="botbar"></div>`;
    this.renderTop(); this.renderTab(); this.renderBot();
    if (this.lobby) { this.lobby.show(true); this.syncLobby(); const f = this.o.settings.prefOp && this.o.settings.prefOp[this.opSide]; if (f) this.lobby.setOperator(f, this.opSide); }
  }
  hide() { if (this.node) { this.node.remove(); this.node = null; } }
  go(tab) { this.tab = tab; this.sel = null; this.preview = {}; this.syncLobby(); this.renderTop(); this.renderTab(); }
  get p() { return api.profile; }
  need() { return !this.p; }

  renderTop() {
    const t = this.node && this.node.querySelector('.topbar'); if (!t) return; const p = this.p;
    t.innerHTML = `<div class="brand">STRYKE</div>
      <nav>${TABS.filter(t => t[0] !== 'prof').map(([id, nm]) => `<button class="nav ${this.tab === id ? 'on' : ''}" data-tab="${id}">${nm}</button>`).join('')}</nav>
      <div class="acct">${p && api.local ? '<span class="lokal" title="Kein Spielserver verbunden: Dein Fortschritt (Coins, Shop, Battle Pass, Missionen) wird nur in diesem Browser gespeichert. Für Konten, Mehrspieler und den Premium-Kauf das Spiel über die Startdatei starten.">LOKAL</span>' : ''}${p ? `<div class="coins" title="Coins">${COIN}<b>${fmt(p.coins)}</b></div>
        <button class="prof ${this.tab === 'prof' ? 'on' : ''}" data-act="profile" title="Profil"><img src="${avatarIcon(p.avatar || 'a1', 40)}" width="30" height="30" alt=""><span class="lv">${p.level}</span><span class="pn">${esc(p.name)}</span></button>`
        : `<button class="primary sm" data-act="login">${api.available === false ? 'Offline-Modus' : 'Anmelden'}</button>`}
        <button class="ico" data-act="settings" title="Einstellungen">⚙</button></div>`;
    t.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => this.go(b.dataset.tab));
    t.querySelector('[data-act="settings"]').onclick = () => this.o.settingsPanel();
    const lg = t.querySelector('[data-act="login"]'); if (lg) lg.onclick = () => this.o.loginScreen();
    const pr = t.querySelector('[data-act="profile"]'); if (pr) pr.onclick = () => this.go('prof');
    this.renderBanner(); this.renderBot();
  }
  renderBot() {
    const b = this.node && this.node.querySelector('.botbar'); if (!b) return; const p = this.p;
    if (!p) { b.innerHTML = `<div class="hint">${api.available === false ? 'Konto, Shop und Battle Pass benötigen den Spielserver (<code>npm start</code>). Hier kannst du Solo gegen Bots spielen.' : 'Melde dich an, um Coins, Level, Shop und Battle Pass zu nutzen. Als Gast kannst du trotzdem spielen.'}</div>`; return; }
    const lvPct = p.xpNext ? Math.min(100, p.xp / p.xpNext * 100) : 100, inTier = p.bp.xp - p.bp.tier * BP_XP_PER_TIER, bpPct = p.bp.tier >= BP_TIERS ? 100 : inTier / BP_XP_PER_TIER * 100;
    b.innerHTML = `<div class="bar"><span>LEVEL ${p.level}</span><div class="track"><i style="width:${lvPct}%"></i></div><em>${fmt(p.xp)} / ${fmt(p.xpNext)} XP</em></div>
      <div class="bar bp"><span>BATTLE PASS · STUFE ${p.bp.tier}${p.bp.premium ? ' · <u>PREMIUM</u>' : ''}</span><div class="track"><i style="width:${bpPct}%"></i></div><em>${p.bp.tier >= BP_TIERS ? 'MAX' : fmt(inTier) + ' / ' + fmt(BP_XP_PER_TIER) + ' XP'}</em></div>`;
  }
  renderTab(keepScroll) {
    const body = this.node && this.node.querySelector('.tabbody'); if (!body) return; const sc = keepScroll ? (body.querySelector('.scroll') || {}).scrollTop : 0; const scx = keepScroll ? (body.querySelector('.bptrack') || {}).scrollLeft : 0;
    body.className = 'tabbody t-' + this.tab; body.innerHTML = '';
    ({ play: () => this.tPlay(body), ops: () => this.tOps(body), shop: () => this.tShop(body), inv: () => this.tInv(body), bp: () => this.tBp(body), mis: () => this.tMis(body), prof: () => this.tProf(body) })[this.tab]();
    if (keepScroll) { const s = body.querySelector('.scroll'); if (s) s.scrollTop = sc; const x = body.querySelector('.bptrack'); if (x) x.scrollLeft = scx; }
  }
  gate(body, why) {
    body.innerHTML = `<div class="panel gate"><h2>${why}</h2><p>${api.available === false ? 'Diese Funktion benötigt den Spielserver mit Konto-System. Starte ihn mit <code>npm start</code> und öffne das Spiel darüber.' : 'Melde dich an oder erstelle ein kostenloses Konto. Deine Coins, dein Inventar und dein Battle Pass werden sicher auf dem Server gespeichert.'}</p>${api.available === false ? '' : '<button class="primary" id="gl">Anmelden / Registrieren</button>'}</div>`;
    const g = body.querySelector('#gl'); if (g) g.onclick = () => this.o.loginScreen();
  }

  // ------------------------------------------------------------ SPIELEN
  tPlay(body) {
    const s = this.o.settings, maps = this.o.maps, sel = this.ui.selMap, p = this.p;
    body.innerHTML = `<div class="panel play"><h3>Match</h3><div class="maps">${maps.map(m => `<div class="mapcard ${m.id === sel ? 'sel' : ''}" data-m="${m.id}"><b>${esc(m.name)}</b><span>${esc(m.desc)}</span></div>`).join('')}</div>
      ${p ? '' : `<div class="sep"></div><h3>Spielername (Gast)</h3><input id="nm" maxlength="16" placeholder="Name" value="${esc(s.name || '')}">`}
      <div class="sep"></div><button class="primary big" id="solo">▶ Solo gegen Bots</button>
      <div class="row"><button id="quick">Matchmaking</button><button id="create">Gruppe erstellen</button></div>
      <div class="row"><input id="code" maxlength="4" placeholder="GRUPPEN-CODE"><button id="join">Gruppe beitreten</button></div>
      <div class="err" id="err">${esc(this.err || '')}</div>
      <p class="small">${api.local ? 'Lokaler Modus (ohne Spielserver): Gruppe und Matchmaking laufen mit Bots in diesem Browser. Freunde können nur mit dem Spielserver beitreten (Startdatei „Spiel starten“ bzw. npm run play).' : 'Gruppe: Erstelle eine Gruppen-Lobby, teile den Code mit Freunden und startet gemeinsam. Fehlende Plätze füllen Bots auf.'}</p></div>
      <div class="panel rewards"><h3>Belohnungen pro Runde</h3><div class="rw"><span>Sieg</span><b>${COIN}100</b></div><div class="rw"><span>Niederlage</span><b>${COIN}50</b></div><div class="rw"><span>Pro Abschuss</span><b>+15 XP</b></div>
      <p class="small">${p ? 'Zusätzlich: tägliche Missionen und Herausforderungen im Tab „Missionen“.' : 'Nur mit Konto werden Coins und XP gutgeschrieben.'}</p></div>`;
    body.querySelectorAll('.mapcard').forEach(c => c.onclick = () => { this.ui.selMap = c.dataset.m; localStorage.setItem('fp_map', c.dataset.m); body.querySelectorAll('.mapcard').forEach(x => x.classList.toggle('sel', x === c)); });
    const nm = () => { const v = p ? p.name : (body.querySelector('#nm').value.trim() || 'Spieler' + Math.floor(Math.random() * 99)); s.name = v; this.o.save(); return v; };
    const net = this.o.net, map = () => this.ui.selMap;
    body.querySelector('#solo').onclick = () => net('solo', { name: nm(), map: map() });
    body.querySelector('#quick').onclick = () => net('quick', { name: nm() });
    body.querySelector('#create').onclick = () => net('create', { name: nm(), map: map() });
    const codeIn = body.querySelector('#code');
    codeIn.oninput = () => { codeIn.value = codeIn.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); };   // Code immer groß, keine Sonderzeichen
    codeIn.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') body.querySelector('#join').click(); };
    body.querySelector('#join').onclick = () => { const c = codeIn.value.trim().toUpperCase(); if (c.length !== 4) { this.setErr('Bitte den 4-stelligen Gruppen-Code eingeben.'); codeIn.focus(); return; } this.setErr(''); net('join', { name: nm(), code: c }); };
  }
  setErr(m) { this.err = m; const e = this.node && this.node.querySelector('#err'); if (e) e.textContent = m || ''; }

  // ------------------------------------------------------------ OPERATOREN
  tOps(body) {
    const s = this.o.settings; s.prefOp = s.prefOp || {}; const list = opsOfTeam(this.opSide).map(id => OPERATORS[id]); const sel = OPERATORS[this.opSel && OPERATORS[this.opSel] && OPERATORS[this.opSel].team === this.opSide ? this.opSel : (s.prefOp[this.opSide] || list[0].id)];
    this.opSel = sel.id; const pw = WEAPONS[sel.primary], sw = WEAPONS[sel.secondary], fav = s.prefOp[this.opSide] === sel.id; const stars = k => '★'.repeat(k) + '☆'.repeat(3 - k);
    body.innerHTML = `<div class="panel opsp"><div class="seg"><button class="${this.opSide === 0 ? 'on' : ''}" data-s="0">Angriff</button><button class="${this.opSide === 1 ? 'on' : ''}" data-s="1">Verteidigung</button></div>
      <div class="opgrid">${list.map(o => `<div class="opc ${o.id === sel.id ? 'sel' : ''} ${s.prefOp[this.opSide] === o.id ? 'fav' : ''}" data-o="${o.id}" style="--c:${o.color}"><div class="pt">${o.name.slice(0, 2)}</div><b>${o.name}</b><span>${o.role}</span></div>`).join('')}</div>
      <div class="opdetail" style="--c:${sel.color}"><h2>${sel.name}<small>${sel.role}</small></h2><p>${sel.bio}</p>
        <div class="stat"><span>PANZERUNG</span><i>${stars(sel.armor)}</i></div><div class="stat"><span>TEMPO</span><i>${stars(4 - sel.armor)}</i></div>
        <div class="gear"><b>${GADGETS[sel.g1[0]].icon} ${GADGETS[sel.g1[0]].name} ×${sel.g1[1]}</b> – ${GADGETS[sel.g1[0]].desc}<br>${GADGETS[sel.g2[0]].icon} ${GADGETS[sel.g2[0]].name} ×${sel.g2[1]}<br>▸ ${pw.name} · ▸ ${sw.name}</div>
        <button class="${fav ? '' : 'primary'}" id="fav">${fav ? '★ Lieblings-Operator (wird automatisch gewählt)' : '☆ Als Favorit festlegen'}</button></div></div>`;
    body.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { this.opSide = +b.dataset.s; this.opSel = null; this.renderTab(); const f = s.prefOp[this.opSide] || opsOfTeam(this.opSide)[0]; if (this.lobby) this.lobby.setOperator(f, this.opSide); });
    body.querySelectorAll('[data-o]').forEach(c => c.onclick = () => { this.opSel = c.dataset.o; this.renderTab(); if (this.lobby) this.lobby.setOperator(this.opSel, this.opSide); });
    body.querySelector('#fav').onclick = () => { s.prefOp[this.opSide] = sel.id; this.o.save(); this.renderTab(); this.toast(`${sel.name} ist jetzt dein Favorit – er wird in der Operator-Wahl automatisch gewählt.`); };
    if (this.lobby) this.lobby.setOperator(sel.id, this.opSide);
  }

  // ------------------------------------------------------------ Karten
  card(it, state, extra = '') {
    const r = RARITY[it.rarity];
    return `<div class="icard ${state}" data-id="${it.id}" style="--r:${r.color}"><div class="im"><img src="${itemIcon(it)}" alt=""></div><div class="ci"><span class="rar">${r.name}</span><b>${esc(it.name)}</b>
      <div class="pr">${extra}</div></div></div>`;
  }
  stateOf(it) { const p = this.p; if (!p) return ''; if (p.equip[it.cat] === it.id) return 'equipped'; if (p.inv.includes(it.id)) return 'owned'; return ''; }

  // ------------------------------------------------------------ SHOP
  tShop(body) {
    if (this.need()) return this.gate(body, 'Shop');
    const p = this.p; const packs = this.shopCat === 'pack';
    body.innerHTML = `<div class="panel wide"><div class="subtabs">${SHOP_CATS.map(([id, nm]) => `<button class="st ${this.shopCat === id ? 'on' : ''}" data-c="${id}">${nm}</button>`).join('')}</div><div class="scroll">${packs ? this.packsHtml() : this.shopGrid()}</div></div><div class="detail"></div>`;
    body.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { this.shopCat = b.dataset.c; this.sel = null; this.preview = {}; this.syncLobby(); this.renderTab(); });
    if (packs) this.bindPacks(body); else {
      body.querySelectorAll('.icard').forEach(c => c.onclick = () => { this.sel = c.dataset.id; this.previewItem(ITEM[this.sel]); this.renderDetail(); body.querySelectorAll('.icard').forEach(x => x.classList.toggle('pick', x === c)); });
      if (this.sel) { const c = body.querySelector(`.icard[data-id="${this.sel}"]`); if (c) c.classList.add('pick'); this.renderDetail(); }
    }
    void p;
  }
  shopGrid() {
    const items = ITEMS.filter(i => i.price != null && (this.shopCat === 'all' || i.cat === this.shopCat)).sort((a, b) => RARITY[b.rarity].order - RARITY[a.rarity].order || a.price - b.price);
    const p = this.p;
    return `<div class="grid">${items.map(i => { const st = this.stateOf(i); return this.card(i, st, st ? `<em class="own">${st === 'equipped' ? 'AUSGERÜSTET' : 'IM BESITZ'}</em>` : `<span class="${p.coins >= i.price ? '' : 'short'}">${COIN}${fmt(i.price)}</span>`); }).join('')}</div>`;
  }
  previewItem(it) { if (!it) return; this.preview = { [it.cat]: it.id }; this.syncLobby(); if (it.cat === 'emote' && this.lobby) this.lobby.playEmote(it.look.anim); }
  renderDetail() {
    const d = this.node && this.node.querySelector('.detail'); if (!d) return; const it = ITEM[this.sel]; if (!it) { d.innerHTML = ''; return; } const p = this.p, r = RARITY[it.rarity], owned = p.inv.includes(it.id), eq = p.equip[it.cat] === it.id;
    d.innerHTML = `<div class="dcard" style="--r:${r.color}"><span class="rar">${r.name} · ${CATS[it.cat]}</span><h2>${esc(it.name)}</h2><p>${esc(it.desc || '')}</p>
      ${owned ? (eq ? '<button disabled>Ausgerüstet</button>' : '<button class="primary" id="eq">Ausrüsten</button>') : it.price != null ? `<button class="primary" id="buy" ${p.coins >= it.price ? '' : 'disabled'}>Kaufen · ${COIN}${fmt(it.price)}</button>${p.coins >= it.price ? '' : `<div class="short">Dir fehlen ${fmt(it.price - p.coins)} Coins.</div>`}` : '<em>Nicht im Shop erhältlich</em>'}
      <div class="small">Vorschau im 3D-Modell links.</div></div>`;
    const buy = d.querySelector('#buy'); if (buy) buy.onclick = () => this.act(async () => { const j = await api.buy(it.id); this.toast(`${esc(it.name)} gekauft! <b>−${fmt(j.price)}</b> Coins`, 'good'); this.preview = {}; this.sel = it.id; });
    const eq2 = d.querySelector('#eq'); if (eq2) eq2.onclick = () => this.act(async () => { await api.equip(it.cat, it.id); this.preview = {}; });
  }
  async act(fn) {
    if (this.busy) return; this.busy = true;
    try { await fn(); } catch (e) { this.toast(esc(e.message), 'bad'); } finally { this.busy = false; this.renderTab(true); this.syncLobby(); }
  }

  // ------------------------------------------------------------ PACKS
  packsHtml() {
    const p = this.p, tk = p.tokens || {};
    return `<div class="packs">${Object.values(PACKS).map(pk => `<div class="pack" style="--r:${pk.color}"><img src="${packIcon(pk)}" alt=""><h3>${pk.name}</h3><p>${pk.desc}</p>
      <details class="odds"><summary>Wahrscheinlichkeiten &amp; Inhalt anzeigen</summary>${this.oddsHtml(pk)}</details>
      <div class="buy">${tk[pk.id] > 0 ? `<button class="primary" data-open="${pk.id}" data-tok="1">Öffnen (${tk[pk.id]}× im Inventar)</button>` : ''}<button class="${tk[pk.id] > 0 ? '' : 'primary'}" data-open="${pk.id}" ${p.coins >= pk.price ? '' : 'disabled'}>${COIN}${fmt(pk.price)} · Kaufen &amp; öffnen</button></div></div>`).join('')}</div>`;
  }
  oddsHtml(pk) {
    const rows = pk.slots.map(sl => `<tr><td>${sl.n}× Platz</td>${Object.keys(RARITY).map(r => `<td style="color:${RARITY[r].color}">${sl.odds[r] ? sl.odds[r] + ' %' : '–'}</td>`).join('')}</tr>`).join('');
    const count = Object.fromEntries(Object.keys(RARITY).map(r => [r, ITEMS.filter(i => i.price != null && i.rarity === r).length]));
    return `<table><tr><th></th>${Object.keys(RARITY).map(r => `<th style="color:${RARITY[r].color}">${RARITY[r].name}</th>`).join('')}</tr>${rows}</table>
      <p class="small">${packCards(pk)} Gegenstände pro Pack. Jeder Gegenstand der gezogenen Seltenheit ist gleich wahrscheinlich (${Object.keys(RARITY).map(r => `${count[r]}× ${RARITY[r].name}`).join(', ')}). Doppelte Gegenstände werden in Coins umgewandelt: ${Object.keys(RARITY).map(r => `${RARITY[r].name} +${RARITY[r].dupe}`).join(', ')}.</p>`;
  }
  bindPacks(body) { body.querySelectorAll('[data-open]').forEach(b => b.onclick = () => this.openPack(b.dataset.open, !!b.dataset.tok)); }
  async openPack(id, tok) {
    if (this.busy) return; this.busy = true; let res;
    try { res = await api.openPack(id, tok); } catch (e) { this.busy = false; return this.toast(esc(e.message), 'bad'); }
    this.busy = false; this.packOverlay(PACKS[id], res); this.renderTab(true);
  }
  packOverlay(pk, res) {
    const ov = el('div', 'packov'); ov.style.setProperty('--r', pk.color); document.body.appendChild(ov);
    ov.innerHTML = `<div class="stage"><div class="pbox"><img src="${packIcon(pk, 300, 200)}" alt=""><div class="glow"></div></div><div class="msg">${esc(pk.name)} wird geöffnet …</div><div class="cards"></div><div class="fin"></div></div><div class="flash"></div>`;
    const box = ov.querySelector('.pbox'), cards = ov.querySelector('.cards'), msg = ov.querySelector('.msg'), fin = ov.querySelector('.fin');
    box.classList.add('shake'); setTimeout(() => { ov.classList.add('burst'); box.classList.add('gone'); msg.textContent = 'Tippe die Karten, um sie aufzudecken'; this.showCards(cards, res, fin, ov, pk); }, 1500);
    const sky = ov.querySelector('.stage'); void sky;
  }
  showCards(wrap, res, fin, ov, pk) {
    let open = 0; const total = res.cards.length;
    wrap.innerHTML = res.cards.map((c, i) => { const it = ITEM[c.id], r = RARITY[it.rarity]; return `<div class="rc" style="--r:${r.color};--d:${i * 0.12}s"><div class="in"><div class="back"><span>FP</span></div><div class="front"><img src="${itemIcon(it, 220, 150)}" alt=""><span class="rar">${r.name}</span><b>${esc(it.name)}</b>${c.dupe ? `<em>Duplikat → +${c.refund} Coins</em>` : '<em class="new">NEU!</em>'}</div></div></div>`; }).join('');
    const flip = card => { if (card.classList.contains('open')) return; card.classList.add('open'); open++; if (open === total) done(); };
    const done = () => { const refund = res.cards.reduce((n, c) => n + c.refund, 0); fin.innerHTML = `${refund ? `<div class="small">Duplikate wurden zu <b>${fmt(refund)}</b> Coins.</div>` : ''}<button class="primary" id="ok">Weiter</button><button id="all2">Noch eins öffnen</button>`;
      fin.querySelector('#ok').onclick = () => ov.remove(); fin.querySelector('#all2').onclick = () => { ov.remove(); this.openPack(pk.id, false); }; };
    wrap.querySelectorAll('.rc').forEach(c => c.onclick = () => flip(c));
    const all = el('button', 'revealall'); all.textContent = 'Alle aufdecken'; all.onclick = () => wrap.querySelectorAll('.rc').forEach((c, i) => setTimeout(() => flip(c), i * 160)); wrap.after(all);
  }

  // ------------------------------------------------------------ INVENTAR
  tInv(body) {
    if (this.need()) return this.gate(body, 'Inventar');
    const p = this.p, cat = this.invCat, owned = ITEMS.filter(i => i.cat === cat), have = owned.filter(i => p.inv.includes(i.id)).sort((a, b) => RARITY[b.rarity].order - RARITY[a.rarity].order);
    const tk = Object.entries(p.tokens || {}).filter(([, n]) => n > 0);
    body.innerHTML = `<div class="panel wide"><div class="subtabs">${SLOTS.map(s => `<button class="st ${cat === s ? 'on' : ''}" data-c="${s}">${CATS[s]} <small>${ITEMS.filter(i => i.cat === s && p.inv.includes(i.id)).length}/${ITEMS.filter(i => i.cat === s).length}</small></button>`).join('')}</div>
      <div class="scroll">${tk.length ? `<div class="tokens">${tk.map(([id, n]) => `<button data-open="${id}" data-tok="1">${PACKS[id].name} ×${n} öffnen</button>`).join('')}</div>` : ''}
      <div class="grid">${have.map(i => this.card(i, this.stateOf(i), this.stateOf(i) === 'equipped' ? '<em class="own">AUSGERÜSTET</em>' : '<em class="own">AUSRÜSTEN</em>')).join('')}</div>
      <h3 class="locked-h">Noch nicht freigeschaltet</h3><div class="grid dim">${owned.filter(i => !p.inv.includes(i.id)).map(i => this.card(i, 'locked', i.price != null ? `<span>${COIN}${fmt(i.price)}</span>` : '<em class="own">EXKLUSIV</em>')).join('')}</div></div></div>`;
    body.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { this.invCat = b.dataset.c; this.preview = {}; this.syncLobby(); this.renderTab(); });
    body.querySelectorAll('.grid:not(.dim) .icard').forEach(c => c.onclick = () => this.act(async () => { const it = ITEM[c.dataset.id]; await api.equip(it.cat, it.id); this.preview = {}; if (it.cat === 'emote' && this.lobby) this.lobby.playEmote(it.look.anim); }));
    body.querySelectorAll('.grid.dim .icard').forEach(c => c.onclick = () => { const it = ITEM[c.dataset.id]; this.previewItem(it); if (it.price != null) { this.shopCat = it.cat; this.sel = it.id; this.go('shop'); this.previewItem(it); this.renderDetail(); } });
    body.querySelectorAll('[data-open]').forEach(b => b.onclick = () => this.openPack(b.dataset.open, true));
  }

  // ------------------------------------------------------------ BATTLE PASS
  rewardCell(r) {
    if (!r) return '<div class="rwc empty">–</div>';
    if (r.type === 'coins') return `<div class="rwc">${COIN}<b>${fmt(r.v)}</b><span>Coins</span></div>`;
    if (r.type === 'pack') return `<div class="rwc"><img src="${packIcon(PACKS[r.v], 110, 76)}" alt=""><span>${PACKS[r.v].name}</span></div>`;
    const it = ITEM[r.v]; return `<div class="rwc item" style="--r:${RARITY[it.rarity].color}"><img src="${itemIcon(it, 110, 76)}" alt=""><span>${esc(it.name)}</span></div>`;
  }
  tBp(body) {
    if (this.need()) return this.gate(body, 'Battle Pass');
    const p = this.p, bp = p.bp, inTier = bp.xp - bp.tier * BP_XP_PER_TIER, can = []; const premPrice = eur(PREMIUM_PRICE_CENTS);
    for (const tr of ['free', 'prem']) for (let t = 1; t <= bp.tier; t++) if (BP[tr][t - 1] && (tr === 'free' || bp.premium) && !bp[tr].includes(t)) can.push(1);
    let cols = ''; for (let t = 1; t <= BP_TIERS; t++) {
      const cell = (tr) => { const r = BP[tr][t - 1], done = bp[tr].includes(t), reach = t <= bp.tier, lock = tr === 'prem' && !bp.premium; const st = done ? 'done' : (reach && !lock && r ? 'ready' : lock ? 'plock' : 'wait');
        return `<div class="bcell ${tr} ${st}" ${st === 'ready' ? `data-claim="${tr}:${t}"` : ''}>${this.rewardCell(r)}<div class="stt">${done ? '✓' : st === 'ready' ? 'ABHOLEN' : lock ? '🔒' : ''}</div></div>`; };
      cols += `<div class="bcol ${t <= bp.tier ? 'reached' : ''}"><div class="tn">${t}</div>${cell('prem')}${cell('free')}</div>`;
    }
    body.innerHTML = `<div class="panel bpwrap"><div class="bphead"><div><h2>${BP_SEASON.name}</h2><div class="small">Stufe <b>${bp.tier}</b> / ${BP_TIERS} · ${bp.tier >= BP_TIERS ? 'Maximal' : fmt(inTier) + ' / ' + fmt(BP_XP_PER_TIER) + ' XP zur nächsten Stufe'}</div></div>
      <div class="bpbtn">${bp.premium ? '<span class="premon">PREMIUM AKTIV ✓</span>' : `<button class="primary prem" id="prem">Premium freischalten · ${premPrice}</button>`}${can.length ? '<button id="claimall">Alle abholen</button>' : ''}</div></div>
      <div class="bpgrid"><div class="lbl"><span>PREMIUM</span><span>KOSTENLOS</span></div><div class="bptrack">${cols}</div></div>
      <div class="small">${bp.premium ? '' : `Premium (einmalig ${premPrice}, per Kreditkarte über Stripe) schaltet die obere Belohnungsspur frei – inklusive exklusiver Waffen-, Charakter- und Outfit-Skins. Die Freischaltung erfolgt erst nach bestätigter Zahlung.`} XP bekommst du aus Runden, Missionen und Herausforderungen.</div></div>`;
    body.querySelectorAll('[data-claim]').forEach(c => c.onclick = () => { const [tr, t] = c.dataset.claim.split(':'); this.act(async () => { const j = await api.claimBp(tr, +t); this.toastReward(j.reward); }); });
    const ca = body.querySelector('#claimall'); if (ca) ca.onclick = () => this.act(async () => { const j = await api.claimAllBp(); this.toast(`${j.rewards.length} Belohnungen abgeholt`, 'good'); });
    const pr = body.querySelector('#prem'); if (pr) pr.onclick = () => this.premiumFlow();
    const tr = body.querySelector('.bptrack'); if (tr && !this._bpScrolled) { tr.scrollLeft = Math.max(0, (bp.tier - 2) * 124); this._bpScrolled = true; }
  }
  toastReward(r) {
    if (r.type === 'coins') this.toast(`+${fmt(r.v)} Coins`, 'good'); else if (r.type === 'pack') this.toast(`${PACKS[r.v].name} erhalten – im Inventar/Shop öffnen`, 'good');
    else this.toast(r.dupe ? `${esc(ITEM[r.id].name)} (Duplikat) → +${r.refund} Coins` : `Neu: <b>${esc(ITEM[r.id].name)}</b>`, 'good');
  }
  premiumFlow() {
    const ov = el('div', 'modal'); document.body.appendChild(ov); const close = () => ov.remove();
    const box = html => { ov.innerHTML = `<div class="mcard"><h2>Premium Battle Pass</h2>${html}</div>`; };
    if (api.local) {   // Browser-Modus ohne Spielserver: es gibt kein Konto und keine Zahlung
      box(`<p>Der Premium-Pass (einmalig <b>${eur(PREMIUM_PRICE_CENTS)}</b>) kann nur mit dem Spielserver gekauft werden, weil die Zahlung dort serverseitig geprüft wird. Starte das Spiel mit „Spiel starten“ bzw. <code>npm run play</code> und melde dich an.</p><p class="small">Die kostenlose Belohnungsspur kannst du auch jetzt schon nutzen.</p><div class="row"><button class="primary" id="no">Verstanden</button></div>`);
      ov.querySelector('#no').onclick = close; return;
    }
    if (!api.pay) {    // Server läuft, aber Stripe ist nicht eingerichtet: ehrlich sagen, nichts vortäuschen
      box(`<p>Der Kauf ist auf diesem Server <b>noch nicht eingerichtet</b>, deshalb kann jetzt nichts bezahlt werden. Es wird nichts berechnet und nichts freigeschaltet.</p><p class="small">Betreiber: Stripe-Schlüssel in der Datei <code>.env</code> eintragen (siehe README „Premium Battle Pass einrichten“) und den Server neu starten.</p><div class="row"><button class="primary" id="no">Verstanden</button></div>`);
      ov.querySelector('#no').onclick = close; return;
    }
    box(`<p>${BP_SEASON.name} · einmalig <b>${eur(PREMIUM_PRICE_CENTS)}</b> (inkl. MwSt.) · keine Abo-Verlängerung.</p>
      <ul><li>Premium-Belohnungen auf allen 40 Stufen</li><li>Exklusive Skins: Sturmgold, Vorhut-Weiß, Prisma-Nimbus u. a.</li><li>Premium-Packs und zusätzliche Coins</li></ul>
      <p class="small">Du wirst zur sicheren Zahlungsseite von Stripe weitergeleitet. Wir sehen deine Zahlungsdaten nie. Der Pass wird erst freigeschaltet, wenn der Server die Zahlung bei Stripe bestätigt hat.${api.payMode === 'test' ? ' <b>Testmodus: Es wird nichts abgebucht</b> (Testkarte 4242 4242 4242 4242).' : ''}</p>
      <div class="err" id="perr"></div><div class="row"><button id="no">Abbrechen</button><button class="primary" id="go">Weiter zur Zahlung</button></div>`);
    ov.querySelector('#no').onclick = close;
    ov.querySelector('#go').onclick = async () => {
      const b = ov.querySelector('#go'), er = ov.querySelector('#perr'); b.disabled = true; b.textContent = 'Zahlungsseite wird geöffnet …'; er.textContent = '';
      try { const j = await api.checkout(); if (!j || !j.url) throw new Error('Keine Zahlungsadresse erhalten.'); location.href = j.url; }
      catch (e) { er.textContent = e.message; b.disabled = false; b.textContent = 'Weiter zur Zahlung'; }
    };
  }
  // Rückkehr von Stripe (/play?pay=success&session_id=…): wird gemerkt (main.js), damit sie auch nach einer Anmeldung verarbeitet wird.
  // Der Server fragt die Sitzung selbst bei Stripe ab; der Client kann nichts freischalten.
  async handlePayReturn() {
    const raw = sessionStorage.getItem('fp_pay'); if (!raw || !this.p || this._payBusy) return;
    let q; try { q = JSON.parse(raw); } catch { sessionStorage.removeItem('fp_pay'); return; }
    if (q.pay === 'cancel') { sessionStorage.removeItem('fp_pay'); return this.toast('Zahlung abgebrochen – es wurde nichts berechnet.'); }
    if (q.pay !== 'success' || !q.sid) { sessionStorage.removeItem('fp_pay'); return; }
    this._payBusy = true;
    try {
      for (let i = 0; i < 4; i++) {
        try { await api.confirmPay(q.sid); sessionStorage.removeItem('fp_pay'); this.toast('Zahlung bestätigt – <b>Premium Battle Pass freigeschaltet!</b>', 'good'); this.go('bp'); return; }
        catch (e) { if (e.code !== 'unpaid' && e.status !== 402 && !/noch nicht/.test(e.message)) throw e; await new Promise(r => setTimeout(r, 2500)); }   // Zahlung wird noch verarbeitet
      }
      sessionStorage.removeItem('fp_pay'); this.toast('Die Zahlung wird noch verarbeitet. Der Pass wird automatisch freigeschaltet, sobald Stripe sie bestätigt.', 'bad');
    } catch (e) { sessionStorage.removeItem('fp_pay'); this.toast(esc(e.message) + ' Falls du bezahlt hast, wird der Pass in Kürze automatisch freigeschaltet.', 'bad'); }
    finally { this._payBusy = false; }
  }

  // ------------------------------------------------------------ MISSIONEN
  tMis(body) {
    if (this.need()) return this.gate(body, 'Missionen');
    const p = this.p, row = (m, kind) => { const pct = Math.min(100, m.prog / m.goal * 100), done = m.prog >= m.goal;
      return `<div class="mrow ${m.claimed ? 'claimed' : done ? 'done' : ''}"><div class="mi"><b>${esc(m.desc)}</b><div class="track"><i style="width:${pct}%"></i></div><em>${m.prog} / ${m.goal}</em></div><div class="mr">${COIN}${m.coins} · ${m.xp} XP</div>${m.claimed ? '<span class="ck">✓</span>' : `<button class="${done ? 'primary' : ''}" ${done ? '' : 'disabled'} data-${kind}="${m.id}">Abholen</button>`}</div>`; };
    body.innerHTML = `<div class="panel wide"><div class="scroll"><h3>Tägliche Missionen <small>erneuern sich um 00:00 UTC</small></h3>${p.missions.map(m => row(m, 'mis')).join('')}<h3>Herausforderungen</h3>${p.challenges.map(m => row(m, 'chal')).join('')}</div></div>`;
    body.querySelectorAll('[data-mis]').forEach(b => b.onclick = () => this.act(async () => { const j = await api.claimMission(b.dataset.mis); this.toast(`+${j.coins} Coins · +${j.xp} XP`, 'good'); }));
    body.querySelectorAll('[data-chal]').forEach(b => b.onclick = () => this.act(async () => { const j = await api.claimChallenge(b.dataset.chal); this.toast(`+${j.coins} Coins · +${j.xp} XP`, 'good'); }));
  }

  // ------------------------------------------------------------ Profil / Konto-Sicherheit
  renderBanner() {
    const b = this.node && this.node.querySelector('.bnr'); if (!b) return; const p = this.p; b.innerHTML = '';
    if (!p || this.tab === 'prof' || api.local) return;
    if (!p.email) b.innerHTML = '<div class="banner"><span>⚠ Für dieses Konto ist noch keine E-Mail-Adresse hinterlegt. Hinterlege eine, um dein Konto zu sichern und dein Passwort zurücksetzen zu können.</span><button class="primary sm" data-b="mail">Jetzt hinterlegen</button></div>';
    else if (!p.emailVerified) b.innerHTML = `<div class="banner"><span>✉ Deine E-Mail-Adresse <b>${esc(p.email)}</b> ist noch nicht bestätigt.</span><button class="sm" data-b="resend">Bestätigungs-Mail senden</button></div>`;
    const m = b.querySelector('[data-b="mail"]'); if (m) m.onclick = () => this.go('prof');
    const r = b.querySelector('[data-b="resend"]'); if (r) r.onclick = async () => { r.disabled = true; try { await api.resend(); this.toast('Bestätigungs-Mail wurde gesendet.' + (api.mail ? '' : ' (Dieser Server hat keinen Mailversand – siehe data/outbox.log.)'), 'good'); } catch (e) { this.toast(esc(e.message), 'bad'); r.disabled = false; } };
  }
  tProf(body) {
    if (this.need()) return this.gate(body, 'Profil');
    const p = this.p, s = p.stats, mp = (s.mw || 0) + (s.ml || 0), rate = mp ? Math.round((s.mw || 0) / mp * 100) + ' %' : '–', lvPct = p.xpNext ? Math.min(100, p.xp / p.xpNext * 100) : 100;
    const owned = p.inv.length, total = ITEMS.length, since = new Date(p.created).toLocaleDateString('de-DE', { year: 'numeric', month: 'long', day: 'numeric' });
    const eq = SLOTS.map(sl => { const it = ITEM[p.equip[sl]]; return it ? `<div class="icard owned" style="--r:${RARITY[it.rarity].color}"><div class="im"><img src="${itemIcon(it, 160, 108)}" alt=""></div><div class="ci"><span class="rar">${CATS[sl]}</span><b>${esc(it.name)}</b></div></div>` : ''; }).join('');
    body.innerHTML = `<div class="profwrap"><div class="panel pcard"><img class="av" src="${avatarIcon(p.avatar, 224)}" alt="Profilbild"><h2>${esc(p.name)}</h2>
        <div class="meta">LEVEL ${p.level} · ${fmt(p.xp)} / ${fmt(p.xpNext)} XP<div class="track" style="margin:6px 0"><i style="width:${lvPct}%"></i></div>${COIN}<b style="color:var(--txt)">${fmt(p.coins)}</b> Coins<br>Battle Pass Stufe ${p.bp.tier}${p.bp.premium ? ' · PREMIUM' : ''}<br>Dabei seit ${since}</div>
        ${api.local ? '<span class="vbadge no">LOKAL · NUR DIESER BROWSER</span>' : p.email ? `<div class="meta">${esc(p.email)}</div><span class="vbadge ${p.emailVerified ? 'ok' : 'no'}">${p.emailVerified ? 'E-MAIL BESTÄTIGT' : 'E-MAIL UNBESTÄTIGT'}</span>` : '<span class="vbadge no">KEINE E-MAIL HINTERLEGT</span>'}
        ${api.local ? '' : '<button id="out" style="margin-top:8px;width:100%">Abmelden</button>'}</div>
      <div class="panel"><div class="scroll" style="display:flex;flex-direction:column;gap:18px">
        <section><h3>Profilbild</h3><div class="avgrid">${AVATARS.map(a => `<button data-av="${a}" class="${p.avatar === a ? 'on' : ''}" title="${a}"><img src="${avatarIcon(a, 96)}" alt=""></button>`).join('')}</div></section>
        <section><h3>Statistik</h3><div class="pstats"><div><b>${fmt(s.mw || 0)}</b><span>MATCHES GEWONNEN</span></div><div><b>${fmt(s.ml || 0)}</b><span>MATCHES VERLOREN</span></div><div><b>${rate}</b><span>SIEGQUOTE</span></div><div><b>${fmt(s.rounds)}</b><span>RUNDEN</span></div>
          <div><b>${fmt(s.wins)}</b><span>RUNDENSIEGE</span></div><div><b>${fmt(s.kills)}</b><span>ABSCHÜSSE</span></div><div><b>${fmt(s.heads)}</b><span>KOPFSCHÜSSE</span></div><div><b>${s.rounds ? (s.kills / s.rounds).toFixed(2) : '–'}</b><span>ABSCHÜSSE / RUNDE</span></div></div></section>
        <section><h3>Ausgerüstet <small>${owned} / ${total} Gegenstände im Inventar</small></h3><div class="invgrid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px">${eq}</div></section>
        ${api.local ? `<section class="psec"><h3>Lokales Profil</h3><p class="small">Es ist kein Spielserver verbunden. Coins, Inventar, Battle Pass und Missionen werden in diesem Browser gespeichert (nicht geräteübergreifend, nicht manipulationssicher). Für Konten, Mehrspieler und den Premium-Kauf das Spiel über die Startdatei starten.</p>
          <label class="fld"><span>Spielername</span><div class="inp"><input id="ln" type="text" maxlength="16" value="${esc(p.name)}"></div></label><div class="err" id="perr"></div><button class="primary" id="lnb">Name speichern</button></section>` : `<section class="psec"><h3>Sicherheit</h3>${p.email ? '' : `<p class="small">Dieses Konto hat keine E-Mail-Adresse. Hinterlege eine, um dein Passwort per E-Mail zurücksetzen zu können.</p>
          <label class="fld"><span>E-Mail-Adresse</span><div class="inp"><input id="se" type="text" maxlength="254" autocomplete="email" placeholder="name@beispiel.de"></div></label><label class="fld"><span>Aktuelles Passwort</span><div class="inp"><input id="sp" type="password" maxlength="200" autocomplete="current-password"></div></label><button class="primary" id="sgo">E-Mail hinterlegen</button><hr style="border-color:var(--line);width:100%">`}
          <h3 style="font-size:14px">Passwort ändern</h3>
          <label class="fld"><span>Aktuelles Passwort</span><div class="inp"><input id="pc" type="password" maxlength="200" autocomplete="current-password"></div></label>
          <label class="fld"><span>Neues Passwort</span><div class="inp"><input id="pn" type="password" maxlength="100" autocomplete="new-password"></div></label><div class="meter" id="pm" data-n="0"><i></i><i></i><i></i><i></i><b></b></div>
          <label class="fld"><span>Neues Passwort bestätigen</span><div class="inp"><input id="pq" type="password" maxlength="100" autocomplete="new-password"></div></label>
          <div class="err" id="perr"></div><button class="primary" id="pgo">Passwort ändern</button><p class="small">Beim Ändern werden alle anderen Geräte abgemeldet.</p>
          <h3 style="font-size:14px">Angemeldete Geräte</h3><div id="sess"><p class="small">Lade …</p></div><button id="lall">Überall abmelden</button></section>`}
      </div></div></div>`;
    body.querySelectorAll('[data-av]').forEach(b => b.onclick = () => this.act(async () => { await api.setAvatar(b.dataset.av); }));
    if (api.local) {
      body.querySelectorAll('.psec input').forEach(i => i.onkeydown = e => e.stopPropagation());
      body.querySelector('#lnb').onclick = async () => { try { await api.setName(body.querySelector('#ln').value); this.toast('Name gespeichert.', 'good'); } catch (x) { body.querySelector('#perr').textContent = x.message; } };
      return;
    }
    body.querySelector('#out').onclick = async () => { await api.logout(); this.o.onLogout(); };
    const pn = body.querySelector('#pn'); pn.oninput = () => { const st = strength(pn.value, { name: p.name }), m = body.querySelector('#pm'); m.dataset.n = pn.value ? st.n : 0; m.querySelector('b').textContent = pn.value ? st.label : ''; };
    body.querySelectorAll('.psec input').forEach(i => i.onkeydown = e => e.stopPropagation());
    const perr = body.querySelector('#perr');
    body.querySelector('#pgo').onclick = async e => { const b = e.currentTarget; perr.textContent = ''; b.disabled = true; try { await api.changePassword(body.querySelector('#pc').value, pn.value, body.querySelector('#pq').value); ['#pc', '#pn', '#pq'].forEach(x => body.querySelector(x).value = ''); this.toast('Passwort geändert. Andere Geräte wurden abgemeldet.', 'good'); loadSess(); } catch (x) { perr.textContent = x.message; } b.disabled = false; };
    const sg = body.querySelector('#sgo'); if (sg) sg.onclick = async () => { sg.disabled = true; try { await api.setEmail(body.querySelector('#se').value, body.querySelector('#sp').value); this.toast('Wir haben dir eine Bestätigungs-Mail geschickt.' + (api.mail ? '' : ' (Kein Mailversand auf diesem Server – siehe data/outbox.log.)'), 'good'); } catch (x) { this.toast(esc(x.message), 'bad'); sg.disabled = false; } };
    body.querySelector('#lall').onclick = async () => { await api.logoutAll(); this.o.onLogout(); };
    const uaName = ua => { const b = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser', o = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : ''; return b + (o ? ' auf ' + o : ''); };
    const loadSess = async () => { const box = body.querySelector('#sess'); if (!box) return; try { const l = await api.sessions(); box.innerHTML = l.map(x => `<div class="sess"><div>${esc(uaName(x.ua || ''))} ${x.current ? '<span class="cur">DIESES GERÄT</span>' : ''}<small>Zuletzt aktiv ${new Date(x.last).toLocaleString('de-DE')} · ${x.remember ? 'dauerhaft' : 'nur Sitzung'}</small></div>${x.current ? '' : `<button class="sm" data-rv="${x.id}">Abmelden</button>`}</div>`).join(''); box.querySelectorAll('[data-rv]').forEach(b => b.onclick = async () => { b.disabled = true; try { await api.revokeSession(b.dataset.rv); loadSess(); } catch (x) { this.toast(esc(x.message), 'bad'); } }); } catch (x) { box.innerHTML = `<p class="small">${esc(x.message)}</p>`; } };
    loadSess();
  }
}
