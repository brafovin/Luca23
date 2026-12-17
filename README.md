# STRYKE

Taktischer 5-gegen-5-Multiplayer-Shooter im Browser (First Person, Three.js) mit autoritativem Node.js-Server.
Angreifer (**VANGUARD**) gegen Verteidiger (**BASTION**): Drohnen aufklären, Wände aufbrechen, Ziel sichern.

## Starten

**Ein Klick, ohne Terminal-Eingabe:**

| System | Datei |
|---|---|
| Windows | `Spiel starten.bat` (Doppelklick) |
| macOS | `Spiel starten.command` (Doppelklick) |
| Linux | `./start.sh` |
| überall | `npm run play` |

Der Starter installiert fehlende Pakete, startet den Spielserver selbst, wartet bis er antwortet und öffnet den Browser auf `http://localhost:3000`. Läuft der Server schon, öffnet er nur den Browser. Voraussetzung ist Node.js ab Version 18. `Strg+C` im Fenster beendet den Server.

**Konfiguration:** Einstellungen wie die Stripe-Schlüssel stehen in der Datei `.env` im Projektordner (Vorlage: `.env.example`). Der Server liest sie bei jedem Start – auch bei `npm run play`, `npm start` und `Spiel starten`. Mit echten Umgebungsvariablen (z. B. auf einem Server) gehen dieselben Namen; gesetzte Umgebungsvariablen haben Vorrang vor `.env`. Die Datei `.env` ist von Git ausgeschlossen und darf nie veröffentlicht werden.

`npm start` startet weiterhin nur den Server (für Hosting). Die `index.html` per Doppelklick zu öffnen funktioniert nicht und zeigt einen Hinweis.

**Lokaler Modus:** Ist kein Spielserver erreichbar (z. B. auf Vercel oder statischem Hosting) oder steht `?local` in der URL, laufen Shop, Battle Pass, Missionen und Inventar im Browser selbst. Der Stand liegt nur in diesem Browser (`localStorage`), ist nicht manipulationssicher und hat kein Konto. Premium-Pass (Stripe) und Mehrspieler brauchen den Spielserver. Mit Server gelten Konten und serverseitige Speicherung wie unten beschrieben.

Test des Starters und aller API-Endpunkte: `node tools/startcheck.js`.

Mehrspieler: Raum erstellen und den Code weitergeben, oder „Schnellspiel“. „Solo“ startet ein Match gegen Bots.
Leere Plätze füllen Bots; Spieler können jederzeit einen Bot ersetzen.


## Startseite (Landingpage)

Die offizielle Startseite von STRYKE ist Teil dieses Projekts (kein zweites Projekt): `client/site/` (`landing.html`, `site.css`, `site.js`, `img/`, `impressum.html`, `datenschutz.html`).

| Adresse | Inhalt |
|---|---|
| `/` | Landingpage (Hero, Das Spiel, Maps, Features, News, Community, Abschluss, Footer) |
| `/play` | das Spiel (`JETZT SPIELEN`) |
| `/play?auth=login`, `/play?auth=register` | Spiel mit geöffneter Anmeldung bzw. Registrierung (verwendet das vorhandene Konto-System) |
| `/play?join=CODE` | tritt nach der Anmeldung automatisch der Gruppe bei (Eingabefeld „Gruppen-Code“ auf der Startseite) |
| `/impressum`, `/datenschutz` | Rechtstexte (siehe unten) |

Die Startseite fragt `/api/status` und `/api/me` ab: Angemeldete Spieler sehen „Name · Profil“ statt „Login / Registrieren“. Ohne Spielserver (statisches Hosting) wird daraus „Spielen“ (lokaler Modus). Die Bilder sind echte Screenshots aus dem Spiel; neu aufnehmen kann man sie mit Playwright (Kameras per `gfx.camera` setzen). Auf Vercel baut `scripts/build-static.mjs` `/` = Startseite und `/play` = Spiel (`cleanUrls` in `vercel.json`).

**Vor dem Livegang ausfüllen:** In `impressum.html` und `datenschutz.html` sind orange markierte Felder (Name, Anschrift, E-Mail, Hosting, E-Mail-Dienst). Ohne diese Angaben ist die Seite rechtlich nicht vollständig. Die Texte beschreiben, was das Spiel tatsächlich speichert, ersetzen aber keine Rechtsberatung.

Test aller Verlinkungen: `PORT=3300 node server/server.js`, dann `BASE=http://localhost:3300 node tools/sitecheck.js`.

## Einstellungen

Menü → ⚙ oder Pause → „Einstellungen“ (Tabs): **Steuerung**, **Maus & Kamera**, **Grafik**, **Audio**.

- **Tastenbelegung:** Jede Aktion (Bewegung, Springen, Ducken, Schießen, Zielen, Nachladen, Waffen, Gadgets, Benutzen, Drohne, Ping, Emote, Chat, Scoreboard, Taktikkarte …) hat zwei Belegungen; auch Maustasten sind möglich. Klick auf das Feld, dann Taste drücken; `Esc` bricht ab, `Rücktaste` entfernt. Belegte Tasten werden getauscht, `Esc`/`F5`/`F11`/`F12` sind gesperrt. Anzeigen im Spiel (Gadget-Leiste, Hinweise, Drohnen-Hilfe) zeigen die eigenen Tasten.
- **Maus & Kamera:** Gesamtempfindlichkeit, horizontal und vertikal getrennt, Zielempfindlichkeit, Kamera-Drehgeschwindigkeit für Drohne und Kameras, Sichtfeld, Y-Achse invertieren.
- **Grafik:** Qualität, Wetter, Vollbild (auch F11; ist es gespeichert, startet es nach dem ersten Klick wieder im Vollbild – Browser erlauben es nur nach einer Eingabe).
- **Audio:** Soundlautstärke (Effekte) und Musiklautstärke getrennt. Die Musik ist prozedural (Menü ruhig, im Match mit Puls).
- **„Standard wiederherstellen“** setzt alles zurück. Jede Änderung wirkt sofort.
- **Speicherung:** Browser (`localStorage`) und – bei angemeldeten Spielern – im Konto auf dem Server (`POST /api/me/settings`, geprüft in `shared/settings.js`: Wertebereiche, nur bekannte Tasten/Aktionen, nichts anderes wird übernommen). Nach der Anmeldung auf einem anderen Gerät gelten die Kontoeinstellungen. Test: `BASE=http://localhost:3300 node tools/settingscheck.js`.

## Bots und Balance

- **Lebenspunkte:** alle Operatoren haben ×1,5 (`HP_SCALE` in `shared/data.js`); Bots im Team eines Menschen zusätzlich +20 %.
- **Mitspieler (Bots im Team eines Menschen):** zielen und reagieren besser, gehen als Rudel mit dem Menschen vor (Begleitschutz, kein Vorpreschen), unterstützen Mitspieler in Bedrängnis, nutzen gemeldete Gegnerpositionen (Mensch, Drohnenmarkierungen, andere Bots) und gehen bei Beschuss, geringer Gesundheit oder Nachladen in Deckung (nahe Position ohne Sichtlinie zum Gegner).
- **Gegner:** reagieren erst nach 0,3–0,8 s, drehen langsamer, haben ein engeres Sichtfeld und einen Zielfehler, der mit Entfernung, eigener und fremder Bewegung wächst und nur langsam abklingt – sie zielen nicht sofort perfekt. Die Feinabstimmung steht in `BALANCE` (`server/bot.js`, getrennt nach Angriff/Verteidigung).
- **Startpunkte:** Angreifer bevorzugt ohne Sichtlinie zu den Verteidiger-Startpunkten, zufällige Reihenfolge; Verteidiger an zufälligen, nie doppelten Punkten und mit Blick zum Angreifer-Zugang.
- Wegsuche ist begrenzt (eine pro Server-Tick, siehe Abschnitt Performance), die Balance lässt sich mit einer Simulation ohne Netzwerk prüfen (Raum direkt mit Bots laufen lassen).

## Karten-Ausstattung und Kollisionen

- **Aufräumen beim Aufbau** (`World._sanitize`, `shared/world.js`, Server und Client identisch, deterministisch – nach jedem Neustart dieselbe Karte): Wandobjekte (Feuerlöscher, Bilder, Whiteboards, Fernseher, Uhren, Poster) werden mit der Rückseite an eine freie Wandfläche gesetzt – nie auf Türen oder Fenster; Feuerlöscher bevorzugt in Gängen. Sich überlagernde oder doppelte feste Möbel werden entfernt (das kleinere weicht), Türbereiche (1 m davor/dahinter) und Treppen samt Podesten bleiben frei. Entfernte Möbel sind weder sichtbar noch solide (`hidden`); die Box-Indizes bleiben unverändert.
- **Navigation/Bewegung:** Bots laufen Türen durch die Mitte, auf Treppen nur über die Stufen; das Navigationsnetz rechnet mit der echten Spielerkapsel (Radius 0,3, Kopf 2,05 m). Campus-Türen sind 1,2 m breit.
- **Prüfungen:** `node tools/mapaudit.js` (Ausstattung, deterministisch), `node tools/walkcheck.js` (echte Spielerbewegung von Punkt zu Punkt, alle Türen offen: darf nirgends hängen bleiben), `node tools/mapcheck.js` (Erreichbarkeit, Türen, Props in Wänden). Zusammen: `npm run check`.
- Unsichtbare Kollisionen gibt es nur am Kartenrand und als Eingangssperren der Vorbereitungsphase; die Hitboxen der Möbel entsprechen den sichtbaren Modellen.

## Rundenablauf und Vorbereitungsphase (15 Sekunden)

Jede Runde läuft in genau drei Phasen, alle vom Server gesteuert (`Room.tick`, Phasenzeiten in `RULES`, `shared/data.js`):

1. **Operator-Auswahl** (`pickTime`, 14 s, Pause für alle bis zum Klick auf „Bereit“ oder Ablauf)
2. **Vorbereitung** (`warmTime`, genau 15 s): alle Spieler (und Bots) stehen im Freien und können sich frei bewegen und springen. Alle Gebäudeeingänge sind gesperrt, Waffen, Schaden, Gadgets und Geräte sind aus.
3. **Kampfrunde** (`actionTime`, 180 s): sofort nach der Vorbereitung. Gebäude sind frei, die Bewegung bleibt bis zum Rundenende frei. Verteidiger verstärken Wände jetzt in der Kampfrunde (`B`), Angreifer starten Drohnen mit `Z`.

Es gibt keine zweite Vorbereitungsphase und keinen weiteren Countdown danach. Der Server schickt die Restzeit mit jedem Snapshot, deshalb ist der Countdown für alle synchron; wer später beitritt, bekommt die verbleibende Zeit und die Sperren.

Eingangssperren: `World._buildGates()` legt in jedem Durchgang zwischen Außenbereich und überdachtem Gebäude eine Sperre an, `{ e: 'gt', on }` schaltet alle gleichzeitig (Server und Client nutzen dieselbe Kollision). Am Ende der Vorbereitung gehen die Angreifer an ihre Startpunkte, die Verteidiger ins Gebäude.

Test: `PORT=3300 FP_DEBUG=1 node server/server.js`, dann `URL=ws://localhost:3300 node tools/warmcheck.js [karte]`.

## Gruppen und Matchmaking

- **Gruppe erstellen**: eigener, eindeutiger 4-stelliger Code (ohne verwechselbare Zeichen 0/O/1/I). Freunde treten über „Gruppe beitreten“ bei (Groß-/Kleinschreibung egal). Freunde landen standardmäßig im selben Team.
- **Gruppenleiter** wählt Karte und startet; er kann Mitglieder entfernen (✕) und die Leitung übergeben (★). Teamwechsel kann jeder. Maximal 10 Spieler, 5 pro Team; verlässt der Leiter die Gruppe, übernimmt ein anderes Mitglied. Beim Start gelangen alle Mitglieder gemeinsam ins Match, freie Plätze füllen Bots auf.
- **Matchmaking**: öffentliche Suchlobbys (nie private Gruppen). Es startet nach 12 s automatisch oder sofort bei voller Lobby. Nach dem Match bleiben die Spieler als Gruppe zusammen.
- Schutz: Doppelklick-/Spam-Sperre beim Erstellen/Beitreten, ein Spieler ist nie in zwei Räumen, ein Konto nie doppelt (meldet es sich in einem zweiten Fenster an, wird die ältere Verbindung aus der Gruppe genommen), `leave` verlässt die Gruppe ohne die Verbindung zu schließen (Leitung geht automatisch weiter, leere Gruppen werden aufgelöst), höchstens 300 gleichzeitige Räume. Solo-Räume sind nicht per Code beitretbar.

Im lokalen Modus (ohne Spielserver) funktionieren eigene Gruppe und Matchmaking mit Bots im Browser, Beitreten per Code braucht den Server. Test: `URL=ws://localhost:3300 node tools/groupcheck.js` (inkl. gleichzeitiger Beitritte auf den letzten Platz, Leiterwechsel, Auflösen, Doppelanmeldung).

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

Mit `npm start` läuft ein Konto-System (Registrierung/Login im Spiel, Abschnitt „Benutzerkonten“ unten). Der Server speichert Coins, Level, Inventar, Ausrüstung, Missionen und Battle Pass dauerhaft in `data/db.json` (atomar geschrieben, nicht per HTTP erreichbar, per `FP_DB` verlegbar). Alles Maßgebliche passiert serverseitig: Preise, Quoten, Belohnungen. Der Client kann nur Anfragen stellen.

- **Coins/XP:** nach jeder Runde aus dem autoritativen Rundenergebnis (Sieg 100, Niederlage 50 Coins; XP pro Runde/Abschuss), nur für Spieler, die mitgespielt haben; je Konto+Runde einmal, max. 12 belohnte Runden pro Match. Dazu tägliche Missionen, Herausforderungen und Levelaufstiege.
- **Shop/Packs/Inventar:** `shared/shop.js` ist der Katalog (Skins, Outfits, Anhänger, Emotes, Packs mit offenen Wahrscheinlichkeiten). Jede Kauf-/Pack-Anfrage trägt eine ID (Doppelklick/Wiederholung bucht nie doppelt), Besitz wird serverseitig geprüft; Duplikate aus Packs werden zu Coins.
- **Premium Battle Pass (3,00 €):** einmalige Zahlung über Stripe Checkout, keine Abo-Verlängerung. Freigeschaltet wird nur nach einer Zahlung, die der **Server selbst** bei Stripe bestätigt hat (Abfrage der Sitzung bei der Rückkehr und/oder Webhook mit Signaturprüfung). Betrag (3,00 €), Währung, Produkt und Konto werden hart geprüft, die Buchung ist idempotent (Doppelklick, Webhook + Rückkehr, Wiederholung), und `bp.premium` steht dauerhaft in `data/db.json`. Der Client kann nichts freischalten; ohne Stripe-Konfiguration bleibt der Pass gesperrt und das Spiel sagt das ehrlich.

### Premium Battle Pass einrichten (Stripe)

1. **Stripe-Konto:** auf <https://dashboard.stripe.com> registrieren. Zum Ausprobieren im Dashboard oben auf **Testmodus** stehen lassen.
2. **Secret Key:** Entwickler → API-Schlüssel → „Geheimer Schlüssel“ kopieren (`sk_test_…`, später `sk_live_…`). Nie in den Client oder ins Repository.
3. **`.env` anlegen:** `.env.example` nach `.env` kopieren und eintragen:
   ```bash
   STRIPE_SECRET_KEY=sk_test_...
   PUBLIC_URL=http://localhost:3000        # Adresse, unter der Spieler das Spiel erreichen (Live: https://dein-spiel.de)
   STRIPE_WEBHOOK_SECRET=whsec_...         # siehe Schritt 4
   ```
4. **Webhook (empfohlen):** Er schaltet den Pass auch frei, wenn der Spieler nach der Zahlung den Browser schließt.
   - *Lokal testen:* Stripe CLI installieren (<https://stripe.com/docs/stripe-cli>), `stripe login`, dann `stripe listen --forward-to localhost:3000/api/pay/webhook`. Die ausgegebene `whsec_…` als `STRIPE_WEBHOOK_SECRET` eintragen.
   - *Live:* Dashboard → Entwickler → Webhooks → Endpunkt `https://dein-spiel.de/api/pay/webhook`, Ereignisse `checkout.session.completed` und `checkout.session.async_payment_succeeded`; das „Signing secret“ eintragen.
5. **Neu starten:** `npm run play`. In der Konsole muss stehen: `[zahlung] Stripe aktiv (Testmodus …)`. Steht dort „Premium-Kauf AUS“, nennt die Zeile den fehlenden Wert.
6. **Testkauf:** anmelden → Battle Pass → „Premium freischalten“ → „Weiter zur Zahlung“ → Testkarte `4242 4242 4242 4242` (beliebiges Datum in der Zukunft, beliebige CVC). Danach landet man wieder im Spiel, der Pass ist aktiv.
7. **Live gehen:** Stripe-Konto aktivieren (Firmen-/Bankdaten), Live-Schlüssel (`sk_live_…`) und Live-Webhook eintragen, `PUBLIC_URL=https://…` setzen (Pflicht, https), Impressum/Datenschutz (`client/site/`) ausfüllen, Server neu starten. Der Server verweigert Live-Zahlungen ohne https-`PUBLIC_URL`.

Fehlersuche: Die Serverkonsole nennt Stripe-Fehler (`[zahlung] Stripe-Fehler …`, z. B. ungültiger Schlüssel). `GET /api/status` zeigt `pay`, `payMode` (`test`/`live`) und `webhook`. Rückkehr-Adresse nach der Zahlung ist `/play?pay=success&session_id=…`.

Tests ohne echtes Geld (Stripe-Simulator): `node tools/paycheck.js` (Server-Ablauf, Manipulationsversuche, Neustart) und `node tools/payui.mjs` (Browser: Button → Zahlungsseite → Rückkehr → Freischaltung).

## Benutzerkonten (Registrierung, Anmeldung, Sicherheit)

Alles läuft serverseitig in `server/auth.js` (Logik), `server/api.js` (HTTP-Routen), `server/mail.js` (E-Mails) und `server/db.js` (Speicher). Nach dem Login landet man im Hauptmenü mit 3D-Lobby; dort hängen Coins, Shop, Inventar, Skins, Battle Pass, Missionen und Profil am selben Konto.

- **Registrierung:** Benutzername, E-Mail, Passwort, Passwort bestätigen. Live-Prüfung des Benutzernamens (`GET /api/check-name`), E-Mail-Format, Passwort-Richtlinie (mind. 8 Zeichen, keine Allerwelts-Passwörter, nicht Benutzername/E-Mail enthalten). Ist die E-Mail schon registriert, sieht der Anfragende dieselbe Antwort wie bei Erfolg; nur der Besitzer der Adresse erhält einen Hinweis (kein Konten-Orakel).
- **E-Mail-Bestätigung:** Link `/play?verify=TOKEN` (48 h, einmal verwendbar). Mit echtem Mailversand ist die Bestätigung vor dem ersten Login Pflicht.
- **Anmeldung:** E-Mail + Passwort, „Eingeloggt bleiben“ (30 Tage gleitend, sonst Sitzungs-Cookie mit 12 h Inaktivität, absolut max. 90 Tage), „Passwort vergessen“ (`/?reset=TOKEN`, 1 h, einmal verwendbar, beendet alle Sitzungen), Passwort ändern, Geräteliste, einzelne/alle Sitzungen beenden. Altkonten ohne E-Mail melden sich mit dem Benutzernamen an und können im Profil eine E-Mail hinterlegen; ihr Passwort-Hash wird beim nächsten Login automatisch auf die neuen Parameter angehoben.
- **Profil:** Profilbild (12 Vektor-Avatare), Level/XP, Coins, Matches gewonnen/verloren und Siegquote (nur reguläre Matchenden, nur wer mindestens 2 Runden aktiv mitgespielt hat), Runden, Abschüsse, ausgerüstete Skins, Inventar, Battle-Pass-Stufe.
- **Passwörter:** scrypt (N=32768, r=8, p=1, 16-Byte-Salt, Parameter im Datensatz), asynchron im Thread-Pool, damit der Spielserver nicht blockiert. Nie im Klartext gespeichert oder geloggt.
- **Sitzungen:** Zufalls-Token nur als `HttpOnly; SameSite=Strict`-Cookie (mit `Secure`/`__Host-`-Präfix über HTTPS); in der Datenbank liegt nur der SHA-256-Hash. Es gibt kein Token in `localStorage`/JavaScript. Das Spiel-WebSocket meldet sich mit einem 30-Sekunden-Einmal-Ticket an (`POST /api/ws-ticket`); beim Abmelden/Passwortwechsel werden offene Verbindungen sofort abgemeldet. WebSocket-Verbindungen fremder Origins werden abgelehnt.
- **Schutz vor Angriffen:** pro Kennung (auch für unbekannte E-Mails, identisch) Sperre nach 5 Fehlversuchen mit wachsender Wartezeit (5 min bis 1 h) – das kann theoretisch einen Nutzer aussperren, der gezielt angegriffen wird, ist aber der übliche Kompromiss; zusätzlich IP-Limits (Login, Registrierung, Mails, Namensprüfung), gleiche Rechenzeit für unbekannte Konten, CSRF-Schutz (Header `X-FP` + Origin-Prüfung bei jedem schreibenden Aufruf), Sicherheits-Header, Konto-ID kommt nie vom Client (jede Route arbeitet auf dem Konto der Sitzung).
- **Datenbank:** `data/db.json` – JSON-Datei, atomar geschrieben (tmp+fsync+rename), Rechte `0600`, rollierendes Backup `db.json.bak`, wird bei beschädigter Hauptdatei daraus wiederhergestellt (ohne Backup startet der Server absichtlich nicht, statt Konten zu überschreiben). Das ist **keine SQL-Datenbank** und reicht für einen Server-Prozess; für mehrere Instanzen oder große Spielerzahlen sollte der Speicher durch PostgreSQL/SQLite ersetzt werden.

Betrieb (Umgebungsvariablen):

```bash
SMTP_URL=smtps://user:pass@smtp.example.com   # Mailversand (nodemailer). Ohne: Mails werden NICHT versendet, nur in data/outbox.log geschrieben
MAIL_FROM="STRYKE <no-reply@dein-spiel.de>"
FP_BASE_URL=https://dein-spiel.de             # Pflicht mit SMTP: Basis für Links in Mails (nie aus dem Host-Header gebaut)
FP_TRUST_PROXY=1                              # hinter Reverse-Proxy: echte Client-IP aus X-Forwarded-For (sonst teilen sich alle die Proxy-IP)
FP_COOKIE_SECURE=1                            # Secure-Cookie erzwingen (bei HTTPS-Terminierung im Proxy ohne X-Forwarded-Proto)
FP_REQUIRE_VERIFIED=0|1                       # Bestätigung vor Login erzwingen (Standard: an, sobald SMTP_URL gesetzt ist)
FP_ALLOWED_ORIGINS=https://andere-domain.de   # weitere erlaubte WebSocket-Origins (kommagetrennt)
FP_DB=/pfad/db.json   FP_OUTBOX=/pfad/outbox.log
```

Ohne `SMTP_URL` ist das Konto-System ein Entwicklungsmodus: Registrierung und Login funktionieren, aber Bestätigungs- und Reset-Links stehen nur in `data/outbox.log` auf dem Server (die Oberfläche weist darauf hin). Für Passwort-Reset in einem echten Betrieb ist ein Mailserver nötig. Nicht enthalten: Konto löschen, E-Mail-Adresse ändern (nur nachtragen), Zwei-Faktor-Anmeldung.

Prüfskripte: `node tools/authcheck.js` (startet eigene Server-Prozesse; prüft Registrierung, Bestätigung, Cookies, CSRF, Sperre, Reset, Sitzungen, Konto-Trennung, WebSocket-Ticket, Migration von Altkonten), `node tools/economycheck.js`, `BASE=localhost:3000 node tools/awardcheck.js` (Ende-zu-Ende gegen laufenden Server mit `FP_DEBUG=1`), `tools/authui.mjs` (Browser-Test der Oberfläche).

Prüfskripte: `node tools/economycheck.js` (Logik), `BASE=localhost:3000 node tools/awardcheck.js` (Ende-zu-Ende gegen laufenden Server mit `FP_DEBUG=1`).
