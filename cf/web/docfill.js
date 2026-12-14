// تعبئة قالب Word: تُستبدل العلامات {{…}} مع الحفاظ على تنسيق القالب، ولا تُنفَّذ أي شيفرة منه.
import { unzip, zip } from './sheet.js'

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const enc = new TextEncoder(), dec = new TextDecoder()
export const esc = v => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const run = (text, bold, size) => `<w:r><w:rPr><w:rtl/>${bold ? '<w:b/><w:bCs/>' : ''}${size ? `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>` : ''}</w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`
export const para = (text, bold, size) => `<w:p><w:pPr><w:bidi/></w:pPr>${run(text, bold, size)}</w:p>`
const BORDERS = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4" w:color="999999"/>`).join('')
export const tableXml = (header, rows) => {
  const tr = (r, bold) => `<w:tr>${r.map(v => `<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/></w:tcPr>${para(v, bold, 20)}</w:tc>`).join('')}</w:tr>`
  // فقرة بعد الجدول: Word يشترطها داخل الخلايا وفي آخر المستند
  return `<w:tbl><w:tblPr><w:bidiVisual/><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${BORDERS}</w:tblBorders></w:tblPr>${tr(header, true)}${rows.map(r => tr(r)).join('')}</w:tbl><w:p/>`
}
const picture = (rid, n, cx, cy) => `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${900 + n}" name="photo${n}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${900 + n}" name="photo${n}.jpg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip xmlns:r="${REL}" r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`

const paragraphOf = node => { for (let n = node.parentNode; n; n = n.parentNode) if (n.localName === 'p' && n.namespaceURI === W) return n }
function fragment(doc, xml) {
  const root = new DOMParser().parseFromString(`<root xmlns:w="${W}">${xml}</root>`, 'application/xml').documentElement
  return [...root.childNodes].map(n => doc.importNode(n, true))
}
function setText(node, text) {
  const [first, ...rest] = text.split('\n')
  node.textContent = first; node.setAttribute('xml:space', 'preserve')
  let after = node
  for (const line of rest) {
    const br = node.ownerDocument.createElementNS(W, 'w:br'), t = node.ownerDocument.createElementNS(W, 'w:t')
    t.textContent = line; t.setAttribute('xml:space', 'preserve')
    after.parentNode.insertBefore(br, after.nextSibling); br.parentNode.insertBefore(t, br.nextSibling); after = t
  }
}
function fillPart(xml, values, blocks, missing) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length) throw Error('القالب تالف أو غير مدعوم')
  for (const p of [...doc.getElementsByTagNameNS(W, 'p')]) {
    const nodes = [...p.getElementsByTagNameNS(W, 't')].filter(t => paragraphOf(t) === p)
    const full = nodes.map(n => n.textContent).join('')
    if (!full.includes('{{')) continue
    const alone = /^\s*\{\{\s*([^{}]+?)\s*\}\}\s*$/.exec(full)
    if (alone && Object.hasOwn(blocks, alone[1])) {
      for (const n of fragment(doc, blocks[alone[1]])) p.parentNode.insertBefore(n, p)
      // خلية الجدول لا تبقى بلا فقرة
      p.parentNode.removeChild(p)
      continue
    }
    const found = [...full.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)]
    // من الآخر إلى الأول حتى لا تتحرك المواضع. العلامة قد تكون مقسومة على عدة أجزاء
    for (const m of found.reverse()) {
      if (!Object.hasOwn(values, m[1])) { missing.add(m[1]); continue }
      let at = 0
      const start = m.index, end = start + m[0].length
      const spans = nodes.map(n => { const from = at; at += n.textContent.length; return { n, from, to: at } }).filter(s => s.to > start && s.from < end)
      spans.forEach((s, i) => {
        const text = s.n.textContent, head = text.slice(0, Math.max(0, start - s.from)), tail = text.slice(Math.min(text.length, end - s.from))
        s.n.textContent = i ? tail : head + String(values[m[1]]) + tail
        s.n.setAttribute('xml:space', 'preserve')
      })
    }
    for (const n of nodes) if (n.textContent.includes('\n')) setText(n, n.textContent)
  }
  return new XMLSerializer().serializeToString(doc)
}

/** values: نصوص. blocks: XML جاهز يحل محل فقرة العلامة. photos: [{bytes,width,height}] */
export async function fill(buffer, values, blocks, photos = []) {
  const files = await unzip(buffer, () => true), missing = new Set()
  if (!files['word/document.xml']) throw Error('ليس ملف Word صالحًا')
  if (Object.keys(files).some(n => /vbaProject\.bin$/i.test(n))) throw Error('القوالب ذات الماكرو غير مقبولة')
  let relations = dec.decode(files['word/_rels/document.xml.rels'] ?? enc.encode('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>'))
  const pictures = photos.map((photo, i) => {
    const rid = 'rIdNasj' + (i + 1), cx = Math.round(Math.min(5.6e6, photo.width * 9525)), cy = Math.round(cx * photo.height / photo.width)
    files[`word/media/nasj${i + 1}.jpg`] = photo.bytes
    relations = relations.replace('</Relationships>', `<Relationship Id="${rid}" Type="${REL}/image" Target="media/nasj${i + 1}.jpg"/></Relationships>`)
    return picture(rid, i + 1, cx, cy)
  })
  if (photos.length) {
    files['word/_rels/document.xml.rels'] = enc.encode(relations)
    const types = dec.decode(files['[Content_Types].xml'])
    if (!/Extension="jpg"/i.test(types)) files['[Content_Types].xml'] = enc.encode(types.replace('</Types>', '<Default Extension="jpg" ContentType="image/jpeg"/></Types>'))
  }
  const all = { ...blocks, 'الصور': pictures.join('') || para('لا توجد صور') }
  for (const name of Object.keys(files).filter(n => /^word\/(document|header\d*|footer\d*)\.xml$/.test(n)))
    files[name] = enc.encode(fillPart(dec.decode(files[name]), values, name === 'word/document.xml' ? all : {}, missing))
  return { blob: zip(files, DOCX), missing: [...missing] }
}
export function fromBody(body) {
  return zip({
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/document.xml': `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="${W}"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000"/></w:sectPr></w:body></w:document>`,
  }, DOCX)
}
