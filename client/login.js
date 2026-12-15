// FRACTURE POINT – Anmelden / Registrieren / Als Gast spielen
import { api } from './api.js';
import { esc, el } from './hud.js';

export function loginScreen(ui, { onDone, onGuest }) {
  const n = el('div', 'screen loginscr');
  n.innerHTML = `<div class="logincard"><div class="logo">FRACTURE<span>POINT</span><small>TAKTISCHER 5 GEGEN 5 SHOOTER</small></div>
    <div class="seg"><button class="on" data-m="login">Anmelden</button><button data-m="register">Konto erstellen</button></div>
    <input id="ln" maxlength="16" placeholder="Spielername" autocomplete="username"><input id="lp" type="password" maxlength="100" placeholder="Passwort (mind. 6 Zeichen)" autocomplete="current-password">
    <div class="err" id="lerr"></div><button class="primary big" id="lgo">Anmelden</button><button id="guest">Als Gast spielen (ohne Fortschritt)</button>
    <p class="small">Dein Fortschritt – Coins, Inventar, Level, Battle Pass – wird sicher auf dem Server gespeichert.</p></div>`;
  ui.put('login', n); let mode = 'login';
  n.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { mode = b.dataset.m; n.querySelectorAll('[data-m]').forEach(x => x.classList.toggle('on', x === b)); n.querySelector('#lgo').textContent = mode === 'login' ? 'Anmelden' : 'Konto erstellen'; n.querySelector('#lp').autocomplete = mode === 'login' ? 'current-password' : 'new-password'; });
  const go = async () => {
    const b = n.querySelector('#lgo'), err = n.querySelector('#lerr'); b.disabled = true; err.textContent = '';
    try { await (mode === 'login' ? api.login : api.register).call(api, n.querySelector('#ln').value, n.querySelector('#lp').value); ui.remove('login'); onDone(); }
    catch (e) { err.textContent = e.message; b.disabled = false; }
  };
  n.querySelector('#lgo').onclick = go; n.querySelectorAll('input').forEach(i => i.onkeydown = e => { e.stopPropagation(); if (e.code === 'Enter') go(); });
  n.querySelector('#guest').onclick = () => { ui.remove('login'); onGuest(); };
  void esc;
}
