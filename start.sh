#!/bin/bash
# Linux/macOS: startet den Spielserver und öffnet das Spiel im Browser.
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null 2>&1 || { echo "Node.js wurde nicht gefunden. Bitte von https://nodejs.org installieren."; exit 1; }
exec node scripts/play.mjs
