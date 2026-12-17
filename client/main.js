// STRYKE – Einstiegspunkt
import { createLocalSocket } from './localnet.js';
import { Gfx } from './gfx.js';
import { Audio } from './audio.js';
import { HUD, esc } from './hud.js';
import { Game } from './game.js';
import { UI } from './ui.js';
import { Menu } from './menu.js';
import { api } from './api.js';
import { loginScreen } from './login.js';
import { DEFAULT_EQUIP } from '../shared/shop.js';
import { MAPS } from '../shared/maps.js';
import { OPERATORS, TEAM_NAMES } from '../shared/data.js';
import { DEFAULTS, sanitize as sanitizeSettings } from '../shared/settings.js';

const saved = JSON.parse(localStorage.getItem('fp_settings') || '{}');
// Einstellungen: Standardwerte + gespeicherte Werte (geprüft). Eingeloggte Spieler bekommen ihre Kontoeinstellungen vom Server (siehe loadAccountSettings).
const settings = Object.assign({ name: '', ...DEFAULTS, keys: {}, prefOp: {} }, saved, sanitizeSettings(saved));
const ACCOUNT_KEYS = [...Object.keys(DEFAULTS), 'keys', 'prefOp'];
let saveT = 0;
// Speichert lokal (Browser) und – bei angemeldeten Spielern – auf dem Server im Konto (kurz gebündelt, damit Regler nicht jede Bewegung senden)
const save = () => {
  localStorage.setItem('fp_settings', JSON.stringify(settings));
  if (api.profile) { clearTimeout(saveT); saveT = setTimeout(() => { const o = {}; for (const k of ACCOUNT_KEYS) o[k] = settings[k]; api.saveSettings(o).catch(() => { /* offline: bleibt lokal gespeichert */ }); }, 600); }
};
// Nach der Anmeldung: Kontoeinstellungen übernehmen (oder – falls das Konto noch keine hat – die lokalen ins Konto legen)
function loadAccountSettings() {
  const p = api.profile; if (!p) return;
  if (p.settings && Object.keys(p.settings).length) {
    Object.assign(settings, sanitizeSettings(p.settings)); localStorage.setItem('fp_settings', JSON.stringify(settings)); ui.cb.apply();
  } else save();
}

const root = document.getElementById('app');
const canvas = document.getElementById('gl');
const gfx = new Gfx(canvas, settings);
const audio = new Audio(settings);
const hud = new HUD(root);

// ---------------------------------------------------------------- Netzwerk
const net = {
  ws: null, q: [],
  local: false,
  connect() {
    const onclose = () => { if (inMatch || inRoom) { ui.clear(); game.stop(); hud.show(false); inMatch = inRoom = false; showMenu('Verbindung getrennt'); } };
    const goLocal = async () => {
      this.local = true; this.ws = await createLocalSocket(e => handle(JSON.parse(e.data)), onclose);
      if (api.local) await attachLocalEconomy();   // Rundenbelohnungen, Missionen und Skins auch im lokalen Modus
      await bindAccount(this.ws);
    };
    if (this.forceLocal) return goLocal();
    return new Promise((res, rej) => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws'; const ws = new WebSocket(`${proto}://${location.host}`); this.ws = ws;
      let opened = false;
      ws.onopen = async () => { opened = true; await bindAccount(ws); res(); };
      ws.onerror = () => { if (!opened) goLocal().then(res, rej); };
      ws.onmessage = e => handle(JSON.parse(e.data)); ws.onclose = () => { if (opened) onclose(); };
    });
  },
  get forceLocal() { return api.local; },   // kein Spielserver erreichbar (oder ?local): Spiel-Server-Logik läuft im Browser
  send(m) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); },
};
let netBusy = false;
const mapList = () => Object.entries(MAPS).map(([id, m]) => ({ id, name: m.name, desc: m.desc }));

const ui = new UI(root, {
  save, apply: () => { gfx.applySettings(); menu.lobby && menu.lobby.setQuality && menu.lobby.setQuality(settings.quality); audio.setVolume(settings.volume); audio.setMusic(settings.music); game.applyKeys(); if (gfx.W && (settings.weather || '') !== (gfx.weatherOverride || '')) { gfx.weatherOverride = settings.weather || null; gfx.weather.apply(gfx.W.mapId, gfx.weatherOverride); } },
  net: async (t, data) => { if (['create', 'join', 'quick', 'solo'].includes(t)) { if (netBusy) return; netBusy = true; setTimeout(() => { netBusy = false; }, 900); }   // Doppelklick-Schutz
    try { if (!net.ws || net.ws.readyState !== 1) await net.connect(); audio.init(); if (net.local) { if (t === 'join') throw new Error('Beitreten per Code geht nur mit dem Spielserver (Startdatei „Spiel starten“ bzw. npm run play). Eine eigene Gruppe oder Matchmaking mit Bots kannst du auch hier nutzen.'); } net.send({ t, ...data }); } catch (e) { showMenu(e.message); } },
});
const game = new Game({ gfx, audio, hud, net, settings, ui });
gfx.weatherOverride = settings.weather || new URLSearchParams(location.search).get('weather') || null;
window.__game = game; window.__gfx = gfx; window.__audio = audio; gfx.weather.onThunder = d => audio.thunder(d);

// Musik: Menü/Lobby ruhig, im Match mit Puls; startet nach der ersten Eingabe (Browser erlauben Ton erst nach einer Geste)
const syncMusic = () => { audio.init(); audio.music(inMatch ? 'match' : 'menu'); };
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { syncMusic(); if (settings.fullscreen && !document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); }, { once: true, capture: true });
// Vollbild-Einstellung folgt dem tatsächlichen Zustand (auch bei F11/Esc) und wird gespeichert
document.addEventListener('fullscreenchange', () => { const on = !!document.fullscreenElement; if (settings.fullscreen !== on) { settings.fullscreen = on; save(); } });
let inMatch = false, inRoom = false, room = null, pickEnd = 0, lastPhase = '', autoPicked = false;

// ---------------------------------------------------------------- Server-Nachrichten
function handle(m) {
  switch (m.t) {
    case 'welcome': game.me.id = m.id; inRoom = true; break;
    case 'error': if (inRoom && room && room.state === 'lobby') ui.lobbyNote && ui.lobbyNote(m.msg); else showMenu(m.msg); break;
    case 'dup': leave('Dein Konto wurde in einem anderen Fenster verwendet – du wurdest aus der Gruppe genommen.'); break;
    case 'kicked': leave('Du wurdest vom Gruppenleiter aus der Gruppe entfernt.'); break;
    case 'authed': if (!m.ok && api.profile) { api.refresh(); } break;   // Server hat die Sitzung beendet → Profilstatus neu prüfen
    case 'award': onAward(m); break;
    case 'room': {
      room = m; game.roster = new Map(m.players.map(p => [p.id, p]));
      if (m.state === 'lobby') { inMatch = false; ui.remove('menu'); menu.hide(); renderLobby(); }
      break;
    }
    case 'match': {
      inMatch = true; syncMusic(); ui.clear(); menu.hide(); if (menu.lobby) menu.lobby.show(false); hud.show(true); game.startMatch(m.map); document.getElementById('gl').style.display = 'block';
      break;
    }
    case 'round': {
      game.newRound(m); ui.remove('end'); hud.say(`RUNDE ${m.round}`, `${game.teamNames()[0]} ${m.score[0]} : ${m.score[1]} ${game.teamNames()[1]}`, 2200);
      break;
    }
    case 'picks': {
      game.picks = new Map(m.picks.map(p => [p.id, p])); updatePick();
      break;
    }
    case 'phase': {
      game.phase = m.phase; game.tl = m.dur; game.score = m.score;
      if (m.phase === 'pick') { autoPicked = false; pickEnd = performance.now() + m.dur * 1000; updatePick(); document.exitPointerLock(); }
      else {
        if (ui.screens.pick) { ui.remove('pick'); }
        if (m.phase === 'warm') { audio.horn(); ensureLock(); }
        if (m.phase === 'action') { hud.say(game.side === 0 ? 'ANGRIFF!' : 'VERTEIDIGEN!', `Ziel: ${esc(game.siteName)}`, 2800); audio.horn(); }
      }
      break;
    }
    case 'snap': game.onSnap(m); break;
    case 'ev': game.onEvents(m.e); break;
    case 'stats': game.stats = m.rows; break;
    case 'roundend': {
      game.stats = m.players; const won = m.winSide === game.side;
      hud.say(won ? 'RUNDE GEWONNEN' : 'RUNDE VERLOREN', esc(m.reason), 4800, won ? '#3ddc84' : '#ff6b5a');
      break;
    }
    case 'matchend': {
      document.exitPointerLock(); ui.remove('pause'); ui.remove('pick');
      ui.endCard(m, game.side, () => { game.stop(); hud.show(false); inMatch = false; syncMusic(); if (room) renderLobby(); });
      break;
    }
    case 'chat': if (inMatch) hud.chat(m.from, m.text, m.team); else ui.lobbyChat(m.from, m.text); break;
  }
}

let lobbyKey = '';
function renderLobby() {
  if (!room || room.state !== 'lobby' || inMatch) return;
  // Nur neu zeichnen, wenn sich Mitglieder/Karte/Leitung ändern (der Matchmaking-Countdown tickt jede Sekunde und darf das Chatfeld nicht zurücksetzen)
  const key = JSON.stringify([room.code, room.host, room.map, room.kind, room.players.map(p => [p.id, p.name, p.team])]);
  if (key === lobbyKey && ui.screens.lobby) { ui.lobbySub(room); return; }
  lobbyKey = key;
  ui.lobby(room, game.me.id, t => net.send({ t: 'team', team: t }), mp => net.send({ t: 'map', map: mp }), () => net.send({ t: 'start' }), () => leave(), text => net.send({ t: 'chat', text }),
    { kick: id => net.send({ t: 'kick', id }), host: id => net.send({ t: 'host', id }) });
}
function leave(msg) { inMatch = inRoom = false; try { net.ws.close(); } catch { /* schon getrennt */ } game.stop(); ui.clear(); hud.show(false); room = null; lobbyKey = ''; syncMusic(); setTimeout(() => showMenu(typeof msg === 'string' ? msg : undefined), 100); }

function updatePick() {
  if (game.phase !== 'pick' && !ui.screens.pick) return; if (game.phase !== 'pick') return;
  const mine = game.picks.get(game.me.id); if (!mine) return;
  const pref = settings.prefOp && settings.prefOp[mine.side]; if (!mine.op && pref && !autoPicked && ![...game.picks.values()].some(p => p.side === mine.side && p.op === pref)) { autoPicked = true; net.send({ t: 'pick', op: pref }); }
  ui.pick(game, game.roster, mine.side, op => net.send({ t: 'pick', op }), () => { net.send({ t: 'ready' }); }, { round: game.round, map: game.mapName, site: game.siteName });
}
setInterval(() => { if (game.phase === 'pick') ui.pickTime((pickEnd - performance.now()) / 1000); }, 200);

function ensureLock() {
  ui.lock(); setTimeout(() => { if (inMatch && !document.pointerLockElement && !ui.screens.pause && !ui.screens.end && game.phase !== 'pick') pauseMenu('BEREIT?'); }, 400);
}
function pauseMenu(title) {
  if (ui.screens.pause) return; ui.pause(() => ui.lock(), () => ui.settingsPanel(settings), () => leave(), title);
}
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && inMatch && !game.chatOpen && game.phase !== 'pick' && !ui.screens.end) setTimeout(() => { if (!document.pointerLockElement && !game.chatOpen) pauseMenu('PAUSE'); }, 60);
  else if (document.pointerLockElement) ui.remove('pause');
});
canvas.addEventListener('mousedown', () => { if (inMatch && !document.pointerLockElement && game.phase !== 'pick' && !ui.screens.pause && !game.chatOpen) ui.lock(); if (game.dead) game.specIdx++; });
addEventListener('mousedown', e => { if (game.dead && document.pointerLockElement && e.button === 0) game.specIdx++; });

// ---------------------------------------------------------------- Hauptschleife
let last = performance.now(), clearedIdle = false;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (game.active) { clearedIdle = false; game.frame(dt, now); gfx.render(dt); audio.rain(gfx.rainOut, gfx.rainIn); }
  else if (!clearedIdle) { gfx.renderer.clear(); clearedIdle = true; }
}
requestAnimationFrame(loop);
// ---------------------------------------------------------------- Menü / Konto
const menu = new Menu(ui, { settings, save, maps: mapList(), net: (t, d) => ui.cb.net(t, d), settingsPanel: () => ui.settingsPanel(settings, true), loginScreen: () => openLogin(), onLogout: () => { sessionStorage.removeItem('fp_guest'); openLogin(); } });
function showMenu(err) { if (inMatch) return; menu.show(err); if (!err) setTimeout(() => { runPendingJoin(); menu.handlePayReturn(); }, 150); }
// Einladungslink von der Startseite (/play?join=CODE): nach dem Anmelden direkt der Gruppe beitreten
function runPendingJoin() {
  const c = sessionStorage.getItem('fp_join'); if (!c || inMatch || api.local) return; sessionStorage.removeItem('fp_join');
  ui.cb.net('join', { name: api.profile ? api.profile.name : (settings.name || 'Spieler'), code: c });
}
// Lokaler Modus: Die im Browser laufende Spiel-Logik (hub/room) bekommt dieselben Konto-Hooks wie der Server, damit Runden Coins, XP,
// Missionsfortschritt und Matchstatistik in das lokale Profil schreiben.
async function attachLocalEconomy() {
  const [hub, room, eco, loc] = await Promise.all([import('../server/hub.js'), import('../server/room.js'), import('../server/economy.js'), import('./localapi.js')]);
  hub.hooks.ticket = t => { if (t !== 'local') return null; const a = loc.account(); return { id: a.id, name: a.name, sid: 'local' }; };
  hub.hooks.loadout = id => eco.loadoutById(id);
  room.hooks.award = (id, key, info) => { const r = eco.awardRound(id, key, info); loc.handle('GET', '/me').catch(() => {}); return r; };   // handle() sichert den Stand
  room.hooks.match = (id, key, info) => { const r = eco.recordMatch(id, key, info); loc.handle('GET', '/me').catch(() => {}); return r; };
}
// Spiel-Verbindung mit dem Konto verknüpfen: Einmal-Ticket vom Server (die Sitzung selbst liegt im HttpOnly-Cookie)
async function bindAccount(ws = net.ws) {
  if (!api.profile || !ws || ws.readyState !== 1) return;
  try { ws.send(JSON.stringify({ t: 'auth', ticket: await api.wsTicket() })); } catch (e) { console.warn('Konto-Anbindung der Verbindung fehlgeschlagen', e.message); }
}
function openLogin(initial) {
  menu.hide(); if (menu.lobby) menu.lobby.show(true);
  loginScreen(ui, { initial, onDone: async () => { await bindAccount(); loadAccountSettings(); showMenu(); }, onGuest: () => { sessionStorage.setItem('fp_guest', '1'); showMenu(); } });
}
// Links aus E-Mails: /?verify=TOKEN (E-Mail bestätigen) und /?reset=TOKEN (Passwort zurücksetzen). Der Token wird sofort aus der Adresszeile entfernt.
async function handleMailLinks() {
  const q = new URLSearchParams(location.search), v = q.get('verify'), r = q.get('reset'); if (!v && !r) return null;
  history.replaceState({}, '', location.pathname);
  if (r) return { view: 'reset', token: r };
  try { const j = await api.verifyEmail(v); await api.refresh(); return { notice: { kind: 'good', msg: `E-Mail-Adresse bestätigt, willkommen ${j.name}! Du kannst dich jetzt anmelden.` } }; }
  catch (e) { return { notice: { kind: 'bad', msg: e.message } }; }
}
function onAward(m) {
  api.refresh();
  let h = `<b>Runde ${m.won ? 'gewonnen' : 'beendet'}</b> · +${m.coins} Coins · +${m.xp} XP`; for (const l of m.levelUps || []) h += `<br>LEVEL ${l.level}! +${l.coins} Coins`;
  menu.toast(h, 'good');
}
(async () => {
  await api.detect(); if (api.available) await api.restore();
  loadAccountSettings();
  // Verknüpfungen von der Startseite: /play?auth=login|register und /play?join=CODE
  const qp = new URLSearchParams(location.search), wantAuth = qp.get('auth'), wantJoin = (qp.get('join') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  if (qp.get('pay')) sessionStorage.setItem('fp_pay', JSON.stringify({ pay: qp.get('pay'), sid: (qp.get('session_id') || '').slice(0, 220) }));   // Rückkehr von Stripe merken
  if (wantAuth || qp.has('join') || qp.has('pay')) history.replaceState({}, '', location.pathname);
  if (wantJoin.length === 4) sessionStorage.setItem('fp_join', wantJoin);
  const link = api.available && !api.local ? await handleMailLinks() : null;
  try { const { Lobby3D } = await import('./lobby3d.js'); const l = new Lobby3D(document.body); l.setQuality && l.setQuality(settings.quality); menu.setLobby(l); window.__lobby = l; } catch (e) { console.warn('3D-Lobby nicht verfügbar', e); }
  if (link && link.view === 'reset') openLogin(link);
  else if (api.available && !api.local && !api.profile && (link || wantAuth || !sessionStorage.getItem('fp_guest'))) openLogin(link || (wantAuth ? { view: wantAuth === 'register' ? 'register' : 'login' } : undefined));
  else { showMenu(); if (link && link.notice) menu.toast(esc(link.notice.msg), link.notice.kind); }
  menu.handlePayReturn();
})();
// Debug-Hook für Tests
window.__fp = { net, handle, ui, hud, settings };
