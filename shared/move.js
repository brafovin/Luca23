// Gemeinsame Bewegungsphysik (Server autoritativ, Client Prediction)
import { PLAYER, clamp } from './data.js';

export function newMoveState(x = 0, y = 0, z = 0) {
  return { x, y, z, vx: 0, vy: 0, vz: 0, ground: true, crouch: false, h: PLAYER.height, slow: 1 };
}

function collides(world, s, hw, h) {
  return world.queryAABB(s.x - hw, s.y + 0.001, s.z - hw, s.x + hw, s.y + h, s.z + hw, () => true);
}

// cmd: {f, r, yaw, jump, crouch, sprint, ads, dt}
export function stepPlayer(world, s, cmd, speedMul = 1) {
  const dt = clamp(cmd.dt, 0.001, 0.05), hw = PLAYER.hw;
  // Hocke (nur aufstehen wenn Platz)
  const wantCrouch = !!cmd.crouch;
  if (wantCrouch !== s.crouch) {
    if (wantCrouch) { s.crouch = true; s.h = PLAYER.crouchH; }
    else if (!collides(world, s, hw, PLAYER.height)) { s.crouch = false; s.h = PLAYER.height; }
  }
  const sin = Math.sin(cmd.yaw), cos = Math.cos(cmd.yaw);
  let f = clamp(cmd.f || 0, -1, 1), r = clamp(cmd.r || 0, -1, 1);
  const len = Math.hypot(f, r); if (len > 1) { f /= len; r /= len; }
  let sp = PLAYER.walk;
  if (s.crouch) sp = PLAYER.crouch; else if (cmd.sprint && f > 0.1 && !cmd.ads) sp = PLAYER.sprint; else if (cmd.ads) sp = PLAYER.walk * PLAYER.ads * 1.5;
  sp *= speedMul * (s.slow || 1);
  if (f < 0) sp *= 0.8;
  // Forward = (-sin, -cos) bei yaw (three.js: -Z)
  const wx = (-sin * f + cos * r) * sp, wz = (-cos * f - sin * r) * sp;
  const acc = s.ground ? 38 : 6;
  const dvx = wx - s.vx, dvz = wz - s.vz, dl = Math.hypot(dvx, dvz);
  if (dl > 1e-6) { const a = Math.min(dl, acc * dt); s.vx += dvx / dl * a; s.vz += dvz / dl * a; }
  if (cmd.jump && s.ground && !s.crouch) { s.vy = PLAYER.jump; s.ground = false; }
  s.vy -= PLAYER.gravity * dt; if (s.vy < -30) s.vy = -30;
  moveAxis(world, s, 'x', s.vx * dt, hw);
  moveAxis(world, s, 'z', s.vz * dt, hw);
  // vertikal
  s.y += s.vy * dt; s.ground = false;
  const b = collides(world, s, hw, s.h);
  if (b) {
    if (s.vy <= 0) { s.y = b.y1 + 0.001; s.ground = true; } else { s.y = b.y0 - s.h - 0.001; }
    s.vy = 0;
    // evtl. mehrfach (Stufen)
    let g = 0; while (g++ < 3 && collides(world, s, hw, s.h)) s.y += 0.02;
  } else if (s.vy < 0 && s.y <= 0.0005) { /* Boden y=0 wird über Boxen erfasst */ }
  if (s.y < 0) { s.y = 0; s.vy = 0; s.ground = true; }
  // Bodenhaftung
  if (!s.ground && s.vy <= 0 && s.y < 0.05) { s.y = 0; s.ground = true; s.vy = 0; }
  return s;
}

function moveAxis(world, s, ax, d, hw) {
  if (Math.abs(d) < 1e-7) return;
  const old = s[ax]; s[ax] += d;
  let b = collides(world, s, hw, s.h);
  if (!b) {
    // Rampe/Stufe nach unten festkleben
    if (s.ground) { /* Gravitation erledigt das */ }
    return;
  }
  // Stufe hinaufsteigen
  if (s.ground || s.vy <= 0) {
    const oy = s.y;
    for (const lift of [0.2, 0.34, PLAYER.step]) {
      s.y = oy + lift;
      if (!collides(world, s, hw, s.h)) { return; }
    }
    s.y = oy;
  }
  // Rückzug bis zur Kontaktkante
  s[ax] = old;
  let lo = 0, hi = Math.abs(d); const sg = Math.sign(d);
  for (let i = 0; i < 6; i++) {
    const mid = (lo + hi) / 2; s[ax] = old + sg * mid;
    if (collides(world, s, hw, s.h)) hi = mid; else lo = mid;
  }
  s[ax] = old + sg * lo;
  s['v' + ax] = 0;
}

// Drohne / kleine Kugel-Körper (frei fliegend)
export function stepFly(world, s, vx, vy, vz, dt, half = 0.18) {
  for (const ax of ['x', 'y', 'z']) {
    const d = (ax === 'x' ? vx : ax === 'y' ? vy : vz) * dt; if (!d) continue;
    const old = s[ax]; s[ax] += d;
    if (world.queryAABB(s.x - half, s.y - half, s.z - half, s.x + half, s.y + half, s.z + half, () => true)) s[ax] = old;
  }
  if (s.y < half) s.y = half;
}

// ---------------------------------------------------------------- Drohne
// Gemeinsame Flugphysik für Server (autoritativ) und Client (Vorhersage), damit die Steuerung ohne Verzögerung läuft.
export const DRONE = { speed: 4.6, climb: 3, accel: 8, half: 0.2 };

// Freie Startposition für eine Drohne suchen (nie in Möbeln/Wänden starten).
export function findDroneSpot(world, x, y, z, half = DRONE.half) {
  const free = (px, py, pz) => !world.queryAABB(px - half, py - half, pz - half, px + half, py + half, pz + half, () => true);
  for (const dy of [1.0, 1.4, 0.6, 1.8]) for (let r = 0; r <= 2.4; r += 0.4) {
    const n = r === 0 ? 1 : Math.ceil(r * 8);
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (free(px, y + dy, pz)) return { x: px, y: y + dy, z: pz }; }
  }
  return { x, y: y + 1.0, z };
}

// d: {x,y,z,vx,vy,vz}; c: {yaw,f,r,b}; frozen: gestört/deaktiviert (keine Bewegung)
export function stepDrone(world, d, c, dt, frozen) {
  if (frozen) return;
  const sin = Math.sin(c.yaw), cos = Math.cos(c.yaw);
  const f = Math.max(-1, Math.min(1, c.f || 0)), r = Math.max(-1, Math.min(1, c.r || 0)), b = c.b | 0;
  const tx = (-sin * f + cos * r) * DRONE.speed, tz = (-cos * f - sin * r) * DRONE.speed, ty = ((b & 1) ? DRONE.climb : 0) - ((b & 2) ? DRONE.climb : 0);
  const k = Math.min(1, dt * DRONE.accel);
  d.vx += (tx - d.vx) * k; d.vy += (ty - d.vy) * k; d.vz += (tz - d.vz) * k;
  stepFly(world, d, d.vx, d.vy, d.vz, dt, DRONE.half);
}
