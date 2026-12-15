// FRACTURE POINT – HTTP + WebSocket Server
import http from 'http';
import fs from 'fs';
import path from 'path';
import { handleConnection } from './hub.js';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import { Room } from './room.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +process.env.PORT || 3000;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

const server = http.createServer((req, res) => {
  let url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (url === '/' || url === '/index.html' || url === '/index.htm') url = '/client/index.html';
  else if (!/^\/(client|shared|three|server)\//.test(url) && fs.existsSync(path.join(ROOT, 'client', url))) url = '/client' + url;
  let file;
  if (url.startsWith('/three/')) file = path.join(ROOT, 'node_modules/three', url.slice(7));
  else if (url.startsWith('/client/') || url.startsWith('/shared/') || url.startsWith('/server/')) file = path.join(ROOT, url);
  else { url = '/client/index.html'; file = path.join(ROOT, url); }
  file = path.normalize(file);
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('404'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, maxPayload: 64 * 1024 });
wss.on('connection', handleConnection);

server.listen(PORT, () => console.log(`FRACTURE POINT läuft auf http://localhost:${PORT}`));
