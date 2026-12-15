// Debug-Screenshots aus dem Gebäude (teleport via FP_DEBUG)
import { chromium } from 'playwright';
const out = process.argv[2]; const map = process.argv[3] || 'villa';
const shots = JSON.parse(process.argv[4] || '[]'); // [{pos:[x,y,z], yaw, pitch, name}]
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', e => console.log('PAGEERROR', e.message)); p.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
await p.goto('http://localhost:3000/'); await p.evaluate(m => localStorage.setItem('fp_map', m), map); await p.reload(); await p.waitForTimeout(600);
await p.fill('#nm', 'T'); await p.click('#solo'); await p.waitForTimeout(2000);
await p.click('.op:not(.taken)'); await p.waitForTimeout(200); await p.click('#ready'); await p.waitForTimeout(1500);
for (const s of shots) {
  await p.evaluate(s => { const g = window.__game; g.net.send({ t: 'dbg', pos: s.pos }); g.yaw = s.yaw || 0; g.pitch = s.pitch || 0; if (s.keys) for (const k of s.keys) g.keys[k] = true; if (s.act) g.actQ.push(...s.act); }, s);
  await p.waitForTimeout(s.wait || 900);
  await p.screenshot({ path: `${out}/${s.name}.png` });
  await p.evaluate(s => { const g = window.__game; if (s.keys) for (const k of s.keys) g.keys[k] = false; }, s);
}
await b.close();
