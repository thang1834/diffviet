// Web Worker boundary for diff computation (feature #5, engine #68).
// Engine selection: 'auto'/'wasm' lazily load the Rust/WASM core
// (packages/diff-wasm/pkg, similar Myers/Patience/Histogram with a
// deadline) and fall back to jsdiff in diff-core when the artifact
// cannot load or errors; 'jsdiff' skips WASM entirely. The result
// message always names the engine that actually ran so the UI can
// label it (ADR-0003: hunks may differ between algorithms).
// Cancellation is handled by the composable terminating the worker.
import { computeDiff } from '@diffviet/diff-core'
import type { DiffOptions } from '@diffviet/diff-core'
import {
  buildResultFromWasmOps,
  normalizedTextForWasm,
  parseWasmOutput,
} from '../utils/wasm-diff'
import type { DiffAlgorithm, EngineChoice } from '../utils/wasm-diff'

interface DiffRequest {
  id: number
  left: string
  right: string
  options: DiffOptions
  engine?: EngineChoice
  algorithm?: DiffAlgorithm
}

const WASM_DEADLINE_MS = 5000

type WasmModule = typeof import('../../../../packages/diff-wasm/pkg/diff_wasm.js')
let wasmPromise: Promise<WasmModule> | null = null

function loadWasm(): Promise<WasmModule> {
  wasmPromise ??= (async () => {
    const [glue, wasmUrl] = await Promise.all([
      import('../../../../packages/diff-wasm/pkg/diff_wasm.js'),
      import('../../../../packages/diff-wasm/pkg/diff_wasm_bg.wasm?url'),
    ])
    await glue.default({ module_or_path: wasmUrl.default })
    return glue
  })()
  // A failed load must not poison later attempts (e.g. transient
  // offline); clear the cache so the next request retries, while this
  // request still falls back to jsdiff below.
  wasmPromise.catch(() => { wasmPromise = null })
  return wasmPromise
}

self.onmessage = async (event: MessageEvent<DiffRequest>) => {
  const { id, left, right, options } = event.data
  const engine = event.data.engine ?? 'auto'
  const algorithm = event.data.algorithm ?? 'patience'
  self.postMessage({ id, type: 'progress', stage: 'comparing' })
  try {
    if (engine !== 'jsdiff') {
      try {
        const wasm = await loadWasm()
        const json = wasm.diff_lines(
          normalizedTextForWasm(left, options),
          normalizedTextForWasm(right, options),
          algorithm,
          WASM_DEADLINE_MS,
        )
        const result = buildResultFromWasmOps(left, right, options, parseWasmOutput(json))
        self.postMessage({ id, type: 'result', result, engineUsed: `wasm-${algorithm}` })
        return
      } catch (wasmError) {
        // Fall through to jsdiff; report why in the result message.
        const result = computeDiff(left, right, options)
        self.postMessage({
          id,
          type: 'result',
          result,
          engineUsed: 'jsdiff',
          fallbackReason: wasmError instanceof Error ? wasmError.message : String(wasmError),
        })
        return
      }
    }
    const result = computeDiff(left, right, options)
    self.postMessage({ id, type: 'result', result, engineUsed: 'jsdiff' })
  } catch (error) {
    self.postMessage({
      id,
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
    })
  }
}
