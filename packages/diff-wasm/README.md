# @diffviet/diff-wasm — Rust/WASM diff core (feature #68)

Wraps the Rust [`similar`](https://crates.io/crates/similar) 3.x crate
(Myers / Patience / Histogram, with a deadline) behind `wasm-bindgen`.
The web worker lazy-loads `pkg/` when the WASM engine is selected
(auto/wasm) and falls back to jsdiff when the artifact cannot load —
see ADR-0003. The UI always labels the engine/algorithm that ran.

## API

```js
import init, { diff_lines, version } from './pkg/diff_wasm.js'
await init({ module_or_path: wasmUrl })
const json = diff_lines(left, right, 'patience', 5000)
// {"algorithm":"patience","ops":[{"tag":"equal|delete|insert|replace",
//   "oldStart":0,"oldLen":1,"newStart":0,"newLen":1}, ...],
//  "hunks":[{"oldStart":0,"oldCount":1,"newStart":0,"newCount":1}],
//  "stats":{"added":1,"removed":1,"unchanged":2,"hunks":1}}
```

- `algorithm`: `myers` | `patience` | `histogram` (unknown → throws).
- `deadline_ms`: `0` = none; otherwise `similar` approximates after the
  budget instead of running unbounded on pathological input.
- Line semantics: lines keep their newline during tokenization, so join
  line arrays with a trailing `\n` (the web worker does).
- Default algorithm in the web UI is **patience**: measured fastest and
  stable on repeated-line input; histogram degrades badly there
  (see BENCHMARK.md). All three stay selectable.

## Artifact

`pkg/` is committed so the web app can lazy-load it without a Rust
toolchain in the web build: `diff_wasm_bg.wasm` 428,427 bytes raw
(~85 KB gzip) + 11,571 bytes JS glue + `.d.ts`, built with
`opt-level = "z"`, LTO, `panic = "abort"`.

## Rebuild

```sh
rustup target add wasm32-unknown-unknown
# wasm-bindgen-cli must match the crate version (0.2.130):
# prebuilt binary from https://github.com/wasm-bindgen/wasm-bindgen/releases
# or: cargo install wasm-bindgen-cli --version 0.2.130
./scripts/build.sh            # cargo build + wasm-bindgen --target web
cargo test                    # native unit tests (logic is wasm-free)
node scripts/benchmark.mjs --write   # jsdiff vs WASM -> BENCHMARK.md
```

Note: `similar`'s deadline needs the `wasm32_web_time` feature on
wasm32 (std `Instant` panics there); `Cargo.toml` enables it only for
that target.
