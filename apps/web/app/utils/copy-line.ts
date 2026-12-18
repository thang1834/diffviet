// Click-to-copy for diff result lines. A plain click copies the line;
// a drag that selects text must not copy (the user is selecting), so the
// decision is based on pointer travel and any live text selection.

export interface CopyClickProbe {
  /** Current window.getSelection()?.toString() at click time. */
  selectionText: string
  downX: number
  downY: number
  upX: number
  upY: number
}

/** Max pointer travel (px) still treated as a click, not a selection drag. */
export const COPY_CLICK_MAX_TRAVEL_PX = 5

export function shouldCopyOnClick(probe: CopyClickProbe): boolean {
  if (probe.selectionText.trim() !== '') return false
  const travel = Math.hypot(probe.upX - probe.downX, probe.upY - probe.downY)
  return travel <= COPY_CLICK_MAX_TRAVEL_PX
}
