#!/bin/bash
# Restarts by itself when api/index.tsx changes, and open tables carry on.
# Starts the 56 table on this Mac and opens it in the browser. Double-click it, or run ./start.command
cd "$(dirname "$0")" || exit 1
# Your own settings, if you have made this file from env/env.sample.
if [ -f env/env.dev ]; then set -a; . ./env/env.dev; set +a; fi
export PORT="${PORT:-5656}"
if curl -s "http://localhost:$PORT/health" | grep -q ok; then open "http://localhost:$PORT"; exit 0; fi
if command -v bun >/dev/null; then run=(bun)
elif [ -x "$HOME/.bun/bin/bun" ]; then run=("$HOME/.bun/bin/bun")
elif command -v npx >/dev/null; then run=(npx -y bun@1.5)
else echo "This needs Bun. Install it from https://bun.sh, then run this again."; read -r -p "Press Return to close. "; exit 1; fi
(for _ in $(seq 60); do sleep 1; curl -s "http://localhost:$PORT/health" >/dev/null && { open "http://localhost:$PORT"; break; }; done) &
[ -d node_modules/mongodb ] || "${run[@]}" install --frozen-lockfile --production || { read -r -p "The two libraries could not be fetched. Check the internet connection, then press Return. "; exit 1; }
echo "Keep this window open while you play. Press Control-C to stop the game."
"${run[@]}" --watch api/index.tsx
