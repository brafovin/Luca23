// FRACTURE POINT – Karten. Koordinaten in Metern, Y = oben, Z nach Süden.
// yaw 0 = blickt nach -Z (Norden), PI/2 = -X (Westen), PI = +Z (Süden), -PI/2 = +X (Osten)
import { buildCampus, CAMPUS_ROOMS } from './campus.js';
const PI = Math.PI;
const D = (d, w = 1.2, sw = 1) => ({ t: 'door', d, w, sw });
const Wn = (d, w = 1.6) => ({ t: 'window', d, w });
const A = (d, w = 1.8) => ({ t: 'arch', d, w });
const FH = 3.2;

function pillars(b, fl, pts) { for (const [x, z] of pts) b.box(x - 0.21, fl * FH, z - 0.21, x + 0.21, fl * FH + 3.0, z + 0.21, 'concrete'); }
function floorD(b, x0, z0, x1, z1, y, mat) { b.decor({ t: 'floor', x0, z0, x1, z1, y: y + 0.012, mat }); }
function lamps(b, y, pts) { for (const [x, z] of pts) b.light(x, y + 2.7, z, 1, 0xffefd0, 11); }
function rail(b, x0, z0, x1, z1, y) { b.box(x0 - 0.04, y, z0 - 0.04, x1 + 0.04, y + 1.05, z1 + 0.04, 'metal', 'prop', { decor: 'rail' }); }
function fence(b, x0, z0, x1, z1) { b.box(x0 - 0.1, 0, z0 - 0.1, x1 + 0.1, 1.3, z1 + 0.1, 'brick', 'prop', { decor: 'wall' }); }
function car(b, x, z, along, col = 'car') { const w = along === 'x' ? 4.4 : 1.9, d = along === 'x' ? 1.9 : 4.4; b.prop('car', x, 0, z, w, 1.45, d, col, { along }); }
function crate(b, x, z, s = 1.2, h = 1.2, y = 0) { b.prop('crate', x, y, z, s, h, s, 'crate'); }
function hedge(b, x0, z0, x1, z1) { b.box(x0, 0, z0, x1, 1.2, z1, 'hedge', 'prop', { decor: 'hedge' }); }

export const MAPS = {
  // ====================================================================== CAMPUS (100x100 m)
  campus: {
    name: 'MERIDIAN CAMPUS', desc: 'Großer Firmencampus: Hauptgebäude, Annex, Technikring, Parkplatz und zwei Innenhöfe (100×100 m).', ground: 'grass',
    build(b) { buildCampus(b); },
  },

  // ====================================================================== VILLA
  villa: {
    name: 'KESTREL VILLA', desc: 'Zweigeschossige Villa mit Garage, Atrium und vielen Fenstern.',
    build(b) {
      b.bounds(-16, -14, 46, 34);
      const X = 30, Z = 20;
      // ---- Erdgeschoss außen
      b.wall(0, 0, 0, 10, 0, 'soft', [Wn(3), Wn(7)], 'brick');
      b.wall(0, 10, 0, 20, 0, 'hard', [D(5)]);
      b.wall(0, 20, 0, 30, 0, 'soft', [Wn(5)], 'brick');
      b.wall(0, 0, Z, 10, Z, 'soft', [Wn(3), Wn(7)], 'brick');
      b.wall(0, 10, Z, 20, Z, 'soft', [D(5, 1.4)], 'brick');
      b.wall(0, 20, Z, 30, Z, 'soft', [Wn(3), Wn(7)], 'brick');
      b.wall(0, 0, 0, 0, 10, 'soft', [Wn(5)], 'brick');
      b.wall(0, 0, 10, 0, Z, 'soft', [D(5)], 'brick');
      b.wall(0, X, 0, X, 10, 'soft', [A(5, 4)], 'brick');
      b.wall(0, X, 10, X, Z, 'soft', [Wn(3), D(8)], 'brick');
      // ---- Erdgeschoss innen
      b.wall(0, 10, 0, 10, Z, 'soft', [D(5), A(15, 1.6)]);
      b.wall(0, 20, 0, 20, Z, 'soft', [D(4), A(12, 1.6), D(17)]);
      b.wall(0, 0, 10, 10, 10, 'soft', [D(5)]);
      b.wall(0, 20, 10, 30, 10, 'soft', [D(5)]);
      b.wall(0, 10, 11, 20, 11, 'soft', [A(5, 2.0)]);
      const h0 = b.stairs(12, 10.0, 'N', 1.6, 0);
      // ---- Obergeschoss
      const atrium = [14.5, 2, 18.5, 8];
      b.slab(FH, 0, 0, X, Z, [h0, atrium]);
      rail(b, 14.5, 2, 18.5, 2, FH); rail(b, 14.5, 8, 18.5, 8, FH); rail(b, 14.5, 2, 14.5, 8, FH); rail(b, 18.5, 2, 18.5, 8, FH);
      b.wall(1, 0, 0, 10, 0, 'soft', [Wn(3), Wn(7)], 'brick');
      b.wall(1, 10, 0, 20, 0, 'hard', [Wn(5)]);
      b.wall(1, 20, 0, 30, 0, 'soft', [Wn(5)], 'brick');
      b.wall(1, 0, Z, 10, Z, 'soft', [Wn(3), Wn(7)], 'brick');
      b.wall(1, 10, Z, 20, Z, 'soft', [Wn(5, 2.2)], 'brick');
      b.wall(1, 20, Z, 30, Z, 'soft', [Wn(3), Wn(7)], 'brick');
      b.wall(1, 0, 0, 0, 10, 'soft', [Wn(5)], 'brick');
      b.wall(1, 0, 10, 0, Z, 'soft', [Wn(5)], 'brick');
      b.wall(1, X, 0, X, 10, 'soft', [Wn(5, 2.0)], 'brick');
      b.wall(1, X, 10, X, Z, 'soft', [Wn(5)], 'brick');
      b.wall(1, 10, 0, 10, Z, 'soft', [D(4), D(16)]);
      b.wall(1, 20, 0, 20, Z, 'soft', [D(4), D(16)]);
      b.wall(1, 0, 10, 10, 10, 'soft', [D(5)]);
      b.wall(1, 20, 10, 30, 10, 'soft', [D(5)]);
      b.wall(1, 10, 11, 20, 11, 'soft', [D(5)]);
      b.slab(6.4, -0.3, -0.3, X + 0.3, Z + 0.3, [], 'roof');
      pillars(b, 0, [[0, 0], [X, 0], [0, Z], [X, Z]]); pillars(b, 1, [[0, 0], [X, 0], [0, Z], [X, Z]]);
      // ---- Böden & Licht
      floorD(b, 0, 0, 10, 10, 0, 'tile'); floorD(b, 0, 10, 10, 20, 0, 'parquet'); floorD(b, 10, 0, 20, 11, 0, 'parquet');
      floorD(b, 10, 11, 20, 20, 0, 'tile'); floorD(b, 20, 0, 30, 10, 0, 'concrete'); floorD(b, 20, 10, 30, 20, 0, 'carpet');
      floorD(b, 0, 0, 10, 10, FH, 'carpet'); floorD(b, 0, 10, 10, 20, FH, 'carpet'); floorD(b, 10, 0, 20, 11, FH, 'parquet');
      floorD(b, 10, 11, 20, 20, FH, 'parquet'); floorD(b, 20, 0, 30, 10, FH, 'parquet'); floorD(b, 20, 10, 30, 20, FH, 'carpet');
      lamps(b, 0, [[5, 5], [5, 15], [15, 5.5], [15, 15.5], [25, 5], [25, 15]]); lamps(b, FH, [[5, 5], [5, 15], [12, 5], [15, 15.5], [25, 5], [25, 15]]);
      // ---- Möblierung EG
      b.prop('counter', 5, 0, 0.7, 7, 0.95, 0.7, 'wood'); b.prop('counter', 9.3, 0, 3.0, 0.7, 0.95, 2.5, 'wood'); b.prop('table', 4.5, 0, 6, 2.2, 0.8, 1.2, 'wood');
      b.prop('table', 5, 0, 15, 3.0, 0.8, 1.4, 'wood'); b.prop('shelf', 0.5, 0, 12.5, 0.6, 2.0, 2.5, 'wood');
      b.prop('sofa', 24, 0, 18.8, 3.2, 0.9, 1.0, 'fabric'); b.prop('table', 25, 0, 14.5, 1.6, 0.5, 1.0, 'wood'); b.prop('shelf', 29.5, 0, 12.5, 0.6, 2.0, 3.0, 'wood');
      crate(b, 22, 1.5, 1.2, 1.2); crate(b, 28.8, 8.6, 1.0, 1.0); b.prop('bench', 27, 0, 1, 2.5, 1.0, 0.8, 'metal');
      b.prop('table', 13, 0, 15, 2.4, 0.8, 1.2, 'wood'); b.prop('shelf', 19.5, 0, 14, 0.6, 1.9, 2.0, 'wood');
      // ---- Möblierung OG
      b.prop('bed', 3, FH, 3, 2.0, 0.6, 2.2, 'fabric'); b.prop('shelf', 9.5, FH, 6, 0.6, 2.0, 2.5, 'wood'); b.prop('bed', 3, FH, 17, 2.0, 0.6, 2.2, 'fabric');
      b.prop('bed', 15, FH, 17.5, 2.4, 0.6, 2.3, 'fabric'); b.prop('table', 25, FH, 3, 2.4, 0.8, 1.2, 'wood'); b.prop('shelf', 29.5, FH, 4, 0.6, 2.0, 3.0, 'wood');
      b.prop('shelf', 25, FH, 19.6, 4, 2.0, 0.5, 'wood'); b.prop('sofa', 25, FH, 14, 3.0, 0.9, 1.0, 'fabric');
      // ---- Hof
      car(b, 38, 4, 'z'); car(b, 36, 14, 'z', 'car2'); car(b, 8, 27, 'x'); crate(b, 40, 22, 1.4, 1.4); crate(b, 41.5, 22, 1.4, 1.4); crate(b, 40.7, 22, 1.4, 1.4, 1.4);
      hedge(b, -6, -6, 12, -5.2); hedge(b, 18, -6, 36, -5.2); hedge(b, -6, 26, 4, 26.8); hedge(b, 26, 26, 36, 26.8);
      fence(b, 34, 18, 34, 24); fence(b, -8, 6, -8, 14); crate(b, -4, 0, 1.2, 1.2); crate(b, -4, 3, 1.2, 1.2); b.prop('crate', 20, 0, 24, 2.4, 1.2, 1.2, 'crate');
      b.prop('tree', -4, 0, 22, 0.6, 5.0, 0.6, 'tree'); b.prop('tree', 36, 0, -4, 0.6, 5.5, 0.6, 'tree'); b.prop('tree', 12, 0, -9, 0.6, 5.5, 0.6, 'tree');
      // ---- Spawns / Ziele / Kameras
      b.attackerSpawn(38, 10, PI / 2); b.attackerSpawn(15, 28, 0); b.attackerSpawn(-9, 10, -PI / 2); b.attackerSpawn(16, -9, PI); b.attackerSpawn(38, 26, PI / 4);
      b.site('KÜCHE', 6.4, 0, 8.4, [[2, 0, 2], [8, 0, 2], [2, 0, 7], [12.3, 0, 3], [6, 0, 12]]);
      b.site('LOUNGE', 25, 0, 12.5, [[22, 0, 17], [28, 0, 17], [22, 0, 12], [18, 0, 18], [26, 0, 8]]);
      b.site('MASTER-SUITE', 15, FH, 14, [[13, FH, 13], [17.5, FH, 13], [12, FH, 18.5], [17.5, FH, 8.5], [6, FH, 6]]);
      b.camera(15, 2.7, Z + 0.3, PI, -0.22, 'EINGANG'); b.camera(X + 0.3, 2.7, 10, -PI / 2, -0.22, 'OST'); b.camera(-0.3, 2.7, 10, PI / 2, -0.22, 'WEST'); b.camera(15, 2.7, -0.3, 0, -0.22, 'NORD');
    },
  },

  // ====================================================================== DEPOT
  depot: {
    name: 'DOCKSIDE DEPOT', desc: 'Lagerhalle mit Mezzanin, Bürotrakt und Ladebuchten.',
    build(b) {
      b.bounds(-14, -12, 52, 36);
      const X = 36, Z = 22;
      // ---- EG außen
      b.wall(0, 0, 0, 12, 0, 'soft', [Wn(3), Wn(8)], 'brick');
      b.wall(0, 12, 0, X, 0, 'hard', [D(4, 1.4), Wn(10), Wn(16), Wn(22)]);
      b.wall(0, 0, Z, 12, Z, 'soft', [Wn(3), Wn(8)], 'brick');
      b.wall(0, 12, Z, X, Z, 'hard', [A(4, 3.2), D(10, 1.4), A(17, 3.2)]);
      b.wall(0, 0, 0, 0, 11, 'soft', [Wn(4)], 'brick');
      b.wall(0, 0, 11, 0, Z, 'soft', [D(5.5, 1.4), Wn(9)], 'brick');
      b.wall(0, X, 0, X, Z, 'hard', [D(6, 1.4), D(16, 1.4)]);
      // ---- EG innen
      b.wall(0, 0, 11, 12, 11, 'soft', [D(6)]);
      b.wall(0, 12, 0, 12, Z, 'soft', [D(5), D(16)]);
      b.wall(0, 29, 12, 29, Z, 'soft', [D(4)]);          // Kontrollraum (West-/Nordwand)
      b.wall(0, 29, 12, X, 12, 'soft', [D(3.5)]);
      const h0 = b.stairs(14, 9.4, 'N', 1.6, 0);
      // ---- Mezzanin / OG
      b.slab(FH, 0, 0, 12, Z, []);
      b.slab(FH, 12, 0, X, 9.4, [h0]);
      b.wall(1, 0, 0, 12, 0, 'soft', [Wn(3), Wn(8)], 'brick');
      b.wall(1, 12, 0, X, 0, 'hard', [Wn(4), Wn(10), Wn(16), Wn(22), Wn(30)]);
      b.wall(1, 0, 0, 0, Z, 'soft', [Wn(4), Wn(9), Wn(15), Wn(19)], 'brick');
      b.wall(1, 0, Z, 12, Z, 'soft', [Wn(3), Wn(8)], 'brick');
      b.wall(1, 12, Z, X, Z, 'hard', [Wn(6), Wn(14), Wn(24)]);
      b.wall(1, X, 0, X, Z, 'hard', [Wn(4), Wn(14)]);
      b.wall(1, 0, 11, 12, 11, 'soft', [D(6)]);
      b.wall(1, 12, 0, 12, Z, 'soft', [D(5), D(16)]);
      b.wall(1, 24, 0, 24, 9.4, 'soft', [D(4.5)]);
      b.wall(1, 30, 0, 30, 9.4, 'soft', [D(4.5)]);
      b.wall(1, 24, 9.4, X, 9.4, 'soft', [Wn(3, 1.6), Wn(9, 1.6)]);
      rail(b, 14.8, 9.4, 24, 9.4, FH); rail(b, 12.2, 9.4, 13.2, 9.4, FH);
      b.slab(6.4, -0.3, -0.3, X + 0.3, Z + 0.3, [], 'roof');
      pillars(b, 0, [[0, 0], [X, 0], [0, Z], [X, Z], [12, 0], [12, Z]]); pillars(b, 1, [[0, 0], [X, 0], [0, Z], [X, Z]]);
      // ---- Boden / Licht
      floorD(b, 0, 0, 12, 11, 0, 'tile'); floorD(b, 0, 11, 12, Z, 0, 'carpet'); floorD(b, 12, 0, X, Z, 0, 'concrete'); floorD(b, 29, 12, X, Z, 0, 'carpet');
      floorD(b, 0, 0, 12, Z, FH, 'carpet'); floorD(b, 12, 0, X, 9.4, FH, 'concrete'); floorD(b, 24, 0, X, 9.4, FH, 'carpet');
      lamps(b, 0, [[6, 5], [6, 16], [18, 6], [18, 16], [26, 6], [26, 16], [33, 17]]); lamps(b, FH, [[6, 5], [6, 16], [18, 4], [27, 4.5], [33, 4.5]]);
      // ---- Lager-Deckung EG
      b.prop('container', 20, 0, 5.5, 6.0, 2.6, 2.4, 'cont1'); b.prop('container', 27, 0, 12.5, 2.4, 2.6, 6.0, 'cont2'); b.prop('container', 18.5, 0, 14.5, 6.0, 2.6, 2.4, 'cont3');
      b.prop('container', 24, 0, 11.7, 2.4, 2.6, 2.4, 'cont1');
      crate(b, 14, 3.5, 1.4, 1.4); crate(b, 15.5, 3.5, 1.4, 1.4); crate(b, 14.7, 3.5, 1.2, 1.2, 1.4); crate(b, 33, 6, 1.4, 1.4); crate(b, 34.2, 7.4, 1.2, 1.2);
      b.prop('pallet', 30, 0, 19.5, 1.3, 1.6, 1.3, 'crate'); b.prop('pallet', 31.5, 0, 19.5, 1.3, 1.6, 1.3, 'crate'); b.prop('forklift', 22, 0, 19, 1.4, 2.0, 2.6, 'forklift');
      b.prop('shelf', 14, 0, 19.2, 0.8, 2.4, 3.6, 'metal'); b.prop('shelf', 13, 0, 19.2, 0.8, 2.4, 3.6, 'metal');
      // Büro-Möbel
      b.prop('counter', 6, 0, 17.5, 4.0, 1.0, 0.8, 'wood'); b.prop('sofa', 2, 0, 14, 1.0, 0.9, 3.0, 'fabric'); b.prop('table', 6, 0, 4, 3.0, 0.8, 1.4, 'wood'); b.prop('counter', 0.7, 0, 7, 0.7, 0.95, 4, 'wood');
      b.prop('table', 33, 0, 17, 3.0, 0.8, 1.2, 'wood'); b.prop('shelf', 35.5, 0, 14.0, 0.6, 2.0, 2.0, 'metal');
      // OG
      b.prop('table', 6, FH, 5, 3.0, 0.8, 1.4, 'wood'); b.prop('table', 6, FH, 16, 3.0, 0.8, 1.4, 'wood'); b.prop('shelf', 11.5, FH, 8.6, 0.6, 2.0, 3.0, 'wood');
      b.prop('table', 27, FH, 4.5, 3.0, 0.8, 1.4, 'wood'); b.prop('table', 33, FH, 4.5, 3.0, 0.8, 1.4, 'wood'); b.prop('shelf', 35.5, FH, 2.5, 0.6, 2.0, 3.0, 'metal');
      crate(b, 18, 2, 1.2, 1.2, FH); crate(b, 20, 2.2, 1.2, 1.2, FH);
      // Hof
      b.prop('container', 42, 0, 6, 6.0, 2.6, 2.4, 'cont2'); b.prop('container', 42, 0, 16, 2.4, 2.6, 6.0, 'cont3'); b.prop('container', 24, 0, 28, 6.0, 2.6, 2.4, 'cont1');
      car(b, 10, 27, 'x', 'car2'); car(b, -6, 6, 'z'); crate(b, 46, 8, 1.4, 1.4); crate(b, 30, 28, 1.4, 1.4); crate(b, 6, -6, 1.4, 1.4); crate(b, 18, -6, 1.4, 1.4);
      fence(b, 38, 26, 50, 26); fence(b, -10, -4, -10, 2); hedge(b, -8, 14, -7.2, 22);
      // ---- Spawns / Ziele / Kameras
      b.attackerSpawn(46, 11, PI / 2); b.attackerSpawn(20, 32, 0); b.attackerSpawn(-10, 17, -PI / 2); b.attackerSpawn(24, -8, PI); b.attackerSpawn(46, 30, PI / 4);
      b.site('BÜRO / PAUSENRAUM', 6, 0, 8, [[2, 0, 2], [10, 0, 2], [2, 0, 9], [6, 0, 14], [10, 0, 19]]);
      b.site('KONTROLLRAUM', 33, 0, 14.5, [[31, 0, 14], [34.5, 0, 14], [33, 0, 20.4], [34.5, 0, 20], [26, 0, 9]]);
      b.site('MEZZANIN-BÜRO', 33, FH, 6.8, [[31.5, FH, 2], [34.5, FH, 2], [26, FH, 7.5], [27, FH, 2], [20, FH, 6.5]]);
      b.camera(6, 2.7, Z + 0.3, PI, -0.2, 'EMPFANG'); b.camera(20, 2.9, Z + 0.3, PI, -0.2, 'LADEBUCHT'); b.camera(X + 0.3, 2.9, 11, -PI / 2, -0.2, 'OST-TOR'); b.camera(24, 2.9, -0.3, 0, -0.2, 'NORD');
    },
  },

  // ====================================================================== LAB
  lab: {
    name: 'HELIX LAB', desc: 'Forschungsanlage mit Ringkorridor, Serverkern und zwei Treppen.',
    build(b) {
      b.bounds(-14, -12, 48, 34);
      const X = 34, Z = 22;
      const wins = (x) => Wn(x, 1.4);
      // ---- EG außen
      b.wall(0, 0, 0, X, 0, 'hard', [D(17, 1.4), wins(6), wins(11), wins(23), wins(28)]);
      b.wall(0, 0, Z, X, Z, 'hard', [D(17, 1.4), wins(6), wins(11), wins(23), wins(28)]);
      b.wall(0, 0, 0, 0, Z, 'soft', [D(11), wins(5), wins(17)], 'brick');
      b.wall(0, X, 0, X, Z, 'soft', [D(11), wins(5), wins(17)], 'brick');
      // Innenblock
      const nsOps = [Wn(2, 1.4), D(5), Wn(9, 1.4), D(14), Wn(19, 1.4), D(23), Wn(26, 1.4)];
      b.wall(0, 3, 3, 31, 3, 'soft', nsOps); b.wall(0, 3, 19, 31, 19, 'soft', nsOps);
      b.wall(0, 3, 3, 3, 19, 'soft', [D(8), Wn(3), Wn(13)]); b.wall(0, 31, 3, 31, 19, 'soft', [D(8), Wn(3), Wn(13)]);
      b.wall(0, 13, 3, 13, 8, 'soft', [D(2.5)]); b.wall(0, 13, 14, 13, 19, 'soft', [D(2.5)]);
      b.wall(0, 21, 3, 21, 8, 'soft', [D(2.5)]); b.wall(0, 21, 14, 21, 19, 'soft', [D(2.5)]);
      b.wall(0, 3, 8, 13, 8, 'soft', [D(5)]); b.wall(0, 21, 8, 31, 8, 'soft', [D(5)]);
      b.wall(0, 3, 14, 13, 14, 'soft', [D(5)]); b.wall(0, 21, 14, 31, 14, 'soft', [D(5)]);
      // Serverkern (Tresor)
      b.wall(0, 13, 8, 21, 8, 'soft', [], 'concrete'); b.wall(0, 13, 14, 21, 14, 'soft', [D(4, 1.4)], 'concrete');
      b.wall(0, 13, 8, 13, 14, 'soft', [], 'concrete'); b.wall(0, 21, 8, 21, 14, 'soft', [], 'concrete');
      const hW = b.stairs(1.5, 3.15, 'S', 1.6, 0), hE = b.stairs(32.5, 18.85, 'N', 1.6, 0);
      // ---- OG
      b.slab(FH, 0, 0, X, Z, [hW, hE]);
      b.wall(1, 0, 0, X, 0, 'hard', [wins(6), wins(11), wins(17), wins(23), wins(28)]);
      b.wall(1, 0, Z, X, Z, 'hard', [wins(6), wins(11), wins(17), wins(23), wins(28)]);
      b.wall(1, 0, 0, 0, Z, 'soft', [wins(5), wins(11), wins(17)], 'brick');
      b.wall(1, X, 0, X, Z, 'soft', [wins(5), wins(11), wins(17)], 'brick');
      b.wall(1, 3, 3, 31, 3, 'soft', nsOps); b.wall(1, 3, 19, 31, 19, 'soft', nsOps);
      b.wall(1, 3, 3, 3, 19, 'soft', [D(8), Wn(3), Wn(13)]); b.wall(1, 31, 3, 31, 19, 'soft', [D(8), Wn(3), Wn(13)]);
      b.wall(1, 13, 3, 13, 19, 'soft', [D(2.5), D(8), D(13.5)]); b.wall(1, 21, 3, 21, 19, 'soft', [D(2.5), D(8), D(13.5)]);
      b.wall(1, 3, 8, 13, 8, 'soft', [D(5)]); b.wall(1, 21, 8, 31, 8, 'soft', [D(5)]);
      b.wall(1, 3, 14, 13, 14, 'soft', [D(5)]); b.wall(1, 21, 14, 31, 14, 'soft', [D(5)]);
      b.slab(6.4, -0.3, -0.3, X + 0.3, Z + 0.3, [], 'roof');
      pillars(b, 0, [[0, 0], [X, 0], [0, Z], [X, Z]]); pillars(b, 1, [[0, 0], [X, 0], [0, Z], [X, Z]]);
      // ---- Böden / Licht
      floorD(b, 0, 0, X, Z, 0, 'tile'); floorD(b, 3, 3, 13, 19, 0, 'lab'); floorD(b, 21, 3, 31, 19, 0, 'lab'); floorD(b, 13, 3, 21, 19, 0, 'concrete'); floorD(b, 13, 8, 21, 14, 0, 'metalfloor');
      floorD(b, 0, 0, X, Z, FH, 'tile'); floorD(b, 13, 3, 21, 19, FH, 'carpet'); floorD(b, 3, 3, 13, 19, FH, 'lab'); floorD(b, 21, 3, 31, 19, FH, 'lab');
      lamps(b, 0, [[1.5, 11], [32.5, 11], [17, 1.5], [17, 20.5], [8, 5.5], [8, 11], [8, 16.5], [26, 5.5], [26, 11], [26, 16.5], [17, 5.5], [17, 11], [17, 16.5]]);
      lamps(b, FH, [[1.5, 11], [32.5, 11], [17, 1.5], [17, 20.5], [8, 6], [8, 16], [26, 6], [26, 16], [17, 7], [17, 15]]);
      // ---- Möblierung
      b.prop('table', 8, 0, 5.5, 4.0, 0.9, 1.2, 'lab'); b.prop('table', 26, 0, 5.5, 4.0, 0.9, 1.2, 'lab'); b.prop('table', 8, 0, 16.5, 4.0, 0.9, 1.2, 'lab'); b.prop('table', 26, 0, 16.5, 4.0, 0.9, 1.2, 'lab');
      b.prop('table', 8, 0, 11, 2.0, 0.9, 3.0, 'lab'); b.prop('table', 26, 0, 11, 2.0, 0.9, 3.0, 'lab'); b.prop('shelf', 14.6, 0, 3.5, 2.4, 2.0, 0.6, 'metal'); b.prop('shelf', 19.4, 0, 3.5, 2.4, 2.0, 0.6, 'metal'); b.prop('shelf', 14.6, 0, 18.5, 2.4, 2.0, 0.6, 'metal'); b.prop('shelf', 19.4, 0, 18.5, 2.4, 2.0, 0.6, 'metal');
      b.prop('server', 15, 0, 9, 0.9, 2.1, 0.9, 'server'); b.prop('server', 19, 0, 9, 0.9, 2.1, 0.9, 'server'); b.prop('server', 15, 0, 13, 0.9, 2.1, 0.9, 'server'); b.prop('server', 19, 0, 13, 0.9, 2.1, 0.9, 'server');
      crate(b, 1.2, 14, 1.0, 1.0); crate(b, 32.8, 6, 1.0, 1.0); b.prop('bench', 1.4, 0, 19, 1.0, 0.9, 2.0, 'metal');
      b.prop('table', 8, FH, 5.5, 4.0, 0.9, 1.2, 'lab'); b.prop('table', 26, FH, 16.5, 4.0, 0.9, 1.2, 'lab'); b.prop('table', 17, FH, 11, 4.8, 0.9, 1.6, 'lab'); b.prop('sofa', 10.6, FH, 18.3, 3.0, 0.9, 1.0, 'fabric');
      b.prop('shelf', 29.5, FH, 6, 0.6, 2.0, 3.0, 'metal'); b.prop('shelf', 4.0, FH, 9.4, 0.6, 2.0, 2.4, 'metal');
      // Hof
      car(b, 25, -7, 'x', 'van'); car(b, 9, 29, 'x', 'car2'); b.prop('container', 42, 0, 11, 2.4, 2.6, 6.0, 'cont2'); b.prop('container', -8, 0, 11, 2.4, 2.6, 6.0, 'cont3');
      crate(b, 40, 4, 1.4, 1.4); crate(b, 38.6, 4, 1.4, 1.4); crate(b, -6, 22, 1.4, 1.4); crate(b, 6, -6, 1.4, 1.4); crate(b, 28, -6, 1.4, 1.4); crate(b, 28, 28, 1.4, 1.4);
      hedge(b, 36, 26, 46, 26.8); hedge(b, -10, 26, -2, 26.8); b.prop('tree', 40, 0, 26, 0.6, 5.0, 0.6, 'tree'); b.prop('tree', -6, 0, -4, 0.6, 5.5, 0.6, 'tree');
      // ---- Spawns / Ziele / Kameras
      b.attackerSpawn(42, 17, PI / 2); b.attackerSpawn(17, 30, 0); b.attackerSpawn(-9, 5, -PI / 2); b.attackerSpawn(17, -8, PI); b.attackerSpawn(-9, 18, -PI / 3);
      b.site('SERVERKERN', 17, 0, 11, [[16, 0, 11], [18, 0, 11], [16.8, 0, 9.2], [17.2, 0, 12.7], [17, 0, 16.5]]);
      b.site('KRYO-LABOR', 5.2, 0, 11, [[5, 0, 9.5], [11, 0, 9.5], [5, 0, 13], [11, 0, 5], [8, 0, 17.5]]);
      b.site('KONTROLLHALLE', 17, FH, 5.5, [[15, FH, 7], [19, FH, 7], [15, FH, 17], [19, FH, 17], [17, FH, 13]]);
      b.camera(17, 2.7, -0.3, 0, -0.2, 'NORD'); b.camera(17, 2.7, Z + 0.3, PI, -0.2, 'SÜD'); b.camera(X + 0.3, 2.7, 11, -PI / 2, -0.2, 'OST'); b.camera(-0.3, 2.7, 11, PI / 2, -0.2, 'WEST');
    },
  },
};
export const MAP_IDS = Object.keys(MAPS);
// Raumlisten für Kartenprüfung (werden beim Aufbau der Welt gefüllt)
export const ROOMS = { campus: CAMPUS_ROOMS };
