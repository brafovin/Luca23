// FRACTURE POINT – Anmeldung, Registrierung, E-Mail-Bestätigung, Passwort vergessen/zurücksetzen
import { api } from './api.js';
import { esc, el } from './hud.js';

const EYE = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const mailOk = e => /^[^\s@]{1,64}@[^\s@]+\.[A-Za-z]{2,}$/.test(e) && e.length <= 254;

// Passwortstärke (nur Anzeige – maßgeblich ist die Prüfung auf dem Server)
export function strength(pw, ctx = {}) {
  if (!pw) return { n: 0, label: '', hints: [] };
  const hints = []; let n = 0;
  if (pw.length >= 8) n++; else hints.push('mind. 8 Zeichen');
  if (pw.length >= 12) n++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) n++; else hints.push('Groß- und Kleinbuchstaben');
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) n++; else hints.push('Ziffern und Sonderzeichen');
  const l = pw.toLowerCase(); if (ctx.name && ctx.name.length >= 3 && l.includes(ctx.name.toLowerCase())) { n = Math.min(n, 1); hints.unshift('ohne Benutzernamen'); }
  if (/^(.)\1+$/.test(pw) || ['password', 'passwort', '12345678', 'qwertz123', 'qwerty123', 'passwort1', 'password1'].includes(l)) { n = 0; hints.unshift('nicht zu gebräuchlich'); }
  if (pw.length < 8) n = Math.min(n, 1);
  return { n: Math.max(0, Math.min(4, n)), label: ['Zu schwach', 'Schwach', 'Okay', 'Gut', 'Stark'][Math.max(0, Math.min(4, n))], hints };
}

const field = (id, label, type, extra = '') => `<label class="fld" for="${id}"><span>${label}</span><div class="inp"><input id="${id}" type="${type}" ${extra}>${type === 'password' ? `<button type="button" class="eye" data-eye="${id}" tabindex="-1" aria-label="Passwort anzeigen">${EYE}</button>` : ''}<i class="st" data-st="${id}"></i></div><em class="fh" data-hint="${id}"></em></label>`;
const meter = id => `<div class="meter" data-meter="${id}"><i></i><i></i><i></i><i></i><b></b></div>`;

export function loginScreen(ui, { onDone, onGuest, initial = {} }) {
  const n = el('div', 'screen authscr');
  ui.put('login', n);
  let view = initial.view || 'login', notice = initial.notice || null, busy = false, resendTimer = 0, sentEmail = '', sentKind = '';
  const $ = s => n.querySelector(s), $$ = s => [...n.querySelectorAll(s)];
  const setErr = m => { const e = $('#aerr'); if (!e) return; e.textContent = m || ''; e.classList.toggle('on', !!m); if (m) { const c = $('.authcard'); c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake'); } };
  const loading = (b, on) => { busy = on; b.disabled = on; b.classList.toggle('load', on); };

  function frame(inner, tabs = true) {
    n.innerHTML = `<div class="authbg"></div><div class="authcard"><div class="logo">FRACTURE<span>POINT</span><small>TAKTISCHER 5 GEGEN 5 SHOOTER</small></div>
      ${tabs ? `<div class="atabs"><button data-v="login" class="${view === 'login' ? 'on' : ''}">Anmelden</button><button data-v="register" class="${view === 'register' ? 'on' : ''}">Konto erstellen</button><i style="transform:translateX(${view === 'register' ? 100 : 0}%)"></i></div>` : ''}
      ${notice ? `<div class="anote ${notice.kind}" role="status">${esc(notice.msg)}</div>` : ''}${inner}<div class="aerr" id="aerr" role="alert"></div></div>
      <div class="authside"><h2>DEIN FORTSCHRITT. ÜBERALL.</h2><p>Coins, Inventar, Skins, Level und Battle Pass liegen sicher auf dem Server – auf jedem Gerät sofort verfügbar.</p><ul><li>Passwörter nur als gesalzener scrypt-Hash</li><li>Sitzung per HttpOnly-Cookie, kein Token im Browser-Skript</li><li>Schutz vor Brute-Force und Konto-Manipulation</li></ul></div>`;
    $$('[data-v]').forEach(b => b.onclick = () => go(b.dataset.v));
    $$('input').forEach(i => i.onkeydown = e => { e.stopPropagation(); if (e.code === 'Enter') { e.preventDefault(); const b = $('.go'); b && !busy && b.click(); } });
    $$('[data-eye]').forEach(b => b.onclick = () => { const i = $('#' + b.dataset.eye); i.type = i.type === 'password' ? 'text' : 'password'; b.classList.toggle('on', i.type === 'text'); });
    const g = $('.go'), er = $('#aerr'); if (g && er) g.before(er);   // Fehlermeldung direkt über dem Haupt-Button
    notice = null;
  }
  const st = (id, ok, msg = '', neutral = false) => { const s = $(`[data-st="${id}"]`), h = $(`[data-hint="${id}"]`); if (s) s.className = 'st ' + (neutral ? '' : ok ? 'ok' : 'bad'); if (h) { h.textContent = msg; h.className = 'fh ' + (neutral ? '' : ok ? 'ok' : 'bad'); } };
  const showMeter = (id, pw, ctx) => { const m = $(`[data-meter="${id}"]`), s = strength(pw, ctx); m.dataset.n = pw ? s.n : 0; m.querySelector('b').textContent = pw ? s.label + (s.hints.length && s.n < 3 ? ' · ' + s.hints.slice(0, 2).join(', ') : '') : ''; return s; };

  function go(v, nt) { if (busy) return; view = v; notice = nt || null; render(); }
  function render() { ({ login: vLogin, register: vRegister, forgot: vForgot, reset: vReset, sent: vSent })[view](); const f = $('input'); if (f) setTimeout(() => f.focus(), 60); }

  // ---------------------------------------------------------------- Anmelden
  function vLogin() {
    frame(`${field('lm', 'E-Mail-Adresse', 'text', 'autocomplete="username" maxlength="254" spellcheck="false" autocapitalize="none" placeholder="name@beispiel.de"')}
      ${field('lp', 'Passwort', 'password', 'autocomplete="current-password" maxlength="200" placeholder="Dein Passwort"')}
      <div class="arow"><label class="chk"><input type="checkbox" id="lr" checked><i></i><span>Eingeloggt bleiben</span></label><button type="button" class="lnk" id="lf">Passwort vergessen?</button></div>
      <button class="primary big go" id="lgo"><span>Anmelden</span></button><div class="sepor"><span>oder</span></div><button id="guest" type="button">Als Gast spielen <small>(ohne Fortschritt)</small></button>
      <p class="small">Altkonto ohne E-Mail? Melde dich mit deinem Benutzernamen an und hinterlege danach im Profil eine E-Mail-Adresse.</p>`);
    $('#lf').onclick = () => go('forgot'); $('#guest').onclick = () => { ui.remove('login'); onGuest(); };
    if (initial.email) $('#lm').value = initial.email;
    $('#lgo').onclick = async () => {
      const b = $('#lgo'), email = $('#lm').value.trim(), pw = $('#lp').value; setErr('');
      if (!email || !pw) return setErr('Bitte E-Mail und Passwort eingeben.');
      loading(b, true);
      try { await api.login(email, pw, $('#lr').checked); ui.remove('login'); onDone(); }
      catch (e) {
        loading(b, false); setErr(e.message);
        if (e.code === 'unverified') { const a = el('button', 'lnk'); a.type = 'button'; a.textContent = 'Bestätigungs-Mail erneut senden'; a.onclick = async () => { a.disabled = true; try { await api.resend(email); a.textContent = 'Gesendet – prüfe dein Postfach.'; } catch (x) { a.textContent = x.message; } }; $('#aerr').appendChild(el('br')); $('#aerr').appendChild(a); }
        $('#lp').select();
      }
    };
  }

  // ---------------------------------------------------------------- Registrieren
  function vRegister() {
    frame(`${field('rn', 'Benutzername', 'text', 'autocomplete="nickname" maxlength="16" spellcheck="false" placeholder="3–16 Zeichen"')}
      ${field('re', 'E-Mail-Adresse', 'text', 'autocomplete="email" maxlength="254" spellcheck="false" autocapitalize="none" placeholder="name@beispiel.de"')}
      ${field('rp', 'Passwort', 'password', 'autocomplete="new-password" maxlength="100" placeholder="mind. 8 Zeichen"')}${meter('rp')}
      ${field('rc', 'Passwort bestätigen', 'password', 'autocomplete="new-password" maxlength="100" placeholder="Passwort wiederholen"')}
      <button class="primary big go" id="rgo"><span>Konto erstellen</span></button>
      <p class="small">Wir senden dir eine E-Mail, um deine Adresse zu bestätigen. Dein Passwort speichern wir nie im Klartext.</p>`);
    let nameTimer = 0, nameOk = false, seq = 0; const ctx = () => ({ name: $('#rn').value.trim() });
    const checkPw = () => { const p = $('#rp').value, s = showMeter('rp', p, ctx()); const ok = p.length >= 8 && s.n >= 1 && !s.hints.some(h => h.startsWith('nicht zu') || h.startsWith('ohne')); if (p) st('rp', ok, ok ? '' : (s.hints[0] ? 'Bitte ' + s.hints[0] : 'Zu schwach')); else st('rp', false, '', true); if ($('#rc').value) checkConf(); return ok; };
    const checkConf = () => { const c = $('#rc').value, ok = !!c && c === $('#rp').value; if (c) st('rc', ok, ok ? 'Passwörter stimmen überein' : 'Passwörter stimmen nicht überein'); else st('rc', false, '', true); return ok; };
    const checkMail = () => { const e = $('#re').value.trim(), ok = mailOk(e); if (e) st('re', ok, ok ? '' : 'Bitte eine gültige E-Mail-Adresse eingeben'); else st('re', false, '', true); return ok; };
    $('#rn').oninput = () => {
      clearTimeout(nameTimer); const v = $('#rn').value.trim(); nameOk = false; if (!v) return st('rn', false, '', true);
      if (!/^[A-Za-z0-9ÄÖÜäöüß_\- ]{3,16}$/.test(v)) return st('rn', false, '3–16 Zeichen: Buchstaben, Ziffern, Leerzeichen, _ und -');
      st('rn', false, 'Prüfe Verfügbarkeit …', true); const my = ++seq;
      nameTimer = setTimeout(async () => { try { const r = await api.checkName(v); if (my !== seq) return; nameOk = r.valid && r.available; st('rn', nameOk, r.message); } catch (e) { if (my === seq) st('rn', false, e.message); } }, 350);
    };
    $('#re').oninput = checkMail; $('#re').onblur = checkMail; $('#rp').oninput = checkPw; $('#rc').oninput = checkConf;
    $('#rgo').onclick = async () => {
      const b = $('#rgo'); setErr(''); const name = $('#rn').value.trim(), email = $('#re').value.trim(), password = $('#rp').value, confirm = $('#rc').value;
      if (!name || !email || !password) return setErr('Bitte alle Felder ausfüllen.');
      if (!checkMail()) return setErr('Bitte eine gültige E-Mail-Adresse eingeben.');
      if (!checkPw()) return setErr('Bitte wähle ein stärkeres Passwort.');
      if (password !== confirm) { checkConf(); return setErr('Die Passwörter stimmen nicht überein.'); }
      loading(b, true);
      try { await api.register({ name, email, password, confirm }); loading(b, false); sentEmail = email; sentKind = 'register'; go('sent'); }
      catch (e) { loading(b, false); setErr(e.message); if (e.code === 'name_taken') st('rn', false, e.message); }
    };
  }

  // ---------------------------------------------------------------- Passwort vergessen / zurücksetzen
  function vForgot() {
    frame(`<h3 class="ah">Passwort vergessen?</h3><p class="small">Gib die E-Mail-Adresse deines Kontos ein. Wir senden dir einen Link, mit dem du ein neues Passwort setzen kannst.</p>
      ${field('fe', 'E-Mail-Adresse', 'text', 'autocomplete="email" maxlength="254" spellcheck="false" autocapitalize="none" placeholder="name@beispiel.de"')}
      <button class="primary big go" id="fgo"><span>Link anfordern</span></button><button type="button" class="lnk" id="fb">← Zurück zur Anmeldung</button>`, false);
    $('#fb').onclick = () => go('login');
    $('#fgo').onclick = async () => { const b = $('#fgo'), e = $('#fe').value.trim(); setErr(''); if (!mailOk(e)) return setErr('Bitte eine gültige E-Mail-Adresse eingeben.'); loading(b, true); try { await api.forgot(e); loading(b, false); sentEmail = e; sentKind = 'forgot'; go('sent'); } catch (x) { loading(b, false); setErr(x.message); } };
  }
  function vReset() {
    frame(`<h3 class="ah">Neues Passwort festlegen</h3><p class="small">Wähle ein neues Passwort für dein Konto. Danach werden alle bisherigen Sitzungen beendet.</p>
      ${field('np', 'Neues Passwort', 'password', 'autocomplete="new-password" maxlength="100" placeholder="mind. 8 Zeichen"')}${meter('np')}${field('nc', 'Passwort bestätigen', 'password', 'autocomplete="new-password" maxlength="100"')}
      <button class="primary big go" id="ngo"><span>Passwort speichern</span></button><button type="button" class="lnk" id="nb">← Zur Anmeldung</button>`, false);
    $('#nb').onclick = () => go('login');
    $('#np').oninput = () => showMeter('np', $('#np').value, {});
    $('#nc').oninput = () => { const c = $('#nc').value; if (c) st('nc', c === $('#np').value, c === $('#np').value ? 'Passwörter stimmen überein' : 'Passwörter stimmen nicht überein'); else st('nc', false, '', true); };
    $('#ngo').onclick = async () => {
      const b = $('#ngo'), p = $('#np').value, c = $('#nc').value; setErr(''); if (p !== c) return setErr('Die Passwörter stimmen nicht überein.');
      loading(b, true);
      try { await api.reset(initial.token, p, c); loading(b, false); initial.token = null; go('login', { kind: 'good', msg: 'Passwort geändert. Du kannst dich jetzt mit dem neuen Passwort anmelden.' }); }
      catch (e) { loading(b, false); setErr(e.message); }
    };
  }

  // ---------------------------------------------------------------- „Prüfe dein Postfach“
  function vSent() {
    const reg = sentKind === 'register', dev = api.available && !api.mail;
    frame(`<div class="mailico">✉</div><h3 class="ah">${reg ? 'Fast geschafft – bestätige deine E-Mail' : 'Prüfe dein Postfach'}</h3>
      <p class="small">${reg ? `Wir haben eine Bestätigungs-Mail an <b>${esc(sentEmail)}</b> gesendet, falls die Adresse noch nicht verwendet wird. Klicke auf den Link in der Mail (48 Stunden gültig).` : `Falls zu <b>${esc(sentEmail)}</b> ein Konto existiert, haben wir einen Link zum Zurücksetzen gesendet (1 Stunde gültig, einmal verwendbar).`}</p>
      ${dev ? '<div class="anote warn">Auf diesem Server ist kein E-Mail-Versand eingerichtet (SMTP_URL fehlt). Es wurde <b>keine echte Mail</b> versendet – der Link steht nur in <code>data/outbox.log</code> auf dem Server. Das Konto kann hier trotzdem sofort genutzt werden.</div>' : ''}
      <button class="primary big go" id="sgo"><span>Zur Anmeldung</span></button>${reg ? '<button type="button" id="srs">Mail erneut senden</button>' : ''}`, false);
    $('#sgo').onclick = () => { initial.email = sentEmail; go('login'); };
    const rs = $('#srs'); if (rs) { const tick = () => { const left = Math.ceil((resendTimer - Date.now()) / 1000); rs.disabled = left > 0; rs.textContent = left > 0 ? `Erneut senden in ${left} s` : 'Mail erneut senden'; if (left > 0) setTimeout(() => view === 'sent' && tick(), 1000); }; if (!resendTimer) resendTimer = Date.now() + 60000; tick();
      rs.onclick = async () => { rs.disabled = true; try { await api.resend(sentEmail); resendTimer = Date.now() + 60000; tick(); } catch (e) { setErr(e.message); } }; }
  }

  render();
  return { go };
}
