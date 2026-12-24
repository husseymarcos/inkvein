#!/bin/sh
set -eu

cd "$(dirname "$0")/.."
ROOT="$PWD/.."

BLOOD="${BLOOD:-$(command -v blood || echo "$HOME/.local/blood/blood")}"
if [ -z "${BLOOD_WASM_LD:-}" ] && [ -x "$HOME/.local/lld-root/usr/lib/llvm-21/bin/wasm-ld" ]; then
  export BLOOD_WASM_LD="$HOME/.local/lld-root/usr/lib/llvm-21/bin/wasm-ld"
fi

(cd "$ROOT" && "$BLOOD" build inkvein.wasm_render_doc --release --opt s --target wasm32-unknown-unknown --emit cdylib -o "$PWD/npm/inkvein.wasm")

rm -rf dist
mkdir -p dist
bun build src/index.ts --outdir dist --format esm --target browser --external "node:fs/promises"
cp src/index.d.ts dist/index.d.ts 2>/dev/null || true
