// STRYKE – gemeinsame Spieldaten (Server + Client)
export const TICK = 30;            // Server-Tickrate
export const SNAP_RATE = 20;       // Snapshots / s
export const TEAM_ATK = 0, TEAM_DEF = 1;
export const TEAM_NAMES = ['VANGUARD', 'BASTION'];
export const TEAM_ROLE = ['ANGREIFER', 'VERTEIDIGER'];

// Lebenspunkte aller Operatoren werden mit diesem Faktor multipliziert: Die Zeit bis zum Abschuss lag bei ~0,3 s, Treffer entschieden jeden Kampf.
// Mit 1,5 braucht man 4–5 Körpertreffer (statt 3), Kämpfe werden lesbar und Teammitglieder überleben den ersten Kontakt.
export const HP_SCALE = 1.5;

export const RULES = {
  warmTime: 15, pickTime: 14, actionTime: 180, endTime: 6, roundsToWin: 4, maxRounds: 7, swapAfter: 3,
  captureTime: 8, captureRadius: 2.6,
};

export const PLAYER = {
  hw: 0.3, height: 1.8, crouchH: 1.2, eye: 1.68, crouchEye: 1.1,
  walk: 4.2, sprint: 6.0, crouch: 2.0, ads: 0.6, jump: 5.4, gravity: 13, step: 0.46,
};

// type: pistol | smg | ar | lmg | shotgun | dmr
export const WEAPONS = {
  p20:     { name: 'P-20 Compact', type: 'pistol', dmg: 29, rpm: 420, auto: false, mag: 15, reserve: 60, reload: 1.5, hip: 1.4, ads: 0.4, kick: 1.1, near: 12, far: 40, struct: 18, rng: 80 },
  magnum:  { name: 'Magnum R6', type: 'pistol', dmg: 62, rpm: 160, auto: false, mag: 6, reserve: 30, reload: 2.8, hip: 1.6, ads: 0.3, kick: 3.2, near: 15, far: 50, struct: 40, rng: 90 },
  hornet:  { name: 'Hornet MP', type: 'pistol', dmg: 19, rpm: 820, auto: true, mag: 20, reserve: 80, reload: 1.7, hip: 2.4, ads: 0.9, kick: 0.9, near: 10, far: 30, struct: 10, rng: 60 },
  rampart: { name: 'Rampart-12', type: 'shotgun', dmg: 11, pellets: 9, rpm: 75, auto: false, mag: 6, reserve: 24, reload: 3.2, hip: 3.8, ads: 2.8, kick: 5.5, near: 6, far: 20, struct: 22, rng: 40, headMul: 1.4, shellReload: true },
  hex8:    { name: 'Hex-8 Auto', type: 'shotgun', dmg: 9, pellets: 8, rpm: 190, auto: false, mag: 8, reserve: 32, reload: 3.4, hip: 3.6, ads: 2.6, kick: 4.2, near: 6, far: 18, struct: 18, rng: 40, headMul: 1.4, shellReload: true },
  orbit9:  { name: 'Orbit-9 SMG', type: 'smg', dmg: 22, rpm: 950, auto: true, mag: 30, reserve: 120, reload: 2.0, hip: 1.9, ads: 0.7, kick: 0.9, near: 14, far: 36, struct: 12, rng: 90 },
  vx9:     { name: 'VX-9 SMG', type: 'smg', dmg: 25, rpm: 880, auto: true, mag: 32, reserve: 128, reload: 2.1, hip: 1.8, ads: 0.65, kick: 1.0, near: 14, far: 36, struct: 12, rng: 90 },
  k16:     { name: 'K-16 Rifle', type: 'ar', dmg: 34, rpm: 700, auto: true, mag: 30, reserve: 120, reload: 2.4, hip: 1.6, ads: 0.45, kick: 1.35, near: 24, far: 60, struct: 20, rng: 150 },
  aegis18: { name: 'Aegis-18 Rifle', type: 'ar', dmg: 37, rpm: 620, auto: true, mag: 30, reserve: 120, reload: 2.4, hip: 1.6, ads: 0.42, kick: 1.5, near: 26, far: 64, struct: 22, rng: 150 },
  volt_c:  { name: 'V-C Carbine', type: 'ar', dmg: 31, rpm: 760, auto: true, mag: 30, reserve: 120, reload: 2.2, hip: 1.7, ads: 0.5, kick: 1.2, near: 20, far: 52, struct: 18, rng: 140 },
  maul:    { name: 'Maul-240 LMG', type: 'lmg', dmg: 35, rpm: 610, auto: true, mag: 60, reserve: 180, reload: 5.2, hip: 2.1, ads: 0.7, kick: 1.7, near: 26, far: 66, struct: 28, rng: 150 },
  sage_m:  { name: 'Lancet DMR', type: 'dmr', dmg: 60, rpm: 330, auto: false, mag: 12, reserve: 48, reload: 2.7, hip: 2.4, ads: 0.15, kick: 2.6, near: 40, far: 90, struct: 28, rng: 200 },
  longview:{ name: 'Longview DMR', type: 'dmr', dmg: 74, rpm: 200, auto: false, mag: 10, reserve: 40, reload: 3.0, hip: 2.6, ads: 0.1, kick: 3.0, near: 50, far: 110, struct: 34, rng: 220 },
};

// Gadget-Definitionen (Anzeige + Zähler)
export const GADGETS = {
  charge:  { name: 'Hohlladung', icon: '◉', desc: 'Haftet an Wand/Tür. Erneut drücken zum Zünden. Öffnet auch verstärkte Wände.' },
  sonar:   { name: 'Sonar-Puls', icon: '◎', desc: 'Haftet an Fläche. Ortet Gegner in 11 m durch Wände.' },
  emp:     { name: 'EMP-Granate', icon: '⚡', desc: 'Deaktiviert Kameras, Fallen, Störsender & Drohnen im Radius.' },
  blast:   { name: 'Druckgranate', icon: '✸', desc: 'Detoniert bei Aufprall. Zerstört weiche Wände.' },
  stim:    { name: 'Stim-Dart', icon: '✚', desc: 'Heilt Verbündete im Fadenkreuz (+40). Ohne Ziel: sich selbst.' },
  shield:  { name: 'Bastion-Schild', icon: '▮', desc: 'Stellbare ballistische Barriere (600 HP).' },
  mine:    { name: 'Schockmine', icon: '✺', desc: 'Detoniert bei Annäherung von Gegnern.' },
  sentry:  { name: 'Sentry-Kamera', icon: '◉', desc: 'Platzierbare Überwachungskamera.' },
  rod:     { name: 'Statik-Stab', icon: '⎍', desc: 'Neutralisiert Hohlladungen an dieser Wand.' },
  jammer:  { name: 'Störsender', icon: '⌁', desc: 'Stört Drohnen & Sonar im Radius 9 m.' },
  flash:   { name: 'Blendgranate', icon: '☀', desc: 'Blendet alle Blickenden im Radius.' },
  smoke:   { name: 'Rauchgranate', icon: '☁', desc: 'Erzeugt dichte Sichtbarriere.' },
  wire:    { name: 'Stacheldraht', icon: '≋', desc: 'Verlangsamt & verletzt Gegner.' },
  impact:  { name: 'Aufschlag-Granate', icon: '✷', desc: 'Kleine Sprengung – öffnet Sichtlöcher in weichen Wänden.' },
};

// Operator-Katalog. g1 = einzigartiges Gadget, g2 = Zusatz-Gadget
export const OPERATORS = {
  ram:   { id: 'ram', team: 0, name: 'RAM', role: 'Brecher', hp: 125, speed: 0.92, armor: 3, color: '#c9602a', primary: 'rampart', secondary: 'p20', g1: ['charge', 2], g2: ['flash', 2],
           bio: 'Ex-Pionier. Wo andere Türen suchen, schafft RAM sich eigene.' },
  orbit: { id: 'orbit', team: 0, name: 'ORBIT', role: 'Aufklärer', hp: 100, speed: 1.1, armor: 1, color: '#2a9bc9', primary: 'orbit9', secondary: 'hornet', g1: ['sonar', 3], g2: ['flash', 2],
           bio: 'Hört, was Wände verschlucken. Sonar zeigt jede Bewegung.' },
  volt:  { id: 'volt', team: 0, name: 'VOLT', role: 'Elektronik', hp: 110, speed: 1.0, armor: 2, color: '#d6c22a', primary: 'k16', secondary: 'p20', g1: ['emp', 3], g2: ['flash', 2],
           bio: 'Schaltet Kameras, Minen und Drohnen im Handumdrehen ab.' },
  havoc: { id: 'havoc', team: 0, name: 'HAVOC', role: 'Sprengmeister', hp: 125, speed: 0.92, armor: 3, color: '#b83030', primary: 'maul', secondary: 'magnum', g1: ['blast', 3], g2: ['smoke', 2],
           bio: 'Druckwellen reißen Gipswände auf. Subtil ist anders.' },
  sage:  { id: 'sage', team: 0, name: 'SAGE', role: 'Sanitäter', hp: 100, speed: 1.08, armor: 1, color: '#3fb86a', primary: 'sage_m', secondary: 'p20', g1: ['stim', 4], g2: ['smoke', 2],
           bio: 'Hält das Team im Gefecht. Stim-Darts heilen auf Distanz.' },
  bulwark:{ id: 'bulwark', team: 1, name: 'BULWARK', role: 'Anker', hp: 125, speed: 0.92, armor: 3, color: '#5a6c8f', primary: 'aegis18', secondary: 'magnum', g1: ['shield', 1], g2: ['impact', 2], rf: 2,
           bio: 'Wo BULWARK steht, kommt keiner durch. Ballistischer Schild inklusive.' },
  snare: { id: 'snare', team: 1, name: 'SNARE', role: 'Fallensteller', hp: 100, speed: 1.1, armor: 1, color: '#8f5a7a', primary: 'vx9', secondary: 'hornet', g1: ['mine', 3], g2: ['wire', 3], rf: 2,
           bio: 'Jeder Türrahmen ist eine Falle. Schockminen reagieren auf Schritte.' },
  argus: { id: 'argus', team: 1, name: 'ARGUS', role: 'Überwachung', hp: 100, speed: 1.05, armor: 1, color: '#4f9f9f', primary: 'longview', secondary: 'p20', g1: ['sentry', 3], g2: ['wire', 2], rf: 2,
           bio: 'Allsehendes Auge. Sentry-Kameras decken jeden Winkel ab.' },
  static:{ id: 'static', team: 1, name: 'STATIK', role: 'Anti-Breach', hp: 110, speed: 1.0, armor: 2, color: '#9f9f4f', primary: 'volt_c', secondary: 'p20', g1: ['rod', 3], g2: ['impact', 2], rf: 3,
           bio: 'Elektrisiert verstärkte Wände – Hohlladungen verpuffen wirkungslos.' },
  null:  { id: 'null', team: 1, name: 'NULL', role: 'Störer', hp: 110, speed: 1.0, armor: 2, color: '#6f4fa0', primary: 'hex8', secondary: 'magnum', g1: ['jammer', 2], g2: ['wire', 2], rf: 2,
           bio: 'Funkstille. Drohnen und Sonar fallen in seinem Radius aus.' },
};
export const OP_LIST = Object.keys(OPERATORS);
export const opsOfTeam = t => OP_LIST.filter(k => OPERATORS[k].team === t);

export const BOT_NAMES = ['Kilo', 'Rook', 'Dagger', 'Echo-7', 'Nyx', 'Talon', 'Vesper', 'Cobalt', 'Mirage', 'Ghost', 'Onyx', 'Raven', 'Slate', 'Zephyr', 'Atlas', 'Cinder', 'Lumen', 'Quartz'];

export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;

// Bewegungsfaktor je Operator / Waffe (Server + Client-Prediction)
export function moveMul(opId, wid) {
  const op = OPERATORS[opId]; const w = WEAPONS[wid]; if (!op) return 1;
  return op.speed * (w && w.type === 'lmg' ? 0.93 : w && w.type === 'dmr' ? 0.97 : 1);
}
