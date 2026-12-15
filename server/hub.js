import { Room } from './room.js';

// Vom Server (server.js) gesetzt: Konto-Anbindung. Im Browser-Solo-Modus bleibt sie leer (keine Konten).
export const hooks = { ticket: null, loadout: null };
const conns = new Set();
// Meldet Verbindungen ab, deren Sitzung beendet wurde (Abmelden, Passwortwechsel, "überall abmelden"). sel: { sid } oder { acct, except }
export function unbind(sel) {
  for (const ws of conns) {
    if (!ws.acct || !(sel.sid ? ws.sid === sel.sid : ws.acct === sel.acct && ws.sid !== sel.except)) continue;
    const p = ws.room && ws.room.players.get(ws.pid); if (p) { p.acct = null; p.sk = null; }
    ws.acct = null; ws.sid = null; try { ws.send(JSON.stringify({ t: 'authed', ok: false })); } catch { /* Verbindung weg */ }
  }
}
const rooms = new Map();
const code = () => { let c; do { c = Math.random().toString(36).slice(2, 6).toUpperCase(); } while (rooms.has(c)); return c; };
const mkRoom = () => { const r = new Room(code(), rm => rooms.delete(rm.code)); rooms.set(r.code, r); return r; };

export function handleConnection(ws) {
  ws.name = 'Spieler'; ws.room = null; ws.pid = 0; ws.acct = null; ws.sid = null; conns.add(ws);
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    if (m.t === 'auth') {   // Einmal-Ticket aus POST /api/ws-ticket (nur mit gültiger Cookie-Sitzung erhältlich)
      const a = m.ticket && hooks.ticket && hooks.ticket(m.ticket);
      if (a) { ws.acct = a.id; ws.sid = a.sid; ws.name = a.name; ws.send(JSON.stringify({ t: 'authed', ok: true, name: a.name })); } else { ws.acct = null; ws.sid = null; ws.send(JSON.stringify({ t: 'authed', ok: false })); }
      return;
    }
    if (m.t === 'hello') { ws.name = String(m.name || 'Spieler').slice(0, 16); return; }
    if (m.t === 'ping') { ws.send(JSON.stringify({ t: 'pong', c: m.c })); return; }
    if (['create', 'join', 'quick', 'solo'].includes(m.t)) {
      if (ws.room) leave(ws);
      if (m.name && !ws.acct) ws.name = String(m.name).slice(0, 16);   // angemeldete Spieler behalten ihren Kontonamen
      let room = null;
      if (m.t === 'join') { room = rooms.get(String(m.code || '').toUpperCase()); if (!room) return ws.send(JSON.stringify({ t: 'error', msg: 'Raum nicht gefunden' })); }
      else if (m.t === 'quick') { room = [...rooms.values()].find(r => !r.solo && r.state === 'lobby' && r.humans().length < 10) || [...rooms.values()].find(r => !r.solo && r.state === 'match' && r.players.size && [...r.players.values()].some(p => p.bot)) || mkRoom(); }
      else { room = mkRoom(); if (m.t === 'solo') room.solo = true; }
      if (m.map && ['campus', 'villa', 'depot', 'lab'].includes(m.map) && room.state === 'lobby' && room.humans().length === 0) room.mapId = m.map;
      const p = room.addHuman(ws, ws.name);
      if (p && ws.acct) { p.acct = ws.acct; p.sk = hooks.loadout ? hooks.loadout(ws.acct) : null; if (room.state === 'match') room.broadcast(room.picksMsg()); }
      if (!p) return ws.send(JSON.stringify({ t: 'error', msg: 'Raum voll' }));
      ws.room = room; ws.send(JSON.stringify({ t: 'welcome', id: p.id, code: room.code }));
      room.sendRoom();
      if (room.state === 'match') room.syncJoiner(p);
      if (m.t === 'solo') { p.team = 0; room.startMatch(); }
      return;
    }
    if (ws.room) { const p = ws.room.players.get(ws.pid); if (p) ws.room.onMessage(p, m); }
  });
  ws.on('close', () => { conns.delete(ws); leave(ws); });
  ws.on('error', () => {});
}
function leave(ws) { if (ws.room) { ws.room.removePlayer(ws.pid); ws.room = null; } }

