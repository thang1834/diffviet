// Công cụ phát triển / mạng / toán / văn bản — tự viết sạch (clean-room),
// chỉ lấy ý tưởng tính năng, không sao chép mã nguồn hay nội dung của IT-Tools (GPL-3.0).
// Mọi tính toán chạy phía client; QR dùng thư viện qrcode vendor (vendor/README.md).
import type { ItTool, ToolResult } from './types.ts'
import { esc, randomBytes } from './types.ts'

const ok = (output: string, extra: Partial<ToolResult> = {}): ToolResult => ({ output, ...extra })
const loi = (msg: string): ToolResult => ({ output: `Lỗi: ${msg}` })
const bat = (v: string | undefined): boolean => ['true', '1', 'on', 'yes'].includes((v ?? '').trim().toLowerCase())
const so = (v: string | undefined, macDinh = 0): number => {
  const n = Number(String(v ?? '').replace(',', '.').trim())
  return Number.isFinite(n) ? n : macDinh
}
const soNguyen = (v: string | undefined, macDinh = 0): number => Math.trunc(so(v, macDinh))
const kep = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n))
const fmt = (n: number, le = 2): string =>
  Number.isFinite(n) ? n.toLocaleString('vi-VN', { maximumFractionDigits: le }) : '—'
const demGiay = (giay: number): string => {
  const am = giay < 0
  let s = Math.abs(Math.round(giay))
  const ngay = Math.floor(s / 86400); s %= 86400
  const gio = Math.floor(s / 3600); s %= 3600
  const phut = Math.floor(s / 60); s %= 60
  const phan: string[] = []
  if (ngay) phan.push(`${ngay} ngày`)
  if (gio || ngay) phan.push(`${gio} giờ`)
  if (phut || gio || ngay) phan.push(`${phut} phút`)
  phan.push(`${s} giây`)
  return (am ? '−' : '') + phan.join(' ')
}
const gioDongHo = (d: Date): string =>
  d.toLocaleString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })

/* ---------------- QR dùng chung ---------------- */
async function taoQr(noiDung: string, kichThuoc: number, mucSuaLoi: string, mauDen: string, mauNen: string): Promise<string> {
  const mod = await import('./vendor/qrcode/browser.cjs') as { default: { toString: (t: string, o: object) => Promise<string> } }
  const svg = await mod.default.toString(noiDung, {
    width: kep(kichThuoc || 320, 128, 1024),
    margin: 2,
    errorCorrectionLevel: ['L', 'M', 'Q', 'H'].includes(mucSuaLoi) ? mucSuaLoi : 'M',
    color: { dark: mauDen || '#000000', light: mauNen || '#ffffff' },
  })
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}
const truongQr = [
  { key: 'size', label: 'Kích thước ảnh (px)', type: 'number' as const, default: '320' },
  { key: 'level', label: 'Mức sửa lỗi', type: 'select' as const, default: 'M', options: [
    { value: 'L', label: 'L — thấp (~7%)' }, { value: 'M', label: 'M — vừa (~15%)' },
    { value: 'Q', label: 'Q — cao (~25%)' }, { value: 'H', label: 'H — rất cao (~30%)' }] },
  { key: 'dark', label: 'Màu mã', type: 'color' as const, default: '#000000' },
  { key: 'light', label: 'Màu nền', type: 'color' as const, default: '#ffffff' },
]

/* ---------------- ASCII drawer ---------------- */
// Font khối 5 hàng tự vẽ cho A-Z, 0-9 và vài dấu.
const FONT: Record<string, string[]> = {
  A: [' ███ ', '█   █', '█████', '█   █', '█   █'], B: ['████ ', '█   █', '████ ', '█   █', '████ '],
  C: [' ████', '█    ', '█    ', '█    ', ' ████'], D: ['████ ', '█   █', '█   █', '█   █', '████ '],
  E: ['█████', '█    ', '████ ', '█    ', '█████'], F: ['█████', '█    ', '████ ', '█    ', '█    '],
  G: [' ████', '█    ', '█  ██', '█   █', ' ███ '], H: ['█   █', '█   █', '█████', '█   █', '█   █'],
  I: ['█████', '  █  ', '  █  ', '  █  ', '█████'], J: ['█████', '    █', '    █', '█   █', ' ███ '],
  K: ['█   █', '█  █ ', '███  ', '█  █ ', '█   █'], L: ['█    ', '█    ', '█    ', '█    ', '█████'],
  M: ['█   █', '██ ██', '█ █ █', '█   █', '█   █'], N: ['█   █', '██  █', '█ █ █', '█  ██', '█   █'],
  O: [' ███ ', '█   █', '█   █', '█   █', ' ███ '], P: ['████ ', '█   █', '████ ', '█    ', '█    '],
  Q: [' ███ ', '█   █', '█   █', '█  █ ', ' ██ █'], R: ['████ ', '█   █', '████ ', '█  █ ', '█   █'],
  S: [' ████', '█    ', ' ███ ', '    █', '████ '], T: ['█████', '  █  ', '  █  ', '  █  ', '  █  '],
  U: ['█   █', '█   █', '█   █', '█   █', ' ███ '], V: ['█   █', '█   █', '█   █', ' █ █ ', '  █  '],
  W: ['█   █', '█   █', '█ █ █', '██ ██', '█   █'], X: ['█   █', ' █ █ ', '  █  ', ' █ █ ', '█   █'],
  Y: ['█   █', ' █ █ ', '  █  ', '  █  ', '  █  '], Z: ['█████', '   █ ', '  █  ', ' █   ', '█████'],
  '0': [' ███ ', '█  ██', '█ █ █', '██  █', ' ███ '], '1': ['  █  ', ' ██  ', '  █  ', '  █  ', '█████'],
  '2': [' ███ ', '█   █', '  ██ ', ' █   ', '█████'], '3': ['████ ', '    █', ' ███ ', '    █', '████ '],
  '4': ['   █ ', '  ██ ', ' █ █ ', '█████', '   █ '], '5': ['█████', '█    ', '████ ', '    █', '████ '],
  '6': [' ███ ', '█    ', '████ ', '█   █', ' ███ '], '7': ['█████', '    █', '   █ ', '  █  ', '  █  '],
  '8': [' ███ ', '█   █', ' ███ ', '█   █', ' ███ '], '9': [' ███ ', '█   █', ' ████', '    █', ' ███ '],
  ' ': ['     ', '     ', '     ', '     ', '     '], '-': ['     ', '     ', '█████', '     ', '     '],
  '_': ['     ', '     ', '     ', '     ', '█████'], '.': ['     ', '     ', '     ', '     ', '  █  '],
  '!': ['  █  ', '  █  ', '  █  ', '     ', '  █  '], '?': [' ███ ', '█   █', '  ██ ', '     ', '  █  '],
  '+': ['     ', '  █  ', '█████', '  █  ', '     '], '/': ['    █', '   █ ', '  █  ', ' █   ', '█    '],
}
function veAscii(chu: string, kyTu: string): string {
  const boDau = chu.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toUpperCase()
  return boDau.split('\n').map(dong => {
    const glyphs = [...dong].map(c => FONT[c] ?? FONT['?']!)
    return [0, 1, 2, 3, 4].map(r => glyphs.map(g => g[r]!.replace(/█/g, kyTu)).join(' ')).join('\n')
  }).join('\n\n')
}

/* ---------------- Benchmark builder ---------------- */
function maBenchmark(ngonNgu: string, lan: number, doan: string, khoiDong: boolean): string {
  const than = doan.trim() || '// đặt đoạn mã cần đo ở đây'
  const thut = than.split('\n').map(d => '  ' + d).join('\n')
  const thut4 = than.split('\n').map(d => '    ' + d).join('\n')
  switch (ngonNgu) {
    case 'python': return `import time\n\ndef chay():\n${thut4}\n\n${khoiDong ? 'chay()  # chạy thử một lần cho nóng máy\n' : ''}bat_dau = time.perf_counter()\nfor _ in range(${lan}):\n    chay()\nket_thuc = time.perf_counter()\ntong_ms = (ket_thuc - bat_dau) * 1000\nprint(f"Tổng: {tong_ms:.2f} ms cho ${lan} lần")\nprint(f"Trung bình: {tong_ms / ${lan}:.4f} ms/lần")`
    case 'rust': return `use std::time::Instant;\n\nfn chay() {\n${thut4}\n}\n\nfn main() {\n${khoiDong ? '    chay(); // chạy thử một lần cho nóng máy\n' : ''}    let bat_dau = Instant::now();\n    for _ in 0..${lan} {\n        chay();\n    }\n    let tong = bat_dau.elapsed();\n    println!("Tổng: {:?} cho ${lan} lần", tong);\n    println!("Trung bình: {:?}/lần", tong / ${lan});\n}`
    case 'go': return `package main\n\nimport (\n\t"fmt"\n\t"time"\n)\n\nfunc chay() {\n${than.split('\n').map(d => '\t' + d).join('\n')}\n}\n\nfunc main() {\n${khoiDong ? '\tchay() // chạy thử một lần cho nóng máy\n' : ''}\tbatDau := time.Now()\n\tfor i := 0; i < ${lan}; i++ {\n\t\tchay()\n\t}\n\ttong := time.Since(batDau)\n\tfmt.Printf("Tổng: %v cho ${lan} lần\\n", tong)\n\tfmt.Printf("Trung bình: %v/lần\\n", tong/${lan})\n}`
    case 'java': return `public class Benchmark {\n    static void chay() {\n${than.split('\n').map(d => '        ' + d).join('\n')}\n    }\n\n    public static void main(String[] args) {\n${khoiDong ? '        chay(); // chạy thử một lần cho nóng máy\n' : ''}        long batDau = System.nanoTime();\n        for (int i = 0; i < ${lan}; i++) chay();\n        double tongMs = (System.nanoTime() - batDau) / 1_000_000.0;\n        System.out.printf("Tổng: %.2f ms cho ${lan} lần%n", tongMs);\n        System.out.printf("Trung bình: %.4f ms/lần%n", tongMs / ${lan});\n    }\n}`
    case 'csharp': return `using System;\nusing System.Diagnostics;\n\nclass Benchmark {\n    static void Chay() {\n${than.split('\n').map(d => '        ' + d).join('\n')}\n    }\n\n    static void Main() {\n${khoiDong ? '        Chay(); // chạy thử một lần cho nóng máy\n' : ''}        var dongHo = Stopwatch.StartNew();\n        for (int i = 0; i < ${lan}; i++) Chay();\n        dongHo.Stop();\n        Console.WriteLine($"Tổng: {dongHo.Elapsed.TotalMilliseconds:F2} ms cho ${lan} lần");\n        Console.WriteLine($"Trung bình: {dongHo.Elapsed.TotalMilliseconds / ${lan}:F4} ms/lần");\n    }\n}`
    case 'php': return `<?php\nfunction chay() {\n${thut4}\n}\n\n${khoiDong ? "chay(); // chạy thử một lần cho nóng máy\n" : ''}$batDau = hrtime(true);\nfor ($i = 0; $i < ${lan}; $i++) chay();\n$tongMs = (hrtime(true) - $batDau) / 1e6;\nprintf("Tổng: %.2f ms cho ${lan} lần\\n", $tongMs);\nprintf("Trung bình: %.4f ms/lần\\n", $tongMs / ${lan});`
    default: return `function chay() {\n${thut}\n}\n\n${khoiDong ? 'chay() // chạy thử một lần cho nóng máy\n' : ''}const batDau = performance.now()\nfor (let i = 0; i < ${lan}; i++) chay()\nconst tongMs = performance.now() - batDau\nconsole.log(\`Tổng: \${tongMs.toFixed(2)} ms cho ${lan} lần\`)\nconsole.log(\`Trung bình: \${(tongMs / ${lan}).toFixed(4)} ms/lần\`)`
  }
}

/* ---------------- chmod ---------------- */
function tinhChmod(nhap: string, setuid: boolean, setgid: boolean, sticky: boolean): ToolResult {
  const s = nhap.trim()
  let bits: number
  if (/^[0-7]{3,4}$/.test(s)) bits = parseInt(s, 8)
  else if (/^[rwxstST-]{9}$/.test(s)) {
    bits = 0
    const trong = [0o400, 0o200, 0o100, 0o040, 0o020, 0o010, 0o004, 0o002, 0o001]
    ;[...s].forEach((c, i) => {
      if ('rwx'.includes(c)) bits |= trong[i]!
      if (c === 's' || c === 'S') { bits |= i < 3 ? 0o4000 : 0o2000; if (c === 's') bits |= trong[i]! }
      if (c === 't' || c === 'T') { bits |= 0o1000; if (c === 't') bits |= trong[i]! }
    })
  } else return loi('Nhập quyền dạng số bát phân (ví dụ 755, 4755) hoặc dạng chữ 9 ký tự (ví dụ rwxr-xr-x).')
  if (setuid) bits |= 0o4000
  if (setgid) bits |= 0o2000
  if (sticky) bits |= 0o1000
  const kyTu = (b: number, dacBiet: number, chu: string): string => {
    const r = b & 4 ? 'r' : '-', w = b & 2 ? 'w' : '-'
    let x = b & 1 ? 'x' : '-'
    if (dacBiet) x = b & 1 ? chu : chu.toUpperCase()
    return r + w + x
  }
  const chu = kyTu((bits >> 6) & 7, bits & 0o4000, 's') + kyTu((bits >> 3) & 7, bits & 0o2000, 's') + kyTu(bits & 7, bits & 0o1000, 't')
  const moTa = (b: number): string => [b & 4 ? 'đọc' : null, b & 2 ? 'ghi' : null, b & 1 ? 'thực thi' : null].filter(Boolean).join(', ') || 'không có quyền nào'
  const dacBiet: string[] = []
  if (bits & 0o4000) dacBiet.push('setuid — chạy với quyền của chủ sở hữu file')
  if (bits & 0o2000) dacBiet.push('setgid — chạy/thừa hưởng nhóm của thư mục')
  if (bits & 0o1000) dacBiet.push('sticky bit — chỉ chủ file mới xoá được (như /tmp)')
  return ok([
    `Dạng số:  ${bits.toString(8).padStart(3, '0')}`,
    `Dạng chữ: ${chu}`,
    `Lệnh mẫu: chmod ${bits.toString(8).padStart(3, '0')} <file>`,
    '',
    `Chủ sở hữu (owner): ${moTa((bits >> 6) & 7)}`,
    `Nhóm (group):       ${moTa((bits >> 3) & 7)}`,
    `Người khác (other): ${moTa(bits & 7)}`,
    ...(dacBiet.length ? ['', 'Bit đặc biệt:', ...dacBiet.map(d => '• ' + d)] : []),
    ...(bits & 0o002 ? ['', '⚠️ Người khác có quyền ghi — cân nhắc kỹ trước khi áp cho file/thư mục dùng chung.'] : []),
  ].join('\n'))
}

/* ---------------- Crontab ---------------- */
const TEN_THANG: Record<string, number> = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 }
const TEN_THU: Record<string, number> = { SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 }
function phanTichTruongCron(truong: string, min: number, max: number, ten?: Record<string, number>): Set<number> | null {
  const ketQua = new Set<number>()
  const doiSo = (x: string): number => (ten && ten[x.toUpperCase()] !== undefined ? ten[x.toUpperCase()]! : Number(x))
  for (const phan of truong.split(',')) {
    const [khoang, buocStr] = phan.split('/')
    const buoc = buocStr === undefined ? 1 : Number(buocStr)
    if (!Number.isInteger(buoc) || buoc < 1) return null
    let dau: number, cuoi: number
    if (khoang === '*') { dau = min; cuoi = max }
    else if (khoang!.includes('-')) { const [a, b] = khoang!.split('-'); dau = doiSo(a!); cuoi = doiSo(b!) }
    else { dau = doiSo(khoang!); cuoi = buocStr === undefined ? dau : max }
    if (!Number.isFinite(dau) || !Number.isFinite(cuoi) || dau < min || cuoi > max || dau > cuoi) return null
    for (let i = dau; i <= cuoi; i += buoc) ketQua.add(i)
  }
  return ketQua.size ? ketQua : null
}
function moTaTruongCron(truong: string, donVi: string, tenTiengViet?: string[]): string {
  if (truong === '*') return `mỗi ${donVi}`
  const hien = (x: string): string => {
    if (tenTiengViet && /^\d+$/.test(x)) return tenTiengViet[Number(x) % tenTiengViet.length] ?? x
    return x
  }
  return truong.split(',').map(phan => {
    const [khoang, buoc] = phan.split('/')
    let goc: string
    if (khoang === '*') goc = `mỗi ${donVi}`
    else if (khoang!.includes('-')) { const [a, b] = khoang!.split('-'); goc = `${donVi} ${hien(a!)} đến ${hien(b!)}` }
    else goc = `${donVi} ${hien(khoang!)}`
    return buoc ? `${goc}, cách ${buoc} ${donVi} một lần` : goc
  }).join('; ')
}
function tinhCrontab(bieuThuc: string, lenh: string): ToolResult {
  const phan = bieuThuc.trim().split(/\s+/)
  if (phan.length !== 5) return loi('Biểu thức cron cần đúng 5 trường: phút giờ ngày-trong-tháng tháng thứ-trong-tuần. Ví dụ: 30 2 * * 1')
  const [pPhut, pGio, pNgay, pThang, pThu] = phan as [string, string, string, string, string]
  const phut = phanTichTruongCron(pPhut, 0, 59)
  const gio = phanTichTruongCron(pGio, 0, 23)
  const ngay = phanTichTruongCron(pNgay, 1, 31)
  const thang = phanTichTruongCron(pThang, 1, 12, TEN_THANG)
  const thuRaw = phanTichTruongCron(pThu, 0, 7, TEN_THU)
  if (!phut || !gio || !ngay || !thang || !thuRaw) return loi('Có trường cron không hợp lệ. Kiểm tra khoảng giá trị: phút 0–59, giờ 0–23, ngày 1–31, tháng 1–12 (JAN–DEC), thứ 0–7 (SUN–SAT, 0 và 7 đều là Chủ nhật).')
  const thu = new Set([...thuRaw].map(x => x % 7))
  const tenThu = ['Chủ nhật', 'thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy']
  const moTa = [
    `• Phút: ${moTaTruongCron(pPhut, 'phút')}`,
    `• Giờ: ${moTaTruongCron(pGio, 'giờ')}`,
    `• Ngày trong tháng: ${pNgay === '*' ? 'mọi ngày' : moTaTruongCron(pNgay, 'ngày')}`,
    `• Tháng: ${pThang === '*' ? 'mọi tháng' : moTaTruongCron(pThang, 'tháng')}`,
    `• Thứ trong tuần: ${pThu === '*' ? 'mọi thứ' : moTaTruongCron(pThu, '', tenThu).replace(/^ /, '')}`,
  ]
  if (pNgay !== '*' && pThu !== '*') moTa.push('• Lưu ý: khi cả ngày-trong-tháng và thứ đều bị giới hạn, cron chạy khi MỘT TRONG HAI khớp (quy tắc OR của Vixie cron).')
  // Tìm 5 lần chạy kế tiếp, quét theo phút tối đa ~4 năm.
  const keTiep: Date[] = []
  const moc = new Date(); moc.setSeconds(0, 0); moc.setMinutes(moc.getMinutes() + 1)
  for (let i = 0; i < 4 * 366 * 24 * 60 && keTiep.length < 5; i++) {
    const ngayKhop = ngay.has(moc.getDate())
    const thuKhop = thu.has(moc.getDay())
    const ngayThuOk = pNgay !== '*' && pThu !== '*' ? ngayKhop || thuKhop : ngayKhop && thuKhop
    if (phut.has(moc.getMinutes()) && gio.has(moc.getHours()) && thang.has(moc.getMonth() + 1) && ngayThuOk) keTiep.push(new Date(moc))
    moc.setMinutes(moc.getMinutes() + 1)
  }
  return ok([
    `Biểu thức: ${phan.join(' ')}${lenh.trim() ? ' ' + lenh.trim() : ''}`,
    '', 'Ý nghĩa:', ...moTa, '',
    '5 lần chạy kế tiếp (theo giờ máy của bạn):',
    ...(keTiep.length ? keTiep.map((d, i) => `${i + 1}. ${gioDongHo(d)}`) : ['Không tìm thấy lần chạy nào trong 4 năm tới — kiểm tra lại biểu thức (ví dụ ngày 31 tháng 2 không bao giờ xảy ra).']),
    '', 'Dòng crontab mẫu (chạy crontab -e rồi dán):',
    `${phan.join(' ')} ${lenh.trim() || '/duong/dan/lenh-cua-ban'}`,
  ].join('\n'))
}

/* ---------------- Docker run -> compose ---------------- */
function tachTokenDocker(s: string): string[] {
  const token: string[] = []
  let hienTai = '', nhay: string | null = null, co = false
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!
    if (nhay) {
      if (c === nhay) nhay = null
      else if (c === '\\' && nhay === '"' && i + 1 < s.length) hienTai += s[++i]
      else hienTai += c
    } else if (c === '"' || c === "'") { nhay = c; co = true }
    else if (c === '\\' && i + 1 < s.length) { hienTai += s[++i]; co = true }
    else if (/\s/.test(c)) { if (co || hienTai) { token.push(hienTai); hienTai = ''; co = false } }
    else { hienTai += c; co = true }
  }
  if (co || hienTai) token.push(hienTai)
  return token
}
const yamlChu = (s: string): string => (/^[A-Za-z0-9_.\/:@%+=,-]+$/.test(s) ? s : `'${s.replace(/'/g, "''")}'`)
function dockerSangCompose(nhap: string, tenDichVuNhap: string): ToolResult {
  let token = tachTokenDocker(nhap.trim().replace(/\\\n/g, ' '))
  if (token[0] === 'docker') token = token.slice(1)
  if (token[0] === 'run' || token[0] === 'create') token = token.slice(1)
  if (!token.length) return loi('Dán lệnh docker run vào ô nhập, ví dụ: docker run -d --name web -p 8080:80 nginx:alpine')
  const danhSach: Record<string, string[]> = { ports: [], environment: [], volumes: [], labels: [], extra_hosts: [], dns: [], env_file: [], networks: [] }
  const don: Record<string, string> = {}
  const canhBao: string[] = []
  let image = '', lenh: string[] = []
  const coGiaTri: Record<string, (v: string) => void> = {
    '--name': v => { don.container_name = v }, '-p': v => danhSach.ports!.push(v), '--publish': v => danhSach.ports!.push(v),
    '-e': v => danhSach.environment!.push(v), '--env': v => danhSach.environment!.push(v),
    '-v': v => danhSach.volumes!.push(v), '--volume': v => danhSach.volumes!.push(v),
    '--restart': v => { don.restart = v }, '--network': v => danhSach.networks!.push(v), '--net': v => danhSach.networks!.push(v),
    '--hostname': v => { don.hostname = v }, '-h': v => { don.hostname = v },
    '--user': v => { don.user = v }, '-u': v => { don.user = v },
    '--workdir': v => { don.working_dir = v }, '-w': v => { don.working_dir = v },
    '--entrypoint': v => { don.entrypoint = v }, '--env-file': v => danhSach.env_file!.push(v),
    '-l': v => danhSach.labels!.push(v), '--label': v => danhSach.labels!.push(v),
    '--add-host': v => danhSach.extra_hosts!.push(v), '--dns': v => danhSach.dns!.push(v),
    '--memory': v => { don.mem_limit = v }, '-m': v => { don.mem_limit = v },
    '--cpus': v => { don.cpus = v }, '--platform': v => { don.platform = v },
    '--pull': v => { don.pull_policy = v }, '--stop-timeout': v => { don.stop_grace_period = v + 's' },
  }
  const coDon: Record<string, () => void> = {
    '-d': () => {}, '--detach': () => {}, '-i': () => {}, '-t': () => {}, '-it': () => {}, '-ti': () => {},
    '--interactive': () => {}, '--tty': () => {}, '--privileged': () => { don.privileged = 'true' },
    '--read-only': () => { don.read_only = 'true' },
    '--rm': () => canhBao.push('--rm không có tương đương trong compose (container tự xoá khi dừng) — đã bỏ qua.'),
  }
  for (let i = 0; i < token.length; i++) {
    const t = token[i]!
    if (image) { lenh.push(t); continue }
    if (!t.startsWith('-')) { image = t; continue }
    const bang = t.indexOf('=')
    const tenCo = bang > 0 ? t.slice(0, bang) : t
    const giaTriKem = bang > 0 ? t.slice(bang + 1) : undefined
    if (coGiaTri[tenCo]) {
      const v = giaTriKem ?? token[++i]
      if (v === undefined) return loi(`Cờ ${tenCo} thiếu giá trị.`)
      coGiaTri[tenCo]!(v)
    } else if (coDon[tenCo]) coDon[tenCo]!()
    else if (/^-[a-z]+$/.test(t) && [...t.slice(1)].every(c => 'dit'.includes(c))) { /* gộp -dit */ }
    else {
      canhBao.push(`Chưa hỗ trợ cờ ${tenCo} — đã bỏ qua, hãy bổ sung tay nếu cần.`)
      if (giaTriKem === undefined && token[i + 1] && !token[i + 1]!.startsWith('-')) i++ // đoán là giá trị của cờ lạ
    }
  }
  if (!image) return loi('Không tìm thấy tên image trong lệnh. Kiểm tra lại lệnh docker run.')
  const tenDichVu = (tenDichVuNhap.trim() || don.container_name || image.split('/').pop()!.split(':')[0]!).replace(/[^a-zA-Z0-9_-]/g, '-')
  const dong: string[] = ['services:', `  ${tenDichVu}:`, `    image: ${yamlChu(image)}`]
  for (const khoa of ['container_name', 'hostname', 'user', 'working_dir', 'entrypoint', 'platform', 'pull_policy', 'restart', 'mem_limit', 'cpus', 'stop_grace_period', 'privileged', 'read_only']) {
    if (don[khoa]) dong.push(`    ${khoa}: ${khoa === 'privileged' || khoa === 'read_only' ? don[khoa] : yamlChu(don[khoa]!)}`)
  }
  for (const khoa of ['ports', 'environment', 'volumes', 'env_file', 'labels', 'extra_hosts', 'dns', 'networks']) {
    if (danhSach[khoa]!.length) { dong.push(`    ${khoa}:`); danhSach[khoa]!.forEach(v => dong.push(`      - ${yamlChu(v)}`)) }
  }
  if (lenh.length) dong.push(`    command: ${yamlChu(lenh.join(' '))}`)
  return ok([
    '# docker-compose.yml (sinh tự động — rà soát lại trước khi dùng)',
    ...dong,
    ...(canhBao.length ? ['', '# Lưu ý:', ...canhBao.map(c => '# - ' + c)] : []),
    '',
    '# Chạy: docker compose up -d',
  ].join('\n'))
}

/* ---------------- Emoji ---------------- */
const EMOJI: [string, string, string][] = [
  // [ký tự, tên tiếng Việt, nhóm]
  ['😀', 'mặt cười toe toét', 'Mặt cười'], ['😁', 'cười hở răng', 'Mặt cười'], ['😂', 'cười ra nước mắt', 'Mặt cười'],
  ['🤣', 'cười lăn lộn', 'Mặt cười'], ['😊', 'cười mỉm má hồng', 'Mặt cười'], ['😍', 'mắt trái tim', 'Mặt cười'],
  ['😘', 'hôn gió', 'Mặt cười'], ['😎', 'đeo kính râm ngầu', 'Mặt cười'], ['🤔', 'đang suy nghĩ', 'Mặt cười'],
  ['😐', 'mặt tỉnh bơ', 'Mặt cười'], ['😑', 'không cảm xúc', 'Mặt cười'], ['🙄', 'liếc mắt ngán ngẩm', 'Mặt cười'],
  ['😴', 'buồn ngủ', 'Mặt cười'], ['🥱', 'ngáp', 'Mặt cười'], ['😷', 'đeo khẩu trang', 'Mặt cười'],
  ['🤒', 'ốm sốt', 'Mặt cười'], ['🥳', 'mặt tiệc tùng', 'Mặt cười'], ['😭', 'khóc nức nở', 'Mặt cười'],
  ['😱', 'hét sợ hãi', 'Mặt cười'], ['😡', 'giận đỏ mặt', 'Mặt cười'], ['🤯', 'nổ não', 'Mặt cười'],
  ['🥺', 'mắt long lanh xin xỏ', 'Mặt cười'], ['😅', 'cười gượng đổ mồ hôi', 'Mặt cười'], ['🙃', 'mặt ngược', 'Mặt cười'],
  ['👍', 'ngón tay cái tốt', 'Cử chỉ'], ['👎', 'ngón tay cái xuống', 'Cử chỉ'], ['👏', 'vỗ tay', 'Cử chỉ'],
  ['🙏', 'chắp tay cảm ơn', 'Cử chỉ'], ['💪', 'cơ bắp khoẻ', 'Cử chỉ'], ['👋', 'vẫy tay chào', 'Cử chỉ'],
  ['✌️', 'chữ V chiến thắng', 'Cử chỉ'], ['🤞', 'ngón tay bắt chéo cầu may', 'Cử chỉ'], ['👌', 'OK hoàn hảo', 'Cử chỉ'],
  ['🤝', 'bắt tay', 'Cử chỉ'], ['🫶', 'tay hình trái tim', 'Cử chỉ'], ['👀', 'đôi mắt nhìn', 'Cử chỉ'],
  ['❤️', 'trái tim đỏ', 'Trái tim'], ['🧡', 'trái tim cam', 'Trái tim'], ['💛', 'trái tim vàng', 'Trái tim'],
  ['💚', 'trái tim xanh lá', 'Trái tim'], ['💙', 'trái tim xanh dương', 'Trái tim'], ['💜', 'trái tim tím', 'Trái tim'],
  ['🖤', 'trái tim đen', 'Trái tim'], ['💔', 'trái tim tan vỡ', 'Trái tim'], ['💯', 'một trăm điểm', 'Trái tim'],
  ['🔥', 'lửa cháy hot', 'Biểu tượng'], ['⭐', 'ngôi sao', 'Biểu tượng'], ['✨', 'lấp lánh', 'Biểu tượng'],
  ['🎉', 'pháo giấy chúc mừng', 'Biểu tượng'], ['🎁', 'hộp quà', 'Biểu tượng'], ['🏆', 'cúp vô địch', 'Biểu tượng'],
  ['✅', 'dấu tích xanh', 'Biểu tượng'], ['❌', 'dấu X đỏ', 'Biểu tượng'], ['⚠️', 'cảnh báo', 'Biểu tượng'],
  ['❓', 'dấu hỏi', 'Biểu tượng'], ['❗', 'dấu chấm than', 'Biểu tượng'], ['💡', 'ý tưởng bóng đèn', 'Biểu tượng'],
  ['📌', 'ghim', 'Biểu tượng'], ['🔔', 'chuông thông báo', 'Biểu tượng'], ['🔒', 'khoá', 'Biểu tượng'],
  ['🔑', 'chìa khoá', 'Biểu tượng'], ['⚙️', 'bánh răng cài đặt', 'Biểu tượng'], ['🛠️', 'dụng cụ sửa chữa', 'Biểu tượng'],
  ['🐶', 'chó', 'Động vật'], ['🐱', 'mèo', 'Động vật'], ['🐭', 'chuột', 'Động vật'], ['🐰', 'thỏ', 'Động vật'],
  ['🦊', 'cáo', 'Động vật'], ['🐻', 'gấu', 'Động vật'], ['🐼', 'gấu trúc', 'Động vật'], ['🐯', 'hổ', 'Động vật'],
  ['🦁', 'sư tử', 'Động vật'], ['🐸', 'ếch', 'Động vật'], ['🐵', 'khỉ', 'Động vật'], ['🐔', 'gà', 'Động vật'],
  ['🦆', 'vịt', 'Động vật'], ['🐟', 'cá', 'Động vật'], ['🦋', 'bướm', 'Động vật'], ['🐝', 'ong', 'Động vật'],
  ['🍎', 'táo đỏ', 'Ăn uống'], ['🍌', 'chuối', 'Ăn uống'], ['🍇', 'nho', 'Ăn uống'], ['🍓', 'dâu tây', 'Ăn uống'],
  ['🍉', 'dưa hấu', 'Ăn uống'], ['🍕', 'pizza', 'Ăn uống'], ['🍔', 'hamburger', 'Ăn uống'], ['🍜', 'mì phở tô', 'Ăn uống'],
  ['🍚', 'cơm', 'Ăn uống'], ['☕', 'cà phê', 'Ăn uống'], ['🍺', 'bia', 'Ăn uống'], ['🧋', 'trà sữa trân châu', 'Ăn uống'],
  ['🚗', 'ô tô', 'Di chuyển'], ['🛵', 'xe máy', 'Di chuyển'], ['🚲', 'xe đạp', 'Di chuyển'], ['✈️', 'máy bay', 'Di chuyển'],
  ['🚀', 'tên lửa', 'Di chuyển'], ['🚢', 'tàu thuỷ', 'Di chuyển'], ['🚆', 'tàu hoả', 'Di chuyển'], ['🏠', 'nhà', 'Di chuyển'],
  ['💻', 'máy tính xách tay', 'Công nghệ'], ['📱', 'điện thoại', 'Công nghệ'], ['⌨️', 'bàn phím', 'Công nghệ'],
  ['🖥️', 'máy tính để bàn', 'Công nghệ'], ['📷', 'máy ảnh', 'Công nghệ'], ['🎧', 'tai nghe', 'Công nghệ'],
  ['📚', 'sách', 'Công nghệ'], ['✏️', 'bút chì', 'Công nghệ'], ['📝', 'ghi chú', 'Công nghệ'], ['📊', 'biểu đồ cột', 'Công nghệ'],
  ['🌞', 'mặt trời', 'Thiên nhiên'], ['🌙', 'mặt trăng', 'Thiên nhiên'], ['☁️', 'mây', 'Thiên nhiên'],
  ['🌧️', 'mưa', 'Thiên nhiên'], ['⛈️', 'giông bão', 'Thiên nhiên'], ['❄️', 'bông tuyết', 'Thiên nhiên'],
  ['🌸', 'hoa anh đào', 'Thiên nhiên'], ['🌻', 'hoa hướng dương', 'Thiên nhiên'], ['🌳', 'cây xanh', 'Thiên nhiên'],
  ['🌊', 'sóng biển', 'Thiên nhiên'], ['⚽', 'bóng đá', 'Thể thao'], ['🏀', 'bóng rổ', 'Thể thao'],
  ['🎮', 'tay cầm chơi game', 'Thể thao'], ['🎵', 'nốt nhạc', 'Thể thao'], ['🎬', 'phim ảnh', 'Thể thao'],
  ['💰', 'túi tiền', 'Tiền bạc'], ['💵', 'tiền đô', 'Tiền bạc'], ['💳', 'thẻ ngân hàng', 'Tiền bạc'],
  ['📈', 'biểu đồ tăng', 'Tiền bạc'], ['📉', 'biểu đồ giảm', 'Tiền bạc'],
]

/* ---------------- HTTP status ---------------- */
const HTTP_STATUS: [number, string, string][] = [
  [100, 'Continue', 'Máy chủ đã nhận phần đầu yêu cầu, client cứ gửi tiếp thân yêu cầu.'],
  [101, 'Switching Protocols', 'Chuyển giao thức theo yêu cầu (ví dụ nâng cấp lên WebSocket).'],
  [102, 'Processing', 'Máy chủ đang xử lý, chưa có phản hồi cuối.'],
  [103, 'Early Hints', 'Gửi trước gợi ý tài nguyên (preload) trong lúc chờ phản hồi chính.'],
  [200, 'OK', 'Yêu cầu thành công.'],
  [201, 'Created', 'Đã tạo tài nguyên mới thành công.'],
  [202, 'Accepted', 'Đã nhận yêu cầu để xử lý sau (bất đồng bộ).'],
  [203, 'Non-Authoritative Information', 'Thông tin từ bản sao trung gian, không phải gốc.'],
  [204, 'No Content', 'Thành công nhưng không có nội dung trả về.'],
  [205, 'Reset Content', 'Thành công, client nên đặt lại biểu mẫu/giao diện.'],
  [206, 'Partial Content', 'Trả một phần tài nguyên theo header Range.'],
  [207, 'Multi-Status', 'Nhiều trạng thái con (WebDAV).'],
  [208, 'Already Reported', 'Thành viên đã được báo cáo trước đó (WebDAV).'],
  [226, 'IM Used', 'Phản hồi là kết quả của thao tác instance-manipulation.'],
  [300, 'Multiple Choices', 'Có nhiều lựa chọn cho tài nguyên.'],
  [301, 'Moved Permanently', 'Tài nguyên đã chuyển vĩnh viễn sang URL mới.'],
  [302, 'Found', 'Chuyển hướng tạm thời sang URL khác.'],
  [303, 'See Other', 'Xem tài nguyên ở URL khác bằng GET.'],
  [304, 'Not Modified', 'Bản đệm còn dùng được, không cần tải lại.'],
  [307, 'Temporary Redirect', 'Chuyển hướng tạm, giữ nguyên phương thức và thân yêu cầu.'],
  [308, 'Permanent Redirect', 'Chuyển hướng vĩnh viễn, giữ nguyên phương thức và thân yêu cầu.'],
  [400, 'Bad Request', 'Yêu cầu sai cú pháp hoặc dữ liệu không hợp lệ.'],
  [401, 'Unauthorized', 'Chưa xác thực hoặc thông tin xác thực không đúng.'],
  [402, 'Payment Required', 'Cần thanh toán (dành cho tương lai, ít dùng).'],
  [403, 'Forbidden', 'Máy chủ hiểu yêu cầu nhưng từ chối cấp quyền.'],
  [404, 'Not Found', 'Không tìm thấy tài nguyên.'],
  [405, 'Method Not Allowed', 'Phương thức HTTP không được phép với tài nguyên này.'],
  [406, 'Not Acceptable', 'Không có định dạng nào khớp header Accept.'],
  [407, 'Proxy Authentication Required', 'Cần xác thực với proxy trước.'],
  [408, 'Request Timeout', 'Máy chủ chờ yêu cầu quá lâu nên huỷ.'],
  [409, 'Conflict', 'Xung đột trạng thái hiện tại của tài nguyên.'],
  [410, 'Gone', 'Tài nguyên đã bị xoá vĩnh viễn.'],
  [411, 'Length Required', 'Thiếu header Content-Length.'],
  [412, 'Precondition Failed', 'Điều kiện tiên quyết (If-Match…) không thoả.'],
  [413, 'Payload Too Large', 'Thân yêu cầu quá lớn.'],
  [414, 'URI Too Long', 'URL quá dài.'],
  [415, 'Unsupported Media Type', 'Định dạng nội dung không được hỗ trợ.'],
  [416, 'Range Not Satisfiable', 'Khoảng Range yêu cầu nằm ngoài tài nguyên.'],
  [417, 'Expectation Failed', 'Máy chủ không đáp ứng header Expect.'],
  [418, "I'm a teapot", 'Mã đùa ngày Cá tháng Tư: "tôi là ấm trà".'],
  [421, 'Misdirected Request', 'Yêu cầu gửi nhầm máy chủ không xử lý được.'],
  [422, 'Unprocessable Content', 'Dữ liệu đúng cú pháp nhưng sai ngữ nghĩa (lỗi kiểm tra hợp lệ).'],
  [423, 'Locked', 'Tài nguyên đang bị khoá (WebDAV).'],
  [424, 'Failed Dependency', 'Thao tác phụ thuộc bị thất bại (WebDAV).'],
  [425, 'Too Early', 'Máy chủ không muốn xử lý yêu cầu có thể bị phát lại.'],
  [426, 'Upgrade Required', 'Cần nâng cấp giao thức.'],
  [428, 'Precondition Required', 'Máy chủ yêu cầu gửi điều kiện tiên quyết.'],
  [429, 'Too Many Requests', 'Gửi quá nhiều yêu cầu trong thời gian ngắn (giới hạn tần suất).'],
  [431, 'Request Header Fields Too Large', 'Header yêu cầu quá lớn.'],
  [451, 'Unavailable For Legal Reasons', 'Nội dung bị chặn vì lý do pháp lý.'],
  [500, 'Internal Server Error', 'Lỗi nội bộ máy chủ không xác định.'],
  [501, 'Not Implemented', 'Máy chủ chưa cài đặt tính năng được yêu cầu.'],
  [502, 'Bad Gateway', 'Cổng trung gian nhận phản hồi không hợp lệ từ máy chủ gốc.'],
  [503, 'Service Unavailable', 'Dịch vụ tạm thời không khả dụng (quá tải/bảo trì).'],
  [504, 'Gateway Timeout', 'Cổng trung gian chờ máy chủ gốc quá lâu.'],
  [505, 'HTTP Version Not Supported', 'Phiên bản HTTP không được hỗ trợ.'],
  [507, 'Insufficient Storage', 'Máy chủ hết dung lượng lưu trữ (WebDAV).'],
  [511, 'Network Authentication Required', 'Cần đăng nhập mạng (captive portal Wi-Fi).'],
]

/* ---------------- IBAN ---------------- */
const DO_DAI_IBAN: Record<string, number> = {
  AL: 28, AD: 24, AT: 20, AZ: 28, BH: 22, BY: 28, BE: 16, BA: 20, BR: 29, BG: 22, CR: 22,
  HR: 21, CY: 28, CZ: 24, DK: 18, DO: 28, EG: 29, SV: 28, EE: 20, FO: 18, FI: 18, FR: 27,
  GE: 22, DE: 22, GI: 23, GR: 27, GL: 18, GT: 28, HU: 28, IS: 26, IQ: 23, IE: 22, IL: 23,
  IT: 27, JO: 30, KZ: 20, XK: 20, KW: 30, LV: 21, LB: 28, LI: 21, LT: 20, LU: 20, MT: 31,
  MR: 27, MU: 30, MC: 27, MD: 24, ME: 22, NL: 18, MK: 19, NO: 15, PK: 24, PS: 29, PL: 28,
  PT: 25, QA: 29, RO: 24, LC: 32, SM: 27, ST: 25, SA: 24, RS: 22, SC: 31, SK: 24, SI: 19,
  ES: 24, SE: 24, CH: 21, TL: 23, TN: 24, TR: 26, UA: 29, AE: 23, GB: 22, VA: 22, VG: 24,
}
function mod97Iban(chuoi: string): number {
  let du = 0
  for (const c of chuoi) {
    const soHoa = /[0-9]/.test(c) ? c : String(c.charCodeAt(0) - 55)
    for (const d of soHoa) du = (du * 10 + Number(d)) % 97
  }
  return du
}
function tinhIban(nhap: string): ToolResult {
  const sach = nhap.replace(/[\s-]/g, '').toUpperCase()
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(sach)) return loi('IBAN phải bắt đầu bằng 2 chữ cái mã quốc gia + 2 chữ số kiểm tra, tiếp theo là chữ/số. Ví dụ: GB29 NWBK 6016 1331 9268 19')
  const quocGia = sach.slice(0, 2), soKiemTra = sach.slice(2, 4), bban = sach.slice(4)
  const doDaiChuan = DO_DAI_IBAN[quocGia]
  const dungMod = mod97Iban(bban + quocGia + soKiemTra) === 1
  const soDung = String(98 - mod97Iban(bban + quocGia + '00')).padStart(2, '0')
  const dinhDang = sach.replace(/(.{4})/g, '$1 ').trim()
  const dong = [
    dungMod && (doDaiChuan === undefined || sach.length === doDaiChuan) ? '✅ IBAN hợp lệ (qua kiểm tra mod-97).' : '❌ IBAN KHÔNG hợp lệ.',
    '',
    `Định dạng in giấy: ${dinhDang}`,
    `Mã quốc gia: ${quocGia}`,
    `Số kiểm tra: ${soKiemTra}${dungMod ? '' : ` (số đúng phải là ${soDung})`}`,
    `Phần BBAN (ngân hàng + tài khoản): ${bban}`,
    `Độ dài: ${sach.length} ký tự${doDaiChuan ? ` (chuẩn của ${quocGia} là ${doDaiChuan}${sach.length === doDaiChuan ? ' ✓' : ' ✗'})` : ' (quốc gia này không có trong bảng độ dài rút gọn của công cụ)'}`,
    '',
    'Lưu ý: mod-97 chỉ phát hiện lỗi gõ sai, không chứng minh tài khoản tồn tại hay thuộc về ai. Việt Nam không dùng IBAN cho tài khoản nội địa.',
  ]
  return ok(dong.join('\n'))
}

/* ---------------- IPv4 ---------------- */
function docIpv4(s: string): number | null {
  const phan = s.trim().split('.')
  if (phan.length !== 4) return null
  let n = 0
  for (const p of phan) {
    if (!/^\d{1,3}$/.test(p)) return null
    const v = Number(p)
    if (v > 255) return null
    n = n * 256 + v
  }
  return n >>> 0
}
const ipv4Chu = (n: number): string => [24, 16, 8, 0].map(d => String((n >>> d) & 255)).join('.')
function loaiIpv4(n: number): string {
  const a = n >>> 24, b = (n >>> 16) & 255
  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return 'Địa chỉ riêng (private, RFC 1918)'
  if (a === 127) return 'Loopback (máy của chính bạn)'
  if (a === 169 && b === 254) return 'Link-local (tự cấp khi không có DHCP)'
  if (a >= 224 && a <= 239) return 'Multicast'
  if (a === 0) return 'Mạng này (0.0.0.0/8)'
  if (n === 0xffffffff) return 'Broadcast giới hạn'
  if (a >= 240) return 'Dành riêng (reserved)'
  if (a === 100 && b >= 64 && b <= 127) return 'Không gian chia sẻ CGNAT (100.64.0.0/10)'
  if (a === 192 && b === 0) return 'Dành riêng / tài liệu (TEST-NET)'
  return 'Địa chỉ công cộng (public)'
}
function tinhSubnet(nhap: string, matNaNhap: string): ToolResult {
  let ipChu = nhap.trim(), tienTo: number | null = null
  const gach = ipChu.indexOf('/')
  if (gach >= 0) { tienTo = Number(ipChu.slice(gach + 1)); ipChu = ipChu.slice(0, gach) }
  const ip = docIpv4(ipChu)
  if (ip === null) return loi('Nhập địa chỉ IPv4 dạng 192.168.1.10, kèm tiền tố /24 hoặc nhập mặt nạ ở ô bên dưới.')
  if (tienTo === null && matNaNhap.trim()) {
    const mask = docIpv4(matNaNhap.trim())
    if (mask === null) return loi('Mặt nạ mạng không hợp lệ, ví dụ 255.255.255.0')
    tienTo = [...Array(32)].filter((_, i) => mask & (1 << (31 - i))).length
    if (mask !== (tienTo === 0 ? 0 : (0xffffffff << (32 - tienTo)) >>> 0)) return loi('Mặt nạ phải gồm các bit 1 liên tục rồi đến bit 0, ví dụ 255.255.255.0')
  }
  if (tienTo === null || !Number.isInteger(tienTo) || tienTo < 0 || tienTo > 32) return loi('Tiền tố CIDR phải là số nguyên 0–32, ví dụ 192.168.1.10/24')
  const mask = tienTo === 0 ? 0 : (0xffffffff << (32 - tienTo)) >>> 0
  const mang = (ip & mask) >>> 0
  const quangBa = (mang | (~mask >>> 0)) >>> 0
  const tong = 2 ** (32 - tienTo)
  const dungDuoc = tienTo >= 31 ? tong : tong - 2
  const dau = tienTo >= 31 ? mang : (mang + 1) >>> 0
  const cuoi = tienTo >= 31 ? quangBa : (quangBa - 1) >>> 0
  const nhiPhan = (n: number): string => [24, 16, 8, 0].map(d => ((n >>> d) & 255).toString(2).padStart(8, '0')).join('.')
  return ok([
    `Địa chỉ IP:        ${ipv4Chu(ip)}  (${loaiIpv4(ip)})`,
    `Ký hiệu CIDR:      ${ipv4Chu(mang)}/${tienTo}`,
    `Địa chỉ mạng:      ${ipv4Chu(mang)}`,
    `Địa chỉ quảng bá:  ${ipv4Chu(quangBa)}`,
    `Mặt nạ mạng:       ${ipv4Chu(mask)}`,
    `Mặt nạ wildcard:   ${ipv4Chu(~mask >>> 0)}`,
    `Dải dùng được:     ${ipv4Chu(dau)} → ${ipv4Chu(cuoi)}`,
    `Tổng địa chỉ:      ${fmt(tong, 0)}`,
    `Địa chỉ dùng được: ${fmt(dungDuoc, 0)}${tienTo === 31 ? ' (liên kết điểm-điểm /31, RFC 3021)' : tienTo === 32 ? ' (một máy duy nhất /32)' : ''}`,
    '',
    `IP nhị phân:   ${nhiPhan(ip)}`,
    `Mạng nhị phân: ${nhiPhan(mang)}`,
    `Mặt nạ nhị phân: ${nhiPhan(mask)}`,
  ].join('\n'))
}

/* ---------------- MAC ---------------- */
const OUI: Record<string, string> = {
  '00000C': 'Cisco Systems', '001B21': 'Intel', '001500': 'Intel', '3C970E': 'Intel', 'A08869': 'Intel',
  '001422': 'Dell', '001AA0': 'Dell', 'F8B156': 'Dell', '3CD92B': 'HP', '001E0B': 'HP', '9C8E99': 'HP',
  '001CB3': 'Apple', '00254B': 'Apple', '3C0754': 'Apple', 'A483E7': 'Apple', 'F01898': 'Apple', '000393': 'Apple',
  '001247': 'Samsung', '8C7712': 'Samsung', 'E8508B': 'Samsung', '5C3C27': 'Samsung',
  '3C5AB4': 'Google', 'F4F5D8': 'Google', '546009': 'Google', '44650D': 'Amazon', 'FCA667': 'Amazon',
  '00155D': 'Microsoft (Hyper-V)', '7C1E52': 'Microsoft', '281878': 'Microsoft',
  '005056': 'VMware', '000C29': 'VMware', '080027': 'Oracle VirtualBox', '001C42': 'Parallels',
  'B827EB': 'Raspberry Pi Foundation', 'DCA632': 'Raspberry Pi Foundation', 'E45F01': 'Raspberry Pi Foundation',
  '640980': 'Xiaomi', '28E31F': 'Xiaomi', '34CE00': 'Xiaomi', '7811DC': 'Xiaomi',
  '001882': 'Huawei', '48DB50': 'Huawei', '70723C': 'Huawei', '00E0FC': 'Huawei',
  '50C7BF': 'TP-Link', '14CC20': 'TP-Link', 'C025E9': 'TP-Link', '98DAC4': 'TP-Link',
  '001D60': 'ASUS', '1C872C': 'ASUS', '04D9F5': 'ASUS', '00146C': 'Netgear', '204E7F': 'Netgear',
  '00156D': 'Ubiquiti', '24A43C': 'Ubiquiti', '788A20': 'Ubiquiti', 'FCECDA': 'Ubiquiti',
  '000C42': 'MikroTik', '4C5E0C': 'MikroTik', '64D154': 'MikroTik',
  '240AC4': 'Espressif (ESP32/ESP8266)', '30AEA4': 'Espressif (ESP32/ESP8266)', '84CCA8': 'Espressif (ESP32/ESP8266)', 'A4CF12': 'Espressif (ESP32/ESP8266)',
  '00E04C': 'Realtek', '001018': 'Broadcom', '00037F': 'Atheros/Qualcomm', '001C62': 'LG Electronics',
  '10683F': 'LG Electronics', '0013A9': 'Sony', '544249': 'Sony', '0009BF': 'Nintendo', '7CBB8A': 'Nintendo',
  '542275': 'Lenovo', '54EE75': 'Lenovo', '001D72': 'Acer', '000D3A': 'Microsoft (Xbox)',
  '001A11': 'Google', '001F3B': 'Intel', '0021CC': 'Lenovo', '00226B': 'Cisco-Linksys',
  '002401': 'D-Link', '1CBDB9': 'D-Link', '28107B': 'D-Link', 'C83A35': 'Tenda', 'D832E3': 'Tenda',
}
function chuanHoaMac(s: string): string | null {
  const sach = s.replace(/[^0-9a-fA-F]/g, '').toUpperCase()
  return sach.length === 12 ? sach : null
}
const macDinhDang = (hex12: string, kieu: string): string => {
  const cap = hex12.match(/.{2}/g)!
  if (kieu === 'hyphen') return cap.join('-')
  if (kieu === 'dot') return hex12.match(/.{4}/g)!.join('.')
  if (kieu === 'none') return hex12
  return cap.join(':')
}

/* ---------------- Máy tính biểu thức (parser an toàn, không eval) ---------------- */
function tinhBieuThuc(bieuThuc: string, x: number, doGoc: boolean): number {
  const ham: Record<string, (...a: number[]) => number> = {
    sin: a => Math.sin(doGoc ? a * Math.PI / 180 : a), cos: a => Math.cos(doGoc ? a * Math.PI / 180 : a),
    tan: a => Math.tan(doGoc ? a * Math.PI / 180 : a),
    asin: a => (doGoc ? Math.asin(a) * 180 / Math.PI : Math.asin(a)),
    acos: a => (doGoc ? Math.acos(a) * 180 / Math.PI : Math.acos(a)),
    atan: a => (doGoc ? Math.atan(a) * 180 / Math.PI : Math.atan(a)),
    sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, exp: Math.exp,
    ln: Math.log, log: Math.log10, log2: Math.log2,
    floor: Math.floor, ceil: Math.ceil, round: Math.round,
    min: (...a) => Math.min(...a), max: (...a) => Math.max(...a),
    pow: (a, b) => a ** b, hypot: (...a) => Math.hypot(...a),
  }
  const hang: Record<string, number> = { pi: Math.PI, e: Math.E, tau: Math.PI * 2, x }
  const s = bieuThuc.replace(/,/g, '.').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-')
  let viTri = 0
  const boQua = (): void => { while (s[viTri] === ' ') viTri++ }
  const loiCuPhap = (msg: string): Error => new Error(`${msg} (tại vị trí ${viTri + 1})`)
  function bieuThucCongTru(): number {
    let v = bieuThucNhanChia()
    for (;;) { boQua(); if (s[viTri] === '+') { viTri++; v += bieuThucNhanChia() } else if (s[viTri] === '-') { viTri++; v -= bieuThucNhanChia() } else return v }
  }
  function bieuThucNhanChia(): number {
    let v = bieuThucLuyThua()
    for (;;) {
      boQua()
      if (s[viTri] === '*') { viTri++; v *= bieuThucLuyThua() }
      else if (s[viTri] === '/') { viTri++; v /= bieuThucLuyThua() }
      else if (s[viTri] === '%') { viTri++; v %= bieuThucLuyThua() }
      else return v
    }
  }
  function bieuThucLuyThua(): number {
    const coSo = bieuThucDon()
    boQua()
    if (s[viTri] === '^') { viTri++; return coSo ** bieuThucLuyThua() } // kết hợp phải
    return coSo
  }
  function giaiThua(n: number): number {
    if (!Number.isInteger(n) || n < 0 || n > 170) throw loiCuPhap('Giai thừa chỉ tính cho số nguyên 0–170')
    let k = 1; for (let i = 2; i <= n; i++) k *= i; return k
  }
  function bieuThucDon(): number {
    boQua()
    if (s[viTri] === '-') { viTri++; return -bieuThucDon() }
    if (s[viTri] === '+') { viTri++; return bieuThucDon() }
    let v = bieuThucNguyenTu()
    for (;;) { boQua(); if (s[viTri] === '!') { viTri++; v = giaiThua(v) } else return v }
  }
  function bieuThucNguyenTu(): number {
    boQua()
    const c = s[viTri]
    if (c === '(') {
      viTri++; const v = bieuThucCongTru(); boQua()
      if (s[viTri] !== ')') throw loiCuPhap('Thiếu dấu đóng ngoặc )')
      viTri++; return v
    }
    const soKhop = /^[0-9]*\.?[0-9]+([eE][+-]?[0-9]+)?/.exec(s.slice(viTri))
    if (soKhop) { viTri += soKhop[0].length; return Number(soKhop[0]) }
    const tenKhop = /^[a-zA-Z][a-zA-Z0-9]*/.exec(s.slice(viTri))
    if (tenKhop) {
      const ten = tenKhop[0].toLowerCase(); viTri += tenKhop[0].length; boQua()
      if (s[viTri] === '(') {
        if (!ham[ten]) throw loiCuPhap(`Không biết hàm "${ten}"`)
        viTri++
        const doiSo: number[] = []
        boQua()
        if (s[viTri] !== ')') { doiSo.push(bieuThucCongTru()); while (s[viTri] === ';') { viTri++; doiSo.push(bieuThucCongTru()) } }
        boQua()
        if (s[viTri] !== ')') throw loiCuPhap('Thiếu dấu đóng ngoặc ) của hàm')
        viTri++
        return ham[ten]!(...doiSo)
      }
      if (ten in hang) return hang[ten]!
      throw loiCuPhap(`Không biết tên "${ten}" (hằng số có pi, e, tau, x)`)
    }
    throw loiCuPhap(c ? `Ký tự không hợp lệ "${c}"` : 'Biểu thức kết thúc bất ngờ')
  }
  const ketQua = bieuThucCongTru()
  boQua()
  if (viTri < s.length) throw loiCuPhap(`Thừa ký tự "${s[viTri]}"`)
  return ketQua
}

/* ---------------- Sổ tay Git / Regex (nội dung tự soạn) ---------------- */
const GIT_MEMO: Record<string, string> = {
  'co-ban': `GIT — LỆNH CƠ BẢN
git init                      Khởi tạo kho chứa trong thư mục hiện tại
git clone <url>               Sao chép kho chứa từ xa về máy
git status                    Xem trạng thái file (đã sửa, chưa theo dõi…)
git add <file>                Đưa file vào vùng chờ (staging)
git add .                     Đưa mọi thay đổi vào vùng chờ
git commit -m "nội dung"      Ghi lại một mốc (commit) kèm thông điệp
git log --oneline --graph     Xem lịch sử commit dạng rút gọn có đồ thị
git diff                      Xem khác biệt chưa đưa vào vùng chờ
git diff --staged             Xem khác biệt đã ở vùng chờ
git show <commit>             Xem chi tiết một commit
git blame <file>              Ai sửa dòng nào, ở commit nào`,
  'nhanh': `GIT — NHÁNH (BRANCH)
git branch                    Liệt kê các nhánh
git branch <ten>              Tạo nhánh mới
git switch <ten>              Chuyển sang nhánh khác
git switch -c <ten>           Tạo nhánh mới và chuyển sang luôn
git merge <nhanh>             Gộp nhánh chỉ định vào nhánh hiện tại
git rebase <nhanh>            Xếp lại các commit của nhánh hiện tại lên đầu nhánh kia
git branch -d <ten>           Xoá nhánh đã gộp xong
git branch -D <ten>           Xoá nhánh bất chấp chưa gộp (cẩn thận)
git cherry-pick <commit>      Lấy riêng một commit sang nhánh hiện tại
git stash / git stash pop     Cất tạm thay đổi chưa commit / lấy lại`,
  'tu-xa': `GIT — KHO TỪ XA (REMOTE)
git remote -v                 Xem các kho từ xa đã gắn
git remote add origin <url>   Gắn kho từ xa tên origin
git fetch                     Tải về thông tin mới, chưa gộp
git pull                      Tải về và gộp vào nhánh hiện tại
git pull --rebase             Tải về rồi xếp commit của mình lên trên
git push                      Đẩy commit lên kho từ xa
git push -u origin <nhanh>    Đẩy và gắn nhánh theo dõi lần đầu
git push --force-with-lease   Đẩy đè an toàn hơn --force (kiểm tra người khác chưa đẩy thêm)`,
  'hoan-tac': `GIT — HOÀN TÁC & SỬA SAI
git restore <file>            Bỏ thay đổi chưa staging của file
git restore --staged <file>   Rút file khỏi vùng chờ, giữ thay đổi
git commit --amend            Sửa commit gần nhất (thông điệp hoặc nội dung)
git reset --soft HEAD~1       Gỡ commit gần nhất, giữ thay đổi ở vùng chờ
git reset --hard HEAD~1       Gỡ commit và bỏ luôn thay đổi (không khôi phục được)
git revert <commit>           Tạo commit mới đảo ngược commit cũ (an toàn cho nhánh chung)
git reflog                    Nhật ký mọi lần HEAD di chuyển — cứu commit "mất" tại đây
git clean -fd                 Xoá file/thư mục chưa theo dõi (xem trước bằng -nd)`,
  'nang-cao': `GIT — NÂNG CAO
git tag v1.0.0                Đánh dấu phiên bản
git bisect start              Tìm commit gây lỗi bằng chia đôi nhị phân
git worktree add <thu-muc>    Mở thêm cây làm việc cho nhánh khác
git submodule update --init   Khởi tạo/cập nhật submodule
git log -S "chuoi"            Tìm commit thêm/bớt chuỗi mã nguồn
git shortlog -sn              Thống kê số commit theo tác giả
git config --global user.name "Tên"     Đặt tên hiển thị
git config --global user.email "a@b.c"  Đặt email hiển thị`,
}
const REGEX_MEMO: Record<string, string> = {
  'co-ban': `REGEX — KÝ TỰ CƠ BẢN
.        Bất kỳ ký tự nào (trừ xuống dòng)
\\d       Chữ số 0-9            \\D  Không phải chữ số
\\w       Chữ, số, gạch dưới    \\W  Ngược lại
\\s       Khoảng trắng          \\S  Không phải khoảng trắng
^        Đầu chuỗi/dòng        $   Cuối chuỗi/dòng
\\b       Ranh giới từ          \\B  Không phải ranh giới từ
[abc]    Một trong a, b, c     [^abc]  Khác a, b, c
[a-z]    Khoảng chữ thường     [0-9]   Khoảng chữ số
\\.       Dấu chấm thật (thoát ký tự đặc biệt bằng \\)`,
  'lap-lai': `REGEX — LẶP LẠI & NHÓM
*        0 lần trở lên         +   1 lần trở lên
?        0 hoặc 1 lần          {3} Đúng 3 lần
{2,5}    Từ 2 đến 5 lần        {2,} Ít nhất 2 lần
*? +?    Lười (khớp ít nhất có thể) thay vì tham lam
(abc)    Nhóm bắt (capture)    (?:abc) Nhóm không bắt
(?<ten>abc)  Nhóm bắt có tên   \\1  Tham chiếu ngược nhóm 1
a|b      Hoặc a hoặc b         (?:a|b)c  Nhóm hoá lựa chọn`,
  'nhin-truoc': `REGEX — NHÌN TRƯỚC / NHÌN SAU (LOOKAROUND)
a(?=b)    a theo sau là b (không ăn b)
a(?!b)    a không theo sau là b
(?<=b)a   a đứng sau b
(?<!b)a   a không đứng sau b
Ví dụ: \\d+(?=đ) khớp số đứng trước chữ đ.
Lưu ý: lookbehind không chạy trên Safari cũ.`,
  'co': `REGEX — CỜ (FLAGS)
g   Tìm mọi kết quả, không dừng ở kết quả đầu
i   Không phân biệt hoa/thường
m   ^ và $ khớp đầu/cuối mỗi dòng
s   Dấu . khớp cả ký tự xuống dòng
u   Chế độ Unicode (cần cho \\p{...} và emoji)
y   Khớp dính tại vị trí lastIndex
\\p{L}  Mọi chữ cái Unicode (cần cờ u)
\\p{N}  Mọi ký tự số Unicode`,
  'vi-du': `REGEX — VÍ DỤ THƯỜNG DÙNG (tham khảo, kiểm tra lại trước khi dùng thật)
Email đơn giản:   ^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$
Số điện thoại VN: ^(?:\\+84|0)(?:3|5|7|8|9)\\d{8}$
Ngày dd/mm/yyyy:  ^(0[1-9]|[12]\\d|3[01])/(0[1-9]|1[0-2])/\\d{4}$
Mã màu hex:       ^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$
IPv4 (thô):       ^(?:\\d{1,3}\\.){3}\\d{1,3}$
Slug URL:         ^[a-z0-9]+(?:-[a-z0-9]+)*$
Khoảng trắng thừa: \\s+  (thay bằng một dấu cách)`,
}

/* ---------------- MIME ---------------- */
const MIME: [string, string, string][] = [
  // [đuôi file, MIME, mô tả]
  ['html', 'text/html', 'Trang web HTML'], ['htm', 'text/html', 'Trang web HTML'], ['css', 'text/css', 'Bảng kiểu CSS'],
  ['js', 'text/javascript', 'Mã JavaScript'], ['mjs', 'text/javascript', 'Module JavaScript'], ['json', 'application/json', 'Dữ liệu JSON'],
  ['xml', 'application/xml', 'Dữ liệu XML'], ['txt', 'text/plain', 'Văn bản thuần'], ['md', 'text/markdown', 'Markdown'],
  ['csv', 'text/csv', 'Bảng CSV'], ['tsv', 'text/tab-separated-values', 'Bảng TSV'], ['yaml', 'application/yaml', 'YAML'],
  ['yml', 'application/yaml', 'YAML'], ['toml', 'application/toml', 'TOML'], ['ini', 'text/plain', 'Cấu hình INI'],
  ['pdf', 'application/pdf', 'Tài liệu PDF'], ['doc', 'application/msword', 'Word cũ'], ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Word'],
  ['xls', 'application/vnd.ms-excel', 'Excel cũ'], ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Excel'],
  ['ppt', 'application/vnd.ms-powerpoint', 'PowerPoint cũ'], ['pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'PowerPoint'],
  ['odt', 'application/vnd.oasis.opendocument.text', 'LibreOffice Writer'], ['ods', 'application/vnd.oasis.opendocument.spreadsheet', 'LibreOffice Calc'],
  ['rtf', 'application/rtf', 'Văn bản RTF'], ['png', 'image/png', 'Ảnh PNG'], ['jpg', 'image/jpeg', 'Ảnh JPEG'],
  ['jpeg', 'image/jpeg', 'Ảnh JPEG'], ['gif', 'image/gif', 'Ảnh GIF'], ['webp', 'image/webp', 'Ảnh WebP'],
  ['avif', 'image/avif', 'Ảnh AVIF'], ['svg', 'image/svg+xml', 'Ảnh vector SVG'], ['ico', 'image/x-icon', 'Biểu tượng ICO'],
  ['bmp', 'image/bmp', 'Ảnh BMP'], ['tiff', 'image/tiff', 'Ảnh TIFF'], ['heic', 'image/heic', 'Ảnh HEIC (iPhone)'],
  ['mp3', 'audio/mpeg', 'Âm thanh MP3'], ['wav', 'audio/wav', 'Âm thanh WAV'], ['ogg', 'audio/ogg', 'Âm thanh OGG'],
  ['m4a', 'audio/mp4', 'Âm thanh M4A'], ['flac', 'audio/flac', 'Âm thanh FLAC'], ['aac', 'audio/aac', 'Âm thanh AAC'],
  ['mp4', 'video/mp4', 'Video MP4'], ['webm', 'video/webm', 'Video WebM'], ['mov', 'video/quicktime', 'Video QuickTime'],
  ['avi', 'video/x-msvideo', 'Video AVI'], ['mkv', 'video/x-matroska', 'Video MKV'], ['m3u8', 'application/vnd.apple.mpegurl', 'Danh sách phát HLS'],
  ['zip', 'application/zip', 'Nén ZIP'], ['tar', 'application/x-tar', 'Lưu trữ TAR'], ['gz', 'application/gzip', 'Nén Gzip'],
  ['rar', 'application/vnd.rar', 'Nén RAR'], ['7z', 'application/x-7z-compressed', 'Nén 7-Zip'],
  ['exe', 'application/octet-stream', 'Chương trình Windows'], ['msi', 'application/octet-stream', 'Cài đặt Windows'],
  ['apk', 'application/vnd.android.package-archive', 'Ứng dụng Android'], ['dmg', 'application/octet-stream', 'Ảnh đĩa macOS'],
  ['deb', 'application/vnd.debian.binary-package', 'Gói Debian/Ubuntu'], ['iso', 'application/octet-stream', 'Ảnh đĩa ISO'],
  ['woff', 'font/woff', 'Phông WOFF'], ['woff2', 'font/woff2', 'Phông WOFF2'], ['ttf', 'font/ttf', 'Phông TrueType'],
  ['otf', 'font/otf', 'Phông OpenType'], ['wasm', 'application/wasm', 'WebAssembly'], ['bin', 'application/octet-stream', 'Nhị phân chung'],
  ['ics', 'text/calendar', 'Lịch iCalendar'], ['vcf', 'text/vcard', 'Danh thiếp vCard'], ['epub', 'application/epub+zip', 'Sách EPUB'],
  ['sql', 'application/sql', 'Mã SQL'], ['sh', 'application/x-sh', 'Script shell'], ['py', 'text/x-python', 'Mã Python'],
  ['ts', 'video/mp2t', 'Luồng MPEG-TS (cũng là đuôi TypeScript — tuỳ ngữ cảnh)'],
]

/* ---------------- Điện thoại ---------------- */
const MA_QUOC_GIA: [string, string, number, number][] = [
  // [mã gọi, tên nước, độ dài số quốc gia tối thiểu, tối đa] (không tính mã nước, không tính số 0 đầu)
  ['84', 'Việt Nam', 9, 9], ['1', 'Hoa Kỳ / Canada', 10, 10], ['86', 'Trung Quốc', 11, 11],
  ['81', 'Nhật Bản', 9, 11], ['82', 'Hàn Quốc', 9, 11], ['66', 'Thái Lan', 9, 9],
  ['65', 'Singapore', 8, 8], ['60', 'Malaysia', 9, 10], ['62', 'Indonesia', 9, 13],
  ['63', 'Philippines', 10, 10], ['855', 'Campuchia', 8, 9], ['856', 'Lào', 8, 10],
  ['95', 'Myanmar', 7, 10], ['91', 'Ấn Độ', 10, 10], ['61', 'Úc', 9, 9],
  ['44', 'Anh', 10, 10], ['33', 'Pháp', 9, 9], ['49', 'Đức', 10, 11],
  ['39', 'Ý', 9, 10], ['34', 'Tây Ban Nha', 9, 9], ['7', 'Nga / Kazakhstan', 10, 10],
  ['380', 'Ukraina', 9, 9], ['886', 'Đài Loan', 9, 9], ['852', 'Hồng Kông', 8, 8],
  ['853', 'Ma Cao', 8, 8], ['64', 'New Zealand', 8, 10], ['55', 'Brazil', 10, 11],
  ['52', 'Mexico', 10, 10], ['27', 'Nam Phi', 9, 9], ['971', 'UAE', 9, 9],
  ['966', 'Ả Rập Xê Út', 9, 9], ['974', 'Qatar', 8, 8], ['90', 'Thổ Nhĩ Kỳ', 10, 10],
  ['31', 'Hà Lan', 9, 9], ['46', 'Thuỵ Điển', 7, 10], ['41', 'Thuỵ Sĩ', 9, 9],
  ['43', 'Áo', 10, 11], ['48', 'Ba Lan', 9, 9], ['420', 'Séc', 9, 9],
]
function nhaMangVn(soQuocGia: string): string | null {
  const dau3 = '0' + soQuocGia.slice(0, 2)
  const dau4 = '0' + soQuocGia.slice(0, 3)
  const bang: [string[], string][] = [
    [['032', '033', '034', '035', '036', '037', '038', '039', '086', '096', '097', '098'], 'Viettel'],
    [['081', '082', '083', '084', '085', '088', '091', '094'], 'Vinaphone'],
    [['070', '076', '077', '078', '079', '089', '090', '093'], 'MobiFone'],
    [['052', '056', '058', '092'], 'Vietnamobile'],
    [['059', '099'], 'Gmobile'],
    [['087'], 'iTel (dùng hạ tầng Vinaphone)'],
  ]
  for (const [danhSach, ten] of bang) if (danhSach.includes(dau3) || danhSach.includes(dau4)) return ten
  return null
}
function tinhDienThoai(nhap: string, macDinh: string): ToolResult {
  let s = nhap.trim().replace(/[\s().-]/g, '')
  if (!s) return loi('Nhập số điện thoại, ví dụ 0912 345 678 hoặc +84 912 345 678.')
  let maNuoc = '', soQuocGia = ''
  if (s.startsWith('+') || s.startsWith('00')) {
    s = s.replace(/^\+/, '').replace(/^00/, '')
    if (!/^\d+$/.test(s)) return loi('Số điện thoại chỉ gồm chữ số (và dấu + ở đầu).')
    const khop = [...MA_QUOC_GIA].sort((a, b) => b[0].length - a[0].length).find(([ma]) => s.startsWith(ma))
    if (!khop) return loi('Không nhận ra mã quốc gia này trong bảng rút gọn của công cụ. Thử nhập kèm mã phổ biến như +84, +1, +86…')
    maNuoc = khop[0]; soQuocGia = s.slice(maNuoc.length)
  } else {
    if (!/^\d+$/.test(s)) return loi('Số điện thoại chỉ gồm chữ số, khoảng trắng, dấu chấm/gạch ngang.')
    maNuoc = macDinh
    soQuocGia = s.replace(/^0/, '')
    if (soQuocGia.startsWith(maNuoc) && soQuocGia.length > 10) soQuocGia = soQuocGia.slice(maNuoc.length)
  }
  const thongTin = MA_QUOC_GIA.find(([ma]) => ma === maNuoc)
  const tenNuoc = thongTin?.[1] ?? 'Không rõ'
  const hopLe = thongTin ? soQuocGia.length >= thongTin[2] && soQuocGia.length <= thongTin[3] : false
  const nhom = (chuoi: string, mau: number[]): string => {
    const phan: string[] = []; let i = 0
    for (const n of mau) { if (i >= chuoi.length) break; phan.push(chuoi.slice(i, i + n)); i += n }
    if (i < chuoi.length) phan.push(chuoi.slice(i))
    return phan.join(' ')
  }
  const dong = [
    hopLe ? '✅ Độ dài số hợp lệ với quốc gia này.' : `⚠️ Độ dài chưa khớp chuẩn ${tenNuoc} (${thongTin ? `${thongTin[2]}–${thongTin[3]} chữ số sau mã nước` : 'không rõ'}), bạn đang có ${soQuocGia.length} chữ số.`,
    '',
    `Quốc gia: +${maNuoc} (${tenNuoc})`,
    `E.164 (chuẩn quốc tế): +${maNuoc}${soQuocGia}`,
    `Dạng quốc tế dễ đọc: +${maNuoc} ${maNuoc === '84' ? nhom(soQuocGia, [3, 3, 3]) : nhom(soQuocGia, [3, 3, 4])}`,
    `Dạng trong nước: ${maNuoc === '84' ? nhom('0' + soQuocGia, [4, 3, 3]) : '0' + soQuocGia}`,
  ]
  if (maNuoc === '84') {
    const mang = nhaMangVn(soQuocGia)
    dong.push(`Nhà mạng theo đầu số: ${mang ?? 'không nhận ra (có thể là số cố định hoặc đầu số mới)'}`)
    dong.push('Lưu ý: từ khi có chuyển mạng giữ số, đầu số không còn đảm bảo đúng nhà mạng hiện tại.')
  }
  dong.push('', 'Giới hạn: công cụ chỉ kiểm tra định dạng/độ dài theo bảng mã nước rút gọn, không kiểm tra số có đang hoạt động hay không.')
  return ok(dong.join('\n'))
}

/* ---------------- Keycode ---------------- */
const PHIM_DAC_BIET: Record<string, [string, number, string]> = {
  // tên nhập -> [code, keyCode cũ, mô tả]
  enter: ['Enter', 13, 'Phím Enter'], escape: ['Escape', 27, 'Phím Esc'], esc: ['Escape', 27, 'Phím Esc'],
  space: ['Space', 32, 'Phím cách'], ' ': ['Space', 32, 'Phím cách'], tab: ['Tab', 9, 'Phím Tab'],
  backspace: ['Backspace', 8, 'Phím xoá lùi'], delete: ['Delete', 46, 'Phím Delete'],
  shift: ['ShiftLeft', 16, 'Phím Shift trái'], control: ['ControlLeft', 17, 'Phím Ctrl trái'], ctrl: ['ControlLeft', 17, 'Phím Ctrl trái'],
  alt: ['AltLeft', 18, 'Phím Alt trái'], meta: ['MetaLeft', 91, 'Phím Windows/Command trái'],
  arrowup: ['ArrowUp', 38, 'Mũi tên lên'], arrowdown: ['ArrowDown', 40, 'Mũi tên xuống'],
  arrowleft: ['ArrowLeft', 37, 'Mũi tên trái'], arrowright: ['ArrowRight', 39, 'Mũi tên phải'],
  home: ['Home', 36, 'Phím Home'], end: ['End', 35, 'Phím End'],
  pageup: ['PageUp', 33, 'Phím Page Up'], pagedown: ['PageDown', 34, 'Phím Page Down'],
  capslock: ['CapsLock', 20, 'Phím Caps Lock'], insert: ['Insert', 45, 'Phím Insert'],
  '-': ['Minus', 189, 'Dấu trừ'], '=': ['Equal', 187, 'Dấu bằng'], '[': ['BracketLeft', 219, 'Ngoặc vuông trái'],
  ']': ['BracketRight', 221, 'Ngoặc vuông phải'], ';': ['Semicolon', 186, 'Dấu chấm phẩy'], "'": ['Quote', 222, 'Dấu nháy đơn'],
  ',': ['Comma', 188, 'Dấu phẩy'], '.': ['Period', 190, 'Dấu chấm'], '/': ['Slash', 191, 'Dấu gạch chéo'],
  '\\': ['Backslash', 220, 'Dấu gạch chéo ngược'], '`': ['Backquote', 192, 'Dấu huyền'],
}

/* ---------------- User-Agent ---------------- */
function phanTichUa(ua: string): string {
  const tim = (re: RegExp): string => ua.match(re)?.[1] ?? ''
  let trinhDuyet = 'Không nhận ra', phienBan = ''
  const bangTrinhDuyet: [RegExp, string][] = [
    [/Edg(?:A|iOS)?\/([\d.]+)/, 'Microsoft Edge'], [/OPR\/([\d.]+)/, 'Opera'], [/SamsungBrowser\/([\d.]+)/, 'Samsung Internet'],
    [/YaBrowser\/([\d.]+)/, 'Yandex Browser'], [/Vivaldi\/([\d.]+)/, 'Vivaldi'], [/CocCoc\/([\d.]+)/, 'Cốc Cốc'],
    [/Firefox\/([\d.]+)/, 'Mozilla Firefox'], [/CriOS\/([\d.]+)/, 'Chrome trên iOS'], [/FxiOS\/([\d.]+)/, 'Firefox trên iOS'],
    [/Chrome\/([\d.]+)/, 'Google Chrome / Chromium'], [/Version\/([\d.]+).*Safari/, 'Apple Safari'],
  ]
  for (const [re, ten] of bangTrinhDuyet) { const v = tim(re); if (v) { trinhDuyet = ten; phienBan = v; break } }
  let heDieuHanh = 'Không nhận ra'
  const win = tim(/Windows NT ([\d.]+)/)
  const android = tim(/Android ([\d.]+)/)
  const ios = tim(/OS ([\d_]+) like Mac OS X/)
  const mac = tim(/Mac OS X ([\d_]+)/)
  if (win) heDieuHanh = `Windows (NT ${win}${win === '10.0' ? ' — Windows 10 hoặc 11' : ''})`
  else if (android) heDieuHanh = `Android ${android}`
  else if (ios) heDieuHanh = `iOS ${ios.replace(/_/g, '.')}`
  else if (mac) heDieuHanh = `macOS ${mac.replace(/_/g, '.')}`
  else if (/CrOS/.test(ua)) heDieuHanh = 'ChromeOS'
  else if (/Linux/.test(ua)) heDieuHanh = 'Linux'
  const thietBi = /iPad|Tablet/.test(ua) ? 'Máy tính bảng'
    : /Mobi|iPhone|Android.*Mobile/.test(ua) ? 'Điện thoại'
    : /bot|crawler|spider|slurp|bingpreview/i.test(ua) ? 'Bot / trình thu thập tự động'
    : 'Máy tính để bàn / xách tay'
  const dongCo = /AppleWebKit/.test(ua) ? (/Gecko\/\d/.test(ua) && /Firefox/.test(ua) ? 'Gecko' : 'WebKit/Blink') : /Gecko/.test(ua) ? 'Gecko' : 'Không rõ'
  const bot = ua.match(/(Googlebot|bingbot|DuckDuckBot|Baiduspider|YandexBot|facebookexternalhit|Twitterbot|TelegramBot|Discordbot|Slackbot|WhatsApp|GPTBot|ClaudeBot|PerplexityBot)[/\s]?([\d.]*)/i)
  return [
    `Trình duyệt: ${trinhDuyet}${phienBan ? ` ${phienBan}` : ''}`,
    `Hệ điều hành: ${heDieuHanh}`,
    `Loại thiết bị: ${thietBi}`,
    `Động cơ hiển thị: ${dongCo}`,
    ...(bot ? [`🤖 Có dấu hiệu bot: ${bot[1]}${bot[2] ? ' ' + bot[2] : ''}`] : []),
    '',
    'Chuỗi User-Agent gốc:',
    ua,
    '',
    'Giới hạn: phân tích bằng mẫu chuỗi tự soạn; UA có thể bị giả mạo và các trình duyệt mới giảm dần thông tin trong UA (User-Agent Client Hints).',
  ].join('\n')
}

/* ---------------- Lorem ipsum ---------------- */
const TU_LATIN = ('lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum perspiciatis unde omnis iste natus error voluptatem accusantium doloremque laudantium totam rem aperiam eaque ipsa quae ab illo inventore veritatis quasi architecto beatae vitae dicta explicabo nemo enim ipsam voluptatem quia voluptas aspernatur aut odit fugit consequuntur magni dolores eos ratione sequi nesciunt neque porro quisquam numquam eius modi tempora incidunt magnam quaerat').split(' ')
function ngauNhien<T>(mang: T[]): T { return mang[Math.floor(Math.random() * mang.length)]! }

export const devTools: ItTool[] = [
  {
    slug: 'ascii-text-drawer', name: 'Vẽ chữ ASCII khối', category: 'Văn bản',
    desc: 'Biến chữ cái và số thành chữ khối lớn bằng ký tự, hợp cho banner và chữ ký terminal.',
    keywords: 'ascii art chu khoi banner figlet text drawer',
    fields: [
      { key: 'text', label: 'Nội dung (chữ A–Z, số 0–9)', type: 'textarea', default: 'DIFFVIET', placeholder: 'Nhập chữ cần vẽ…' },
      { key: 'char', label: 'Ký tự vẽ', type: 'select', default: '█', options: [
        { value: '█', label: '█ khối đặc' }, { value: '#', label: '# thăng' }, { value: '*', label: '* sao' },
        { value: '@', label: '@ a còng' }, { value: '■', label: '■ vuông' }] },
    ],
    compute: v => {
      const chu = (v.text ?? '').trim()
      if (!chu) return loi('Nhập nội dung cần vẽ.')
      return ok(veAscii(chu, v.char || '█') + '\n\n(Giới hạn: font tự vẽ chỉ gồm A–Z, 0–9 và vài dấu; dấu tiếng Việt được bỏ dấu, ký tự lạ thay bằng dấu ?.)')
    },
  },
  {
    slug: 'benchmark-builder', name: 'Tạo mã đo hiệu năng', category: 'Phát triển',
    desc: 'Sinh đoạn mã vòng lặp đo thời gian chạy cho JavaScript, Python, Rust, Go, Java, C# và PHP.',
    keywords: 'benchmark do hieu nang vong lap performance timer',
    fields: [
      { key: 'language', label: 'Ngôn ngữ', type: 'select', default: 'javascript', options: [
        { value: 'javascript', label: 'JavaScript / TypeScript' }, { value: 'python', label: 'Python' },
        { value: 'rust', label: 'Rust' }, { value: 'go', label: 'Go' }, { value: 'java', label: 'Java' },
        { value: 'csharp', label: 'C#' }, { value: 'php', label: 'PHP' }] },
      { key: 'iterations', label: 'Số lần lặp', type: 'number', default: '10000' },
      { key: 'snippet', label: 'Đoạn mã cần đo (để trống sẽ chèn chỗ giữ)', type: 'textarea', placeholder: 'Ví dụ: tinhToanDuLieu()' },
      { key: 'warmup', label: 'Chạy thử một lần trước khi đo (làm nóng)', type: 'checkbox', default: 'true' },
    ],
    compute: v => {
      const lan = kep(soNguyen(v.iterations, 10000), 1, 1000000000)
      return ok(maBenchmark(v.language || 'javascript', lan, v.snippet ?? '', bat(v.warmup))
        + '\n\nMẹo: chạy vài lần rồi lấy trung vị; tránh đo kèm in ấn/ghi file vì đó thường là phần chậm nhất.')
    },
  },
  {
    slug: 'chmod-calculator', name: 'Tính quyền chmod', category: 'Phát triển',
    desc: 'Chuyển đổi quyền file Unix/Linux giữa dạng số (755) và dạng chữ (rwxr-xr-x), gồm setuid/setgid/sticky.',
    keywords: 'chmod quyen file linux unix permission 755',
    fields: [
      { key: 'mode', label: 'Quyền (số bát phân hoặc 9 ký tự chữ)', type: 'text', default: '755', placeholder: '755 hoặc rwxr-xr-x' },
      { key: 'setuid', label: 'Thêm setuid (4000)', type: 'checkbox', default: 'false' },
      { key: 'setgid', label: 'Thêm setgid (2000)', type: 'checkbox', default: 'false' },
      { key: 'sticky', label: 'Thêm sticky bit (1000)', type: 'checkbox', default: 'false' },
    ],
    compute: v => tinhChmod(v.mode ?? '', bat(v.setuid), bat(v.setgid), bat(v.sticky)),
  },
  {
    slug: 'chronometer', name: 'Đồng hồ bấm giờ / tính khoảng thời gian', category: 'Toán & đo lường',
    desc: 'Tính khoảng thời gian giữa hai mốc, cộng/trừ các vòng (lap) và xem thống kê nhanh/chậm/trung bình.',
    keywords: 'chronometer dong ho bam gio stopwatch lap khoang thoi gian',
    fields: [
      { key: 'start', label: 'Mốc bắt đầu (HH:MM:SS hoặc ngày giờ)', type: 'text', placeholder: '08:30:00 hoặc 2026-12-19 08:30' },
      { key: 'end', label: 'Mốc kết thúc (để trống = bây giờ)', type: 'text', placeholder: '09:15:45' },
      { key: 'laps', label: 'Các vòng, mỗi dòng một khoảng (phút:giây hoặc số giây)', type: 'textarea', placeholder: '1:23.5\n1:19.8\n85' },
    ],
    compute: v => {
      const docMoc = (s: string): Date | null => {
        s = s.trim()
        if (!s) return null
        const gio = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s)
        if (gio) { const d = new Date(); d.setHours(Number(gio[1]), Number(gio[2]), Number(gio[3] ?? 0), 0); return d }
        const d = new Date(s.replace(' ', 'T'))
        return Number.isNaN(d.getTime()) ? null : d
      }
      const dong: string[] = []
      const batDau = docMoc(v.start ?? '')
      const ketThuc = docMoc(v.end ?? '') ?? new Date()
      if ((v.start ?? '').trim() && !batDau) return loi('Mốc bắt đầu không đọc được. Dùng HH:MM:SS hoặc YYYY-MM-DD HH:MM.')
      if ((v.end ?? '').trim() && !docMoc(v.end ?? '')) return loi('Mốc kết thúc không đọc được. Dùng HH:MM:SS hoặc YYYY-MM-DD HH:MM.')
      if (batDau) {
        let chenh = (ketThuc.getTime() - batDau.getTime()) / 1000
        if (chenh < 0 && !/\d{4}/.test(v.start ?? '')) chenh += 86400 // qua nửa đêm
        dong.push(`Bắt đầu: ${gioDongHo(batDau)}`, `Kết thúc: ${gioDongHo(ketThuc)}`,
          `Khoảng thời gian: ${demGiay(chenh)} (${fmt(chenh, 0)} giây = ${fmt(chenh / 60)} phút = ${fmt(chenh / 3600, 4)} giờ)`)
      } else dong.push(`Giờ hiện tại: ${gioDongHo(new Date())}`, 'Điền mốc bắt đầu để tính khoảng thời gian, hoặc nhập các vòng bên dưới.')
      const vong = (v.laps ?? '').split('\n').map(d => d.trim()).filter(Boolean).map(d => {
        const p = d.split(':').map(x => Number(x.replace(',', '.')))
        return p.some(Number.isNaN) ? NaN : p.reduce((t, x) => t * 60 + x, 0)
      })
      if (vong.some(Number.isNaN)) return loi('Có vòng không đọc được. Mỗi dòng dạng phút:giây (1:23.5), giờ:phút:giây hoặc số giây.')
      if (vong.length) {
        const tong = vong.reduce((a, b) => a + b, 0)
        let tichLuy = 0
        dong.push('', 'Các vòng:')
        vong.forEach((giay, i) => { tichLuy += giay; dong.push(`Vòng ${i + 1}: ${demGiay(giay)} (${fmt(giay, 1)} giây) — tích luỹ ${demGiay(tichLuy)}`) })
        dong.push('', `Tổng: ${demGiay(tong)} · Trung bình: ${fmt(tong / vong.length, 2)} giây/vòng`,
          `Nhanh nhất: vòng ${vong.indexOf(Math.min(...vong)) + 1} (${fmt(Math.min(...vong), 2)} giây) · Chậm nhất: vòng ${vong.indexOf(Math.max(...vong)) + 1} (${fmt(Math.max(...vong), 2)} giây)`)
      }
      dong.push('', 'Giới hạn: đây là máy tính khoảng thời gian nhập tay, không phải đồng hồ bấm giờ chạy trực tiếp trên trang.')
      return ok(dong.join('\n'))
    },
  },
  {
    slug: 'crontab-generator', name: 'Tạo & giải thích crontab', category: 'Phát triển',
    desc: 'Giải thích biểu thức cron bằng tiếng Việt và liệt kê 5 lần chạy kế tiếp theo giờ máy của bạn.',
    keywords: 'cron crontab lich chay tu dong schedule',
    fields: [
      { key: 'expression', label: 'Biểu thức cron (phút giờ ngày tháng thứ)', type: 'text', default: '30 2 * * 1', placeholder: '*/15 9-17 * * 1-5' },
      { key: 'command', label: 'Lệnh sẽ chạy', type: 'text', default: '/usr/local/bin/sao-luu.sh', placeholder: '/duong/dan/lenh' },
    ],
    compute: v => tinhCrontab(v.expression ?? '', v.command ?? ''),
  },
  {
    slug: 'device-information', name: 'Thông tin thiết bị & trình duyệt', category: 'Phát triển',
    desc: 'Đọc thông tin máy, màn hình, mạng và trình duyệt hiện tại ngay khi bấm tính — không gửi đi đâu.',
    keywords: 'device information thong tin thiet bi man hinh trinh duyet navigator screen',
    fields: [],
    actionLabel: 'Đọc thông tin thiết bị',
    compute: () => {
      if (typeof navigator === 'undefined' || typeof window === 'undefined' || typeof screen === 'undefined') return loi('Công cụ này cần chạy trong trình duyệt.')
      const nav = navigator as Navigator & { deviceMemory?: number, connection?: { effectiveType?: string, downlink?: number, rtt?: number, saveData?: boolean } }
      const dong = [
        `User-Agent: ${nav.userAgent}`,
        `Nền tảng: ${nav.platform || 'không rõ'}`,
        `Ngôn ngữ: ${nav.language}${nav.languages?.length ? ` (ưu tiên: ${nav.languages.join(', ')})` : ''}`,
        `Số nhân CPU logic: ${nav.hardwareConcurrency ?? 'không rõ'}`,
        `Bộ nhớ thiết bị (ước lượng): ${nav.deviceMemory ? `khoảng ${nav.deviceMemory} GB` : 'trình duyệt không cung cấp'}`,
        `Màn hình: ${screen.width}×${screen.height} px, vùng khả dụng ${screen.availWidth}×${screen.availHeight}`,
        `Cửa sổ trình duyệt: ${window.innerWidth}×${window.innerHeight} px`,
        `Tỉ lệ điểm ảnh (DPR): ${window.devicePixelRatio}`,
        `Độ sâu màu: ${screen.colorDepth} bit`,
        `Hướng màn hình: ${screen.orientation?.type ?? 'không rõ'}`,
        `Điểm chạm tối đa: ${nav.maxTouchPoints}`,
        `Múi giờ: ${Intl.DateTimeFormat().resolvedOptions().timeZone} (lệch UTC ${-new Date().getTimezoneOffset() / 60 >= 0 ? '+' : ''}${-new Date().getTimezoneOffset() / 60} giờ)`,
        `Giờ hiện tại: ${gioDongHo(new Date())}`,
        `Trạng thái mạng: ${nav.onLine ? 'đang trực tuyến' : 'đang ngoại tuyến'}`,
      ]
      if (nav.connection) dong.push(`Kết nối ước lượng: ${nav.connection.effectiveType ?? 'không rõ'}${nav.connection.downlink ? `, khoảng ${nav.connection.downlink} Mbps` : ''}${nav.connection.rtt ? `, độ trễ ${nav.connection.rtt} ms` : ''}${nav.connection.saveData ? ', đang bật tiết kiệm dữ liệu' : ''}`)
      dong.push(`Cookie: ${nav.cookieEnabled ? 'được phép' : 'bị chặn'}`, '',
        'Giới hạn: một số thông tin bị trình duyệt ẩn/giảm độ chính xác vì quyền riêng tư (bộ nhớ, nền tảng chi tiết).')
      return ok(dong.join('\n'))
    },
  },
  {
    slug: 'docker-run-to-docker-compose-converter', name: 'Chuyển docker run sang docker-compose', category: 'Phát triển',
    desc: 'Dán lệnh docker run, nhận file docker-compose.yml tương ứng với các cờ phổ biến.',
    keywords: 'docker run compose convert chuyen doi yaml container',
    fields: [
      { key: 'command', label: 'Lệnh docker run', type: 'textarea', default: 'docker run -d --name web -p 8080:80 -e TZ=Asia/Ho_Chi_Minh -v ./html:/usr/share/nginx/html:ro --restart unless-stopped nginx:alpine' },
      { key: 'service', label: 'Tên dịch vụ (để trống sẽ tự suy ra)', type: 'text', placeholder: 'web' },
    ],
    compute: v => dockerSangCompose(v.command ?? '', v.service ?? ''),
  },
  {
    slug: 'emoji-picker', name: 'Bảng chọn emoji', category: 'Văn bản',
    desc: 'Tra emoji theo tên tiếng Việt hoặc theo nhóm; kết quả hiện sẵn để bạn sao chép ký tự cần dùng.',
    keywords: 'emoji bieu tuong cam xuc icon copy',
    fields: [
      { key: 'search', label: 'Tìm theo tên (ví dụ: cười, mèo, lửa)', type: 'text', placeholder: 'Để trống để xem tất cả' },
      { key: 'group', label: 'Nhóm', type: 'select', default: '', options: [
        { value: '', label: 'Tất cả nhóm' }, { value: 'Mặt cười', label: 'Mặt cười' }, { value: 'Cử chỉ', label: 'Cử chỉ' },
        { value: 'Trái tim', label: 'Trái tim' }, { value: 'Biểu tượng', label: 'Biểu tượng' }, { value: 'Động vật', label: 'Động vật' },
        { value: 'Ăn uống', label: 'Ăn uống' }, { value: 'Di chuyển', label: 'Di chuyển' }, { value: 'Công nghệ', label: 'Công nghệ' },
        { value: 'Thiên nhiên', label: 'Thiên nhiên' }, { value: 'Thể thao', label: 'Thể thao' }, { value: 'Tiền bạc', label: 'Tiền bạc' }] },
    ],
    compute: v => {
      const tim = (v.search ?? '').trim().toLowerCase()
      const boDau = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd')
      const loc = EMOJI.filter(([kyTu, ten, nhom]) =>
        (!v.group || nhom === v.group) && (!tim || boDau(ten).includes(boDau(tim)) || kyTu === tim))
      if (!loc.length) return ok('Không tìm thấy emoji nào khớp. Thử từ khoá ngắn hơn, ví dụ "cười", "tim", "mèo".')
      const theoNhom = new Map<string, [string, string][]>()
      loc.forEach(([kyTu, ten, nhom]) => { if (!theoNhom.has(nhom)) theoNhom.set(nhom, []); theoNhom.get(nhom)!.push([kyTu, ten]) })
      const dong = [`Tìm thấy ${loc.length} emoji. Sao chép ký tự ở đầu mỗi dòng để dùng:`, '']
      for (const [nhom, ds] of theoNhom) {
        dong.push(`— ${nhom} —`)
        ds.forEach(([kyTu, ten]) => dong.push(`${kyTu}  ${ten}`))
        dong.push('')
      }
      dong.push('Dòng sao chép nhanh: ' + loc.map(([k]) => k).join(' '))
      return ok(dong.join('\n'))
    },
  },
  {
    slug: 'eta-calculator', name: 'Tính thời gian hoàn thành (ETA)', category: 'Toán & đo lường',
    desc: 'Từ tổng khối lượng, phần đã xong và thời gian đã trôi qua (hoặc tốc độ), ước tính khi nào xong.',
    keywords: 'eta thoi gian hoan thanh uoc tinh tien do toc do',
    fields: [
      { key: 'total', label: 'Tổng khối lượng', type: 'number', default: '1000' },
      { key: 'done', label: 'Đã hoàn thành', type: 'number', default: '350' },
      { key: 'elapsed', label: 'Thời gian đã trôi qua (phút)', type: 'number', default: '20' },
      { key: 'rate', label: 'Hoặc tốc độ cố định (đơn vị/phút, để trống nếu dùng thời gian trên)', type: 'number', placeholder: 'Ví dụ 25' },
      { key: 'unit', label: 'Đơn vị', type: 'text', default: 'mục' },
    ],
    compute: v => {
      const tong = so(v.total), xong = so(v.done), donVi = (v.unit ?? 'mục').trim() || 'mục'
      if (tong <= 0) return loi('Tổng khối lượng phải lớn hơn 0.')
      if (xong < 0) return loi('Phần đã hoàn thành không được âm.')
      const conLai = Math.max(0, tong - xong)
      const phanTram = kep(xong / tong * 100, 0, 100)
      const thanh = '█'.repeat(Math.round(phanTram / 5)) + '░'.repeat(20 - Math.round(phanTram / 5))
      const tocDoNhap = so(v.rate)
      const daTroi = so(v.elapsed)
      const tocDo = tocDoNhap > 0 ? tocDoNhap : (daTroi > 0 && xong > 0 ? xong / daTroi : 0)
      const dong = [
        `Tiến độ: ${thanh} ${fmt(phanTram, 1)}%`,
        `Đã xong: ${fmt(xong)} / ${fmt(tong)} ${donVi} — còn lại ${fmt(conLai)} ${donVi}`,
      ]
      if (conLai === 0) dong.push('🎉 Đã hoàn thành toàn bộ!')
      else if (tocDo > 0) {
        const phutConLai = conLai / tocDo
        const lucXong = new Date(Date.now() + phutConLai * 60000)
        dong.push(`Tốc độ: ${fmt(tocDo)} ${donVi}/phút (${fmt(tocDo * 60)} ${donVi}/giờ)`,
          `Thời gian còn lại ước tính: ${demGiay(phutConLai * 60)}`,
          `Dự kiến xong lúc: ${gioDongHo(lucXong)}`)
      } else dong.push('Chưa đủ dữ kiện tính tốc độ: điền thời gian đã trôi qua (và phần đã xong > 0) hoặc tốc độ cố định.')
      return ok(dong.join('\n'))
    },
  },
  {
    slug: 'git-memo', name: 'Sổ tay lệnh Git', category: 'Phát triển',
    desc: 'Tra nhanh các lệnh Git thường dùng theo nhóm, kèm giải thích tiếng Việt.',
    keywords: 'git memo so tay lenh cheat sheet branch merge',
    fields: [
      { key: 'group', label: 'Nhóm lệnh', type: 'select', default: '', options: [
        { value: '', label: 'Tất cả' }, { value: 'co-ban', label: 'Cơ bản' }, { value: 'nhanh', label: 'Nhánh' },
        { value: 'tu-xa', label: 'Kho từ xa' }, { value: 'hoan-tac', label: 'Hoàn tác & sửa sai' }, { value: 'nang-cao', label: 'Nâng cao' }] },
    ],
    compute: v => ok(v.group && GIT_MEMO[v.group] ? GIT_MEMO[v.group]! : Object.values(GIT_MEMO).join('\n\n')),
  },
  {
    slug: 'html-wysiwyg-editor', name: 'Xem trước HTML trực tiếp', category: 'Phát triển',
    desc: 'Nhập mã HTML và xem kết quả hiển thị ngay bên dưới; mã được làm sạch script/sự kiện nguy hiểm.',
    keywords: 'html wysiwyg editor xem truoc preview truc tiep',
    fields: [
      { key: 'html', label: 'Mã HTML', type: 'textarea', default: '<h2>Tiêu đề mẫu</h2>\n<p>Đoạn văn với <strong>chữ đậm</strong>, <em>chữ nghiêng</em> và <a href="https://example.com">liên kết</a>.</p>\n<ul><li>Mục một</li><li>Mục hai</li></ul>' },
    ],
    compute: v => {
      const goc = v.html ?? ''
      if (!goc.trim()) return loi('Nhập mã HTML để xem trước.')
      const sach = goc
        .replace(/<script[\s\S]*?<\/script\s*>/gi, '')
        .replace(/<style[\s\S]*?<\/style\s*>/gi, '')
        .replace(/<(iframe|object|embed|form|link|meta|base)[^>]*>/gi, '')
        .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
        .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"')
      return ok(
        ['Mã HTML sau khi làm sạch (đã gỡ script, style, iframe và thuộc tính sự kiện):', '', sach, '',
          'Giới hạn: đây là khung xem trước khi nhập mã, không phải trình soạn thảo kéo-thả/định dạng bằng nút bấm.'].join('\n'),
        { html: `<div style="border:1px solid #8884;border-radius:8px;padding:16px">${sach}</div>` })
    },
  },
  {
    slug: 'http-status-codes', name: 'Tra cứu mã trạng thái HTTP', category: 'Mạng',
    desc: 'Tra mã HTTP theo số hoặc từ khoá, kèm tên chuẩn và giải thích tiếng Việt.',
    keywords: 'http status code ma trang thai 404 500 200',
    fields: [
      { key: 'search', label: 'Mã số hoặc từ khoá (để trống xem tất cả)', type: 'text', placeholder: '404, redirect, timeout…' },
    ],
    compute: v => {
      const tim = (v.search ?? '').trim().toLowerCase()
      const loc = HTTP_STATUS.filter(([ma, ten, moTa]) => !tim || String(ma).startsWith(tim) || ten.toLowerCase().includes(tim) || moTa.toLowerCase().includes(tim))
      if (!loc.length) return ok('Không có mã nào khớp. Thử mã số như 404 hoặc từ khoá như "redirect", "timeout", "quyền".')
      const nhomTen: Record<number, string> = { 1: '1xx — Thông tin', 2: '2xx — Thành công', 3: '3xx — Chuyển hướng', 4: '4xx — Lỗi phía client', 5: '5xx — Lỗi phía máy chủ' }
      const dong: string[] = []
      let nhomTruoc = 0
      for (const [ma, ten, moTa] of loc) {
        const nhom = Math.floor(ma / 100)
        if (nhom !== nhomTruoc) { dong.push('', `— ${nhomTen[nhom]} —`); nhomTruoc = nhom }
        dong.push(`${ma} ${ten} — ${moTa}`)
      }
      return ok(dong.join('\n').trim())
    },
  },
  {
    slug: 'iban-validator-and-parser', name: 'Kiểm tra & phân tích IBAN', category: 'Toán & đo lường',
    desc: 'Kiểm tra số IBAN bằng thuật toán mod-97, tách mã quốc gia, số kiểm tra và phần BBAN.',
    keywords: 'iban kiem tra ngan hang quoc te mod-97 tai khoan',
    fields: [
      { key: 'iban', label: 'Số IBAN', type: 'text', default: 'GB29 NWBK 6016 1331 9268 19', placeholder: 'DE89 3704 0044 0532 0130 00' },
    ],
    compute: v => tinhIban(v.iban ?? ''),
  },
  {
    slug: 'ipv4-address-converter', name: 'Chuyển đổi địa chỉ IPv4', category: 'Mạng',
    desc: 'Chuyển IPv4 giữa dạng thập phân, số nguyên, hex và nhị phân; nhận diện loại địa chỉ.',
    keywords: 'ipv4 converter chuyen doi dia chi ip hex nhi phan',
    fields: [
      { key: 'input', label: 'Địa chỉ IPv4 / số nguyên / hex (0x…) / nhị phân', type: 'text', default: '192.168.1.1', placeholder: '192.168.1.1 hoặc 3232235777 hoặc 0xC0A80101' },
    ],
    compute: v => {
      const s = (v.input ?? '').trim()
      let n: number | null = docIpv4(s)
      if (n === null && /^0x[0-9a-fA-F]{1,8}$/.test(s)) n = parseInt(s, 16) >>> 0
      if (n === null && /^[01]{8}(\.[01]{8}){3}$/.test(s)) n = s.split('.').reduce((t, p) => t * 256 + parseInt(p, 2), 0) >>> 0
      if (n === null && /^\d+$/.test(s) && Number(s) <= 4294967295) n = Number(s) >>> 0
      if (n === null) return loi('Không đọc được địa chỉ. Dùng dạng 192.168.1.1, số nguyên 0–4294967295, hex 0xC0A80101 hoặc nhị phân 11000000.10101000.00000001.00000001.')
      const octet = [24, 16, 8, 0].map(d => (n! >>> d) & 255)
      return ok([
        `Thập phân chấm: ${ipv4Chu(n)}`,
        `Số nguyên 32-bit: ${n}`,
        `Hex: 0x${n.toString(16).toUpperCase().padStart(8, '0')}`,
        `Nhị phân: ${octet.map(o => o.toString(2).padStart(8, '0')).join('.')}`,
        `Từng octet: ${octet.join(' · ')}`,
        `Loại địa chỉ: ${loaiIpv4(n)}`,
        `Tên miền ngược (rDNS): ${[...octet].reverse().join('.')}.in-addr.arpa`,
      ].join('\n'))
    },
  },
  {
    slug: 'ipv4-range-expander', name: 'Liệt kê dải địa chỉ IPv4', category: 'Mạng',
    desc: 'Liệt kê mọi địa chỉ trong một dải IP hoặc khối CIDR, có giới hạn số dòng hiển thị.',
    keywords: 'ipv4 range expander dai dia chi liet ke cidr',
    fields: [
      { key: 'start', label: 'IP bắt đầu hoặc khối CIDR', type: 'text', default: '192.168.1.0/28', placeholder: '192.168.1.10 hoặc 10.0.0.0/24' },
      { key: 'end', label: 'IP kết thúc (bỏ trống nếu dùng CIDR)', type: 'text', placeholder: '192.168.1.50' },
      { key: 'limit', label: 'Số địa chỉ tối đa hiển thị', type: 'number', default: '256' },
    ],
    compute: v => {
      let dau: number | null, cuoi: number | null
      const batDau = (v.start ?? '').trim()
      if (batDau.includes('/')) {
        const [ipChu, tienToChu] = batDau.split('/')
        const ip = docIpv4(ipChu ?? ''), tienTo = Number(tienToChu)
        if (ip === null || !Number.isInteger(tienTo) || tienTo < 0 || tienTo > 32) return loi('Khối CIDR không hợp lệ, ví dụ 192.168.1.0/28')
        const mask = tienTo === 0 ? 0 : (0xffffffff << (32 - tienTo)) >>> 0
        dau = (ip & mask) >>> 0
        cuoi = (dau | (~mask >>> 0)) >>> 0
      } else {
        dau = docIpv4(batDau)
        cuoi = docIpv4((v.end ?? '').trim())
        if (dau === null || cuoi === null) return loi('Nhập IP bắt đầu và IP kết thúc, hoặc một khối CIDR như 10.0.0.0/24.')
      }
      if (cuoi < dau) return loi('Địa chỉ kết thúc nhỏ hơn địa chỉ bắt đầu.')
      const tong = cuoi - dau + 1
      const gioiHan = kep(soNguyen(v.limit, 256), 1, 10000)
      const hien = Math.min(tong, gioiHan)
      const dong = [`Dải ${ipv4Chu(dau)} → ${ipv4Chu(cuoi)}: tổng ${fmt(tong, 0)} địa chỉ.`, '']
      for (let i = 0; i < hien; i++) dong.push(ipv4Chu((dau + i) >>> 0))
      if (tong > hien) dong.push('', `… còn ${fmt(tong - hien, 0)} địa chỉ nữa (tăng giới hạn hiển thị, tối đa 10.000 dòng).`)
      return ok(dong.join('\n'))
    },
  },
  {
    slug: 'ipv4-subnet-calculator', name: 'Tính mạng con IPv4 (subnet)', category: 'Mạng',
    desc: 'Từ IP và CIDR/mặt nạ, tính địa chỉ mạng, quảng bá, dải dùng được và số máy tối đa.',
    keywords: 'ipv4 subnet calculator mang con cidr netmask broadcast',
    fields: [
      { key: 'ip', label: 'Địa chỉ IP kèm CIDR', type: 'text', default: '192.168.1.10/24', placeholder: '10.0.5.23/26' },
      { key: 'mask', label: 'Hoặc mặt nạ mạng (nếu IP không kèm /CIDR)', type: 'text', placeholder: '255.255.255.192' },
    ],
    compute: v => tinhSubnet(v.ip ?? '', v.mask ?? ''),
  },
  {
    slug: 'ipv6-ula-generator', name: 'Sinh địa chỉ IPv6 ULA', category: 'Mạng',
    desc: 'Sinh tiền tố IPv6 Unique Local Address (fd00::/8) ngẫu nhiên đúng chuẩn RFC 4193 kèm ví dụ mạng con.',
    keywords: 'ipv6 ula generator unique local fd00 rfc4193',
    fields: [
      { key: 'count', label: 'Số tiền tố cần sinh', type: 'number', default: '3' },
      { key: 'subnet', label: 'Mã mạng con 16-bit cho ví dụ /64 (hex, để trống = 0001)', type: 'text', placeholder: '0001' },
    ],
    compute: v => {
      const soLuong = kep(soNguyen(v.count, 3), 1, 50)
      const maCon = (v.subnet ?? '').trim().toLowerCase() || '0001'
      if (!/^[0-9a-f]{1,4}$/.test(maCon)) return loi('Mã mạng con phải là 1–4 ký tự hex, ví dụ 0001 hoặc ab12.')
      const dong = ['Tiền tố ULA ngẫu nhiên (40 bit Global ID sinh bằng bộ sinh ngẫu nhiên mật mã):', '']
      for (let i = 0; i < soLuong; i++) {
        const b = randomBytes(5)
        const nhom = ['fd' + b[0]!.toString(16).padStart(2, '0'),
          ((b[1]! << 8) | b[2]!).toString(16).padStart(4, '0'),
          ((b[3]! << 8) | b[4]!).toString(16).padStart(4, '0')]
        const tienTo = nhom.join(':')
        dong.push(`${i + 1}. ${tienTo}::/48`)
        dong.push(`   Mạng con ví dụ: ${tienTo}:${maCon.padStart(4, '0')}::/64`)
        dong.push(`   Địa chỉ máy ví dụ: ${tienTo}:${maCon.padStart(4, '0')}::1`)
      }
      dong.push('', 'ULA (fd00::/8) dành cho mạng nội bộ, không định tuyến ra Internet; tính ngẫu nhiên giúp tránh trùng khi gộp hai mạng riêng.')
      return ok(dong.join('\n'))
    },
  },
  {
    slug: 'keycode-info', name: 'Tra mã phím (keycode)', category: 'Phát triển',
    desc: 'Nhập một ký tự hoặc tên phím để xem event.key, event.code và keyCode cũ tương ứng.',
    keywords: 'keycode ma phim keyboard event code key',
    fields: [
      { key: 'key', label: 'Ký tự hoặc tên phím', type: 'text', default: 'a', placeholder: 'a, 5, Enter, ArrowUp, Space…' },
    ],
    compute: v => {
      const nhap = v.key ?? ''
      const s = nhap.trim()
      if (!s) return loi('Nhập một ký tự (a, 5, -) hoặc tên phím (Enter, Escape, ArrowUp…).')
      const dacBiet = PHIM_DAC_BIET[s.toLowerCase()] ?? PHIM_DAC_BIET[s]
      if (dacBiet) {
        return ok([
          `Phím: ${dacBiet[2]}`,
          `event.key: "${s.length === 1 ? s : dacBiet[0]}"`,
          `event.code: "${dacBiet[0]}"`,
          `event.keyCode (cũ, đã lỗi thời): ${dacBiet[1]}`,
          '',
          'Nên dùng event.key (ý nghĩa phím) hoặc event.code (vị trí vật lý) thay cho keyCode trong mã mới.',
          'Giới hạn: công cụ tra theo bảng tự soạn từ tên phím bạn nhập, không bắt phím bấm trực tiếp trên trang.',
        ].join('\n'))
      }
      if (/^f([1-9]|1[0-2])$/i.test(s)) {
        const n = Number(s.slice(1))
        return ok([`Phím chức năng F${n}`, `event.key: "F${n}"`, `event.code: "F${n}"`, `event.keyCode (cũ): ${111 + n}`].join('\n'))
      }
      if (s.length === 1) {
        const c = s
        let code = 'Không rõ', keyCode = c.toUpperCase().charCodeAt(0)
        if (/[a-zA-Z]/.test(c)) { code = 'Key' + c.toUpperCase(); keyCode = c.toUpperCase().charCodeAt(0) }
        else if (/[0-9]/.test(c)) { code = 'Digit' + c; keyCode = c.charCodeAt(0) }
        return ok([
          `Ký tự: "${c}"`,
          `event.key: "${c}"`,
          `event.code (bàn phím US): "${code}"`,
          `event.keyCode (cũ, đã lỗi thời): ${keyCode}`,
          `Mã Unicode: U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`,
          '',
          'Giới hạn: vị trí phím (code) theo bố cục QWERTY Mỹ; bố cục khác có thể khác. Công cụ không bắt phím bấm trực tiếp.',
        ].join('\n'))
      }
      return loi('Không nhận ra phím này. Thử một ký tự đơn, hoặc tên như Enter, Escape, Space, Tab, ArrowUp, F5.')
    },
  },
  {
    slug: 'lorem-ipsum-generator', name: 'Sinh văn bản mẫu Lorem Ipsum', category: 'Văn bản',
    desc: 'Sinh đoạn văn bản giữ chỗ kiểu Lorem Ipsum theo số đoạn, số câu và độ dài câu tuỳ chọn.',
    keywords: 'lorem ipsum van ban mau placeholder dummy text',
    fields: [
      { key: 'paragraphs', label: 'Số đoạn', type: 'number', default: '3' },
      { key: 'sentences', label: 'Số câu mỗi đoạn', type: 'number', default: '4' },
      { key: 'words', label: 'Số từ trung bình mỗi câu', type: 'number', default: '12' },
      { key: 'classic', label: 'Bắt đầu bằng "Lorem ipsum dolor sit amet…"', type: 'checkbox', default: 'true' },
    ],
    compute: v => {
      const soDoan = kep(soNguyen(v.paragraphs, 3), 1, 50)
      const soCau = kep(soNguyen(v.sentences, 4), 1, 30)
      const soTu = kep(soNguyen(v.words, 12), 3, 60)
      const doan: string[] = []
      for (let p = 0; p < soDoan; p++) {
        const cau: string[] = []
        for (let sIdx = 0; sIdx < soCau; sIdx++) {
          if (p === 0 && sIdx === 0 && bat(v.classic)) {
            cau.push('Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.')
            continue
          }
          const dai = Math.max(3, soTu + Math.floor(Math.random() * 7) - 3)
          const tu = Array.from({ length: dai }, () => ngauNhien(TU_LATIN))
          if (dai > 8 && Math.random() < 0.6) tu[Math.floor(dai / 2)] += ','
          cau.push(tu.join(' ').replace(/^./, c => c.toUpperCase()) + '.')
        }
        doan.push(cau.join(' '))
      }
      return ok(doan.join('\n\n'))
    },
  },
  {
    slug: 'mac-address-generator', name: 'Sinh địa chỉ MAC', category: 'Mạng',
    desc: 'Sinh địa chỉ MAC ngẫu nhiên theo định dạng tuỳ chọn, có thể cố định tiền tố OUI của hãng.',
    keywords: 'mac address generator sinh dia chi mac oui',
    fields: [
      { key: 'count', label: 'Số lượng', type: 'number', default: '5' },
      { key: 'format', label: 'Định dạng', type: 'select', default: 'colon', options: [
        { value: 'colon', label: 'AA:BB:CC:DD:EE:FF' }, { value: 'hyphen', label: 'AA-BB-CC-DD-EE-FF' },
        { value: 'dot', label: 'AABB.CCDD.EEFF' }, { value: 'none', label: 'AABBCCDDEEFF' }] },
      { key: 'prefix', label: 'Tiền tố OUI cố định (6 ký tự hex, để trống = ngẫu nhiên)', type: 'text', placeholder: 'Ví dụ 001B21' },
      { key: 'uppercase', label: 'Chữ hoa', type: 'checkbox', default: 'true' },
    ],
    compute: v => {
      const soLuong = kep(soNguyen(v.count, 5), 1, 200)
      const tienTo = (v.prefix ?? '').replace(/[^0-9a-fA-F]/g, '').toUpperCase()
      if (tienTo && tienTo.length !== 6) return loi('Tiền tố OUI phải đúng 6 ký tự hex (3 byte đầu), ví dụ 001B21.')
      const dong: string[] = []
      for (let i = 0; i < soLuong; i++) {
        const b = randomBytes(6)
        let hex: string
        if (tienTo) hex = tienTo + [...b.slice(3)].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase()
        else {
          b[0] = (b[0]! & 0xfe) | 0x02 // unicast + quản trị cục bộ
          hex = [...b].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase()
        }
        const dinhDang = macDinhDang(hex, v.format || 'colon')
        dong.push(bat(v.uppercase) ? dinhDang : dinhDang.toLowerCase())
      }
      dong.push('', tienTo
        ? 'Địa chỉ dùng tiền tố OUI bạn chỉ định — chỉ dùng cho thử nghiệm, tránh trùng với thiết bị thật của hãng đó.'
        : 'Địa chỉ ngẫu nhiên được đặt bit "quản trị cục bộ" và unicast, phù hợp cho máy ảo/thử nghiệm.')
      return ok(dong.join('\n'))
    },
  },
  {
    slug: 'mac-address-lookup', name: 'Tra hãng sản xuất từ địa chỉ MAC', category: 'Mạng',
    desc: 'Tra tiền tố OUI của địa chỉ MAC trong bảng rút gọn tự soạn gồm các hãng phổ biến.',
    keywords: 'mac address lookup oui hang san xuat vendor tra cuu',
    fields: [
      { key: 'mac', label: 'Địa chỉ MAC', type: 'text', default: 'B8:27:EB:12:34:56', placeholder: 'AA:BB:CC:DD:EE:FF' },
    ],
    compute: v => {
      const hex = chuanHoaMac(v.mac ?? '')
      if (!hex) return loi('Địa chỉ MAC phải gồm 12 ký tự hex, ví dụ B8:27:EB:12:34:56 (dấu : - . đều được).')
      const oui = hex.slice(0, 6)
      const byteDau = parseInt(hex.slice(0, 2), 16)
      const dong = [
        `Địa chỉ MAC: ${macDinhDang(hex, 'colon')}`,
        `Tiền tố OUI: ${macDinhDang(oui + '000000', 'colon').slice(0, 8)} (${oui})`,
        `Phần định danh thiết bị: ${macDinhDang('000000' + hex.slice(6), 'colon').slice(9)}`,
        `Loại: ${byteDau & 1 ? 'multicast (gửi tới một nhóm)' : 'unicast (một thiết bị)'}, ${byteDau & 2 ? 'quản trị cục bộ (địa chỉ tự đặt/ảo hoá)' : 'quản trị toàn cầu (do hãng cấp)'}`,
        '',
      ]
      if (OUI[oui]) dong.push(`🏭 Hãng sản xuất (theo bảng rút gọn): ${OUI[oui]}`)
      else dong.push('Không tìm thấy tiền tố này trong bảng OUI rút gọn của công cụ.')
      dong.push('', 'Giới hạn: bảng tra chỉ gồm vài chục tiền tố phổ biến tự soạn, không phải cơ sở dữ liệu OUI đầy đủ của IEEE; địa chỉ MAC cũng có thể bị thay đổi/ngẫu nhiên hoá (điện thoại hiện đại thường làm vậy khi quét Wi-Fi).')
      return ok(dong.join('\n'))
    },
  },
  {
    slug: 'math-evaluator', name: 'Máy tính biểu thức toán học', category: 'Toán & đo lường',
    desc: 'Tính biểu thức với +, −, ×, ÷, luỹ thừa, giai thừa, hàm lượng giác/logarit và hằng số pi, e, x.',
    keywords: 'math evaluator may tinh bieu thuc toan calculator',
    fields: [
      { key: 'expression', label: 'Biểu thức', type: 'text', default: 'sqrt(3^2 + 4^2) + 2*pi', placeholder: 'Ví dụ: sin(30) + log(1000) - 5!' },
      { key: 'x', label: 'Giá trị của x (nếu biểu thức dùng x)', type: 'number', default: '0' },
      { key: 'angle', label: 'Đơn vị góc cho sin/cos/tan', type: 'select', default: 'deg', options: [
        { value: 'deg', label: 'Độ (°)' }, { value: 'rad', label: 'Radian' }] },
    ],
    compute: v => {
      const bieuThuc = (v.expression ?? '').trim()
      if (!bieuThuc) return loi('Nhập biểu thức, ví dụ sqrt(16) + 2^10.')
      try {
        const ketQua = tinhBieuThuc(bieuThuc, so(v.x), v.angle !== 'rad')
        const dong = [`${bieuThuc} = ${Number.isInteger(ketQua) ? fmt(ketQua, 0) : ketQua.toPrecision(12).replace(/\.?0+$/, '')}`]
        if (!Number.isInteger(ketQua) && Number.isFinite(ketQua)) dong.push(`Làm tròn 6 chữ số thập phân: ${fmt(ketQua, 6)}`)
        if (!Number.isFinite(ketQua)) dong.push('Kết quả không hữu hạn (chia cho 0 hoặc vượt miền xác định).')
        dong.push('', 'Hàm hỗ trợ: sin cos tan asin acos atan sqrt cbrt abs exp ln log log2 floor ceil round min max pow hypot (nhiều đối số ngăn bằng dấu ;). Hằng số: pi, e, tau, x. Giai thừa viết n!.')
        return ok(dong.join('\n'))
      } catch (e) {
        return loi(e instanceof Error ? e.message : 'Biểu thức không hợp lệ.')
      }
    },
  },
  {
    slug: 'meta-tag-generator', name: 'Tạo thẻ meta cho trang web', category: 'Phát triển',
    desc: 'Sinh thẻ meta SEO, Open Graph và Twitter Card từ tiêu đề, mô tả, ảnh chia sẻ của trang.',
    keywords: 'meta tag generator seo open graph twitter card the meta',
    fields: [
      { key: 'title', label: 'Tiêu đề trang', type: 'text', default: 'DiffViet — So sánh file trực tuyến' },
      { key: 'description', label: 'Mô tả ngắn', type: 'textarea', default: 'So sánh văn bản, JSON, CSV và nhiều định dạng khác ngay trong trình duyệt, không tải file lên máy chủ.' },
      { key: 'url', label: 'URL chuẩn (canonical)', type: 'text', placeholder: 'https://example.com/trang' },
      { key: 'image', label: 'URL ảnh chia sẻ (1200×630 khuyến nghị)', type: 'text', placeholder: 'https://example.com/anh-chia-se.png' },
      { key: 'author', label: 'Tác giả', type: 'text', placeholder: 'Tên tác giả' },
      { key: 'keywords', label: 'Từ khoá (ngăn bằng dấu phẩy)', type: 'text', placeholder: 'diff, so sánh file, json' },
      { key: 'type', label: 'Loại nội dung Open Graph', type: 'select', default: 'website', options: [
        { value: 'website', label: 'website' }, { value: 'article', label: 'article (bài viết)' },
        { value: 'product', label: 'product (sản phẩm)' }, { value: 'profile', label: 'profile (hồ sơ)' }] },
      { key: 'theme', label: 'Màu chủ đề trình duyệt', type: 'color', default: '#2563eb' },
      { key: 'robots', label: 'Chỉ thị robots', type: 'select', default: 'index, follow', options: [
        { value: 'index, follow', label: 'index, follow (cho lập chỉ mục)' },
        { value: 'noindex, follow', label: 'noindex, follow' },
        { value: 'noindex, nofollow', label: 'noindex, nofollow (ẩn khỏi tìm kiếm)' }] },
    ],
    compute: v => {
      const tieuDe = (v.title ?? '').trim()
      if (!tieuDe) return loi('Nhập tiêu đề trang.')
      const moTa = (v.description ?? '').trim()
      const dong = [
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        `<title>${esc(tieuDe)}</title>`,
      ]
      if (moTa) dong.push(`<meta name="description" content="${esc(moTa)}">`)
      if ((v.keywords ?? '').trim()) dong.push(`<meta name="keywords" content="${esc(v.keywords!.trim())}">`)
      if ((v.author ?? '').trim()) dong.push(`<meta name="author" content="${esc(v.author!.trim())}">`)
      dong.push(`<meta name="robots" content="${esc(v.robots || 'index, follow')}">`)
      if (v.theme) dong.push(`<meta name="theme-color" content="${esc(v.theme)}">`)
      if ((v.url ?? '').trim()) dong.push(`<link rel="canonical" href="${esc(v.url!.trim())}">`)
      dong.push('', '<!-- Open Graph -->',
        `<meta property="og:type" content="${esc(v.type || 'website')}">`,
        `<meta property="og:title" content="${esc(tieuDe)}">`)
      if (moTa) dong.push(`<meta property="og:description" content="${esc(moTa)}">`)
      if ((v.url ?? '').trim()) dong.push(`<meta property="og:url" content="${esc(v.url!.trim())}">`)
      if ((v.image ?? '').trim()) dong.push(`<meta property="og:image" content="${esc(v.image!.trim())}">`)
      dong.push('', '<!-- Twitter Card -->',
        `<meta name="twitter:card" content="${(v.image ?? '').trim() ? 'summary_large_image' : 'summary'}">`,
        `<meta name="twitter:title" content="${esc(tieuDe)}">`)
      if (moTa) dong.push(`<meta name="twitter:description" content="${esc(moTa)}">`)
      if ((v.image ?? '').trim()) dong.push(`<meta name="twitter:image" content="${esc(v.image!.trim())}">`)
      const canhBao: string[] = []
      if (tieuDe.length > 60) canhBao.push(`Tiêu đề dài ${tieuDe.length} ký tự — kết quả tìm kiếm thường cắt quanh 50–60 ký tự.`)
      if (moTa && (moTa.length < 70 || moTa.length > 160)) canhBao.push(`Mô tả dài ${moTa.length} ký tự — khoảng đẹp thường là 70–160 ký tự.`)
      if (!(v.image ?? '').trim()) canhBao.push('Chưa có ảnh chia sẻ: liên kết đăng lên mạng xã hội sẽ kém nổi bật.')
      if (canhBao.length) dong.push('', '<!-- Gợi ý:', ...canhBao.map(c => '  - ' + c), '-->')
      return ok(dong.join('\n'))
    },
  },
  {
    slug: 'mime-types', name: 'Tra cứu kiểu MIME', category: 'Phát triển',
    desc: 'Tra kiểu MIME theo đuôi file hoặc ngược lại, kèm mô tả tiếng Việt cho các định dạng phổ biến.',
    keywords: 'mime types content-type duoi file dinh dang tra cuu',
    fields: [
      { key: 'search', label: 'Đuôi file hoặc kiểu MIME (để trống xem tất cả)', type: 'text', placeholder: 'png, .docx, image/, json…' },
    ],
    compute: v => {
      const tim = (v.search ?? '').trim().toLowerCase().replace(/^\./, '')
      const loc = MIME.filter(([duoi, mime, moTa]) => !tim || duoi === tim || mime.includes(tim) || moTa.toLowerCase().includes(tim))
      if (!loc.length) return ok('Không tìm thấy trong bảng rút gọn. Thử đuôi file như "png" hoặc một phần MIME như "image/".')
      return ok([`Tìm thấy ${loc.length} mục:`, '',
        ...loc.map(([duoi, mime, moTa]) => `.${duoi.padEnd(6)} ${mime.padEnd(72)} ${moTa}`),
        '', 'Giới hạn: bảng rút gọn tự soạn cho định dạng phổ biến; một số đuôi dùng chung cho nhiều ngữ cảnh (ví dụ .ts).'].join('\n'))
    },
  },
  {
    slug: 'pdf-signature-checker', name: 'Kiểm tra chữ ký số trong PDF', category: 'Văn bản',
    desc: 'Đọc file PDF ngay trên máy để tìm dấu vết chữ ký số (/Sig, /ByteRange) và thông tin người ký.',
    keywords: 'pdf signature checker chu ky so kiem tra ky',
    fields: [
      { key: 'file', label: 'File PDF', type: 'file' },
    ],
    compute: async (_v, file) => {
      if (!file) return loi('Chọn một file PDF để kiểm tra.')
      const dem = new Uint8Array(await file.arrayBuffer())
      let vanBan = ''
      const KHOI = 65536
      for (let i = 0; i < dem.length; i += KHOI) {
        vanBan += String.fromCharCode(...dem.subarray(i, Math.min(i + KHOI, dem.length)))
      }
      if (!vanBan.startsWith('%PDF-')) return loi('File không bắt đầu bằng %PDF- nên có vẻ không phải PDF hợp lệ.')
      const phienBan = vanBan.slice(5, 8)
      const soChuKy = (vanBan.match(/\/Type\s*\/Sig\b/g) ?? []).length
      const khoangByte = [...vanBan.matchAll(/\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g)]
      const layTruong = (ten: string): string[] =>
        [...vanBan.matchAll(new RegExp(`/${ten}\\s*\\(([^)]*)\\)`, 'g'))].map(m => m[1]!)
      const dong = [
        `File: ${file.name} (${fmt(file.size / 1024, 1)} KB), PDF phiên bản ${phienBan}`,
        `Số lần lưu tăng dần (%%EOF): ${(vanBan.match(/%%EOF/g) ?? []).length}`,
        '',
      ]
      if (soChuKy === 0 && khoangByte.length === 0) {
        dong.push('❌ Không tìm thấy dấu vết chữ ký số (/Type /Sig hoặc /ByteRange) trong file.',
          'File có thể chưa được ký, hoặc chữ ký nằm trong luồng đối tượng đã nén (object stream) mà cách quét thô này không thấy.')
      } else {
        dong.push(`✅ Tìm thấy dấu vết chữ ký số: ${soChuKy} đối tượng /Sig, ${khoangByte.length} khoảng /ByteRange.`)
        khoangByte.forEach((m, i) => {
          const [a, b, c, d] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])]
          dong.push(`Chữ ký ${i + 1}: ByteRange [${a} ${b} ${c} ${d}] — vùng ký phủ ${fmt(b + d, 0)}/${fmt(file.size, 0)} byte${c + d === file.size ? ' (tới cuối file)' : ' (có nội dung thêm sau khi ký)'}`)
        })
        const truong: [string, string][] = [['Name', 'Người ký'], ['Reason', 'Lý do ký'], ['Location', 'Địa điểm'], ['ContactInfo', 'Liên hệ'], ['M', 'Thời điểm ký (chuỗi thô)']]
        for (const [ten, nhan] of truong) {
          const giaTri = [...new Set(layTruong(ten))].filter(Boolean)
          if (giaTri.length) dong.push(`${nhan}: ${giaTri.join(' · ')}`)
        }
        const loc = [...new Set([...vanBan.matchAll(/\/SubFilter\s*\/([A-Za-z0-9.]+)/g)].map(m => m[1]!))]
        if (loc.length) dong.push(`Định dạng chữ ký (SubFilter): ${loc.join(', ')}`)
        if (/\/DocMDP/.test(vanBan)) dong.push('Có chứng thực DocMDP (giới hạn thay đổi sau khi ký).')
      }
      dong.push('', 'Giới hạn: công cụ chỉ quét cấu trúc thô của file ngay trên trình duyệt (không tải file đi đâu) và KHÔNG kiểm chứng mật mã — không xác nhận được chữ ký còn nguyên vẹn, chứng thư có tin cậy hay đã hết hạn/thu hồi. Muốn kết luận pháp lý, hãy mở bằng trình đọc PDF có chức năng xác thực chữ ký.')
      return ok(dong.join('\n'))
    },
  },
  {
    slug: 'percentage-calculator', name: 'Máy tính phần trăm', category: 'Toán & đo lường',
    desc: 'Tính phần trăm của một số, tỉ lệ phần trăm, mức tăng/giảm và giá trị sau khi tăng/giảm theo phần trăm.',
    keywords: 'percentage phan tram tinh tang giam ti le',
    fields: [
      { key: 'mode', label: 'Kiểu tính', type: 'select', default: 'of', options: [
        { value: 'of', label: 'A% của B bằng bao nhiêu?' },
        { value: 'what', label: 'A chiếm bao nhiêu % của B?' },
        { value: 'change', label: 'Từ A sang B thay đổi bao nhiêu %?' },
        { value: 'adjust', label: 'A tăng/giảm B% thì thành bao nhiêu?' }] },
      { key: 'a', label: 'Số A', type: 'number', default: '15' },
      { key: 'b', label: 'Số B', type: 'number', default: '200' },
    ],
    compute: v => {
      const a = so(v.a), b = so(v.b)
      const dong: string[] = []
      if (v.mode === 'of') dong.push(`${fmt(a)}% của ${fmt(b)} = ${fmt(a / 100 * b, 6)}`)
      else if (v.mode === 'what') {
        if (b === 0) return loi('Số B phải khác 0 khi tính tỉ lệ.')
        dong.push(`${fmt(a)} chiếm ${fmt(a / b * 100, 4)}% của ${fmt(b)}`)
      } else if (v.mode === 'change') {
        if (a === 0) return loi('Số A (giá trị gốc) phải khác 0 khi tính mức thay đổi.')
        const thayDoi = (b - a) / Math.abs(a) * 100
        dong.push(`Từ ${fmt(a)} sang ${fmt(b)}: ${thayDoi >= 0 ? 'tăng' : 'giảm'} ${fmt(Math.abs(thayDoi), 4)}% (chênh lệch ${fmt(b - a, 6)})`)
      } else {
        dong.push(`${fmt(a)} tăng ${fmt(b)}% = ${fmt(a * (1 + b / 100), 6)}`,
          `${fmt(a)} giảm ${fmt(b)}% = ${fmt(a * (1 - b / 100), 6)}`)
      }
      dong.push('', 'Các cách nhìn khác với cùng hai số:')
      dong.push(`• ${fmt(a)}% của ${fmt(b)} = ${fmt(a / 100 * b, 6)}`)
      if (b !== 0) dong.push(`• ${fmt(a)} / ${fmt(b)} = ${fmt(a / b * 100, 4)}%`)
      if (a !== 0) dong.push(`• Từ ${fmt(a)} sang ${fmt(b)} thay đổi ${fmt((b - a) / Math.abs(a) * 100, 4)}%`)
      return ok(dong.join('\n'))
    },
  },
  {
    slug: 'phone-parser-and-formatter', name: 'Phân tích & định dạng số điện thoại', category: 'Mạng',
    desc: 'Nhận diện mã quốc gia, định dạng E.164/quốc tế/trong nước và đoán nhà mạng Việt Nam theo đầu số.',
    keywords: 'phone parser formatter so dien thoai e164 ma quoc gia nha mang',
    fields: [
      { key: 'phone', label: 'Số điện thoại', type: 'text', default: '0912 345 678', placeholder: '+84 912 345 678 hoặc 0912345678' },
      { key: 'country', label: 'Quốc gia mặc định (khi số không có mã nước)', type: 'select', default: '84', options: [
        { value: '84', label: 'Việt Nam (+84)' }, { value: '1', label: 'Hoa Kỳ/Canada (+1)' },
        { value: '86', label: 'Trung Quốc (+86)' }, { value: '81', label: 'Nhật Bản (+81)' },
        { value: '82', label: 'Hàn Quốc (+82)' }, { value: '66', label: 'Thái Lan (+66)' },
        { value: '65', label: 'Singapore (+65)' }, { value: '61', label: 'Úc (+61)' },
        { value: '44', label: 'Anh (+44)' }, { value: '49', label: 'Đức (+49)' }] },
    ],
    compute: v => tinhDienThoai(v.phone ?? '', v.country || '84'),
  },
  {
    slug: 'qr-code-generator', name: 'Tạo mã QR', category: 'Hình ảnh & media',
    desc: 'Tạo mã QR từ văn bản hoặc liên kết, tuỳ chọn kích thước, màu và mức sửa lỗi.',
    keywords: 'qr code generator tao ma qr lien ket',
    fields: [
      { key: 'text', label: 'Nội dung mã QR', type: 'textarea', default: 'https://example.com', placeholder: 'Liên kết hoặc văn bản bất kỳ' },
      ...truongQr,
    ],
    compute: async v => {
      const noiDung = (v.text ?? '').trim()
      if (!noiDung) return loi('Nhập nội dung cần mã hoá thành QR.')
      try {
        const anh = await taoQr(noiDung, soNguyen(v.size, 320), v.level || 'M', v.dark || '#000000', v.light || '#ffffff')
        return ok(`Mã QR cho nội dung:\n${noiDung}\n\n(Ảnh QR hiển thị bên dưới; thư viện qrcode được tải từ CDN jsDelivr khi dùng.)`,
          { image: anh, download: { name: 'ma-qr.png', href: anh } })
      } catch (e) {
        return loi(e instanceof Error ? e.message : 'Không tạo được mã QR (nội dung có thể quá dài).')
      }
    },
  },
  {
    slug: 'random-port-generator', name: 'Sinh cổng mạng ngẫu nhiên', category: 'Mạng',
    desc: 'Sinh số cổng TCP/UDP ngẫu nhiên trong khoảng tuỳ chọn, tránh các cổng hệ thống quen thuộc.',
    keywords: 'random port generator cong mang ngau nhien tcp udp',
    fields: [
      { key: 'count', label: 'Số lượng cổng', type: 'number', default: '5' },
      { key: 'min', label: 'Cổng nhỏ nhất', type: 'number', default: '1024' },
      { key: 'max', label: 'Cổng lớn nhất', type: 'number', default: '65535' },
      { key: 'avoid', label: 'Tránh cổng dịch vụ quen thuộc (3306, 5432, 6379, 8080…)', type: 'checkbox', default: 'true' },
    ],
    compute: v => {
      const min = kep(soNguyen(v.min, 1024), 0, 65535)
      const max = kep(soNguyen(v.max, 65535), 0, 65535)
      if (max <= min) return loi('Cổng lớn nhất phải lớn hơn cổng nhỏ nhất.')
      const quenThuoc = new Set([21, 22, 23, 25, 53, 80, 110, 143, 443, 465, 587, 993, 995, 1433, 1521, 2049, 3000, 3306, 3389, 4200, 5000, 5173, 5432, 5900, 6379, 8000, 8080, 8443, 8888, 9000, 9090, 9200, 11211, 27017])
      const soLuong = kep(soNguyen(v.count, 5), 1, 100)
      const ketQua = new Set<number>()
      let thu = 0
      while (ketQua.size < soLuong && thu++ < soLuong * 200) {
        const b = randomBytes(2)
        const cong = min + (((b[0]! << 8) | b[1]!) % (max - min + 1))
        if (bat(v.avoid) && quenThuoc.has(cong)) continue
        ketQua.add(cong)
      }
      return ok([
        `Cổng ngẫu nhiên trong khoảng ${min}–${max}:`,
        ...[...ketQua].map(c => String(c)),
        '',
        min < 1024 ? 'Lưu ý: cổng dưới 1024 thường cần quyền quản trị trên Linux/macOS.' : 'Khoảng này nằm ngoài vùng cổng hệ thống (0–1023).',
        'Giới hạn: công cụ chỉ sinh số ngẫu nhiên, không kiểm tra cổng có đang bị chương trình khác chiếm trên máy của bạn hay không.',
      ].join('\n'))
    },
  },
  {
    slug: 'regex-memo', name: 'Sổ tay biểu thức chính quy (Regex)', category: 'Phát triển',
    desc: 'Tra nhanh ký tự đặc biệt, lượng từ, nhóm, lookaround, cờ và ví dụ regex thường dùng.',
    keywords: 'regex memo so tay bieu thuc chinh quy cheat sheet',
    fields: [
      { key: 'group', label: 'Nhóm nội dung', type: 'select', default: '', options: [
        { value: '', label: 'Tất cả' }, { value: 'co-ban', label: 'Ký tự cơ bản' }, { value: 'lap-lai', label: 'Lặp lại & nhóm' },
        { value: 'nhin-truoc', label: 'Lookaround' }, { value: 'co', label: 'Cờ (flags)' }, { value: 'vi-du', label: 'Ví dụ thường dùng' }] },
    ],
    compute: v => ok(v.group && REGEX_MEMO[v.group] ? REGEX_MEMO[v.group]! : Object.values(REGEX_MEMO).join('\n\n')),
  },
  {
    slug: 'regex-tester', name: 'Kiểm tra biểu thức chính quy', category: 'Phát triển',
    desc: 'Thử regex trên văn bản mẫu: xem mọi kết quả khớp, nhóm bắt, vị trí và kết quả thay thế.',
    keywords: 'regex tester kiem tra bieu thuc chinh quy match replace',
    fields: [
      { key: 'pattern', label: 'Mẫu regex', type: 'text', default: '(\\d{2})/(\\d{2})/(\\d{4})', placeholder: 'Ví dụ: \\b\\w+@\\w+\\.\\w+\\b' },
      { key: 'flags', label: 'Cờ (g, i, m, s, u…)', type: 'text', default: 'g', placeholder: 'gim' },
      { key: 'text', label: 'Văn bản thử', type: 'textarea', default: 'Hạn nộp: 19/12/2026, nhắc lại ngày 25/12/2026.' },
      { key: 'replacement', label: 'Chuỗi thay thế (tuỳ chọn, dùng $1 $2…)', type: 'text', placeholder: '$3-$2-$1' },
    ],
    compute: v => {
      const mau = v.pattern ?? ''
      if (!mau) return loi('Nhập mẫu regex.')
      let co = (v.flags ?? 'g').replace(/[^dgimsuvy]/g, '')
      if (!co.includes('g')) co += 'g'
      let re: RegExp
      try { re = new RegExp(mau, co) } catch (e) { return loi(`Regex không hợp lệ: ${e instanceof Error ? e.message : e}`) }
      const vanBan = v.text ?? ''
      const khop = [...vanBan.matchAll(re)]
      const dong = [`Mẫu: /${mau}/${co}`, `Số kết quả khớp: ${khop.length}`, '']
      khop.slice(0, 100).forEach((m, i) => {
        dong.push(`${i + 1}. "${m[0]}" tại vị trí ${m.index}`)
        m.slice(1).forEach((nhom, j) => dong.push(`   Nhóm $${j + 1}: ${nhom === undefined ? '(không khớp)' : `"${nhom}"`}`))
        if (m.groups) Object.entries(m.groups).forEach(([ten, giaTri]) => dong.push(`   Nhóm <${ten}>: ${giaTri === undefined ? '(không khớp)' : `"${giaTri}"`}`))
      })
      if (khop.length > 100) dong.push(`… còn ${khop.length - 100} kết quả nữa.`)
      if ((v.replacement ?? '') !== '') {
        dong.push('', 'Sau khi thay thế:', vanBan.replace(re, v.replacement!))
      }
      // Tô sáng kết quả khớp trong bản xem HTML (đã thoát ký tự).
      let html = '', viTriCuoi = 0
      for (const m of khop.slice(0, 200)) {
        html += esc(vanBan.slice(viTriCuoi, m.index)) + `<mark>${esc(m[0])}</mark>`
        viTriCuoi = m.index + m[0].length
        if (m[0].length === 0) viTriCuoi++
      }
      html += esc(vanBan.slice(viTriCuoi))
      return ok(dong.join('\n'), { html: `<pre style="white-space:pre-wrap;word-break:break-word">${html}</pre>` })
    },
  },
  {
    slug: 'safelink-decoder', name: 'Giải mã liên kết chuyển hướng (SafeLink)', category: 'Mạng',
    desc: 'Bóc lớp chuyển hướng của Outlook SafeLinks, Google, Facebook và các tham số url= để thấy đích thật.',
    keywords: 'safelink decoder giai ma lien ket chuyen huong outlook redirect',
    fields: [
      { key: 'url', label: 'Liên kết cần giải mã', type: 'textarea', placeholder: 'https://nam12.safelinks.protection.outlook.com/?url=https%3A%2F%2Fexample.com&data=…' },
    ],
    compute: v => {
      let hienTai = (v.url ?? '').trim()
      if (!hienTai) return loi('Dán liên kết cần giải mã.')
      const chuoi: string[] = [hienTai]
      const thamSoDich = ['url', 'u', 'target', 'redirect', 'redirect_url', 'redirect_uri', 'next', 'to', 'link', 'href', 'dest', 'destination', 'r']
      for (let vong = 0; vong < 5; vong++) {
        let tiep: string | null = null
        try {
          const u = new URL(hienTai)
          for (const ten of thamSoDich) {
            const giaTri = u.searchParams.get(ten)
            if (giaTri && /^https?:\/\//i.test(giaTri)) { tiep = giaTri; break }
          }
        } catch { /* không phải URL đầy đủ, thử giải mã phần trăm bên dưới */ }
        if (!tiep) {
          try {
            const giaiMa = decodeURIComponent(hienTai)
            if (giaiMa !== hienTai && /^https?:\/\//i.test(giaiMa)) tiep = giaiMa
          } catch { /* chuỗi phần trăm hỏng */ }
        }
        if (!tiep || tiep === hienTai) break
        chuoi.push(tiep)
        hienTai = tiep
      }
      if (chuoi.length === 1) {
        return ok([
          'Không phát hiện lớp chuyển hướng quen thuộc trong liên kết này.',
          '',
          'Liên kết gốc:',
          hienTai,
          '',
          'Công cụ nhận diện tham số url/u/target/redirect… của Outlook SafeLinks, Google /url?q=, Facebook l.facebook.com và mã hoá phần trăm lồng nhau. Liên kết rút gọn (bit.ly…) cần truy cập máy chủ mới biết đích, công cụ không làm việc đó.',
        ].join('\n'))
      }
      return ok([
        `Đã bóc ${chuoi.length - 1} lớp chuyển hướng.`,
        '',
        ...chuoi.map((u, i) => `${i === 0 ? 'Gốc' : i === chuoi.length - 1 ? 'Đích thật' : `Lớp ${i}`}: ${u}`),
        '',
        '⚠️ Trước khi bấm vào đích thật, kiểm tra tên miền có đúng tổ chức bạn mong đợi không — giải mã chỉ cho thấy đích, không đảm bảo đích an toàn.',
      ].join('\n'))
    },
  },
  {
    slug: 'svg-placeholder-generator', name: 'Tạo ảnh giữ chỗ SVG', category: 'Hình ảnh & media',
    desc: 'Sinh ảnh placeholder SVG theo kích thước, màu nền/chữ và nhãn tuỳ chọn để dùng khi dựng giao diện.',
    keywords: 'svg placeholder generator anh giu cho dummy image',
    fields: [
      { key: 'width', label: 'Chiều rộng (px)', type: 'number', default: '600' },
      { key: 'height', label: 'Chiều cao (px)', type: 'number', default: '400' },
      { key: 'text', label: 'Nhãn hiển thị (để trống = kích thước)', type: 'text', placeholder: 'Ảnh sản phẩm' },
      { key: 'bg', label: 'Màu nền', type: 'color', default: '#e5e7eb' },
      { key: 'fg', label: 'Màu chữ', type: 'color', default: '#6b7280' },
    ],
    compute: v => {
      const rong = kep(soNguyen(v.width, 600), 1, 4000)
      const cao = kep(soNguyen(v.height, 400), 1, 4000)
      const nhan = (v.text ?? '').trim() || `${rong} × ${cao}`
      const coChu = Math.max(12, Math.min(rong, cao) / 8)
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${rong}" height="${cao}" viewBox="0 0 ${rong} ${cao}"><rect width="100%" height="100%" fill="${esc(v.bg || '#e5e7eb')}"/><text x="50%" y="50%" font-family="Arial, Helvetica, sans-serif" font-size="${coChu}" fill="${esc(v.fg || '#6b7280')}" text-anchor="middle" dominant-baseline="middle">${esc(nhan)}</text></svg>`
      const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
      return ok([
        `Ảnh giữ chỗ ${rong}×${cao} đã sẵn sàng (xem bên dưới).`,
        '',
        'Mã SVG:',
        svg,
        '',
        'Dùng trực tiếp trong HTML:',
        `<img src="${dataUrl}" alt="${esc(nhan)}" width="${rong}" height="${cao}">`,
      ].join('\n'), { image: dataUrl, download: { name: `placeholder-${rong}x${cao}.svg`, href: dataUrl } })
    },
  },
  {
    slug: 'text-statistics', name: 'Thống kê văn bản', category: 'Văn bản',
    desc: 'Đếm ký tự, từ, câu, đoạn; ước tính thời gian đọc/nói và liệt kê từ xuất hiện nhiều nhất.',
    keywords: 'text statistics thong ke van ban dem tu ky tu word count',
    fields: [
      { key: 'text', label: 'Văn bản', type: 'textarea', default: 'DiffViet giúp so sánh hai phiên bản của cùng một tài liệu. Công cụ chạy ngay trong trình duyệt nên file của bạn không bị tải lên máy chủ.' },
    ],
    compute: v => {
      const vanBan = v.text ?? ''
      if (!vanBan.trim()) return loi('Nhập văn bản cần thống kê.')
      const tu = vanBan.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? []
      const cau = vanBan.split(/[.!?…]+/).map(s => s.trim()).filter(Boolean)
      const doan = vanBan.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean)
      const dong = vanBan.split('\n')
      const tanSuat = new Map<string, number>()
      tu.forEach(t => { const k = t.toLowerCase(); tanSuat.set(k, (tanSuat.get(k) ?? 0) + 1) })
      const phoBien = [...tanSuat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)
      const tuDaiNhat = tu.reduce((dai, t) => (t.length > dai.length ? t : dai), '')
      return ok([
        `Ký tự (kể cả khoảng trắng): ${fmt([...vanBan].length, 0)}`,
        `Ký tự (không tính khoảng trắng): ${fmt([...vanBan.replace(/\s/g, '')].length, 0)}`,
        `Số từ: ${fmt(tu.length, 0)} (từ khác nhau: ${fmt(tanSuat.size, 0)})`,
        `Số câu: ${fmt(cau.length, 0)} · Số đoạn: ${fmt(doan.length, 0)} · Số dòng: ${fmt(dong.length, 0)}`,
        `Trung bình: ${cau.length ? fmt(tu.length / cau.length, 1) : '—'} từ/câu, ${tu.length ? fmt(tu.reduce((t, x) => t + x.length, 0) / tu.length, 1) : '—'} ký tự/từ`,
        `Từ dài nhất: "${tuDaiNhat}" (${tuDaiNhat.length} ký tự)`,
        `Thời gian đọc ước tính: ${demGiay(tu.length / 200 * 60)} (200 từ/phút)`,
        `Thời gian nói ước tính: ${demGiay(tu.length / 130 * 60)} (130 từ/phút)`,
        '',
        'Từ xuất hiện nhiều nhất:',
        ...phoBien.map(([t, n], i) => `${i + 1}. ${t} — ${n} lần`),
      ].join('\n'))
    },
  },
  {
    slug: 'url-encoder', name: 'Mã hoá / giải mã URL', category: 'Mạng',
    desc: 'Mã hoá phần trăm (percent-encoding) hoặc giải mã chuỗi URL, theo thành phần hoặc toàn bộ địa chỉ.',
    keywords: 'url encoder decoder ma hoa giai ma percent encoding',
    fields: [
      { key: 'input', label: 'Chuỗi cần xử lý', type: 'textarea', default: 'https://example.com/tìm kiếm?q=tiếng việt&trang=1' },
      { key: 'mode', label: 'Chế độ', type: 'select', default: 'encode-component', options: [
        { value: 'encode-component', label: 'Mã hoá thành phần (encodeURIComponent)' },
        { value: 'encode-uri', label: 'Mã hoá toàn bộ URL (encodeURI)' },
        { value: 'decode-component', label: 'Giải mã thành phần (decodeURIComponent)' },
        { value: 'decode-uri', label: 'Giải mã toàn bộ URL (decodeURI)' }] },
    ],
    compute: v => {
      const nhap = v.input ?? ''
      if (!nhap) return loi('Nhập chuỗi cần mã hoá hoặc giải mã.')
      try {
        const ketQua = v.mode === 'encode-uri' ? encodeURI(nhap)
          : v.mode === 'decode-component' ? decodeURIComponent(nhap)
          : v.mode === 'decode-uri' ? decodeURI(nhap)
          : encodeURIComponent(nhap)
        return ok(ketQua)
      } catch {
        return loi('Chuỗi chứa mã phần trăm không hợp lệ nên không giải mã được (ví dụ %zz hoặc %E0%A4 thiếu byte).')
      }
    },
  },
  {
    slug: 'url-parser', name: 'Phân tích URL', category: 'Mạng',
    desc: 'Tách URL thành giao thức, máy chủ, cổng, đường dẫn, tham số truy vấn và phần neo.',
    keywords: 'url parser phan tich dia chi query string tham so',
    fields: [
      { key: 'url', label: 'URL', type: 'textarea', default: 'https://user@example.com:8080/duong/dan/trang?tu-khoa=ti%E1%BA%BFng+vi%E1%BB%87t&trang=2#muc-luc' },
    ],
    compute: v => {
      const nhap = (v.url ?? '').trim()
      if (!nhap) return loi('Nhập URL cần phân tích.')
      let u: URL
      try { u = new URL(nhap) } catch { return loi('URL không hợp lệ. Cần dạng đầy đủ kèm giao thức, ví dụ https://example.com/duong?x=1') }
      const dong = [
        `Toàn bộ URL: ${u.href}`,
        `Giao thức: ${u.protocol.replace(':', '')}`,
        `Máy chủ (host): ${u.host}`,
        `Tên miền: ${u.hostname}`,
        `Cổng: ${u.port || '(mặc định của giao thức)'}`,
        `Đường dẫn: ${u.pathname}`,
        `Đường dẫn đã giải mã: ${(() => { try { return decodeURIComponent(u.pathname) } catch { return u.pathname } })()}`,
      ]
      if (u.username) dong.push(`Tên đăng nhập nhúng: ${u.username}${u.password ? ' (có mật khẩu nhúng — không nên chia sẻ URL này)' : ''}`)
      if (u.hash) dong.push(`Phần neo (hash): ${u.hash}`)
      const thamSo = [...u.searchParams.entries()]
      dong.push('', thamSo.length ? `Tham số truy vấn (${thamSo.length}):` : 'Không có tham số truy vấn.')
      thamSo.forEach(([ten, giaTri]) => dong.push(`• ${ten} = ${giaTri}`))
      dong.push('', `Origin: ${u.origin}`)
      return ok(dong.join('\n'))
    },
  },
  {
    slug: 'user-agent-parser', name: 'Phân tích User-Agent', category: 'Mạng',
    desc: 'Nhận diện trình duyệt, hệ điều hành, loại thiết bị và bot từ chuỗi User-Agent.',
    keywords: 'user agent parser phan tich trinh duyet he dieu hanh bot',
    fields: [
      { key: 'ua', label: 'Chuỗi User-Agent (để trống = của trình duyệt này)', type: 'textarea', placeholder: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) …' },
    ],
    compute: v => {
      const ua = (v.ua ?? '').trim() || (typeof navigator !== 'undefined' ? navigator.userAgent : '')
      if (!ua) return loi('Nhập chuỗi User-Agent cần phân tích.')
      return ok(phanTichUa(ua))
    },
  },
  {
    slug: 'wifi-qr-code-generator', name: 'Tạo mã QR Wi-Fi', category: 'Mạng',
    desc: 'Tạo mã QR để điện thoại quét là kết nối Wi-Fi, không cần gõ mật khẩu.',
    keywords: 'wifi qr code generator ma qr wifi ket noi mang',
    fields: [
      { key: 'ssid', label: 'Tên mạng Wi-Fi (SSID)', type: 'text', default: 'WiFi-Nha-Minh' },
      { key: 'password', label: 'Mật khẩu Wi-Fi', type: 'password', placeholder: 'Mật khẩu mạng' },
      { key: 'security', label: 'Kiểu bảo mật', type: 'select', default: 'WPA', options: [
        { value: 'WPA', label: 'WPA/WPA2/WPA3' }, { value: 'WEP', label: 'WEP (cũ)' }, { value: 'nopass', label: 'Không mật khẩu (mạng mở)' }] },
      { key: 'hidden', label: 'Mạng ẩn (không phát tên)', type: 'checkbox', default: 'false' },
      ...truongQr,
    ],
    compute: async v => {
      const ssid = (v.ssid ?? '').trim()
      if (!ssid) return loi('Nhập tên mạng Wi-Fi (SSID).')
      const baoMat = v.security || 'WPA'
      const matKhau = v.password ?? ''
      if (baoMat !== 'nopass' && !matKhau) return loi('Nhập mật khẩu Wi-Fi, hoặc chọn kiểu bảo mật "Không mật khẩu".')
      const thoat = (s: string): string => s.replace(/([\\;,:"'])/g, '\\$1')
      const noiDung = `WIFI:T:${baoMat};S:${thoat(ssid)};${baoMat === 'nopass' ? '' : `P:${thoat(matKhau)};`}${bat(v.hidden) ? 'H:true;' : ''};`
      try {
        const anh = await taoQr(noiDung, soNguyen(v.size, 320), v.level || 'M', v.dark || '#000000', v.light || '#ffffff')
        return ok([
          `Mã QR Wi-Fi cho mạng "${ssid}" (${baoMat}${bat(v.hidden) ? ', mạng ẩn' : ''}) đã sẵn sàng bên dưới.`,
          'Quét bằng camera điện thoại để kết nối. Lưu ý: mã QR chứa mật khẩu ở dạng đọc được — chỉ chia sẻ với người bạn tin cậy.',
        ].join('\n'), { image: anh, download: { name: 'qr-wifi.png', href: anh } })
      } catch (e) {
        return loi(e instanceof Error ? e.message : 'Không tạo được mã QR Wi-Fi.')
      }
    },
  },
  {
    slug: 'camera-recorder', name: 'Quay video bằng camera', category: 'Hình ảnh & media',
    desc: 'Hướng dẫn quay/ghi hình bằng camera của thiết bị ngay trong trình duyệt và các giới hạn hiện tại.',
    keywords: 'camera recorder quay video ghi hinh webcam mediarecorder',
    fields: [],
    actionLabel: 'Xem hướng dẫn',
    compute: () => ok([
      'Quay video bằng camera trong trình duyệt hoạt động như sau:',
      '',
      '1. Trang web xin quyền camera/micro qua navigator.mediaDevices.getUserMedia() — trình duyệt sẽ hiện hộp hỏi quyền, bạn có thể từ chối bất cứ lúc nào.',
      '2. Luồng hình hiển thị trong thẻ <video> để xem trước.',
      '3. MediaRecorder ghi luồng thành file WebM (hoặc MP4 trên Safari mới), dừng ghi thì tạo liên kết tải xuống từ Blob trong bộ nhớ.',
      '4. Toàn bộ quá trình diễn ra trên máy của bạn; video không tự tải lên máy chủ nào.',
      '',
      'Giới hạn hiện tại của công cụ này:',
      '• Khung công cụ chung chỉ hiển thị kết quả tĩnh (văn bản/ảnh/HTML), chưa gắn được nút bấm và thẻ video tương tác kèm script, nên chưa quay trực tiếp tại đây được.',
      '• Tính năng camera cần trang chạy qua HTTPS (hoặc localhost) và người dùng cấp quyền.',
      '• Định dạng file ghi được phụ thuộc trình duyệt: Chrome/Edge/Firefox thường là WebM, Safari là MP4.',
      '',
      'Nếu cần quay ngay, hãy dùng ứng dụng Camera của hệ điều hành; tính năng quay trong trang sẽ được bổ sung khi giao diện công cụ hỗ trợ thành phần tương tác riêng.',
    ].join('\n')),
  },
  {
    slug: 'typing-svg-generator', name: 'Tạo SVG chữ gõ (typing animation)', category: 'Hình ảnh & media',
    desc: 'Tạo ảnh SVG động gõ từng dòng chữ như đang đánh máy để nhúng vào README GitHub hoặc trang web; xem trước trực tiếp, tải SVG và copy markdown.',
    keywords: 'typing svg animation chu go readme github banner dong',
    actionLabel: 'Tạo SVG',
    fields: [
      { key: 'lines', label: 'Các dòng chữ (mỗi dòng một câu)', type: 'textarea', default: 'Xin chào, tôi là Walter\nTôi xây dựng DiffViet\nSo sánh file ngay trong trình duyệt' },
      { key: 'font', label: 'Font chữ', type: 'select', default: 'monospace', options: [
        { value: 'monospace', label: 'Monospace (mặc định)' },
        { value: 'Fira Code, monospace', label: 'Fira Code' },
        { value: 'JetBrains Mono, monospace', label: 'JetBrains Mono' },
        { value: 'Arial, Helvetica, sans-serif', label: 'Arial' },
        { value: 'Georgia, serif', label: 'Georgia' },
      ] },
      { key: 'size', label: 'Cỡ chữ (px)', type: 'number', default: '24' },
      { key: 'color', label: 'Màu chữ', type: 'color', default: '#0d9488' },
      { key: 'bg', label: 'Màu nền', type: 'color', default: '#ffffff' },
      { key: 'transparent', label: 'Nền trong suốt', type: 'checkbox', default: 'true' },
      { key: 'speed', label: 'Tốc độ gõ (ms/ký tự)', type: 'number', default: '70' },
      { key: 'pause', label: 'Dừng giữa các dòng (ms)', type: 'number', default: '1200' },
      { key: 'center', label: 'Căn giữa', type: 'checkbox', default: 'true' },
      { key: 'width', label: 'Chiều rộng (px)', type: 'number', default: '640' },
      { key: 'height', label: 'Chiều cao (px)', type: 'number', default: '60' },
    ],
    compute: v => {
      const lines = (v.lines ?? '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 10)
      if (!lines.length) return loi('Nhập ít nhất một dòng chữ.')
      const size = kep(soNguyen(v.size, 24), 8, 120)
      const width = kep(soNguyen(v.width, 640), 100, 2000)
      const height = kep(soNguyen(v.height, 60), 24, 600)
      const speed = kep(soNguyen(v.speed, 70), 10, 1000)
      const pause = kep(soNguyen(v.pause, 1200), 0, 10000)
      const center = bat(v.center)
      const font = (v.font || 'monospace').replace(/[<>"']/g, '')
      const color = /^#[0-9a-fA-F]{6}$/.test(v.color || '') ? v.color! : '#0d9488'
      const bg = /^#[0-9a-fA-F]{6}$/.test(v.bg || '') ? v.bg! : '#ffffff'
      const charW = size * 0.6
      const spans = lines.map(line => ({ line, typeMs: Math.max(speed, line.length * speed) }))
      const total = spans.reduce((sum, x) => sum + x.typeMs + pause, 0)
      let cursor = 0
      const parts: string[] = []
      spans.forEach(({ line, typeMs }, i) => {
        const textW = Math.min(width - 16, line.length * charW)
        const x = center ? (width - textW) / 2 : 8
        const start = cursor
        const typed = start + typeMs
        const end = typed + pause
        cursor = end
        const f = (ms: number) => Math.min(1, Math.max(0, ms / total)).toFixed(5)
        const y = height / 2
        parts.push(
          `<clipPath id="c${i}"><rect x="${x.toFixed(1)}" y="0" width="0" height="${height}">`
          + `<animate attributeName="width" values="0;0;${textW.toFixed(1)};${textW.toFixed(1)};0" keyTimes="0;${f(start)};${f(typed)};${f(end)};1" dur="${total}ms" repeatCount="indefinite"/>`
          + `</rect></clipPath>`
          + `<g clip-path="url(#c${i})" opacity="0">`
          + `<animate attributeName="opacity" values="0;0;1;1;0;0" keyTimes="0;${f(start)};${f(start + 1)};${f(end - 1)};${f(end)};1" dur="${total}ms" repeatCount="indefinite"/>`
          + `<text x="${x.toFixed(1)}" y="${y}" font-family="${esc(font)}" font-size="${size}" fill="${color}" dominant-baseline="middle" xml:space="preserve">${esc(line)}</text>`
          + `<rect x="${x.toFixed(1)}" y="${(y - size / 2).toFixed(1)}" width="${Math.max(2, size / 10).toFixed(1)}" height="${size}" fill="${color}">`
          + `<animate attributeName="x" values="${x.toFixed(1)};${x.toFixed(1)};${(x + textW).toFixed(1)};${(x + textW).toFixed(1)};${x.toFixed(1)}" keyTimes="0;${f(start)};${f(typed)};${f(end)};1" dur="${total}ms" repeatCount="indefinite"/>`
          + `<animate attributeName="opacity" values="1;0;1" dur="800ms" repeatCount="indefinite"/>`
          + `</rect></g>`,
        )
      })
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(lines.join(' '))}">`
        + (bat(v.transparent) ? '' : `<rect width="100%" height="100%" fill="${bg}"/>`)
        + parts.join('') + `</svg>`
      const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
      return ok([
        `SVG chữ gõ ${lines.length} dòng, vòng lặp ${(total / 1000).toFixed(1)} giây — xem trước bên dưới, sửa nội dung là cập nhật ngay.`,
        '',
        'Nhúng vào README (lưu file typing.svg vào repo rồi dán):',
        `![Typing SVG](typing.svg)`,
        '',
        'Hoặc nhúng thẳng bằng data URI trong HTML:',
        `<img src="${dataUrl}" alt="Typing SVG" width="${width}" height="${height}">`,
        '',
        'Mã SVG:',
        svg,
      ].join('\n'), { image: dataUrl, download: { name: 'typing.svg', href: dataUrl } })
    },
  },
]
