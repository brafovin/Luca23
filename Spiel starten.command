#!/bin/bash
# Doppelklick (macOS): startet den Spielserver und öffnet das Spiel im Browser.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then echo "Node.js wurde nicht gefunden. Bitte von https://nodejs.org installieren."; read -r -p "Enter zum Beenden"; exit 1; fi
node scripts/play.mjs
