// FRACTURE POINT – Client für die Konto-/Shop-API (/api/*). Alles Maßgebliche passiert auf dem Server.
const KEY = 'fp_token';
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');

export const api = {
  token: localStorage.getItem(KEY) || '',
  profile: null, available: null, pay: false,
  listeners: new Set(),
  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
  _emit() { for (const f of this.listeners) try { f(this.profile); } catch (e) { console.error(e); } },
  setProfile(p) { if (p) { this.profile = p; this._emit(); } },

  // Ist ein Spielserver mit Konten erreichbar? (Auf statischem Hosting/Browser-Solo: nein)
  async detect() {
    if (this.available !== null) return this.available;
    try { const r = await fetch('/api/status', { cache: 'no-store' }); const j = await r.json(); this.available = !!j.ok; this.pay = !!j.pay; } catch { this.available = false; }
    return this.available;
  },
  async req(method, path, body) {
    const r = await fetch('/api' + path, { method, headers: { 'Content-Type': 'application/json', ...(this.token ? { Authorization: 'Bearer ' + this.token } : {}) }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    let j = {}; try { j = await r.json(); } catch { /* leer */ }
    if (!r.ok) { const e = new Error(j.message || 'Anfrage fehlgeschlagen'); e.code = j.error || 'http_' + r.status; e.status = r.status; if (r.status === 401 && this.token && path !== '/login') this.dropSession(); throw e; }
    return j;
  },
  dropSession() { this.token = ''; this.profile = null; localStorage.removeItem(KEY); this._emit(); },
  async loginWith(path, name, password) { const j = await this.req('POST', path, { name, password }); this.token = j.token; localStorage.setItem(KEY, j.token); this.setProfile(j.profile); return j.profile; },
  login(n, p) { return this.loginWith('/login', n, p); },
  register(n, p) { return this.loginWith('/register', n, p); },
  async logout() { try { await this.req('POST', '/logout'); } catch { /* egal */ } this.dropSession(); },
  async restore() { if (!this.token || !(await this.detect())) return null; try { this.setProfile(await this.req('GET', '/me')); } catch { /* Sitzung ungültig */ } return this.profile; },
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
