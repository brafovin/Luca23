// Nahaufnahme: node tools/propfocus.mjs <set> <kind> <out.png> [angle] [dist] [height]
import { chromium } from 'playwright';
import fs from 'fs';
const V = new URL('./propview/', import.meta.url).pathname;
const [set, kind, out, ang = '0.6', dist = '6', hy = '1.2'] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1400, height: 800 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.route('**/client/_propview.*', r => { const u = r.request().url(); r.fulfill({ contentType: u.endsWith('.html') ? 'text/html' : 'text/javascript', body: fs.readFileSync(V + (u.endsWith('.html') ? 'index.html' : 'view.js')) }); });
await p.goto('http://localhost:3102/client/_propview.html'); await p.waitForFunction(() => window.ready);
await p.evaluate(s => window.show(s), set); await p.evaluate(([k, a, d, h]) => window.focus(k, +a, +d, +h), [kind, ang, dist, hy]);
await p.screenshot({ path: out }); if (errs.length) console.log(errs); await b.close();
