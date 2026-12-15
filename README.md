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
