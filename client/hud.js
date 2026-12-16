// STRYKE – HUD, Scoreboard, Taktikkarte
import { OPERATORS, WEAPONS, GADGETS, TEAM_NAMES, RULES } from '../shared/data.js';

const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
export const fmtTime = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

export class HUD {
  constructor(root) {
    this.root = root; this.last = {};
    const h = this.h = el('div'); h.id = 'hud'; h.classList.add('hidden'); root.appendChild(h);
    this.cv = el('canvas'); this.cv.id = 'hudc'; h.appendChild(this.cv); this.ctx = this.cv.getContext('2d');
    h.insertAdjacentHTML('beforeend', `
      <div class="vig" id="vig"></div>
      <div class="top-center"><div class="scorebar"><div class="sc a" id="scA">0</div><div class="tm" id="tm">0:00</div><div class="sc b" id="scB">0</div></div>
        <div class="phase" id="phase"></div><div class="cap hidden" id="capw"><i id="capb"></i></div><div class="cap-lbl hidden" id="capl"></div></div>
      <div class="roster" id="roster"></div>
      <div class="killfeed" id="kf"></div>
      <div class="bl"><div class="opname" id="opn"></div><div class="hpbar"><i id="hpi" style="width:100%"></i><span id="hpt">100</span></div><div class="gads" id="gads"></div></div>
      <div class="br"><div class="ammo"><span id="am">30</span><small id="ar">/ 120</small></div><div class="wname" id="wn"></div><div class="reloadbar hidden" id="rlw"><i id="rli"></i></div></div>
      <div id="xhair"><i id="xl"></i><i id="xr"></i><i id="xt"></i><i id="xb"></i></div><div id="hitm"></div>
      <div class="dmgring" id="dmg" style="position:absolute"></div>
      <div class="prompt hidden" id="prompt"></div>
      <div class="prog hidden" id="prog"><i id="progi"></i></div>
      <div class="warm hidden" id="warm"><small>RUNDE STARTET IN</small><b id="warmn">15</b><small>GEBÄUDE GESPERRT</small></div>
      <div class="banner hidden" id="banner"></div>
      <div class="chatbox" id="chatbox"></div>
      <div class="devov hidden" id="devov"></div><div class="jam hidden" id="jam"></div>
      <div class="devhud hidden" id="devhud"></div><div class="rec hidden" id="rec">● REC</div>
      <div class="spec hidden" id="spec"></div>
      <div id="flashov"></div>
      <div class="sb hidden" id="sb"></div>
      <div class="mapov hidden" id="mapov"><h4 id="maph">TAKTIKKARTE</h4><canvas id="mapcv"></canvas></div>
      <div class="hint" id="hint"></div>`);
    this.q = id => h.querySelector('#' + id);
    ['scA', 'scB', 'tm', 'phase', 'warm', 'warmn', 'capw', 'capb', 'capl', 'roster', 'kf', 'opn', 'hpi', 'hpt', 'gads', 'am', 'ar', 'wn', 'rlw', 'rli', 'xl', 'xr', 'xt', 'xb', 'hitm', 'dmg', 'prompt', 'prog', 'progi', 'banner', 'chatbox', 'devov', 'jam', 'devhud', 'rec', 'spec', 'flashov', 'sb', 'mapov', 'mapcv', 'vig', 'hint', 'maph'].forEach(i => this[i] = this.q(i));
    this.chatIn = el('input'); this.chatIn.id = 'chatin'; this.chatIn.className = 'hidden'; this.chatIn.maxLength = 120; this.chatIn.placeholder = 'Nachricht an Team …'; h.appendChild(this.chatIn);
    this.hitT = 0; this.arcs = [];
    addEventListener('resize', () => this.resize()); this.resize();
  }
  show(v) { this.h.classList.toggle('hidden', !v); }
  resize() { this.cv.width = innerWidth; this.cv.height = innerHeight; }
  set(elm, key, val, html) { if (this.last[key] !== val) { this.last[key] = val; if (html) elm.innerHTML = val; else elm.textContent = val; } }
  cls(elm, key, cond, c = 'hidden') { if (this.last[key] !== cond) { this.last[key] = cond; elm.classList.toggle(c, cond); } }

  say(text, sub, ms = 2600, color) { const e = this.q('banner'); e.innerHTML = text + (sub ? `<small>${sub}</small>` : ''); e.style.color = color || '#fff'; e.classList.remove('hidden'); clearTimeout(this._bt); this._bt = setTimeout(() => e.classList.add('hidden'), ms); }
  hit(head, kill) { const e = this.hitm; e.className = 'on' + (kill ? ' kill' : head ? ' head' : ''); clearTimeout(this._ht); this._ht = setTimeout(() => { e.className = ''; }, 90); }
  damage(ang) {
    const a = document.createElement('div'); a.className = 'dmgarc'; a.style.transform = `rotate(${ang}rad)`; this.dmg.appendChild(a); setTimeout(() => { a.style.opacity = 0; }, 400); setTimeout(() => a.remove(), 1100);
    this.vig.style.background = 'radial-gradient(ellipse at center, transparent 45%, rgba(170,0,0,.5) 100%)'; setTimeout(() => this.vig.style.background = '', 180);
  }
  flashScreen(i) { this.flashov.style.transition = 'none'; this.flashov.style.opacity = Math.min(1, i); }
  killfeed(html, cls) { const d = el('div', cls, html); this.kf.prepend(d); while (this.kf.children.length > 6) this.kf.lastChild.remove(); setTimeout(() => d.remove(), 7000); }
  chat(from, text, team) { const d = el('div', '', `<b>${team ? '[TEAM] ' : ''}${esc(from)}:</b> ${esc(text)}`); this.chatbox.appendChild(d); while (this.chatbox.children.length > 6) this.chatbox.firstChild.remove(); setTimeout(() => d.remove(), 12000); }

  // f: Rahmen-Daten von Game
  update(f) {
    this.set(this.scA, 'sa', f.scoreL); this.set(this.scB, 'sb2', f.scoreR); this.scA.style.color = f.colL; this.scB.style.color = f.colR;
    this.set(this.tm, 'tm', fmtTime(f.tl)); this.set(this.phase, 'ph', f.phaseLabel);
    // Countdown der Vorbereitungsphase: Wert kommt aus dem Server-Snapshot (alle Spieler synchron)
    const warm = f.phase === 'warm'; this.cls(this.warm, 'warm', !warm);
    if (warm) { const n = Math.max(0, Math.ceil(f.tl - 0.001)); this.set(this.warmn, 'warmn', String(n)); this.warm.classList.toggle('low', n <= 3); }
    const showCap = f.phase === 'action'; this.cls(this.capw, 'capw', !showCap); this.cls(this.capl, 'capl', !showCap);
    if (showCap) { this.capb.style.width = Math.round(f.cap * 100) + '%'; this.capb.style.background = f.capState === 2 ? '#ffb020' : '#38a8ff'; this.set(this.capl, 'capl', f.capState === 1 ? 'OBJEKT WIRD GESICHERT' : f.capState === 2 ? 'UMKÄMPFT' : 'ZIEL: ' + f.siteName); }
    // Team-Liste
    const rkey = f.roster.map(r => r.id + r.hp + r.alive).join('|');
    if (this.last.rk !== rkey) { this.last.rk = rkey; this.roster.innerHTML = f.roster.map(r => `<div class="rrow ${r.alive ? '' : 'dead'}"><span class="nm">${esc(r.name)}</span><span class="opn">${r.op ? OPERATORS[r.op].name : ''}</span><span class="bar"><i style="width:${r.alive ? Math.round(100 * r.hp / r.mhp) : 0}%"></i></span></div>`).join(''); }
    if (f.me) {
      const op = OPERATORS[f.op]; this.set(this.opn, 'opn', op ? op.name : ''); if (op) this.opn.style.color = op.color;
      this.hpi.style.width = Math.max(0, 100 * f.me.hp / f.me.mhp) + '%'; this.hpi.style.background = f.me.hp < 0.35 * f.me.mhp ? 'linear-gradient(90deg,#b52a2a,#ff5d5d)' : ''; this.set(this.hpt, 'hpt', f.me.hp);
      const w = WEAPONS[f.weapon];
      this.set(this.am, 'am', f.me.ammo); this.set(this.ar, 'ar', '/ ' + f.me.res); this.set(this.wn, 'wn', w ? w.name : ''); this.am.style.color = f.me.ammo <= (w ? w.mag * 0.25 : 5) ? '#ff6b5a' : '';
      this.cls(this.rlw, 'rlw', !(f.reload > 0)); if (f.reload > 0) this.rli.style.width = Math.round(f.reload * 100) + '%';
      const gk = (g, key) => g ? `<div class="gad ${g[1] <= 0 && g[0] !== 'charge' ? 'off' : ''}"><kbd>${key}</kbd>${GADGETS[g[0]].icon} <span>${GADGETS[g[0]].name}</span> <b>${g[1]}</b></div>` : '';
      let gh = gk(f.me.g1, f.keys.g1) + gk(f.me.g2, f.keys.g2);
      if (f.side === 1) gh += `<div class="gad"><kbd>${f.keys.build}</kbd>▣ <span>Verstärken</span> <b>${f.me.rf}</b></div><div class="gad"><kbd>${f.keys.build}</kbd>▤ <span>Barrikade</span> <b>${f.me.br}</b></div>`;
      else if (f.me.dr) gh += `<div class="gad ${f.me.dr.al ? '' : 'off'}"><kbd>${f.keys.device}</kbd>✈ <span>Drohne</span> <b>${f.me.dr.al ? Math.round(f.me.dr.hp) + '%' : '✖'}</b></div>`;
      else gh += '';
      if (f.side === 1) gh += `<div class="gad"><kbd>${f.keys.device}</kbd>◉ <span>Kameras</span></div>`;
      this.set(this.gads, 'gads', gh, true);
    }
    // Fadenkreuz
    const g = f.gap; const s = 8; this.xl.style.cssText = `left:${-g - s}px;top:-1px;width:${s}px;height:2px`; this.xr.style.cssText = `left:${g}px;top:-1px;width:${s}px;height:2px`; this.xt.style.cssText = `top:${-g - s}px;left:-1px;height:${s}px;width:2px`; this.xb.style.cssText = `top:${g}px;left:-1px;height:${s}px;width:2px`;
    this.cls(this.q('xhair'), 'xh', !f.showCross);
    this.set(this.prompt, 'pr', f.prompt || ''); this.cls(this.prompt, 'prc', !f.prompt);
    this.cls(this.prog, 'pg', !(f.build > 0)); if (f.build > 0) this.progi.style.width = Math.round(f.build * 100) + '%';
    // Gerätemodus
    this.cls(this.devov, 'dv', !f.device); this.cls(this.devhud, 'dh', !f.device); this.cls(this.rec, 'rc', !f.device); this.cls(this.jam, 'jm', !f.jam);
    if (f.device) this.set(this.devhud, 'dht', f.deviceLabel, true);
    this.cls(this.spec, 'sp', !f.spec); if (f.spec) this.set(this.spec, 'spt', f.spec, true);
    if (f.flash > 0) { this.flashov.style.transition = 'none'; this.flashov.style.opacity = Math.min(1, f.flash * 1.5); } else if (this.flashov.style.opacity !== '0') { this.flashov.style.transition = 'opacity .3s'; this.flashov.style.opacity = 0; }
    this.set(this.hint, 'hint', f.hint || '');
  }

  scoreboard(rows, me, score, f) {
    const mk = t => rows.filter(r => r.team === t).sort((a, b) => b.pts - a.pts).map(r => `<tr class="${r.id === me ? 'me' : ''} ${r.alive ? '' : 'dead'}"><td>${esc(r.name)}${r.bot ? ' <small style="color:var(--mut)">BOT</small>' : ''}</td><td>${r.op ? OPERATORS[r.op].name : '–'}</td><td>${r.k}</td><td>${r.d}</td><td>${r.pts}</td></tr>`).join('');
    const head = '<tr><th>SPIELER</th><th>OPERATOR</th><th>K</th><th>T</th><th>PUNKTE</th></tr>';
    this.sb.innerHTML = `<h3>RUNDE ${f.round} · ${f.mapName}</h3><table><tr><td colspan=5 class="tA">▌ ${f.teamNames[0]} — ${score[0]}</td></tr>${head}${mk(0)}<tr><td colspan=5 class="tB">▌ ${f.teamNames[1]} — ${score[1]}</td></tr>${head}${mk(1)}</table>`;
  }

  // ----- Taktikkarte
  drawMap(game) {
    const W = game.world; if (!W) return; const bd = W.meta.bounds, S = 6.2;
    const cw = Math.round((bd.x1 - bd.x0) * S), ch = Math.round((bd.z1 - bd.z0) * S); const cv = this.mapcv; const gap = 16;
    if (cv.width !== cw * 2 + gap) { cv.width = cw * 2 + gap; cv.height = ch; }
    const c = cv.getContext('2d'); c.fillStyle = '#0b1218'; c.fillRect(0, 0, cv.width, cv.height);
    const meY = game.pred ? game.pred.y : 0; const curFl = meY > 2 ? 1 : 0;
    for (let fl = 0; fl < 2; fl++) {
      const ox = fl * (cw + gap); c.save(); c.translate(ox, 0); c.beginPath(); c.rect(0, 0, cw, ch); c.clip();
      c.fillStyle = fl === curFl ? '#101a22' : '#0d1419'; c.fillRect(0, 0, cw, ch);
      const my = fl * 3.2 + 1.2; const X = x => (x - bd.x0) * S, Z = z => (z - bd.z0) * S;
      for (const b of W.boxes) {
        if (b.mat === 'invis' || b.mat === 'roof' || !b.solid && b.k !== 'door' && b.k !== 'glass') continue; if (b.k === 'static' && b.slab) continue;
        if (!(b.y0 <= my && b.y1 >= my)) continue;
        c.fillStyle = b.k === 'panel' ? (W.units[b.unit].rf ? '#c8d0d8' : '#8d9aa6') : b.k === 'glass' ? '#4fc3ff' : b.k === 'door' ? '#b98b4e' : b.k === 'prop' ? '#3b4650' : '#e6edf3';
        c.fillRect(X(b.x0), Z(b.z0), Math.max(1.4, (b.x1 - b.x0) * S), Math.max(1.4, (b.z1 - b.z0) * S));
      }
      for (const [, b] of W.dyn) if (b.k === 'barr' && b.y0 <= my && b.y1 >= my) { c.fillStyle = '#ffb020'; c.fillRect(X(b.x0), Z(b.z0), Math.max(2, (b.x1 - b.x0) * S), Math.max(2, (b.z1 - b.z0) * S)); }
      for (const o of W.openings) if (o.fl === fl && o.t !== 'arch' && o.t !== 'door' && false) { }
      // Ziel
      const st = game.site; if (st && Math.abs(st.y - fl * 3.2) < 1) { c.strokeStyle = '#ffb020'; c.lineWidth = 2; c.beginPath(); c.arc(X(st.x), Z(st.z), st.r * S, 0, 7); c.stroke(); c.fillStyle = 'rgba(255,176,32,.2)'; c.fill(); }
      // Einheiten
      const dot = (x, y, z, col, r = 4, tri) => { if ((fl === 0) !== (y < 2)) return; c.fillStyle = col; c.beginPath(); c.arc(X(x), Z(z), r, 0, 7); c.fill(); };
      for (const m of game.mapMarkers()) {
        if ((fl === 0) !== (m.y < 2)) continue;
        c.fillStyle = m.col; c.strokeStyle = '#000'; c.lineWidth = 1;
        if (m.kind === 'me') { c.save(); c.translate(X(m.x), Z(m.z)); c.rotate(-m.yaw + Math.PI); c.beginPath(); c.moveTo(0, -8); c.lineTo(6, 6); c.lineTo(0, 3); c.lineTo(-6, 6); c.closePath(); c.fill(); c.stroke(); c.restore(); }
        else if (m.kind === 'ping') { c.beginPath(); c.moveTo(X(m.x), Z(m.z) - 9); c.lineTo(X(m.x) + 7, Z(m.z)); c.lineTo(X(m.x), Z(m.z) + 9); c.lineTo(X(m.x) - 7, Z(m.z)); c.closePath(); c.fill(); c.stroke(); }
        else if (m.kind === 'cam') { c.fillRect(X(m.x) - 3, Z(m.z) - 3, 6, 6); }
        else { c.beginPath(); c.arc(X(m.x), Z(m.z), m.kind === 'drone' ? 4 : 5, 0, 7); c.fill(); c.stroke(); }
      }
      c.fillStyle = '#8b98a8'; c.font = '700 13px Bahnschrift, Arial'; c.fillText(fl === 0 ? 'ERDGESCHOSS' : 'OBERGESCHOSS', 10, 20);
      c.restore();
    }
  }
}
export function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
export { el };
