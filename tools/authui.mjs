import { createRequire } from 'module'; import fs from 'fs'; const { chromium } = createRequire(import.meta.url)('playwright');
// Browser-Test der Konto-Oberfläche (Screenshots nach OUT). Server vorher starten: FP_DB=/tmp/x.json FP_OUTBOX=/tmp/outbox.log PORT=3330 node server/server.js
// Aufruf: OUT=/tmp/shots OUTBOX=/tmp/outbox.log BASE=http://localhost:3330/ node tools/authui.mjs
const S = process.env.OUT || '.', U = process.env.BASE || 'http://localhost:3330/', OUTBOX = process.env.OUTBOX || './outbox.log';
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--ignore-gpu-blocklist', '--enable-webgl'] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 860 } }); const p = await ctx.newPage();
const errs = []; p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
const shot = n => p.screenshot({ path: `${S}/auth_${n}.png` });
await p.goto(U); await p.waitForSelector('.authcard', { timeout: 60000 }); await p.waitForTimeout(1500); await shot('1_login');
await p.click('.atabs button[data-v="register"]'); await p.waitForSelector('#rn');
await p.fill('#rn', 'UiPilot'); await p.waitForTimeout(700); await p.fill('#re', 'ui.pilot@example.com'); await p.fill('#rp', 'abc'); await p.fill('#rc', 'abd'); await p.waitForTimeout(300); await shot('2_register_invalid');
await p.fill('#rp', 'Sturm-Adler-47!'); await p.fill('#rc', 'Sturm-Adler-47!'); await p.waitForTimeout(400); await shot('3_register_ok');
await p.click('#rgo'); await p.waitForSelector('.mailico', { timeout: 10000 }); await p.waitForTimeout(400); await shot('4_sent');
const txt = fs.readFileSync(OUTBOX, 'utf8'); const tok = txt.match(/\?verify=([A-Za-z0-9_-]{43})/)[1];
await p.goto(U + '?verify=' + tok); await p.waitForSelector('.anote.good', { timeout: 60000 }); await p.waitForTimeout(500); await shot('5_verified');
console.log('URL nach Link:', p.url());
await p.fill('#lm', 'ui.pilot@example.com'); await p.fill('#lp', 'falsch-falsch1'); await p.click('#lgo'); await p.waitForSelector('#aerr.on'); await p.waitForTimeout(500); await shot('6_login_error');
await p.fill('#lp', 'Sturm-Adler-47!'); await p.click('#lgo'); await p.waitForSelector('.home', { timeout: 20000 }); await p.waitForTimeout(2500); await shot('7_lobby');
console.log('Cookies sichtbar für JS:', await p.evaluate(() => document.cookie), '| localStorage:', await p.evaluate(() => JSON.stringify(Object.keys(localStorage))));
await p.click('.prof'); await p.waitForSelector('.profwrap'); await p.waitForTimeout(1200); await shot('8_profile');
await p.click('[data-av="a4"]'); await p.waitForTimeout(600); console.log('Avatar a4 aktiv:', await p.evaluate(() => document.querySelector('[data-av="a4"]').classList.contains('on')));
await p.reload(); await p.waitForSelector('.home', { timeout: 60000 }); console.log('Nach Reload eingeloggt:', await p.evaluate(() => !!document.querySelector('.prof')));
await p.click('.prof'); await p.waitForSelector('#out'); await p.click('#out'); await p.waitForSelector('.authcard', { timeout: 10000 }); console.log('Nach Abmelden: Login-Seite sichtbar');
await p.reload(); await p.waitForSelector('.authcard', { timeout: 60000 }); console.log('Reload nach Logout: weiterhin ausgeloggt');
console.log('Fehler:', errs.length ? errs.join('\n') : 'keine'); await b.close();
