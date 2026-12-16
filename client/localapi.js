// STRYKE – lokale Variante der /api-Routen für Shop, Battle Pass, Missionen, Inventar und Profil.
// Läuft im Browser, wenn kein Spielserver erreichbar ist (z. B. Vercel/statisches Hosting). Nutzt dieselbe Wirtschaftslogik
// wie der Server (server/economy.js), speichert aber nur in diesem Browser. Premium-Zahlung und Mehrspieler bleiben dem Server vorbehalten.
import * as eco from '../server/economy.js';
import { db, flush } from './localdb.js';

const { EcoError } = eco;
export const LOCAL_NAME = 'Spieler';
export const account = () => { const id = Object.keys(db.accounts)[0]; return id ? db.accounts[id] : eco.createAccount(LOCAL_NAME, { local: true }); };
const needServer = what => new EcoError('need_server', `${what} ist nur mit dem Spielserver möglich (Startdatei „Spiel starten“ bzw. npm run play). Dort wird die Zahlung serverseitig bei Stripe bestätigt.`, 503);

export async function handle(method, path, b = {}) {
  const a = account(), P = () => eco.profile(a);
  let res;
  if (method === 'GET' && path === '/me') res = P();
  else if (method === 'POST') {
    switch (path) {
      case '/buy': res = { ...eco.buy(a, b.item, b.rid), profile: P() }; break;
      case '/pack': res = { ...eco.openPack(a, b.pack, b.rid, !!b.token), profile: P() }; break;
      case '/equip': eco.equip(a, b.slot, b.item); res = { profile: P() }; break;
      case '/bp/claim': res = eco.claimBp(a, b.track, b.tier); break;
      case '/bp/claimall': res = eco.claimAllBp(a); break;
      case '/mission/claim': res = eco.claimMission(a, b.id); break;
      case '/challenge/claim': res = eco.claimChallenge(a, b.id); break;
      case '/me/settings': res = { settings: eco.setSettings(a, b.settings, b.reset === true), profile: P() }; break;
      case '/me/avatar': res = { ...eco.setAvatar(a, b.avatar), profile: P() }; break;
      case '/me/name': {
        const n = eco.cleanName(b.name); if (!eco.validName(n) || eco.reservedName(n)) throw new EcoError('bad_name', 'Name: 3–16 Zeichen (Buchstaben, Ziffern, Leerzeichen, _ und -).');
        delete db.names[a.name.toLowerCase()]; a.name = n; db.names[n.toLowerCase()] = a.id; res = { profile: P() }; break;
      }
      case '/pay/checkout': case '/pay/confirm': throw needServer('Der Kauf des Premium Battle Pass');
      default: throw new EcoError('need_server', 'Diese Funktion gibt es nur mit dem Spielserver.', 404);
    }
  } else throw new EcoError('not_found', 'Unbekannte Route.', 404);
  flush(); return res;
}
