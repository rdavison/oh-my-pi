#!/bin/sh
# LaunchAgent entrypoint: serve the production build on PORT (default 4173),
# rebuilding first if dist/ has been cleaned.
set -eu
cd "$(dirname "$0")/.."

BUN="${BUN:-$HOME/.bun/bin/bun}"
if [ ! -x "$BUN" ]; then
	BUN="$(command -v bun)"
fi

if [ ! -f dist/index.html ]; then
	"$BUN" run build
fi

exec env NODE_ENV=production PORT="${PORT:-4173}" "$BUN" server.ts
