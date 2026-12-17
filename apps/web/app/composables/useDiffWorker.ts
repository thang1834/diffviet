import type { DiffOptions, DiffResult } from '@diffviet/diff-core'

// Runs diff computation in a Web Worker with cancellation. Cancelling
// terminates the worker (the only reliable way to stop a synchronous
// jsdiff run) and lazily recreates it for the next request. If Workers
// are unavailable, falls back to computing on the main thread.
export function useDiffWorker() {
  const running = ref(false)
  const progressStage = ref<string>('')
  let worker: Worker | null = null
  let runId = 0
  let pending: { resolve: (r: DiffResult) => void, reject: (e: Error) => void } | null = null

  function createWorker(): Worker | null {
    try {
      const instance = new Worker(new URL('../workers/diff.worker.ts', import.meta.url), { type: 'module' })
      instance.onmessage = (event: MessageEvent) => {
        const data = event.data as { id: number, type: string, stage?: string, result?: DiffResult, message?: string }
        if (data.id !== runId) return
        if (data.type === 'progress') {
          progressStage.value = data.stage ?? ''
        } else if (data.type === 'result' && data.result) {
          running.value = false
          pending?.resolve(data.result)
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

  async function compute(left: string, right: string, options: DiffOptions): Promise<DiffResult> {
    const id = ++runId
    running.value = true
    progressStage.value = 'comparing'
    if (!worker) worker = createWorker()
    if (!worker) {
      const core = await import('@diffviet/diff-core')
      const result = core.computeDiff(left, right, options)
      if (id === runId) running.value = false
      return result
    }
    return new Promise<DiffResult>((resolve, reject) => {
      pending = { resolve, reject }
      worker!.postMessage({ id, left, right, options })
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
