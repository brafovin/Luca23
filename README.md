# FRACTURE POINT

Taktischer 5-gegen-5-Multiplayer-Shooter im Browser (First Person, Three.js) mit autoritativem Node.js-Server.
Angreifer (**VANGUARD**) gegen Verteidiger (**BASTION**): Drohnen aufklären, Wände aufbrechen, Ziel sichern.

## Starten

```bash
npm install
npm start
```

Dann `http://localhost:3000` öffnen (Chrome/Edge/Firefox, Maus erforderlich).
Mehrspieler: Raum erstellen und den Code weitergeben, oder „Schnellspiel“. „Solo“ startet ein Match gegen Bots.
Leere Plätze füllen Bots; Spieler können jederzeit einen Bot ersetzen.

## Spielprinzip

- Runden: Operator-Wahl → Vorbereitung (Drohnen / Verstärken) → Action (3 min) → Rundenende. Wer zuerst 4 Runden gewinnt; nach Runde 3 wird die Seite gewechselt.
- Angreifer gewinnen durch Eliminierung der Verteidiger oder indem sie 8 s lang ein Ziel besetzen, ohne dass ein Verteidiger darin ist. Verteidiger gewinnen durch Eliminierung oder Ablauf der Zeit.
- Zerstörbare Wände (Verstärkung schützt, Hohlladung bricht sie), Böden, Fenster, Türen und Barrikaden.
- Kameras, Drohnen, Sonar, Störsender, Schockminen, Stolperdraht u. v. m.

## Steuerung

| Taste | Aktion |
|---|---|
| WASD / Shift / Strg bzw. C / Leertaste | Bewegen / Sprinten / Ducken / Springen |
| Linke / rechte Maustaste | Feuern / Zielen |
| R, 1 / 2, V | Nachladen, Waffenwechsel, Nahkampf |
| G / T | Gadget 1 / 2 |
| F | Tür benutzen / Barrikade entfernen |
| B (halten) | Wand verstärken / Barrikade bauen |
| Z | Drohne bzw. Kameras (Q/E: wechseln) |
| Q / E | Lehnen |
| X oder Mausrad | Ping |
| Tab / M / Enter | Scoreboard / Taktikkarte / Teamchat |

## Operatoren

**Angreifer:** RAM (Hohlladung), ORBIT (Sonar), VOLT (EMP), HAVOC (Sprenggranate), SAGE (Stimulator)
**Verteidiger:** BULWARK (Schild), SNARE (Schockmine), ARGUS (Sentry-Kamera), STATIK (Statikstab), NULL (Störsender)

Jeder Operator hat eigene Primär- und Sekundärwaffe sowie zwei Gadgets.

## Maps

- **KESTREL VILLA** – zwei Etagen, Atrium, Garage
- **DOCKSIDE DEPOT** – Lagerhalle, Mezzanine, Bürotrakt
- **HELIX LAB** – Ringkorridor, Serverkern, zwei Treppenhäuser
- **MERIDIAN CAMPUS** – 100×100 m: Hauptgebäude, zwei Flügel, Annex mit Vorstandssaal, Technikring mit Rechenzentrum, Brücke im OG, Parkplatz, Innenhöfe, 87 möblierte Räume, 3 Ziele

Jede Map hat drei Zielbereiche, mehrere Eingänge und vier Überwachungskameras.

## Grafik

PBR-Materialien (Beton, Putz, Backstein, Holz, Metall, Glas, Stein; prozedurale Albedo-/Normal-/Roughness-Maps), Ambient Occlusion (GTAO), Bloom, SMAA/MSAA, dynamische Schatten, Lampenlicht pro Raum, Himmel mit Wolken, Wetter (Goldene Stunde, bewölkt, Regen, Gewitter, Nacht; je Map vorgegeben, in den Einstellungen wählbar), nasse Böden mit Reflexionen, detaillierte Möbel, Waffen und Charaktere. Die Bildrate wird über adaptive Auflösung und Sichtweite stabilisiert. Qualität „Hoch“ aktiviert Ambient Occlusion und MSAA.

## Technik

- `server/` – autoritativer Spielserver (30 Hz), Bots (A\* auf Navigationsgitter), HTTP + WebSocket
- `shared/` – Daten, Welt (AABB-Raster, Zerstörung), Bewegung, Maps, Navigation (wird von Client und Server genutzt)
- `client/` – Rendering (prozedurale Texturen, Schatten, Partikel), Viewmodel mit IK-Armen, HUD, Audio (WebAudio)
- `tools/mapcheck.js` prüft die Maps auf Erreichbarkeit; `tools/selftest.js` ist ein Headless-Test.

## Hosting (Vercel / statisch)

Vercel kann keine dauerhaften WebSocket-Server hosten. `vercel.json` baut deshalb per `scripts/build-static.mjs` ein statisches `public/`-Verzeichnis. Dort läuft die Server-Logik direkt im Browser (**nur Solo gegen Bots**). Für Mehrspieler muss `npm start` auf einem Host mit dauerhaftem Prozess laufen (z. B. eigener Server, Render, Fly.io). Mit `?local` in der URL erzwingt man den lokalen Modus auch lokal.

## Konto, Shop, Battle Pass

Mit `npm start` läuft ein Konto-System (Registrierung/Login im Spiel). Der Server speichert Coins, Level, Inventar, Ausrüstung, Missionen und Battle Pass dauerhaft in `data/db.json` (atomar geschrieben, nicht per HTTP erreichbar, per `FP_DB` verlegbar). Alles Maßgebliche passiert serverseitig: Preise, Quoten, Belohnungen. Der Client kann nur Anfragen stellen.

- **Coins/XP:** nach jeder Runde aus dem autoritativen Rundenergebnis (Sieg 100, Niederlage 50 Coins; XP pro Runde/Abschuss), nur für Spieler, die mitgespielt haben; je Konto+Runde einmal, max. 12 belohnte Runden pro Match. Dazu tägliche Missionen, Herausforderungen und Levelaufstiege.
- **Shop/Packs/Inventar:** `shared/shop.js` ist der Katalog (Skins, Outfits, Anhänger, Emotes, Packs mit offenen Wahrscheinlichkeiten). Jede Kauf-/Pack-Anfrage trägt eine ID (Doppelklick/Wiederholung bucht nie doppelt), Besitz wird serverseitig geprüft; Duplikate aus Packs werden zu Coins.
- **Premium Battle Pass (3,00 €):** Zahlung über Stripe Checkout. Freischaltung nur nach serverseitig verifizierter Zahlung (Webhook mit Signaturprüfung und/oder Abfrage der Sitzung bei Stripe; Betrag, Währung, Produkt, Konto werden geprüft; idempotent).

Umgebungsvariablen für echte Zahlungen (ohne sie bleibt der Pass gesperrt, „Zahlung nicht eingerichtet“):

```bash
STRIPE_SECRET_KEY=sk_live_...        # Stripe Secret Key
STRIPE_WEBHOOK_SECRET=whsec_...      # Signing-Secret des Webhooks
PUBLIC_URL=https://dein-spiel.de     # für die Rückkehr-URL nach der Zahlung
```

Im Stripe-Dashboard einen Webhook auf `https://dein-spiel.de/api/pay/webhook` für `checkout.session.completed` einrichten. Auf statischem Hosting (z. B. Vercel) gibt es keine Konten/Shop – dort läuft nur Solo gegen Bots.

Prüfskripte: `node tools/economycheck.js` (Logik), `BASE=localhost:3000 node tools/awardcheck.js` (Ende-zu-Ende gegen laufenden Server mit `FP_DEBUG=1`).
