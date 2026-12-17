// STRYKE – lädt eine optionale Datei `.env` aus dem Projektordner in process.env (kein Zusatzpaket nötig).
// Bereits gesetzte Umgebungsvariablen haben Vorrang. Zeilen: NAME=Wert, # Kommentar, Werte dürfen in "…" oder '…' stehen.
// Die Datei steht in .gitignore und gehört nie ins Repository (enthält Geheimnisse wie STRIPE_SECRET_KEY).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ENV_FILE = process.env.STRYKE_ENV_FILE || path.join(ROOT, '.env');   // STRYKE_ENV_FILE: nur für Tests
export const envFileLoaded = [];

export function parseEnv(text) {
  const out = {};
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim(); if (!line || line.startsWith('#')) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line); if (!m) continue;
    let v = m[2].trim();
    const q = v[0] === '"' || v[0] === "'" ? v[0] : '';
    if (q && v.indexOf(q, 1) > 0) v = v.slice(1, v.indexOf(q, 1));   // "Wert mit Leerzeichen" # Kommentar
    else v = v.replace(/\s+#.*$/, '');                                // Wert # Kommentar
    out[m[1]] = v;
  }
  return out;
}

export function loadEnv(file = ENV_FILE) {
  let text; try { text = fs.readFileSync(file, 'utf8'); } catch { return []; }
  const loaded = [];
  for (const [k, v] of Object.entries(parseEnv(text))) { if (process.env[k] === undefined && v !== '') { process.env[k] = v; loaded.push(k); } }
  envFileLoaded.push(...loaded); return loaded;
}
loadEnv();
