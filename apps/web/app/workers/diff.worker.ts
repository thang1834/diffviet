// Web Worker boundary for diff computation (feature #5). The worker has no
// network access by design; cancellation is handled by the composable
// terminating and recreating the worker, and stale run ids are dropped.
import { computeDiff } from '@diffviet/diff-core'
import type { DiffOptions } from '@diffviet/diff-core'

interface DiffRequest {
  id: number
  left: string
  right: string
  options: DiffOptions
}

self.onmessage = (event: MessageEvent<DiffRequest>) => {
  const { id, left, right, options } = event.data
  self.postMessage({ id, type: 'progress', stage: 'comparing' })
  try {
    const result = computeDiff(left, right, options)
    self.postMessage({ id, type: 'result', result })
  } catch (error) {
    self.postMessage({
      id,
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
    })
  }
}
