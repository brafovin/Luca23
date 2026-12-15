// Dev: Freikamera-Screenshots. usage: node tools/_shot.mjs PORT OUTDIR MAP '[{name,x,y,z,yaw,pitch}]' [weather]
import { chromium } from '/home/user/Luca23/node_modules/playwright/index.mjs';
const [port, out, map, shotsJ, weather] = process.argv.slice(2);
const shots = JSON.parse(shotsJ);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', e => console.log('PAGEERROR', e.message, (e.stack || '').split('\n').slice(1, 3).join('|'))); p.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 300)); });
await p.goto(`http://localhost:${port}/`); await p.evaluate(m => localStorage.setItem('fp_map', m), map); await p.reload(); await p.waitForTimeout(600);
await p.fill('#nm', 'T'); await p.click('#solo');
await p.waitForFunction(() => window.__game && window.__game.world && window.__gfx.W, null, { timeout: 120000 });
await p.evaluate(() => { window.__gfx.settings.quality = 'high'; window.__gfx.applySettings(); });
if (weather) await p.evaluate(w => { window.__gfx.weather.apply(window.__game.world.mapId, w); }, weather);
await p.waitForTimeout(2500);
for (const s of shots) {
  await p.evaluate(s => {
    window.__fc = s; [...document.querySelectorAll('body > *')].forEach(e => { if (e.id !== 'gl' && e.tagName !== 'SCRIPT') e.style.display = 'none'; }); window.__gfx.vmVisible = false; window.__gfx.vmScene.visible = false;
  }, s);
  await p.waitForTimeout(s.wait || 3500);
  await p.screenshot({ path: `${out}/${s.name}.png` });
}
await b.close();
