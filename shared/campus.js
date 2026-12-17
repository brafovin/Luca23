// MERIDIAN CAMPUS – große 100x100-m-Karte (Hauptgebäude, Annex, Technikring, Parkplatz, Innenhöfe)
// Koordinaten: x nach Osten, z nach Süden. Etagenhöhe 3.2 m. rot k: Vorderseite eines Props = [+Z,+X,-Z,-X][k].
const PI = Math.PI, FH = 3.2;
export const CAMPUS_ROOMS = [];

const D = (c, w = 1.2, sw = 1) => ({ t: 'door', c, w, sw });   // 1,2 m: Spieler (Radius 0,3) und Bots passen auch bei außermittigem Lauf sicher durch
const Wn = (c, w = 1.6) => ({ t: 'window', c, w });
const A = (c, w = 1.8) => ({ t: 'arch', c, w });
const OPP = { in: 'out', out: 'in', '+u': '-u', '-u': '+u' };
function hash(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const LIGHT = { // Farbe, Intensität, Reichweite je Raumtyp
  office: [0xffe8c8, 1.0, 9], open: [0xfff0dc, 1.05, 11], meet: [0xf2e4d0, 0.85, 9], boardroom: [0xf0dcc0, 0.8, 11], server: [0xa8c8ff, 0.8, 11], lab: [0xd0e6ff, 1.1, 10],
  storage: [0xffd9a8, 0.7, 9], archive: [0xffe0b8, 0.7, 9], kitchen: [0xfff0d8, 1.0, 9], canteen: [0xffe6c4, 1.05, 11], wc: [0xe8f0ff, 0.8, 7], lounge: [0xffd8b0, 0.85, 9],
  reception: [0xffe4c0, 1.0, 9], security: [0xcfe0ff, 0.9, 8], print: [0xfff4e0, 0.9, 8], workshop: [0xffe0b0, 1.0, 10], foyer: [0xffe2bc, 0.95, 10], auditorium: [0xe8d0b0, 0.75, 11],
  stairs: [0xffe8d0, 0.75, 8], lobby: [0xfff0d8, 1.1, 13], vestibule: [0xe8f0ff, 0.9, 9], loading: [0xffd8a0, 0.9, 10], tech: [0xcfe0ff, 0.8, 8], it: [0xd0e0ff, 0.95, 8], guard: [0xfff0d0, 0.9, 7],
};
const NAMES = { office: 'BÜRO', open: 'GROSSRAUMBÜRO', meet: 'BESPRECHUNG', boardroom: 'VORSTANDSSAAL', server: 'RECHENZENTRUM', lab: 'LABOR', storage: 'LAGER', archive: 'ARCHIV', kitchen: 'TEEKÜCHE', canteen: 'KANTINE', wc: 'WC', lounge: 'LOUNGE', reception: 'EMPFANG', security: 'SICHERHEIT', print: 'DRUCKRAUM', workshop: 'WERKSTATT', foyer: 'FOYER', auditorium: 'AUDITORIUM', stairs: 'TREPPE', lobby: 'EINGANGSHALLE', vestibule: 'SCHLEUSE', loading: 'ANLIEFERUNG', tech: 'TECHNIK', it: 'IT-SUPPORT', guard: 'WACHHAUS' };

export function buildCampus(b) {
  CAMPUS_ROOMS.length = 0;
  b.bounds(-5, -5, 95, 95);

  // ------------------------------------------------------------------ Basis-Helfer
  const chk = (name, len, ops) => {
    ops.sort((p, q) => p.d - q.d);
    for (let i = 0; i < ops.length; i++) {
      const o = ops[i];
      if (o.d - o.w / 2 < 0.3 || o.d + o.w / 2 > len - 0.3) throw new Error(`Öffnung außerhalb: ${name} d=${o.d} w=${o.w} len=${len}`);
      if (i && o.d - o.w / 2 < ops[i - 1].d + ops[i - 1].w / 2 + 0.25) throw new Error(`Öffnungen überlappen: ${name} d=${o.d}`);
    }
  };
  // Wand mit Öffnungen in absoluten Koordinaten (c = Koordinate entlang der Wandachse)
  const wl = (fl, x0, z0, x1, z1, ops = [], type = 'soft', mat) => {
    const hor = z0 === z1; const len = Math.abs(hor ? x1 - x0 : z1 - z0); if (len < 0.3) return;
    const sg = Math.sign(hor ? x1 - x0 : z1 - z0);
    const o2 = ops.map(o => ({ t: o.t, w: o.w, sw: o.sw, d: (o.c - (hor ? x0 : z0)) * sg }));
    chk(`fl${fl} ${x0},${z0}->${x1},${z1}`, len, o2);
    for (const o of ops) if (o.t !== 'window') doorPts[fl].push(hor ? [o.c, z0] : [x0, o.c]);
    b.wall(fl, x0, z0, x1, z1, type, o2.map(o => ({ t: o.t, d: o.d, w: o.w, sw: o.sw })), mat);
  };
  const FL = fl => fl * FH;
  const pil = (fl, x, z) => b.box(x - 0.21, FL(fl), z - 0.21, x + 0.21, FL(fl) + 3.0, z + 0.21, 'concrete');
  const rail = (x0, z0, x1, z1, y) => b.box(Math.min(x0, x1) - 0.04, y, Math.min(z0, z1) - 0.04, Math.max(x0, x1) + 0.04, y + 1.05, Math.max(z0, z1) + 0.04, 'metal', 'prop', { decor: 'rail' });
  const lightAt = (fl, x, z, kind, k = 1) => { const L = LIGHT[kind] || LIGHT.office; b.light(x, FL(fl) + 2.7, z, L[1] * k, L[0], L[2]); };
  const floorIn = (fl, x0, z0, x1, z1, mat) => b.decor({ t: 'floor', x0, z0, x1, z1, y: FL(fl) + 0.012, mat });
  const floorOut = (x0, z0, x1, z1, mat, y = 0.004) => b.decor({ t: 'floor', x0, z0, x1, z1, y, mat });
  const doorPts = [[], []]; // Türmitten je Etage (für Freihaltung)
  const hole = []; // Treppenlöcher pro Gebäude wird in der Slab-Phase genutzt
  const stairRooms = {};

  // ------------------------------------------------------------------ Möblierung
  function makeH(R) {
    const rnd = rng(hash(R.id)); const ins = 0.2;
    const x0 = R.x0 + ins, x1 = R.x1 - ins, z0 = R.z0 + ins, z1 = R.z1 - ins, back = R.back, ns = back === 'N' || back === 'S';
    const W = ns ? x1 - x0 : z1 - z0, Dp = ns ? z1 - z0 : x1 - x0, y = FL(R.fl);
    const mir = rnd() < 0.5;
    const toW = (u, v) => { if (mir) u = W - u; switch (back) { case 'N': return [x0 + u, z0 + v]; case 'S': return [x1 - u, z1 - v]; case 'W': return [x0 + v, z0 + u]; default: return [x1 - v, z1 - u]; } };
    const base = { N: 0, E: 3, S: 2, W: 1 }[back], rU = { N: 1, S: 3, W: 0, E: 2 }[back];
    const rotOf = f => { let r; if (f === 'in') r = base; else if (f === 'out') r = base + 2; else if (f === '+u') r = mir ? rU + 2 : rU; else r = mir ? rU : rU + 2; return ((r % 4) + 4) % 4; };
    const H = { W, D: Dp, rnd, y, vi: R.vi };
    // Türfreihaltung: Objekt-AABB (wx,wz,X,Z) berührt die 0.95-m-Zone um eine Tür/einen Durchgang auf dieser Etage?
    H.lane = (wx, wz, X, Z) => doorPts[R.fl].some(([dx, dz]) => Math.abs(wx - dx) < X / 2 + 0.95 && Math.abs(wz - dz) < Z / 2 + 0.95);
    H.laneU = (u, v, wu, dv) => { const [wx, wz] = toW(u, v); const ns2 = back === 'N' || back === 'S'; return H.lane(wx, wz, ns2 ? wu : dv, ns2 ? dv : wu); };
    H.P = (kind, u, v, wu, h, dv, mat, face = 'in', extra) => {
      const [wx, wz] = toW(u, v), r = rotOf(face), al = face === 'in' || face === 'out';
      const ow = al ? wu : dv, od = al ? dv : wu, ev = r % 2 === 0;
      if (kind !== 'rail' && H.lane(wx, wz, ev ? ow : od, ev ? od : ow)) return;
      b.prop(kind, wx, y, wz, ev ? ow : od, h, ev ? od : ow, mat, { rot: r, ow, od, ...extra });
    };
    H.Dc = (kind, u, v, yy, wu, h, dv, mat, face = 'in', extra) => {
      const [wx, wz] = toW(u, v), r = rotOf(face), al = face === 'in' || face === 'out';
      const ow = al ? wu : dv, od = al ? dv : wu, ev = r % 2 === 0;
      b.deco(kind, wx, y + yy, wz, ev ? ow : od, h, ev ? od : ow, mat, { rot: r, ow, od, ...extra });
    };
    // Schreibtisch mit Arbeitsplatz; face = Richtung der Sitzseite
    H.desk = (u, v, face, o = {}) => {
      { const vv = { in: [0, 1], out: [0, -1], '+u': [1, 0], '-u': [-1, 0] }[face]; const al0 = !!vv[1]; const sx = al0 ? 1.6 : 0.8, sz = al0 ? 0.8 : 1.6; if (H.laneU(u, v, sx, sz) || H.laneU(u + vv[0] * 0.85, v + vv[1] * 0.85, 0.6, 0.6)) return; }
      const vec = { in: [0, 1], out: [0, -1], '+u': [1, 0], '-u': [-1, 0] }[face], lat = [vec[1] ? 1 : 0, vec[0] ? 1 : 0], al = !!vec[1];
      const L = o.kind === 'deskL' ? [1.8, 1.6] : [1.6, 0.8];
      H.P(o.kind || 'desk', u, v, al ? L[0] : L[1], 0.75, al ? L[1] : L[0], o.mat || 'wood', face);
      const at = (a, f) => [u + lat[0] * a + vec[0] * f, v + lat[1] * a + vec[1] * f];
      const dd = (kind, a, f, yy, w, h, d, mat, ex) => { const [pu, pv] = at(a, f); H.Dc(kind, pu, pv, yy, al ? w : d, h, al ? d : w, mat, face, ex); };
      const my = o.kind === 'deskL' ? 0.15 : 0;
      if (o.laptop) dd('laptop', -0.1, 0.0, 0.75, 0.34, 0.24, 0.25, 'plastic_black');
      else { dd('monitor', -0.2 + my, -0.18, 0.75, 0.55, 0.42, 0.2, 'plastic_black'); dd('keyboard', -0.2 + my, 0.12, 0.75, 0.45, 0.03, 0.15, 'plastic_black'); if (o.two) dd('monitor2', 0.35 + my, -0.18, 0.75, 0.55, 0.42, 0.2, 'plastic_black'); }
      if (o.lamp !== false) dd('deskLamp', -0.68, -0.22, 0.75, 0.2, 0.4, 0.2, 'steel_dark');
      if (o.phone) dd('phone', 0.62, -0.05, 0.75, 0.2, 0.08, 0.2, 'plastic_black');
      if (o.papers) dd('papers', 0.45, 0.14, 0.75, 0.3, 0.03, 0.22, 'paper');
      if (o.mug) dd('mug', 0.3, 0.2, 0.75, 0.09, 0.1, 0.09, 'ceramic');
      if (!o.laptop) dd('pc', 0.62 + my, -0.24, 0, 0.2, 0.42, 0.45, 'plastic_black');
      if (o.cable !== false) dd('cable', 0.1, -0.35, 0.02, 0.1, 0.02, 0.1, 'plastic_black', { len: 0.8 });
      if (o.chair !== false) { const f = L[1] / 2 + 0.5; const [pu, pv] = at(o.chairA || 0, f); H.P('chair', pu, pv, 0.6, 0.95, 0.6, o.chairMat || 'fabric_grey', OPP[face]); }
    };
    H.wallDecor = (kind, side, pos, yy, w, hh, mat, extra) => { // side: 'back' | 'left' | 'right'; pos entlang der Wand
      if (side === 'back') H.Dc(kind, pos, 0.04 + 0.02, yy, w, hh, 0.04, mat, 'in', extra);
      else if (side === 'left') H.Dc(kind, 0.06, pos, yy, 0.04, hh, w, mat, '+u', extra);
      else H.Dc(kind, W - 0.06, pos, yy, 0.04, hh, w, mat, '-u', extra);
    };
    return H;
  }

  const FURN = {
    office(H) {
      const { W, D: Dp } = H, cu = W / 2, vi = H.vi % 4;
      if (vi === 0) {
        H.desk(cu, 0.6, 'in', { phone: 1, papers: 1, mug: 1 });
        H.P('chair', cu - 0.75, 2.6, 0.6, 0.95, 0.6, 'fabric_blue', 'out'); H.P('chair', cu + 0.75, 2.6, 0.6, 0.95, 0.6, 'fabric_blue', 'out');
        H.P('shelf', 0.25, Dp * 0.45, 0.4, 2.0, 1.0, 'wood_dark', '+u'); H.P('cabinet', W - 0.3, Dp * 0.4, 0.5, 1.8, 0.9, 'metal', '-u');
        H.P('plant', W - 0.45, Dp - 0.5, 0.5, 1.0, 0.5, null); H.Dc('rug', cu, 1.9, 0.0, 2.8, 0.02, 2.2, 'fabric_blue', 'in');
        H.wallDecor('picture', 'left', Dp * 0.2, 1.6, 0.8, 0.6, 'wood'); H.wallDecor('clock', 'right', Dp * 0.75, 2.1, 0.3, 0.3, null);
      } else if (vi === 1) {
        H.desk(1.1, 0.6, 'in', { two: 1, mug: 1, papers: 1 }); H.desk(W - 1.1, 0.6, 'in', { laptop: 1, phone: 1 });
        H.P('cabinet', 0.3, Dp - 1.1, 0.5, 1.8, 0.9, 'metal', '+u'); H.P('cabinet', 0.3, Dp - 2.1, 0.5, 1.8, 0.9, 'metal', '+u');
        H.wallDecor('whiteboard', 'right', Dp * 0.4, 1.4, 1.8, 1.0, 'plastic_white'); H.P('plant', W - 0.45, Dp - 0.5, 0.5, 1.0, 0.5, null);
        H.P('copier', W - 0.6, Dp * 0.7, 0.7, 1.1, 0.9, 'plastic_white', '-u'); H.wallDecor('poster', 'left', Dp * 0.4, 1.5, 0.7, 1.0, 'paper');
      } else if (vi === 2) {
        H.desk(1.1, 1.0, 'in', { kind: 'deskL', two: 1, phone: 1 });
        H.P('table', W - 1.5, Dp * 0.5, 1.2, 0.75, 0.8, 'wood_light', 'in'); H.P('chair', W - 1.5, Dp * 0.5 - 0.8, 0.6, 0.95, 0.6, 'fabric_red', 'in'); H.P('chair', W - 1.5, Dp * 0.5 + 0.8, 0.6, 0.95, 0.6, 'fabric_red', 'out');
        H.P('shelf', W - 0.25, Dp * 0.5 - 2.0, 0.4, 2.0, 1.0, 'wood', '-u'); H.P('plant', 0.45, Dp - 0.5, 0.5, 1.0, 0.5, null);
        H.wallDecor('picture', 'left', Dp * 0.7, 1.6, 0.9, 0.6, 'wood'); H.Dc('papers', W - 1.5, Dp * 0.5, 0.75, 0.3, 0.02, 0.2, 'paper', 'in');
      } else {
        H.desk(cu - 0.4, 0.6, 'in', { laptop: 1, mug: 1 });
        H.P('sofa', W - 0.55, Dp * 0.5, 0.9, 0.85, 2.0, 'leather', '-u'); H.P('table', W - 1.7, Dp * 0.5, 0.6, 0.45, 1.0, 'wood_dark', '+u');
        H.P('shelf', 0.25, Dp * 0.5, 0.4, 2.0, 1.0, 'wood_light', '+u'); H.P('bin', 0.4, Dp - 0.4, 0.4, 0.6, 0.4, 'steel_dark');
        H.wallDecor('poster', 'left', Dp * 0.2, 1.5, 0.7, 1.0, 'paper'); H.Dc('rug', cu + 0.8, Dp * 0.5, 0.0, 2.4, 0.02, 2.6, 'fabric_grey', 'in');
      }
    },
    open(H) {
      const { W, D: Dp } = H, cu = W / 2; const n = Math.max(2, Math.floor((W - 1.4) / 2.2));
      for (let k = 0; k < n; k++) {
        const u = 1.3 + k * (W - 2.6) / Math.max(1, n - 1);
        H.desk(u, 0.7, 'in', { two: k % 2 === 0, mug: k % 2, papers: 1 });
        if (Math.abs(u - cu) > 1.25 && Dp >= 7) H.desk(u, Dp - 0.7, 'out', { laptop: k % 2 === 1, phone: 1, chairMat: 'fabric_blue' });
      }
      H.P('copier', 0.6, Dp * 0.5, 0.7, 1.1, 0.9, 'plastic_white', '+u'); H.P('plant', 0.45, Dp - 0.5, 0.5, 1.0, 0.5, null); H.P('plant', W - 0.45, 0.5, 0.5, 1.0, 0.5, null);
      H.P('cabinet', W - 0.3, Dp * 0.5, 0.5, 1.8, 0.9, 'metal', '-u'); H.wallDecor('whiteboard', 'left', Dp * 0.3, 1.4, 1.8, 1.0, 'plastic_white'); H.wallDecor('clock', 'right', Dp * 0.8, 2.1, 0.3, 0.3, null);
      H.Dc('rug', cu, Dp * 0.5, 0, Math.min(5, W - 2.5), 0.02, 1.6, 'fabric_grey', 'in');
    },
    meet(H) {
      const { W, D: Dp } = H, cu = W / 2; const tight = Dp < 5.5; let L = Math.max(2.2, Math.min(W - 2.6, 4.4)); const cv = Dp * (tight ? 0.36 : 0.46); while (L > 1.8 && H.laneU(cu, cv, L + 1.4, 2.4)) L -= 0.4;
      H.P('conftable', cu, cv, L, 0.75, 1.2, 'wood_dark', 'in');
      const n = Math.max(2, Math.floor(L / 0.95));
      for (let k = 0; k < n; k++) { const u = cu - L / 2 + (k + 0.5) * L / n; H.P('chair', u, cv - 1.05, 0.6, 0.95, 0.6, 'fabric_blue', 'in'); if (!tight) H.P('chair', u, cv + 1.05, 0.6, 0.95, 0.6, 'fabric_blue', 'out'); }
      H.P('chair', cu - L / 2 - 0.65, cv, 0.6, 0.95, 0.6, 'fabric_blue', '+u'); H.P('chair', cu + L / 2 + 0.65, cv, 0.6, 0.95, 0.6, 'fabric_blue', '-u');
      H.Dc('projector', cu, cv, 2.55, 0.3, 0.12, 0.3, 'plastic_white'); H.wallDecor('tvscreen', 'right', Dp * 0.5, 1.2, 1.4, 0.8, null);
      H.wallDecor('whiteboard', 'left', Dp * 0.5, 1.3, 1.8, 1.0, 'plastic_white'); H.P('plant', 0.45, Dp - 0.5, 0.5, 1.0, 0.5, null);
      H.Dc('rug', cu, cv, 0, L + 1.2, 0.02, 2.6, 'carpet_blue', 'in'); H.Dc('papers', cu - 0.8, cv, 0.75, 0.3, 0.02, 0.22, 'paper', 'in'); H.Dc('mug', cu + 0.7, cv + 0.2, 0.75, 0.09, 0.1, 0.09, 'ceramic');
    },
    boardroom(H) {
      const { W, D: Dp } = H, cu = W / 2, cv = Dp * 0.46; let L = Math.min(W - 3.2, 7.2); while (L > 2 && H.laneU(cu, cv, L + 1.4, 2.8)) L -= 0.4;
      H.P('conftable', cu, cv, L, 0.75, 1.7, 'wood_dark', 'in');
      const n = Math.floor(L / 1.0);
      for (let k = 0; k < n; k++) { const u = cu - L / 2 + (k + 0.5) * L / n; H.P('chair', u, cv - 1.3, 0.6, 0.95, 0.6, 'leather', 'in'); H.P('chair', u, cv + 1.3, 0.6, 0.95, 0.6, 'leather', 'out'); }
      H.P('chair', cu - L / 2 - 0.7, cv, 0.6, 0.95, 0.6, 'leather', '+u'); H.P('chair', cu + L / 2 + 0.7, cv, 0.6, 0.95, 0.6, 'leather', '-u');
      H.P('cabinet', 0.3, Dp * 0.25, 0.5, 1.0, 1.6, 'wood_dark', '+u'); H.P('counter', W - 0.4, Dp * 0.3, 0.6, 0.95, 2.4, 'wood_dark', '-u');
      H.wallDecor('tvscreen', 'left', Dp * 0.6, 1.2, 1.8, 1.0, null); H.wallDecor('picture', 'right', Dp * 0.6, 1.6, 1.4, 0.9, 'wood');
      H.P('plant', 0.45, Dp - 0.5, 0.5, 1.0, 0.5, null); H.P('plant', W - 0.45, Dp - 0.5, 0.5, 1.0, 0.5, null);
      H.Dc('projector', cu, cv, 2.55, 0.3, 0.12, 0.3, 'plastic_white'); H.Dc('rug', cu, cv, 0, L + 1.6, 0.02, 3.4, 'carpet_blue', 'in');
      for (let k = 0; k < 4; k++) H.Dc('papers', cu - L / 2 + (k + 0.5) * L / 4, cv + (k % 2 ? 0.4 : -0.4), 0.75, 0.3, 0.02, 0.22, 'paper');
    },
    server(H) {
      const { W, D: Dp } = H, cu = W / 2; const n = Math.floor((W - 1.4) / 0.9);
      for (const [v, face] of [[1.1, 'in'], [3.9, 'out']]) {
        if (v > Dp - 2.2) continue;
        for (let k = 0; k < n; k++) { const u = 0.9 + (k + 0.5) * (W - 1.8) / n; if (Math.abs(u - cu) < 1.3) continue; H.P('serverrack', u, v, 0.8, 2.0, 1.0, 'server', face); }
        H.Dc('cabletray', cu, v, 2.25, W - 1.6, 0.1, 0.35, 'steel_dark', 'in', { len: W - 1.6 });
      }
      H.Dc('cable', cu - 1.4, 2.5, 0.02, 0.1, 0.02, 0.1, 'plastic_black', 'in', { len: 2.5 });
      H.P('cabinet', W - 0.3, Dp - 1.2, 0.5, 1.8, 0.9, 'steel_dark', '-u'); H.desk(1.0, Dp - 0.7, 'out', { two: 1, kind: 'desk', mat: 'metal' });
      H.Dc('vent', cu - 2.5, Dp * 0.5, 2.7, 0.6, 0.1, 0.6, 'steel_dark', 'in'); H.Dc('vent', cu + 2.5, Dp * 0.5, 2.7, 0.6, 0.1, 0.6, 'steel_dark', 'in');
      H.wallDecor('extinguisher', 'left', Dp - 0.6, 0.9, 0.2, 0.5, null);
    },
    lab(H) {
      const { W, D: Dp } = H, cu = W / 2;
      const n = Math.max(1, Math.floor((W - 1.6) / 2.2));
      for (let k = 0; k < n; k++) { const u = 1.3 + k * (W - 2.6) / Math.max(1, n - 1 || 1); H.P('table', u, Dp * 0.45, 1.8, 0.9, 0.9, 'lab', 'in'); H.Dc('monitor', u, Dp * 0.45 - 0.1, 0.9, 0.5, 0.4, 0.2, 'plastic_black', 'in'); H.Dc('laptop', u + 0.6, Dp * 0.45 + 0.1, 0.9, 0.34, 0.24, 0.25, 'plastic_black', 'out'); H.P('chair', u, Dp * 0.45 + 1.0, 0.6, 0.95, 0.6, 'plastic_black', 'out'); }
      H.P('cabinet', 0.3, Dp * 0.3, 0.5, 1.8, 1.0, 'lab', '+u'); H.P('fridge', W - 0.45, Dp * 0.3, 0.7, 1.8, 0.7, 'plastic_white', '-u'); H.P('locker', W - 0.3, Dp * 0.6, 0.5, 1.9, 0.9, 'steel', '-u');
      H.P('counter', cu, 0.4, 2.4, 0.95, 0.6, 'lab', 'in'); H.wallDecor('whiteboard', 'left', Dp * 0.75, 1.4, 1.5, 1.0, 'plastic_white'); H.wallDecor('exitsign', 'right', Dp - 0.5, 2.4, 0.4, 0.2, null);
      H.Dc('cable', cu, Dp * 0.7, 0.02, 0.1, 0.02, 0.1, 'plastic_black', 'in', { len: 2 }); H.P('bin', 0.4, Dp - 0.4, 0.4, 0.6, 0.4, 'steel_dark');
    },
    storage(H) {
      const { W, D: Dp } = H, cu = W / 2;
      for (let k = 0; k < Math.floor((Dp - 1.6) / 1.4); k++) H.P('shelf', 0.3, 0.9 + k * 1.4 + 0.5, 0.5, 2.0, 1.1, 'metal', '+u');
      for (let k = 0; k < Math.floor((Dp - 1.6) / 1.4); k++) H.P('shelf', W - 0.3, 0.9 + k * 1.4 + 0.5, 0.5, 2.0, 1.1, 'metal', '-u');
      H.P('crate', cu - 0.3, 1.0, 1.1, 1.1, 1.1, 'crate', 'in'); H.P('crate', cu + 0.9, 0.9, 0.9, 0.9, 0.9, 'crate', 'in'); H.P('pallet', cu - 0.3, Dp * 0.5 + 0.3, 1.2, 1.2, 0.8, 'wood', 'in'); H.P('barrel', cu + 1.0, Dp * 0.5 - 0.2, 0.6, 0.9, 0.6, 'steel_dark');
      H.Dc('books', 0.5, 2.0, 1.0, 0.3, 0.25, 0.4, 'paper', '+u');
    },
    archive(H) {
      const { W, D: Dp } = H, cu = W / 2;
      const rows = Math.max(1, Math.floor((W - 2.4) / 1.6));
      for (let r = 0; r < rows; r++) { const u = 1.0 + r * 1.6 + 0.4; for (let k = 0; k < Math.floor((Dp - 3.0) / 1.0); k++) H.P('shelf', u, 0.7 + k * 1.0 + 0.5, 0.5, 2.0, 1.0, 'metal', 'in'); }
      for (let k = 0; k < Math.floor((Dp - 3) / 0.9); k++) H.P('cabinet', W - 0.3, 0.9 + k * 0.9, 0.5, 1.8, 0.9, 'steel', '-u');
      H.desk(W - 1.3, Dp - 0.7, 'out', { laptop: 1, kind: 'desk' }); H.P('bin', 0.4, Dp - 0.4, 0.4, 0.6, 0.4, 'steel_dark');
    },
    kitchen(H) {
      const { W, D: Dp } = H, cu = W / 2;
      H.P('counter', 0.35, Dp * 0.5, 0.7, 0.95, Math.min(Dp - 2.2, 4.0), 'wood_light', '+u'); H.P('fridge', W - 0.45, 0.6, 0.7, 1.8, 0.7, 'plastic_white', '-u');
      H.P('counter', W - 0.35, Dp * 0.55, 0.7, 0.95, Math.min(Dp - 3, 3), 'wood_light', '-u');
      H.Dc('mug', 0.35, Dp * 0.5, 0.95, 0.09, 0.1, 0.09, 'ceramic'); H.Dc('mug', 0.35, Dp * 0.5 + 0.7, 0.95, 0.09, 0.1, 0.09, 'ceramic');
      if (!H.exit) { H.P('table', cu, Dp * 0.55, 1.6, 0.75, 0.9, 'wood_light', 'in'); for (const du of [-0.6, 0.6]) { H.P('chair', cu + du, Dp * 0.55 - 0.85, 0.6, 0.95, 0.6, 'fabric_red', 'in'); H.P('chair', cu + du, Dp * 0.55 + 0.85, 0.6, 0.95, 0.6, 'fabric_red', 'out'); } }
      H.P('bin', 0.4, Dp - 0.4, 0.4, 0.6, 0.4, 'steel_dark'); H.wallDecor('clock', 'back', cu + 1.6, 2.1, 0.3, 0.3, null); H.wallDecor('poster', 'right', Dp * 0.15, 1.5, 0.6, 0.9, 'paper');
    },
    canteen(H) {
      const { W, D: Dp } = H;
      H.P('counter', 0.4, Dp * 0.5, 0.8, 1.0, Dp - 5, 'steel', '+u'); H.Dc('papers', 0.4, Dp * 0.5, 1.0, 0.3, 0.03, 0.3, 'paper');
      for (let k = 0; k < Math.floor((Dp - 2) / 2.6); k++) { const v = 1.4 + k * 2.6; const u = W * 0.6; H.P('table', u, v, 1.6, 0.75, 0.9, 'wood_light', 'in'); for (const du of [-0.5, 0.5]) { H.P('chair', u + du, v - 0.85, 0.6, 0.95, 0.6, 'fabric_red', 'in'); H.P('chair', u + du, v + 0.85, 0.6, 0.95, 0.6, 'fabric_red', 'out'); } }
      H.P('vending', W - 0.5, Dp - 0.6, 0.9, 1.9, 0.8, 'plastic_black', '-u'); H.P('bin', W - 0.4, 0.5, 0.4, 0.6, 0.4, 'steel_dark'); H.P('plant', 0.5, Dp - 0.5, 0.5, 1.0, 0.5, null);
      H.wallDecor('tvscreen', 'right', Dp * 0.5, 1.8, 1.4, 0.8, null);
    },
    wc(H) {
      const { W, D: Dp } = H;
      for (let k = 0; k < Math.max(2, Math.floor((W - 1.5) / 1.1)); k++) H.P('cabinet', 0.8 + k * 1.1, 0.8, 1.0, 2.0, 1.4, 'plastic_white', 'in');
      H.P('counter', W - 0.4, Dp - 1.4, 0.6, 0.95, 1.6, 'ceramic', '-u'); H.wallDecor('picture', 'right', Dp - 1.4, 1.3, 1.0, 0.8, 'chrome'); H.P('bin', W - 0.4, Dp - 0.4, 0.4, 0.6, 0.4, 'steel_dark');
    },
    lounge(H) {
      const { W, D: Dp } = H, cu = W / 2;
      H.P('sofa', cu - 1.0, Dp * 0.3, 2.0, 0.85, 0.9, 'fabric_blue', 'in'); H.P('sofa', 0.55, Dp * 0.6, 0.9, 0.85, 2.0, 'fabric_blue', '+u');
      H.P('armchair', cu + 1.3, Dp * 0.45, 0.8, 0.85, 0.8, 'fabric_red', 'out'); H.P('table', cu - 0.5, Dp * 0.55, 1.2, 0.45, 0.7, 'wood_dark', 'in');
      H.P('vending', W - 0.5, Dp - 0.7, 0.9, 1.9, 0.8, 'plastic_black', '-u'); H.P('plant', W - 0.45, 0.5, 0.5, 1.0, 0.5, null); H.P('shelf', W - 0.25, Dp * 0.4, 0.4, 2.0, 1.0, 'wood', '-u');
      H.wallDecor('tvscreen', 'left', Dp * 0.3, 1.3, 1.4, 0.8, null); H.Dc('rug', cu - 0.3, Dp * 0.5, 0, 3.2, 0.02, 2.6, 'fabric_grey', 'in');
    },
    reception(H) {
      const { W, D: Dp } = H, cu = W / 2;
      if (H.exit) { H.P('reception', W - 1.4, Dp * 0.55, 0.8, 1.1, 2.6, 'wood_dark', '-u'); H.P('chair', W - 0.55, Dp * 0.55, 0.6, 0.95, 0.6, 'leather', '-u'); H.Dc('monitor', W - 1.3, Dp * 0.55, 1.1, 0.2, 0.4, 0.5, 'plastic_black', '+u'); }
      else { H.P('reception', cu, 1.6, 2.6, 1.1, 0.8, 'wood_dark', 'in'); H.P('chair', cu, 0.7, 0.6, 0.95, 0.6, 'leather', 'in'); H.Dc('monitor', cu, 1.5, 1.1, 0.5, 0.4, 0.2, 'plastic_black', 'out'); H.Dc('phone', cu + 0.8, 1.7, 1.1, 0.2, 0.08, 0.2, 'plastic_black', 'out'); }
      H.P('bench', 0.5, Dp - 1.6, 0.5, 0.5, 1.6, 'wood', '+u'); H.P('plant', W - 0.45, Dp - 0.6, 0.5, 1.0, 0.5, null); H.P('plant', W - 0.45, 0.6, 0.5, 1.0, 0.5, null);
      H.wallDecor('picture', 'right', Dp * 0.5, 1.6, 1.0, 0.7, 'wood'); H.Dc('rug', cu, Dp * 0.6, 0, 2.4, 0.02, 1.6, 'carpet_blue', 'in');
    },
    security(H) {
      const { W, D: Dp } = H, cu = W / 2;
      H.desk(H.exit ? W - 1.2 : cu - 0.1, 0.65, 'in', { two: 1, kind: 'desk', mat: 'metal', phone: 1, mug: 1, chairMat: 'plastic_black' });
      H.wallDecor('tvscreen', 'left', Dp * 0.4, 1.4, 1.2, 0.7, null); H.wallDecor('tvscreen', 'right', Dp * 0.4, 1.4, 1.2, 0.7, null);
      H.P('locker', 0.3, Dp - 1.2, 0.5, 1.9, 0.9, 'steel', '+u'); H.P('locker', 0.3, Dp - 2.2, 0.5, 1.9, 0.9, 'steel', '+u'); H.P('counter', W - 0.35, Dp * 0.55, 0.6, 0.95, 1.6, 'steel', '-u'); H.Dc('mug', W - 0.35, Dp * 0.55, 0.95, 0.09, 0.1, 0.09, 'ceramic'); H.wallDecor('extinguisher', 'back', 0.5, 0.9, 0.2, 0.5, null);
    },
    it(H) {
      const { W, D: Dp } = H;
      H.desk(1.1, 0.7, 'in', { two: 1, mat: 'metal' }); H.desk(W - 1.1, 0.7, 'in', { two: 1, mat: 'metal' }); H.P('serverrack', W - 0.6, Dp - 0.7, 0.8, 2.0, 1.0, 'server', 'out');
      H.P('cabinet', 0.3, Dp * 0.55, 0.5, 1.8, 0.9, 'steel', '+u'); H.P('table', W - 1.0, Dp * 0.55, 1.5, 0.75, 0.8, 'metal', 'in'); H.Dc('laptop', W - 1.0, Dp * 0.55, 0.75, 0.34, 0.24, 0.25, 'plastic_black', 'in'); H.wallDecor('whiteboard', 'right', Dp * 0.3, 1.4, 1.5, 1.0, 'plastic_white');
    },
    print(H) {
      const { W, D: Dp } = H, cu = W / 2;
      H.P('copier', 0.7, 1.0, 0.9, 1.1, 0.7, 'plastic_white', 'in'); H.P('copier', W - 0.7, 1.0, 0.9, 1.1, 0.7, 'plastic_white', 'in');
      H.P('shelf', 0.3, Dp * 0.55, 0.4, 2.0, 1.0, 'wood_light', '+u'); H.P('table', cu, Dp * 0.6, 1.4, 0.75, 0.8, 'wood', 'in'); H.Dc('papers', cu, Dp * 0.6, 0.75, 0.3, 0.04, 0.22, 'paper'); H.P('bin', W - 0.35, Dp - 0.4, 0.4, 0.6, 0.4, 'steel_dark'); H.wallDecor('poster', 'right', Dp * 0.5, 1.5, 0.7, 1.0, 'paper');
    },
    workshop(H) {
      const { W, D: Dp } = H;
      H.P('table', 0.55, Dp * 0.5, 0.9, 0.9, 2.4, 'steel', '+u'); H.P('cabinet', W - 0.3, Dp * 0.3, 0.5, 1.8, 1.0, 'steel_dark', '-u'); H.P('crate', W - 0.9, Dp * 0.65, 0.9, 0.9, 0.9, 'crate', 'in'); H.P('barrel', W - 0.5, Dp - 0.6, 0.6, 0.9, 0.6, 'steel_dark');
      H.P('shelf', W - 0.3, Dp * 0.75 - 0.4, 0.5, 2.0, 1.1, 'metal', '-u'); H.Dc('pipe', 0.3, Dp * 0.5, 2.4, 0.1, 0.1, 0.1, 'steel_dark', 'in', { len: Dp - 1 }); H.Dc('cable', W * 0.5, Dp * 0.5, 0.02, 0.1, 0.02, 0.1, 'plastic_black', 'in', { len: 2.4 });
    },
    foyer(H) {
      const { W, D: Dp } = H, cu = W / 2;
      for (let k = 0; k < 2; k++) H.P('locker', 0.5 + k * 0.9, 0.35, 0.9, 1.9, 0.5, 'steel', 'in');
      H.P('sofa', W - 0.55, Dp * 0.45, 0.9, 0.85, 2.0, 'leather', '-u'); H.P('armchair', cu, Dp * 0.5, 0.8, 0.85, 0.8, 'fabric_grey', 'out'); H.P('table', W - 1.7, Dp * 0.45, 0.6, 0.45, 1.0, 'wood_dark', '+u');
      H.P('plant', 0.45, Dp - 0.6, 0.5, 1.0, 0.5, null); H.P('plant', W - 0.45, 0.6, 0.5, 1.0, 0.5, null); H.wallDecor('poster', 'left', Dp * 0.6, 1.5, 0.8, 1.1, 'paper'); H.Dc('rug', cu + 1, Dp * 0.47, 0, 3.4, 0.02, 2.6, 'carpet_blue', 'in');
    },
    auditorium(H) {
      const { W, D: Dp } = H, cu = W / 2;
      H.P('counter', cu, 0.7, 1.6, 1.05, 0.7, 'wood_dark', 'in'); H.Dc('tvscreen', cu, 0.1, 1.2, 3.4, 1.7, 0.08, null, 'in');
      const rows = Math.floor((Dp - 4.6) / 1.1);
      for (let r = 0; r < rows; r++) for (let k = 0; k < Math.floor((W - 1.2) / 0.75); k++) { const u = 0.75 + k * 0.75; if (Math.abs(u - cu) < 0.55) continue; H.P('chair', u, 3.0 + r * 1.1, 0.55, 0.95, 0.55, 'fabric_red', 'out'); }
      H.P('plant', 0.45, 0.6, 0.5, 1.0, 0.5, null); H.P('plant', W - 0.45, 0.6, 0.5, 1.0, 0.5, null);
    },
    vestibule(H) {
      const { W, D: Dp } = H, cu = W / 2;
      H.P('bench', 0.9, 0.5, 1.6, 0.5, 0.5, 'wood', 'in'); H.P('bench', W - 0.9, 0.5, 1.6, 0.5, 0.5, 'wood', 'in'); H.P('vending', 0.5, Dp - 0.7, 0.9, 1.9, 0.8, 'plastic_black', '+u'); H.P('plant', W - 0.5, Dp - 0.6, 0.5, 1.0, 0.5, null);
      H.Dc('exitsign', cu, 0.1, 2.5, 0.4, 0.2, 0.05, null, 'in'); H.Dc('rug', cu, Dp * 0.5, 0, 2.6, 0.02, 1.6, 'rubber', 'in');
    },
    loading(H) {
      const { W, D: Dp } = H;
      H.P('pallet', 1.0, 1.0, 1.2, 1.3, 0.8, 'wood', 'in'); H.P('pallet', 2.4, 1.0, 1.2, 1.1, 0.8, 'wood', 'in'); H.P('crate', W - 1.0, 1.0, 1.1, 1.1, 1.1, 'crate', 'in'); H.P('shelf', 0.3, Dp * 0.55, 0.5, 2.0, 1.3, 'metal', '+u');
      H.P('barrel', W - 0.5, Dp * 0.6, 0.6, 0.9, 0.6, 'steel_dark'); H.Dc('papers', 1.0, 0.7, 0.8, 0.3, 0.04, 0.2, 'paper');
    },
    tech(H) {
      const { W, D: Dp } = H;
      H.P('cabinet', 0.4, Dp * 0.4, 0.5, 1.8, 1.0, 'steel_dark', '+u'); H.P('cabinet', W - 0.3, Dp * 0.4, 0.5, 1.8, 1.0, 'steel_dark', '-u'); H.P('serverrack', W / 2, 0.7, 0.8, 2.0, 1.0, 'server', 'in'); H.Dc('pipe', 0.2, 1, 2.5, 0.1, 0.1, 0.1, 'steel_dark', 'in', { len: Dp - 1 }); H.P('barrel', 0.5, Dp - 0.6, 0.6, 0.9, 0.6, 'steel_dark');
    },
    guard(H) {
      const { W, D: Dp } = H;
      H.desk(W / 2, 0.7, 'in', { two: 1, phone: 1, mug: 1, mat: 'metal', chairMat: 'plastic_black' }); H.wallDecor('tvscreen', 'left', Dp * 0.5, 1.4, 1.2, 0.7, null); H.P('shelf', W - 0.25, Dp * 0.5, 0.4, 2.0, 1.0, 'metal', '-u');
    },
    lobby(H) {
      const { W, D: Dp } = H, cu = W / 2;
      H.P('reception', cu, 1.8, 3.2, 1.1, 0.9, 'wood_dark', 'in'); H.P('chair', cu - 0.8, 0.9, 0.6, 0.95, 0.6, 'leather', 'in'); H.P('chair', cu + 0.8, 0.9, 0.6, 0.95, 0.6, 'leather', 'in');
      H.Dc('monitor', cu - 0.8, 1.7, 1.1, 0.5, 0.4, 0.2, 'plastic_black', 'out'); H.Dc('monitor', cu + 0.8, 1.7, 1.1, 0.5, 0.4, 0.2, 'plastic_black', 'out'); H.Dc('phone', cu, 1.9, 1.1, 0.2, 0.08, 0.2, 'plastic_black', 'out');
      H.P('sofa', 2.2, Dp - 1.2, 2.0, 0.85, 0.9, 'leather', 'out'); H.P('armchair', 4.4, Dp - 1.2, 0.8, 0.85, 0.8, 'fabric_grey', 'out'); H.P('table', 3.2, Dp - 2.5, 1.2, 0.45, 0.7, 'wood_dark', 'in');
      H.P('sofa', W - 2.2, Dp - 1.2, 2.0, 0.85, 0.9, 'leather', 'out'); H.P('armchair', W - 4.4, Dp - 1.2, 0.8, 0.85, 0.8, 'fabric_grey', 'out'); H.P('table', W - 3.2, Dp - 2.5, 1.2, 0.45, 0.7, 'wood_dark', 'in');
      H.P('plant', 0.5, 0.6, 0.5, 1.0, 0.5, null); H.P('plant', W - 0.5, 0.6, 0.5, 1.0, 0.5, null); H.P('plant', cu - 3.3, 2.6, 0.5, 1.0, 0.5, null); H.P('plant', cu + 3.3, 2.6, 0.5, 1.0, 0.5, null);
      H.P('vending', W - 0.6, Dp * 0.5, 0.9, 1.9, 0.8, 'plastic_black', '-u'); H.P('bin', 0.4, Dp * 0.5, 0.4, 0.6, 0.4, 'steel_dark'); H.wallDecor('tvscreen', 'left', Dp * 0.35, 1.5, 1.6, 0.9, null);
      H.Dc('rug', cu, 3.4, 0, 4.0, 0.02, 2.4, 'carpet_blue', 'in'); H.Dc('sign', cu, 0.08, 2.4, 3.0, 0.5, 0.04, null, 'in', { text: 'MERIDIAN CAMPUS' });
      H.P('table', 0.4, Dp * 0.5 + 1.2, 0.5, 0.75, 1.2, 'wood', '+u');
    },
  };

  // ------------------------------------------------------------------ Raum registrieren / möblieren
  function room(R) {
    R.id = `${R.bld}${R.fl}.${String(R.n).padStart(2, '0')}`; R.vi = (hash(R.id) >> 3) % 4;
    const H = makeH(R); H.exit = R.exit;
    const f = FURN[R.type]; if (f) f(H);
    const cx = (R.x0 + R.x1) / 2, cz = (R.z0 + R.z1) / 2, ww = Math.max(R.x1 - R.x0, R.z1 - R.z0);
    const L = LIGHT[R.type] || LIGHT.office;
    if (R.type === 'server') { for (const k of [-0.28, 0, 0.28]) if (R.x1 - R.x0 > R.z1 - R.z0) lightAt(R.fl, cx + k * (R.x1 - R.x0), cz, R.type, 0.8); else lightAt(R.fl, cx, cz + k * (R.z1 - R.z0), R.type, 0.8); }
    else if (ww > 10) { if (R.x1 - R.x0 > R.z1 - R.z0) { lightAt(R.fl, R.x0 + (R.x1 - R.x0) * 0.27, cz, R.type, 0.8); lightAt(R.fl, R.x0 + (R.x1 - R.x0) * 0.73, cz, R.type, 0.8); } else { lightAt(R.fl, cx, R.z0 + (R.z1 - R.z0) * 0.27, R.type, 0.8); lightAt(R.fl, cx, R.z0 + (R.z1 - R.z0) * 0.73, R.type, 0.8); } }
    else lightAt(R.fl, cx, cz, R.type);
    void L;
    CAMPUS_ROOMS.push({ name: `${R.id} ${NAMES[R.type] || R.type}`, floor: R.fl, type: R.type, entry: R.entry, cx, cz });
    return R;
  }

  const FLOORMAT = { office: 'carpet', open: 'carpet', meet: 'carpet_blue', boardroom: 'parquet', server: 'metalfloor', lab: 'lab', storage: 'concrete', archive: 'concrete', kitchen: 'tile', canteen: 'tile', wc: 'tile', lounge: 'carpet', reception: 'marble', security: 'tile', print: 'tile', workshop: 'concrete', foyer: 'parquet', auditorium: 'carpet', stairs: 'concrete', lobby: 'marble', vestibule: 'tile', loading: 'concrete', tech: 'metalfloor', it: 'carpet_blue', guard: 'tile' };

  // ------------------------------------------------------------------ Streifen: Raumreihe an einem Korridor
  // o: {fl, bld, axis:'x'|'z', s:[..], pE, pC, types:[..], ext:'win'|'plain'|'none', extType, extMat, extOps:{i:[ops]}, cOps:{i:[ops]}, link:{i:{c,t,w}}, ends:[b,b], seq}
  function strip(o) {
    const { fl, axis, s, pE, pC } = o; const n = s.length - 1; const hor = axis === 'x';
    const back = hor ? (pE < pC ? 'N' : 'S') : (pE < pC ? 'W' : 'E');
    const W2 = (s0, p0, s1, p1, ops, type, mat) => hor ? wl(fl, s0, p0, s1, p1, ops, type, mat) : wl(fl, p0, s0, p1, s1, ops, type, mat);
    const lo = Math.min(pE, pC), hi = Math.max(pE, pC);
    // Trennwände
    for (let i = 1; i < n; i++) {
      const ops = []; const lk = o.link && o.link[i]; if (lk) ops.push({ t: lk.t || 'door', c: lk.c, w: lk.w || 1.1 });
      W2(s[i], lo, s[i], hi, ops);
    }
    if (o.ends) { if (o.ends[0]) W2(s[0], lo, s[0], hi, []); if (o.ends[1]) W2(s[n], lo, s[n], hi, []); }
    // Korridorwand
    const cops = []; const rooms = [];
    for (let i = 0; i < n; i++) {
      const a = s[i], c = (s[i] + s[i + 1]) / 2, w = s[i + 1] - s[i], type = o.types[i];
      const R = { fl, bld: o.bld, n: (o.seq || 0) + i + 1, type, back, x0: hor ? a : lo, x1: hor ? s[i + 1] : hi, z0: hor ? lo : a, z1: hor ? hi : s[i + 1], exit: (o.exit && o.exit[i]) || !!(o.extOps && o.extOps[i] && o.extOps[i].some(q => q.t !== 'window')) };
      const co = o.cOps && o.cOps[i];
      if (co) cops.push(...co); else cops.push(D(c, 1.1));
      // Raumnummer neben der Tür (auf der Korridorseite)
      const dC = (co && co.length ? co[0].c : c); const id = `${o.bld}${fl}.${String((o.seq || 0) + i + 1).padStart(2, '0')}`; const sc = dC + 0.95;
      const sp = pC + (hi === pC ? -0.17 : 0.17); // Korridor liegt jenseits der Wand
      const off = (pC === hi) ? 0.17 : -0.17; void sp;
      const side = (pC === hi) ? 1 : -1; // Korridor auf der Seite zum Raum entgegengesetzt
      void side;
      // Raum liegt zwischen pE und pC; Korridor liegt hinter pC (weg von pE)
      const away = pC > pE ? 1 : -1;
      const sgnPos = pC + away * 0.17;
      const rotS = hor ? (away > 0 ? 0 : 2) : (away > 0 ? 1 : 3);
      void off;
      if (type !== 'stairs' || true) b.deco('sign', hor ? sc : sgnPos, FL(fl) + 1.75, hor ? sgnPos : sc, hor ? 0.32 : 0.03, 0.16, hor ? 0.03 : 0.32, null, { rot: rotS, ow: 0.32, od: 0.03, text: id.replace(/^[A-Z]/, m => m + ' ') });
      // Eingang (innen, 1 m hinter der Tür)
      const doorC = (co && co.length ? co[0].c : c);
      R.entry = hor ? [doorC, pC + (pC > pE ? -1.0 : 1.0)] : [pC + (pC > pE ? -1.0 : 1.0), doorC];
      R.floorMat = FLOORMAT[type] || 'carpet';
      rooms.push(R);
    }
    W2(s[0], pC, s[n], pC, cops);
    // Außenwand
    if (o.ext !== 'none') {
      const eops = [];
      for (let i = 0; i < n; i++) {
        const c = (s[i] + s[i + 1]) / 2, w = s[i + 1] - s[i], t = o.types[i];
        const ov = o.extOps && o.extOps[i];
        if (ov) { eops.push(...ov); continue; }
        if (o.ext === 'plain' || t === 'server' || t === 'storage' && w < 6) continue;
        if (t === 'wc') { eops.push(Wn(c, 0.9)); continue; }
        if (w >= 9) { eops.push(Wn(s[i] + w * 0.3, 1.6), Wn(s[i] + w * 0.7, 1.6)); if (w >= 13) eops.push(Wn(c, 1.6)); } else if (w >= 5.5) eops.push(Wn(c, 1.6)); else eops.push(Wn(c, 1.2));
      }
      W2(s[0], pE, s[n], pE, eops, o.extType || 'soft', o.extMat || (o.extType === 'hard' ? undefined : 'brick'));
    }
    return rooms;
  }
  // fertige Räume möblieren + Bodenbelag + Treppen
  function finish(rooms) {
    for (const R of rooms) {
      room(R);
      const m = R.floorMat; if (m) floorIn(R.fl, R.x0, R.z0, R.x1, R.z1, m);
    }
  }
  // Treppenraum: Treppe + Geländer + Ausstattung (n = Raumobjekt)
  function stairsIn(R, startX, startZ, dir) {
    if (R.fl === 0) { const h = b.stairs(startX, startZ, dir, 1.6, 0); stairRooms[R.id] = { h, dir }; hole.push(h); return h; }
    return null;
  }
  function stairRails(h, dir) { // Geländer auf der Etage 1 um das Treppenloch
    const [x0, z0, x1, z1] = h; const y = FH;
    if (dir === 'N' || dir === 'S') { rail(x0, z0, x0, z1, y); rail(x1, z0, x1, z1, y); rail(x0, dir === 'N' ? z1 : z0, x1, dir === 'N' ? z1 : z0, y); } else { rail(x0, z0, x1, z0, y); rail(x0, z1, x1, z1, y); rail(dir === 'W' ? x1 : x0, z0, dir === 'W' ? x1 : x0, z1, y); }
  }

  // ====================================================================== GEBÄUDE: Etage 0 & 1
  const ET = [[], []];
  for (const fl of [0, 1]) {
    const T = (a, c) => fl === 0 ? a : c;
    const all = ET[fl];

    // ---------------------------------------------------------- A: Hauptgebäude
    all.push(...strip({ fl, bld: 'A', axis: 'x', s: [8, 14, 22, 30, 35, 41, 48, 54, 60], pE: 8, pC: 16, seq: 0,
      types: T(['stairs', 'office', 'open', 'print', 'stairs', 'security', 'office', 'it'], ['stairs', 'office', 'kitchen', 'meet', 'stairs', 'office', 'office', 'meet']),
      exit: T([], [0, 0, 1]),
      extOps: T({ 5: [D(44.5, 1.2), Wn(47, 0.9)] }, { 2: [D(26, 1.2)] }) }));
    // Südreihe von A
    all.push(...strip({ fl, bld: 'A', axis: 'x', s: [8, 16], pE: 28, pC: 19, seq: 8, types: T(['meet'], ['office']), ext: 'plain' }));
    all.push(...strip({ fl, bld: 'A', axis: 'x', s: [19, 26], pE: 28, pC: 19, seq: 9, types: T(['office'], ['meet']), ext: 'plain' }));
    all.push(...strip({ fl, bld: 'A', axis: 'x', s: [26, 42], pE: 28, pC: 19, seq: 10, types: T(['lobby'], ['open']),
      cOps: T({ 0: [A(34, 5)] }, { 0: [D(30, 1.2), D(38, 1.2)] }), extType: 'soft', extMat: 'brick',
      extOps: T({ 0: [Wn(29.5, 2.2), D(34, 2.4), Wn(38.5, 2.2)] }, { 0: [Wn(29.5, 2.0), Wn(34, 2.0), Wn(38.5, 2.0)] }) }));
    all.push(...strip({ fl, bld: 'A', axis: 'x', s: [42, 49], pE: 28, pC: 19, seq: 11, types: T(['lounge'], ['office']), ext: 'plain' }));
    all.push(...strip({ fl, bld: 'A', axis: 'x', s: [52, 60], pE: 28, pC: 19, seq: 12, types: T(['archive'], ['office']), ext: 'plain' }));
    for (const x of [16, 19, 26, 42, 49, 52]) wl(fl, x, 19, x, 28, []);
    // Außenwände West/Ost von A
    wl(fl, 8, 8, 8, 28, [Wn(12, 1.6), Wn(17.5, 1.2), Wn(23.5, 1.6)], 'soft', 'brick');
    wl(fl, 60, 8, 60, 16, [Wn(12, 1.6)], 'soft', 'brick'); wl(fl, 60, 19, 60, 28, [Wn(23.5, 1.6)], 'soft', 'brick');
    // Verbindungsgang A–D (Brandschutztür bei x=66)
    wl(fl, 60, 16, 70, 16, [Wn(63, 1.4), Wn(67.5, 1.4)], 'soft', 'concrete'); wl(fl, 60, 19, 70, 19, [Wn(63, 1.4), Wn(67.5, 1.4)], 'soft', 'concrete');
    wl(fl, 66, 16, 66, 19, [D(17.5, 1.4)], 'soft', 'concrete');

    // ---------------------------------------------------------- B: Westflügel
    all.push(...strip({ fl, bld: 'B', axis: 'z', s: [28, 35, 43, 49, 56], pE: 8, pC: 16, seq: 0,
      types: T(['office', 'reception', 'meet', 'stairs'], ['office', 'office', 'meet', 'stairs']), extOps: T({ 1: [D(39, 1.4), Wn(36.2, 0.9)] }, {}), extMat: 'brick' }));
    all.push(...strip({ fl, bld: 'B', axis: 'z', s: [28, 36, 44, 50, 56], pE: 26, pC: 19, seq: 4,
      types: T(['archive', 'office', 'wc', 'storage'], ['office', 'meet', 'wc', 'office']), extOps: T({ 1: [D(40, 1.2), Wn(37.6, 0.9)] }, {}), extMat: 'brick' }));
    wl(fl, 8, 56, 26, 56, T([Wn(12, 1.6), D(17.5, 1.2), Wn(22.5, 1.6)], [Wn(12, 1.6), Wn(17.5, 1.2), Wn(22.5, 1.6)]), 'soft', 'brick');

    // ---------------------------------------------------------- C: Ostflügel
    all.push(...strip({ fl, bld: 'C', axis: 'z', s: [28, 42, 50, 56], pE: 42, pC: 49, seq: 0,
      types: T(['canteen', 'kitchen', 'storage'], ['open', 'meet', 'office']),
      cOps: T({ 0: [D(33, 1.6), D(38, 1.6)] }, { 0: [D(32, 1.2), D(38, 1.2)] }), extOps: T({ 0: [D(31, 1.6), Wn(35, 1.6), Wn(39.5, 1.6)] }, {}),
      link: T({ 1: { c: 45.5, t: 'arch', w: 2.0 } }, {}), extMat: 'brick' }));
    all.push(...strip({ fl, bld: 'C', axis: 'z', s: [28, 36, 47], pE: 60, pC: 52, seq: 3, types: T(['office', 'meet'], ['meet', 'office']), extMat: 'brick' }));
    all.push(...strip({ fl, bld: 'C', axis: 'z', s: [50, 56], pE: 60, pC: 52, seq: 5, types: T(['office'], ['office']), extMat: 'brick' }));
    wl(fl, 42, 56, 60, 56, T([Wn(45.5, 1.6), D(50.5, 1.2), Wn(56, 1.6)], [Wn(45.5, 1.6), Wn(50.5, 1.2), Wn(56, 1.6)]), 'soft', 'brick');
    // Querverbindung C → E (z 47..50)
    wl(fl, 52, 47, 64, 47, [Wn(62, 1.4)], 'soft', 'concrete'); wl(fl, 52, 50, 69, 50, [Wn(62, 1.4)], 'soft', 'concrete');

    // ---------------------------------------------------------- D: Annex
    all.push(...strip({ fl, bld: 'D', axis: 'x', s: [70, 78, 86, 92], pE: 8, pC: 16, seq: 0, types: T(['break', 'office', 'stairs'], ['meet', 'office', 'stairs']).map(t => t === 'break' ? 'kitchen' : t), extMat: 'brick' }));
    all.push(...strip({ fl, bld: 'D', axis: 'x', s: [70, 81], pE: 30, pC: 19, seq: 3, types: T(['foyer'], ['boardroom']), extOps: T({ 0: [Wn(73.5, 1.6), Wn(77.5, 1.6)] }, { 0: [Wn(73.5, 1.6), Wn(77.5, 1.6)] }), extMat: 'brick' }));
    all.push(...strip({ fl, bld: 'D', axis: 'x', s: [84, 92], pE: 30, pC: 19, seq: 4, types: T(['auditorium'], ['meet']), extOps: { 0: [Wn(86.5, 1.4), Wn(89.5, 1.4)] }, extMat: 'brick' }));
    wl(fl, 81, 19, 81, 30, [D(24.5, 1.2)]); wl(fl, 84, 19, 84, 30, [D(24.5, 1.2)]);
    wl(fl, 70, 8, 70, 16, [Wn(12, 1.6)], 'soft', 'brick'); wl(fl, 70, 19, 70, 30, [Wn(24.5, 1.6)], 'soft', 'brick');
    wl(fl, 92, 8, 92, 30, [Wn(12, 1.6), Wn(17.5, 1.2), Wn(22, 1.6), Wn(27, 1.6)], 'soft', 'brick');
    wl(fl, 81, 30, 84, 30, T([D(82.5, 1.6)], [D(82.5, 1.4)]), 'soft', 'brick');
    // Brücke D–E (nur Etage 1)
    if (fl === 1) { wl(1, 81, 30, 81, 42, [Wn(33.5, 1.4), Wn(38, 1.4)], 'soft', 'concrete'); wl(1, 84, 30, 84, 42, [Wn(33.5, 1.4), Wn(38, 1.4)], 'soft', 'concrete'); }

    // ---------------------------------------------------------- E: Technikring
    all.push(...strip({ fl, bld: 'E', axis: 'x', s: [64, 69, 78, 87], pE: 42, pC: 47, seq: 0, types: T(['security', 'lab', 'vestibule'], ['office', 'meet', 'vestibule']),
      cOps: { 2: [A(82.5, 4)] }, extOps: { 2: T([Wn(79.8, 1.2), D(82.5, 1.6), Wn(85.2, 1.2)], [Wn(79.8, 1.2), D(82.5, 1.4), Wn(85.2, 1.2)]) }, extType: 'hard' }));
    all.push(...strip({ fl, bld: 'E', axis: 'z', s: [50, 57, 65], pE: 64, pC: 69, seq: 3, types: T(['lab', 'workshop'], ['office', 'lab']), extType: 'hard' }));
    all.push(...strip({ fl, bld: 'E', axis: 'z', s: [50, 59, 65], pE: 92, pC: 87, seq: 5, types: T(['stairs', 'office'], ['stairs', 'meet']),
      cOps: { 0: [D(51.3, 1.1)], 1: [D(62, 1.1)] }, extType: 'hard' }));
    all.push(...strip({ fl, bld: 'E', axis: 'x', s: [64, 72, 86, 92], pE: 72, pC: 65, seq: 7, types: T(['loading', 'server', 'tech'], ['lab', 'office', 'lab']),
      extOps: T({ 0: [A(68, 3.4)], 1: [] }, {}), link: { 2: { c: 68.5, t: 'door', w: 1.2 } }, cOps: { 0: [D(70.5, 1.1)], 2: [] }, extType: 'hard' }));
    all.push({ fl, bld: 'E', n: 11, type: T('tech', 'office'), back: 'E', x0: 87, x1: 92, z0: 42, z1: 50, entry: [88.0, 48.5], floorMat: 'carpet' });
    // Verbindungs-/Randwände E
    wl(fl, 64, 42, 64, 47, [Wn(44.5, 1.2)], 'hard'); wl(fl, 64, 65, 64, 72, [Wn(68.5, 1.4)], 'hard');
    wl(fl, 92, 50, 92, 50, []); // (keine Wand)
    wl(fl, 87, 42, 92, 42, [Wn(89.5, 1.2)], 'hard'); wl(fl, 92, 42, 92, 50, [Wn(46, 1.2)], 'hard'); wl(fl, 87, 50, 92, 50, []);
    wl(fl, 87, 42, 87, 50, [D(48.5, 1.1)]); wl(fl, 92, 65, 92, 72, [Wn(68.5, 1.4)], 'hard');
    // Hofwände (Innenhof 2)
    wl(fl, 72, 50, 72, 62, T([Wn(52.5, 1.6), D(56, 1.4), Wn(59.5, 1.6)], [Wn(52.5, 1.6), Wn(56, 1.6), Wn(59.5, 1.6)]));
    wl(fl, 84, 50, 84, 62, [Wn(52.5, 1.6), Wn(56, 1.6), Wn(59.5, 1.6)]);
    wl(fl, 72, 50, 84, 50, [Wn(75.5, 1.6), Wn(80.5, 1.6)]); wl(fl, 72, 62, 84, 62, [Wn(75.5, 1.6), Wn(80.5, 1.6)]);
  }

  // ====================================================================== Räume möblieren (Etage 0 zuerst: Treppen)
  FURN.stairs = (H) => { const { W, D: Dp } = H; H.wallDecor('extinguisher', 'back', 0.5, 0.9, 0.2, 0.5, null); H.wallDecor('exitsign', 'back', W - 0.6, 2.5, 0.4, 0.2, null); void Dp; };
  const stairGeo = R => {
    const cx = (R.x0 + R.x1) / 2, cz = (R.z0 + R.z1) / 2;
    if (R.bld === 'E') return [89.5, 52.6, 'S'];
    switch (R.back) { case 'N': return [cx, R.z1 - 1.6, 'N']; case 'S': return [cx, R.z0 + 1.6, 'S']; case 'W': return [R.x1 - 1.6, cz, 'W']; default: return [R.x0 + 1.6, cz, 'E']; }
  };
  const doFloor = fl => {
    for (const R of ET[fl]) {
      if (R.type === 'stairs') {
        const key0 = `${R.bld}0.${String(R.n).padStart(2, '0')}`; const [sx, sz, dir] = stairGeo(R);
        if (fl === 0) { const h = b.stairs(sx, sz, dir, 1.6, 0); stairRooms[key0] = { h, dir }; hole.push(h); }
        else stairRails(stairRooms[key0].h, stairRooms[key0].dir);
      }
      room(R); floorIn(R.fl, R.x0, R.z0, R.x1, R.z1, R.floorMat);
    }
  };
  doFloor(0);

  // ====================================================================== Decken, Dächer, Pfeiler
  const rects = [[8, 8, 60, 28], [8, 28, 26, 56], [42, 28, 60, 56], [60, 16, 70, 19], [70, 8, 92, 30], [64, 42, 92, 72], [60, 47, 64, 50]];
  const courtHole = [72, 50, 84, 62];
  const padR = r => [r[0] - 0.15, r[1] - 0.15, r[2] + 0.15, r[3] + 0.15];
  for (const r of rects) b.slab(FH, ...padR(r), [...hole, courtHole], 'concrete');
  b.slab(FH, 80.85, 29.85, 84.15, 42.15, [], 'concrete'); // Brücke
  b.box(24.6, FH - 0.2, 4.9, 27.4, FH, 7.9, 'concrete'); // Notausgang-Podest
  b.box(24.6, 0, 4.9, 24.95, FH - 0.2, 5.25, 'concrete'); b.box(27.05, 0, 4.9, 27.4, FH - 0.2, 5.25, 'concrete');
  const fsh = b.stairs(26, 0.3, 'S', 1.6, 0); void fsh;
  rail(24.6, 4.9, 24.6, 7.9, FH); rail(27.4, 4.9, 27.4, 7.9, FH); rail(24.6, 4.9, 25.2, 4.9, FH); rail(26.8, 4.9, 27.4, 4.9, FH);
  // Geländer Stufenseiten (Außentreppe)
  rail(25.15, 0.3, 25.15, 4.9, 0.0); rail(26.85, 0.3, 26.85, 4.9, 0.0);
  doFloor(1);
  // Dächer (Gatehouse zuletzt wegen Boden-Padding im Renderer)
  for (const r of rects) b.slab(2 * FH, ...padR(r), r === rects[5] ? [courtHole] : [], 'roof');
  b.slab(2 * FH, 80.85, 29.85, 84.15, 42.15, [], 'roof');
  // Pfeiler an Gebäudeecken
  const corners = [[8, 8], [60, 8], [8, 56], [26, 56], [42, 56], [60, 56], [26, 28], [42, 28], [70, 8], [92, 8], [92, 30], [70, 30], [64, 42], [92, 42], [64, 72], [92, 72], [8, 28], [60, 28]];
  for (const fl of [0, 1]) for (const [x, z] of corners) pil(fl, x, z);

  // ====================================================================== Wachhaus (Gatehouse)
  wl(0, 44, 66, 51, 66, [Wn(45.3, 1.0), D(47.5, 1.1), Wn(49.7, 1.0)], 'soft', 'brick'); wl(0, 44, 70, 51, 70, [Wn(46, 1.4), Wn(49, 1.4)], 'soft', 'brick');
  wl(0, 44, 66, 44, 70, [Wn(68, 1.4)], 'soft', 'brick'); wl(0, 51, 66, 51, 70, [Wn(68, 1.4)], 'soft', 'brick');
  for (const [x, z] of [[44, 66], [51, 66], [44, 70], [51, 70]]) pil(0, x, z);
  room({ id: 'F0.01', bld: 'F', fl: 0, n: 1, type: 'guard', back: 'S', x0: 44, x1: 51, z0: 66, z1: 70, entry: [47.5, 67.0], vi: 0, floorMat: 'tile' });
  floorIn(0, 44, 66, 51, 70, 'tile');
  b.slab(FH, 43.85, 65.85, 51.15, 70.15, [], 'roof');

  // ====================================================================== Korridorböden & -lichter
  const corr = (fl, x0, z0, x1, z1, mat, k = 0.65, col = 0xffe2bc) => {
    floorIn(fl, x0, z0, x1, z1, mat);
    const hor = (x1 - x0) >= (z1 - z0), len = hor ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(len / 7));
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; const x = hor ? x0 + len * t : (x0 + x1) / 2, z = hor ? (z0 + z1) / 2 : z0 + len * t; b.light(x, FL(fl) + 2.75, z, k, col, 9); }
  };
  for (const fl of [0, 1]) {
    const m1 = fl ? 'carpet' : 'tile';
    corr(fl, 8, 16, 60, 19, m1); corr(fl, 60, 16, 70, 19, 'concrete', 0.6, 0xd8e4ff); corr(fl, 70, 16, 92, 19, m1); corr(fl, 16, 19, 19, 56, m1); corr(fl, 49, 19, 52, 56, m1);
    corr(fl, 52, 47, 69, 50, 'concrete', 0.6, 0xd8e4ff); corr(fl, 81, 19, 84, 30, m1);
    corr(fl, 69, 47, 87, 50, 'lab', 0.6, 0xd0e6ff); corr(fl, 69, 50, 72, 65, 'lab', 0.6, 0xd0e6ff); corr(fl, 84, 50, 87, 65, 'lab', 0.6, 0xd0e6ff); corr(fl, 72, 62, 84, 65, 'lab', 0.6, 0xd0e6ff);
  }
  corr(1, 81, 30, 84, 42, 'concrete', 0.6, 0xd8e4ff);
  // Korridor-Ausstattung: Feuerlöscher, Notausgangsschilder, Kabeltrassen, Pflanzen, Bänke
  for (const fl of [0, 1]) {
    const y = FL(fl);
    b.deco('extinguisher', 20, y + 0.9, 15.88, 0.2, 0.5, 0.2, null, { rot: 0 }); b.deco('extinguisher', 51, y + 0.9, 19.12, 0.2, 0.5, 0.2, null, { rot: 2 }); b.deco('extinguisher', 75, y + 0.9, 15.88, 0.2, 0.5, 0.2, null, { rot: 0 });
    b.deco('exitsign', 9.5, y + 2.5, 17.5, 0.04, 0.2, 0.4, null, { rot: 1 }); b.deco('exitsign', 91.2, y + 2.5, 17.5, 0.04, 0.2, 0.4, null, { rot: 3 });
    b.deco('cabletray', 34, y + 2.8, 17.5, 40, 0.1, 0.3, 'steel_dark', { len: 40, rot: 1 }); b.deco('pipe', 80, y + 2.85, 16.4, 20, 0.1, 0.1, 'steel_dark', { len: 20, rot: 1 });
    b.deco('vent', 26, y + 2.95, 17.5, 0.6, 0.06, 0.6, 'steel_dark', { rot: 0 }); b.deco('vent', 45, y + 2.95, 17.5, 0.6, 0.06, 0.6, 'steel_dark', { rot: 0 });
    b.prop('plant', 15.6, y, 16.6, 0.5, 1.0, 0.5, null); b.prop('plant', 53.6, y, 18.4, 0.5, 1.0, 0.5, null); b.prop('bench', 17.5, y, 36, 0.5, 0.5, 1.6, 'wood', { rot: 1, ow: 1.6, od: 0.5 });
    b.prop('plant', 50.5, y, 34, 0.5, 1.0, 0.5, null); b.prop('bin', 51.2, y, 40, 0.4, 0.6, 0.4, 'steel_dark'); b.prop('plant', 17.5, y, 52, 0.5, 1.0, 0.5, null);
    b.prop('plant', 90.5, y, 17.4, 0.5, 1.0, 0.5, null); 
    b.prop('plant', 70.6, y, 48.5, 0.5, 1.0, 0.5, null); b.prop('plant', 85.5, y, 63.6, 0.5, 1.0, 0.5, null); b.prop('bench', 85.5, y, 55.5, 0.5, 0.5, 1.6, 'wood', { rot: 1, ow: 1.6, od: 0.5 });
    b.deco('picture', 40, y + 1.6, 15.86, 1.2, 0.8, 0.04, 'wood', { rot: 0 }); b.deco('picture', 28, y + 1.6, 19.14, 1.0, 0.7, 0.04, 'wood', { rot: 2 }); b.deco('picture', 85, y + 1.6, 18.86, 1.0, 0.7, 0.04, 'wood', { rot: 2 });
  }
  b.deco('sign', 7.85, 2.1, 17.5, 0.04, 0.3, 0.6, null, { rot: 3, text: 'HAUPTFLUR' });

  // ====================================================================== Innenhof 2 (Ring-Garten)
  floorOut(72, 50, 84, 62, 'grass', 0.01); floorOut(77, 50, 79, 62, 'paving', 0.014); floorOut(72, 55, 84, 57, 'paving', 0.014);
  b.prop('tree', 74.5, 0, 52.5, 0.6, 5.0, 0.6, 'tree'); b.prop('tree', 81.5, 0, 59.5, 0.6, 5.5, 0.6, 'tree'); b.prop('bush', 74.5, 0, 59.8, 1.3, 1.0, 1.3, 'foliage'); b.prop('bush', 81.5, 0, 52.2, 1.3, 1.0, 1.3, 'foliage');
  b.prop('bench', 75.5, 0, 56, 1.6, 0.5, 0.5, 'wood', { rot: 0 }); b.prop('bench', 80.5, 0, 56, 1.6, 0.5, 0.5, 'wood', { rot: 0 }); b.prop('planter', 78, 0, 54, 1.2, 0.5, 1.2, 'stone'); b.prop('planter', 78, 0, 58.2, 1.2, 0.5, 1.2, 'stone');
  b.light(78, 4.2, 56, 0.8, 0xe8f0ff, 12);
  // Flachdach-Technik auf Dach E? (nur Deko) – Klimaanlagen
  for (const [x, z] of [[68, 46], [75, 68], [88, 60]]) b.deco('vent', x, 2 * FH + 0.5, z, 1.4, 1.0, 1.4, 'steel_dark', { rot: 0 });

  // ====================================================================== Außenbereich
  floorOut(26, 28, 42, 58, 'paving'); floorOut(5, 3, 62, 8, 'paving'); floorOut(3, 8, 8, 59, 'paving'); floorOut(5, 56, 62, 59, 'paving'); floorOut(60, 8, 70, 16, 'paving'); floorOut(60, 19, 70, 30, 'paving');
  floorOut(-4, 59, 62, 95, 'asphalt'); floorOut(62, 72, 95, 95, 'asphalt'); floorOut(60, 30, 95, 42, 'asphalt'); floorOut(60, 42, 64, 47, 'paving'); floorOut(60, 50, 64, 59, 'paving'); floorOut(92, 8, 95, 72, 'paving');
  floorOut(24.5, 0.3, 27.5, 8, 'paving', 0.006);
  // Parkplatz: Markierungen
  const line = (x0, z0, x1, z1) => floorOut(x0, z0, x1, z1, 'paint', 0.007);
  line(-3, 64.25, 61, 64.4); line(-3, 82.4, 93, 82.55); line(-3, 88.7, 93, 88.85); line(-3, 72.75, 93, 72.9);
  for (let x = -1.35; x <= 61; x += 2.7) line(x - 0.05, 59.8, x + 0.05, 64.25);
  for (let x = -1.35; x <= 93; x += 2.7) { line(x - 0.05, 72.9, x + 0.05, 82.4); if (x < 36 || x > 52) line(x - 0.05, 88.85, x + 0.05, 93.2); }
  // Carport-Einrichtung (Fußgängerüberweg)
  for (let k = 0; k < 7; k++) line(40 + k * 0.9, 65, 40.5 + k * 0.9, 72);
  // Autos
  const rc = rng(4711);
  const noCar = [[-1, 3, 84, 92], [35, 53, 86, 95], [76, 90, 84, 95], [43, 52, 64, 72], [62, 77, 72.5, 82.5], [-5, 12, 58, 64.5]];
  const carAt = (x, z) => { if (noCar.some(e => x > e[0] && x < e[1] && z > e[2] && z < e[3])) return; if (rc() < 0.68) return; const k = rc(); const kind = k < 0.45 ? 'car' : k < 0.8 ? 'car2' : 'van'; if (kind === 'van') b.prop('van', x, 0, z, 2.0, 2.0, 5.0, 'van', { along: 'z', rot: 0, ow: 2.0, od: 5.0 }); else b.prop('car', x, 0, z, 1.9, 1.45, 4.4, kind, { along: 'z', rot: 0, ow: 1.9, od: 4.4 }); };
  for (let x = 0; x <= 60; x += 2.7) carAt(x, 62);
  for (let x = 0; x <= 92; x += 2.7) { carAt(x, 75); carAt(x, 80.2); }
  for (let x = 0; x <= 92; x += 2.7) carAt(x, 91);
  // Auffällige Fahrzeuge / Lieferverkehr
  b.prop('van', 72.5, 0, 77.5, 2.2, 2.2, 5.4, 'van', { along: 'z', rot: 0, ow: 2.2, od: 5.4 }); b.prop('pallet', 65.5, 0, 74.5, 1.2, 1.2, 0.8, 'wood'); b.prop('crate', 70.5, 0, 74.2, 1.1, 1.1, 1.1, 'crate'); b.prop('barrel', 64.8, 0, 76, 0.6, 0.9, 0.6, 'steel_dark');
  // Parkplatz: Laternen
  const post = (x, z, k = 0.95) => { b.prop('lampost', x, 0, z, 0.3, 4.5, 0.3, 'steel_dark'); b.light(x, 5.0, z, k, 0xffe0b0, 15); };
  for (const [x, z] of [[8, 68], [28, 68], [48, 74], [68, 84], [88, 68.5], [14, 86], [38, 86], [60, 86], [82, 86], [3, 52], [58, 58.5], [3, 14], [30, 5.5], [56, 5.5], [66, 33], [90, 38], [27.5, 36], [40.5, 36], [27.5, 50], [40.5, 50], [65, 12], [65, 24], [-2, 30], [93, 56]]) post(x, z);
  // Plaza
  b.prop('planter', 34, 0, 43, 4.0, 0.7, 4.0, 'stone'); b.prop('tree', 34, 0, 43, 0.6, 5.5, 0.6, 'tree');
  for (const [x, z, r] of [[34, 38.6, 0], [34, 47.4, 2], [29.6, 43, 1], [38.4, 43, 3]]) { const ev = r % 2 === 0; b.prop('bench', x, 0, z, ev ? 1.6 : 0.5, 0.5, ev ? 0.5 : 1.6, 'wood', { rot: r, ow: 1.6, od: 0.5 }); }
  for (const [x, z] of [[28, 31], [40, 31], [28, 54], [40, 54]]) b.prop('tree', x, 0, z, 0.6, 5.0, 0.6, 'tree');
  for (let k = 0; k < 8; k++) b.prop('bollard', 27 + k * 2, 0, 58.3, 0.3, 0.9, 0.3, 'steel_dark');
  b.prop('planter', 27.5, 0, 33.5, 1.2, 0.5, 2.0, 'stone'); b.prop('planter', 40.5, 0, 33.5, 1.2, 0.5, 2.0, 'stone'); b.prop('planter', 27.5, 0, 52.5, 1.2, 0.5, 2.0, 'stone'); b.prop('planter', 40.5, 0, 52.5, 1.2, 0.5, 2.0, 'stone');
  b.deco('sign', 34, 3.0, 28.4, 3.6, 0.5, 0.05, null, { rot: 0, text: 'MERIDIAN CAMPUS' });
  // Nordrasen / Hecken / Bäume
  for (const [x, z] of [[12, 1.5], [35, 2], [50, 2.5], [68, 2], [82, 3], [-2, 10], [2, 22], [1, 52], [62, 44], [62, 20], [66, 12], [94, 35]]) b.prop('tree', x, 0, z, 0.6, 5.0 + (x % 3) * 0.3, 0.6, 'tree');
  b.box(8, 0, 5.3, 23.6, 1.1, 6.1, 'hedge', 'prop', { decor: 'hedge' }); b.box(28.6, 0, 5.3, 58, 1.1, 6.1, 'hedge', 'prop', { decor: 'hedge' });
  b.box(0.3, 0, 8, 1.1, 1.1, 19, 'hedge', 'prop', { decor: 'hedge' }); b.box(0.3, 0, 30, 1.1, 1.1, 50, 'hedge', 'prop', { decor: 'hedge' });
  b.prop('table', 3, 0, 23, 2.0, 0.75, 0.9, 'wood_dark', { rot: 0 }); b.prop('bench', 3, 0, 24.3, 2.0, 0.5, 0.4, 'wood', { rot: 0 }); b.prop('bench', 3, 0, 21.7, 2.0, 0.5, 0.4, 'wood', { rot: 2 });
  b.prop('bench', 40, 0, 4.2, 1.6, 0.5, 0.5, 'wood', { rot: 2 }); b.prop('bench', 18, 0, 4.2, 1.6, 0.5, 0.5, 'wood', { rot: 2 }); b.prop('bin', 44, 0, 4.2, 0.4, 0.6, 0.4, 'steel_dark'); b.prop('bin', 20.5, 0, 4.2, 0.4, 0.6, 0.4, 'steel_dark');
  // Hof Ost / Laderampe
  b.prop('dumpster', 91, 0, 33, 1.8, 1.4, 1.2, 'steel_dark', { rot: 0 }); b.prop('dumpster', 91, 0, 35, 1.8, 1.4, 1.2, 'steel_dark', { rot: 0 });
  b.prop('van', 74, 0, 36, 5.2, 2.2, 2.2, 'van', { along: 'x', rot: 1, ow: 2.2, od: 5.2 }); b.prop('crate', 66, 0, 40, 1.2, 1.2, 1.2, 'crate'); b.prop('crate', 67.3, 0, 40, 1.2, 1.2, 1.2, 'crate'); b.prop('crate', 66.6, 1.2, 40, 1.1, 1.1, 1.1, 'crate');
  b.prop('pallet', 88, 0, 40.5, 1.2, 1.3, 0.8, 'wood'); b.prop('pallet', 89.5, 0, 40.5, 1.2, 1.1, 0.8, 'wood'); b.prop('barrel', 62, 0, 36, 0.6, 0.9, 0.6, 'steel_dark'); b.prop('barrel', 62.7, 0, 36.3, 0.6, 0.9, 0.6, 'steel_dark');
  b.prop('car', 68, 0, 31.8, 4.4, 1.45, 1.9, 'car2', { along: 'x', rot: 1, ow: 1.9, od: 4.4 });
  // Innenhöfe zwischen A und D
  b.prop('bench', 63, 0, 12, 1.6, 0.5, 0.5, 'wood', { rot: 0 }); b.prop('planter', 67.5, 0, 12, 2.0, 0.5, 1.2, 'stone'); b.prop('planter', 62, 0, 24, 1.2, 0.5, 2.4, 'stone'); b.prop('bench', 67.5, 0, 25.5, 1.6, 0.5, 0.5, 'wood', { rot: 2 });
  b.prop('bush', 66.5, 0, 28.6, 1.3, 1.0, 1.3, 'foliage'); b.prop('bush', 61.5, 0, 9.5, 1.3, 1.0, 1.3, 'foliage');
  b.prop('bench', 62, 0, 53, 0.5, 0.5, 1.6, 'wood', { rot: 1, ow: 1.6, od: 0.5 }); b.prop('bin', 62.2, 0, 56.4, 0.4, 0.6, 0.4, 'steel_dark');
  fence0();
  function fence0() { b.box(-4.2, 0, 94.2, 95, 1.3, 94.6, 'brick', 'prop', { decor: 'wall' }); b.box(94.6, 0, -5, 95, 1.3, 94.6, 'brick', 'prop', { decor: 'wall' }); }

  // ====================================================================== Spawns / Ziele / Kameras
  b.attackerSpawn(6, 87, 0); b.attackerSpawn(44, 89, 0); b.attackerSpawn(84, 88, 0); b.attackerSpawn(-2, 38, -PI / 2); b.attackerSpawn(58, 0.5, PI);
  b.site('VORSTANDSSAAL', 75.5, FH, 28.2, [[72.5, FH, 22], [78.5, FH, 28.6], [82.5, FH, 24.5], [75, FH, 17.5], [88, FH, 21.5]]);
  b.site('RECHENZENTRUM', 79, 0, 68.6, [[75, 0, 69.5], [83, 0, 69.5], [79, 0, 66.6], [89, 0, 68.5], [79, 0, 63.5]]);
  b.site('GROSSRAUMBÜRO', 34, FH, 23.5, [[29, FH, 22], [39, FH, 22], [34, FH, 26.8], [34, FH, 17.5], [22, FH, 21.5]]);
  b.camera(34, 3.0, 28.4, PI, -0.18, 'PLAZA'); b.camera(58.5, FH + 2.8, 17.5, PI / 2, -0.12, 'FLUR A-OG'); b.camera(91, 2.8, 17.5, PI / 2, -0.1, 'FLUR D');
  b.camera(88, 3.0, 30.35, PI, -0.2, 'LADEHOF'); b.camera(47.5, 3.0, 70.45, PI, -0.2, 'PARKPLATZ'); b.camera(70.5, 2.8, 48.5, -PI / 2, -0.1, 'RING-FLUR');
}
