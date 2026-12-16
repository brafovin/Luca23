// Prüft die Landingpage und alle Verlinkungen gegen einen laufenden Server.
// Start:  PORT=3300 node server/server.js   dann   BASE=http://localhost:3300 node tools/sitecheck.js
const B = process.env.BASE || 'http://localhost:3000';
let fails = 0; const ok = (c, m) => { console.log((c ? ' ok   ' : ' FAIL ') + m); if (!c) fails++; };
const get = async p => { const r = await fetch(B + p, { redirect: 'manual' }); return { s: r.status, t: r.headers.get('content-type') || '', b: await r.text() }; };

const pages = { '/': 'Startseite', '/impressum': 'Impressum', '/datenschutz': 'Datenschutz' };
const html = {};
for (const [p, n] of Object.entries(pages)) { const r = await get(p); html[p] = r.b; ok(r.s === 200 && /text\/html/.test(r.t), `${n} (${p}) → ${r.s}`); }
const play = await get('/play'); ok(play.s === 200 && /id="gl"/.test(play.b) && /main\.js/.test(play.b), '/play liefert das Spiel');
for (const q of ['/play?auth=login', '/play?auth=register', '/play?join=ABCD', '/?verify=abc', '/?reset=abc']) { const r = await get(q); ok(r.s === 200 && /id="gl"/.test(r.b), `${q} → Spiel`); }
const nf = await get('/gibt-es-nicht'); ok(nf.s === 200 && /STRYKE/.test(nf.b), 'Unbekannte Adresse → Startseite statt 404');
{ // fetch() würde „..“ selbst auflösen – deshalb roh per http
  const u = new URL(B), code = await new Promise(res => import('http').then(h => h.get({ host: u.hostname, port: u.port, path: '/client/site/%2e%2e/%2e%2e/data/db.json' }, r => { r.resume(); res(r.statusCode); })));
  ok(code === 403 || code === 404, `Pfad-Trick auf Daten bleibt gesperrt (${code})`);
}

// Alle Links, Bilder, Skripte und Stile jeder Seite
const seen = new Set();
for (const [p, h] of Object.entries(html)) {
  const refs = [...h.matchAll(/(?:href|src)="([^"#][^"]*|#[^"]+)"/g)].map(m => m[1]).filter(r => !/^(https?:|mailto:|data:|javascript:)/.test(r));
  const ids = new Set([...h.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
  for (const r of new Set(refs)) {
    if (r.startsWith('#')) { ok(ids.has(r.slice(1)), `${p}: Anker ${r} existiert`); continue; }
    const url = r.startsWith('/') ? r : '/' + r, key = url.split('#')[0]; if (seen.has(key)) continue; seen.add(key);
    const res = await get(key.split('?')[0] === '/play' || key.startsWith('/play?') ? key : key);
    ok(res.s === 200, `${p}: ${key} → ${res.s}${/image/.test(res.t) ? ' (Bild)' : ''}`);
  }
  for (const m of h.matchAll(/url\(([^)]+)\)/g)) { const u = m[1].replace(/['"]/g, ''); if (u.startsWith('#') || seen.has(u)) continue; seen.add(u); const res = await get(u); ok(res.s === 200 && /image/.test(res.t), `${p}: Hintergrundbild ${u} → ${res.s}`); }
  // Anker-Links auf andere Seiten (/#features, /impressum#kontakt)
  for (const m of h.matchAll(/href="(\/[^"#]*)#([^"]+)"/g)) { const t = html[m[1]] ?? (await get(m[1])).b; ok(new RegExp(`\\sid="${m[2]}"`).test(t), `${p}: ${m[1]}#${m[2]} zeigt auf einen vorhandenen Abschnitt`); }
}
// Pflicht-Inhalte der Landingpage
const L = html['/'];
for (const t of ['Dein Kampf. Deine Entscheidung.', 'Kämpfe, überlebe und werde zur Legende!', 'JETZT SPIELEN', 'Startseite', 'News', 'Community', 'Login / Registrieren', 'Battle Pass', 'Shop', 'Missionen', 'Verschiedene Maps', 'Multiplayer', 'Impressum', 'Datenschutz', 'Kontakt']) ok(L.includes(t), `Landingpage enthält „${t}“`);
ok(/href="\/play"[^>]*id="playBtn"|id="playBtn"[^>]*href="\/play"/.test(L), 'Button JETZT SPIELEN führt zu /play');
ok(/href="\/play\?auth=login"/.test(L) && /href="\/play\?auth=register"/.test(L), 'Login und Registrierung führen zum Konto-System des Spiels');
// Konto-API, an die die Startseite anbindet
const st = await get('/api/status'); ok(st.s === 200 && /"ok":\s*true/.test(st.b), '/api/status (Server erreichbar)');
const me = await get('/api/me'); ok(me.s === 401, '/api/me ohne Anmeldung → 401 (Startseite zeigt dann „Login / Registrieren“)');
console.log(fails ? `\n${fails} Prüfung(en) fehlgeschlagen` : '\nalle Prüfungen bestanden'); process.exit(fails ? 1 : 0);
