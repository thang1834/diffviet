// Text transforms + diff appearance + undo history helpers (Walter 18/12).
// Pure functions so they can be unit-tested without Vue/DOM.

export type TextTransform = 'lowercase' | 'sortLines' | 'joinLines' | 'trimWhitespace'

export function transformText(text: string, kind: TextTransform): string {
  switch (kind) {
    case 'lowercase':
      return text.toLowerCase()
    case 'sortLines': {
      const trailing = text.endsWith('\n')
      const lines = text.replace(/\r\n/g, '\n').split('\n')
      if (trailing) lines.pop()
      lines.sort((a, b) => a.localeCompare(b, 'vi'))
      return lines.join('\n') + (trailing ? '\n' : '')
    }
    case 'joinLines':
      return text.replace(/\s*\r?\n\s*/g, ' ').trim()
    case 'trimWhitespace':
      return text.split('\n').map(line => line.trim().replace(/[ \t]+/g, ' ')).join('\n').trim()
  }
}

export interface DiffStyleRule {
  color?: string
  background?: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
  strikethrough?: boolean
}

export type DiffStyleTarget = 'removeLine' | 'addLine' | 'changeLeft' | 'changeRight' | 'segRemove' | 'segAdd'

export type DiffAppearance = Partial<Record<DiffStyleTarget, DiffStyleRule>>

/** Light-theme defaults shown in the appearance editor. */
export const APPEARANCE_DEFAULTS: Record<DiffStyleTarget, Required<Pick<DiffStyleRule, 'color' | 'background'>>> = {
  removeLine: { color: '#7f1d1d', background: '#fee2e2' },
  addLine: { color: '#14532d', background: '#dcfce7' },
  changeLeft: { color: '#78350f', background: '#fef3c7' },
  changeRight: { color: '#78350f', background: '#fef3c7' },
  segRemove: { color: '#7f1d1d', background: '#fca5a5' },
  segAdd: { color: '#14532d', background: '#86efac' },
}

const VAR_PREFIX: Record<DiffStyleTarget, string> = {
  removeLine: 'remove', addLine: 'add', changeLeft: 'change-left',
  changeRight: 'change-right', segRemove: 'seg-remove', segAdd: 'seg-add',
}

/** CSS variables for a custom appearance; empty = theme defaults. */
export function appearanceCssVars(appearance: DiffAppearance | null | undefined): Record<string, string> {
  const vars: Record<string, string> = {}
  if (!appearance) return vars
  for (const [target, rule] of Object.entries(appearance) as [DiffStyleTarget, DiffStyleRule][]) {
    if (!rule) continue
    const prefix = `--dv-${VAR_PREFIX[target]}`
    if (rule.color) vars[`${prefix}-text`] = rule.color
    if (rule.background) vars[`${prefix}-bg`] = rule.background
    vars[`${prefix}-weight`] = rule.bold ? '700' : '400'
    vars[`${prefix}-style`] = rule.italic ? 'italic' : 'normal'
    const decorations = [rule.underline ? 'underline' : '', rule.strikethrough ? 'line-through' : ''].filter(Boolean)
    vars[`${prefix}-decoration`] = decorations.length ? decorations.join(' ') : 'none'
  }
  return vars
}

/** Bounded undo/redo stack of immutable snapshots. */
export class UndoHistory<T> {
  private past: T[] = []
  private future: T[] = []
  private limit: number
  constructor(limit = 100) { this.limit = limit }
  get canUndo() { return this.past.length > 0 }
  get canRedo() { return this.future.length > 0 }
  /** Record the state BEFORE an action; clears the redo branch. */
  push(state: T) {
    this.past.push(state)
    if (this.past.length > this.limit) this.past.shift()
    this.future = []
  }
  undo(current: T): T | null {
    const previous = this.past.pop()
    if (previous === undefined) return null
    this.future.push(current)
    return previous
  }
  redo(current: T): T | null {
    const next = this.future.pop()
    if (next === undefined) return null
    this.past.push(current)
    return next
  }
  clear() { this.past = []; this.future = [] }
}
