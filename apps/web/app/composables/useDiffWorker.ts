import type { DiffOptions, DiffResult } from '@diffviet/diff-core'
import type { DiffAlgorithm, EngineChoice } from '../utils/wasm-diff'

export interface DiffRunOutcome {
  result: DiffResult
  /** Engine that actually ran: 'jsdiff' | 'wasm-myers' | 'wasm-patience' | 'wasm-histogram'. */
  engineUsed: string
  /** Set when WASM was requested/allowed but jsdiff had to take over. */
  fallbackReason?: string
}

// Runs diff computation in a Web Worker with cancellation. Cancelling
// terminates the worker (the only reliable way to stop a synchronous
// jsdiff run) and lazily recreates it for the next request. If Workers
// are unavailable, falls back to computing on the main thread.
export function useDiffWorker() {
  const running = ref(false)
  const progressStage = ref<string>('')
  let worker: Worker | null = null
  let runId = 0
  let pending: { resolve: (r: DiffRunOutcome) => void, reject: (e: Error) => void } | null = null

  function createWorker(): Worker | null {
    try {
      const instance = new Worker(new URL('../workers/diff.worker.ts', import.meta.url), { type: 'module' })
      instance.onmessage = (event: MessageEvent) => {
        const data = event.data as { id: number, type: string, stage?: string, result?: DiffResult, message?: string, engineUsed?: string, fallbackReason?: string }
        if (data.id !== runId) return
        if (data.type === 'progress') {
          progressStage.value = data.stage ?? ''
        } else if (data.type === 'result' && data.result) {
          running.value = false
          pending?.resolve({ result: data.result, engineUsed: data.engineUsed ?? 'jsdiff', fallbackReason: data.fallbackReason })
          pending = null
        } else if (data.type === 'error') {
          running.value = false
          pending?.reject(new Error(data.message ?? 'Diff failed'))
          pending = null
        }
      }
      instance.onerror = () => {
        running.value = false
        pending?.reject(new Error('Diff worker failed'))
        pending = null
        worker = null
      }
      return instance
    } catch {
      return null
    }
  }

  async function compute(
    left: string,
    right: string,
    options: DiffOptions,
    engine: EngineChoice = 'auto',
    algorithm: DiffAlgorithm = 'patience',
  ): Promise<DiffRunOutcome> {
    const id = ++runId
    running.value = true
    progressStage.value = 'comparing'
    if (!worker) worker = createWorker()
    if (!worker) {
      const core = await import('@diffviet/diff-core')
      const result = core.computeDiff(left, right, options)
      if (id === runId) running.value = false
      return { result, engineUsed: 'jsdiff', fallbackReason: 'Web Worker unavailable' }
    }
    return new Promise<DiffRunOutcome>((resolve, reject) => {
      pending = { resolve, reject }
      worker!.postMessage({ id, left, right, options, engine, algorithm })
    })
  }

  function cancel() {
    runId++
    running.value = false
    progressStage.value = ''
    if (worker) {
      worker.terminate()
      worker = null
    }
    pending?.reject(new Error('cancelled'))
    pending = null
  }

  onBeforeUnmount(() => {
    worker?.terminate()
    worker = null
  })

  return { running, progressStage, compute, cancel }
}
