// Built-in sample set (Walter 18/12: ten selectable examples, text
// included). Content is written for DiffViet in Vietnamese; file samples
// are generated in the browser (XLSX/PDF) or bundled (images), so every
// example loads into its real frame and compares like a real file.
import type { Language } from './highlight'

export interface SampleDef {
  id: string
  titleVi: string
  titleEn: string
  descVi: string
  descEn: string
  /** Which frame loads it; the other frame navigates to `slug`. */
  frame: 'text' | 'format'
  slug: string
  language?: Language
  left?: string
  right?: string
  /** Third version for the multi-version example. */
  extra?: string
  leftName?: string
  rightName?: string
}

const CONTRACT_LEFT = `Hợp đồng dịch vụ
Điều 1: Bên A cung cấp dịch vụ tư vấn.
Điều 2: Thời hạn 12 tháng kể từ ngày ký.
Điều 3: Phí dịch vụ 10.000.000 đồng/tháng.
Điều 4: Thanh toán trong 15 ngày.`
const CONTRACT_RIGHT = `Hợp đồng dịch vụ
Điều 1: Bên A cung cấp dịch vụ tư vấn và đào tạo.
Điều 2: Thời hạn 24 tháng kể từ ngày ký.
Điều 3: Phí dịch vụ 12.000.000 đồng/tháng.
Điều 4: Thanh toán trong 15 ngày.
Điều 5: Bảo mật thông tin hai bên.`
const CONTRACT_THIRD = `Hợp đồng dịch vụ
Điều 1: Bên A cung cấp dịch vụ tư vấn, đào tạo và hỗ trợ kỹ thuật.
Điều 2: Thời hạn 18 tháng kể từ ngày ký.
Điều 3: Phí dịch vụ 11.000.000 đồng/tháng.
Điều 4: Thanh toán trong 10 ngày.
Điều 5: Bảo mật thông tin hai bên.
Điều 6: Chấm dứt hợp đồng báo trước 30 ngày.`

export const SAMPLES: SampleDef[] = [
  {
    id: 'hop-dong', frame: 'text', slug: 'text', language: 'plain',
    titleVi: 'Văn bản — hợp đồng', titleEn: 'Text — contract',
    descVi: 'Hai bản hợp đồng dịch vụ, sửa thời hạn và phí.', descEn: 'Two service-contract versions.',
    left: CONTRACT_LEFT, right: CONTRACT_RIGHT, leftName: 'hop-dong-goc.txt', rightName: 'hop-dong-moi.txt',
  },
  {
    id: 'code', frame: 'text', slug: 'code', language: 'javascript',
    titleVi: 'Code JavaScript', titleEn: 'JavaScript code',
    descVi: 'Hàm tính tiền thêm thuế và số lượng.', descEn: 'A total function gains tax and quantity.',
    left: 'function tinhTien(items) {\n  let tong = 0\n  for (const item of items) tong += item.gia\n  return tong\n}',
    right: 'function tinhTien(items, thueSuat = 0.1) {\n  let tong = 0\n  for (const item of items) tong += item.gia * item.soLuong\n  return tong * (1 + thueSuat)\n}',
    leftName: 'tinh-tien-goc.js', rightName: 'tinh-tien-moi.js',
  },
  {
    id: 'json', frame: 'text', slug: 'json', language: 'json',
    titleVi: 'JSON cấu trúc', titleEn: 'Structural JSON',
    descVi: 'Đổi thứ tự key không tính là khác; giá trị sửa mới tính.', descEn: 'Key order is ignored; value changes count.',
    left: '{\n  "ten": "DiffViet",\n  "phienBan": "1.0.0",\n  "gioiHan": { "file": 10, "ban": 2 }\n}',
    right: '{\n  "gioiHan": { "ban": 5, "file": 10 },\n  "phienBan": "1.1.0",\n  "ten": "DiffViet",\n  "mienPhi": true\n}',
    leftName: 'cau-hinh-goc.json', rightName: 'cau-hinh-moi.json',
  },
  {
    id: 'csv', frame: 'format', slug: 'csv',
    titleVi: 'CSV bảng giá', titleEn: 'CSV price list',
    descVi: 'Bảng giá sửa một ô, xoá và thêm hàng.', descEn: 'A price list with edited, removed and added rows.',
  },
  {
    id: 'log', frame: 'text', slug: 'log', language: 'log',
    titleVi: 'Log hệ thống', titleEn: 'System log',
    descVi: 'Log hai lần chạy, một dòng lỗi mới.', descEn: 'Two runs of a log with a new error line.',
    left: '2026-12-18T08:00:01 INFO khởi động\n2026-12-18T08:00:02 INFO sẵn sàng\n2026-12-18T08:01:00 WARN truy vấn chậm\n2026-12-18T08:02:00 INFO hoàn tất',
    right: '2026-12-18T09:00:01 INFO khởi động\n2026-12-18T09:00:03 INFO sẵn sàng\n2026-12-18T09:01:00 WARN truy vấn chậm\n2026-12-18T09:01:30 ERROR hết thời gian chờ\n2026-12-18T09:02:00 INFO hoàn tất',
    leftName: 'log-goc.log', rightName: 'log-moi.log',
  },
  {
    id: 'anh', frame: 'format', slug: 'image',
    titleVi: 'Ảnh thumbnail', titleEn: 'Thumbnail image',
    descVi: 'Hai ảnh thật, 10 điểm khác nhau để xem danh sách thay đổi.', descEn: 'Two real images with 10 differences for the change list.',
  },
  {
    id: 'excel', frame: 'format', slug: 'excel',
    titleVi: 'Excel doanh thu', titleEn: 'Excel revenue',
    descVi: 'File XLSX sinh ngay trong trình duyệt, sửa ô và thêm hàng.', descEn: 'An XLSX generated in-browser with edited and added rows.',
  },
  {
    id: 'tai-lieu', frame: 'format', slug: 'pdf',
    titleVi: 'Tài liệu PDF', titleEn: 'PDF document',
    descVi: 'Báo cáo PDF hai tháng sinh trong trình duyệt.', descEn: 'Two monthly PDF reports generated in-browser.',
  },
  {
    id: 'thu-muc', frame: 'format', slug: 'folder',
    titleVi: 'Thư mục / ZIP', titleEn: 'Folder / ZIP',
    descVi: 'Cây thư mục có file sửa, thêm và xoá.', descEn: 'A folder tree with changed, added and removed files.',
  },
  {
    id: 'ba-ban', frame: 'text', slug: 'text', language: 'plain',
    titleVi: 'Nhiều bản — 3 bản hợp đồng', titleEn: 'Multi-version — 3 contracts',
    descVi: 'Ba bản cùng lúc, chọn dòng từ bất kỳ bản nào.', descEn: 'Three versions at once; pick lines from any of them.',
    left: CONTRACT_LEFT, right: CONTRACT_RIGHT, extra: CONTRACT_THIRD,
    leftName: 'hop-dong-ban-1.txt', rightName: 'hop-dong-ban-2.txt',
  },
]

export function sampleById(id: unknown): SampleDef | undefined {
  return SAMPLES.find(sample => sample.id === id)
}

// --- Minimal stored-ZIP writer, enough to build a real XLSX sample ------
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

/** Stored (uncompressed) ZIP archive from name → text entries. */
export function zipStored(entries: Record<string, string>): Uint8Array {
  const encoder = new TextEncoder()
  const chunks: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  for (const [name, text] of Object.entries(entries)) {
    const nameBytes = encoder.encode(name)
    const data = encoder.encode(text)
    const crc = crc32(data)
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, 20, true)
    local.setUint16(6, 0x0800, true) // UTF-8 names
    local.setUint32(14, crc, true)
    local.setUint32(18, data.length, true)
    local.setUint32(22, data.length, true)
    local.setUint16(26, nameBytes.length, true)
    chunks.push(new Uint8Array(local.buffer), nameBytes, data)
    const dir = new DataView(new ArrayBuffer(46))
    dir.setUint32(0, 0x02014b50, true)
    dir.setUint16(4, 20, true)
    dir.setUint16(6, 20, true)
    dir.setUint16(8, 0x0800, true)
    dir.setUint32(16, crc, true)
    dir.setUint32(20, data.length, true)
    dir.setUint32(24, data.length, true)
    dir.setUint16(28, nameBytes.length, true)
    dir.setUint32(42, offset, true)
    central.push(new Uint8Array(dir.buffer), nameBytes)
    offset += 30 + nameBytes.length + data.length
  }
  const centralSize = central.reduce((sum, chunk) => sum + chunk.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  const count = Object.keys(entries).length
  end.setUint16(8, count, true)
  end.setUint16(10, count, true)
  end.setUint32(12, centralSize, true)
  end.setUint32(16, offset, true)
  const all = [...chunks, ...central, new Uint8Array(end.buffer)]
  const out = new Uint8Array(all.reduce((sum, chunk) => sum + chunk.length, 0))
  let at = 0
  for (const chunk of all) { out.set(chunk, at); at += chunk.length }
  return out
}

const escXml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Real one-sheet XLSX (inline strings) generated in the browser. */
export function sampleXlsx(rows: (string | number)[][]): Uint8Array {
  const colName = (index: number) => String.fromCharCode(65 + index)
  const sheetRows = rows.map((row, r) => {
    const cells = row.map((value, c) => typeof value === 'number'
      ? `<c r="${colName(c)}${r + 1}"><v>${value}</v></c>`
      : `<c r="${colName(c)}${r + 1}" t="inlineStr"><is><t>${escXml(value)}</t></is></c>`).join('')
    return `<row r="${r + 1}">${cells}</row>`
  }).join('')
  return zipStored({
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Doanh thu" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`,
  })
}
