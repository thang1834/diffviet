#!/bin/sh
# Rebuild pkg/ (committed artifact) from the Rust crate.
# Requires: rustup target wasm32-unknown-unknown, wasm-bindgen-cli 0.2.130
# on PATH (matching the wasm-bindgen crate pin in Cargo.toml).
set -eu
cd "$(dirname "$0")/.."
cargo build --release --target wasm32-unknown-unknown
wasm-bindgen --target web --out-dir pkg --out-name diff_wasm \
  target/wasm32-unknown-unknown/release/diff_wasm.wasm
ls -la pkg
