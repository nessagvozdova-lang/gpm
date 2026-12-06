#!/bin/zsh
set -e
cd -- "$(dirname -- "$0")"
GPM_NODE="$(command -v node || true)"
if [[ -z "$GPM_NODE" ]]; then GPM_NODE="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node"; fi
if [[ ! -x "$GPM_NODE" ]]; then print 'Install Node.js 22.12+ first.'; exit 1; fi
export PATH="$(dirname "$GPM_NODE"):$PATH"
if [[ ! -d node_modules ]]; then
 GPM_PNPM="$(command -v pnpm || true)"
 if [[ -z "$GPM_PNPM" ]]; then GPM_PNPM="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/bin/fallback/pnpm"; fi
 "$GPM_PNPM" install --frozen-lockfile
fi
"$GPM_NODE" scripts/setup-local.mjs
"$GPM_NODE" scripts/generate-client.mjs
"$GPM_NODE" node_modules/prisma/build/index.js migrate deploy
"$GPM_NODE" --env-file=.env --import tsx prisma/seed.ts
print 'Open http://localhost:3000'
"$GPM_NODE" node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3000
