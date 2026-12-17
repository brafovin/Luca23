// STRYKE – Client für die Konto-/Shop-API (/api/*). Alles Maßgebliche passiert auf dem Server.
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');

// Die Anmeldung läuft über ein HttpOnly-Cookie, das der Browser selbst mitsendet. Es gibt hier bewusst kein Token in JavaScript/localStorage.
export const api = {
  profile: null, available: null, local: false, pay: false, mail: false, verify: false,
  listeners: new Set(),
  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
  _emit() { for (const f of this.listeners) try { f(this.profile); } catch (e) { console.error(e); } },
  setProfile(p) { if (p) { this.profile = p; this._emit(); } },

  // Spielserver mit Konten erreichbar? Sonst läuft der lokale Modus: dieselbe Wirtschaft (Shop, Battle Pass, Missionen) im Browser, Speicherung in localStorage.
  // `available` heißt: Shop/Battle Pass/Missionen sind nutzbar (Server ODER lokal). `local` ist true ohne Server.
  async detect() {
    if (this.available !== null) return this.available;
    let server = false;
    if (!/[?&]local\b/.test(location.search)) {
      try { const r = await fetch('/api/status', { cache: 'no-store' }); const j = await r.json(); if (j && j.ok === true) { server = true; this.pay = !!j.pay; this.payMode = j.payMode || null; this.mail = !!j.mail; this.verify = !!j.verify; } } catch { /* kein Server */ }
    }
    this.local = !server; this.available = true;
    if (this.local) { this._local = await import('./localapi.js'); this.setProfile(await this._local.handle('GET', '/me')); }
    return this.available;
  },
  async req(method, path, body) {
    if (this.local) { return this._local.handle(method, path, body || {}); }
    const r = await fetch('/api' + path, { method, headers: { 'Content-Type': 'application/json', ...(method !== 'GET' ? { 'X-FP': '1' } : {}) }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store', credentials: 'same-origin' });
    let j = {}; try { j = await r.json(); } catch { /* leer */ }
    if (!r.ok) {
      const e = new Error(j.message || 'Anfrage fehlgeschlagen'); e.code = j.error || 'http_' + r.status; e.status = r.status; e.retry = j.retry;
      if (r.status === 401 && this.profile && !['/login', '/me/password', '/me/email'].includes(path)) this.dropSession();   // Sitzung ist serverseitig abgelaufen/beendet
      throw e;
    }
    return j;
  },
  dropSession() { this.profile = null; this._emit(); },

  checkName(name) { return this.req('GET', '/check-name?name=' + encodeURIComponent(name)); },
  register(o) { return this.req('POST', '/register', o); },
  async login(email, password, remember) { const j = await this.req('POST', '/login', { email, password, remember: !!remember }); this.setProfile(j.profile); return j.profile; },
  async logout() { try { await this.req('POST', '/logout'); } catch { /* egal */ } this.dropSession(); },
  async logoutAll() { await this.req('POST', '/logout-all'); this.dropSession(); },
  forgot(email) { return this.req('POST', '/forgot', { email }); },
  reset(token, password, confirm) { return this.req('POST', '/reset', { token, password, confirm }); },
  verifyEmail(token) { return this.req('POST', '/verify', { token }); },
  resend(email) { return this.req('POST', '/resend', { email }); },
  async saveSettings(settings, reset = false) { const j = await this.req('POST', '/me/settings', { settings, reset }); if (this.profile) this.profile.settings = j.settings; return j.settings; },   // ohne _emit(): ein Speichern soll das Menü nicht neu zeichnen
  async setAvatar(avatar) { const j = await this.req('POST', '/me/avatar', { avatar }); this.setProfile(j.profile); return j; },
  async setEmail(email, password) { const j = await this.req('POST', '/me/email', { email, password }); this.setProfile(j.profile); return j; },
  changePassword(current, password, confirm) { return this.req('POST', '/me/password', { current, password, confirm }); },
  async sessions() { return (await this.req('GET', '/sessions')).sessions; },
  revokeSession(id) { return this.req('POST', '/sessions/revoke', { id }); },
  async wsTicket() { return this.local ? 'local' : (await this.req('POST', '/ws-ticket', {})).ticket; },
  setName(name) { return this.req('POST', '/me/name', { name }).then(j => { this.setProfile(j.profile); return j; }); },
  async restore() { if (!(await this.detect())) return null; try { this.setProfile(await this.req('GET', '/me')); } catch { /* nicht angemeldet */ } return this.profile; },
  async refresh() { try { this.setProfile(await this.req('GET', '/me')); } catch { /* ignorieren */ } return this.profile; },

  // Käufe: jede Anfrage trägt eine eigene ID, damit ein Doppelklick/Wiederholen nie doppelt bucht (Server prüft zusätzlich Besitz)
  async buy(item) { const j = await this.req('POST', '/buy', { item, rid: rid() }); this.setProfile(j.profile); return j; },
  async openPack(pack, token = false) { const j = await this.req('POST', '/pack', { pack, token, rid: rid() }); this.setProfile(j.profile); return j; },
  async equip(slot, item) { const j = await this.req('POST', '/equip', { slot, item }); this.setProfile(j.profile); return j; },
  async claimBp(track, tier) { const j = await this.req('POST', '/bp/claim', { track, tier }); this.setProfile(j.profile); return j; },
  async claimAllBp() { const j = await this.req('POST', '/bp/claimall', {}); this.setProfile(j.profile); return j; },
  async claimMission(id) { const j = await this.req('POST', '/mission/claim', { id }); this.setProfile(j.profile); return j; },
  async claimChallenge(id) { const j = await this.req('POST', '/challenge/claim', { id }); this.setProfile(j.profile); return j; },
  async checkout() { return this.req('POST', '/pay/checkout', {}); },
  async confirmPay(session) { const j = await this.req('POST', '/pay/confirm', { session }); this.setProfile(j.profile); return j; },
};
