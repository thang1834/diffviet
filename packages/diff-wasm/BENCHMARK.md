# Benchmark — jsdiff vs Rust/WASM (`similar`)

Generated 2026-12-17 by `node packages/diff-wasm/scripts/benchmark.mjs --write`
on Node v24.22.1. Medians after one warmup. WASM times include
JSON serialization of ops/hunks/stats; jsdiff times are `diffArrays` over
pre-split lines. WASM deadline passed: 2000 ms.

Artifact: `pkg/diff_wasm_bg.wasm` 428,427 bytes raw,
`pkg/diff_wasm.js` glue 11,571 bytes. Lazy-loaded by the
web worker only when the WASM engine is selected/available; jsdiff stays
the fallback (ADR-0003).

| Case | Size | jsdiff | WASM Myers | WASM Patience | WASM Histogram |
|---|---:|---:|---:|---:|---:|
| corpus app.log x205 | 23 KB | 1013.3 ms (+615/−615) | 10.4 ms (+615/−615) | 13.0 ms (+615/−615) | 162.4 ms (+615/−615) |
| corpus code.ts x149 | 22 KB | 326.4 ms (+447/−447) | 6.5 ms (+447/−447) | 10.3 ms (+447/−447) | 91.4 ms (+447/−447) |
| corpus data.json x334 | 26 KB | 221.5 ms (+334/−334) | 2.8 ms (+334/−334) | 3.1 ms (+334/−334) | 113.6 ms (+334/−334) |
| corpus table.csv x393 | 27 KB | 612.4 ms (+786/−393) | 86.2 ms (+786/−393) | 6.7 ms (+786/−393) | 578.0 ms (+786/−393) |
| corpus vietnamese.txt x137 | 22 KB | 521.6 ms (+548/−411) | 5.1 ms (+548/−411) | 5.3 ms (+548/−411) | 105.4 ms (+548/−411) |
| synthetic 30k lines, 5% edits | 774 KB | 7431.2 ms (+1500/−1500) | 104.6 ms (+1500/−1500) | 208.0 ms (+1500/−1500) | 2019.3 ms (+28689/−28689) |
| synthetic 100k lines, 5% edits | 2606 KB | 60503.8 ms (+5000/−5000) | 297.7 ms (+5000/−5000) | 619.8 ms (+5000/−5000) | 2080.3 ms (+99297/−99297) |
| pathological repetition 12k lines + moved block | 55 KB | 18.2 ms (+126/−126) | 16.2 ms (+126/−126) | 9.3 ms (+126/−126) | 10.2 ms (+126/−126) |
| moved functions 6k lines (rotate 1000 fns) | 81 KB | 4994.7 ms (+2000/−2000) | 387.1 ms (+2000/−2000) | 79.0 ms (+3000/−3000) | 5.0 ms (+3000/−3000) |

Notes:

- Corpus pairs are the diff-core corpus expanded to ~20 KB with unique
  block markers (same method as `packages/diff-core/scripts/benchmark.mjs`).
- Added/removed counts can differ between algorithms; that is expected
  and why the UI labels the engine/algorithm in use.
- Histogram is excellent on moved blocks (5.0 ms, 2 hunks) but degrades
  on scattered edits over many similar lines: it hits the 2 s deadline
  and the approximation collapses to near-total replace
  (+99,297/−99,297 on synthetic 100k). That is why the web default is
  patience, with histogram/myers selectable per diff.
- Measured on a shared, RAM-constrained machine with other agents
  running; absolute jsdiff numbers varied between runs. The ordering
  (WASM patience/myers ≪ jsdiff on large inputs) was stable.
- Browser numbers will differ from Node; re-measure on a mid-range
  device before changing the default engine.
