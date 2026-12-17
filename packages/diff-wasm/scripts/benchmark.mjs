// Benchmark: jsdiff (current engine) vs Rust/WASM similar (#68, ADR-0003).
// Run: node packages/diff-wasm/scripts/benchmark.mjs [--write]
// Corpus pairs come from packages/diff-core/corpus (expanded to ~20 KB
// with unique block markers, same as diff-core's benchmark), plus
// synthetic large and pathological-repetition cases. Times are medians;
// WASM numbers include JSON serialization of ops/hunks/stats, jsdiff
// numbers are diffArrays over pre-split lines (its cheapest entry point),
// so the comparison is conservative for WASM.
import { readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { diffArrays } from 'diff'

const here = dirname(fileURLToPath(import.meta.url))
const pkgDir = join(here, '..', 'pkg')
const corpusDir = join(here, '..', '..', 'diff-core', 'corpus')

const wasm = await import(join(pkgDir, 'diff_wasm.js'))
await wasm.default({ module_or_path: readFileSync(join(pkgDir, 'diff_wasm_bg.wasm')) })

const splitLines = text => (text === '' ? [] : text.replace(/\n$/, '').split('\n'))
const joinLines = lines => (lines.length ? `${lines.join('\n')}\n` : '')

function median(values) {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

function timeIt(fn, runs) {
  fn() // warmup
  const times = []
  let result
  for (let i = 0; i < runs; i++) {
    const start = performance.now()
    result = fn()
    times.push(performance.now() - start)
  }
  return { ms: median(times), result }
}

const cases = []

// Corpus pairs expanded like packages/diff-core/scripts/benchmark.mjs.
const TEXT_EXT = ['.txt', '.ts', '.json', '.csv', '.log', '.md']
for (const name of readdirSync(corpusDir).filter(n => n.includes('-left.') && TEXT_EXT.some(ext => n.endsWith(ext)))) {
  const leftRaw = readFileSync(join(corpusDir, name), 'utf8')
  const rightRaw = readFileSync(join(corpusDir, name.replace('-left.', '-right.')), 'utf8')
  const repeat = Math.max(1, Math.ceil(20_000 / Math.max(leftRaw.length, 1)))
  const expand = text => Array.from({ length: repeat }, (_, i) => `--- block ${i} ---\n${text}`).join('\n')
  cases.push({ name: `corpus ${name.replace('-left.', '.')} x${repeat}`, left: expand(leftRaw), right: expand(rightRaw), runs: 5 })
}

// Synthetic: N lines, ~5% edited (ADR-0003 thresholds: 30k/1MB, 100k/5MB).
for (const [label, count, runs] of [['synthetic 30k lines, 5% edits', 30_000, 3], ['synthetic 100k lines, 5% edits', 100_000, 3]]) {
  const lines = Array.from({ length: count }, (_, i) => `line ${i} nội dung mẫu ${i % 50}`)
  const edited = lines.map((line, i) => (i % 20 === 0 ? `${line} đã sửa` : line))
  cases.push({ name: label, left: joinLines(lines), right: joinLines(edited), runs })
}

// Pathological repetition: mostly identical brace/blank/return lines with
// scattered edits and a moved block — every line matches everywhere.
{
  const pattern = ['}', '', '  return value;', '}', '  }', '};']
  const lines = Array.from({ length: 12_000 }, (_, i) => pattern[i % pattern.length])
  const edited = [...lines]
  for (let i = 0; i < edited.length; i += 97) edited[i] = '} // edited'
  const block = edited.splice(2000, 500)
  edited.splice(8000, 0, ...block)
  cases.push({ name: 'pathological repetition 12k lines + moved block', left: joinLines(lines), right: joinLines(edited), runs: 3 })
}

// Moved functions: histogram/patience should anchor on unique signatures.
{
  const fns = Array.from({ length: 2000 }, (_, i) => [`function fn${i}() {`, '  return compute();', '}']).flat()
  const moved = [...fns.slice(3000), ...fns.slice(0, 3000)]
  cases.push({ name: 'moved functions 6k lines (rotate 1000 fns)', left: joinLines(fns), right: joinLines(moved), runs: 3 })
}

const rows = []
for (const testCase of cases) {
  const leftLines = splitLines(testCase.left)
  const rightLines = splitLines(testCase.right)
  const js = timeIt(() => diffArrays(leftLines, rightLines), testCase.runs)
  const jsStats = js.result.reduce((acc, chunk) => {
    if (chunk.added) acc.added += chunk.value.length
    else if (chunk.removed) acc.removed += chunk.value.length
    return acc
  }, { added: 0, removed: 0 })
  const entry = { name: testCase.name, kb: Math.round(testCase.left.length / 1024), jsMs: js.ms, jsStats }
  for (const algorithm of ['myers', 'patience', 'histogram']) {
    const timed = timeIt(
      () => JSON.parse(wasm.diff_lines(testCase.left, testCase.right, algorithm, 2000)),
      testCase.runs,
    )
    entry[algorithm] = { ms: timed.ms, stats: timed.result.stats }
  }
  rows.push(entry)
  console.log(
    `${entry.name} (${entry.kb} KB): jsdiff ${entry.jsMs.toFixed(1)} ms (+${jsStats.added}/-${jsStats.removed})`
    + ['myers', 'patience', 'histogram'].map(a => ` | wasm-${a} ${entry[a].ms.toFixed(1)} ms (+${entry[a].stats.added}/-${entry[a].stats.removed}, ${entry[a].stats.hunks} hunks)`).join(''),
  )
}

if (process.argv.includes('--write')) {
  const wasmBytes = statSync(join(pkgDir, 'diff_wasm_bg.wasm')).size
  const glueBytes = statSync(join(pkgDir, 'diff_wasm.js')).size
  const lines = [
    '# Benchmark — jsdiff vs Rust/WASM (`similar`)',
    '',
    `Generated ${new Date().toISOString().slice(0, 10)} by \`node packages/diff-wasm/scripts/benchmark.mjs --write\``,
    `on Node ${process.version}. Medians after one warmup. WASM times include`,
    'JSON serialization of ops/hunks/stats; jsdiff times are `diffArrays` over',
    'pre-split lines. WASM deadline passed: 2000 ms.',
    '',
    `Artifact: \`pkg/diff_wasm_bg.wasm\` ${wasmBytes.toLocaleString('en-US')} bytes raw,`,
    `\`pkg/diff_wasm.js\` glue ${glueBytes.toLocaleString('en-US')} bytes. Lazy-loaded by the`,
    'web worker only when the WASM engine is selected/available; jsdiff stays',
    'the fallback (ADR-0003).',
    '',
    '| Case | Size | jsdiff | WASM Myers | WASM Patience | WASM Histogram |',
    '|---|---:|---:|---:|---:|---:|',
    ...rows.map(r => `| ${r.name} | ${r.kb} KB | ${r.jsMs.toFixed(1)} ms (+${r.jsStats.added}/−${r.jsStats.removed}) | ${r.myers.ms.toFixed(1)} ms (+${r.myers.stats.added}/−${r.myers.stats.removed}) | ${r.patience.ms.toFixed(1)} ms (+${r.patience.stats.added}/−${r.patience.stats.removed}) | ${r.histogram.ms.toFixed(1)} ms (+${r.histogram.stats.added}/−${r.histogram.stats.removed}) |`),
    '',
    'Notes:',
    '',
    '- Corpus pairs are the diff-core corpus expanded to ~20 KB with unique',
    '  block markers (same method as `packages/diff-core/scripts/benchmark.mjs`).',
    '- Added/removed counts can differ between algorithms; that is expected',
    '  and why the UI labels the engine/algorithm in use.',
    '- Histogram is excellent on moved blocks but degrades on scattered',
    '  edits over many similar lines: it hits the deadline and the',
    '  approximation collapses to near-total replace. That is why the',
    '  web default is patience, with histogram/myers selectable.',
    '- Measured on a shared, RAM-constrained machine; absolute jsdiff',
    '  numbers varied between runs, the ordering was stable.',
    '- Browser numbers will differ from Node; re-measure on a mid-range',
    '  device before changing the default engine.',
    '',
  ]
  writeFileSync(join(here, '..', 'BENCHMARK.md'), lines.join('\n'))
  console.log('wrote BENCHMARK.md')
}
