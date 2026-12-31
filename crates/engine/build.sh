#!/bin/sh
# Compiles the engine to WebAssembly: app/engine/kabto.wasm
# Needs Rust with the target wasm32-unknown-unknown; wasm-opt makes the file smaller when it is there.
set -eu
cd "$(dirname "$0")"
RUSTFLAGS="-C target-feature=+simd128,+bulk-memory" cargo build --release --lib -p kabto-engine --target wasm32-unknown-unknown
mkdir -p ../../app/engine
from=../../target/wasm32-unknown-unknown/release/kabto_engine.wasm
if command -v wasm-opt > /dev/null 2>&1; then
  wasm-opt -O3 --enable-simd --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext --enable-mutable-globals "$from" -o ../../app/engine/kabto.wasm
else
  cp "$from" ../../app/engine/kabto.wasm
fi
ls -l ../../app/engine/kabto.wasm
