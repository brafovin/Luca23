// FRACTURE POINT – einfache, dauerhafte JSON-Datenbank (atomares Schreiben).
// Speicherort: data/db.json (nicht über HTTP erreichbar), anpassbar per FP_DB.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DB_FILE = process.env.FP_DB || path.join(ROOT, 'data', 'db.json');
const empty = () => ({ v: 1, accounts: {}, names: {}, sessions: {}, payments: {}, awards: {} });

function load() {
  try { const d = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); return Object.assign(empty(), d); }
  catch (e) { if (e.code !== 'ENOENT') console.warn('[db] Lesefehler, starte leer:', e.message); return empty(); }
}
export const db = load();

let timer = null, writing = false, dirty = false;
function writeNow() {
  if (writing) { dirty = true; return; }
  writing = true; dirty = false;
  try {
    fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
    const tmp = DB_FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(db)); fs.renameSync(tmp, DB_FILE);
  } catch (e) { console.warn('[db] Schreibfehler:', e.message); }
  writing = false; if (dirty) writeNow();
}
export function save() { if (timer) return; timer = setTimeout(() => { timer = null; writeNow(); }, 120); }
export function flush() { if (timer) { clearTimeout(timer); timer = null; } writeNow(); }
process.on('exit', flush);
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { flush(); process.exit(0); });
