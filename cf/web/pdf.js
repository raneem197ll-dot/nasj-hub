// توليد الشهادات في المتصفح: كل شهادة تُرسم على canvas (فيشكّل المتصفح العربية صحيحًا) ثم تُضم صورًا في ملف PDF.
import qrcode from './vendor/qrcode.js'

export function pdfFromJpegs(pages) {
  const enc = new TextEncoder(), parts = [], offsets = []
  let size = 0
  const push = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length }
  const obj = (n, head, stream) => { offsets[n] = size; push(`${n} 0 obj\n${head}\n`); if (stream) { push('stream\n'); push(stream); push('\nendstream\n') } push('endobj\n') }
  push('%PDF-1.4\n')
  obj(1, '<</Type/Catalog/Pages 2 0 R>>')
  obj(2, `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`)
  pages.forEach((p, i) => {
    const n = 3 + i * 3, W = 842, H = Math.round(842 * p.height / p.width * 100) / 100
    obj(n, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</XObject<</I ${n + 2} 0 R>>>>/Contents ${n + 1} 0 R>>`)
    const draw = enc.encode(`q ${W} 0 0 ${H} 0 0 cm /I Do Q`)
    obj(n + 1, `<</Length ${draw.length}>>`, draw)
    obj(n + 2, `<</Type/XObject/Subtype/Image/Width ${p.width}/Height ${p.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${p.data.length}>>`, p.data)
  })
  const xref = size, total = 3 + pages.length * 3
  push(`xref\n0 ${total}\n0000000000 65535 f \n`)
  for (let n = 1; n < total; n++) push(String(offsets[n]).padStart(10, '0') + ' 00000 n \n')
  push(`trailer\n<</Size ${total}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`)
  return new Blob(parts, { type: 'application/pdf' })
}

const FONT = 'Almarai, "Reem Kufi", Tahoma, sans-serif'
export async function loadTemplate(url) {
  if (!url) return null
  const r = await fetch(url, { cache: 'no-store' })
  if (!r.ok) throw Error('تعذر تحميل القالب. أعيدوا المحاولة.')
  if (!(r.headers.get('content-type') || '').startsWith('image/')) throw Error('القالب ليس صورة. ارفعوا قالبًا بصيغة PNG أو JPG.')
  return createImageBitmap(await r.blob())
}
/** canvas واحد يعاد استعماله لكل الأسماء حتى لا تمتلئ ذاكرة الجوال. */
export function draw(canvas, { name, token, title, club, program = '', date = '', template, layout, verifyBase }) {
  const w = template ? Math.min(template.width, 2000) : 1754, h = template ? Math.round(template.height * w / template.width) : 1240
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
  const g = canvas.getContext('2d'), k = w / 842
  const text = (s, x, y, size, color, weight = 700) => {
    g.font = `${weight} ${size * k}px ${FONT}`; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl'
    g.fillText(s, x, y, w * 0.9)
  }
  g.fillStyle = '#fffdf9'; g.fillRect(0, 0, w, h)
  if (template) g.drawImage(template, 0, 0, w, h)
  else {
    g.strokeStyle = '#6d1f35'; g.lineWidth = 3 * k; g.strokeRect(24 * k, 24 * k, w - 48 * k, h - 48 * k)
    text(title, w / 2, h * 0.24, 34, '#6d1f35')
    text('يشهد ' + club + ' بأن', w / 2, h * 0.38, 18, '#4a3b42', 400)
    if (program && !layout.fields?.some(f => f.key === 'program')) text(program, w / 2, h * 0.66, 20, '#4a3b42', 700)
    if (date && !layout.fields?.some(f => f.key === 'date')) text(date, w / 2, h * 0.74, 14, '#4a3b42', 400)
  }
  const values = { title, program, date, club }
  for (const f of layout.fields || []) if (values[f.key]) text(values[f.key], w * f.x / 100, h * f.y / 100, f.size, layout.color)
  text(name, w * layout.x / 100, h * layout.y / 100, layout.size, layout.color)
  if (token) {
    const qr = qrcode(0, 'M'); qr.addData(verifyBase + token); qr.make()
    const n = qr.getModuleCount(), cell = Math.max(2, Math.floor(92 * k / n)), side = n * cell, x = 34 * k, y = h - side - 58 * k
    g.fillStyle = '#fff'; g.fillRect(x - cell * 3, y - cell * 3, side + cell * 6, side + cell * 6)
    g.fillStyle = '#000'
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect(x + c * cell, y + r * cell, cell, cell)
    g.font = `400 ${7 * k}px monospace`; g.direction = 'ltr'; g.textAlign = 'left'; g.fillStyle = '#000'
    g.fillText(token.slice(0, 16), x, y + side + 16 * k)
  }
}
const jpeg = canvas => new Promise((ok, no) => canvas.toBlob(b => b ? b.arrayBuffer().then(a => ok(new Uint8Array(a))) : no(Error('تعذر تجهيز الصفحة على هذا الجهاز')), 'image/jpeg', 0.9))
export function save(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
/** ملف لكل 100 شهادة، مع إفساح المجال للواجهة بين الصفحات وإمكانية الإلغاء. */
export async function build(batch, items, { onProgress = () => {}, cancelled = () => false } = {}) {
  await document.fonts.load('700 40px Almarai', 'نسج').catch(() => {})
  const template = await loadTemplate(batch.template), canvas = document.createElement('canvas'), files = []
  let pages = []
  for (let i = 0; i < items.length; i++) {
    if (cancelled()) return []
    draw(canvas, { ...items[i], title: batch.title, club: batch.club, program: batch.program, date: batch.date, template, layout: batch.layout, verifyBase: batch.verifyBase })
    pages.push({ data: await jpeg(canvas), width: canvas.width, height: canvas.height })
    if (pages.length === 100 || i === items.length - 1) { files.push(pdfFromJpegs(pages)); pages = [] }
    onProgress(i + 1, items.length)
    if (i % 5 === 4) await new Promise(r => setTimeout(r))
  }
  return files
}
