// Prüft die Konto-Einstellungen (Steuerung, Empfindlichkeit, Grafik, Audio) auf dem Server: Speichern, Prüfung, Zurücksetzen, Trennung der Konten.
// Start:  PORT=3300 node server/server.js   dann   BASE=http://localhost:3300 node tools/settingscheck.js
const B = process.env.BASE || 'http://localhost:3000';
let fails = 0; const ok = (c, m) => { console.log((c ? ' ok   ' : ' FAIL ') + m); if (!c) fails++; };
const mkJar = () => ({ c: '' });
async function http(jar, method, path, body, headers = { 'X-FP': '1' }) {
  const r = await fetch(B + '/api' + path, { method, headers: { 'Content-Type': 'application/json', ...(jar.c ? { Cookie: jar.c } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : []; for (const c of sc) { const kv = c.split(';')[0]; if (/^fp_sid=/.test(kv)) jar.c = kv; }
  let j = null; try { j = await r.json(); } catch { /* leer */ } return { s: r.status, j };
}
const reg = async (n) => { const j = mkJar(); const e = `${n}@example.com`; await http(j, 'POST', '/register', { name: n, email: e, password: 'Sturm-Adler-47!', confirm: 'Sturm-Adler-47!' }); const l = await http(j, 'POST', '/login', { email: e, password: 'Sturm-Adler-47!', remember: true }); return { j, l, e }; };
const A = await reg('SetA' + Date.now().toString(36).slice(-4)), Bb = await reg('SetB' + Date.now().toString(36).slice(-4));
ok(A.l.s === 200, 'Konto A angemeldet');
let me = await http(A.j, 'GET', '/me'); ok(me.s === 200 && me.j.settings && Object.keys(me.j.settings).length === 0, 'Neues Konto hat noch keine gespeicherten Einstellungen (Standard)');
const S1 = { sens: 1.8, sensX: 1.4, sensY: 0.6, adsSens: 0.8, devSens: 1.2, invert: true, fov: 95, volume: 0.3, music: 0.1, quality: 'high', weather: 'night', fullscreen: true, keys: { jump: ['KeyJ', ''], forward: ['ArrowUp', 'KeyW'], fire: ['Mouse0', 'KeyK'], reload: ['KeyR', ''], crouch: ['KeyC', ''] } };
let r = await http(A.j, 'POST', '/me/settings', { settings: S1 });
ok(r.s === 200 && r.j.settings.sens === 1.8 && r.j.settings.keys.jump[0] === 'KeyJ' && r.j.settings.quality === 'high', 'Einstellungen werden gespeichert');
me = await http(A.j, 'GET', '/me'); const m = me.j.settings;
ok(m.sensX === 1.4 && m.sensY === 0.6 && m.adsSens === 0.8 && m.devSens === 1.2 && m.invert === true && m.fov === 95 && m.volume === 0.3 && m.music === 0.1 && m.weather === 'night' && m.fullscreen === true && m.keys.forward[1] === 'KeyW' && m.keys.fire[1] === 'KeyK', 'Alle Werte (Empfindlichkeit, Audio, Grafik, Vollbild, Tasten) kommen beim nächsten Laden zurück');
// Anmeldung auf einem anderen Gerät (neuer Cookie-Speicher)
{ const dev2 = mkJar(); const l2 = await http(dev2, 'POST', '/login', { email: A.e, password: 'Sturm-Adler-47!' }); const m2 = await http(dev2, 'GET', '/me');
  ok(l2.s === 200 && m2.j.settings.keys.jump[0] === 'KeyJ' && m2.j.settings.sens === 1.8, 'Anderes Gerät/andere Sitzung: Einstellungen sind nach der Anmeldung da'); }
// Prüfung/Manipulation
r = await http(A.j, 'POST', '/me/settings', { settings: { sens: 9999, fov: -5, volume: 'laut', quality: 'ultra', weather: '<script>', keys: { jump: ['<b>', 'KeyZ'], hack: ['KeyA', ''], fire: ['Escape', 'F5'] }, coins: 99999, __proto__: { admin: true }, name: 'Hacker' } });
const c = r.j.settings;
ok(c.sens === 3 && c.fov === 60 && c.volume === 0.3 && c.quality === 'high' && c.weather === 'night', 'Ungültige Werte werden begrenzt bzw. verworfen (Empfindlichkeit 9999 → 3, FOV −5 → 60, Quality „ultra“ ignoriert)');
ok(c.keys.jump[0] === '' && c.keys.jump[1] === 'KeyZ', 'Ungültige Taste „<b>“ wird verworfen, gültige bleibt');
ok(!c.keys.hack && c.keys.fire[0] === '' && c.keys.fire[1] === '', 'Unbekannte Aktionen und gesperrte Tasten (Esc, F5) werden nicht gespeichert');
ok(c.coins === undefined && c.name === undefined && c.admin === undefined, 'Fremde Felder (coins, name, admin) werden nicht übernommen');
me = await http(A.j, 'GET', '/me'); ok(me.j.coins === 250, `Coins unverändert durch Einstellungs-Anfragen (${me.j.coins})`);
// Zugriffsschutz
ok((await http(mkJar(), 'POST', '/me/settings', { settings: { sens: 2 } })).s === 401, 'Ohne Anmeldung: 401');
ok((await http(A.j, 'POST', '/me/settings', { settings: { sens: 2 } }, {})).s === 403, 'Ohne CSRF-Kopfzeile: 403');
const bme = await http(Bb.j, 'GET', '/me'); ok(Object.keys(bme.j.settings).length === 0, 'Konto B sieht die Einstellungen von Konto A nicht');
await http(Bb.j, 'POST', '/me/settings', { settings: { sens: 0.5, keys: { jump: ['KeyN', ''] } } });
me = await http(A.j, 'GET', '/me'); ok(me.j.settings.sens === 3 && me.j.settings.keys.jump[0] !== 'KeyN', 'Konto B kann Einstellungen von Konto A nicht verändern');
// Zurücksetzen
r = await http(A.j, 'POST', '/me/settings', { settings: {}, reset: true });
me = await http(A.j, 'GET', '/me'); ok(r.s === 200 && Object.keys(me.j.settings).length === 0, 'Zurücksetzen löscht alle gespeicherten Einstellungen (Standard)');
console.log(fails ? `\n${fails} Prüfung(en) fehlgeschlagen` : '\nalle Prüfungen bestanden'); process.exit(fails ? 1 : 0);
