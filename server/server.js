// FRACTURE POINT – HTTP + WebSocket Server
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import { Room } from './room.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +process.env.PORT || 3000;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

const server = http.createServer((req, res) => {
  let url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (url === '/' || url === '/index.html' || url === '/index.htm') url = '/client/index.html';
  else if (!/^\/(client|shared|three)\//.test(url) && fs.existsSync(path.join(ROOT, 'client', url))) url = '/client' + url;
  let file;
  if (url.startsWith('/three/')) file = path.join(ROOT, 'node_modules/three', url.slice(7));
  else if (url.startsWith('/client/') || url.startsWith('/shared/')) file = path.join(ROOT, url);
  else { url = '/client/index.html'; file = path.join(ROOT, url); }
  file = path.normalize(file);
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('404'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

const rooms = new Map();
const wss = new WebSocketServer({ server, maxPayload: 64 * 1024 });
const code = () => { let c; do { c = Math.random().toString(36).slice(2, 6).toUpperCase(); } while (rooms.has(c)); return c; };
const mkRoom = () => { const r = new Room(code(), rm => rooms.delete(rm.code)); rooms.set(r.code, r); return r; };

wss.on('connection', ws => {
  ws.name = 'Spieler'; ws.room = null; ws.pid = 0;
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    if (m.t === 'hello') { ws.name = String(m.name || 'Spieler').slice(0, 16); return; }
    if (m.t === 'ping') { ws.send(JSON.stringify({ t: 'pong', c: m.c })); return; }
    if (['create', 'join', 'quick', 'solo'].includes(m.t)) {
      if (ws.room) leave(ws);
      if (m.name) ws.name = String(m.name).slice(0, 16);
      let room = null;
      if (m.t === 'join') { room = rooms.get(String(m.code || '').toUpperCase()); if (!room) return ws.send(JSON.stringify({ t: 'error', msg: 'Raum nicht gefunden' })); }
      else if (m.t === 'quick') { room = [...rooms.values()].find(r => !r.solo && r.state === 'lobby' && r.humans().length < 10) || [...rooms.values()].find(r => !r.solo && r.state === 'match' && r.players.size && [...r.players.values()].some(p => p.bot)) || mkRoom(); }
      else { room = mkRoom(); if (m.t === 'solo') room.solo = true; }
      if (m.map && ['villa', 'depot', 'lab'].includes(m.map) && room.state === 'lobby' && room.humans().length === 0) room.mapId = m.map;
      const p = room.addHuman(ws, ws.name);
      if (!p) return ws.send(JSON.stringify({ t: 'error', msg: 'Raum voll' }));
      ws.room = room; ws.send(JSON.stringify({ t: 'welcome', id: p.id, code: room.code }));
      room.sendRoom();
      if (room.state === 'match') room.syncJoiner(p);
      if (m.t === 'solo') { p.team = 0; room.startMatch(); }
      return;
    }
    if (ws.room) { const p = ws.room.players.get(ws.pid); if (p) ws.room.onMessage(p, m); }
  });
  ws.on('close', () => leave(ws));
  ws.on('error', () => {});
});
function leave(ws) { if (ws.room) { ws.room.removePlayer(ws.pid); ws.room = null; } }

server.listen(PORT, () => console.log(`FRACTURE POINT läuft auf http://localhost:${PORT}`));
