// Encoding detection + large-file tiers (features #38, #39).
export type TextEncoding = 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1258'

export interface DecodedText {
  text: string
  encoding: TextEncoding
  bom: boolean
  lineEndings: { crlf: number, lf: number, cr: number, dominant: 'CRLF' | 'LF' | 'CR' | 'none' }
  binarySuspect: boolean
}

export function lineEndingStats(text: string): DecodedText['lineEndings'] {
  const crlf = (text.match(/\r\n/g) ?? []).length
  const cr = (text.match(/\r(?!\n)/g) ?? []).length
  const lf = (text.match(/(?<!\r)\n/g) ?? []).length
  const dominant = crlf === 0 && lf === 0 && cr === 0 ? 'none'
    : crlf >= lf && crlf >= cr ? 'CRLF' : lf >= cr ? 'LF' : 'CR'
  return { crlf, lf, cr, dominant }
}

export function normalizeLineEndings(text: string, target: 'LF' | 'CRLF' = 'LF'): string {
  const lf = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  return target === 'CRLF' ? lf.replace(/\n/g, '\r\n') : lf
}

export function decodeText(bytes: Uint8Array, forced?: TextEncoding): DecodedText {
  let encoding: TextEncoding = forced ?? 'utf-8'
  let bom = false
  let offset = 0
  if (!forced) {
    if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) { encoding = 'utf-8'; bom = true; offset = 3 }
    else if (bytes[0] === 0xff && bytes[1] === 0xfe) { encoding = 'utf-16le'; bom = true; offset = 2 }
    else if (bytes[0] === 0xfe && bytes[1] === 0xff) { encoding = 'utf-16be'; bom = true; offset = 2 }
    else {
      // UTF-16 without BOM: NUL bytes concentrated on one parity.
      const sample = bytes.subarray(0, Math.min(bytes.length, 4096))
      let evenNul = 0
      let oddNul = 0
      for (let i = 0; i < sample.length; i++) {
        if (sample[i] === 0) (i % 2 === 0 ? evenNul++ : oddNul++)
      }
      if (oddNul > sample.length / 8 && evenNul === 0) encoding = 'utf-16le'
      else if (evenNul > sample.length / 8 && oddNul === 0) encoding = 'utf-16be'
    }
  }
  let text: string
  if (encoding === 'utf-8' && !forced) {
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(offset))
    } catch {
      // Legacy Vietnamese Windows text.
      encoding = 'windows-1258'
      text = new TextDecoder('windows-1258').decode(bytes)
    }
  } else {
    text = new TextDecoder(encoding).decode(bytes.subarray(offset))
  }
  const controlCount = (text.slice(0, 8192).match(/[\u0000-\u0008\u000e-\u001f]/g) ?? []).length
  return {
    text,
    encoding,
    bom,
    lineEndings: lineEndingStats(text),
    binarySuspect: text.includes('\u0000') || controlCount > 16,
  }
}

export type SizeTier = 'full' | 'reduced' | 'line-only' | 'reject'

export interface SizeAssessment {
  tier: SizeTier
  messageVi: string
  messageEn: string
  granularityCap: 'char' | 'word' | 'line'
  foldContext: number
}

// Tiers from validation-rules.md (technical caps, not plan limits).
export function assessTextSize(byteLength: number, lineCount: number): SizeAssessment {
  const mb = byteLength / (1024 * 1024)
  if (mb > 50 || lineCount > 2_000_000) {
    return {
      tier: 'reject',
      messageVi: 'File quá lớn cho bản web (>50 MB). Hãy chia nhỏ hoặc dùng bản desktop (GĐ5).',
      messageEn: 'File too large for the web version (>50 MB). Split it or use the desktop app (phase 5).',
      granularityCap: 'line',
      foldContext: 1,
    }
  }
  if (mb > 10 || lineCount > 200_000) {
    return {
      tier: 'line-only',
      messageVi: 'File lớn: chỉ so theo dòng, fold mạnh để trình duyệt không treo.',
      messageEn: 'Large file: line diff only with aggressive folding.',
      granularityCap: 'line',
      foldContext: 1,
    }
  }
  if (mb > 2 || lineCount > 50_000) {
    return {
      tier: 'reduced',
      messageVi: 'File khá lớn: tắt tinh chỉnh ký tự, giữ độ chính xác theo từ.',
      messageEn: 'Fairly large file: character refinement disabled, word granularity kept.',
      granularityCap: 'word',
      foldContext: 2,
    }
  }
  return { tier: 'full', messageVi: '', messageEn: '', granularityCap: 'char', foldContext: 3 }
}

export function assessBinarySize(byteLength: number, kind: string): SizeAssessment {
  const limits: Record<string, number> = {
    pdf: 100, image: 100, office: 50, archive: 100, spreadsheet: 50, structured: 20,
  }
  const limit = limits[kind] ?? 50
  const mb = byteLength / (1024 * 1024)
  if (mb > limit) {
    return {
      tier: 'reject',
      messageVi: `File vượt trần kỹ thuật ${limit} MB cho định dạng này trên web.`,
      messageEn: `File exceeds the ${limit} MB technical cap for this format on the web.`,
      granularityCap: 'line',
      foldContext: 1,
    }
  }
  if (mb > limit / 2) {
    return {
      tier: 'reduced',
      messageVi: 'File lớn, xử lý có thể mất vài giây trên máy này.',
      messageEn: 'Large file; processing may take a few seconds on this device.',
      granularityCap: 'line',
      foldContext: 1,
    }
  }
  return { tier: 'full', messageVi: '', messageEn: '', granularityCap: 'char', foldContext: 3 }
}
