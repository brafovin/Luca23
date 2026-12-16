// FRACTURE POINT – Speicher des lokalen Modus (ohne Spielserver): ersetzt server/db.js im Browser (Import-Map in index.html).
// Der Fortschritt liegt in localStorage dieses Browsers. Er ist NICHT manipulationssicher und nicht geräteübergreifend –
// dafür gibt es den Spielserver mit Konten (Startdatei bzw. `npm run play`).
const KEY = 'fp_local_db_v1';
const empty = () => ({ v: 2, accounts: {}, names: {}, emails: {}, sessions: {}, tokens: {}, locks: {}, payments: {}, awards: {} });
function load() {
  let raw = null; try { raw = localStorage.getItem(KEY); } catch { /* Speicher gesperrt (z. B. privater Modus) */ }
  if (!raw) return empty();
  try { return Object.assign(empty(), JSON.parse(raw)); }
  catch (e) { try { localStorage.setItem(KEY + '_defekt', raw); } catch { /* egal */ } console.warn('[lokal] Gespeicherter Fortschritt war unlesbar und wurde als Kopie abgelegt:', KEY + '_defekt'); return empty(); }
}
export const db = load();
let timer = 0;
function write() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { console.warn('[lokal] Speichern fehlgeschlagen:', e.message); } }
export function save() { if (!timer) timer = setTimeout(() => { timer = 0; write(); }, 120); }
export function flush() { if (timer) { clearTimeout(timer); timer = 0; } write(); }
addEventListener('pagehide', flush); addEventListener('beforeunload', flush);
