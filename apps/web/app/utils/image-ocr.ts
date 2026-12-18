// In-browser OCR for the image frame (Walter 18/12). Images never leave
// the device: prefer the built-in TextDetector API when the browser has
// it, otherwise lazy-load Tesseract.js (vie+eng) from CDN the first time
// an OCR tab opens — only the engine/language data is downloaded.

export interface OcrBlock {
  text: string
  x: number
  y: number
  width: number
  height: number
}

export interface OcrResult {
  text: string
  blocks: OcrBlock[]
  engine: 'text-detector' | 'tesseract'
}

export function normalizeOcrText(text: string): string {
  return text.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim()
}

// A block counts as changed when no block on the other side carries the
// same normalized text (position shifts alone do not flag it).
export function markChangedBlocks(left: OcrBlock[], right: OcrBlock[]): { left: boolean[], right: boolean[] } {
  const count = (blocks: OcrBlock[]) => {
    const map = new Map<string, number>()
    for (const block of blocks) {
      const key = normalizeOcrText(block.text)
      map.set(key, (map.get(key) ?? 0) + 1)
    }
    return map
  }
  const leftCounts = count(left)
  const rightCounts = count(right)
  const mark = (blocks: OcrBlock[], other: Map<string, number>) => {
    const seen = new Map<string, number>()
    return blocks.map((block) => {
      const key = normalizeOcrText(block.text)
      const nth = (seen.get(key) ?? 0) + 1
      seen.set(key, nth)
      return nth > (other.get(key) ?? 0)
    })
  }
  return { left: mark(left, rightCounts), right: mark(right, leftCounts) }
}

export interface OcrToken { text: string, type: 'same' | 'removed' | 'added' }

// Word-level diff for the OCR text tab (LCS over whitespace tokens,
// capped so a huge OCR dump cannot hang the tab).
export function diffOcrText(left: string, right: string): { left: OcrToken[], right: OcrToken[] } {
  const a = left.split(/(\s+)/).filter(Boolean).slice(0, 4000)
  const b = right.split(/(\s+)/).filter(Boolean).slice(0, 4000)
  const n = a.length
  const m = b.length
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i]![j] = a[i] === b[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!)
    }
  }
  const leftTokens: OcrToken[] = []
  const rightTokens: OcrToken[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      leftTokens.push({ text: a[i]!, type: 'same' })
      rightTokens.push({ text: b[j]!, type: 'same' })
      i++; j++
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      leftTokens.push({ text: a[i]!, type: 'removed' })
      i++
    } else {
      rightTokens.push({ text: b[j]!, type: 'added' })
      j++
    }
  }
  while (i < n) leftTokens.push({ text: a[i++]!, type: 'removed' })
  while (j < m) rightTokens.push({ text: b[j++]!, type: 'added' })
  return { left: leftTokens, right: rightTokens }
}

declare global {
  interface Window {
    TextDetector?: new () => {
      detect: (source: ImageBitmap) => Promise<{ rawValue: string, boundingBox: { x: number, y: number, width: number, height: number } }[]>
    }
    Tesseract?: any
  }
}

const TESSERACT_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js'
let tesseractPromise: Promise<any> | null = null

function loadTesseract(): Promise<any> {
  if (window.Tesseract) return Promise.resolve(window.Tesseract)
  tesseractPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = TESSERACT_CDN
    script.onload = () => window.Tesseract ? resolve(window.Tesseract) : reject(new Error('Tesseract không tải được'))
    script.onerror = () => reject(new Error('Không tải được engine OCR (cần mạng lần đầu)'))
    document.head.appendChild(script)
  })
  return tesseractPromise
}

export async function runOcr(
  bytes: Uint8Array,
  onStatus: (status: string) => void,
): Promise<OcrResult> {
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart]))
  try {
    if (window.TextDetector) {
      onStatus('text-detector')
      const detector = new window.TextDetector()
      const found = await detector.detect(bitmap)
      const blocks = found
        .map(item => ({
          text: item.rawValue.trim(),
          x: item.boundingBox.x,
          y: item.boundingBox.y,
          width: item.boundingBox.width,
          height: item.boundingBox.height,
        }))
        .filter(block => block.text)
        .sort((p, q) => p.y - q.y || p.x - q.x)
      return { text: blocks.map(block => block.text).join('\n'), blocks, engine: 'text-detector' }
    }
    onStatus('loading-engine')
    const Tesseract = await loadTesseract()
    onStatus('recognizing')
    const worker = await Tesseract.createWorker('vie+eng', 1, {
      logger: (message: any) => {
        if (message?.status) onStatus(String(message.status))
      },
    })
    try {
      const { data } = await worker.recognize(new Blob([bytes as BlobPart]))
      const blocks: OcrBlock[] = (data.blocks ?? [])
        .map((block: any) => ({
          text: String(block.text ?? '').trim(),
          x: block.bbox?.x0 ?? 0,
          y: block.bbox?.y0 ?? 0,
          width: (block.bbox?.x1 ?? 0) - (block.bbox?.x0 ?? 0),
          height: (block.bbox?.y1 ?? 0) - (block.bbox?.y0 ?? 0),
        }))
        .filter((block: OcrBlock) => block.text)
      return { text: String(data.text ?? '').trim(), blocks, engine: 'tesseract' }
    } finally {
      await worker.terminate()
    }
  } finally {
    bitmap.close()
  }
}
