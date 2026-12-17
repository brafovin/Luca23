// STRYKE – Ein-Klick-Start: installiert fehlende Abhängigkeiten, startet den Spielserver und öffnet das Spiel im Browser.
// Aufruf: node scripts/play.mjs   (oder: npm run play, Startdateien „Spiel starten.bat“ / „Spiel starten.command“ / start.sh)
// Umgebung: PORT (Standard 3000), FP_NO_OPEN=1 (Browser nicht öffnen); weitere Einstellungen (STRIPE_SECRET_KEY …) in der Datei .env
import '../server/env.js';   // .env lesen (PORT, STRIPE_* …) – auch der Starter braucht den PORT
import { spawn, spawnSync } from 'child_process';
import fs from 'fs'; import net from 'net'; import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +process.env.PORT || 3000, URL = `http://localhost:${PORT}`;
const say = m => console.log('[STRYKE] ' + m);
const die = m => { console.error('\n[STRYKE] FEHLER: ' + m + '\n'); process.exit(1); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

if (+process.versions.node.split('.')[0] < 18) die(`Node.js ${process.versions.node} ist zu alt. Bitte Node.js 18 oder neuer installieren: https://nodejs.org`);

// 1) Abhängigkeiten
if (!['ws', 'three', 'nodemailer'].every(m => fs.existsSync(path.join(ROOT, 'node_modules', m)))) {
  say('Installiere Abhängigkeiten (einmalig) …');
  const r = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['install', '--no-audit', '--no-fund'], { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) die('npm install ist fehlgeschlagen. Bitte Internetverbindung prüfen und erneut starten.');
}

// 2) Läuft schon ein Spielserver auf diesem Port? Dann nur den Browser öffnen.
async function isGame() { try { const r = await fetch(URL + '/api/status', { signal: AbortSignal.timeout(1500) }); return (await r.json()).ok === true; } catch { return false; } }
const portBusy = () => new Promise(res => { const s = net.connect(PORT, '127.0.0.1'); s.on('connect', () => { s.destroy(); res(true); }); s.on('error', () => res(false)); });
function open(url) {
  if (process.env.FP_NO_OPEN === '1') return;
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { const c = spawn(cmd, args, { stdio: 'ignore', detached: true }); c.on('error', () => say(`Bitte öffne ${url} im Browser.`)); c.unref(); } catch { say(`Bitte öffne ${url} im Browser.`); }
}
if (await isGame()) { say(`Der Spielserver läuft bereits – öffne ${URL}  (Änderungen an .env gelten erst nach einem Neustart des Servers)`); open(URL + '/play'); process.exit(0); }
if (await portBusy()) die(`Port ${PORT} wird von einem anderen Programm benutzt. Beende es oder starte mit einem anderen Port (Windows: set PORT=3001 && npm run play, Mac/Linux: PORT=3001 npm run play).`);

// 3) Server starten, auf Bereitschaft warten, Browser öffnen
say('Starte den Spielserver …');
const child = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, stdio: 'inherit', env: process.env });
child.on('exit', code => { if (code) console.error(`\n[STRYKE] Der Spielserver wurde mit Code ${code} beendet.`); process.exit(code ?? 0); });
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { child.kill('SIGTERM'); setTimeout(() => process.exit(0), 1500).unref(); });
let up = false; for (let i = 0; i < 100 && !up; i++) { up = await isGame(); if (!up) await sleep(200); }
if (!up) { child.kill('SIGTERM'); die('Der Spielserver ist nach 20 Sekunden nicht erreichbar.'); }
say(`Bereit: ${URL}  (Beenden mit Strg+C oder Fenster schließen)`);
open(URL + '/play');
