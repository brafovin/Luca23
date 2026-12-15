// FRACTURE POINT – HTTP + WebSocket Server
import http from 'http';
import fs from 'fs';
import path from 'path';
import { handleConnection, unbind } from './hub.js';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import { Room } from './room.js';
import { handleApi } from './api.js';
import { hooks as hubHooks } from './hub.js';
import { hooks as roomHooks } from './room.js';
import * as eco from './economy.js';
import * as auth from './auth.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +process.env.PORT || 3000;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

const server = http.createServer((req, res) => {
  if ((req.url || '').startsWith('/api/')) return handleApi(req, res);
  let url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (url === '/' || url === '/index.html' || url === '/index.htm') url = '/client/index.html';
  else if (!/^\/(client|shared|three|server)\//.test(url) && fs.existsSync(path.join(ROOT, 'client', url))) url = '/client' + url;
  let file;
  if (url.startsWith('/three/')) file = path.join(ROOT, 'node_modules/three', url.slice(7));
  else if (url.startsWith('/client/') || url.startsWith('/shared/') || url.startsWith('/server/')) file = path.join(ROOT, url);
  else { url = '/client/index.html'; file = path.join(ROOT, url); }
  file = path.normalize(file);
  // nur Spiel-Ordner ausliefern (verhindert Zugriff auf data/, .env usw. per ../)
  const okDirs = ['client', 'shared', 'server'].map(d => path.join(ROOT, d) + path.sep).concat([path.join(ROOT, 'node_modules', 'three') + path.sep]);
  if (!okDirs.some(d => file.startsWith(d))) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('404'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
    res.end(data);
  });
});

// Konto-System an Spiel-Server anbinden
hubHooks.ticket = t => auth.redeemTicket(t);
auth.events.onRevoke = unbind;
auth.cleanupLoop();
hubHooks.loadout = id => eco.loadoutById(id);
roomHooks.award = (id, key, info) => eco.awardRound(id, key, info);
roomHooks.match = (id, key, info) => eco.recordMatch(id, key, info);
// WebSocket nur von der eigenen Seite (Schutz vor fremden Webseiten, die sich mit Browser-Cookies verbinden wollen); Nicht-Browser-Clients senden keinen Origin
const allowedHosts = () => [process.env.FP_BASE_URL, ...(process.env.FP_ALLOWED_ORIGINS || '').split(',')].filter(Boolean).map(u => { try { return new URL(u).host; } catch { return ''; } });
const wss = new WebSocketServer({ server, maxPayload: 64 * 1024, verifyClient: ({ origin, req }) => { if (!origin) return true; try { const h = new URL(origin).host; return h === req.headers.host || allowedHosts().includes(h); } catch { return false; } } });
wss.on('connection', handleConnection);

import { mailConfigured } from './mail.js';
server.listen(PORT, () => {
  console.log(`FRACTURE POINT läuft auf http://localhost:${PORT}`);
  console.log(`[konto] E-Mail-Versand: ${mailConfigured() ? 'SMTP aktiv' : 'NICHT konfiguriert (SMTP_URL fehlt) – Mails landen nur in data/outbox.log'} · Bestätigung der E-Mail vor Login: ${auth.verifyRequired() ? 'erforderlich' : 'nicht erzwungen'}`);
  if (mailConfigured() && !process.env.FP_BASE_URL) console.warn('[konto] FP_BASE_URL fehlt: Mail-Links können nicht erzeugt werden. Beispiel: FP_BASE_URL=https://spiel.example.com');
});
