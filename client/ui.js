// STRYKE – Menüs, Lobby, Operator-Auswahl, Pause, Einstellungen
import { OPERATORS, WEAPONS, GADGETS, opsOfTeam, TEAM_NAMES } from '../shared/data.js';
import { el, esc } from './hud.js';
import { ACTIONS, DEFAULTS, RESERVED, KEY_RE, resolveKeys, keyLabel } from '../shared/settings.js';

export class UI {
  constructor(root, cb) {
    this.root = root; this.cb = cb; this.screens = {};
    this.selMap = localStorage.getItem('fp_map') || 'campus';
  }
  clear() { for (const k in this.screens) { this.screens[k].remove(); } this.screens = {}; }
  remove(name) { if (this.screens[name]) { this.screens[name].remove(); delete this.screens[name]; } }
  put(name, node) { this.remove(name); this.root.appendChild(node); this.screens[name] = node; return node; }
  lock() { const c = document.getElementById('gl'); try { const r = c.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) {} }   // ohne frische Benutzeraktion lehnt der Browser ab: kein Fehler, das Pausenmenü fängt das ab

  menu(settings, maps, err) {
    const n = el('div', 'screen');
    n.innerHTML = `<div class="menu">
      <div><div class="logo">STRYKE<small>TAKTISCHER 5 GEGEN 5 SHOOTER</small></div>
        <p class="tag">Zwei Teams, ein Gebäude. Angreifer schicken Drohnen, brechen Wände auf und sichern das Objekt – Verteidiger verstärken, verbarrikadieren und stellen Fallen. Jede Wand ist eine Entscheidung. Jeder Operator hat eigene Waffen und Gadgets.</p>
        <div class="keys" style="margin-top:26px">
          <b>WASD</b><span>Bewegen · Shift Sprint · Strg Ducken</span><b>Maus</b><span>Zielen · Rechtsklick ADS</span>
          <b>G / T</b><span>Gadget 1 / 2</span><b>Z</b><span>Drohne / Kameras</span>
          <b>B</b><span>Verstärken / Barrikade (halten)</span><b>F</b><span>Tür öffnen · Barrikade lösen</span>
          <b>V</b><span>Nahkampf (bricht Barrikaden)</span><b>X</b><span>Ping (Team)</span>
          <b>Q / E</b><span>Lehnen · Kamera wechseln</span><b>M</b><span>Taktikkarte</span>
          <b>R</b><span>Nachladen · 1/2 Waffen</span><b>TAB</b><span>Punktetafel · Enter Chat</span></div></div>
      <div class="card col">
        <h3>Spieler</h3><input id="nm" maxlength="16" placeholder="Name" value="${esc(settings.name || '')}">
        <div class="sep"></div><h3>Karte</h3>
        <div class="maps">${maps.map(m => `<div class="mapcard ${m.id === this.selMap ? 'sel' : ''}" data-m="${m.id}"><b>${esc(m.name)}</b><span>${esc(m.desc)}</span></div>`).join('')}</div>
        <div class="sep"></div>
        <button class="primary" id="solo">▶ Solo gegen Bots</button>
        <div class="row"><button id="quick">Schnellsuche</button><button id="create">Raum erstellen</button></div>
        <div class="row"><input id="code" maxlength="4" placeholder="CODE"><button id="join">Beitreten</button></div>
        <button id="set">Einstellungen</button><div class="err" id="err">${esc(err || '')}</div>
      </div></div>`;
    this.put('menu', n);
    n.querySelectorAll('.mapcard').forEach(c => c.onclick = () => { this.selMap = c.dataset.m; localStorage.setItem('fp_map', this.selMap); n.querySelectorAll('.mapcard').forEach(x => x.classList.toggle('sel', x === c)); });
    const nm = () => { const v = n.querySelector('#nm').value.trim() || 'Spieler' + Math.floor(Math.random() * 99); settings.name = v; this.cb.save(); return v; };
    n.querySelector('#solo').onclick = () => this.cb.net('solo', { name: nm(), map: this.selMap });
    n.querySelector('#quick').onclick = () => this.cb.net('quick', { name: nm() });
    n.querySelector('#create').onclick = () => this.cb.net('create', { name: nm(), map: this.selMap });
    n.querySelector('#join').onclick = () => this.cb.net('join', { name: nm(), code: n.querySelector('#code').value.trim().toUpperCase() });
    n.querySelector('#set').onclick = () => this.settingsPanel(settings, true);
  }

  lobby(room, me, onTeam, onMap, onStart, onLeave, chat, x = {}) {
    const isHost = room.host === me; const mm = room.kind === 'mm';
    const mk = t => { const pl = room.players.filter(p => p.team === t); let h = pl.map(p => `<div class="slot ${p.id === me ? 'me' : ''}"><span>${esc(p.name)}${p.id === room.host ? ' ★' : ''}</span><em>${p.id === me ? 'DU' : (isHost && !p.bot ? `<button class="mini" data-host="${p.id}" title="Leitung übergeben">★</button><button class="mini" data-kick="${p.id}" title="Aus der Gruppe entfernen">✕</button>` : '')}</em></div>`).join(''); for (let i = pl.length; i < 5; i++) h += '<div class="slot empty"><span>Bot (füllt auf)</span></div>'; return h; };
    const sub = mm ? (room.mmT >= 0 ? `Matchmaking: Das Match startet in <b>${room.mmT}</b> s – fehlende Plätze füllen Bots auf.` : 'Matchmaking: Warte auf Mitspieler …') : 'Gib den Code weiter, damit Freunde beitreten. Fehlende Plätze füllen Bots auf.';
    let n = this.screens.lobby; const fresh = !n;
    if (fresh) n = el('div', 'screen'), this.put('lobby', n);
    const chatHTML = n.querySelector('.chat') ? n.querySelector('.chat').innerHTML : '';
    n.innerHTML = `<div class="card lobby"><h2>${mm ? 'MATCHMAKING' : 'GRUPPE'} <span class="code">${room.code}</span> <button class="mini" id="copy" title="Gruppen-Code kopieren">Code kopieren</button></h2><div id="lsub" style="color:var(--mut);font-size:13px;letter-spacing:.15em">${sub}</div>
      <div class="teams"><div class="team a"><h4>TEAM A <span style="color:var(--mut)">(startet als ANGREIFER)</span></h4>${mk(0)}<button data-t="0" style="margin-top:8px">Beitreten</button></div>
      <div class="team b"><h4>TEAM B <span style="color:var(--mut)">(startet als VERTEIDIGER)</span></h4>${mk(1)}<button data-t="1" style="margin-top:8px">Beitreten</button></div></div>
      <h3 style="color:var(--mut);font-size:12px;letter-spacing:.3em;margin-bottom:8px">KARTE ${isHost ? '' : '(Host wählt)'}</h3>
      <div class="maps" style="margin-bottom:14px">${room.maps.map(m => `<div class="mapcard ${m.id === room.map ? 'sel' : ''}" data-m="${m.id}" style="${isHost ? '' : 'pointer-events:none'}"><b>${esc(m.name)}</b></div>`).join('')}</div>
      <div class="chat" id="lchat">${chatHTML}</div><div class="row" style="margin-bottom:12px"><input id="lci" placeholder="Nachricht …" maxlength="120"></div>
      <div class="row"><button id="leave">Verlassen</button><button class="primary" id="start" ${isHost ? '' : 'disabled'}>${isHost ? (mm ? '▶ Jetzt starten' : '▶ Match starten') : 'Warte auf Leiter …'}</button></div></div>`;
    n.querySelectorAll('[data-t]').forEach(b => b.onclick = () => onTeam(+b.dataset.t));
    n.querySelectorAll('[data-m]').forEach(b => b.onclick = () => onMap(b.dataset.m));
    n.querySelector('#start').onclick = onStart; n.querySelector('#leave').onclick = onLeave;
    n.querySelectorAll('[data-kick]').forEach(b => b.onclick = () => x.kick && x.kick(+b.dataset.kick));
    n.querySelectorAll('[data-host]').forEach(b => b.onclick = () => x.host && x.host(+b.dataset.host));
    const cp = n.querySelector('#copy'); if (cp) cp.onclick = () => { const done = () => { cp.textContent = 'Kopiert ✓'; setTimeout(() => { cp.textContent = 'Code kopieren'; }, 1400); }; try { navigator.clipboard.writeText(room.code).then(done, done); } catch { done(); } };
    const ci = n.querySelector('#lci'); ci.onkeydown = e => { e.stopPropagation(); if (e.code === 'Enter' && ci.value.trim()) { chat(ci.value.trim()); ci.value = ''; } };
  }
  lobbySub(room) { const e = this.screens.lobby && this.screens.lobby.querySelector('#lsub'); if (e && !this._note) e.innerHTML = room.kind === 'mm' ? (room.mmT >= 0 ? `Matchmaking: Das Match startet in <b>${room.mmT}</b> s – fehlende Plätze füllen Bots auf.` : 'Matchmaking: Warte auf Mitspieler …') : 'Gib den Code weiter, damit Freunde beitreten. Fehlende Plätze füllen Bots auf.'; }
  lobbyNote(msg) { const e = this.screens.lobby && this.screens.lobby.querySelector('#lsub'); if (!e) return; this._note = true; e.innerHTML = `<span style="color:#ff6b5a">${esc(msg)}</span>`; setTimeout(() => { this._note = false; }, 4000); }
  lobbyChat(from, text) { const c = this.screens.lobby && this.screens.lobby.querySelector('#lchat'); if (c) { c.insertAdjacentHTML('beforeend', `<div><b>${esc(from)}:</b> ${esc(text)}</div>`); c.scrollTop = 1e6; } }

  // Operator-Auswahl
  pick(game, roster, side, onPick, onReady, info) {
    let n = this.screens.pick; if (!n) { n = el('div', 'pick'); this.put('pick', n); }
    const mine = game.picks.get(game.me.id);
    const taken = new Map(); for (const [id, p] of game.picks) if (p.side === side && p.op && id !== game.me.id) taken.set(p.op, id);
    const stars = k => '★'.repeat(k) + '☆'.repeat(3 - k);
    const ops = opsOfTeam(side).map(id => OPERATORS[id]);
    n.innerHTML = `<div class="pick-head"><div><h2 style="color:${side === 0 ? 'var(--atk)' : 'var(--def)'}">${side === 0 ? 'ANGRIFF' : 'VERTEIDIGUNG'} · OPERATOR WÄHLEN</h2><div class="sub">RUNDE ${info.round} · ${esc(info.map)} · ZIEL: <span style="color:var(--acc)">${esc(info.site)}</span></div></div><div class="pick-time" id="ptime">0</div></div>
      <div class="ops">${ops.map(o => {
        const by = taken.get(o.id); const p = WEAPONS[o.primary], s = WEAPONS[o.secondary];
        return `<div class="op ${mine && mine.op === o.id ? 'sel' : ''} ${by ? 'taken' : ''}" data-o="${o.id}" style="--c:${o.color}"><div class="portrait">${o.name.slice(0, 2)}</div><h5>${o.name}</h5><div class="role">${o.role}</div>${by ? `<div class="who">${esc((roster.get(by) || {}).name || '')}</div>` : ''}
          <p>${o.bio}</p><div class="stat"><span>PANZERUNG</span><i>${stars(o.armor)}</i></div><div class="stat"><span>TEMPO</span><i>${stars(4 - o.armor)}</i></div>
          <div class="gear"><b style="color:var(--acc)">${GADGETS[o.g1[0]].icon} ${GADGETS[o.g1[0]].name} ×${o.g1[1]}</b><br><span style="color:var(--mut);font-size:11px">${GADGETS[o.g1[0]].desc}</span><br>${GADGETS[o.g2[0]].icon} ${GADGETS[o.g2[0]].name} ×${o.g2[1]}${o.rf ? `<br>▣ Verstärkungen ×${o.rf}` : ''}<br>▸ ${p.name} · ${s.name}</div></div>`;
      }).join('')}</div>
      <div class="pick-foot"><div class="brief">${side === 0 ? 'Schicke <b>Drohnen</b> (Z) voraus, markiere Verteidiger und brich dann koordiniert ein. Sichere das Objekt, indem du ' + RULES_CAP + ' s im Zielbereich bleibst.' : 'Nutze die Vorbereitung: <b>verstärke Wände</b> (B), <b>barrikadiere</b> Fenster und platziere Gadgets. Halte das Objekt bis zum Ablauf der Zeit.'}</div><button class="primary" id="ready">${mine && mine.op ? 'Bereit' : 'Operator wählen'}</button></div>`;
    n.querySelectorAll('.op').forEach(c => c.onclick = () => { if (!c.classList.contains('taken')) onPick(c.dataset.o); });
    n.querySelector('#ready').onclick = () => { if (mine && mine.op) onReady(); };
  }
  pickTime(t) { const e = this.screens.pick && this.screens.pick.querySelector('#ptime'); if (e) e.textContent = Math.max(0, Math.ceil(t)); }

  pause(onResume, onSettings, onLeave, title = 'PAUSE') {
    const n = el('div', 'pause'); n.innerHTML = `<div class="card col"><h3>${title}</h3><button class="primary" id="res">Fortsetzen</button><button id="set">Einstellungen</button><button id="lv">Match verlassen</button></div>`;
    this.put('pause', n); n.querySelector('#res').onclick = () => { this.remove('pause'); onResume(); }; n.querySelector('#set').onclick = onSettings; n.querySelector('#lv').onclick = () => { this.remove('pause'); onLeave(); };
  }

  // Einstellungen mit Tabs. Jede Änderung wirkt sofort (cb.apply) und wird gespeichert (cb.save → Browser + Konto auf dem Server).
  settingsPanel(s, fromMenu) {
    this.remove('settings'); if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();   // Maus freigeben, sonst gehen Klicks an das Spielfeld
    const n = el('div', 'pause'); n.style.zIndex = 20; this.screens.settings = n;
    let tab = this._setTab || 'keys', listening = null, note = '', confirmReset = false;
    const TABS = [['keys', 'Steuerung'], ['mouse', 'Maus & Kamera'], ['gfx', 'Grafik'], ['audio', 'Audio']];
    const fs = () => !!document.fullscreenElement;
    const slider = (id, label, min, max, step, val, fmt = v => (+v).toFixed(2), hint = '') => `<div class="rowset"><span>${label}${hint ? `<small class="sh">${hint}</small>` : ''}</span><span class="sl"><input type="range" data-k="${id}" min="${min}" max="${max}" step="${step}" value="${val}"><output>${fmt(val)}</output></span></div>`;
    const keyRows = () => { const K = resolveKeys(s.keys); let grp = '', h = ''; for (const a of ACTIONS) {
      if (a.grp !== grp) { grp = a.grp; h += `<h4 class="grp">${grp}</h4>`; }
      const slot = i => { const c = K[a.id][i], on = listening && listening.id === a.id && listening.i === i; return `<button class="keyb ${on ? 'on' : ''} ${c ? '' : 'empty'}" data-a="${a.id}" data-i="${i}" title="Klicken, dann Taste oder Maustaste drücken. Rücktaste löscht.">${on ? 'Taste drücken …' : esc(keyLabel(c))}</button>`; };
      h += `<div class="keyrow"><span>${a.label}</span><span class="keys">${slot(0)}${slot(1)}</span></div>`;
    } return h; };
    const render = () => {
      const body = tab === 'keys' ? `<p class="sh2">Klicke auf eine Taste und drücke die neue Taste oder Maustaste. Pro Aktion gibt es zwei Belegungen. <b>Esc</b> bricht ab, <b>Rücktaste</b> entfernt die Belegung.</p><div class="keylist">${keyRows()}</div>`
        : tab === 'mouse' ? `${slider('sens', 'Mausempfindlichkeit (gesamt)', 0.2, 3, 0.05, s.sens)}${slider('sensX', 'Horizontal (links/rechts)', 0.2, 3, 0.05, s.sensX, undefined, 'Faktor auf die Gesamtempfindlichkeit')}${slider('sensY', 'Vertikal (hoch/runter)', 0.2, 3, 0.05, s.sensY, undefined, 'Faktor auf die Gesamtempfindlichkeit')}${slider('adsSens', 'Empfindlichkeit beim Zielen', 0.3, 1.5, 0.05, s.adsSens, undefined, 'zusätzlich zum automatischen Zoom-Ausgleich')}${slider('devSens', 'Kamera-Drehgeschwindigkeit (Drohne & Kameras)', 0.2, 2, 0.05, s.devSens)}${slider('fov', 'Sichtfeld (FOV)', 60, 110, 1, s.fov, v => v + '°')}<div class="rowset"><span>Y-Achse invertieren</span><input type="checkbox" data-k="invert" ${s.invert ? 'checked' : ''}></div>`
        : tab === 'gfx' ? `<div class="rowset"><span>Grafikqualität</span><select data-k="quality"><option value="low">Niedrig</option><option value="med">Mittel (Bloom, SMAA)</option><option value="high">Hoch (Ambient Occlusion, MSAA)</option></select></div><div class="rowset"><span>Wetter</span><select data-k="weather"><option value="">Automatisch (je Map)</option><option value="golden">Goldene Stunde</option><option value="overcast">Bewölkt</option><option value="rain">Regen</option><option value="storm">Gewitter</option><option value="night">Nacht</option></select></div><div class="rowset"><span>Vollbildmodus<small class="sh">auch mit F11</small></span><button id="fsb" class="${fs() ? 'primary' : ''}">${fs() ? 'Vollbild beenden' : 'Vollbild aktivieren'}</button></div>`
        : `${slider('volume', 'Soundlautstärke (Waffen, Schritte, Umgebung)', 0, 1, 0.05, s.volume, v => Math.round(v * 100) + ' %')}${slider('music', 'Musiklautstärke', 0, 1, 0.05, s.music, v => Math.round(v * 100) + ' %')}`;
      n.innerHTML = `<div class="card col setcard"><h3>Einstellungen</h3>
        <div class="stabs">${TABS.map(([k, t]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${t}</button>`).join('')}</div>
        <div class="sbody">${body}</div>
        <div class="snote" id="snote">${esc(note)}</div>
        <div class="srow"><button id="rst" class="${confirmReset ? 'danger' : ''}">${confirmReset ? 'Wirklich alles zurücksetzen?' : 'Standard wiederherstellen'}</button><button class="primary" id="ok">Fertig</button></div></div>`;
      const q = n.querySelector('[data-k="quality"]'); if (q) q.value = s.quality; const w = n.querySelector('[data-k="weather"]'); if (w) w.value = s.weather || '';
      n.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { stopListen(); tab = this._setTab = b.dataset.t; confirmReset = false; note = ''; render(); });
      n.querySelectorAll('[data-k]').forEach(i => { i.oninput = () => { const k = i.dataset.k; s[k] = i.type === 'checkbox' ? i.checked : i.tagName === 'SELECT' ? i.value : +i.value; const o = i.parentElement.querySelector('output'); if (o) { const f = { fov: v => v + '°', volume: v => Math.round(v * 100) + ' %', music: v => Math.round(v * 100) + ' %' }[k]; o.textContent = f ? f(s[k]) : (+s[k]).toFixed(2); } this.cb.apply(); this.cb.save(); }; });
      n.querySelectorAll('.keyb').forEach(b => b.onclick = ev => { ev.stopPropagation(); startListen(b.dataset.a, +b.dataset.i); });
      const fb = n.querySelector('#fsb'); if (fb) fb.onclick = () => toggleFs();
      n.querySelector('#rst').onclick = () => {
        if (!confirmReset) { confirmReset = true; render(); setTimeout(() => { if (confirmReset) { confirmReset = false; if (this.screens.settings === n) render(); } }, 4000); return; }
        confirmReset = false; for (const k of Object.keys(DEFAULTS)) s[k] = DEFAULTS[k]; s.keys = {}; note = 'Alle Einstellungen wurden auf Standard zurückgesetzt.'; this.cb.apply(); this.cb.save(); render();
      };
      n.querySelector('#ok').onclick = () => { stopListen(); document.removeEventListener('fullscreenchange', onFs); this.cb.apply(); this.cb.save(); n.remove(); delete this.screens.settings; };
    };
    const onFs = () => { if (tab === 'gfx' && this.screens.settings === n) render(); };
    document.addEventListener('fullscreenchange', onFs);
    const toggleFs = () => { const p = fs() ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' }); Promise.resolve(p).catch(() => { note = 'Vollbild wird von diesem Browser/Fenster nicht erlaubt.'; render(); }); };
    // Tastenzuweisung: nächste Taste/Maustaste wird übernommen; belegte Tasten werden getauscht
    const finish = code => {
      const { id, i } = listening; stopListen();
      if (code === 'Escape') { note = ''; return render(); }
      const K = resolveKeys(s.keys), prev = K[id][i];
      if (code === 'Backspace' || code === 'Delete') { K[id][i] = ''; if (i === 0 && K[id][1]) { K[id][0] = K[id][1]; K[id][1] = ''; } if (!K[id][0]) { note = 'Mindestens eine Belegung pro Aktion ist nötig – Standard wiederhergestellt.'; K[id] = [...ACTIONS.find(a => a.id === id).def]; } else note = ''; s.keys = K; this.cb.apply(); this.cb.save(); return render(); }
      if (RESERVED.has(code) || !KEY_RE.test(code)) { note = `Diese Taste (${keyLabel(code)}) kann nicht belegt werden.`; return render(); }
      note = '';
      for (const o of ACTIONS) for (let j = 0; j < 2; j++) {
        if ((o.id === id && j === i) || K[o.id][j] !== code) continue;
        K[o.id][j] = prev;   // die bisherige Taste dieses Feldes geht an die Aktion, die die neue Taste hatte (Tausch) – oder bleibt leer
        note = `„${keyLabel(code)}“ war bei „${o.label}“ belegt – ${prev ? `dort ist jetzt „${keyLabel(prev)}“ eingetragen` : 'dort entfernt'}.`;
      }
      K[id][i] = code;
      for (const o of ACTIONS) { const v = K[o.id]; if (v[0] && v[0] === v[1]) v[1] = ''; if (!v[0] && v[1]) { v[0] = v[1]; v[1] = ''; } if (!v[0]) { K[o.id] = [...o.def]; note += ` „${o.label}“ hatte keine Taste mehr und wurde auf Standard gesetzt.`; } }
      s.keys = K; this.cb.apply(); this.cb.save(); render();
    };
    const onKey = e => { if (!listening) return; e.preventDefault(); e.stopPropagation(); if (e.repeat) return; finish(e.code); };
    const onMouse = e => { if (!listening || listening.armed !== true) return; e.preventDefault(); e.stopPropagation(); finish('Mouse' + e.button); };
    const onCtx = e => { if (listening) e.preventDefault(); };
    const startListen = (id, i) => { stopListen(); listening = { id, i, armed: false }; setTimeout(() => { if (listening) listening.armed = true; }, 60); window.addEventListener('keydown', onKey, true); window.addEventListener('mousedown', onMouse, true); window.addEventListener('contextmenu', onCtx, true); render(); };
    const stopListen = () => { listening = null; window.removeEventListener('keydown', onKey, true); window.removeEventListener('mousedown', onMouse, true); window.removeEventListener('contextmenu', onCtx, true); };
    this.root.appendChild(n); render();
  }

  endCard(data, mySide, onDone) {
    const n = el('div', 'screen dim'); const w = data.winner;
    const rows = t => data.players.filter(p => p.team === t).sort((a, b) => b.pts - a.pts).map(p => `<tr><td>${esc(p.name)}</td><td>${p.k}</td><td>${p.d}</td><td>${p.pts}</td></tr>`).join('');
    n.innerHTML = `<div class="card" style="min-width:min(760px,92vw)"><h2 style="text-align:center;letter-spacing:.3em;font-size:38px;margin-bottom:6px">${w < 0 ? 'UNENTSCHIEDEN' : 'TEAM ' + (w === 0 ? 'A' : 'B') + ' GEWINNT'}</h2><div style="text-align:center;color:var(--acc);font-size:30px;letter-spacing:.3em;margin-bottom:18px">${data.score[0]} : ${data.score[1]}</div>
      <div class="sb" style="position:static;transform:none;width:auto;padding:0;background:none;border:0"><table><tr><td colspan=4 class="tA">▌ TEAM A</td></tr><tr><th>SPIELER</th><th>K</th><th>T</th><th>PUNKTE</th></tr>${rows(0)}<tr><td colspan=4 class="tB">▌ TEAM B</td></tr><tr><th>SPIELER</th><th>K</th><th>T</th><th>PUNKTE</th></tr>${rows(1)}</table></div>
      <button class="primary" id="ok" style="width:100%;margin-top:16px">Zurück zur Lobby</button></div>`;
    this.put('end', n); n.querySelector('#ok').onclick = () => { this.remove('end'); onDone(); };
  }
}
const RULES_CAP = 8;
