// قراءة وكتابة CSV وExcel وWord وPDF داخل المتصفح، دون مكتبات ودون حمل على الخادم.
import { pdfFromJpegs } from './pdf.js'

const enc = new TextEncoder(), dec = new TextDecoder()
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0 })
const crc32 = b => { let c = -1; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0 }

/** ملف ZIP دون ضغط: يكفي لملفات Office. */
export function zip(files, type) {
  const parts = [], central = []
  let at = 0
  const le = (...fields) => { const b = []; for (const [v, n] of fields) for (let i = 0; i < n; i++) b.push((v >>> (8 * i)) & 255); return new Uint8Array(b) }
  for (const [name, content] of Object.entries(files)) {
    const n = enc.encode(name), data = typeof content === 'string' ? enc.encode(content) : content, crc = crc32(data)
    const head = le([0x04034b50, 4], [20, 2], [0x800, 2], [0, 2], [0, 4], [crc, 4], [data.length, 4], [data.length, 4], [n.length, 2], [0, 2])
    central.push(le([0x02014b50, 4], [20, 2], [20, 2], [0x800, 2], [0, 2], [0, 4], [crc, 4], [data.length, 4], [data.length, 4], [n.length, 2], [0, 2], [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]), n)
    parts.push(head, n, data); at += head.length + n.length + data.length
  }
  const size = central.reduce((s, b) => s + b.length, 0), count = Object.keys(files).length
  return new Blob([...parts, ...central, le([0x06054b50, 4], [0, 4], [count, 2], [count, 2], [size, 4], [at, 4], [0, 2])], { type })
}
export async function unzip(buffer, wanted) {
  const b = new Uint8Array(buffer), v = new DataView(buffer), out = {}
  let end = b.length - 22
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw Error('الملف تالف')
  let p = v.getUint32(end + 16, true)
  for (let i = v.getUint16(end + 10, true); i > 0; i--) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), real = v.getUint32(p + 24, true)
    const n = v.getUint16(p + 28, true), extra = v.getUint16(p + 30, true), note = v.getUint16(p + 32, true), local = v.getUint32(p + 42, true)
    const name = dec.decode(b.subarray(p + 46, p + 46 + n))
    if (wanted(name)) {
      if (real > 30e6) throw Error('الملف كبير جدًا')
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true), raw = b.subarray(start, start + size)
      out[name] = method === 0 ? raw : new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())
    }
    p += 46 + n + extra + note
  }
  return out
}

export function parseCsv(text) {
  text = text.replace(/^﻿/, '')
  const first = text.split('\n')[0], sep = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0]
  const rows = []; let row = [], cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else quoted = false } else cell += c }
    else if (c === '"' && !cell) quoted = true
    else if (c === sep) { row.push(cell); cell = '' }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row) }
  return rows.filter(r => r.some(v => v.trim()))
}
const xml = bytes => new DOMParser().parseFromString(dec.decode(bytes), 'application/xml')
const tags = (node, name) => [...node.getElementsByTagNameNS('*', name)]
/** صفوف أول ورقة في Excel (ومنه تصدير ردود Google Forms). */
export async function readXlsx(buffer) {
  const f = await unzip(buffer, n => n === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n))
  const sheet = Object.keys(f).filter(n => n.includes('worksheets')).sort((a, b) => a.length - b.length || a.localeCompare(b))[0]
  if (!sheet) throw Error('لم نجد ورقة في الملف')
  const shared = f['xl/sharedStrings.xml'] ? tags(xml(f['xl/sharedStrings.xml']), 'si').map(si => tags(si, 't').map(t => t.textContent).join('')) : []
  return tags(xml(f[sheet]), 'row').map(row => {
    const out = []
    tags(row, 'c').forEach((c, i) => {
      const ref = /^[A-Z]+/.exec(c.getAttribute('r') || '')?.[0]
      const col = ref ? [...ref].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : i
      const t = c.getAttribute('t'), v = tags(c, 'v')[0]?.textContent ?? ''
      out[col] = t === 's' ? shared[+v] ?? '' : t === 'inlineStr' ? tags(c, 't').map(x => x.textContent).join('') : v
    })
    return Array.from(out, x => x ?? '')
  }).filter(r => r.some(v => v.trim()))
}
export async function readTable(file) {
  if (file.size > 5 * 1024 * 1024) throw Error('حجم الملف أكبر من ٥ ميجابايت')
  const buffer = await file.arrayBuffer()
  if (/\.xlsx$/i.test(file.name)) return readXlsx(buffer)
  if (!/\.(csv|txt|tsv)$/i.test(file.name)) throw Error('الملف يجب أن يكون CSV أو Excel (xlsx)')
  try { return parseCsv(new TextDecoder('utf-8', { fatal: true }).decode(buffer)) }
  catch { return parseCsv(new TextDecoder('windows-1256').decode(buffer)) }  // حفظ Excel العربي القديم
}
/** تاريخ Excel رقم أيام من 1899-12-30. */
export const asDate = v => /^\d{5}(\.\d+)?$/.test(v) ? new Date(Date.UTC(1899, 11, 30) + Math.floor(+v) * 86400000).toISOString().slice(0, 10) : String(v).trim().replaceAll('/', '-')
export const guess = (header, words) => header.findIndex(h => words.some(w => h.trim().toLowerCase().includes(w)))

const esc = s => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
export function csv(header, rows) {
  const cell = v => { let s = String(v ?? ''); if (/^\s*[=+\-@\t\r\n＝＋－＠]/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s }
  return new Blob(['﻿' + [header, ...rows].map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' })
}
export function xlsx(sheets) {
  const col = i => (i >= 26 ? col(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + i % 26)
  const sheet = s => `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0" rightToLeft="1"/></sheetViews><sheetData>${
    [s.header, ...s.rows].map((r, y) => `<row r="${y + 1}">${r.map((v, x) => typeof v === 'number' ? `<c r="${col(x)}${y + 1}"><v>${v}</v></c>` : `<c r="${col(x)}${y + 1}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const files = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`,
  }
  sheets.forEach((s, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = sheet(s) })
  return zip(files, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
}
export function docx(title, header, rows) {
  const p = (text, bold, size = 20) => `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:rPr><w:rtl/>${bold ? '<w:b/><w:bCs/>' : ''}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`
  const tr = (r, bold) => `<w:tr>${r.map(v => `<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/></w:tcPr>${p(v, bold, 18)}</w:tc>`).join('')}</w:tr>`
  const borders = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4" w:color="999999"/>`).join('')
  const body = `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${p(title, true, 28)}<w:tbl><w:tblPr><w:bidiVisual/><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${borders}</w:tblBorders></w:tblPr>${tr(header, true)}${rows.map(r => tr(r)).join('')}</w:tbl><w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/></w:sectPr></w:body></w:document>`
  return zip({
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/document.xml': body,
  }, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
}
/** جدول مرسوم على canvas ليشكّل المتصفح العربية، صفحة لكل 28 سطرًا. */
export async function pdfTable(title, header, rows) {
  if (rows.length > 1400) throw Error('PDF للجداول حتى ١٤٠٠ سطر. استخدموا Excel لأكثر من ذلك')
  if (header.length > 9) throw Error('PDF يتسع لتسعة أعمدة. قللوا الأعمدة أو استخدموا Excel')
  await document.fonts.load('700 20px Almarai', 'نسج').catch(() => {})
  const W = 1754, H = 1240, M = 60, PER = 28, canvas = document.createElement('canvas'), pages = []
  canvas.width = W; canvas.height = H
  const g = canvas.getContext('2d'), width = (W - 2 * M) / header.length
  const fit = (s, max) => { s = String(s ?? ''); if (g.measureText(s).width <= max) return s; while (s && g.measureText(s + '…').width > max) s = s.slice(0, -1); return s + '…' }
  for (let at = 0; at === 0 || at < rows.length; at += PER) {
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H)
    g.direction = 'rtl'; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillStyle = '#4a1528'
    g.font = '700 30px Almarai, Tahoma, sans-serif'; g.fillText(title, W - M, 60)
    ;[header, ...rows.slice(at, at + PER)].forEach((r, y) => {
      const top = 100 + y * 37
      if (!y) { g.fillStyle = '#f3e3e8'; g.fillRect(M, top, W - 2 * M, 37) }
      g.strokeStyle = '#ccc'; g.strokeRect(M, top, W - 2 * M, 37)
      g.font = `${y ? 400 : 700} 18px Almarai, Tahoma, sans-serif`; g.fillStyle = '#1a1014'
      r.forEach((v, x) => g.fillText(fit(v, width - 16), W - M - x * width - 8, top + 19))
    })
    const data = await new Promise((ok, no) => canvas.toBlob(b => b ? ok(b.arrayBuffer()) : no(Error('تعذر تجهيز الصفحة')), 'image/jpeg', 0.85))
    pages.push({ data: new Uint8Array(data), width: W, height: H })
    await new Promise(r => setTimeout(r))
  }
  return pdfFromJpegs(pages)
}
