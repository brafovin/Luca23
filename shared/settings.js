// STRYKE – Spieler-Einstellungen: Standardwerte, Tastenbelegung und Prüfung (Server UND Client nutzen dieselbe Prüfung).
// Die Einstellungen eines Kontos werden serverseitig gespeichert (economy.js → acct.settings) und beim Anmelden angewendet.

// Aktionen mit Standard-Tasten (je Aktion bis zu 2 Belegungen). Tastennamen = KeyboardEvent.code, Maustasten = 'Mouse0'…'Mouse4'.
export const ACTIONS = [
  { id: 'forward', label: 'Vorwärts', grp: 'Bewegung', def: ['KeyW', ''] },
  { id: 'back', label: 'Rückwärts', grp: 'Bewegung', def: ['KeyS', ''] },
  { id: 'left', label: 'Links', grp: 'Bewegung', def: ['KeyA', ''] },
  { id: 'right', label: 'Rechts', grp: 'Bewegung', def: ['KeyD', ''] },
  { id: 'jump', label: 'Springen', grp: 'Bewegung', def: ['Space', ''] },
  { id: 'crouch', label: 'Ducken', grp: 'Bewegung', def: ['ControlLeft', 'KeyC'] },
  { id: 'sprint', label: 'Sprinten', grp: 'Bewegung', def: ['ShiftLeft', ''] },
  { id: 'leanL', label: 'Links lehnen · Kamera zurück', grp: 'Bewegung', def: ['KeyQ', ''] },
  { id: 'leanR', label: 'Rechts lehnen · Kamera weiter', grp: 'Bewegung', def: ['KeyE', ''] },
  { id: 'fire', label: 'Schießen', grp: 'Kampf', def: ['Mouse0', ''] },
  { id: 'aim', label: 'Zielen', grp: 'Kampf', def: ['Mouse2', ''] },
  { id: 'reload', label: 'Nachladen', grp: 'Kampf', def: ['KeyR', ''] },
  { id: 'w0', label: 'Primärwaffe', grp: 'Kampf', def: ['Digit1', ''] },
  { id: 'w1', label: 'Zweitwaffe', grp: 'Kampf', def: ['Digit2', ''] },
  { id: 'melee', label: 'Nahkampf', grp: 'Kampf', def: ['KeyV', ''] },
  { id: 'g1', label: 'Gadget 1', grp: 'Ausrüstung', def: ['KeyG', ''] },
  { id: 'g2', label: 'Gadget 2', grp: 'Ausrüstung', def: ['KeyT', ''] },
  { id: 'use', label: 'Benutzen (Türen)', grp: 'Ausrüstung', def: ['KeyF', ''] },
  { id: 'build', label: 'Verstärken / Barrikade (halten)', grp: 'Ausrüstung', def: ['KeyB', ''] },
  { id: 'device', label: 'Drohne / Kamera', grp: 'Ausrüstung', def: ['KeyZ', ''] },
  { id: 'ping', label: 'Markieren (Ping)', grp: 'Team', def: ['KeyX', 'Mouse1'] },
  { id: 'emote', label: 'Emote', grp: 'Team', def: ['KeyH', ''] },
  { id: 'chat', label: 'Team-Chat', grp: 'Team', def: ['Enter', ''] },
  { id: 'sb', label: 'Scoreboard (halten)', grp: 'Anzeige', def: ['Tab', ''] },
  { id: 'map', label: 'Taktikkarte', grp: 'Anzeige', def: ['KeyM', ''] },
];
export const ACTION_IDS = ACTIONS.map(a => a.id);
export const KEY_RE = /^(Key[A-Z]|Digit[0-9]|Numpad[A-Za-z0-9]{1,10}|Arrow(Up|Down|Left|Right)|F([1-9]|1[0-2])|Space|Tab|Enter|Backspace|Insert|Delete|Home|End|Page(Up|Down)|CapsLock|Shift(Left|Right)|Control(Left|Right)|Alt(Left|Right)|Mouse[0-4]|Backquote|Minus|Equal|Bracket(Left|Right)|Semicolon|Quote|Comma|Period|Slash|Backslash|IntlBackslash)$/;
// Diese Tasten dürfen nicht belegt werden (Browser/Spiel brauchen sie)
export const RESERVED = new Set(['Escape', 'F5', 'F11', 'F12', 'MetaLeft', 'MetaRight', 'ContextMenu']);

export const DEFAULTS = Object.freeze({
  sens: 1, sensX: 1, sensY: 1, adsSens: 1, devSens: 0.7, invert: false,
  fov: 82, quality: 'med', weather: '', fullscreen: false,
  volume: 0.7, music: 0.35,
});
const NUM = { sens: [0.2, 3], sensX: [0.2, 3], sensY: [0.2, 3], adsSens: [0.3, 1.5], devSens: [0.2, 2], fov: [60, 110], volume: [0, 1], music: [0, 1] };
const WEATHER = ['', 'golden', 'overcast', 'rain', 'storm', 'night'], QUALITY = ['low', 'med', 'high'];

// Prüft ein (teilweises) Einstellungsobjekt; gibt nur gültige Felder zurück. Wird vom Server vor dem Speichern und vom Client beim Laden benutzt.
export function sanitize(o) {
  const out = {}; if (!o || typeof o !== 'object') return out;
  for (const [k, [lo, hi]] of Object.entries(NUM)) { const v = +o[k]; if (o[k] !== undefined && o[k] !== null && o[k] !== '' && Number.isFinite(v)) out[k] = Math.round(Math.min(hi, Math.max(lo, v)) * 100) / 100; }
  if (typeof o.invert === 'boolean') out.invert = o.invert;
  if (typeof o.fullscreen === 'boolean') out.fullscreen = o.fullscreen;
  if (QUALITY.includes(o.quality)) out.quality = o.quality;
  if (typeof o.weather === 'string' && WEATHER.includes(o.weather)) out.weather = o.weather;
  if (o.keys && typeof o.keys === 'object') {
    const keys = {};
    for (const id of ACTION_IDS) {
      const v = o.keys[id]; if (!Array.isArray(v)) continue;
      const pair = [0, 1].map(i => (typeof v[i] === 'string' && (v[i] === '' || (KEY_RE.test(v[i]) && !RESERVED.has(v[i])))) ? v[i] : '');
      if (pair[0] === pair[1]) pair[1] = '';
      keys[id] = pair;
    }
    out.keys = keys;
  }
  if (o.prefOp && typeof o.prefOp === 'object') { const p = {}; for (const side of ['0', '1']) { const v = o.prefOp[side]; if (typeof v === 'string' && /^[a-z0-9_]{1,20}$/.test(v)) p[side] = v; } out.prefOp = p; }
  return out;
}

// Vollständige Tastenbelegung (Standard + eigene Änderungen): { aktion: [taste1, taste2] }
export function resolveKeys(keys) {
  const r = {}; for (const a of ACTIONS) { const v = keys && Array.isArray(keys[a.id]) ? keys[a.id] : a.def; r[a.id] = [v[0] || '', v[1] || '']; } return r;
}
// Lesbarer Name einer Taste
export function keyLabel(code) {
  if (!code) return '–';
  const m = { Space: 'Leertaste', ShiftLeft: 'Shift', ShiftRight: 'Shift (rechts)', ControlLeft: 'Strg', ControlRight: 'Strg (rechts)', AltLeft: 'Alt', AltRight: 'Alt Gr', Tab: 'Tab', Enter: 'Eingabe', Backspace: '⌫', CapsLock: 'Feststell', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Mouse0: 'Linke Maustaste', Mouse1: 'Mausrad-Klick', Mouse2: 'Rechte Maustaste', Mouse3: 'Maus-Zusatztaste 1', Mouse4: 'Maus-Zusatztaste 2', Backquote: '^', Minus: 'ß', Equal: '´', Comma: ',', Period: '.', Slash: '-', Semicolon: 'Ö', Quote: 'Ä', BracketLeft: 'Ü', BracketRight: '+', Backslash: '#', IntlBackslash: '<', PageUp: 'Bild ↑', PageDown: 'Bild ↓', Insert: 'Einfg', Delete: 'Entf', Home: 'Pos1', End: 'Ende' };
  if (m[code]) return m[code]; if (/^Key[A-Z]$/.test(code)) return code.slice(3); if (/^Digit\d$/.test(code)) return code.slice(5); if (/^Numpad/.test(code)) return 'Num ' + code.slice(6); return code;
}
// Kurzer Name für die Anzeige im Spiel (erste belegte Taste einer Aktion)
export function actionKey(keys, id) { const v = keys && keys[id]; const c = v && (v[0] || v[1]); return c ? keyLabel(c).replace('Linke Maustaste', 'LMT').replace('Rechte Maustaste', 'RMT').replace('Mausrad-Klick', 'Mausrad') : '–'; }
