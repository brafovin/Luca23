// Headless-Test: verbindet sich als Spieler, lässt Bots spielen und protokolliert den Ablauf
import WebSocket from 'ws';
const url = process.env.URL || 'ws://localhost:3000';
const secs = +(process.argv[2] || 60);
const ws = new WebSocket(url);
let me = 0, seq = 0, phase = '', kills = 0, shots = 0, evs = {}, lastSnap = null, t0 = Date.now(), side = -1;
ws.on('open', () => { ws.send(JSON.stringify({ t: 'solo', name: 'Tester', map: process.argv[3] || 'villa' })); });
ws.on('message', d => {
  const m = JSON.parse(d);
  if (m.t === 'welcome') me = m.id;
  else if (m.t === 'phase') { phase = m.phase; console.log(((Date.now() - t0) / 1000).toFixed(1) + 's phase', m.phase, 'dur', m.dur, 'round', m.round, JSON.stringify(m.score)); }
  else if (m.t === 'picks') { const mine = m.picks.find(p => p.id === me); if (mine) { side = mine.side; } }
  else if (m.t === 'roundend') console.log('  ROUNDEND win side', m.winSide, m.reason, JSON.stringify(m.score));
  else if (m.t === 'matchend') { console.log('MATCHEND', JSON.stringify(m.score)); process.exit(0); }
  else if (m.t === 'ev') for (const e of m.e) { evs[e.e] = (evs[e.e] || 0) + 1; if (e.e === 'kill') kills++; }
  else if (m.t === 'snap') lastSnap = m;
  else if (m.t === 'error') console.log('ERR', m.msg);
});
let pickSent = false;
setInterval(() => {
  if (phase === 'pick' && !pickSent) { pickSent = true; ws.send(JSON.stringify({ t: 'pick', op: side === 0 ? 'ram' : 'bulwark' })); ws.send(JSON.stringify({ t: 'ready' })); }
  if (phase !== 'pick') pickSent = false;
  if (!lastSnap) return;
  ws.send(JSON.stringify({ t: 'in', c: [{ s: ++seq, dt: 0.033, f: 0, r: 0, yaw: 0, pitch: 0, b: 0, a: [] }] }));
}, 33);
setTimeout(() => { console.log('events', JSON.stringify(evs), 'kills', kills); if (lastSnap) console.log('players', lastSnap.n.length, 'alive', lastSnap.n.filter(p => p.f & 1).length, 'me', JSON.stringify(lastSnap.me).slice(0, 300)); process.exit(0); }, secs * 1000);
