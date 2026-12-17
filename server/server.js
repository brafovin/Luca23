// STRYKE – HTTP + WebSocket Server
import './env.js';   // liest die optionale Datei .env (STRIPE_SECRET_KEY …) – muss vor allen anderen Modulen laufen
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
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8' };

const server = http.createServer((req, res) => {
  if ((req.url || '').startsWith('/api/')) return handleApi(req, res);
  const qs = (req.url || '').split('?')[1] || '';
  let url = decodeURIComponent((req.url || '/').split('?')[0]);
  // Seiten: / = Landingpage, /play = das Spiel, /impressum und /datenschutz = Rechtstexte (alle unter client/ bzw. client/site/)
  const PAGES = { '/': '/client/site/landing.html', '/index.html': '/client/site/landing.html', '/play': '/client/index.html', '/play/': '/client/index.html', '/impressum': '/client/site/impressum.html', '/datenschutz': '/client/site/datenschutz.html' };
  if (url === '/' && /(^|&)(verify|reset|pay)=/.test(qs)) url = '/client/index.html';   // ältere Mail-/Zahlungs-Links (/?verify=…, /?pay=…) führen weiter direkt ins Spiel
  else if (PAGES[url]) url = PAGES[url];
  else if (!/^\/(client|shared|three|server)\//.test(url) && fs.existsSync(path.join(ROOT, 'client', 'site', url))) url = '/client/site' + url;
  else if (!/^\/(client|shared|three|server)\//.test(url) && fs.existsSync(path.join(ROOT, 'client', url))) url = '/client' + url;
  let file;
  if (url.startsWith('/three/')) file = path.join(ROOT, 'node_modules/three', url.slice(7));
  else if (url.startsWith('/client/') || url.startsWith('/shared/') || url.startsWith('/server/')) file = path.join(ROOT, url);
  else { url = '/client/site/landing.html'; file = path.join(ROOT, url); }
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
import { payStatus } from './pay.js';
import { envFileLoaded } from './env.js';
server.listen(PORT, () => {
  console.log(`STRYKE läuft auf http://localhost:${PORT}`);
  const ps = payStatus();
  if (envFileLoaded.length) console.log(`[konfig] .env gelesen: ${envFileLoaded.join(', ')}`);
  if (ps.configured) {
    console.log(`[zahlung] Stripe aktiv (${ps.mode === 'live' ? 'LIVE – echte Zahlungen' : 'Testmodus – keine echten Zahlungen'}) · Webhook-Secret: ${ps.webhook ? 'gesetzt' : 'FEHLT (Freischaltung dann nur über die Rückkehr-Seite)'} · Rückkehr-Adresse: ${ps.publicUrl || '(aus der Anfrage)'}`);
    for (const pr of ps.problems) console.warn('[zahlung] Hinweis:', pr);
  } else console.log(`[zahlung] Premium-Kauf AUS: ${ps.problems.join('; ')} – siehe README „Premium Battle Pass einrichten“ und .env.example`);
  console.log(`[konto] E-Mail-Versand: ${mailConfigured() ? 'SMTP aktiv' : 'NICHT konfiguriert (SMTP_URL fehlt) – Mails landen nur in data/outbox.log'} · Bestätigung der E-Mail vor Login: ${auth.verifyRequired() ? 'erforderlich' : 'nicht erzwungen'}`);
  if (mailConfigured() && !process.env.FP_BASE_URL) console.warn('[konto] FP_BASE_URL fehlt: Mail-Links können nicht erzeugt werden. Beispiel: FP_BASE_URL=https://spiel.example.com');
});
