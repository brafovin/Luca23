// Voraussetzung: PORT=3102 node server/server.js
// Screenshots des Prop-Viewers: node tools/propshot.mjs <set> <outPrefix> [segments]
import { chromium } from 'playwright';
import fs from 'fs';
const V = new URL('./propview/', import.meta.url).pathname;
const [set, out, seg = '3'] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1400, height: 800 } });
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await p.route('**/client/_propview.*', r => { const u = r.request().url(); r.fulfill({ contentType: u.endsWith('.html') ? 'text/html' : 'text/javascript', body: fs.readFileSync(V + (u.endsWith('.html') ? 'index.html' : 'view.js')) }); });
await p.goto('http://localhost:3102/client/_propview.html'); await p.waitForFunction(() => window.ready, null, { timeout: 30000 });
const r = await p.evaluate(s => window.show(s), set);
const n = +seg, W = r.x / n;
for (let i = 0; i < n; i++) {
  const cx = W * (i + 0.5), sp = W; await p.evaluate(([cx, sp]) => window.view(cx, sp * 0.45 + 0.8, sp * 0.8 + 1.5, cx, 0.6, 0, 38), [cx, sp]);
  await p.screenshot({ path: `${out}_${set}${i}.png` });
}
console.log(JSON.stringify(r.stats)); if (errs.length) console.log('ERR', errs.slice(0, 6));
await b.close();
