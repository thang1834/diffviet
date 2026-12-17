// Regression benchmark for the diff engine (feature #8).
// Corpus pairs are repeated (with unique block markers) to ~20 KB each,
// plus a synthetic 30k-line case. Targets in
// docs/05-quality-process/nonfunctional-requirements.md assume a mid-range
// machine; shared CI runners are slower, so the hard fail threshold here
// is a loose regression guard (2 s), and printed timings are the record.
import { readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const corpusDir = join(here, '..', 'corpus')
const { computeDiff } = await import('../src/index.ts')

const TEXT_EXT = ['.txt', '.ts', '.json', '.csv', '.log', '.md']
const pairs = readdirSync(corpusDir)
  .filter(name => name.includes('-left.') && TEXT_EXT.some(ext => name.endsWith(ext)))
  .map(name => ({
    name: name.replace('-left.', '.'),
    left: readFileSync(join(corpusDir, name), 'utf8'),
    right: readFileSync(join(corpusDir, name.replace('-left.', '-right.')), 'utf8'),
  }))

let failed = false
for (const pair of pairs) {
  // Repeat with a unique block marker per copy: verbatim repetition is a
  // pathological Myers case (every line matches everywhere) that does not
  // resemble real files.
  const repeat = Math.max(1, Math.ceil(20_000 / Math.max(pair.left.length, 1)))
  const expand = text => Array.from({ length: repeat }, (_, i) => `--- block ${i} ---\n${text}`).join('\n')
  const left = expand(pair.left)
  const right = expand(pair.right)
  const start = performance.now()
  const result = computeDiff(left, right)
  const elapsed = performance.now() - start
  console.log(`${pair.name}: ${(left.length / 1024).toFixed(0)} KB x${repeat}, ${result.stats.hunks} hunks, ${elapsed.toFixed(1)} ms`)
  if (elapsed > 2000) {
    console.error(`  FAIL: exceeded 2000 ms regression threshold`)
    failed = true
  }
}

// Synthetic large case: ~30k lines with ~5% edits.
const lines = Array.from({ length: 30_000 }, (_, i) => `line ${i} nội dung mẫu`)
const edited = lines.map((line, i) => (i % 20 === 0 ? `${line} đã sửa` : line))
const start = performance.now()
const result = computeDiff(lines.join('\n'), edited.join('\n'))
const elapsed = performance.now() - start
console.log(`synthetic-30k-lines: ${result.stats.changed} changed, ${elapsed.toFixed(1)} ms`)
if (elapsed > 2000) {
  console.error('  FAIL: exceeded 2000 ms regression threshold')
  failed = true
}

// Binary corpus (image/PDF, feature #8 completed in phase 2): presence
// and size guard; parser timing lives in format-core tests.
for (const name of ['sample-left.png', 'sample-right.png', 'sample-left.pdf', 'sample-right.pdf']) {
  const size = readFileSync(join(corpusDir, name)).length
  console.log(`corpus ${name}: ${(size / 1024).toFixed(1)} KB`)
  if (size === 0) { console.error(`  FAIL: empty corpus file ${name}`); failed = true }
}
process.exit(failed ? 1 : 0)
