// Headless-Browsertest (Playwright): startet Solo-Match, macht Screenshots, meldet Konsolenfehler
import { chromium } from 'playwright';
const out = process.argv[2] || '/tmp/claude-0/s/106274417752/scratchpad';
const map = process.argv[3] || 'villa';
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--enable-webgl'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
p.on('console', m => { if (['error', 'warning'].includes(m.type())) errs.push(m.type() + ': ' + m.text()); });
p.on('pageerror', e => errs.push('PAGEERROR: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')));
await p.goto('http://localhost:3000/');
await p.waitForTimeout(1500);
await p.screenshot({ path: out + '/menu.png' });
await p.evaluate(m => { localStorage.setItem('fp_map', m); }, map);
await p.reload(); await p.waitForTimeout(800);
await p.fill('#nm', 'Tester');
await p.click('#solo');
await p.waitForTimeout(3000);
await p.screenshot({ path: out + '/pick.png' });
// Operator wählen & bereit
await p.click('.op:not(.taken)'); await p.waitForTimeout(300); await p.click('#ready');
await p.waitForTimeout(2500);
await p.screenshot({ path: out + '/prep.png' });
console.log('ERRORS:', errs.slice(0, 15).join('\n') || 'keine');
const st = await p.evaluate(() => ({ phase: window.__game.phase, snap: !!window.__game.snap, pos: window.__game.snap && [window.__game.snap.me.x, window.__game.snap.me.y, window.__game.snap.me.z], players: window.__game.players.size }));
console.log(JSON.stringify(st));
await b.close();
