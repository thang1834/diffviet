<script setup lang="ts">
import { applyMerge, foldRows, hunkMergeState, rowMergeSide } from '@diffviet/diff-core'
import type { DiffOptions, DiffResult, DiffRow, FoldItem, Granularity, MergeSide } from '@diffviet/diff-core'
import { shouldCopyOnClick } from '../utils/copy-line'
import { gutterWidthCh, lineCount } from '../utils/line-numbers'
import { detectLanguage, highlightLine, LANGUAGES } from '../utils/highlight'
import type { Language } from '../utils/highlight'
import { addHistory, clearHistory, deleteHistory, historyContentHash, listHistory } from '../utils/idb'
import { formatHistoryTime, formatRelativeTime } from '../utils/relative-time'
import type { HistoryEntry } from '../utils/idb'
import type { DiffAlgorithm, EngineChoice } from '../utils/wasm-diff'
import type { DiffDefaults } from '../composables/useAccount'
import { alignMultiRows, clampVersionCount, extraVersionIndexes, mergedFromAligned } from '../utils/multi-compare'
import { detectStructuredKind } from '../utils/structured-compare'
import { APPEARANCE_DEFAULTS, UndoHistory, appearanceCssVars, transformText } from '../utils/text-tools'
import type { DiffAppearance, DiffStyleTarget, TextTransform } from '../utils/text-tools'

const props = withDefaults(defineProps<{
  presetLanguage?: Language
  sampleLeft?: string
  sampleRight?: string
  /** Preloaded side content (PWA share target, #74). */
  initialLeft?: string
  initialRight?: string
  initialLeftName?: string
  initialRightName?: string
}>(), {
  presetLanguage: 'auto', sampleLeft: '', sampleRight: '',
  initialLeft: '', initialRight: '', initialLeftName: '', initialRightName: '',
})

const { t, locale } = useLocale()
const acct = useAccount()
const { running, compute, cancel } = useDiffWorker()

const left = ref(props.initialLeft)
const right = ref(props.initialRight)
const leftName = ref(props.initialLeftName || 'original.txt')
// Placeholder names stay internal (patch/history); only real files show.
const displayFileName = (name: string) => name === 'original.txt' || name === 'modified.txt' ? '' : name
const rightName = ref(props.initialRightName || 'modified.txt')
const result = ref<DiffResult | null>(null)
const errorMessage = ref('')
const notice = ref('')

const viewMode = ref<'side' | 'unified'>('side')
const granularity = ref<Granularity>('word')
const ignoreWhitespace = ref<'none' | 'trim' | 'all'>('none')
const ignoreCase = ref(false)
const ignoreBlank = ref(false)
const ignoreDiacritics = ref(false)
const customPatternsText = ref('')
const foldEnabled = ref(true)
const wrapLines = ref(true)
const language = ref<Language>(props.presetLanguage)
const contextLines = ref(3)
const engine = ref<EngineChoice>('auto')
const algorithm = ref<DiffAlgorithm>('patience')
// Multi-version compare (Walter 18/12): config 2-5 versions; each extra
// version diffs against the original. Content survives config changes.
const versionCount = ref(2)
// 4+ versions need room: widen the page container (app.vue) instead of
// squeezing columns (Walter 18/12).
const diffWide = useState<boolean>('diff-wide', () => false)
watchEffect(() => { diffWide.value = versionCount.value >= 4 })
onBeforeUnmount(() => { diffWide.value = false })
const extraVersions = reactive([3, 4, 5].map(n => ({ text: '', name: `version-${n}.txt` })))
const extraResults = ref<(DiffResult | null)[]>([null, null, null])
const multiPicks = ref<Record<string, number>>({})
const multiCurrent = ref(0)
const visibleExtras = computed(() => extraVersionIndexes(versionCount.value))
// Structural compare (Walter 18/12): JSON/YAML/XML canonicalized before
// diff (sorted keys) so key order/formatting is not a change. Default on
// for the json/yaml/xml tool pages (preset language), off elsewhere.
const structuralCompare = ref(['json', 'yaml', 'xml'].includes(props.presetLanguage))
const structuralError = ref('')
// Display/process options (Walter 18/12, Diffchecker-inspired features,
// own Vietnamese UI): real-time toggle, quote/dash/phrase ignore rules,
// custom appearance. Defaults keep the previous behaviour.
const realTimeCompare = ref(true)
const ignoreQuoteStyles = ref(false)
const ignoreDashStyles = ref(false)
const ignorePhrasesText = ref('')
const appearance = ref<DiffAppearance | null>(null)
const showAppearance = ref(false)
const appearanceDraft = reactive<Record<DiffStyleTarget, { color: string, background: string, bold: boolean, italic: boolean, underline: boolean, strikethrough: boolean }>>(
  Object.fromEntries((Object.keys(APPEARANCE_DEFAULTS) as DiffStyleTarget[]).map(target => [target, {
    ...APPEARANCE_DEFAULTS[target], bold: false, italic: false, underline: false, strikethrough: false,
  }])) as never,
)
const appearanceTargets: { id: DiffStyleTarget, vi: string, en: string }[] = [
  { id: 'removeLine', vi: 'Dòng xoá', en: 'Deleted line' },
  { id: 'addLine', vi: 'Dòng thêm', en: 'Inserted line' },
  { id: 'changeLeft', vi: 'Dòng sửa — phía gốc', en: 'Changed line — original side' },
  { id: 'changeRight', vi: 'Dòng sửa — phía mới', en: 'Changed line — modified side' },
  { id: 'segRemove', vi: 'Đoạn text xoá', en: 'Deleted text' },
  { id: 'segAdd', vi: 'Đoạn text thêm', en: 'Inserted text' },
]
function openAppearance() {
  for (const target of Object.keys(APPEARANCE_DEFAULTS) as DiffStyleTarget[]) {
    const rule = appearance.value?.[target]
    Object.assign(appearanceDraft[target], {
      ...APPEARANCE_DEFAULTS[target],
      bold: false, italic: false, underline: false, strikethrough: false,
      ...(rule ?? {}),
    })
  }
  showAppearance.value = true
}
function saveAppearance() {
  appearance.value = JSON.parse(JSON.stringify(appearanceDraft)) as DiffAppearance
  showAppearance.value = false
}
function resetAppearance() {
  appearance.value = null
  showAppearance.value = false
}
const canonicalPair = ref<{ left: string, right: string } | null>(null)
const structuredKind = computed(() => detectStructuredKind({
  language: effectiveLanguage.value,
  leftName: leftName.value, rightName: rightName.value,
  left: left.value, right: right.value,
}))
function versionLabel(n: number): string {
  return n === 1 ? t('original') : n === 2 ? t('modified') : t('versionN').replace('{n}', String(n))
}
const panesGridCls = computed(() => ({
  2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3',
}[versionCount.value] ?? 'overflow-x-auto pb-2'))
const panesGridStyle = computed(() => versionCount.value >= 4
  ? { gridTemplateColumns: `repeat(${versionCount.value}, minmax(21.25rem, 1fr))` }
  : undefined)

// Per-row merge choices keyed by row index; a hunk button simply sets
// every changed row in that hunk, so block and line merge stay in sync.
const rowDecisions = ref<Record<number, MergeSide>>({})
// Unified undo/redo (Walter 18/12): snapshots cover pane contents/names
// and merge decisions. Typing is captured in debounced chunks; the
// Ctrl+Z shortcut only intercepts outside text boxes so the browser's
// own typing undo inside a textarea is never broken.
interface PaneSnapshot {
  left: string, right: string, leftName: string, rightName: string
  extras: { text: string, name: string }[]
  decisions: Record<number, MergeSide>
}
const paneHistory = new UndoHistory<PaneSnapshot>(100)
const historyVersion = ref(0)
const canUndo = computed(() => { void historyVersion.value; return paneHistory.canUndo })
const canRedo = computed(() => { void historyVersion.value; return paneHistory.canRedo })
let applyingHistory = false
let preTypingSnapshot: PaneSnapshot | null = null
let typingTimer: ReturnType<typeof setTimeout> | null = null
function snapshotPanes(): PaneSnapshot {
  return {
    left: left.value, right: right.value, leftName: leftName.value, rightName: rightName.value,
    extras: extraVersions.map(v => ({ ...v })),
    decisions: { ...rowDecisions.value },
  }
}
function pushHistory() {
  if (applyingHistory) return
  if (preTypingSnapshot) {
    paneHistory.push(preTypingSnapshot)
    preTypingSnapshot = null
    if (typingTimer) clearTimeout(typingTimer)
  }
  paneHistory.push(snapshotPanes())
  historyVersion.value++
}
function applySnapshot(snap: PaneSnapshot) {
  applyingHistory = true
  left.value = snap.left
  right.value = snap.right
  leftName.value = snap.leftName
  rightName.value = snap.rightName
  snap.extras.forEach((extra, i) => { extraVersions[i]!.text = extra.text; extraVersions[i]!.name = extra.name })
  rowDecisions.value = { ...snap.decisions }
  nextTick(() => { applyingHistory = false })
  if (realTimeCompare.value) scheduleDiff()
}
function undoAction() {
  const previous = paneHistory.undo(snapshotPanes())
  historyVersion.value++
  if (previous) applySnapshot(previous)
}
function redoAction() {
  const next = paneHistory.redo(snapshotPanes())
  historyVersion.value++
  if (next) applySnapshot(next)
}
const copiedKey = ref('')
let copiedTimer: ReturnType<typeof setTimeout> | null = null
let pointerDown: { x: number, y: number } | null = null
const currentHunk = ref(0)
const expandedFolds = ref<Set<number>>(new Set())
const renderLimit = ref(1500)
const history = ref<HistoryEntry[]>([])
const showShareCreate = ref(false)
const showHistory = ref(false)
const showShortcuts = ref(false)
const showOptions = ref(false)
const dragSide = ref<'left' | 'right' | number | null>(null)
const expandedSide = ref<'left' | 'right' | null>(null)
// Link import (Walter 18/12): link icon per pane opens a modal that
// loads a GitHub/public URL into that pane (formerly /tools/github-diff).
const linkImportSide = ref<'left' | 'right' | number | null>(null)
function linkImportLabel(): string {
  if (linkImportSide.value === 'left') return t('original')
  if (linkImportSide.value === 'right') return t('modified')
  return versionLabel((linkImportSide.value ?? 0) + 1)
}
function onLinkLoaded(payload: { text: string, name: string }) {
  pushHistory()
  const side = linkImportSide.value
  if (side === 'left') { left.value = payload.text; leftName.value = payload.name }
  else if (side === 'right') { right.value = payload.text; rightName.value = payload.name }
  else if (typeof side === 'number') {
    extraVersions[side - 2]!.text = payload.text
    extraVersions[side - 2]!.name = payload.name
  }
}
// Line-number gutter scroll offsets, kept in sync with each textarea.
const gutterScroll = ref<Record<'left' | 'right', number>>({ left: 0, right: 0 })
const textareaRefs: Partial<Record<'left' | 'right', HTMLTextAreaElement>> = {}

function setTextareaRef(side: 'left' | 'right', element: unknown) {
  if (element instanceof HTMLTextAreaElement) textareaRefs[side] = element
}

function syncGutter(side: 'left' | 'right') {
  const textarea = textareaRefs[side]
  if (textarea) gutterScroll.value = { ...gutterScroll.value, [side]: textarea.scrollTop }
}

const leftLineCount = computed(() => lineCount(left.value))
const rightLineCount = computed(() => lineCount(right.value))

const options = computed<DiffOptions>(() => ({
  ignoreWhitespace: ignoreWhitespace.value,
  ignoreCase: ignoreCase.value,
  ignoreBlankLines: ignoreBlank.value,
  ignoreVietnameseDiacritics: ignoreDiacritics.value,
  normalizeUnicode: true,
  customIgnorePatterns: customPatternsText.value.split('\n').map(s => s.trim()).filter(Boolean),
  ignoreQuoteStyles: ignoreQuoteStyles.value,
  ignoreDashStyles: ignoreDashStyles.value,
  ignorePhrases: ignorePhrasesText.value.split('\n').map(s => s.trim()).filter(Boolean),
  granularity: granularity.value,
  contextLines: contextLines.value,
}))

const effectiveLanguage = computed<Language>(() =>
  language.value === 'auto' ? detectLanguage(leftName.value, left.value || right.value) : language.value)

let debounceTimer: ReturnType<typeof setTimeout> | null = null
let historyTimer: ReturnType<typeof setTimeout> | null = null
let lastHistoryHash = ''

async function runDiff() {
  errorMessage.value = ''
  if (!left.value && !right.value && !visibleExtras.value.some(i => extraVersions[i - 2]!.text)) {
    result.value = null
    extraResults.value = [null, null, null]
    return
  }
  try {
    const core = await import('@diffviet/diff-core')
    const validation = core.validateCustomPatterns(options.value.customIgnorePatterns ?? [])
    if (!validation.valid) {
      errorMessage.value = validation.errors.map(e => `${e.pattern}: ${e.message}`).join(' · ')
      return
    }
    // Structural compare: canonicalize JSON/YAML/XML before diffing;
    // a parse error is reported and the raw text is compared instead.
    let diffLeft = left.value
    let diffRight = right.value
    let diffExtras = extraVersions.map(v => v.text)
    canonicalPair.value = null
    structuralError.value = ''
    if (structuralCompare.value && structuredKind.value) {
      try {
        const structured = await import('@diffviet/format-core/structured')
        const canon = (text: string) => text.trim()
          ? structured.canonicalStructuredText(structuredKind.value!, text)
          : text
        diffLeft = canon(left.value)
        diffRight = canon(right.value)
        diffExtras = extraVersions.map(v => canon(v.text))
        canonicalPair.value = { left: diffLeft, right: diffRight }
      } catch (err) {
        structuralError.value = (locale.value === 'vi'
          ? `Không parse được ${structuredKind.value.toUpperCase()} để so sánh cấu trúc (${err instanceof Error ? err.message : String(err)}) — đã so text thường.`
          : `Could not parse ${structuredKind.value.toUpperCase()} for structural compare (${err instanceof Error ? err.message : String(err)}) — compared raw text instead.`)
        diffLeft = left.value
        diffRight = right.value
        diffExtras = extraVersions.map(v => v.text)
      }
    }
    const outcome = await compute(diffLeft, diffRight, options.value, engine.value, algorithm.value)
    result.value = outcome.result
    rowDecisions.value = {}
    if (outcome.fallbackReason && engine.value !== 'jsdiff') {
      notice.value = locale.value === 'vi'
        ? 'Không tải được bộ máy tăng tốc, đã so sánh bằng bộ máy dự phòng.'
        : 'The accelerated engine could not load; compared with the fallback engine.'
    }
    currentHunk.value = 0
    expandedFolds.value = new Set()
    renderLimit.value = 1500
    // Extra versions: same engine/options, each against the original.
    const extras: (DiffResult | null)[] = [null, null, null]
    for (const index of visibleExtras.value) {
      const extra = extraVersions[index - 2]!
      if (left.value || extra.text) {
        extras[index - 2] = (await compute(diffLeft, diffExtras[index - 2]!, options.value, engine.value, algorithm.value)).result
      }
    }
    extraResults.value = extras
    multiPicks.value = {}
    multiCurrent.value = 0
    scheduleHistorySave()
  } catch (error) {
    if (error instanceof Error && error.message === 'cancelled') return
    errorMessage.value = error instanceof Error ? error.message : String(error)
  }
}

function scheduleDiff() {
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(runDiff, 350)
}

watch([left, right, () => extraVersions.map(v => v.text), versionCount, options, engine, algorithm, structuralCompare], () => {
  if (realTimeCompare.value) scheduleDiff()
}, { deep: true })
watch(realTimeCompare, (on) => { if (on) scheduleDiff() })

// Capture typing in chunks: the state before a typing burst is pushed
// once typing pauses, so the undo button steps back over the burst.
watch([left, right, () => extraVersions.map(v => v.text)], (_new, oldValues) => {
  if (applyingHistory) return
  if (!preTypingSnapshot && oldValues) {
    const [oldLeft, oldRight, oldExtras] = oldValues as [string, string, string[]]
    preTypingSnapshot = {
      left: oldLeft, right: oldRight, leftName: leftName.value, rightName: rightName.value,
      extras: extraVersions.map((v, i) => ({ text: oldExtras[i] ?? v.text, name: v.name })),
      decisions: { ...rowDecisions.value },
    }
  }
  if (typingTimer) clearTimeout(typingTimer)
  typingTimer = setTimeout(() => {
    if (preTypingSnapshot) {
      paneHistory.push(preTypingSnapshot)
      historyVersion.value++
      preTypingSnapshot = null
    }
  }, 1500)
}, { deep: true })

function scheduleHistorySave() {
  if (!left.value || !right.value) return
  const hash = historyContentHash(left.value, right.value)
  if (hash === lastHistoryHash) return
  if (historyTimer) clearTimeout(historyTimer)
  historyTimer = setTimeout(async () => {
    lastHistoryHash = hash
    await addHistory({
      title: `${leftName.value} ↔ ${rightName.value}`,
      left: left.value,
      right: right.value,
      leftName: leftName.value,
      rightName: rightName.value,
    }).catch(() => {})
    history.value = await listHistory().catch(() => [])
  }, 2000)
}

const displayItems = computed<FoldItem[]>(() => {
  if (!result.value) return []
  if (!foldEnabled.value) {
    return result.value.rows.map((row, index) => ({ kind: 'row' as const, row, index }))
  }
  return foldRows(result.value, contextLines.value).flatMap((item): FoldItem[] => {
    if (item.kind === 'row') return [item]
    if (expandedFolds.value.has(item.rowStart)) {
      return result.value!.rows
        .slice(item.rowStart, item.rowEnd)
        .map((row, offset) => ({ kind: 'row' as const, row, index: item.rowStart + offset }))
    }
    return [item]
  })
})

const visibleItems = computed(() => displayItems.value.slice(0, renderLimit.value))

const isMulti = computed(() => versionCount.value > 2)
const alignedRows = computed(() => {
  if (!isMulti.value || !result.value) return []
  const pairs = [result.value, ...visibleExtras.value.map(i => extraResults.value[i - 2])]
  if (pairs.some(pair => !pair)) return []
  return alignMultiRows(pairs.map(pair => pair!.rows))
})
const multiGroups = computed(() => {
  const groups: { start: number, end: number }[] = []
  alignedRows.value.forEach((row, index) => {
    if (!row.changed) return
    const last = groups[groups.length - 1]
    if (last && last.end === index) last.end = index + 1
    else groups.push({ start: index, end: index + 1 })
  })
  return groups
})
const multiStats = computed(() => {
  if (!result.value) return []
  const pairs = [result.value, ...visibleExtras.value.map(i => extraResults.value[i - 2])]
  return pairs.map(pair => pair ? {
    changed: pair.stats.changed, removed: pair.stats.removed, added: pair.stats.added,
  } : null)
})
function multiPick(rowKey: string, version: number) {
  pushUndo()
  multiPicks.value = { ...multiPicks.value, [rowKey]: version }
}
function multiPickGroup(group: { start: number, end: number }, version: number) {
  pushUndo()
  const next = { ...multiPicks.value }
  for (let i = group.start; i < group.end; i++) next[alignedRows.value[i]!.key] = version
  multiPicks.value = next
}
function goToMultiGroup(delta: number) {
  if (!multiGroups.value.length) return
  multiCurrent.value = (multiCurrent.value + delta + multiGroups.value.length) % multiGroups.value.length
  const group = multiGroups.value[multiCurrent.value]!
  document.getElementById(`dv-multi-${group.start}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
}

const mergedText = computed(() => {
  if (!result.value) return ''
  if (isMulti.value && alignedRows.value.length) return mergedFromAligned(alignedRows.value, multiPicks.value)
  const pair = canonicalPair.value ?? { left: left.value, right: right.value }
  return applyMerge(pair.left, pair.right, result.value, { rows: rowDecisions.value })
})

// Download name follows the detected/chosen language so the merged file
// opens in the right editor (json -> .json, python -> .py, ...). A real
// input file name wins over the language guess.
const mergedFileName = computed(() => {
  const extByLanguage: Record<string, string> = {
    javascript: 'js', typescript: 'ts', python: 'py', java: 'java',
    rust: 'rs', go: 'go', sql: 'sql', json: 'json', yaml: 'yaml',
    xml: 'xml', bash: 'sh', markdown: 'md', log: 'log', plain: 'txt', auto: 'txt',
  }
  const fromName = [leftName.value, rightName.value]
    .map(name => name.match(/\.([A-Za-z0-9]{1,10})$/)?.[1]?.toLowerCase())
    .find(ext => ext && ext !== 'txt')
  return `diffviet-merged.${fromName ?? extByLanguage[effectiveLanguage.value] ?? 'txt'}`
})

async function copyMerged() {
  if (!mergedText.value) return
  // A drag-selection inside the result wins over click-to-copy-all.
  if (window.getSelection()?.toString()) return
  await copyText(mergedText.value, locale.value === 'vi' ? 'Đã copy toàn bộ kết quả merge.' : 'Copied the whole merged result.')
}

function pushUndo() {
  pushHistory()
}

/** Merge one line: keep the original ('left') or take the modified ('right'). */
function decideRow(rowIndex: number, side: MergeSide) {
  pushUndo()
  rowDecisions.value = { ...rowDecisions.value, [rowIndex]: side }
}

/** Merge a whole block: set every changed row inside the hunk. */
function decide(hunkId: number, side: MergeSide) {
  const hunk = result.value?.hunks[hunkId]
  if (!hunk) return
  pushUndo()
  const next = { ...rowDecisions.value }
  for (let index = hunk.rowStart; index < hunk.rowEnd; index++) next[index] = side
  rowDecisions.value = next
}

function undoMerge() {
  undoAction()
}

function applyTransform(kind: TextTransform) {
  pushHistory()
  left.value = transformText(left.value, kind)
  right.value = transformText(right.value, kind)
  extraVersions.forEach(v => { v.text = transformText(v.text, kind) })
  if (realTimeCompare.value) scheduleDiff()
}

function effectiveRowSide(rowIndex: number): MergeSide {
  if (!result.value) return 'right'
  return rowMergeSide(result.value, { rows: rowDecisions.value }, rowIndex)
}

function hunkState(hunkId: number): MergeSide | 'mixed' {
  if (!result.value) return 'right'
  return hunkMergeState(result.value, { rows: rowDecisions.value }, hunkId)
}

function hunkSummary(hunkId: number): string {
  const hunk = result.value?.hunks[hunkId]
  if (!hunk || !result.value) return ''
  const counts = { change: 0, remove: 0, add: 0 }
  for (let index = hunk.rowStart; index < hunk.rowEnd; index++) {
    const type = result.value.rows[index]!.type
    if (type !== 'equal') counts[type]++
  }
  const parts: string[] = []
  if (counts.change) parts.push(`${counts.change} ${t('changed')}`)
  if (counts.remove) parts.push(`${counts.remove} ${t('removed')}`)
  if (counts.add) parts.push(`${counts.add} ${t('added')}`)
  return parts.join(' · ')
}

// Change statistics for the two-sided badges (Walter 18/12): lines and
// characters removed/added, changed pairs counted on both sides.
function diffStatsDetail(res: DiffResult, leftText: string, rightText: string) {
  const countLines = (text: string) => text === '' ? 0 : text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n').length
  let removedChars = 0
  let addedChars = 0
  for (const row of res.rows) {
    if ((row.type === 'remove' || row.type === 'change') && row.leftText !== null) removedChars += row.leftText.length
    if ((row.type === 'add' || row.type === 'change') && row.rightText !== null) addedChars += row.rightText.length
  }
  const leftLines = countLines(leftText)
  const rightLines = countLines(rightText)
  const pct = (part: number, total: number) => total ? Math.round((part / total) * 1000) / 10 : 0
  return {
    leftLines, rightLines,
    removedLines: res.stats.removed + res.stats.changed,
    addedLines: res.stats.added + res.stats.changed,
    changed: res.stats.changed,
    leftChars: leftText.length, rightChars: rightText.length,
    removedChars, addedChars,
    removedLinesPct: pct(res.stats.removed + res.stats.changed, leftLines),
    addedLinesPct: pct(res.stats.added + res.stats.changed, rightLines),
    removedCharsPct: pct(removedChars, leftText.length),
    addedCharsPct: pct(addedChars, rightText.length),
  }
}
const mainStats = computed(() => result.value ? diffStatsDetail(result.value, left.value, right.value) : null)
async function copySide(side: 'left' | 'right') {
  await copyText(side === 'left' ? left.value : right.value,
    locale.value === 'vi' ? 'Đã copy toàn bộ bản này.' : 'Copied this whole version.')
}

function onLinePointerDown(event: PointerEvent) {
  pointerDown = { x: event.clientX, y: event.clientY }
}

async function onLineClick(event: MouseEvent, rowIndex: number, side: 'left' | 'right', text: string | null) {
  if (text === null) return
  const down = pointerDown ?? { x: event.clientX, y: event.clientY }
  pointerDown = null
  if (!shouldCopyOnClick({
    selectionText: window.getSelection()?.toString() ?? '',
    downX: down.x,
    downY: down.y,
    upX: event.clientX,
    upY: event.clientY,
  })) return
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    return
  }
  copiedKey.value = `${rowIndex}-${side}`
  notice.value = t('copiedLine')
  if (copiedTimer) clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => { copiedKey.value = '' }, 1200)
}

function goToFirstHunk() {
  if (!result.value?.hunks.length) return
  currentHunk.value = 0
  const hunk = result.value.hunks[0]
  if (hunk) document.getElementById(`dv-hunk-${hunk.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
}

function goToHunk(delta: number) {
  if (!result.value?.hunks.length) return
  currentHunk.value = (currentHunk.value + delta + result.value.hunks.length) % result.value.hunks.length
  const hunk = result.value.hunks[currentHunk.value]
  if (!hunk) return
  document.getElementById(`dv-hunk-${hunk.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
}

async function readFile(file: File, side: 'left' | 'right' | number) {
  const buffer = await file.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  // Format files belong to the format tool below; say so instead of
  // pretending they are text (auto-detection lives there, phase 2).
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (['xlsx', 'xls', 'ods', 'pdf', 'docx', 'pptx', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'zip'].includes(ext)) {
    errorMessage.value = locale.value === 'vi'
      ? `File .${ext} thuộc công cụ so sánh theo định dạng ở mục bên dưới — kéo-thả vào đó để tự nhận diện và so đúng chế độ.`
      : `.${ext} files belong to the format comparison tool below — drop it there for auto-detection.`
    return
  }
  const encoding = await import('@diffviet/format-core/encoding')
  const decoded = encoding.decodeText(bytes)
  if (decoded.binarySuspect) {
    errorMessage.value = t('binaryFile')
    return
  }
  const lineCount = decoded.text.split('\n').length
  const assessment = encoding.assessTextSize(file.size, lineCount)
  if (assessment.tier === 'reject') {
    errorMessage.value = locale.value === 'vi' ? assessment.messageVi : assessment.messageEn
    return
  }
  if (assessment.tier === 'line-only') granularity.value = 'line'
  else if (assessment.tier === 'reduced' && granularity.value === 'char') granularity.value = 'word'
  if (assessment.messageVi) notice.value = locale.value === 'vi' ? assessment.messageVi : assessment.messageEn
  pushHistory()
  const label = `${file.name} (${decoded.encoding}${decoded.bom ? ' BOM' : ''} · ${decoded.lineEndings.dominant})`
  if (side === 'left') {
    left.value = decoded.text
    leftName.value = label
  } else if (side === 'right') {
    right.value = decoded.text
    rightName.value = label
  } else {
    extraVersions[side - 2]!.text = decoded.text
    extraVersions[side - 2]!.name = label
  }
}

function onDrop(event: DragEvent, side: 'left' | 'right' | number) {
  event.preventDefault()
  dragSide.value = null
  const file = event.dataTransfer?.files?.[0]
  if (file) readFile(file, side)
}

function onPick(event: Event, side: 'left' | 'right' | number) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) readFile(file, side)
  input.value = ''
}

function loadSample() {
  pushHistory()
  left.value = props.sampleLeft || SAMPLE_LEFT
  right.value = props.sampleRight || SAMPLE_RIGHT
  extraVersions[0]!.text = SAMPLE_LEFT.replace('12 tháng', '18 tháng').replace('10.000.000', '11.000.000')
  extraVersions[1]!.text = SAMPLE_RIGHT.replace('24 tháng', '36 tháng')
  extraVersions[2]!.text = `${SAMPLE_RIGHT}\nĐiều 6: Chấm dứt hợp đồng báo trước 30 ngày.`
}

function swap() {
  pushHistory()
  ;[left.value, right.value] = [right.value, left.value]
  ;[leftName.value, rightName.value] = [rightName.value, leftName.value]
  nextTick(() => { syncGutter('left'); syncGutter('right') })
}

// Single download button with a dropdown: merged result first
// (default, extension follows the language), then HTML report, patch.
const downloadOptions = computed(() => [
  { id: 'merged', label: t('downloadText'), detail: mergedFileName.value, icon: 'file-text' },
  { id: 'html', label: t('downloadHtml'), detail: 'diffviet-diff.html', icon: 'file-code' },
  { id: 'patch', label: t('downloadPatch'), detail: 'diffviet.patch', icon: 'download' },
])

function onDownloadSelect(id: string) {
  if (id === 'merged') download(mergedFileName.value, mergedText.value)
  else if (id === 'html') void exportHtml()
  else if (id === 'patch') void exportPatch(true)
}

function download(name: string, content: string, type = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  URL.revokeObjectURL(url)
}

async function copyText(text: string, message: string) {
  await navigator.clipboard.writeText(text)
  notice.value = message
}

async function exportPatch(downloadIt: boolean) {
  const core = await import('@diffviet/diff-core')
  const pair = canonicalPair.value ?? { left: left.value, right: right.value }
  const patch = core.createUnifiedPatch(pair.left, pair.right, {
    leftName: leftName.value,
    rightName: rightName.value,
    contextLines: contextLines.value,
  })
  if (downloadIt) download('diffviet.patch', patch)
  else await copyText(patch, t('copied'))
}

async function exportHtml() {
  if (!result.value) return
  const core = await import('@diffviet/diff-core')
  download('diffviet-diff.html', core.createStandaloneHtml(result.value, {
    title: `DiffViet — ${leftName.value} ↔ ${rightName.value}`,
    leftName: leftName.value,
    rightName: rightName.value,
  }), 'text/html;charset=utf-8')
}

async function shareLink() {
  const core = await import('@diffviet/diff-core')
  const fragment = await core.encodeShareFragment({ left: left.value, right: right.value, options: options.value })
  const url = `${location.origin}${location.pathname}#s=${fragment}`
  await copyText(url, url.length > 8000 ? `${t('shareCopied')} ${t('shareTooLong')}` : t('shareCopied'))
}

// Comparison options persistence (Walter 18/12): signed-in users get
// their options auto-saved (debounced) to the account's diffDefaults on
// the server; guests always start from the built-in defaults — nothing
// is kept in localStorage. On the static Pages build there is no API,
// so ensureLoaded() reports 'disabled' and defaults apply silently.
let defaultsReady = false
let defaultsSaveTimer: ReturnType<typeof setTimeout> | null = null

function currentDefaults(): DiffDefaults {
  return {
    viewMode: viewMode.value,
    granularity: granularity.value,
    ignoreWhitespace: ignoreWhitespace.value,
    ignoreCase: ignoreCase.value,
    ignoreBlank: ignoreBlank.value,
    ignoreDiacritics: ignoreDiacritics.value,
    customPatternsText: customPatternsText.value,
    foldEnabled: foldEnabled.value,
    wrapLines: wrapLines.value,
    language: language.value,
    contextLines: contextLines.value,
    engine: engine.value,
    algorithm: algorithm.value,
    versionCount: versionCount.value,
    structuralCompare: structuralCompare.value,
    realTimeCompare: realTimeCompare.value,
    ignoreQuoteStyles: ignoreQuoteStyles.value,
    ignoreDashStyles: ignoreDashStyles.value,
    ignorePhrasesText: ignorePhrasesText.value,
    appearance: appearance.value,
  }
}

function applyDefaults(defaults: DiffDefaults) {
  if (defaults.viewMode === 'side' || defaults.viewMode === 'unified') viewMode.value = defaults.viewMode
  if (defaults.granularity) granularity.value = defaults.granularity
  if (defaults.ignoreWhitespace) ignoreWhitespace.value = defaults.ignoreWhitespace
  ignoreCase.value = !!defaults.ignoreCase
  ignoreBlank.value = !!defaults.ignoreBlank
  ignoreDiacritics.value = !!defaults.ignoreDiacritics
  customPatternsText.value = defaults.customPatternsText ?? ''
  foldEnabled.value = defaults.foldEnabled !== false
  wrapLines.value = defaults.wrapLines !== false
  if (defaults.language && (LANGUAGES as readonly string[]).includes(defaults.language)) {
    language.value = defaults.language as Language
  }
  if (typeof defaults.contextLines === 'number') contextLines.value = defaults.contextLines
  if (defaults.engine) engine.value = defaults.engine
  if (defaults.algorithm) algorithm.value = defaults.algorithm
  versionCount.value = clampVersionCount(defaults.versionCount, 2, 5)
  if (typeof defaults.structuralCompare === 'boolean') structuralCompare.value = defaults.structuralCompare
  if (typeof defaults.realTimeCompare === 'boolean') realTimeCompare.value = defaults.realTimeCompare
  ignoreQuoteStyles.value = !!defaults.ignoreQuoteStyles
  ignoreDashStyles.value = !!defaults.ignoreDashStyles
  ignorePhrasesText.value = defaults.ignorePhrasesText ?? ''
  appearance.value = defaults.appearance ?? null
}

async function saveDefaults() {
  const profile = acct.state.value.profile
  if (acct.state.value.status !== 'authed' || !profile) return
  const settings = { ...(profile.settings ?? {}), diffDefaults: currentDefaults() }
  try {
    await acct.updateSettings(settings, profile.settingsVersion ?? 0)
  } catch {
    // One retry after a refresh covers a settingsVersion conflict from
    // another tab/device; only a real failure is surfaced.
    try {
      const fresh = await acct.refreshProfile()
      if (!fresh) throw new Error('signed out')
      await acct.updateSettings(
        { ...(fresh.settings ?? {}), diffDefaults: currentDefaults() },
        fresh.settingsVersion ?? 0,
      )
    } catch {
      errorMessage.value = locale.value === 'vi'
        ? 'Không lưu được tuỳ chọn vào tài khoản. Kiểm tra kết nối rồi thử lại.'
        : 'Could not save your options to your account. Check your connection and try again.'
    }
  }
}

watch(
  [viewMode, granularity, ignoreWhitespace, ignoreCase, ignoreBlank, ignoreDiacritics,
    customPatternsText, foldEnabled, wrapLines, language, contextLines, engine, algorithm, versionCount, structuralCompare,
    realTimeCompare, ignoreQuoteStyles, ignoreDashStyles, ignorePhrasesText, appearance],
  () => {
    if (!defaultsReady || acct.state.value.status !== 'authed') return
    if (defaultsSaveTimer) clearTimeout(defaultsSaveTimer)
    defaultsSaveTimer = setTimeout(saveDefaults, 800)
  },
)

async function restoreHistory(entry: HistoryEntry) {
  pushHistory()
  // Restoring must not save a new history version of the same content.
  lastHistoryHash = historyContentHash(entry.left, entry.right)
  if (historyTimer) clearTimeout(historyTimer)
  left.value = entry.left
  right.value = entry.right
  leftName.value = entry.leftName
  rightName.value = entry.rightName
  showHistory.value = false
}

function rowSign(row: DiffRow, side: 'left' | 'right'): string {
  if (row.type === 'equal') return ' '
  // '~' marks a changed pair so it never reads as pure removal/addition.
  if (row.type === 'change') return '~'
  if (side === 'left') return row.type === 'add' ? ' ' : '−'
  return row.type === 'remove' ? ' ' : '+'
}

function onKeydown(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null
  const inEditable = !!target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.isContentEditable)
  if ((event.ctrlKey || event.metaKey) && !inEditable && event.key.toLowerCase() === 'z') {
    event.preventDefault()
    if (event.shiftKey) redoAction()
    else undoAction()
  }
  else if ((event.ctrlKey || event.metaKey) && !inEditable && event.key.toLowerCase() === 'y') {
    event.preventDefault()
    redoAction()
  }
  else if (event.altKey && event.key === 'Home') { event.preventDefault(); goToFirstHunk() }
  else if (event.key === 'Escape' && showAppearance.value) { event.preventDefault(); showAppearance.value = false }
  else if (event.key === 'Escape' && showHistory.value) { event.preventDefault(); showHistory.value = false }
  else if (event.key === 'Escape' && showShortcuts.value) { event.preventDefault(); showShortcuts.value = false }
  else if (event.key === 'Escape' && showOptions.value) { event.preventDefault(); showOptions.value = false }
  else if (event.altKey && event.key === 'ArrowDown') { event.preventDefault(); goToHunk(1) }
  else if (event.altKey && event.key === 'ArrowUp') { event.preventDefault(); goToHunk(-1) }
  else if (event.altKey && event.key === '1' && result.value?.hunks[currentHunk.value]) decide(result.value.hunks[currentHunk.value]!.id, 'left')
  else if (event.altKey && event.key === '2' && result.value?.hunks[currentHunk.value]) decide(result.value.hunks[currentHunk.value]!.id, 'right')
  else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    showShortcuts.value = !showShortcuts.value
  }
  else if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); runDiff() }
  else if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'u') {
    event.preventDefault()
    viewMode.value = viewMode.value === 'side' ? 'unified' : 'side'
  }
  else if (event.key === 'Escape' && expandedSide.value) expandedSide.value = null
  else if (event.key === 'Escape' && running.value) cancel()
}

const SAMPLE_LEFT = `Hợp đồng dịch vụ
Điều 1: Bên A cung cấp dịch vụ tư vấn.
Điều 2: Thời hạn 12 tháng kể từ ngày ký.
Điều 3: Phí dịch vụ 10.000.000 đồng/tháng.
Điều 4: Thanh toán trong 15 ngày.`
const SAMPLE_RIGHT = `Hợp đồng dịch vụ
Điều 1: Bên A cung cấp dịch vụ tư vấn và đào tạo.
Điều 2: Thời hạn 24 tháng kể từ ngày ký.
Điều 3: Phí dịch vụ 12.000.000 đồng/tháng.
Điều 4: Thanh toán trong 15 ngày.
Điều 5: Bảo mật thông tin hai bên.`

onMounted(async () => {
  // Drop the legacy guest profile so stale local options never apply.
  try { localStorage.removeItem('diffviet-profile') } catch { /* private mode */ }
  await acct.ensureLoaded()
  if (acct.state.value.status === 'authed') {
    applyDefaults(acct.state.value.profile?.settings?.diffDefaults ?? {})
  }
  if (left.value || right.value) scheduleDiff()
  window.addEventListener('keydown', onKeydown)
  history.value = await listHistory().catch(() => [])
  if (location.hash.startsWith('#s=')) {
    try {
      const core = await import('@diffviet/diff-core')
      const payload = await core.decodeShareFragment(location.hash.slice(3))
      left.value = payload.left
      right.value = payload.right
      if (payload.options) {
        ignoreCase.value = !!payload.options.ignoreCase
        ignoreBlank.value = !!payload.options.ignoreBlankLines
        ignoreDiacritics.value = !!payload.options.ignoreVietnameseDiacritics
        ignoreWhitespace.value = payload.options.ignoreWhitespace ?? 'none'
        granularity.value = payload.options.granularity ?? 'word'
      }
    } catch {
      errorMessage.value = locale.value === 'vi' ? 'Link chia sẻ không đọc được hoặc đã hỏng.' : 'This share link could not be read.'
    }
  }
  defaultsReady = true
})

onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <section class="space-y-4" :aria-label="t('compare')" :style="appearanceCssVars(appearance)">
    <div class="flex flex-wrap items-center gap-2">
      <IconBtn icon="sample" :label="t('sample')" @click="loadSample" />
      <IconBtn icon="swap" :label="t('swap')" @click="swap" />
      <IconBtn icon="trash" danger :label="t('clear')" @click="pushHistory(); left = ''; right = ''; extraVersions.forEach(v => v.text = ''); result = null; extraResults = [null, null, null]" />
      <IconBtn icon="undo" :disabled="!canUndo" :label="locale === 'vi' ? 'Hoàn tác (Ctrl+Z)' : 'Undo (Ctrl+Z)'" @click="undoAction" />
      <IconBtn icon="redo" :disabled="!canRedo" :label="locale === 'vi' ? 'Làm lại (Ctrl+Shift+Z)' : 'Redo (Ctrl+Shift+Z)'" @click="redoAction" />
      <IconBtn v-if="!realTimeCompare" icon="compare" primary :label="t('compare')" :text="t('compare')" @click="runDiff" />
      <!-- No Compare button: diff re-runs automatically (350ms debounce);
           Ctrl/Cmd+Enter still forces a run. -->
      <span v-if="running" role="status" class="inline-flex items-center gap-1.5 text-sm text-neutral-500 dark:text-neutral-400">
        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="animate-spin"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>
        {{ t('computing') }}
      </span>
      <IconBtn v-if="running" icon="x" danger :label="t('cancel')" @click="cancel" />
      <span class="mx-1 hidden h-6 w-px bg-neutral-300 dark:bg-neutral-700 sm:block" />
      <IconBtn icon="columns" :active="viewMode === 'side'" :label="t('sideBySide')" @click="viewMode = 'side'" />
      <IconBtn icon="rows" :active="viewMode === 'unified'" :label="t('unified')" @click="viewMode = 'unified'" />
      <span class="mx-1 hidden h-6 w-px bg-neutral-300 dark:bg-neutral-700 sm:block" />
        <IconBtn icon="history" :active="showHistory" :label="`${t('history')} (${history.length})`" @click="showHistory = !showHistory"><span class="text-xs">{{ history.length }}</span></IconBtn>
      <IconBtn icon="settings" :active="showOptions" :label="locale === 'vi' ? 'Tuỳ chọn so sánh' : 'Comparison options'" @click="showOptions = true" />
    </div>

    <Teleport to="body">
      <div
        v-if="showHistory"
        class="fixed inset-0 z-[60] flex items-start justify-center bg-neutral-950/40 p-4 backdrop-blur-sm"
        @click.self="showHistory = false"
      >
        <div
          role="dialog" aria-modal="true" :aria-label="t('history')"
          class="mt-[8vh] max-h-[84vh] w-full min-w-0 max-w-xl overflow-x-hidden overflow-y-auto rounded-xl bg-white shadow-2xl ring-1 ring-neutral-200 dark:bg-neutral-900 dark:ring-neutral-700"
        >
          <div class="flex items-center justify-between gap-3 border-b border-neutral-200 px-4 py-3 dark:border-neutral-700">
            <h2 class="font-semibold">{{ t('history') }} ({{ history.length }})</h2>
            <button
              type="button"
              class="shrink-0 rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
              :title="locale === 'vi' ? 'Đóng (Esc)' : 'Close (Esc)'" :aria-label="locale === 'vi' ? 'Đóng' : 'Close'"
              @click="showHistory = false"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
            </button>
          </div>
          <div class="px-4 py-4">
            <p v-if="!history.length" class="text-sm">{{ t('historyEmpty') }}</p>
            <ol v-else class="relative space-y-1">
              <span class="absolute bottom-3 left-[5px] top-3 w-px bg-neutral-200 dark:bg-neutral-700" aria-hidden="true" />
              <li v-for="(entry, index) in history" :key="entry.id" class="relative pl-6">
                <span
                  class="absolute left-0 top-3.5 h-[11px] w-[11px] rounded-full ring-2 ring-white dark:ring-neutral-900"
                  :class="index === 0 ? 'bg-teal-600 dark:bg-teal-400' : 'bg-neutral-300 dark:bg-neutral-600'"
                  aria-hidden="true"
                />
                <div
                  class="group flex items-start gap-2 rounded-lg px-3 py-2"
                  :class="index === 0 ? 'bg-teal-50 dark:bg-teal-950/60' : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/60'"
                >
                  <button type="button" class="min-w-0 flex-1 text-left" @click="restoreHistory(entry)">
                    <span class="block text-sm font-medium">{{ formatHistoryTime(entry.createdAt, locale) }}</span>
                    <span class="block truncate text-sm text-neutral-600 dark:text-neutral-300">{{ entry.title }}</span>
                    <span class="block text-xs text-neutral-500 dark:text-neutral-400">{{ formatRelativeTime(entry.createdAt, Date.now(), locale) }}</span>
                  </button>
                  <UButton size="xs" color="error" variant="ghost" class="shrink-0 opacity-0 transition-opacity focus:opacity-100 group-hover:opacity-100" :aria-label="locale === 'vi' ? 'Xoá mục này' : 'Delete this entry'" @click="deleteHistory(entry.id).then(async () => history = await listHistory())">×</UButton>
                </div>
              </li>
            </ol>
            <div v-if="history.length" class="mt-3 flex justify-end">
              <IconBtn icon="trash" danger :label="t('deleteAll')" @click="clearHistory().then(() => history = [])" />
            </div>
          </div>
        </div>
      </div>
    </Teleport>

    <Teleport to="body">
      <div
        v-if="showOptions"
        class="fixed inset-0 z-[60] flex items-start justify-center bg-neutral-950/40 p-4 backdrop-blur-sm"
        @click.self="showOptions = false"
      >
        <div
          role="dialog" aria-modal="true"
          :aria-label="locale === 'vi' ? 'Tuỳ chọn so sánh' : 'Comparison options'"
          class="mt-[8vh] max-h-[84vh] w-full min-w-0 max-w-2xl overflow-x-hidden overflow-y-auto rounded-xl bg-white shadow-2xl ring-1 ring-neutral-200 dark:bg-neutral-900 dark:ring-neutral-700"
        >
          <div class="flex items-center justify-between gap-3 border-b border-neutral-200 px-4 py-3 dark:border-neutral-700">
            <h2 class="font-semibold">{{ locale === 'vi' ? 'Tuỳ chọn so sánh' : 'Comparison options' }}</h2>
            <button
              type="button"
              class="shrink-0 rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
              :title="locale === 'vi' ? 'Đóng (Esc)' : 'Close (Esc)'"
              :aria-label="locale === 'vi' ? 'Đóng' : 'Close'"
              @click="showOptions = false"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
            </button>
          </div>
          <div class="px-4 pb-4">
            <h3 class="mt-3 text-xs font-semibold uppercase tracking-wide text-neutral-500">{{ locale === 'vi' ? 'Hiển thị' : 'Display' }}</h3>
            <div class="mt-2 grid min-w-0 gap-3 sm:grid-cols-2">
              <div class="block min-w-0 text-sm">{{ locale === 'vi' ? 'Bố cục' : 'Layout' }}
                <div class="mt-1 flex overflow-hidden rounded-md border border-neutral-300 dark:border-neutral-700" role="group" :aria-label="locale === 'vi' ? 'Bố cục' : 'Layout'">
                  <button type="button" class="flex-1 px-2 py-1" :class="viewMode === 'side' ? 'bg-teal-600 font-medium text-white' : 'hover:bg-neutral-100 dark:hover:bg-neutral-800'" @click="viewMode = 'side'">{{ t('sideBySide') }}</button>
                  <button type="button" class="flex-1 px-2 py-1" :class="viewMode === 'unified' ? 'bg-teal-600 font-medium text-white' : 'hover:bg-neutral-100 dark:hover:bg-neutral-800'" @click="viewMode = 'unified'">{{ t('unified') }}</button>
                </div>
              </div>
              <label class="block min-w-0 text-sm">{{ t('versionCount') }}
                <select v-model.number="versionCount" class="mt-1 block w-full min-w-0 rounded-md border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700">
                  <option v-for="n in [2, 3, 4, 5]" :key="n" :value="n">{{ n }}</option>
                </select>
              </label>
              <label class="flex min-w-0 items-center gap-2 text-sm"><input v-model="realTimeCompare" type="checkbox"> {{ locale === 'vi' ? 'So sánh tự động khi gõ' : 'Compare automatically while typing' }}</label>
              <label class="flex min-w-0 items-center gap-2 text-sm">
                <input type="checkbox" :checked="ignoreWhitespace === 'all'" @change="ignoreWhitespace = ($event.target as HTMLInputElement).checked ? 'all' : 'none'">
                {{ locale === 'vi' ? 'Ẩn thay đổi khoảng trắng' : 'Hide whitespace changes' }}
              </label>
              <label class="flex min-w-0 items-center gap-2 text-sm"><input v-model="foldEnabled" type="checkbox"> {{ locale === 'vi' ? 'Ẩn dòng không đổi (gấp đoạn)' : 'Hide unchanged lines (fold)' }}</label>
              <label class="flex min-w-0 items-center gap-2 text-sm"><input v-model="wrapLines" type="checkbox"> {{ t('wrap') }}</label>
              <label class="block min-w-0 text-sm">{{ t('granularity') }}
                <select v-model="granularity" class="mt-1 block w-full min-w-0 rounded-md border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700">
                  <option value="line">{{ t('line') }}</option>
                  <option value="word">{{ t('word') }}</option>
                  <option value="char">{{ t('char') }}</option>
                </select>
              </label>
              <label class="block min-w-0 text-sm">{{ t('language') }}
                <select v-model="language" class="mt-1 block w-full min-w-0 rounded-md border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700">
                  <option v-for="lang in LANGUAGES" :key="lang" :value="lang">{{ lang === 'auto' ? t('auto') : lang === 'plain' ? t('plain') : lang }}</option>
                </select>
              </label>
              <label class="block min-w-0 text-sm">{{ t('engine') }}
                <select v-model="engine" class="mt-1 block w-full min-w-0 rounded-md border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700">
                  <option value="auto">{{ t('engineAuto') }}</option>
                  <option value="wasm">{{ t('engineWasm') }}</option>
                  <option value="jsdiff">{{ t('engineJs') }}</option>
                </select>
              </label>
              <label v-if="engine !== 'jsdiff'" class="block min-w-0 text-sm">{{ t('algorithm') }}
                <select v-model="algorithm" class="mt-1 block w-full min-w-0 rounded-md border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700">
                  <option value="histogram">Histogram</option>
                  <option value="patience">Patience</option>
                  <option value="myers">Myers</option>
                </select>
              </label>
              <label v-if="structuredKind" class="flex min-w-0 items-center gap-2 text-sm sm:col-span-2">
                <input v-model="structuralCompare" type="checkbox">
                {{ locale === 'vi' ? `So sánh theo cấu trúc (${structuredKind.toUpperCase()}, bỏ qua thứ tự khoá/format)` : `Structural compare (${structuredKind.toUpperCase()}, ignore key order/formatting)` }}
              </label>
            </div>
            <button type="button" class="mt-3 flex w-full items-center justify-between rounded-md border border-neutral-300 px-3 py-2 text-sm hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800" @click="openAppearance">
              <span>{{ locale === 'vi' ? 'Đổi giao diện (màu dòng/đoạn thay đổi)' : 'Change appearance (diff colors)' }}</span>
              <span aria-hidden="true">›</span>
            </button>

            <h3 class="mt-5 text-xs font-semibold uppercase tracking-wide text-neutral-500">{{ locale === 'vi' ? 'Xử lý' : 'Process' }}</h3>
            <p class="mt-2 text-sm font-medium">{{ locale === 'vi' ? 'Bỏ qua khác biệt ở' : 'Ignore differences in' }}</p>
            <div class="mt-2 grid min-w-0 gap-3 sm:grid-cols-2">
              <label class="flex min-w-0 items-center gap-2 text-sm"><input v-model="ignoreQuoteStyles" type="checkbox"> {{ locale === 'vi' ? 'Dấu ngoặc kép các kiểu' : 'Quotation mark styles' }} <span class="text-neutral-400">' " “ ” ‘ ’</span></label>
              <label class="flex min-w-0 items-center gap-2 text-sm"><input v-model="ignoreDashStyles" type="checkbox"> {{ locale === 'vi' ? 'Dấu gạch ngang các kiểu' : 'Dash styles' }} <span class="text-neutral-400">- – —</span></label>
              <label class="block min-w-0 text-sm">{{ t('ignoreWhitespace') }}
                <select v-model="ignoreWhitespace" class="mt-1 block w-full min-w-0 rounded-md border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700">
                  <option value="none">{{ t('wsNone') }}</option>
                  <option value="trim">{{ t('wsTrim') }}</option>
                  <option value="all">{{ t('wsAll') }}</option>
                </select>
              </label>
              <label class="flex min-w-0 items-center gap-2 text-sm"><input v-model="ignoreCase" type="checkbox"> {{ t('ignoreCase') }}</label>
              <label class="flex min-w-0 items-center gap-2 text-sm"><input v-model="ignoreBlank" type="checkbox"> {{ t('ignoreBlank') }}</label>
              <label class="flex min-w-0 items-center gap-2 text-sm"><input v-model="ignoreDiacritics" type="checkbox"> {{ t('ignoreDiacritics') }}</label>
              <label class="block min-w-0 text-sm sm:col-span-2">{{ locale === 'vi' ? 'Quy tắc bỏ qua tuỳ chỉnh (từ/cụm/ký tự, mỗi dòng một quy tắc)' : 'Custom ignore rules (word/phrase/character, one per line)' }}
                <textarea v-model="ignorePhrasesText" rows="2" class="mt-1 w-full rounded-md border border-neutral-300 bg-transparent p-2 text-xs dark:border-neutral-700" :placeholder="locale === 'vi' ? 'Ví dụ: [chưa VAT]' : 'e.g. [draft]'" />
              </label>
              <label class="block min-w-0 text-sm sm:col-span-2">{{ t('customIgnore') }}
                <textarea v-model="customPatternsText" rows="2" class="mt-1 w-full rounded-md border border-neutral-300 bg-transparent p-2 font-mono text-xs dark:border-neutral-700" placeholder="\d{4}-\d{2}-\d{2}T[\d:]+&#10;build-\d+" />
              </label>
            </div>
            <p class="mt-4 text-sm font-medium">{{ locale === 'vi' ? 'Biến đổi văn bản (áp dụng mọi ô, hoàn tác được)' : 'Transform text (all panes, undoable)' }}</p>
            <div class="mt-2 flex flex-wrap gap-2">
              <button type="button" class="rounded-md bg-teal-50 px-3 py-1.5 text-sm text-teal-700 hover:bg-teal-100 dark:bg-teal-950 dark:text-teal-300" @click="applyTransform('lowercase')">{{ locale === 'vi' ? 'Chuyển chữ thường' : 'To lowercase' }}</button>
              <button type="button" class="rounded-md bg-teal-50 px-3 py-1.5 text-sm text-teal-700 hover:bg-teal-100 dark:bg-teal-950 dark:text-teal-300" @click="applyTransform('sortLines')">{{ locale === 'vi' ? 'Sắp xếp dòng A–Z' : 'Sort lines A–Z' }}</button>
              <button type="button" class="rounded-md bg-teal-50 px-3 py-1.5 text-sm text-teal-700 hover:bg-teal-100 dark:bg-teal-950 dark:text-teal-300" @click="applyTransform('joinLines')">{{ locale === 'vi' ? 'Thay xuống dòng bằng dấu cách' : 'Replace line breaks with spaces' }}</button>
              <button type="button" class="rounded-md bg-teal-50 px-3 py-1.5 text-sm text-teal-700 hover:bg-teal-100 dark:bg-teal-950 dark:text-teal-300" @click="applyTransform('trimWhitespace')">{{ locale === 'vi' ? 'Cắt khoảng trắng thừa' : 'Trim whitespace' }}</button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>

    <Teleport to="body">
      <div v-if="showAppearance" class="fixed inset-0 z-[70] flex items-start justify-center bg-neutral-950/40 p-4 backdrop-blur-sm" @click.self="showAppearance = false">
        <div role="dialog" aria-modal="true" :aria-label="locale === 'vi' ? 'Đổi giao diện' : 'Change appearance'" class="mt-[6vh] max-h-[88vh] w-full min-w-0 max-w-2xl overflow-x-hidden overflow-y-auto rounded-xl bg-white shadow-2xl ring-1 ring-neutral-200 dark:bg-neutral-900 dark:ring-neutral-700">
          <div class="flex items-center justify-between gap-3 border-b border-neutral-200 px-4 py-3 dark:border-neutral-700">
            <h2 class="font-semibold">{{ locale === 'vi' ? 'Đổi giao diện' : 'Change appearance' }}</h2>
            <button type="button" class="shrink-0 rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800" :aria-label="locale === 'vi' ? 'Đóng' : 'Close'" @click="showAppearance = false">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
            </button>
          </div>
          <div class="space-y-3 px-4 py-4">
            <div v-for="target in appearanceTargets" :key="target.id" class="flex flex-wrap items-center gap-3 rounded-lg border border-neutral-200 p-3 dark:border-neutral-800">
              <span class="min-w-36 flex-1 rounded px-2 py-1 font-mono text-sm" :style="{ color: appearanceDraft[target.id].color, background: appearanceDraft[target.id].background, fontWeight: appearanceDraft[target.id].bold ? 700 : 400, fontStyle: appearanceDraft[target.id].italic ? 'italic' : 'normal', textDecoration: [appearanceDraft[target.id].underline ? 'underline' : '', appearanceDraft[target.id].strikethrough ? 'line-through' : ''].filter(Boolean).join(' ') || 'none' }">{{ locale === 'vi' ? target.vi : target.en }}</span>
              <label class="flex items-center gap-1 text-xs">{{ locale === 'vi' ? 'Màu chữ' : 'Text' }} <input v-model="appearanceDraft[target.id].color" type="color" class="h-7 w-9 cursor-pointer rounded border border-neutral-300 bg-transparent dark:border-neutral-700"></label>
              <label class="flex items-center gap-1 text-xs">{{ locale === 'vi' ? 'Màu nền' : 'Highlight' }} <input v-model="appearanceDraft[target.id].background" type="color" class="h-7 w-9 cursor-pointer rounded border border-neutral-300 bg-transparent dark:border-neutral-700"></label>
              <label class="flex items-center gap-1 text-xs"><input v-model="appearanceDraft[target.id].bold" type="checkbox"> {{ locale === 'vi' ? 'Đậm' : 'Bold' }}</label>
              <label class="flex items-center gap-1 text-xs"><input v-model="appearanceDraft[target.id].italic" type="checkbox"> {{ locale === 'vi' ? 'Nghiêng' : 'Italic' }}</label>
              <label class="flex items-center gap-1 text-xs"><input v-model="appearanceDraft[target.id].underline" type="checkbox"> {{ locale === 'vi' ? 'Gạch chân' : 'Underline' }}</label>
              <label class="flex items-center gap-1 text-xs"><input v-model="appearanceDraft[target.id].strikethrough" type="checkbox"> {{ locale === 'vi' ? 'Gạch ngang' : 'Strikethrough' }}</label>
            </div>
            <div class="flex flex-wrap gap-2">
              <button type="button" class="rounded-md bg-teal-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-700" @click="saveAppearance">{{ locale === 'vi' ? 'Áp dụng' : 'Apply' }}</button>
              <button type="button" class="rounded-md bg-neutral-100 px-3 py-1.5 text-sm hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700" @click="resetAppearance">{{ locale === 'vi' ? 'Khôi phục mặc định' : 'Restore defaults' }}</button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>

    <div class="grid gap-4" :class="panesGridCls" :style="panesGridStyle">
      <div
        v-for="side in (['left', 'right'] as const)" :key="side"
        class="rounded-lg border-2 p-3"
        :class="dragSide === side ? 'border-teal-500' : 'border-neutral-200 dark:border-neutral-800'"
        @dragover.prevent="dragSide = side" @dragleave="dragSide = null" @drop="onDrop($event, side)"
      >
        <div class="mb-2 flex items-center justify-between gap-2">
          <label :for="`dv-${side}`" class="min-w-0 truncate font-medium" :title="displayFileName(side === 'left' ? leftName : rightName)">
            {{ side === 'left' ? t('original') : t('modified') }}
            <span v-if="displayFileName(side === 'left' ? leftName : rightName)" class="text-sm font-normal text-neutral-500">({{ displayFileName(side === 'left' ? leftName : rightName) }})</span>
          </label>
          <span class="flex items-center gap-1">
          <button type="button" class="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-teal-700 dark:hover:bg-neutral-800 dark:hover:text-teal-300" :title="locale === 'vi' ? 'Phóng to để xem' : 'Expand to view'" :aria-label="locale === 'vi' ? 'Phóng to để xem' : 'Expand to view'" @click="expandedSide = side">
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" x2="14" y1="3" y2="10"/><line x1="3" x2="10" y1="21" y2="14"/></svg>
          </button>
          <button type="button" class="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-teal-700 dark:hover:bg-neutral-800 dark:hover:text-teal-300" :title="locale === 'vi' ? 'Nhập từ link GitHub / URL' : 'Import from GitHub / URL link'" :aria-label="locale === 'vi' ? 'Nhập từ link GitHub / URL' : 'Import from GitHub / URL link'" @click="linkImportSide = side">
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
          </button>
          <label class="cursor-pointer rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-teal-700 dark:hover:bg-neutral-800 dark:hover:text-teal-300" :title="t('openFile')" :aria-label="t('openFile')">
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/></svg>
            <span class="sr-only">{{ t('openFile') }}</span>
            <input type="file" class="sr-only" @change="onPick($event, side)">
          </label>
          </span>
        </div>
        <div class="flex overflow-hidden rounded-md border border-neutral-300 dark:border-neutral-700">
          <div
            aria-hidden="true"
            class="shrink-0 select-none overflow-hidden py-3 pl-2 text-right font-mono text-sm leading-6 text-neutral-400 dark:text-neutral-500"
            :style="{ width: `${gutterWidthCh(side === 'left' ? leftLineCount : rightLineCount)}ch` }"
          >
            <div :style="{ transform: `translateY(${-gutterScroll[side]}px)` }">
              <div v-for="n in (side === 'left' ? leftLineCount : rightLineCount)" :key="n" class="pr-3 leading-6">{{ n }}</div>
            </div>
          </div>
          <textarea
            :id="`dv-${side}`"
            :ref="(element: unknown) => setTextareaRef(side, element)"
            :value="side === 'left' ? left : right"
            rows="12"
            wrap="off"
            spellcheck="false"
            class="min-w-0 flex-1 resize-y bg-transparent p-3 pl-2 font-mono text-sm leading-6 outline-none"
            :placeholder="dragSide === side ? t('dropFile') : t('pasteHere')"
            @input="side === 'left' ? left = ($event.target as HTMLTextAreaElement).value : right = ($event.target as HTMLTextAreaElement).value"
            @scroll="syncGutter(side)"
          />
        </div>
      </div>
      <div
        v-for="index in visibleExtras" :key="`extra-${index}`"
        class="rounded-lg border-2 p-3"
        :class="dragSide === index ? 'border-teal-500' : 'border-neutral-200 dark:border-neutral-800'"
        @dragover.prevent="dragSide = index" @dragleave="dragSide = null" @drop="onDrop($event, index)"
      >
        <EditorPane
          v-model="extraVersions[index - 2]!.text" :label="versionLabel(index + 1)"
          :sublabel="displayFileName(extraVersions[index - 2]!.name)" accept="" :rows="12"
          :vi="locale === 'vi'" :placeholder="t('pasteHere')" @pick="onPick($event, index)"
        >
          <template #actions>
            <button type="button" class="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-teal-700 dark:hover:bg-neutral-800 dark:hover:text-teal-300" :title="locale === 'vi' ? 'Nhập từ link GitHub / URL' : 'Import from GitHub / URL link'" :aria-label="locale === 'vi' ? 'Nhập từ link GitHub / URL' : 'Import from GitHub / URL link'" @click="linkImportSide = index">
              <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
            </button>
          </template>
        </EditorPane>
      </div>
    </div>

    <LinkImportModal
      v-if="linkImportSide !== null" :label="linkImportLabel()" :vi="locale === 'vi'"
      @close="linkImportSide = null" @loaded="onLinkLoaded"
    />

    <div v-if="expandedSide" class="fixed inset-0 z-50 flex flex-col bg-white p-4 dark:bg-neutral-950" role="dialog" aria-modal="true" :aria-label="expandedSide === 'left' ? t('original') : t('modified')">
      <div class="mb-3 flex items-center justify-between gap-2">
        <span class="font-medium">
          {{ expandedSide === 'left' ? t('original') : t('modified') }}
          <span v-if="displayFileName(expandedSide === 'left' ? leftName : rightName)" class="text-sm font-normal text-neutral-500">({{ displayFileName(expandedSide === 'left' ? leftName : rightName) }})</span>
        </span>
        <button type="button" class="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-teal-700 dark:hover:bg-neutral-800 dark:hover:text-teal-300" :title="locale === 'vi' ? 'Thu nhỏ (Esc)' : 'Close (Esc)'" :aria-label="locale === 'vi' ? 'Thu nhỏ' : 'Close'" @click="expandedSide = null">
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" x2="21" y1="10" y2="3"/><line x1="3" x2="10" y1="21" y2="14"/></svg>
        </button>
      </div>
      <div class="flex min-h-0 flex-1 overflow-hidden rounded-md border border-neutral-300 dark:border-neutral-700">
        <div aria-hidden="true" class="shrink-0 select-none overflow-hidden py-3 pl-2 text-right font-mono text-sm leading-6 text-neutral-400 dark:text-neutral-500" :style="{ width: `${gutterWidthCh(expandedSide === 'left' ? leftLineCount : rightLineCount)}ch` }">
          <div :style="{ transform: `translateY(${-gutterScroll[expandedSide]}px)` }">
            <div v-for="n in (expandedSide === 'left' ? leftLineCount : rightLineCount)" :key="n" class="pr-3 leading-6">{{ n }}</div>
          </div>
        </div>
        <textarea
          :value="expandedSide === 'left' ? left : right"
          wrap="off"
          spellcheck="false"
          autofocus
          class="min-w-0 flex-1 resize-none bg-transparent p-3 pl-2 font-mono text-sm leading-6 outline-none"
          :placeholder="t('pasteHere')"
          @input="expandedSide === 'left' ? left = ($event.target as HTMLTextAreaElement).value : right = ($event.target as HTMLTextAreaElement).value"
          @scroll="gutterScroll[expandedSide!] = ($event.target as HTMLTextAreaElement).scrollTop"
        />
      </div>
    </div>

    <p v-if="errorMessage" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{ errorMessage }}</p>
    <p v-if="structuralError" role="alert" class="rounded-md bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">{{ structuralError }}</p>
    <p v-if="notice" role="status" class="rounded-md bg-teal-50 p-3 text-sm text-teal-900 dark:bg-teal-950 dark:text-teal-100">{{ notice }}</p>

    <div v-if="result" class="space-y-3">
      <div v-if="mainStats && !isMulti" class="flex flex-wrap items-center gap-2" aria-live="polite">
        <span class="group relative inline-flex items-center gap-2">
          <button type="button" class="rounded-full bg-red-100 px-2.5 py-1 text-sm font-medium text-red-800 hover:bg-red-200 focus:outline-none focus:ring-2 focus:ring-red-400 dark:bg-red-950 dark:text-red-200" :aria-label="locale === 'vi' ? 'Chi tiết dòng xoá' : 'Removed lines detail'">
            − {{ mainStats.removedLines }} {{ locale === 'vi' ? 'dòng xoá' : 'removed' }}
          </button>
          <IconBtn icon="copy" :label="locale === 'vi' ? 'Copy bản gốc' : 'Copy original'" @click="copySide('left')" />
          <span class="pointer-events-none absolute left-0 top-full z-20 mt-1 hidden w-64 rounded-lg bg-white p-3 text-sm shadow-xl ring-1 ring-neutral-200 group-hover:block group-focus-within:block dark:bg-neutral-900 dark:ring-neutral-700">
            <strong>{{ t('original') }}</strong><br>
            {{ locale === 'vi' ? 'Dòng' : 'Lines' }}: {{ mainStats.leftLines }} · −{{ mainStats.removedLines }} ({{ mainStats.removedLinesPct }}%)<br>
            {{ locale === 'vi' ? 'Ký tự' : 'Characters' }}: {{ mainStats.leftChars }} · −{{ mainStats.removedChars }} ({{ mainStats.removedCharsPct }}%)
          </span>
        </span>
        <span class="mx-auto inline-flex flex-wrap items-center gap-2">
          <span v-if="mainStats.changed" class="rounded-full bg-amber-100 px-2.5 py-1 text-sm font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-200">~ {{ mainStats.changed }} {{ t('changed') }}</span>
          <strong v-if="result.stats.hunks" class="text-sm">
            {{ t('changeOf').replace('{current}', String(currentHunk + 1)).replace('{total}', String(result.stats.hunks)) }}
          </strong>
          <IconBtn icon="first-change" :disabled="!result.stats.hunks" :label="locale === 'vi' ? 'Thay đổi đầu tiên (Alt+Home)' : 'First change (Alt+Home)'" @click="goToFirstHunk" />
          <IconBtn icon="chevron-up" :disabled="!result.stats.hunks" :label="t('prevChange')" @click="goToHunk(-1)" />
          <IconBtn icon="chevron-down" :disabled="!result.stats.hunks" :label="t('nextChange')" @click="goToHunk(1)" />
        </span>
        <span class="group relative inline-flex items-center gap-2">
          <IconBtn icon="copy" :label="locale === 'vi' ? 'Copy bản mới' : 'Copy modified'" @click="copySide('right')" />
          <button type="button" class="rounded-full bg-green-100 px-2.5 py-1 text-sm font-medium text-green-800 hover:bg-green-200 focus:outline-none focus:ring-2 focus:ring-green-400 dark:bg-green-950 dark:text-green-200" :aria-label="locale === 'vi' ? 'Chi tiết dòng thêm' : 'Added lines detail'">
            + {{ mainStats.addedLines }} {{ locale === 'vi' ? 'dòng thêm' : 'added' }}
          </button>
          <span class="pointer-events-none absolute right-0 top-full z-20 mt-1 hidden w-64 rounded-lg bg-white p-3 text-sm shadow-xl ring-1 ring-neutral-200 group-hover:block group-focus-within:block dark:bg-neutral-900 dark:ring-neutral-700">
            <strong>{{ t('modified') }}</strong><br>
            {{ locale === 'vi' ? 'Dòng' : 'Lines' }}: {{ mainStats.rightLines }} · +{{ mainStats.addedLines }} ({{ mainStats.addedLinesPct }}%)<br>
            {{ locale === 'vi' ? 'Ký tự' : 'Characters' }}: {{ mainStats.rightChars }} · +{{ mainStats.addedChars }} ({{ mainStats.addedCharsPct }}%)
          </span>
        </span>
      </div>
      <p v-for="warning in result.warnings" :key="warning" class="text-sm text-amber-700 dark:text-amber-300">{{ warning }}</p>
      <p v-if="!result.stats.hunks" class="rounded-md bg-green-50 p-3 text-green-900 dark:bg-green-950 dark:text-green-100">{{ t('noDiff') }}</p>

      <div v-if="!isMulti" class="overflow-auto rounded-lg border border-neutral-200 font-mono text-[13px] leading-6 dark:border-neutral-800" style="max-height: 70vh">
        <template v-for="item in visibleItems" :key="item.kind === 'row' ? `r${item.index}` : `f${item.rowStart}`">
          <button
            v-if="item.kind === 'fold'"
            class="diff-fold block w-full px-4 py-1 text-left text-neutral-600 hover:underline dark:text-neutral-300"
            @click="expandedFolds = new Set(expandedFolds).add(item.rowStart)"
          >
            ⋯ {{ t('expandFold').replace('{count}', String(item.count)) }}
          </button>
          <template v-else>
            <div
              v-if="item.row.hunkId !== null && result.hunks[item.row.hunkId]?.rowStart === item.index"
              :id="`dv-hunk-${item.row.hunkId}`"
              class="flex flex-wrap items-center gap-2 border-y border-neutral-200 bg-neutral-50 px-3 py-1 font-sans text-xs dark:border-neutral-800 dark:bg-neutral-900"
              :class="{ 'diff-current-hunk': currentHunk === item.row.hunkId }"
            >
              <span class="font-medium">
                {{ t('changeOf').replace('{current}', String(item.row.hunkId + 1)).replace('{total}', String(result.stats.hunks)) }}
                <span class="font-normal text-neutral-500">({{ hunkSummary(item.row.hunkId) }})</span>
              </span>
              <span class="ml-auto flex flex-wrap gap-2">
                <IconBtn icon="chevron-left" danger :active="hunkState(item.row.hunkId) === 'left'" :label="t('acceptLeft')" @click="decide(item.row.hunkId, 'left')" />
                <IconBtn icon="chevron-right" :active="hunkState(item.row.hunkId) === 'right'" :label="t('acceptRight')" @click="decide(item.row.hunkId, 'right')" />
              </span>
            </div>
            <div v-if="viewMode === 'side'" class="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem_minmax(0,1fr)]">
              <span class="select-none px-1 text-right text-neutral-500">{{ rowSign(item.row, 'left') }} {{ item.row.leftLine ?? '' }}</span>
              <span
                class="relative px-2" :class="[item.row.type === 'remove' ? 'diff-row-remove' : item.row.type === 'change' ? 'diff-row-change-left' : item.row.leftText === null ? 'diff-row-empty' : '', item.row.leftText !== null ? 'diff-line-copyable' : '', item.row.type !== 'equal' ? 'pr-9' : '', copiedKey === `${item.index}-left` ? 'diff-line-copied' : '', wrapLines ? 'whitespace-pre-wrap [overflow-wrap:break-word]' : 'whitespace-pre']"
                :title="item.row.leftText !== null ? t('copyLineTitle') : undefined"
                @pointerdown="onLinePointerDown" @click="onLineClick($event, item.index, 'left', item.row.leftText)"
              ><template v-for="(segment, si) in item.row.leftSegments" :key="si"><span v-if="segment.changed" class="diff-seg-changed-remove">{{ segment.text }}</span><template v-else><span v-for="(token, ti) in highlightLine(segment.text, effectiveLanguage)" :key="ti" :class="`tok-${token.kind}`">{{ token.text }}</span></template></template><span v-if="item.row.leftText === null" class="select-none font-sans text-xs italic">{{ t('noLineInOriginal') }}</span><span v-if="copiedKey === `${item.index}-left`" class="ml-2 rounded bg-teal-600 px-1 font-sans text-[11px] text-white">{{ t('copiedLine') }}</span><button
                  v-if="item.row.type !== 'equal'" type="button"
                  class="absolute right-1 top-0.5 flex h-5 w-6 items-center justify-center rounded border font-sans text-sm leading-none"
                  :class="effectiveRowSide(item.index) === 'left' ? 'border-red-600 bg-red-600 font-medium text-white' : 'border-neutral-300 bg-white/70 text-neutral-600 hover:border-red-400 dark:border-neutral-700 dark:bg-neutral-900/70 dark:text-neutral-300'"
                  :title="t('mergeRowLeftTitle')" :aria-pressed="effectiveRowSide(item.index) === 'left'"
                  @click.stop="decideRow(item.index, 'left')"
                ><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M10.8284 12.0007L15.7782 16.9504L14.364 18.3646L8 12.0007L14.364 5.63672L15.7782 7.05093L10.8284 12.0007Z"/></svg></button></span>
              <span class="select-none px-1 text-right text-neutral-500">{{ rowSign(item.row, 'right') }} {{ item.row.rightLine ?? '' }}</span>
              <span
                class="relative px-2" :class="[item.row.type === 'add' ? 'diff-row-add' : item.row.type === 'change' ? 'diff-row-change-right' : item.row.rightText === null ? 'diff-row-empty' : '', item.row.rightText !== null ? 'diff-line-copyable' : '', item.row.type !== 'equal' ? 'pl-9' : '', copiedKey === `${item.index}-right` ? 'diff-line-copied' : '', wrapLines ? 'whitespace-pre-wrap [overflow-wrap:break-word]' : 'whitespace-pre']"
                :title="item.row.rightText !== null ? t('copyLineTitle') : undefined"
                @pointerdown="onLinePointerDown" @click="onLineClick($event, item.index, 'right', item.row.rightText)"
              ><template v-for="(segment, si) in item.row.rightSegments" :key="si"><span v-if="segment.changed" class="diff-seg-changed-add">{{ segment.text }}</span><template v-else><span v-for="(token, ti) in highlightLine(segment.text, effectiveLanguage)" :key="ti" :class="`tok-${token.kind}`">{{ token.text }}</span></template></template><span v-if="item.row.rightText === null" class="select-none font-sans text-xs italic">{{ t('noLineInModified') }}</span><span v-if="copiedKey === `${item.index}-right`" class="ml-2 rounded bg-teal-600 px-1 font-sans text-[11px] text-white">{{ t('copiedLine') }}</span><button
                  v-if="item.row.type !== 'equal'" type="button"
                  class="absolute left-1 top-0.5 flex h-5 w-6 items-center justify-center rounded border font-sans text-sm leading-none"
                  :class="effectiveRowSide(item.index) === 'right' ? 'border-green-600 bg-green-600 font-medium text-white' : 'border-neutral-300 bg-white/70 text-neutral-600 hover:border-green-500 dark:border-neutral-700 dark:bg-neutral-900/70 dark:text-neutral-300'"
                  :title="t('mergeRowRightTitle')" :aria-pressed="effectiveRowSide(item.index) === 'right'"
                  @click.stop="decideRow(item.index, 'right')"
                ><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.1717 12.0007L8.22192 7.05093L9.63614 5.63672L16.0001 12.0007L9.63614 18.3646L8.22192 16.9504L13.1717 12.0007Z"/></svg></button></span>
            </div>
            <template v-else>
              <div v-if="item.row.type === 'equal'" class="grid grid-cols-[2.75rem_minmax(0,1fr)]">
                <span class="select-none px-1 text-right text-neutral-500">{{ item.row.leftLine }}</span>
                <span
                  class="diff-line-copyable px-2" :class="[copiedKey === `${item.index}-left` ? 'diff-line-copied' : '', wrapLines ? 'whitespace-pre-wrap [overflow-wrap:break-word]' : 'whitespace-pre']"
                  :title="t('copyLineTitle')"
                  @pointerdown="onLinePointerDown" @click="onLineClick($event, item.index, 'left', item.row.leftText)"
                > {{ item.row.leftText }}<span v-if="copiedKey === `${item.index}-left`" class="ml-2 rounded bg-teal-600 px-1 font-sans text-[11px] text-white">{{ t('copiedLine') }}</span></span>
              </div>
              <template v-else>
                <div v-if="item.row.leftText !== null" class="grid grid-cols-[2.75rem_minmax(0,1fr)]" :class="item.row.type === 'change' ? 'diff-row-change-left' : 'diff-row-remove'">
                  <span class="select-none px-1 text-right">{{ item.row.type === 'change' ? '~' : '−' }} {{ item.row.leftLine }}</span>
                  <span
                    class="diff-line-copyable relative px-2 pr-16" :class="[copiedKey === `${item.index}-left` ? 'diff-line-copied' : '', wrapLines ? 'whitespace-pre-wrap [overflow-wrap:break-word]' : 'whitespace-pre']"
                    :title="t('copyLineTitle')"
                    @pointerdown="onLinePointerDown" @click="onLineClick($event, item.index, 'left', item.row.leftText)"
                  ><template v-for="(segment, si) in item.row.leftSegments" :key="si"><span :class="segment.changed ? 'diff-seg-changed-remove' : ''">{{ segment.text }}</span></template><span v-if="copiedKey === `${item.index}-left`" class="ml-2 rounded bg-teal-600 px-1 font-sans text-[11px] text-white">{{ t('copiedLine') }}</span><button
                  type="button"
                  class="absolute right-1 top-0.5 flex h-5 w-6 items-center justify-center rounded border font-sans text-sm leading-none"
                  :class="effectiveRowSide(item.index) === 'left' ? 'border-red-600 bg-red-600 font-medium text-white' : 'border-neutral-300 bg-white/70 text-neutral-600 hover:border-red-400 dark:border-neutral-700 dark:bg-neutral-900/70 dark:text-neutral-300'"
                  :title="t('mergeRowLeftTitle')" :aria-pressed="effectiveRowSide(item.index) === 'left'"
                  @click.stop="decideRow(item.index, 'left')"
                ><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M10.8284 12.0007L15.7782 16.9504L14.364 18.3646L8 12.0007L14.364 5.63672L15.7782 7.05093L10.8284 12.0007Z"/></svg></button><button
                  v-if="item.row.type === 'remove'" type="button"
                  class="absolute right-8 top-0.5 flex h-5 w-6 items-center justify-center rounded border font-sans text-sm leading-none"
                  :class="effectiveRowSide(item.index) === 'right' ? 'border-green-600 bg-green-600 font-medium text-white' : 'border-neutral-300 bg-white/70 text-neutral-600 hover:border-green-500 dark:border-neutral-700 dark:bg-neutral-900/70 dark:text-neutral-300'"
                  :title="t('mergeRowRightTitle')" :aria-pressed="effectiveRowSide(item.index) === 'right'"
                  @click.stop="decideRow(item.index, 'right')"
                ><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.1717 12.0007L8.22192 7.05093L9.63614 5.63672L16.0001 12.0007L9.63614 18.3646L8.22192 16.9504L13.1717 12.0007Z"/></svg></button></span>
                </div>
                <div v-if="item.row.rightText !== null" class="grid grid-cols-[2.75rem_minmax(0,1fr)]" :class="item.row.type === 'change' ? 'diff-row-change-right' : 'diff-row-add'">
                  <span class="select-none px-1 text-right">{{ item.row.type === 'change' ? '~' : '+' }} {{ item.row.rightLine }}</span>
                  <span
                    class="diff-line-copyable relative px-2 pr-16" :class="[copiedKey === `${item.index}-right` ? 'diff-line-copied' : '', wrapLines ? 'whitespace-pre-wrap [overflow-wrap:break-word]' : 'whitespace-pre']"
                    :title="t('copyLineTitle')"
                    @pointerdown="onLinePointerDown" @click="onLineClick($event, item.index, 'right', item.row.rightText)"
                  ><template v-for="(segment, si) in item.row.rightSegments" :key="si"><span :class="segment.changed ? 'diff-seg-changed-add' : ''">{{ segment.text }}</span></template><span v-if="copiedKey === `${item.index}-right`" class="ml-2 rounded bg-teal-600 px-1 font-sans text-[11px] text-white">{{ t('copiedLine') }}</span><button
                  type="button"
                  class="absolute right-1 top-0.5 flex h-5 w-6 items-center justify-center rounded border font-sans text-sm leading-none"
                  :class="effectiveRowSide(item.index) === 'right' ? 'border-green-600 bg-green-600 font-medium text-white' : 'border-neutral-300 bg-white/70 text-neutral-600 hover:border-green-500 dark:border-neutral-700 dark:bg-neutral-900/70 dark:text-neutral-300'"
                  :title="t('mergeRowRightTitle')" :aria-pressed="effectiveRowSide(item.index) === 'right'"
                  @click.stop="decideRow(item.index, 'right')"
                ><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.1717 12.0007L8.22192 7.05093L9.63614 5.63672L16.0001 12.0007L9.63614 18.3646L8.22192 16.9504L13.1717 12.0007Z"/></svg></button><button
                  v-if="item.row.type === 'add'" type="button"
                  class="absolute right-8 top-0.5 flex h-5 w-6 items-center justify-center rounded border font-sans text-sm leading-none"
                  :class="effectiveRowSide(item.index) === 'left' ? 'border-red-600 bg-red-600 font-medium text-white' : 'border-neutral-300 bg-white/70 text-neutral-600 hover:border-red-400 dark:border-neutral-700 dark:bg-neutral-900/70 dark:text-neutral-300'"
                  :title="t('mergeRowLeftTitle')" :aria-pressed="effectiveRowSide(item.index) === 'left'"
                  @click.stop="decideRow(item.index, 'left')"
                ><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M10.8284 12.0007L15.7782 16.9504L14.364 18.3646L8 12.0007L14.364 5.63672L15.7782 7.05093L10.8284 12.0007Z"/></svg></button></span>
                </div>
              </template>
            </template>
          </template>
        </template>
      </div>
      <UButton v-if="!isMulti && displayItems.length > renderLimit" size="sm" variant="soft" @click="renderLimit += 1500">
        {{ t('showMore') }} ({{ displayItems.length - renderLimit }})
      </UButton>


      <div v-if="isMulti && alignedRows.length" class="space-y-2">
        <div class="flex flex-wrap items-center gap-2 text-sm">
          <strong v-if="multiGroups.length">{{ t('changeOf').replace('{current}', String(multiCurrent + 1)).replace('{total}', String(multiGroups.length)) }}</strong>
          <IconBtn icon="first-change" :disabled="!multiGroups.length" :label="locale === 'vi' ? 'Thay đổi đầu tiên' : 'First change'" @click="multiCurrent = -1; goToMultiGroup(1)" />
          <IconBtn icon="chevron-up" :disabled="!multiGroups.length" :label="t('prevChange')" @click="goToMultiGroup(-1)" />
          <IconBtn icon="chevron-down" :disabled="!multiGroups.length" :label="t('nextChange')" @click="goToMultiGroup(1)" />
          <span v-if="copiedKey" role="status" class="rounded bg-teal-600 px-1.5 py-0.5 text-xs text-white">{{ t('copiedLine') }}</span>
        </div>
        <div class="overflow-x-scroll overflow-y-auto rounded-lg border border-neutral-200 font-mono text-[13px] leading-6 dark:border-neutral-800" style="max-height: 70vh">
          <table class="w-full border-collapse" :style="{ minWidth: `${versionCount * 22}rem` }">
            <thead class="sticky top-0 z-10 bg-neutral-50 font-sans dark:bg-neutral-900">
              <tr>
                <th v-for="v in versionCount" :key="v" class="border-b border-r border-neutral-200 bg-neutral-50 px-3 py-2 text-left align-top last:border-r-0 dark:border-neutral-800 dark:bg-neutral-900" :class="v === 1 ? 'dv-sticky-col z-20' : ''">
                  <span class="font-semibold">{{ v === 1 ? t('original') : v === 2 ? t('modified') : versionLabel(v) }}</span>
                  <span v-if="v > 1 && multiStats[v - 2]" class="mt-1 flex flex-wrap gap-1 text-xs font-normal">
                    <span v-if="multiStats[v - 2]!.changed" class="whitespace-nowrap rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-800 dark:bg-amber-950 dark:text-amber-200">~ {{ multiStats[v - 2]!.changed }} {{ t('changed') }}</span>
                    <span v-if="multiStats[v - 2]!.removed" class="whitespace-nowrap rounded-full bg-red-100 px-1.5 py-0.5 text-[11px] text-red-800 dark:bg-red-950 dark:text-red-200">− {{ multiStats[v - 2]!.removed }} {{ locale === 'vi' ? 'dòng xoá' : 'removed' }}</span>
                    <span v-if="multiStats[v - 2]!.added" class="whitespace-nowrap rounded-full bg-green-100 px-1.5 py-0.5 text-[11px] text-green-800 dark:bg-green-950 dark:text-green-200">+ {{ multiStats[v - 2]!.added }} {{ locale === 'vi' ? 'dòng thêm' : 'added' }}</span>
                    <span v-if="!multiStats[v - 2]!.changed && !multiStats[v - 2]!.removed && !multiStats[v - 2]!.added" class="text-neutral-500">{{ t('noDiff') }}</span>
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              <template v-for="(row, rowIndex) in alignedRows.slice(0, 1500)" :key="row.key">
                <tr v-if="multiGroups.some(g => g.start === rowIndex)" :id="`dv-multi-${rowIndex}`" class="bg-neutral-50 font-sans text-xs dark:bg-neutral-900">
                  <td :colspan="versionCount" class="border-y border-neutral-200 px-3 py-1 dark:border-neutral-800">
                    <span class="font-medium">{{ t('changeOf').replace('{current}', String(multiGroups.findIndex(g => g.start === rowIndex) + 1)).replace('{total}', String(multiGroups.length)) }}</span>
                    <span class="ml-2 inline-flex flex-wrap gap-1">
                      <button
                        v-for="v in versionCount" :key="v" type="button"
                        class="rounded border border-neutral-300 px-2 py-0.5 hover:border-teal-500 hover:text-teal-700 dark:border-neutral-700 dark:hover:text-teal-300"
                        @click="multiPickGroup(multiGroups.find(g => g.start === rowIndex)!, v - 1)"
                      >{{ locale === 'vi' ? 'Lấy' : 'Take' }} {{ v === 1 ? t('original') : v === 2 ? t('modified') : versionLabel(v) }}</button>
                    </span>
                  </td>
                </tr>
                <tr>
                  <td
                    v-for="(cell, v) in row.cells" :key="v"
                    class="relative border-r border-neutral-100 px-2 py-0.5 align-top last:border-r-0 dark:border-neutral-900"
                    :class="[
                      cell.state === 'change' && v === 0 ? 'diff-row-change-left' : cell.state === 'change' ? 'diff-row-change-right' : cell.state === 'add' ? 'diff-row-add' : cell.state === 'remove' || cell.state === 'empty' ? 'diff-row-empty' : '',
                      cell.text !== null ? 'diff-line-copyable' : '',
                      row.changed ? 'pr-7' : '',
                      v === 0 ? 'dv-sticky-col' : '',
                      copiedKey === `${rowIndex}-${v}` ? 'diff-line-copied' : '',
                      wrapLines ? 'whitespace-pre-wrap [overflow-wrap:break-word]' : 'whitespace-pre',
                    ]"
                    :title="cell.text !== null ? t('copyLineTitle') : undefined"
                    @pointerdown="onLinePointerDown" @click="onLineClick($event, rowIndex, v === 0 ? 'left' : 'right', cell.text)"
                  >
                    <span class="mr-2 select-none text-neutral-400">{{ cell.line ?? '' }}</span><template v-for="(segment, si) in cell.segments" :key="si"><span v-if="segment.changed" :class="v === 0 ? 'diff-seg-changed-remove' : 'diff-seg-changed-add'">{{ segment.text }}</span><template v-else>{{ segment.text }}</template></template><span v-if="cell.state === 'remove'" class="select-none font-sans text-xs italic text-neutral-500">{{ locale === 'vi' ? '∅ đã xoá dòng này' : '∅ line removed' }}</span><span v-else-if="cell.text === null" class="select-none font-sans text-xs italic text-neutral-500">∅</span>
                    <button
                      v-if="row.changed" type="button"
                      class="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded border font-sans text-[11px] leading-none"
                      :class="(multiPicks[row.key] ?? 1) === v ? 'border-teal-600 bg-teal-600 font-medium text-white' : 'border-neutral-300 bg-white/70 text-neutral-600 hover:border-teal-500 dark:border-neutral-700 dark:bg-neutral-900/70 dark:text-neutral-300'"
                      :title="locale === 'vi' ? 'Lấy dòng này vào kết quả merge' : 'Take this line into the merged result'"
                      :aria-pressed="(multiPicks[row.key] ?? 1) === v"
                      @click.stop="multiPick(row.key, v)"
                    >✓</button>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>
      </div>

      <AiSummaryPanel :result="result" :left-name="leftName" :right-name="rightName" />
      <LazyShareCreateForm
        v-if="showShareCreate"
        :initial-left="left"
        :initial-right="right"
        :initial-left-name="leftName"
        :initial-right-name="rightName"
      />

      <div class="rounded-lg border border-neutral-200 p-3 dark:border-neutral-800">
        <EditorPane
          :model-value="mergedText" :label="t('mergedResult')" :sublabel="mergedFileName" :rows="10" readonly copy-all-on-click
          :vi="locale === 'vi'"
        >
          <template #actions>
            <IconBtn icon="undo" :disabled="!canUndo" :label="locale === 'vi' ? 'Hoàn tác (Ctrl+Z)' : 'Undo (Ctrl+Z)'" @click="undoAction" />
            <IconBtn icon="redo" :disabled="!canRedo" :label="locale === 'vi' ? 'Làm lại (Ctrl+Shift+Z)' : 'Redo (Ctrl+Shift+Z)'" @click="redoAction" />
            <IconBtn icon="copy" :label="t('copyPatch')" @click="exportPatch(false)" />
            <IconBtn icon="share" primary :label="t('share')" @click="shareLink" />
            <IconBtn icon="lock" :active="showShareCreate" :label="t('shareLink')" @click="showShareCreate = !showShareCreate" />
            <IconBtn icon="copy" :label="locale === 'vi' ? 'Copy toàn bộ kết quả' : 'Copy whole result'" @click="copyMerged" />
            <DownloadMenu align="right" :label="t('download')" :options="downloadOptions" @select="onDownloadSelect" />
          </template>
        </EditorPane>
      </div>
    </div>
    <ShortcutModal v-if="showShortcuts" @close="showShortcuts = false" />
  </section>
</template>
