// Logical line count for the textarea line-number gutter. An empty
// editor still shows line 1; a trailing newline starts a new line,
// matching how the textarea renders the caret position.
export function lineCount(text: string): number {
  if (text === '') return 1
  return text.split('\n').length
}

/** Gutter width in ch units: digits of the largest line number + padding. */
export function gutterWidthCh(count: number): number {
  return Math.max(2, String(Math.max(1, count)).length) + 1
}
