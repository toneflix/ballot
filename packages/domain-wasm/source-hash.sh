#!/usr/bin/env bash
# Prints one SHA-256 over every input of the Wasm build, so a stale pkg/ can be detected without rebuilding.
set -euo pipefail

cd "$(dirname "$0")/../.."

find packages/domain packages/domain-wasm/src packages/domain-wasm/Cargo.toml packages/domain-wasm/build.sh \
  Cargo.toml Cargo.lock rust-toolchain.toml -type f -not -path '*/target/*' | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -d' ' -f1
