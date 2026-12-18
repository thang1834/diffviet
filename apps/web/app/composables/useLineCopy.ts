// Click-to-copy for diff result lines, shared by the result panes
// (GitHub diff, share viewer, format results, desktop lists). A plain
// click copies; a drag that selects text does not (see copy-line util).
import { shouldCopyOnClick } from '../utils/copy-line'

export function useLineCopy() {
  const copiedKey = ref('')
  let timer: ReturnType<typeof setTimeout> | null = null
  let down: { x: number, y: number } | null = null

  function onLinePointerDown(event: PointerEvent) {
    down = { x: event.clientX, y: event.clientY }
  }

  async function onLineClick(event: MouseEvent, key: string, text: string | null | undefined) {
    if (text === null || text === undefined) return
    const probe = {
      selectionText: window.getSelection()?.toString() ?? '',
      downX: down?.x ?? event.clientX,
      downY: down?.y ?? event.clientY,
      upX: event.clientX,
      upY: event.clientY,
    }
    down = null
    if (!shouldCopyOnClick(probe)) return
    await navigator.clipboard.writeText(text).catch(() => {})
    copiedKey.value = key
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => { copiedKey.value = '' }, 1500)
  }

  return { copiedKey, onLinePointerDown, onLineClick }
}
