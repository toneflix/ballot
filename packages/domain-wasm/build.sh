#!/usr/bin/env bash
# Builds the domain core to WebAssembly and writes the JS bindings into pkg/.
# Paths are remapped so the output is byte-identical on every machine.
set -euo pipefail

cd "$(dirname "$0")/../.."

export RUSTFLAGS="--remap-path-prefix=$PWD=/ballot --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo"

cargo build -p ballot-domain-wasm --release --target wasm32-unknown-unknown
wasm-bindgen target/wasm32-unknown-unknown/release/ballot_domain_wasm.wasm \
  --out-dir packages/domain-wasm/pkg \
  --target web \
  --omit-default-module-path
