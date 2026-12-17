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
// Gruppen-Codes: 4 Zeichen, ohne verwechselbare Zeichen (0/O, 1/I); jeder Code ist unter den offenen Räumen eindeutig
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', MAX_ROOMS = 300, MAP_OK = ['campus', 'villa', 'depot', 'lab'];
const code = () => { let c; do { c = ''; for (let i = 0; i < 4; i++) c += ALPHA[Math.floor(Math.random() * ALPHA.length)]; } while (rooms.has(c)); return c; };
const mkRoom = kind => { const r = new Room(code(), rm => rooms.delete(rm.code)); r.kind = kind; r.solo = kind === 'solo'; rooms.set(r.code, r); return r; };
const normCode = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const fail = (ws, msg) => { try { ws.send(JSON.stringify({ t: 'error', msg })); } catch { /* Verbindung weg */ } };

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
      const now = Date.now(); if (now - (ws.lastJoin || 0) < 600) return; ws.lastJoin = now;   // Doppelklick-Schutz: keine doppelten Gruppen
      if (m.name && !ws.acct) ws.name = String(m.name).slice(0, 16);   // angemeldete Spieler behalten ihren Kontonamen
      let room = null;
      if (m.t === 'join') {
        const c = normCode(m.code);
        if (c.length !== 4) return fail(ws, 'Bitte den 4-stelligen Gruppen-Code eingeben.');
        room = rooms.get(c);
        if (!room || room.kind === 'solo') return fail(ws, `Keine Gruppe mit dem Code ${c} gefunden.`);
        if (ws.room === room) { ws.send(JSON.stringify({ t: 'welcome', id: ws.pid, code: room.code })); room.sendRoom(); return; }   // schon Mitglied: nichts doppelt anlegen
        const why = room.joinError(); if (why) return fail(ws, why);
      } else if (m.t === 'quick') {
        // Matchmaking: öffentliche Suchlobbys (nie private Gruppen). Die fuellste offene Lobby zuerst; sonst eine neue.
        room = [...rooms.values()].filter(r => r.kind === 'mm' && r.state === 'lobby' && !r.joinError()).sort((a, b) => b.humans().length - a.humans().length)[0] || null;
        if (room && ws.room === room) return;
        if (!room) { if (rooms.size >= MAX_ROOMS) return fail(ws, 'Der Server ist ausgelastet. Bitte gleich nochmal versuchen.'); room = mkRoom('mm'); room.mapId = MAP_OK.includes(m.map) ? m.map : MAP_OK[Math.floor(Math.random() * MAP_OK.length)]; }
      } else {
        if (rooms.size >= MAX_ROOMS) return fail(ws, 'Der Server ist ausgelastet. Bitte gleich nochmal versuchen.');
        room = mkRoom(m.t === 'solo' ? 'solo' : 'group'); if (MAP_OK.includes(m.map)) room.mapId = m.map;
      }
      if (ws.room) leave(ws);   // erst nach bestandenen Prüfungen die alte Gruppe verlassen (ein Spieler ist nie in zwei Räumen)
      // Ein Konto ist nie doppelt in Gruppen: Meldet es sich in einem zweiten Fenster an, wird die ältere Verbindung aus ihrer Gruppe genommen
      if (ws.acct) for (const o of conns) if (o !== ws && o.acct === ws.acct && o.room) { const old = o.room; leave(o); try { o.send(JSON.stringify({ t: 'dup' })); } catch { /* Verbindung weg */ } void old; }
      const p = room.addHuman(ws, ws.name);
      if (!p) { if (room.humans().length === 0) room.destroy(); return fail(ws, 'Der Raum ist voll.'); }
      if (ws.acct) { p.acct = ws.acct; p.sk = hooks.loadout ? hooks.loadout(ws.acct) : null; if (room.state === 'match') room.broadcast(room.picksMsg()); }
      ws.room = room; ws.send(JSON.stringify({ t: 'welcome', id: p.id, code: room.code, kind: room.kind }));
      room.sendRoom();
      if (room.state === 'match') room.syncJoiner(p);
      if (m.t === 'solo') { p.team = 0; room.startMatch(); }
      return;
    }
    if (m.t === 'leave') { if (ws.room) { leave(ws); ws.send(JSON.stringify({ t: 'left' })); } return; }   // Gruppe verlassen, Verbindung bleibt
    if (ws.room) { const p = ws.room.players.get(ws.pid); if (p) ws.room.onMessage(p, m); }
  });
  ws.on('close', () => { conns.delete(ws); leave(ws); });
  ws.on('error', () => {});
}
function leave(ws) { if (ws.room) { ws.room.removePlayer(ws.pid); ws.room = null; } }

