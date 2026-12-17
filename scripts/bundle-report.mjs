// Bundle budget report (feature #10). Measures the prerendered output of
// apps/web and warns when initial JS exceeds the budget recorded in
// docs/05-quality-process/nonfunctional-requirements.md (<= 250 KB gzip
// target for the tool page's initial JS; total output is informational).
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs'
import { join, extname } from 'node:path'
import { gzipSync } from 'node:zlib'

const root = new URL('..', import.meta.url).pathname
const outputDir = join(root, 'apps/web/.output/public')
const INITIAL_JS_GZIP_BUDGET = 250 * 1024

if (!existsSync(outputDir)) {
  console.log('bundle-report: apps/web/.output/public not found — run `npm run build` first.')
  process.exit(0)
}

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)])
}

const files = walk(outputDir).map((path) => {
  const size = statSync(path).size
  const gzip = ['.js', '.css', '.html'].includes(extname(path))
    ? gzipSync(readFileSync(path)).length
    : size
  return { path: path.slice(outputDir.length + 1), size, gzip }
})

const kb = bytes => `${(bytes / 1024).toFixed(1)} KB`
const total = files.reduce((sum, f) => sum + f.size, 0)
const jsFiles = files.filter(f => f.path.endsWith('.js'))
const jsGzip = jsFiles.reduce((sum, f) => sum + f.gzip, 0)
const cssGzip = files.filter(f => f.path.endsWith('.css')).reduce((sum, f) => sum + f.gzip, 0)

console.log(`bundle-report: ${files.length} files, total ${kb(total)}`)
console.log(`  JS: ${jsFiles.length} files, gzip ${kb(jsGzip)} (budget ${kb(INITIAL_JS_GZIP_BUDGET)} gzip initial; total JS includes lazy chunks)`)
console.log(`  CSS gzip: ${kb(cssGzip)}`)
console.log('  Largest files:')
for (const file of [...files].sort((a, b) => b.size - a.size).slice(0, 10)) {
  console.log(`    ${kb(file.size).padStart(10)}  gzip ${kb(file.gzip).padStart(10)}  ${file.path}`)
}
if (jsGzip > INITIAL_JS_GZIP_BUDGET) {
  console.log(`  WARNING: total JS gzip ${kb(jsGzip)} exceeds ${kb(INITIAL_JS_GZIP_BUDGET)} budget — check lazy loading before release.`)
}
