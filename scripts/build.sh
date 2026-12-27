#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")/.."
source .tools/env
mkdir -p .work
if ! command -v bun >/dev/null; then
  echo 'Missing Bun 1.5.0. Install it or place the binary in .tools/bin.' >&2
  exit 1
fi
if [[ ! -x engine/node_modules/.bin/vite ]]; then
 (cd engine && bun install --frozen-lockfile)
fi
if [[ ! -f engine/packages/vue/dist/index.js || ! -f engine/packages/core/dist/index.js || "${STAGE_REBUILD_PACKAGES:-0}" == 1 ]]; then
 (cd engine && bun run build:packages)
fi
if [[ ! -d node_modules/quickjs-emscripten-core || ! -d node_modules/@visioncortex/vtracer || ! -d node_modules/pdfjs-dist || ! -d node_modules/mathjax-full ]]; then npm ci --omit=optional; fi
node scripts/tex-assets.mjs
node scripts/pdf-assets.mjs
node scripts/trace-assets.mjs
node scripts/typescript-assets.mjs
if [[ "${STAGE_BASE_FONTS:-0}" != 1 ]]; then
 zsh scripts/fonts.sh
fi
if [[ ! -f mac/node_modules/electron/install.js || ! -d mac/node_modules/@electron/packager ]]; then
 (cd mac && npm ci)
fi
if [[ ! -x mac/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron ]]; then
 node mac/node_modules/electron/install.js
fi
if [[ "${STAGE_NO_MODEL:-1}" == 0 ]]; then
 zsh scripts/assistant.sh
fi
(cd engine && VITE_OPENPENCIL_CLOUD=off VITE_OPENPENCIL_FEEDBACK=off bun run vite build --mode stage)
node scripts/stage-mcp.mjs
node mac/build.mjs
