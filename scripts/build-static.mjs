// Baut ein statisches Verzeichnis (public/) für Hosting ohne eigenen Server (z. B. Vercel).
// Dort läuft das Spiel im lokalen Modus (Solo gegen Bots, Server-Logik und Wirtschaft im Browser; Speicher: localStorage statt server/db.js, per Import-Map).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'public');
fs.rmSync(out, { recursive: true, force: true });
const cp = (a, b, filter) => fs.cpSync(path.join(root, a), path.join(out, b), { recursive: true, filter });
cp('client', 'client'); cp('shared', 'shared'); cp('server', 'server', f => !/(^|[\\/])(server|api|db|pay|auth|mail)\.js$/.test(f));
// Seiten: / = Landingpage, /play = Spiel, /impressum und /datenschutz = Rechtstexte (vercel.json: cleanUrls)
cp('client/site/landing.html', 'index.html'); cp('client/index.html', 'play/index.html');
cp('client/site/impressum.html', 'impressum.html'); cp('client/site/datenschutz.html', 'datenschutz.html');
cp('node_modules/three/build', 'three/build', f => !/\.(cjs)$/.test(f));
cp('node_modules/three/examples/jsm', 'three/examples/jsm');
console.log('public/ erstellt');
