#!/usr/bin/env bash
# Builds the domain core to WebAssembly and writes the JS bindings into pkg/.
# Records a hash of the build inputs in pkg/source.sha256 so CI can tell when pkg/ is stale.
set -euo pipefail

cd "$(dirname "$0")/../.."

export RUSTFLAGS="--remap-path-prefix=$PWD=/ballot --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo"

cargo build -p ballot-domain-wasm --release --target wasm32-unknown-unknown
wasm-bindgen target/wasm32-unknown-unknown/release/ballot_domain_wasm.wasm \
  --out-dir packages/domain-wasm/pkg \
  --target web \
  --omit-default-module-path

bash packages/domain-wasm/source-hash.sh > packages/domain-wasm/pkg/source.sha256
