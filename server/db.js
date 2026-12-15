// FRACTURE POINT – dauerhafte JSON-Datenbank (atomares Schreiben, Dateirechte 0600, rollierendes Backup).
// Speicherort: data/db.json (nicht über HTTP erreichbar), anpassbar per FP_DB.
// Hinweis: Eine einzelne JSON-Datei reicht für einen Spielserver-Prozess. Für mehrere Instanzen wird eine echte Datenbank (z. B. PostgreSQL) benötigt.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DB_FILE = process.env.FP_DB || path.join(ROOT, 'data', 'db.json');
const BAK = DB_FILE + '.bak';
export const DB_VERSION = 2;
const empty = () => ({ v: DB_VERSION, accounts: {}, names: {}, emails: {}, sessions: {}, tokens: {}, locks: {}, payments: {}, awards: {} });

function migrate(d) {
  const o = Object.assign(empty(), d);
  if ((d.v || 1) < 2) o.sessions = {};          // alte Bearer-Sitzungen (v1) werden durch Cookie-Sitzungen ersetzt
  for (const a of Object.values(o.accounts)) {
    if (a.email === undefined) a.email = null;
    if (a.emailVerified === undefined) a.emailVerified = false;
    if (!a.avatar) a.avatar = 'a1';
    a.lastLogin = a.lastLogin || null;
    a.stats = Object.assign({ kills: 0, heads: 0, wins: 0, rounds: 0, marks: 0, rf: 0, mp: 0, mw: 0, ml: 0 }, a.stats);
  }
  o.v = DB_VERSION; return o;
}
function readFile(f) { return JSON.parse(fs.readFileSync(f, 'utf8')); }
function load() {
  try { return migrate(readFile(DB_FILE)); }
  catch (e) {
    if (e.code === 'ENOENT') return empty();
    console.warn('[db] Lesefehler in', DB_FILE, '–', e.message);
    try { const d = migrate(readFile(BAK)); console.warn('[db] Wiederhergestellt aus Backup', BAK); return d; } catch { /* kein Backup */ }
    throw new Error('Datenbank ist beschädigt und es gibt kein lesbares Backup. Starte nicht mit leerer Datenbank, um Konten nicht zu überschreiben: ' + DB_FILE);
  }
}
export const db = load();

let timer = null, writing = false, dirty = false, lastBak = 0;
function writeNow() {
  if (writing) { dirty = true; return; }
  writing = true; dirty = false;
  try {
    fs.mkdirSync(path.dirname(DB_FILE), { recursive: true, mode: 0o700 });
    const tmp = DB_FILE + '.tmp', fd = fs.openSync(tmp, 'w', 0o600);
    try { fs.writeSync(fd, JSON.stringify(db)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    if (fs.existsSync(DB_FILE) && Date.now() - lastBak > 10 * 60 * 1000) { try { fs.copyFileSync(DB_FILE, BAK); fs.chmodSync(BAK, 0o600); lastBak = Date.now(); } catch { /* Backup ist optional */ } }
    fs.renameSync(tmp, DB_FILE);
  } catch (e) { console.warn('[db] Schreibfehler:', e.message); }
  writing = false; if (dirty) writeNow();
}
export function save() { if (timer) return; timer = setTimeout(() => { timer = null; writeNow(); }, 120); }
export function flush() { if (timer) { clearTimeout(timer); timer = null; } writeNow(); }
process.on('exit', flush);
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { flush(); process.exit(0); });
