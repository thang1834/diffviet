<script setup lang="ts">
// Phase 2 format tool: spreadsheets, documents, images and folders —
// all parsed and compared on this device. JSON/YAML/XML live in the
// text/code frame (DiffTool structural compare, Walter 18/12).
// Heavy parsers are lazy-loaded per format and run in a worker.
type Mode = 'table' | 'document' | 'image' | 'archive'
type Side = 'left' | 'right'

const props = withDefaults(defineProps<{ initialMode?: Mode, initialKind?: string }>(), {
  initialMode: 'table',
  initialKind: 'csv',
})

const { locale } = useLocale()
const vi = computed(() => locale.value === 'vi')

interface SideState {
  name: string
  bytes: Uint8Array | null
  text: string
  kind: string
  label: string
  encoding: string
  lineEndings: string
  folderFiles: { path: string, bytes: Uint8Array }[]
  previewUrl: string
}

const emptySide = (): SideState => ({
  name: '', bytes: null, text: '', kind: '', label: '', encoding: '', lineEndings: '', folderFiles: [], previewUrl: '',
})

const mode = ref<Mode>(props.initialMode)
// Multi-version compare (Walter 18/12): 2-4 versions, each extra version
// diffs against the first. Extra side state survives config changes.
const versionCount = ref(2)
const showOptions = ref(false)
function onOptionsKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && showOptions.value) { event.preventDefault(); showOptions.value = false }
}
onMounted(() => window.addEventListener('keydown', onOptionsKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onOptionsKeydown))
const extraSides = reactive<SideState[]>([emptySide(), emptySide()])
const extraResults = ref<{ version: number, summary: string, html: string }[]>([])
const visiblePanes = computed(() => [
  { key: 'left', index: 0, state: sides.left },
  { key: 'right', index: 1, state: sides.right },
  ...extraSides.slice(0, Math.max(0, versionCount.value - 2))
    .map((state, i) => ({ key: `extra-${i + 2}`, index: i + 2, state })),
])
function paneLabel(index: number): string {
  if (index === 0) return vi.value ? 'Bản gốc' : 'Original'
  if (index === 1) return vi.value ? 'Bản mới' : 'Modified'
  return vi.value ? `Bản ${index + 1}` : `Version ${index + 1}`
}
const panesGridCls = computed(() => ({
  2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-2 xl:grid-cols-4',
}[versionCount.value] ?? 'lg:grid-cols-2'))
const sides = reactive<Record<Side, SideState>>({ left: emptySide(), right: emptySide() })
const errorMessage = ref('')
const notice = ref('')
const running = ref(false)
const dragSide = ref<string | null>(null)
const resultHtml = ref('')
const resultExpanded = ref(false)
const { copiedKey, onLinePointerDown, onLineClick } = useLineCopy()

// Click a result table row to copy its text (plain click only).
function onResultClick(event: MouseEvent) {
  const row = (event.target as HTMLElement).closest('tr')
  if (!row) return
  const cells = [...row.querySelectorAll('td, th')].map(cell => cell.textContent?.trim() ?? '')
  void onLineClick(event, `row-${cells.join('|')}`, cells.join('\t'))
}
const reportData = ref<any>(null)
const summary = ref('')
// With a result on screen the result moves above the input panes
// (Walter 18/12); panes stay below for hover change/remove.
const hasResult = computed(() => Boolean(summary.value || resultHtml.value || extraResults.value.length))

// Table options/results
const keyColumn = ref<string>('')
const tableHeaders = ref<string[]>([])
const sheetNames = ref<string[]>([])
const activeSheet = ref('')
const workbookCache = ref<{ left: any[], right: any[] } | null>(null)

// Image options/results
const imageMode = ref<'split' | 'fade' | 'blink' | 'slider' | 'highlight' | 'subtract' | 'ocr-rich' | 'ocr-text' | 'details'>('split')

const imageTabs = [
  { id: 'split', vi: 'Hai ảnh', en: 'Split', icon: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M12 3v18"/>' },
  { id: 'fade', vi: 'Mờ dần', en: 'Fade', icon: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M12 3v18" opacity=".4"/><path d="M3 12h18" opacity=".4"/>' },
  { id: 'blink', vi: 'Nhấp nháy', en: 'Flicker', icon: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M8 3v18" opacity=".4"/><path d="M16 3v18"/>' },
  { id: 'slider', vi: 'Trượt', en: 'Slider', icon: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="m10 8-2 4 2 4"/><path d="m14 8 2 4-2 4"/>' },
  { id: 'highlight', vi: 'Tô sáng vùng khác', en: 'Highlight', icon: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>' },
  { id: 'subtract', vi: 'Trừ ảnh', en: 'Subtract', icon: '<circle cx="9" cy="12" r="6"/><circle cx="15" cy="12" r="6" opacity=".4"/>' },
  { id: 'ocr-rich', vi: 'OCR giàu định dạng', en: 'Rich text OCR', icon: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/>' },
  { id: 'ocr-text', vi: 'OCR văn bản', en: 'OCR text', icon: '<path d="M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2"/><path d="M12 4v16"/><path d="M9 20h6"/>' },
  { id: 'details', vi: 'Chi tiết file', en: 'File details', icon: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h10"/>' },
] as const
const visualImageMode = computed(() => !['ocr-rich', 'ocr-text', 'details'].includes(imageMode.value))
const sliderPos = ref(50)
const fadePos = ref(50)
const blinkOn = ref(true)
const imageZoom = ref(1)
const imageRotate = ref(0)
const imagePan = ref({ x: 0, y: 0 })
const imageDims = ref({ width: 0, height: 0 })
const leftImageDims = ref({ width: 0, height: 0 })
const rightImageDims = ref({ width: 0, height: 0 })
const imageFrame = ref<HTMLElement | null>(null)
const frameSize = ref({ width: 0, height: 0 })
let frameObserver: ResizeObserver | null = null
watch(imageFrame, (el) => {
  frameObserver?.disconnect()
  if (!el) return
  const update = () => { frameSize.value = { width: el.clientWidth, height: el.clientHeight } }
  update()
  frameObserver = new ResizeObserver(update)
  frameObserver.observe(el)
})
onBeforeUnmount(() => frameObserver?.disconnect())
const subtractUrl = ref('')
const changePanelOpen = ref(true)
const selectedRegion = ref(-1)
let panStart: { x: number, y: number, panX: number, panY: number } | null = null
const imageRegions = computed(() => mergeChangeRegions(imageClusters.value, Math.max(16, Math.round(Math.max(imageDims.value.width, imageDims.value.height) * 0.02))))
function resetImageView() { imageZoom.value = 1; imageRotate.value = 0; imagePan.value = { x: 0, y: 0 }; selectedRegion.value = -1 }
// Space fits the image view (Walter 18/12), unless typing or a control
// has focus (Space must keep activating buttons / typing spaces there).
function onImageSpaceKeydown(event: KeyboardEvent) {
  if (event.code !== 'Space' || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
  if (!imageFrame.value || mode.value !== 'image') return
  const target = event.target as HTMLElement | null
  if (target?.closest('input, textarea, select, button, a, [contenteditable]')) return
  event.preventDefault()
  resetImageView()
}
onMounted(() => window.addEventListener('keydown', onImageSpaceKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onImageSpaceKeydown))
function onPanStart(event: PointerEvent) {
  panStart = { x: event.clientX, y: event.clientY, panX: imagePan.value.x, panY: imagePan.value.y }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}
function onPanMove(event: PointerEvent) {
  if (!panStart) return
  imagePan.value = { x: panStart.panX + event.clientX - panStart.x, y: panStart.panY + event.clientY - panStart.y }
}
// Mouse wheel zooms around the cursor (Walter 18/12); @wheel.prevent on
// the frame stops the page scrolling while zooming. Both images share
// imageZoom/imagePan, so they stay in sync.
function onImageWheel(event: WheelEvent) {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const cursor = { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 }
  const next = zoomAroundCursor({ zoom: imageZoom.value, pan: imagePan.value }, cursor, wheelZoomFactor(event.deltaY, event.deltaMode))
  imageZoom.value = next.zoom
  imagePan.value = next.pan
}
function sideDims(side: Side) {
  const dims = side === 'left' ? leftImageDims.value : rightImageDims.value
  return dims.width ? dims : imageDims.value
}
function sideOffset(side: Side) {
  if (!alignCenter.value) return { x: 0, y: 0 }
  const dims = sideDims(side)
  return {
    x: Math.floor((imageDims.value.width - dims.width) / 2),
    y: Math.floor((imageDims.value.height - dims.height) / 2),
  }
}
// Dashed region box as % of its column, mapped through the object-contain
// letterbox so it sits on the real pixels (Walter 18/12: it was offset).
function regionOverlayStyle(side: Side) {
  const region = imageRegions.value[selectedRegion.value]
  // Highlight/subtract show the diff canvas itself, not a side image.
  const canvasMode = imageMode.value === 'highlight' || imageMode.value === 'subtract'
  const dims = canvasMode ? imageDims.value : sideDims(side)
  if (!region || !dims.width || !frameSize.value.width) return {}
  const columns = imageMode.value === 'split' ? 2 : 1
  const colW = frameSize.value.width / columns
  const box = regionBoxInColumn(colW, frameSize.value.height, dims.width, dims.height, region, canvasMode ? { x: 0, y: 0 } : sideOffset(side))
  return {
    left: `${box.left / colW * 100}%`,
    top: `${box.top / frameSize.value.height * 100}%`,
    width: `${box.width / colW * 100}%`,
    height: `${box.height / frameSize.value.height * 100}%`,
  }
}
function focusRegion(index: number) {
  const region = imageRegions.value[index]
  if (!region || !imageDims.value.width) return
  selectedRegion.value = index
  const frameW = imageFrame.value?.clientWidth || frameSize.value.width
  const frameH = imageFrame.value?.clientHeight || frameSize.value.height
  if (!frameW || !frameH) return
  // Keep the current view mode (Walter 18/12: focus must not jump to the
  // slider tab). Split view centres the midpoint between the two region
  // copies on the frame centre, zoomed just enough that both dashed
  // boxes stay in frame; single-image modes centre the region itself.
  const split = imageMode.value === 'split'
  const colW = split ? frameW / 2 : frameW
  const canvasMode = imageMode.value === 'highlight' || imageMode.value === 'subtract'
  const leftDims = canvasMode ? imageDims.value : sideDims('left')
  const leftBox = regionBoxInColumn(colW, frameH, leftDims.width, leftDims.height, region, canvasMode ? { x: 0, y: 0 } : sideOffset('left'))
  const centers = [{ x: leftBox.left + leftBox.width / 2, y: leftBox.top + leftBox.height / 2 }]
  let regionBox = { width: leftBox.width, height: leftBox.height }
  if (split) {
    const rightDims = sideDims('right')
    const rightBox = regionBoxInColumn(colW, frameH, rightDims.width, rightDims.height, region, sideOffset('right'))
    centers.push({ x: colW + rightBox.left + rightBox.width / 2, y: rightBox.top + rightBox.height / 2 })
    regionBox = {
      width: Math.max(leftBox.width, rightBox.width),
      height: Math.max(leftBox.height, rightBox.height),
    }
  }
  const view = focusRegionView({
    frameWidth: frameW,
    frameHeight: frameH,
    centers,
    regionBox,
    columnWidth: colW,
    rotateDeg: imageRotate.value,
  })
  imageZoom.value = view.zoom
  imagePan.value = view.pan
}
function stepRegion(delta: number) {
  if (!imageRegions.value.length) return
  const next = selectedRegion.value < 0
    ? (delta > 0 ? 0 : imageRegions.value.length - 1)
    : (selectedRegion.value + delta + imageRegions.value.length) % imageRegions.value.length
  focusRegion(next)
  nextTick(() => {
    document.querySelector(`[data-region-card="${next}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  })
}
function onRegionArrowKeydown(event: KeyboardEvent) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  if (mode.value !== 'image' || !visualImageMode.value || !imageRegions.value.length) return
  const target = event.target as HTMLElement | null
  if (target?.closest('input, textarea, select, [contenteditable]')) return
  event.preventDefault()
  stepRegion(event.key === 'ArrowDown' ? 1 : -1)
}
onMounted(() => window.addEventListener('keydown', onRegionArrowKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onRegionArrowKeydown))
function cropStyle(url: string, region: { x: number, y: number, width: number, height: number }) {
  const scale = 72 / Math.max(region.height, 1)
  return {
    backgroundImage: `url(${url})`,
    backgroundSize: `${imageDims.value.width * scale}px ${imageDims.value.height * scale}px`,
    backgroundPosition: `${-region.x * scale}px ${-region.y * scale}px`,
    width: `${Math.min(160, Math.max(48, region.width * scale))}px`,
  }
}
const threshold = ref(10)
const alignCenter = ref(false)
const imageStats = ref('')
const imageClusters = ref<any[]>([])
const exifChanges = ref<any[]>([])
const leftExif = ref<Record<string, string | number>>({})
const rightExif = ref<Record<string, string | number>>({})
const ocrState = ref<'idle' | 'running' | 'done' | 'error'>('idle')
const ocrStatus = ref('')
const ocrError = ref('')
const ocrLeft = ref<OcrResult | null>(null)
const ocrRight = ref<OcrResult | null>(null)
const ocrKey = ref('')
const ocrChanged = computed(() => ocrLeft.value && ocrRight.value
  ? markChangedBlocks(ocrLeft.value.blocks, ocrRight.value.blocks)
  : { left: [] as boolean[], right: [] as boolean[] })
const ocrTextDiff = computed(() => ocrLeft.value && ocrRight.value
  ? diffOcrText(ocrLeft.value.text, ocrRight.value.text)
  : { left: [] as OcrToken[], right: [] as OcrToken[] })
async function ensureOcr() {
  if (!sides.left.bytes || !sides.right.bytes) return
  const key = `${sides.left.name}:${sides.left.bytes.length}|${sides.right.name}:${sides.right.bytes.length}`
  if (ocrState.value === 'running' || (ocrState.value === 'done' && ocrKey.value === key)) return
  ocrState.value = 'running'
  ocrError.value = ''
  ocrStatus.value = vi.value ? 'Đang chuẩn bị OCR tại máy…' : 'Preparing on-device OCR…'
  try {
    const statusText = (status: string) => {
      ocrStatus.value = status === 'loading-engine'
        ? (vi.value ? 'Đang tải engine OCR (Tesseract, tiếng Việt + Anh) — chỉ tải engine, ảnh xử lý tại máy, không gửi lên máy chủ…' : 'Downloading OCR engine (Tesseract, Vietnamese + English) — engine only, images stay on this device…')
        : status === 'text-detector'
          ? (vi.value ? 'Đang nhận diện chữ bằng TextDetector của trình duyệt…' : 'Recognizing text with the browser TextDetector…')
          : (vi.value ? 'Đang nhận diện chữ tại máy…' : 'Recognizing text on this device…')
    }
    ocrLeft.value = await runOcr(sides.left.bytes, statusText)
    ocrRight.value = await runOcr(sides.right.bytes, statusText)
    ocrKey.value = key
    ocrState.value = 'done'
  } catch (error: any) {
    ocrState.value = 'error'
    ocrError.value = error?.message ?? String(error)
  }
}
const detailRows = computed(() => {
  if (!sides.left.bytes || !sides.right.bytes) return []
  const left = imageFileDetails(sides.left.bytes, leftImageDims.value.width, leftImageDims.value.height, leftExif.value)
  const right = imageFileDetails(sides.right.bytes, rightImageDims.value.width, rightImageDims.value.height, rightExif.value)
  const dpi = (d: typeof left, axis: 'dpiX' | 'dpiY') => d[axis] ? `${d[axis]} dpi` : '—'
  const rows: { label: string, left: string, right: string }[] = [
    { label: vi.value ? 'Loại file' : 'File type', left: left.type, right: right.type },
    { label: vi.value ? 'Dung lượng' : 'Size', left: formatFileSize(left.sizeBytes), right: formatFileSize(right.sizeBytes) },
    { label: vi.value ? 'Chiều rộng' : 'Width', left: `${left.width}px`, right: `${right.width}px` },
    { label: vi.value ? 'Chiều cao' : 'Height', left: `${left.height}px`, right: `${right.height}px` },
    { label: vi.value ? 'Độ phân giải ngang' : 'Horizontal resolution', left: dpi(left, 'dpiX'), right: dpi(right, 'dpiX') },
    { label: vi.value ? 'Độ phân giải dọc' : 'Vertical resolution', left: dpi(left, 'dpiY'), right: dpi(right, 'dpiY') },
  ]
  const exifKeys = [...new Set([...Object.keys(leftExif.value), ...Object.keys(rightExif.value)])].sort()
  for (const key of exifKeys) {
    if (['XResolution', 'YResolution', 'ResolutionUnit'].includes(key)) continue
    rows.push({ label: `EXIF ${key}`, left: String(leftExif.value[key] ?? '—'), right: String(rightExif.value[key] ?? '—') })
  }
  return rows
})
const leftImageUrl = ref('')
const rightImageUrl = ref('')
const overlayUrl = ref('')
let blinkTimer: ReturnType<typeof setInterval> | null = null
watch(imageMode, (value) => {
  if (blinkTimer) clearInterval(blinkTimer)
  if (value === 'blink') blinkTimer = setInterval(() => { blinkOn.value = !blinkOn.value }, 700)
  if (value === 'ocr-rich' || value === 'ocr-text') void ensureOcr()
})
onBeforeUnmount(() => { if (blinkTimer) clearInterval(blinkTimer) })

// PDF page-image compare
const pdfImageInfo = ref('')
const pdfLeftUrl = ref('')
const pdfRightUrl = ref('')
const pdfSlider = ref(50)

// PDF vector compare (#32): primitives re-rendered on canvas per page,
// slider overlays right over left; diff counts come from the primitive
// multiset diff, not from pixels.
const pdfVector = ref<{ left: any, right: any, byPage: any[] } | null>(null)
const pdfVectorPage = ref(1)
const pdfVectorSlider = ref(50)
const pdfCanvasLeft = ref<HTMLCanvasElement | null>(null)
const pdfCanvasRight = ref<HTMLCanvasElement | null>(null)
const pdfVectorDiff = computed(() =>
  pdfVector.value?.byPage.find((d: any) => d.page === pdfVectorPage.value) ?? null)
const pdfVectorPages = computed(() => pdfVector.value?.byPage.map((d: any) => d.page) ?? [])

async function renderPdfVector() {
  if (!pdfVector.value) return
  const pdf = await import('@diffviet/format-core/pdf')
  await nextTick()
  const draw = (canvas: HTMLCanvasElement | null, parsed: any) => {
    if (!canvas) return
    const page = parsed.pages.find((p: any) => p.index === pdfVectorPage.value)
      ?? { width: 612, height: 792 }
    canvas.width = 760
    canvas.height = Math.round(760 * page.height / page.width)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    pdf.drawPdfPrimitives(ctx as any, parsed.primitives.filter((p: any) => p.page === pdfVectorPage.value), {
      pageWidth: page.width, pageHeight: page.height,
      width: canvas.width, height: canvas.height, background: '#ffffff',
    })
  }
  draw(pdfCanvasLeft.value, pdfVector.value.left)
  draw(pdfCanvasRight.value, pdfVector.value.right)
}
watch(pdfVectorPage, renderPdfVector)

const ACCEPT: Record<Mode, string> = {
  table: '.csv,.tsv,.xlsx,.xlsm,.xls,.ods',
  document: '.pdf,.docx,.pptx',
  image: 'image/*',
  archive: '.zip',
}

const DROPZONE: Record<Mode, { vi: string, en: string, formats: string, icon: string }> = {
  table: { vi: 'Kéo file Excel vào đây', en: 'Drop a spreadsheet here', formats: 'xlsx, xls, csv, tsv, ods', icon: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/><path d="M9 3v18"/><path d="M15 3v18"/>' },
  document: { vi: 'Kéo tài liệu vào đây', en: 'Drop a document here', formats: 'pdf, docx, pptx', icon: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>' },
  image: { vi: 'Kéo ảnh vào đây', en: 'Drop an image here', formats: 'jpg, png, webp, gif, bmp', icon: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>' },
  archive: { vi: 'Kéo thư mục hoặc file ZIP vào đây', en: 'Drop a folder or ZIP file here', formats: 'zip', icon: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>' },
}

function clearPane(state: SideState) {
  if (state.previewUrl) URL.revokeObjectURL(state.previewUrl)
  Object.assign(state, emptySide())
  resultHtml.value = ''
  summary.value = ''
  extraResults.value = []
  reportData.value = null
  leftImageUrl.value = ''
  rightImageUrl.value = ''
  overlayUrl.value = ''
  scheduleCompare()
}

function esc(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

function modeForKind(kind: string): Mode | null {
  if (kind === 'csv' || kind === 'spreadsheet') return 'table'
  if (kind === 'pdf' || kind === 'docx' || kind === 'pptx') return 'document'
  if (kind === 'image') return 'image'
  if (kind === 'archive') return 'archive'
  return null
}

async function loadFile(file: File, state: SideState) {
  errorMessage.value = ''
  const bytes = new Uint8Array(await file.arrayBuffer())
  const detect = await import('@diffviet/format-core/detect')
  const detected = detect.detectFormat(file.name, bytes)
  const encoding = await import('@diffviet/format-core/encoding')
  const assessment = encoding.assessBinarySize(bytes.length, detected.kind === 'spreadsheet' ? 'spreadsheet' : detected.kind)
  if (assessment.tier === 'reject') {
    errorMessage.value = vi.value ? assessment.messageVi : assessment.messageEn
    return
  }
  if (state.previewUrl) URL.revokeObjectURL(state.previewUrl)
  state.previewUrl = detected.kind === 'image' ? URL.createObjectURL(file) : ''
  state.name = file.name
  state.bytes = bytes
  state.kind = detected.kind
  state.label = detected.label
  state.folderFiles = []
  if (['json', 'yaml', 'xml', 'csv', 'text'].includes(detected.kind)) {
    const decoded = encoding.decodeText(bytes)
    state.text = decoded.text
    state.encoding = decoded.encoding + (decoded.bom ? ' (BOM)' : '')
    state.lineEndings = decoded.lineEndings.dominant
    if (decoded.binarySuspect) {
      errorMessage.value = vi.value ? 'File có vẻ là nhị phân, không đọc dạng text được.' : 'This file looks binary.'
    }
  } else {
    state.text = ''
    state.encoding = ''
    state.lineEndings = ''
  }
  const targetMode = modeForKind(detected.kind)
  if (targetMode) mode.value = targetMode
  else if (['json', 'yaml', 'xml'].includes(detected.kind)) {
    errorMessage.value = vi.value
      ? 'JSON/YAML/XML so ở khung text/code (trang JSON trên header) với tuỳ chọn so sánh theo cấu trúc.'
      : 'JSON/YAML/XML are compared in the text/code frame (JSON page in the header) with structural compare.'
  }
  if (assessment.messageVi) notice.value = vi.value ? assessment.messageVi : assessment.messageEn
  scheduleCompare()
}

async function loadFolder(files: FileList, state: SideState) {
  const loaded: { path: string, bytes: Uint8Array }[] = []
  for (const file of [...files].slice(0, 2000)) {
    const path = (file as any).webkitRelativePath || file.name
    // Strip the shared root folder name so both sides align.
    loaded.push({ path: path.split('/').slice(1).join('/') || file.name, bytes: new Uint8Array(await file.arrayBuffer()) })
  }
  state.folderFiles = loaded
  state.name = `${loaded.length} file`
  state.kind = 'archive'
  state.label = vi.value ? 'Thư mục' : 'Folder'
  state.bytes = null
  mode.value = 'archive'
  scheduleCompare()
}

function onDrop(event: DragEvent, pane: { key: string, state: SideState }) {
  event.preventDefault()
  dragSide.value = null
  const file = event.dataTransfer?.files?.[0]
  if (file) loadFile(file, pane.state)
}

function onPick(event: Event, pane: { state: SideState }) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) loadFile(file, pane.state)
  input.value = ''
}

function onPickFolder(event: Event, pane: { state: SideState }) {
  const input = event.target as HTMLInputElement
  if (input.files?.length) loadFolder(input.files, pane.state)
  input.value = ''
}

// --- format worker -------------------------------------------------------
let formatWorker: Worker | null = null
let workerSeq = 0
const workerPending = new Map<number, { resolve: (v: any) => void, reject: (e: Error) => void }>()

function runInWorker(action: string, bytes: Uint8Array, extension = ''): Promise<any> {
  try {
    if (!formatWorker) {
      formatWorker = new Worker(new URL('../workers/format.worker.ts', import.meta.url), { type: 'module' })
      formatWorker.onmessage = (event: MessageEvent) => {
        const { id, type, result, message } = event.data
        const pending = workerPending.get(id)
        if (!pending) return
        workerPending.delete(id)
        if (type === 'result') pending.resolve(result)
        else pending.reject(new Error(message ?? 'Worker failed'))
      }
      formatWorker.onerror = () => {
        for (const pending of workerPending.values()) pending.reject(new Error('Format worker failed'))
        workerPending.clear()
        formatWorker = null
      }
    }
    const id = ++workerSeq
    const copy = bytes.slice()
    return new Promise((resolve, reject) => {
      workerPending.set(id, { resolve, reject })
      formatWorker!.postMessage({ id, action, bytes: copy.buffer, extension }, [copy.buffer])
    })
  } catch {
    return Promise.reject(new Error('worker-unavailable'))
  }
}

async function parseViaWorkerOrMain(action: string, bytes: Uint8Array, extension = ''): Promise<any> {
  try {
    return await runInWorker(action, bytes, extension)
  } catch (error) {
    if (error instanceof Error && error.message !== 'worker-unavailable' && error.message !== 'Format worker failed') throw error
    if (action === 'workbook') return (await import('@diffviet/format-core/office')).parseWorkbook(bytes, extension)
    if (action === 'pdf') return (await import('@diffviet/format-core/pdf')).parsePdf(bytes)
    if (action === 'docx') return (await import('@diffviet/format-core/office')).parseDocx(bytes)
    if (action === 'pptx') return (await import('@diffviet/format-core/office')).parsePptx(bytes)
    return (await import('@diffviet/format-core/archive')).entriesFromZip(bytes)
  }
}

function sideExtension(side: Side): string {
  const name = sides[side].name
  const at = name.lastIndexOf('.')
  return at < 0 ? '' : name.slice(at + 1).toLowerCase()
}

function setReport(title: string, summaryText: string, sections: any[]) {
  summary.value = summaryText
  reportData.value = {
    title,
    leftName: sides.left.name || (vi.value ? 'Bản gốc' : 'Original'),
    rightName: sides.right.name || (vi.value ? 'Bản mới' : 'Modified'),
    summary: summaryText,
    sections,
  }
}

const changeClass = (type: string) => type === 'added' ? 'diff-row-add' : type === 'removed' ? 'diff-row-remove' : 'diff-row-change-right'
const changeSign = (type: string) => type === 'added' ? '+' : type === 'removed' ? '−' : '~'

async function loadWorkbookSide(side: Side): Promise<any[]> {
  const state = sides[side]
  if (state.kind === 'csv' || sideExtension(side) === 'csv' || sideExtension(side) === 'tsv') {
    const table = await import('@diffviet/format-core/table')
    return [{ name: state.name || 'CSV', table: table.parseCsv(state.text) }]
  }
  if (!state.bytes) throw new Error(vi.value ? 'Hãy mở file bảng tính cho cả hai phía.' : 'Open a spreadsheet on both sides.')
  return parseViaWorkerOrMain('workbook', state.bytes, sideExtension(side))
}

async function compareTable() {
  const table = await import('@diffviet/format-core/table')
  if (!workbookCache.value) {
    workbookCache.value = { left: await loadWorkbookSide('left'), right: await loadWorkbookSide('right') }
  }
  const diff = table.diffWorkbook(workbookCache.value.left, workbookCache.value.right, keyColumn.value || null)
  sheetNames.value = diff.sheets.map(s => s.name)
  if (!activeSheet.value || !sheetNames.value.includes(activeSheet.value)) activeSheet.value = sheetNames.value[0] ?? ''
  const firstCompared = diff.sheets.find(s => s.diff)
  tableHeaders.value = firstCompared?.diff?.headers ?? []
  const summaryText = `+${diff.stats.added} / −${diff.stats.removed} / ~${diff.stats.changed} ${vi.value ? 'hàng' : 'rows'}`
  const sections: any[] = []
  let html = ''
  for (const sheet of diff.sheets) {
    if (sheet.status !== 'compared' || !sheet.diff) {
      html += `<h3 class="mt-4 font-semibold">${esc(sheet.name)} — ${sheet.status === 'added' ? (vi.value ? 'sheet mới' : 'new sheet') : (vi.value ? 'sheet bị xoá' : 'removed sheet')}</h3>`
      sections.push({ heading: sheet.name, lines: [{ type: sheet.status === 'added' ? 'added' : 'removed', text: sheet.status }] })
      continue
    }
    const rows = sheet.diff.changes.map(change => {
      const cells = change.type === 'changed'
        ? change.cells.map(c => `${c.column}: ${c.left} → ${c.right}`).join(' · ')
        : (change.right ?? change.left ?? []).join(' | ')
      return `<tr class="${changeClass(change.type)}"><td>${changeSign(change.type)}</td><td class="font-mono">${esc(change.key)}</td><td>${esc(cells)}</td></tr>`
    }).join('')
    html += `<h3 class="mt-4 font-semibold">${esc(sheet.name)} <span class="text-sm font-normal">(+${sheet.diff.stats.added} / −${sheet.diff.stats.removed} / ~${sheet.diff.stats.changed})</span></h3>`
      + (rows
        ? `<table class="w-full text-sm"><tbody>${rows}</tbody></table>`
        : `<p class="text-sm">${vi.value ? 'Không có hàng khác biệt.' : 'No row differences.'}</p>`)
    sections.push({
      heading: sheet.name,
      lines: sheet.diff.changes.map(c => ({
        type: c.type,
        text: `${c.key}: ${c.type === 'changed' ? c.cells.map(cell => `${cell.column}: ${cell.left} → ${cell.right}`).join(' · ') : (c.right ?? c.left ?? []).join(' | ')}`,
      })),
    })
  }
  resultHtml.value = html
  setReport('DiffViet CSV/Excel', summaryText, sections)
}

async function documentLines(side: Side): Promise<{ label: string, lines: string[] }[]> {
  const state = sides[side]
  if (!state.bytes) throw new Error(vi.value ? 'Hãy mở file tài liệu cho cả hai phía.' : 'Open a document on both sides.')
  if (state.kind === 'pdf') {
    const parsed = await parseViaWorkerOrMain('pdf', state.bytes)
    return parsed.pages.map((page: any) => ({ label: `${vi.value ? 'Trang' : 'Page'} ${page.index}`, lines: page.lines }))
  }
  if (state.kind === 'docx') {
    const parsed = await parseViaWorkerOrMain('docx', state.bytes)
    return [{ label: 'DOCX', lines: parsed.lines }]
  }
  if (state.kind === 'pptx') {
    const parsed = await parseViaWorkerOrMain('pptx', state.bytes)
    return parsed.slides.map((slide: any) => ({ label: `Slide ${slide.index}`, lines: slide.lines }))
  }
  throw new Error(vi.value ? 'Định dạng tài liệu chưa hỗ trợ (chỉ PDF/DOCX/PPTX).' : 'Unsupported document format.')
}

async function compareDocument() {
  const [leftSections, rightSections] = [await documentLines('left'), await documentLines('right')]
  const core = await import('@diffviet/diff-core')
  const count = Math.max(leftSections.length, rightSections.length)
  let added = 0
  let removed = 0
  let changed = 0
  let html = ''
  const reportSections: any[] = []
  for (let i = 0; i < count; i++) {
    const left = leftSections[i]
    const right = rightSections[i]
    const label = right?.label ?? left?.label ?? `${i + 1}`
    const result = core.computeDiff((left?.lines ?? []).join('\n'), (right?.lines ?? []).join('\n'), { granularity: 'word' })
    added += result.stats.added
    removed += result.stats.removed
    changed += result.stats.changed
    const rows = result.rows.filter(row => row.type !== 'equal').map(row => `
      <tr class="${row.type === 'add' ? 'diff-row-add' : row.type === 'remove' ? 'diff-row-remove' : 'diff-row-change-right'}">
      <td>${row.type === 'add' ? '+' : row.type === 'remove' ? '−' : '~'}</td>
      <td>${esc(row.leftText ?? '')}</td><td>${esc(row.rightText ?? '')}</td></tr>`).join('')
    html += `<h3 class="mt-4 font-semibold">${esc(label)}</h3>`
      + (rows ? `<table class="w-full text-sm"><tbody>${rows}</tbody></table>`
        : `<p class="text-sm">${vi.value ? 'Không khác biệt text.' : 'No text differences.'}</p>`)
    reportSections.push({
      heading: label,
      lines: result.rows.filter(r => r.type !== 'equal').map(r => ({
        type: r.type === 'add' ? 'added' : r.type === 'remove' ? 'removed' : 'changed',
        text: `${r.leftText ?? ''} → ${r.rightText ?? ''}`,
      })),
    })
  }
  resultHtml.value = html
  setReport('DiffViet PDF/Word/PowerPoint', `+${added} / −${removed} / ~${changed} ${vi.value ? 'dòng' : 'lines'}`, reportSections)
  await comparePdfImages()
}

async function comparePdfImages() {
  pdfImageInfo.value = ''
  pdfLeftUrl.value = ''
  pdfRightUrl.value = ''
  pdfVector.value = null
  if (sides.left.kind !== 'pdf' || sides.right.kind !== 'pdf' || !sides.left.bytes || !sides.right.bytes) return
  const pdf = await import('@diffviet/format-core/pdf')
  const [left, right] = [
    await parseViaWorkerOrMain('pdf', sides.left.bytes),
    await parseViaWorkerOrMain('pdf', sides.right.bytes),
  ]
  // Vector layer (#32): always available when primitives were parsed,
  // including pure-vector PDFs with no embedded raster image.
  if (left.primitives?.length || right.primitives?.length) {
    pdfVector.value = {
      left, right,
      byPage: pdf.diffPdfPrimitivesByPage(left.primitives ?? [], right.primitives ?? []),
    }
    pdfVectorPage.value = pdfVector.value.byPage[0]?.page ?? 1
    await renderPdfVector()
  }
  const normalize = (parsed: any) => parsed.images.map((image: any) => ({
    ...image,
    data: image.data instanceof Uint8Array ? image.data : new Uint8Array(image.data),
  }))
  const leftImages = normalize(left)
  const rightImages = normalize(right)
  const toUrl = (image: any): string => {
    if (image.filter === 'DCTDecode') {
      return URL.createObjectURL(new Blob([image.data], { type: 'image/jpeg' }))
    }
    const rgba = pdf.embeddedImageToRgba(image)
    if (!rgba) return ''
    const canvas = document.createElement('canvas')
    canvas.width = rgba.width
    canvas.height = rgba.height
    canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgba.data), rgba.width, rgba.height), 0, 0)
    return canvas.toDataURL('image/png')
  }
  if (leftImages.length && rightImages.length) {
    pdfLeftUrl.value = toUrl(leftImages[0])
    pdfRightUrl.value = toUrl(rightImages[0])
    pdfImageInfo.value = vi.value
      ? `Ảnh nhúng trong PDF: trái ${leftImages.length}, phải ${rightImages.length}. Slider dưới so ảnh nhúng đầu tiên; lớp vector từng trang ở mục tiếp theo.`
      : `Embedded PDF images: left ${leftImages.length}, right ${rightImages.length}. The slider below compares the first embedded image; the per-page vector layer follows.`
  } else {
    pdfImageInfo.value = vi.value
      ? 'PDF không có ảnh raster nhúng (PDF vector/text) — so bằng diff text phía trên và lớp vector từng trang bên dưới.'
      : 'No embedded raster images (vector/text PDF) — compare via the text diff above and the per-page vector layer below.'
  }
}

async function decodeImage(bytes: Uint8Array): Promise<{ width: number, height: number, data: Uint8ClampedArray }> {
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart]))
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const context = canvas.getContext('2d')!
  context.drawImage(bitmap, 0, 0)
  const imageData = context.getImageData(0, 0, bitmap.width, bitmap.height)
  return { width: bitmap.width, height: bitmap.height, data: imageData.data }
}

function alignImage(image: { width: number, height: number, data: Uint8ClampedArray }, width: number, height: number) {
  if (!alignCenter.value) return image
  const data = new Uint8ClampedArray(width * height * 4)
  const offsetX = Math.floor((width - image.width) / 2)
  const offsetY = Math.floor((height - image.height) / 2)
  for (let y = 0; y < image.height; y++) {
    data.set(
      image.data.subarray(y * image.width * 4, (y + 1) * image.width * 4),
      ((y + offsetY) * width + offsetX) * 4,
    )
  }
  return { width, height, data }
}

async function compareImage() {
  if (!sides.left.bytes || !sides.right.bytes) {
    throw new Error(vi.value ? 'Hãy mở hai file ảnh.' : 'Open two image files.')
  }
  const image = await import('@diffviet/format-core/image')
  const [leftRaw, rightRaw] = [await decodeImage(sides.left.bytes), await decodeImage(sides.right.bytes)]
  const width = Math.max(leftRaw.width, rightRaw.width)
  const height = Math.max(leftRaw.height, rightRaw.height)
  const result = image.diffImages(
    alignImage(leftRaw, width, height), alignImage(rightRaw, width, height),
    { threshold: threshold.value / 100 },
  )
  const canvas = document.createElement('canvas')
  canvas.width = result.width
  canvas.height = result.height
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(result.overlay), result.width, result.height), 0, 0)
  overlayUrl.value = canvas.toDataURL('image/png')
  imageDims.value = { width: result.width, height: result.height }
  leftImageDims.value = { width: leftRaw.width, height: leftRaw.height }
  rightImageDims.value = { width: rightRaw.width, height: rightRaw.height }
  const sub = document.createElement('canvas')
  sub.width = result.width; sub.height = result.height
  const subCtx = sub.getContext('2d')!
  const subData = subCtx.createImageData(result.width, result.height)
  const la = alignImage(leftRaw, width, height).data
  const ra = alignImage(rightRaw, width, height).data
  for (let i = 0; i < subData.data.length; i += 4) {
    subData.data[i] = Math.min(255, Math.abs(la[i]! - ra[i]!) * 3)
    subData.data[i + 1] = Math.min(255, Math.abs(la[i + 1]! - ra[i + 1]!) * 3)
    subData.data[i + 2] = Math.min(255, Math.abs(la[i + 2]! - ra[i + 2]!) * 3)
    subData.data[i + 3] = 255
  }
  subCtx.putImageData(subData, 0, 0)
  subtractUrl.value = sub.toDataURL('image/png')
  resetImageView()
  leftImageUrl.value = URL.createObjectURL(new Blob([sides.left.bytes as BlobPart]))
  rightImageUrl.value = URL.createObjectURL(new Blob([sides.right.bytes as BlobPart]))
  imageClusters.value = result.clusters
  imageStats.value = `${result.diffPixels.toLocaleString()} / ${result.totalPixels.toLocaleString()} pixel `
    + `(${result.percentDifferent.toFixed(2)}%) · ${leftRaw.width}×${leftRaw.height} ↔ ${rightRaw.width}×${rightRaw.height}`
  leftExif.value = image.parseExif(sides.left.bytes)
  rightExif.value = image.parseExif(sides.right.bytes)
  exifChanges.value = image.diffExif(leftExif.value, rightExif.value)
  if (imageMode.value === 'ocr-rich' || imageMode.value === 'ocr-text') void ensureOcr()
  resultHtml.value = ''
  setReport('DiffViet Image', imageStats.value, [{
    heading: vi.value ? 'Vùng lệch' : 'Change clusters',
    lines: result.clusters.map(c => ({
      type: 'changed',
      text: `x=${c.x} y=${c.y} ${c.width}×${c.height} — ${c.pixels} pixel`,
    })),
  }])
}

async function compareArchive() {
  const archive = await import('@diffviet/format-core/archive')
  const entriesFor = async (side: Side) => {
    const state = sides[side]
    if (state.folderFiles.length) return archive.entriesFromFiles(state.folderFiles)
    if (!state.bytes) throw new Error(vi.value ? 'Hãy mở file ZIP hoặc chọn thư mục cho cả hai phía.' : 'Open a ZIP or folder on both sides.')
    return parseViaWorkerOrMain('zip-entries', state.bytes)
  }
  const diff = archive.diffEntries(await entriesFor('left'), await entriesFor('right'))
  const summaryText = `+${diff.stats.added} / −${diff.stats.removed} / ~${diff.stats.changed} / =${diff.stats.unchanged} file`
  const rows = diff.changes.filter(c => c.type !== 'unchanged').map(change => `
    <tr class="${changeClass(change.type)}"><td>${changeSign(change.type)}</td>
    <td class="font-mono">${esc(change.path)}</td>
    <td>${change.leftSize ?? ''} → ${change.rightSize ?? ''} B</td>
    <td class="font-mono text-xs">${esc((change.leftHash ?? '').slice(0, 12))} → ${esc((change.rightHash ?? '').slice(0, 12))}</td></tr>`).join('')
  resultHtml.value = rows
    ? `<table class="w-full text-sm"><thead><tr><th></th><th class="text-left">File</th><th class="text-left">${vi.value ? 'Kích thước' : 'Size'}</th><th class="text-left">SHA-256</th></tr></thead><tbody>${rows}</tbody></table>`
    : `<p class="rounded-md bg-green-50 p-3 text-green-900 dark:bg-green-950 dark:text-green-100">${vi.value ? 'Hai cây file giống hệt nhau (hash trùng).' : 'Identical trees (hashes match).'}</p>`
  setReport('DiffViet Folder/ZIP', summaryText, [{
    heading: 'Files',
    lines: diff.changes.filter(c => c.type !== 'unchanged').map(c => ({ type: c.type, text: c.path })),
  }])
}

async function runComparePair() {
  if (mode.value === 'table') await compareTable()
  else if (mode.value === 'document') await compareDocument()
  else if (mode.value === 'image') await compareImage()
  else await compareArchive()
}

// Auto-compare (Walter 18/12): no Compare button — loading both files
// (or changing a file/option) reruns after a short debounce; a change
// during a run queues exactly one rerun, never overlapping runs.
let compareTimer: ReturnType<typeof setTimeout> | null = null
let compareQueued = false
function sideReady(state: SideState): boolean {
  if (mode.value === 'table') return !!state.text.trim() || (!!state.bytes && ['csv', 'spreadsheet'].includes(state.kind))
  if (mode.value === 'document') return !!state.bytes && ['pdf', 'docx', 'pptx'].includes(state.kind)
  if (mode.value === 'image') return !!state.bytes && state.kind === 'image'
  return state.folderFiles.length > 0 || (!!state.bytes && state.kind === 'archive')
}
function scheduleCompare() {
  if (compareTimer) clearTimeout(compareTimer)
  compareTimer = setTimeout(() => {
    compareTimer = null
    if (sideReady(sides.left) && sideReady(sides.right)) void compare()
  }, 350)
}

async function compare() {
  if (running.value) { compareQueued = true; return }
  errorMessage.value = ''
  notice.value = ''
  running.value = true
  try {
    // Extra versions first (right side swapped in), main pair last so
    // image/PDF visual state and the report end on the classic pair.
    const extras: { version: number, summary: string, html: string }[] = []
    const mainRight = sides.right
    for (const pane of visiblePanes.value.slice(2)) {
      const state = pane.state
      if (!state.bytes && !state.text && !state.folderFiles.length) continue
      sides.right = state
      workbookCache.value = null
      try {
        await runComparePair()
        let html = resultHtml.value
        if (!html && reportData.value?.sections) {
          html = reportData.value.sections.map((section: any) =>
            `<h3 class="mt-4 font-semibold">${esc(section.heading)}</h3>`
            + (section.lines?.length
              ? `<table class="w-full text-sm"><tbody>${section.lines.map((line: any) =>
                `<tr class="${changeClass(line.type)}"><td>${changeSign(line.type)}</td><td>${esc(line.text)}</td></tr>`).join('')}</tbody></table>`
              : '')).join('')
        }
        extras.push({ version: pane.index + 1, summary: summary.value, html })
      } catch (error) {
        extras.push({
          version: pane.index + 1, summary: '',
          html: `<p class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">${esc(error instanceof Error ? error.message : String(error))}</p>`,
        })
      }
    }
    sides.right = mainRight
    workbookCache.value = null
    extraResults.value = extras
    await runComparePair()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : String(error)
  } finally {
    running.value = false
    if (compareQueued) { compareQueued = false; scheduleCompare() }
  }
}

watch([keyColumn, threshold, alignCenter, versionCount], () => scheduleCompare())
watch([sides.left, sides.right], () => { workbookCache.value = null }, { deep: false })

function download(name: string, content: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  URL.revokeObjectURL(url)
}

async function exportHtmlReport() {
  if (!reportData.value) return
  const report = await import('@diffviet/format-core/report')
  download('diffviet-report.html', report.createHtmlReport(reportData.value), 'text/html;charset=utf-8')
}

async function exportPdfReport() {
  if (!reportData.value) return
  const report = await import('@diffviet/format-core/report')
  const lines = report.reportToPlainLines(reportData.value)
  const linesPerPage = 52
  const pages: { jpeg: Uint8Array, width: number, height: number }[] = []
  for (let start = 0; start < Math.max(lines.length, 1); start += linesPerPage) {
    const canvas = document.createElement('canvas')
    canvas.width = 1240
    canvas.height = 1754
    const context = canvas.getContext('2d')!
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.fillStyle = '#111111'
    context.font = '24px system-ui, sans-serif'
    lines.slice(start, start + linesPerPage).forEach((line, i) => {
      context.fillStyle = line.startsWith('+') ? '#14532d' : line.startsWith('-') ? '#7f1d1d' : '#111111'
      context.fillText(line.slice(0, 110), 60, 80 + i * 32)
    })
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    if (blob) pages.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height })
  }
  download('diffviet-report.pdf', report.createPdfFromJpegs(pages) as BlobPart, 'application/pdf')
}

// Single download dropdown: image diffs default to the PNG overlay,
// every other format defaults to the HTML report, then PDF.
const downloadOptions = computed(() => {
  const html = { id: 'html', label: vi.value ? 'Tải báo cáo HTML' : 'Download HTML report', detail: 'diffviet-report.html', icon: 'file-code' }
  const pdf = { id: 'pdf', label: vi.value ? 'Tải báo cáo PDF' : 'Download PDF report', detail: 'diffviet-report.pdf', icon: 'file-text' }
  if (mode.value === 'image' && overlayUrl.value) {
    return [{ id: 'png', label: vi.value ? 'Tải ảnh diff PNG' : 'Download diff PNG', detail: 'diffviet-image-diff.png', icon: 'image' }, html, pdf]
  }
  return [html, pdf]
})

const copiedReport = ref(false)
async function copyReport() {
  if (!reportData.value) return
  const report = await import('@diffviet/format-core/report')
  await navigator.clipboard.writeText(report.reportToPlainLines(reportData.value).join('\n')).catch(() => {})
  copiedReport.value = true
  setTimeout(() => { copiedReport.value = false }, 2000)
}

function onDownloadSelect(id: string) {
  if (id === 'png') exportOverlayPng()
  else if (id === 'pdf') void exportPdfReport()
  else void exportHtmlReport()
}

function exportOverlayPng() {
  if (!overlayUrl.value) return
  const anchor = document.createElement('a')
  anchor.href = overlayUrl.value
  anchor.download = 'diffviet-image-diff.png'
  anchor.click()
}

/** Minimal one-page PDF with plain text lines, generated in-browser so
 *  the document sample needs no bundled binary fixture. */
function samplePdf(lines: string[]): Uint8Array {
  const esc = (text: string) => text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
  const content = ['BT /F1 14 Tf 56 780 Td',
    ...lines.flatMap((line, i) => i ? ['0 -22 Td', `(${esc(line)}) Tj`] : [`(${esc(line)}) Tj`]),
    'ET'].join('\n')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let pdf = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((body, i) => { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${body}\nendobj\n` })
  const xref = pdf.length
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  return new TextEncoder().encode(pdf)
}

/** Bundled sample photos (Walter 18/12): the modified copy carries one
 *  ten distinct marks, so the change list shows ten regions. Fetched
 *  from public/samples under the app base path (GitHub Pages subpath). */
async function sampleImage(name: string): Promise<File> {
  const base = useRuntimeConfig().app.baseURL
  const url = `${base.endsWith('/') ? base : `${base}/`}samples/${name}?v=10diff-20261218`
  const response = await fetch(url)
  if (!response.ok) throw new Error(vi.value ? 'Không tải được ảnh mẫu.' : 'Could not load the sample image.')
  return new File([await response.blob()], name, { type: 'image/jpeg' })
}

async function loadSample() {
  if (mode.value === 'table') {
    sides.left.text = 'ma,ten,gia\nA01,Áo thun,150000\nA02,Quần jean,350000\n'
    sides.right.text = 'ma,ten,gia\nA01,Áo thun,165000\nA03,Mũ lưỡi trai,90000\n'
    sides.left.kind = 'csv'
    sides.right.kind = 'csv'
    sides.left.name = 'sample-left.csv'
    sides.right.name = 'sample-right.csv'
    workbookCache.value = null
  } else if (mode.value === 'document') {
    await loadFile(new File([samplePdf(['Bao cao thang 11', 'Doanh thu 120 trieu.', 'Chi phi 45 trieu.']) as BlobPart], 'sample-left.pdf', { type: 'application/pdf' }), sides.left)
    await loadFile(new File([samplePdf(['Bao cao thang 12', 'Doanh thu 138 trieu.', 'Chi phi 45 trieu.', 'Ghi chu: da ra soat.']) as BlobPart], 'sample-right.pdf', { type: 'application/pdf' }), sides.right)
  } else if (mode.value === 'image') {
    try {
      const [original, modified] = await Promise.all([sampleImage('sample-anh-goc.jpg'), sampleImage('sample-anh-moi.jpg')])
      await loadFile(original, sides.left)
      await loadFile(modified, sides.right)
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : String(error)
      return
    }
  } else {
    const enc = new TextEncoder()
    const sampleTree = (files: Record<string, string>) =>
      Object.entries(files).map(([path, text]) => ({ path, bytes: enc.encode(text) }))
    sides.left.folderFiles = sampleTree({ 'README.md': '# Du an\nBan 1.0\n', 'src/app.txt': 'xin chao\n', 'cu.txt': 'file cu\n' })
    sides.right.folderFiles = sampleTree({ 'README.md': '# Du an\nBan 1.1\n', 'src/app.txt': 'xin chao\n', 'moi.txt': 'file moi\n' })
    for (const side of ['left', 'right'] as const) {
      sides[side].name = `${sides[side].folderFiles.length} file (ví dụ mẫu)`
      sides[side].kind = 'archive'
      sides[side].label = vi.value ? 'Thư mục' : 'Folder'
      sides[side].bytes = null
    }
  }
  scheduleCompare()
}

</script>

<template>
  <section class="flex flex-col gap-4" :aria-label="vi ? 'So sánh định dạng' : 'Format comparison'">
    <div class="order-0 flex flex-wrap gap-2">
      <IconBtn icon="sample" :label="vi ? 'Ví dụ mẫu' : 'Load sample'" @click="loadSample" />
      <IconBtn icon="settings" :active="showOptions" :label="vi ? 'Tuỳ chọn so sánh' : 'Comparison options'" @click="showOptions = true" />
      <span v-if="running" role="status" class="flex items-center gap-2 text-sm text-neutral-500">
        <span class="h-4 w-4 animate-spin rounded-full border-2 border-teal-600 border-t-transparent" aria-hidden="true" />
        {{ vi ? 'Đang so sánh…' : 'Comparing…' }}
      </span>
    </div>

    <div class="grid gap-4" :class="[panesGridCls, hasResult ? 'order-9' : 'order-1']">
      <div
        v-for="pane in visiblePanes" :key="pane.key"
        class="group relative rounded-lg border-2 p-3"
        :class="dragSide === pane.key ? 'border-teal-500' : 'border-neutral-200 dark:border-neutral-800'"
        @dragover.prevent="dragSide = pane.key" @dragleave="dragSide = null" @drop="onDrop($event, pane)"
      >
        <div
          v-if="!pane.state.name"
          class="flex flex-col items-center gap-2 rounded-lg border-2 border-dashed px-4 py-16 text-center"
          :class="dragSide === pane.key ? 'border-teal-500 bg-teal-50 dark:bg-teal-950' : 'border-neutral-300 dark:border-neutral-700'"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="text-neutral-400" v-html="DROPZONE[mode].icon" />
          <p class="font-medium">{{ vi ? DROPZONE[mode].vi : DROPZONE[mode].en }}</p>
          <p class="text-sm text-neutral-500">{{ DROPZONE[mode].formats }}</p>
          <span class="flex flex-wrap justify-center gap-2">
            <label v-if="mode === 'archive'" class="cursor-pointer rounded-md bg-teal-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-700">
              {{ vi ? 'Chọn thư mục' : 'Choose folder' }}
              <input type="file" class="sr-only" webkitdirectory @change="onPickFolder($event, pane)">
            </label>
            <label class="cursor-pointer rounded-md bg-teal-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-700">
              {{ mode === 'archive' ? (vi ? 'Chọn file ZIP' : 'Choose ZIP file') : (vi ? 'Chọn file' : 'Choose file') }}
              <input type="file" class="sr-only" :accept="ACCEPT[mode]" @change="onPick($event, pane)">
            </label>
          </span>
        </div>
        <div v-else-if="mode !== 'table'" class="relative overflow-hidden rounded-md">
          <img v-if="pane.state.previewUrl" :src="pane.state.previewUrl" :alt="pane.state.name" class="mx-auto max-h-48 max-w-full rounded-md object-contain">
          <div v-else class="flex flex-col items-center gap-2 py-8 text-neutral-500">
            <svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" v-html="DROPZONE[mode].icon" />
            <p class="text-sm font-medium">{{ pane.state.label }}</p>
          </div>
          <span class="absolute inset-0 flex flex-wrap items-center justify-center gap-2 bg-black/45 opacity-0 transition focus-within:opacity-100 group-hover:opacity-100">
            <label v-if="mode === 'archive'" class="cursor-pointer rounded-md bg-white px-3 py-1.5 text-sm text-neutral-800 hover:bg-neutral-100">
              {{ vi ? 'Đổi thư mục' : 'Change folder' }}
              <input type="file" class="sr-only" webkitdirectory @change="onPickFolder($event, pane)">
            </label>
            <label class="cursor-pointer rounded-md bg-white px-3 py-1.5 text-sm text-neutral-800 hover:bg-neutral-100">
              {{ vi ? 'Đổi file' : 'Change file' }}
              <input type="file" class="sr-only" :accept="ACCEPT[mode]" @change="onPick($event, pane)">
            </label>
            <button type="button" class="rounded-md bg-white px-3 py-1.5 text-sm text-red-600 hover:bg-red-50" @click="clearPane(pane.state)">
              {{ vi ? 'Xoá' : 'Remove' }}
            </button>
          </span>
        </div>
        <EditorPane
          v-if="mode === 'table'"
          v-model="pane.state.text" :rows="10" :vi="vi" :accept="ACCEPT[mode]"
          :label="paneLabel(pane.index)"
          :sublabel="pane.state.name ? `${pane.state.name}${pane.state.label ? ` · ${pane.state.label}` : ''}${pane.state.encoding ? ` · ${pane.state.encoding} · ${pane.state.lineEndings}` : ''}` : ''"
          :placeholder="vi ? 'Dán nội dung hoặc kéo-thả file vào đây…' : 'Paste content or drop a file here…'"
          @pick="onPick($event, pane)" @input="workbookCache = null; scheduleCompare()"
        />
        <div v-if="mode === 'table' && pane.state.name" class="absolute bottom-2 right-2 opacity-0 transition focus-within:opacity-100 group-hover:opacity-100">
          <button type="button" class="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm text-red-600 shadow hover:bg-red-50 dark:border-neutral-700 dark:bg-neutral-900 dark:hover:bg-red-950" @click="clearPane(pane.state); workbookCache = null">
            {{ vi ? 'Xoá file' : 'Remove file' }}
          </button>
        </div>
      </div>
    </div>


    <p v-if="errorMessage" role="alert" class="order-2 rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{ errorMessage }}</p>
    <p v-if="notice" role="status" class="order-2 rounded-md bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">{{ notice }}</p>
    <div v-if="summary || resultHtml" class="order-3 space-y-1">
      <div class="flex flex-wrap items-center gap-2">
        <h3 class="text-lg font-semibold">{{ vi ? 'Kết quả so sánh' : 'Comparison result' }}</h3>
        <span v-if="copiedReport" role="status" class="rounded bg-teal-600 px-1.5 py-0.5 text-xs text-white">{{ vi ? 'Đã copy toàn bộ.' : 'Copied all.' }}</span>
        <span v-if="reportData" class="ml-auto flex items-center gap-1">
          <IconBtn icon="copy" :label="vi ? 'Copy toàn bộ kết quả' : 'Copy whole result'" @click="copyReport" />
          <DownloadMenu align="right" :label="vi ? 'Tải xuống' : 'Download'" :options="downloadOptions" @select="onDownloadSelect" />
        </span>
      </div>
    </div>

    <div v-if="mode === 'image' && leftImageUrl" class="order-4 space-y-3">
      <div class="flex flex-wrap gap-1 rounded-lg bg-neutral-100 p-1 text-sm dark:bg-neutral-900" role="tablist" :aria-label="vi ? 'Chế độ xem ảnh' : 'Image view mode'">
        <button
          v-for="item in imageTabs" :key="item.id" type="button" role="tab" :aria-selected="imageMode === item.id"
          class="flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1.5"
          :class="imageMode === item.id ? 'bg-white font-medium shadow-sm dark:bg-neutral-800' : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'"
          @click="imageMode = item.id"
        ><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" v-html="item.icon" />{{ vi ? item.vi : item.en }}</button>
      </div>
      <label v-if="imageMode === 'slider'" class="flex items-center gap-2 text-sm">{{ vi ? 'Vị trí trượt' : 'Slider position' }}
        <input v-model.number="sliderPos" type="range" min="0" max="100" class="flex-1">
      </label>
      <label v-if="imageMode === 'fade'" class="flex items-center gap-2 text-sm">{{ vi ? 'Độ mờ ảnh mới' : 'Modified image opacity' }}
        <input v-model.number="fadePos" type="range" min="0" max="100" class="flex-1">
      </label>

      <div v-if="imageMode === 'details'" class="grid gap-3 md:grid-cols-2">
        <div v-for="side in (['left', 'right'] as const)" :key="side" class="rounded-lg border border-neutral-200 p-3 dark:border-neutral-800">
          <img :src="side === 'left' ? leftImageUrl : rightImageUrl" :alt="side === 'left' ? (vi ? 'Ảnh gốc' : 'Original') : (vi ? 'Ảnh mới' : 'Modified')" class="mx-auto mb-3 max-h-56 object-contain">
          <dl class="text-sm">
            <div v-for="row in detailRows" :key="row.label" class="flex items-baseline justify-between gap-3 border-b border-neutral-100 py-1.5 last:border-0 dark:border-neutral-800" :class="row.left !== row.right ? 'rounded bg-amber-50 px-1 dark:bg-amber-950' : ''">
              <dt class="text-neutral-500">{{ row.label }}</dt>
              <dd class="font-medium">{{ side === 'left' ? row.left : row.right }}</dd>
            </div>
          </dl>
        </div>
      </div>
      <div v-if="imageMode === 'ocr-rich' || imageMode === 'ocr-text'" class="space-y-3">
        <p v-if="ocrState === 'running'" role="status" class="rounded-md bg-teal-50 p-3 text-sm text-teal-900 dark:bg-teal-950 dark:text-teal-100">{{ ocrStatus }}</p>
        <p v-else-if="ocrState === 'error'" role="alert" class="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{{ vi ? 'OCR lỗi:' : 'OCR failed:' }} {{ ocrError }}</p>
        <template v-else-if="ocrState === 'done' && ocrLeft && ocrRight">
          <p class="text-xs text-neutral-500">{{ vi ? 'Engine:' : 'Engine:' }} {{ ocrLeft.engine === 'text-detector' ? 'TextDetector' : 'Tesseract (vie+eng)' }} · {{ vi ? 'xử lý tại máy, ảnh không gửi lên máy chủ.' : 'on-device, images never uploaded.' }}</p>
          <div v-if="imageMode === 'ocr-text'" class="grid gap-3 md:grid-cols-2">
            <div v-for="side in (['left', 'right'] as const)" :key="side" class="whitespace-pre-wrap rounded-lg border border-neutral-200 p-3 text-sm leading-6 dark:border-neutral-800"><span v-for="(token, i) in ocrTextDiff[side]" :key="i" :class="token.type === 'removed' ? 'rounded bg-red-100 text-red-800 line-through dark:bg-red-950 dark:text-red-200' : token.type === 'added' ? 'rounded bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200' : ''">{{ token.text }}</span><span v-if="!ocrTextDiff[side].length" class="text-neutral-500">{{ vi ? 'Không nhận diện được chữ.' : 'No text recognized.' }}</span></div>
          </div>
          <div v-else class="grid gap-3 md:grid-cols-2">
            <div v-for="side in (['left', 'right'] as const)" :key="side" class="space-y-2">
              <div class="relative overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-800">
                <img :src="side === 'left' ? leftImageUrl : rightImageUrl" alt="" class="block w-full">
                <span v-for="(block, i) in (side === 'left' ? ocrLeft : ocrRight).blocks" :key="i" class="pointer-events-none absolute border-2" :class="ocrChanged[side][i] ? 'border-orange-500 bg-orange-400/20' : 'border-teal-500/60'" :style="{ left: `${block.x / (side === 'left' ? leftImageDims.width : rightImageDims.width) * 100}%`, top: `${block.y / (side === 'left' ? leftImageDims.height : rightImageDims.height) * 100}%`, width: `${block.width / (side === 'left' ? leftImageDims.width : rightImageDims.width) * 100}%`, height: `${block.height / (side === 'left' ? leftImageDims.height : rightImageDims.height) * 100}%` }" />
              </div>
              <ol class="space-y-1 text-sm">
                <li v-for="(block, i) in (side === 'left' ? ocrLeft : ocrRight).blocks" :key="i" class="rounded px-2 py-1" :class="ocrChanged[side][i] ? 'bg-amber-50 dark:bg-amber-950' : ''">{{ block.text }}</li>
                <li v-if="!(side === 'left' ? ocrLeft : ocrRight).blocks.length" class="text-neutral-500">{{ vi ? 'Không nhận diện được khối chữ.' : 'No text blocks recognized.' }}</li>
              </ol>
            </div>
          </div>
        </template>
      </div>
      <div v-if="visualImageMode" class="flex items-start gap-3">
        <div class="min-w-0 flex-1 space-y-2">
          <div
            ref="imageFrame"
            class="relative h-[72vh] select-none overflow-hidden rounded-lg border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900"
            :class="imageZoom > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'"
            :title="vi ? 'Lăn chuột để thu phóng, kéo để di chuyển' : 'Scroll to zoom, drag to pan'"
            @wheel.prevent="onImageWheel"
            @pointerdown="onPanStart" @pointermove="onPanMove" @pointerup="panStart = null"
          >
            <button v-if="!changePanelOpen" type="button" class="absolute right-2 top-2 z-10 rounded-full bg-white/80 p-1 text-neutral-500 shadow hover:text-teal-700 dark:bg-neutral-900/80 dark:hover:text-teal-300" :title="`${vi ? 'Danh sách thay đổi' : 'Change list'} (${imageRegions.length})`" :aria-label="`${vi ? 'Danh sách thay đổi' : 'Change list'} (${imageRegions.length})`" @pointerdown.stop @click="changePanelOpen = true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m11 17-5-5 5-5"/><path d="m18 17-5-5 5-5"/></svg>
            </button>
            <div class="flex h-full" :style="{ transform: `translate(${imagePan.x}px, ${imagePan.y}px) scale(${imageZoom}) rotate(${imageRotate}deg)`, transformOrigin: 'center center' }">
              <div class="relative min-w-0 flex-1">
                <img :src="imageMode === 'highlight' ? overlayUrl : imageMode === 'subtract' ? subtractUrl : leftImageUrl" :alt="vi ? 'Ảnh gốc' : 'Original image'" class="block h-full w-full object-contain" draggable="false">
                <img v-if="imageMode === 'slider'" :src="rightImageUrl" alt="" class="absolute inset-0 h-full w-full object-contain" :style="{ clipPath: `inset(0 0 0 ${sliderPos}%)` }" draggable="false">
                <img v-else-if="imageMode === 'fade'" :src="rightImageUrl" alt="" class="absolute inset-0 h-full w-full object-contain" :style="{ opacity: fadePos / 100 }" draggable="false">
                <img v-else-if="imageMode === 'blink' && blinkOn" :src="rightImageUrl" alt="" class="absolute inset-0 h-full w-full object-contain" draggable="false">
                <span
                  v-if="selectedRegion >= 0 && imageRegions[selectedRegion] && imageDims.width"
                  class="pointer-events-none absolute border-2 border-dashed border-orange-500"
                  :style="regionOverlayStyle('left')"
                />
              </div>
              <div v-if="imageMode === 'split'" class="relative min-w-0 flex-1 border-l border-neutral-200 dark:border-neutral-800">
                <img :src="rightImageUrl" :alt="vi ? 'Ảnh mới' : 'Modified image'" class="block h-full w-full object-contain" draggable="false">
                <span
                  v-if="selectedRegion >= 0 && imageRegions[selectedRegion] && imageDims.width"
                  class="pointer-events-none absolute border-2 border-dashed border-orange-500"
                  :style="regionOverlayStyle('right')"
                />
              </div>
            </div>
            <div class="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-white/95 px-3 py-1.5 text-sm shadow ring-1 ring-neutral-200 dark:bg-neutral-900/95 dark:ring-neutral-700" @pointerdown.stop>
              <button type="button" class="px-1" :aria-label="vi ? 'Thu nhỏ' : 'Zoom out'" @click="imageZoom = Math.max(0.25, imageZoom - 0.25)">−</button>
              <input v-model.number="imageZoom" type="range" min="0.25" max="4" step="0.05" class="w-28" :aria-label="vi ? 'Thu phóng' : 'Zoom'">
              <button type="button" class="px-1" :aria-label="vi ? 'Phóng to' : 'Zoom in'" @click="imageZoom = Math.min(4, imageZoom + 0.25)">+</button>
              <span class="w-12 text-center">{{ Math.round(imageZoom * 100) }}%</span>
              <button type="button" class="px-1" :title="vi ? 'Xoay 90°' : 'Rotate 90°'" :aria-label="vi ? 'Xoay 90°' : 'Rotate 90°'" @click="imageRotate = (imageRotate + 90) % 360">↻</button>
              <button type="button" class="rounded-full p-1" :class="alignCenter ? 'bg-teal-600 text-white' : 'text-neutral-500 hover:text-teal-700 dark:hover:text-teal-300'" :aria-pressed="alignCenter" :title="vi ? 'Căn chỉnh ảnh (căn giữa khi khác kích thước)' : 'Align images (center different sizes)'" :aria-label="vi ? 'Căn chỉnh ảnh' : 'Align images'" @click="alignCenter = !alignCenter">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2v20"/><path d="M7 8h10"/><path d="M5 16h14"/></svg>
              </button>
              <button type="button" class="p-1 text-neutral-500 hover:text-teal-700 dark:hover:text-teal-300" :title="vi ? 'Vừa khung (đặt lại zoom/xoay/vị trí)' : 'Fit (reset zoom/rotate/position)'" :aria-label="vi ? 'Vừa khung' : 'Fit'" @click="resetImageView">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>
              </button>
            </div>
          </div>
          <div v-if="exifChanges.length" class="text-sm">
            <strong>EXIF:</strong>
            <ul class="list-disc pl-5">
              <li v-for="change in exifChanges" :key="change.key">{{ change.key }}: {{ change.left ?? '—' }} → {{ change.right ?? '—' }}</li>
            </ul>
          </div>
        </div>
        <aside v-if="changePanelOpen" class="w-72 shrink-0 rounded-lg border border-neutral-200 dark:border-neutral-800">
          <div class="flex items-center justify-between border-b border-neutral-200 px-3 py-2 dark:border-neutral-800">
            <h4 class="text-sm font-semibold">{{ vi ? 'Danh sách thay đổi' : 'Change list' }} ({{ imageRegions.length }})</h4>
            <span class="flex items-center gap-0.5">
              <button type="button" class="px-1 text-neutral-500 hover:text-teal-700 disabled:opacity-30 dark:hover:text-teal-300" :disabled="!imageRegions.length" :title="vi ? 'Vùng trước (↑)' : 'Previous region (↑)'" :aria-label="vi ? 'Vùng trước' : 'Previous region'" @click="stepRegion(-1)">↑</button>
              <button type="button" class="px-1 text-neutral-500 hover:text-teal-700 disabled:opacity-30 dark:hover:text-teal-300" :disabled="!imageRegions.length" :title="vi ? 'Vùng sau (↓)' : 'Next region (↓)'" :aria-label="vi ? 'Vùng sau' : 'Next region'" @click="stepRegion(1)">↓</button>
              <button type="button" class="px-1 text-neutral-500" :aria-label="vi ? 'Thu gọn panel' : 'Collapse panel'" @click="changePanelOpen = false">»</button>
            </span>
          </div>
          <p v-if="!imageRegions.length" class="p-3 text-sm text-neutral-500">{{ vi ? 'Không có vùng khác biệt.' : 'No differing regions.' }}</p>
          <ol class="max-h-[calc(72vh-2.75rem)] space-y-2 overflow-y-auto p-2">
            <li
              v-for="(region, i) in imageRegions" :key="i" :data-region-card="i"
              class="cursor-pointer rounded-md border p-2 hover:border-teal-400"
              :class="selectedRegion === i ? 'border-orange-400 bg-orange-50 dark:bg-orange-950' : 'border-neutral-200 dark:border-neutral-800'"
              role="button" tabindex="0" @click="focusRegion(i)" @keydown.enter="focusRegion(i)"
            >
              <div class="mb-1 flex items-center gap-2 text-sm">
                <span class="rounded bg-neutral-100 px-1.5 text-xs dark:bg-neutral-800">{{ i + 1 }}</span>
                <span class="font-medium">{{ region.width }}×{{ region.height }}px</span>
              </div>
              <div class="flex gap-1 overflow-hidden">
                <span class="h-[72px] shrink-0 rounded border border-neutral-200 bg-no-repeat dark:border-neutral-700" :style="cropStyle(leftImageUrl, region)" />
                <span class="h-[72px] shrink-0 rounded border border-neutral-200 bg-no-repeat dark:border-neutral-700" :style="cropStyle(rightImageUrl, region)" />
              </div>
              <p class="mt-1 text-xs text-neutral-500">x={{ region.x }} y={{ region.y }} · {{ region.pixels.toLocaleString() }} pixel</p>
            </li>
          </ol>
        </aside>
      </div>
    </div>

    <!-- Result tables are built with escaped content only (esc()). -->
    <div v-if="resultHtml" class="order-5" :class="resultExpanded ? 'fixed inset-0 z-50 overflow-auto bg-white p-4 dark:bg-neutral-950' : 'rounded-lg border border-neutral-200 p-3 dark:border-neutral-800'">
      <div class="mb-2 flex items-center justify-between gap-2">
        <span v-if="copiedKey" role="status" class="text-sm text-teal-700 dark:text-teal-300">{{ vi ? 'Đã copy dòng.' : 'Line copied.' }}</span>
        <span v-else class="text-xs text-neutral-500">{{ vi ? 'Click vào dòng để copy' : 'Click a row to copy it' }}</span>
        <button
          type="button"
          class="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-teal-700 dark:hover:bg-neutral-800 dark:hover:text-teal-300"
          :title="resultExpanded ? (vi ? 'Thu nhỏ' : 'Close') : (vi ? 'Phóng to kết quả' : 'Expand result')"
          :aria-label="resultExpanded ? (vi ? 'Thu nhỏ' : 'Close') : (vi ? 'Phóng to kết quả' : 'Expand result')"
          @click="resultExpanded = !resultExpanded"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9" /><polyline points="9 21 3 21 3 15" /><line x1="21" x2="14" y1="3" y2="10" /><line x1="3" x2="10" y1="21" y2="14" /></svg>
        </button>
      </div>
      <div class="max-h-[72vh] overflow-auto" :title="vi ? 'Click vào dòng để copy' : 'Click a row to copy it'" @pointerdown="onLinePointerDown" @click="onResultClick" v-html="resultHtml" />
    </div>

    <div v-if="mode === 'document' && pdfImageInfo" class="order-6 space-y-3">
      <p class="text-sm text-neutral-600 dark:text-neutral-300">{{ pdfImageInfo }}</p>
      <div v-if="pdfLeftUrl && pdfRightUrl">
        <label class="text-sm">{{ vi ? 'Slider ảnh trang PDF' : 'PDF page image slider' }}
          <input v-model.number="pdfSlider" type="range" min="0" max="100">
        </label>
        <div class="relative inline-block max-w-full overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-800">
          <img :src="pdfLeftUrl" alt="PDF original" class="block max-w-full">
          <img
            :src="pdfRightUrl" alt="PDF modified"
            class="absolute inset-0 h-full w-full object-contain"
            :style="{ clipPath: `inset(0 0 0 ${pdfSlider}%)` }"
          >
        </div>
      </div>
    </div>

    <div v-if="mode === 'document' && pdfVector" class="order-7 space-y-3">
      <h3 class="font-semibold">{{ vi ? 'Lớp vector PDF theo trang' : 'PDF vector layer by page' }}</h3>
      <div class="flex flex-wrap items-center gap-2 text-sm">
        <span>{{ vi ? 'Trang' : 'Page' }}:</span>
        <UButton
          v-for="page in pdfVectorPages" :key="page" size="xs"
          :variant="pdfVectorPage === page ? 'solid' : 'soft'"
          @click="pdfVectorPage = page"
        >
          {{ page }}
        </UButton>
        <label>{{ vi ? 'Slider chồng lớp' : 'Overlay slider' }}
          <input v-model.number="pdfVectorSlider" type="range" min="0" max="100">
        </label>
      </div>
      <p v-if="pdfVectorDiff" class="text-sm" aria-live="polite">
        {{ vi ? 'Trang' : 'Page' }} {{ pdfVectorDiff.page }}:
        <span class="text-green-700 dark:text-green-300">+{{ pdfVectorDiff.added.length }}</span> ·
        <span class="text-red-700 dark:text-red-300">−{{ pdfVectorDiff.removed.length }}</span> ·
        ={{ pdfVectorDiff.unchanged }} {{ vi ? 'primitive vector' : 'vector primitives' }}
        <template v-if="pdfVectorDiff.identical"> — {{ vi ? 'giống hệt ở lớp vector' : 'identical vector layer' }}</template>
      </p>
      <div class="relative inline-block max-w-full overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-800">
        <canvas ref="pdfCanvasLeft" class="block h-auto max-w-full" :aria-label="vi ? 'Vector PDF gốc' : 'Original PDF vector layer'" />
        <canvas
          ref="pdfCanvasRight" class="absolute inset-0 h-full w-full"
          :style="{ clipPath: `inset(0 0 0 ${pdfVectorSlider}%)` }"
          :aria-label="vi ? 'Vector PDF mới' : 'Modified PDF vector layer'"
        />
      </div>
      <p class="max-w-3xl text-xs text-neutral-500">
        {{ vi
          ? 'Canvas vẽ lại từ primitive đã parse (đường thẳng/chữ nhật/Bézier, clipping cơ bản, transform, màu, text) — không phải render PDF đầy đủ: font thay bằng sans-serif hệ thống, chưa có shading/trong suốt/Form XObject/object stream.'
          : 'Canvas is re-drawn from parsed primitives (lines/rects/Bézier, basic clipping, transforms, colors, text) — not a full PDF renderer: fonts fall back to system sans-serif; no shadings/transparency/Form XObjects/object streams yet.' }}
      </p>
    </div>

    <ResultPanel
      v-for="extra in extraResults" :key="`extra-result-${extra.version}`" class="order-8"
      :title="`${vi ? 'Bản gốc' : 'Original'} ↔ ${paneLabel(extra.version - 1)}`"
    >
      <p v-if="extra.summary" class="font-semibold" aria-live="polite">{{ extra.summary }}</p>
      <!-- Result tables are built with escaped content only (esc()). -->
      <div v-if="extra.html" class="overflow-auto" @pointerdown="onLinePointerDown" @click="onResultClick" v-html="extra.html" />
    </ResultPanel>
    <Teleport to="body">
      <div
        v-if="showOptions"
        class="fixed inset-0 z-[60] flex items-start justify-center bg-neutral-950/40 p-4 backdrop-blur-sm"
        @click.self="showOptions = false"
      >
        <div
          role="dialog" aria-modal="true" :aria-label="vi ? 'Tuỳ chọn so sánh' : 'Comparison options'"
          class="mt-[8vh] max-h-[84vh] w-full min-w-0 max-w-lg overflow-x-hidden overflow-y-auto rounded-xl bg-white shadow-2xl ring-1 ring-neutral-200 dark:bg-neutral-900 dark:ring-neutral-700"
        >
          <div class="flex items-center justify-between gap-3 border-b border-neutral-200 px-4 py-3 dark:border-neutral-700">
            <h2 class="font-semibold">{{ vi ? 'Tuỳ chọn so sánh' : 'Comparison options' }}</h2>
            <IconBtn icon="x" :label="vi ? 'Đóng' : 'Close'" @click="showOptions = false" />
          </div>
          <div class="grid gap-3 p-4 sm:grid-cols-2">
            <label class="block min-w-0 text-sm">{{ vi ? 'Số bản so sánh' : 'Versions to compare' }}
              <select v-model.number="versionCount" class="mt-1 block w-full min-w-0 rounded-md border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700">
                <option v-for="n in [2, 3, 4]" :key="n" :value="n">{{ n }}</option>
              </select>
            </label>
            <label v-if="mode === 'table' && tableHeaders.length" class="block min-w-0 text-sm">{{ vi ? 'Khoá hàng' : 'Row key' }}
              <select v-model="keyColumn" class="mt-1 block w-full min-w-0 rounded-md border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700">
                <option value="">{{ vi ? '(theo vị trí hàng)' : '(by row position)' }}</option>
                <option v-for="header in tableHeaders" :key="header" :value="header">{{ header }}</option>
              </select>
            </label>
            <p v-if="mode === 'table' && sheetNames.length > 1" class="text-sm sm:col-span-2">Sheet: {{ sheetNames.join(' · ') }}</p>
            <template v-if="mode === 'image'">
              <label class="block min-w-0 text-sm">{{ vi ? 'Ngưỡng lệch %' : 'Threshold %' }}: {{ threshold }}
                <input v-model.number="threshold" type="range" min="0" max="50" class="mt-1 block w-full">
              </label>
              <label class="flex items-center gap-2 text-sm"><input v-model="alignCenter" type="checkbox"> {{ vi ? 'Căn giữa khi khác kích thước' : 'Center-align different sizes' }}</label>
            </template>
          </div>
        </div>
      </div>
    </Teleport>
  </section>
</template>
