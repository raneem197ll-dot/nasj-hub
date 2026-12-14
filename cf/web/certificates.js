// إصدار الشهادات: البيانات ← القالب ← المشاركون ← المطابقة ← الاعتماد. ثم المتابعة والتصحيح والإلغاء.
import { build, draw, save } from './pdf.js'
import { guess, readTable } from './sheet.js'
import { busy, button, call, el, failed, field, select, style, table } from './ui.js'

const CHUNK = 250
const FIELDS = { name: 'الاسم', title: 'عنوان الشهادة', program: 'اسم البرنامج', date: 'التاريخ', club: 'اسم النادي' }
const FLAGS = { issued: 'صدرت له سابقًا', repeated: 'مكرر في القائمة', samename: 'اسم متشابه', differs: 'الاسم يخالف الحساب', domain: 'لن يستطيع المطالبة (ليس @gmail.com)' }
const STATE = { account: 'له حساب', pending: 'بانتظار المطالبة', noemail: 'بلا بريد' }
const ACTIONS = { issue: 'إصدار', revoke: 'إلغاء', reissue: 'تصحيح', discard: 'حذف مسودة', review: 'إعداد الاعتماد' }

/** سطر لكل اسم، ويقبل اللصق من عمودين في Excel: الاسم ثم البريد. */
export const parseNames = text => text.split(/\r?\n/).map(l => l.split(/\t|,|،/).map(v => v.trim())).filter(v => v[0])
  .map(([name, email]) => email && email.includes('@') ? { name, email } : { name })

export async function render(host, ctx) {
  host.replaceChildren(el('p', { textContent: 'جارٍ التحميل…' }))
  let d
  try { d = await call('certificates?club=' + encodeURIComponent(ctx.club)) } catch (e) { return failed(host, e, () => render(host, ctx)) }
  const reload = () => render(host, ctx), error = el('p', { className: 'error', role: 'alert' })
  const head = el('div', { className: 'row spread' }, el('p', { className: 'mut', textContent: 'دفعات النادي' }), button('+ دفعة جديدة', () => compose(host, ctx, d, reload), 'primary'))
  const rows = d.batches.map(b => el('div', { className: 'panel' }, el('b', { textContent: b.title + (b.program ? ' · ' + b.program : '') }),
    el('p', { className: 'mut', textContent: b.status === 'draft' ? `مسودة لم تُعتمد · ${b.queued} اسم` : `${b.valid} سارية · ${b.claimed} مستلمة · ${b.pending} بانتظار المطالبة · ${b.revoked} ملغاة` }),
    button(b.status === 'draft' ? 'مراجعة واعتماد' : 'فتح', () => b.status === 'draft' ? review(host, b.id, reload) : open(host, b.id, reload))))
  const parts = [style(), head, ...(rows.length ? rows : [el('p', { className: 'mut', textContent: 'لا توجد شهادات بعد. ابدؤوا بدفعة جديدة، ولو لشخص واحد.' })])]
  if (d.canReview) {
    const box = el('input', { type: 'checkbox', checked: d.review, onchange: async () => {
      try { await call('certificates', { action: 'review', club: ctx.club, on: box.checked }) } catch (e) { error.textContent = e.message; box.checked = !box.checked }
    } })
    parts.push(el('label', { className: 'check' }, box, 'يشترط اعتماد الدفعة من شخص غير من أعدّها'))
  }
  if (d.log.length) parts.push(el('details', {}, el('summary', { textContent: 'سجل العمليات' }),
    table(['التاريخ', 'المنفذ', 'العملية', 'تفاصيل'], d.log.map(l => [new Date(l.ts * 1000).toLocaleString('ar-SA'), l.name, ACTIONS[l.action.split('.')[1]] || l.action, l.details]))))
  host.replaceChildren(...parts, error)
}

function compose(host, ctx, d, reload) {
  const activity = select([['', 'بلا ربط بنشاط'], ...d.activities.map(a => [a.id, a.title + ' · ' + a.day])], '', 'النشاط')
  const title = el('input', { required: true, maxLength: 120, placeholder: 'شهادة حضور' })
  const program = el('input', { maxLength: 120, placeholder: 'ورشة التصوير' })
  const date = el('input', { type: 'date', value: d.today })
  const skills = el('input', { maxLength: 200, placeholder: 'تصوير، مونتاج' })
  activity.onchange = () => { const a = d.activities.find(a => a.id === activity.value); if (a) { program.value = a.title; date.value = a.day; preview() } }

  // القالب وأماكن البيانات
  const saved = select([['', 'تصميم نسج الافتراضي'], ...d.templates.map(t => [t.id, t.name])], '', 'قالب محفوظ')
  const file = el('input', { type: 'file', accept: 'image/png,image/jpeg' })
  const layout = { name: { x: 50, y: 52, size: 34 } }
  let image = null, uploaded = ''
  const which = select(Object.entries(FIELDS), 'name', 'الحقل الذي تضعونه')
  const shown = el('input', { type: 'checkbox', checked: true })
  const x = el('input', { type: 'range', min: 0, max: 100 }), y = el('input', { type: 'range', min: 0, max: 100 }), size = el('input', { type: 'range', min: 8, max: 96 })
  const color = el('input', { type: 'color', value: '#120d10' })
  const canvas = el('canvas', { role: 'img', ariaLabel: 'معاينة الشهادة. اضغطوا لوضع الحقل المختار' }); canvas.style.cssText = 'width:100%;height:auto;border-radius:12px;background:#fff;cursor:crosshair'
  const payload = () => ({ ...layout.name, color: color.value, fields: Object.entries(layout).filter(([k]) => k !== 'name').map(([key, v]) => ({ key, ...v })) })
  const preview = () => draw(canvas, { name: 'اسم صاحب الشهادة', title: title.value || 'عنوان الشهادة', club: 'النادي', program: program.value, date: date.value, template: image, layout: payload() })
  const sync = () => { const f = layout[which.value]; shown.checked = !!f; shown.disabled = which.value === 'name'; for (const [i, k] of [[x, 'x'], [y, 'y'], [size, 'size']]) { i.disabled = !f; if (f) i.value = f[k] } }
  const ensure = () => (layout[which.value] ||= { x: 50, y: { title: 24, program: 66, date: 74, club: 38 }[which.value] ?? 50, size: 18 })
  which.onchange = sync
  shown.onchange = () => { if (shown.checked) ensure(); else delete layout[which.value]; sync(); preview() }
  for (const [i, k] of [[x, 'x'], [y, 'y'], [size, 'size']]) i.oninput = () => { ensure()[k] = +i.value; preview() }
  canvas.onclick = ev => { const r = canvas.getBoundingClientRect(), f = ensure(); f.x = Math.round((ev.clientX - r.left) / r.width * 100); f.y = Math.round((ev.clientY - r.top) / r.height * 100); sync(); preview() }
  for (const i of [color, title, program, date]) i.oninput = preview
  const error = el('p', { className: 'error', role: 'alert' })
  saved.onchange = async () => {
    file.value = ''; uploaded = saved.value; image = null; error.textContent = ''
    if (saved.value) try { const r = await fetch('/api/nasj/files/' + saved.value); if (!r.ok) throw 0; image = await createImageBitmap(await r.blob()) } catch { error.textContent = 'تعذر تحميل القالب المحفوظ'; uploaded = ''; saved.value = '' }
    preview()
  }
  file.onchange = async () => {
    error.textContent = ''; uploaded = ''; image = null; saved.value = ''
    const f = file.files[0]
    if (f) {
      if (f.size > 5 * 1024 * 1024) { error.textContent = 'حجم القالب أكبر من ٥ ميجابايت'; file.value = '' }
      else try { image = await createImageBitmap(f) } catch { error.textContent = 'تعذر فتح الصورة'; file.value = '' }
    }
    preview()
  }

  // المشاركون
  const source = select([['file', 'ملف Excel أو CSV (ومنه ردود Google Forms)'], ['paste', 'لصق أو كتابة الأسماء'], ['attendance', 'حضور النشاط المختار أعلاه'], ['members', 'أعضاء النطاق الحالي']], 'file', 'مصدر المشاركين')
  const sheet = el('input', { type: 'file', accept: '.csv,.xlsx,.tsv' })
  const paste = el('textarea', { rows: 6, placeholder: 'اسم في كل سطر، ثم فاصلة والبريد' })
  const map = el('div'), count = el('p', { className: 'mut', role: 'status' })
  let data = [], pick = null
  sheet.onchange = async () => {
    error.textContent = ''; data = []; map.replaceChildren(); count.textContent = ''
    if (!sheet.files[0]) return
    try {
      const [header, ...body] = await readTable(sheet.files[0])
      if (!body.length) throw Error('الملف لا يحوي صفوفًا تحت العناوين')
      const options = header.map((h, i) => [String(i), h || 'عمود ' + (i + 1)])
      const name = select(options, String(Math.max(guess(header, ['الاسم', 'اسم', 'name']), 0)), 'عمود الاسم')
      const mail = select([['', 'لا يوجد'], ...options], String(guess(header, ['البريد', 'الإيميل', 'ايميل', 'email', 'e-mail']) ?? '').replace('-1', ''), 'عمود البريد')
      pick = () => body.map(r => ({ name: (r[+name.value] || '').trim(), email: mail.value === '' ? '' : (r[+mail.value] || '').trim() })).filter(p => p.name)
      data = body; map.replaceChildren(field('عمود الاسم', name), field('عمود البريد (للمطابقة)', mail)); count.textContent = body.length + ' صف'
    } catch (e) { error.textContent = e.message }
  }
  const panes = { file: el('div', {}, field('الملف', sheet), map, count), paste: field('الأسماء', paste), attendance: el('p', { className: 'mut', textContent: 'يُسحب من سُجّل حضورهم فقط، بحساباتهم.' }), members: el('p', { className: 'mut', textContent: 'الأعضاء النشطون في النطاق المختار.' }) }
  const area = el('div', {}, panes.file)
  source.onchange = () => area.replaceChildren(panes[source.value])

  let request = crypto.randomUUID()
  const submit = el('button', { className: 'primary', textContent: 'مطابقة ومعاينة قبل الإصدار' })
  const form = el('form', {},
    el('fieldset', {}, el('legend', { textContent: '١ · البيانات' }), field('النشاط أو الفعالية', activity), field('عنوان الشهادة', title), field('البرنامج', program), field('التاريخ', date), field('المهارات (تظهر في ملف الطالب)', skills)),
    el('fieldset', {}, el('legend', { textContent: '٢ · القالب' }), field('قالب محفوظ', saved), field('أو ارفعوا قالبًا جديدًا (PNG أو JPG)', file), field('الحقل الذي تضعونه', which),
      el('label', { className: 'check' }, shown, 'إظهار هذا الحقل'), el('p', { className: 'mut', textContent: 'اضغطوا على المعاينة لوضع الحقل، أو استخدموا المنزلقات.' }), canvas, field('أفقيًا', x), field('رأسيًا', y), field('الحجم', size), field('لون الكتابة', color)),
    el('fieldset', {}, el('legend', { textContent: '٣ · المشاركون' }), field('المصدر', source), area), error, submit)
  form.onsubmit = ev => {
    ev.preventDefault(); ev.stopPropagation()
    busy(submit, error, 'جارٍ التجهيز…', async step => {
      const s = source.value
      const people = s === 'file' ? (pick && data.length ? pick() : []) : s === 'paste' ? parseNames(paste.value) : null
      if (people && (!people.length || people.length > 1000)) throw Error('من اسم إلى ١٠٠٠ اسم')
      if (s === 'attendance' && !activity.value) throw Error('اختاروا النشاط في خانة «النشاط» أولًا')
      if (file.files[0] && !uploaded) {
        const up = new FormData()
        up.set('club', ctx.club); up.set('scope', ctx.scope); up.set('purpose', 'template'); up.set('file', file.files[0])
        uploaded = (await call('files', up)).id
      }
      const made = await call('certificates', { action: 'draft', club: ctx.club, scope: ctx.scope, title: title.value, program: program.value, date: date.value, activity: activity.value || undefined,
        skills: skills.value.split(/،|,/).map(v => v.trim()).filter(Boolean), template: uploaded || undefined, layout: payload(), request })
      if (people) for (let i = 0; i < people.length; i += CHUNK) {
        step(`رفع الأسماء ${Math.min(i + CHUNK, people.length)} من ${people.length}`)
        await call('certificates', { action: 'add', id: made.id, rows: people.slice(i, i + CHUNK).map((p, j) => ({ position: i + j, ...p })) })
      } else {
        const got = await call('certificates', { action: 'fill', id: made.id, source: s })
        if (!got.added) { await call('certificates', { action: 'discard', id: made.id }); request = crypto.randomUUID(); throw Error('لا يوجد أحد في هذا المصدر') }
      }
      await review(host, made.id, reload)
    })
  }
  host.replaceChildren(style(), button('→ الرجوع للشهادات', reload), el('div', { className: 'panel' }, form))
  sync(); preview()
}

/** لا يصدر شيء قبل هذه الشاشة. */
async function review(host, id, reload) {
  host.replaceChildren(el('p', { textContent: 'جارٍ المطابقة…' }))
  let k, b
  try { [k, b] = await Promise.all([call(`certificates/${id}/check`), call('certificates/' + id)]) } catch (e) { return failed(host, e, () => review(host, id, reload)) }
  const skip = new Set(), again = new Set(), error = el('p', { className: 'error', role: 'alert' }), list = el('div'), chips = el('div', { className: 'chips' })
  const canvas = el('canvas', { role: 'img', ariaLabel: 'معاينة الشهادة' }); canvas.style.cssText = 'width:100%;height:auto;border-radius:12px;background:#fff'
  let image = null, only = '', from = 0
  if (b.template) try { const r = await fetch(b.template); if (r.ok) image = await createImageBitmap(await r.blob()) } catch { error.textContent = 'تعذر تحميل القالب للمعاينة' }
  const show = name => draw(canvas, { name, title: b.title, club: b.club, program: b.program, date: b.date, template: image, layout: b.layout })
  const blocked = r => r.flags.includes('issued') || r.flags.includes('repeated')
  const included = () => k.rows.filter(r => !skip.has(r.position) && (!blocked(r) || again.has(r.position))).length
  const filters = [['', 'الكل', () => true], ...Object.entries(STATE).map(([s, t]) => [s, t, r => r.state === s]), ...Object.entries(FLAGS).map(([f, t]) => [f, t, r => r.flags.includes(f)])]
  const approve = button('', () => {
    const n = included()
    if (!n) { error.textContent = 'لا يوجد أحد في القائمة بعد الاستبعاد'; return }
    if (!confirm(`إصدار ${n} شهادة «${b.title}»؟ تصل أصحابها فورًا.`)) return
    busy(approve, error, 'جارٍ الإصدار…', async () => { await call('certificates', { action: 'approve', id, skip: [...skip], again: [...again] }); await open(host, id, reload) })
  }, 'primary')
  const paint = () => {
    const test = filters.find(f => f[0] === only)[2], rows = k.rows.filter(test)
    chips.replaceChildren(...filters.filter(([, , t]) => k.rows.some(t)).map(([key, label, t]) => {
      const c = button(`${label} ${k.rows.filter(t).length}`, () => { only = key; from = 0; paint() }); c.setAttribute('aria-pressed', only === key); return c
    }))
    list.replaceChildren(table(['إصدار', 'الاسم', 'البريد', 'المطابقة', 'ملاحظات', ''], rows.slice(from, from + 50).map(r => {
      const box = el('input', { type: 'checkbox', checked: !skip.has(r.position) && (!blocked(r) || again.has(r.position)), ariaLabel: 'إصدار لـ ' + r.name, onchange: () => {
        if (box.checked) { skip.delete(r.position); if (blocked(r)) again.add(r.position) } else { again.delete(r.position); skip.add(r.position) }
        approve.textContent = `اعتماد وإصدار (${included()})`
      } })
      const notes = [...r.flags.map(f => FLAGS[f]), r.account && r.flags.includes('differs') ? 'الحساب: ' + r.account : '', r.hint ? 'اسم مشابه لعضو بريده ' + r.hint : ''].filter(Boolean).join(' · ')
      return [box, r.name, r.email, STATE[r.state], notes, button('معاينة', () => { show(r.name); canvas.scrollIntoView({ block: 'nearest' }) })]
    })), rows.length > 50 ? el('div', { className: 'row' }, button('السابق', () => { from = Math.max(0, from - 50); paint() }), el('span', { textContent: `${from + 1}–${Math.min(from + 50, rows.length)} من ${rows.length}` }),
      button('التالي', () => { if (from + 50 < rows.length) { from += 50; paint() } })) : el('span'))
    approve.textContent = `اعتماد وإصدار (${included()})`
  }
  const discard = button('حذف المسودة', async () => {
    if (!confirm('حذف هذه المسودة؟ لم يصدر منها شيء.')) return
    try { await call('certificates', { action: 'discard', id }); reload() } catch (e) { error.textContent = e.message }
  })
  host.replaceChildren(style(), button('→ الرجوع للشهادات', reload), el('h3', { textContent: 'مراجعة: ' + b.title }),
    el('p', { className: 'mut', textContent: 'المطابقة بالبريد الموثق فقط. تشابه الأسماء تنبيه ولا يمنح شهادة.' }), chips, list, canvas,
    k.canApprove ? approve : el('p', { role: 'status', textContent: 'حُفظت المسودة. تنتظر اعتماد مسؤول آخر يملك صلاحية الاعتماد.' }), discard, error)
  paint(); show(k.rows[0]?.name || 'اسم صاحب الشهادة')
}

async function open(host, id, reload) {
  host.replaceChildren(el('p', { textContent: 'جارٍ التحميل…' }))
  let b
  try { b = await call('certificates/' + id) } catch (e) { return failed(host, e, () => open(host, id, reload)) }
  const error = el('p', { className: 'error', role: 'alert' }), valid = b.items.filter(i => !i.revoked), rows = el('div')
  const replaced = new Set(b.items.map(i => i.replaces))
  const act = async body => { try { await call('certificates', body); await open(host, id, reload) } catch (e) { error.textContent = e.message } }
  const paint = q => rows.replaceChildren(table(['الاسم', 'البريد', 'الحالة', ''], b.items.filter(i => i.name.includes(q) || i.email.includes(q)).slice(0, 50).map(i => {
    const tools = el('span', { className: 'row' })
    if (!i.revoked) {
      tools.append(button('نسخ رابط التحقق', async ev => { await navigator.clipboard.writeText(b.verifyBase + i.token); ev.target.textContent = 'نُسخ' }),
        button('تصحيح الاسم', () => { const name = prompt('الاسم الصحيح', i.name); if (name && name.trim() !== i.name) act({ action: 'reissue', token: i.token, name, reason: 'تصحيح الاسم' }) }))
      if (!i.claimed) tools.append(button('تصحيح البريد', () => { const email = prompt('البريد الصحيح', i.email); if (email && email.trim() !== i.email) act({ action: 'reissue', token: i.token, name: i.name, email: email.trim(), reason: 'تصحيح البريد' }) }))
      tools.append(button('إلغاء', () => { const reason = prompt('سبب الإلغاء (إلزامي). لا يمكن التراجع.'); if (reason?.trim()) act({ action: 'revoke', token: i.token, reason }) }))
    }
    return [i.name, i.email, i.revoked ? (replaced.has(i.token) ? 'استُبدلت بنسخة مصححة' : 'ملغاة') : i.claimed ? 'مستلمة' : i.email ? 'بانتظار المطالبة' : 'بلا حساب', tools]
  })))
  const search = el('input', { type: 'search', placeholder: 'ابحثوا بالاسم أو البريد', ariaLabel: 'ابحثوا بالاسم أو البريد', oninput: () => paint(search.value.trim()) })
  host.replaceChildren(style(), button('→ الرجوع للشهادات', reload), el('h3', { textContent: b.title }), downloader(b, valid), search, rows, error)
  paint('')
}

/** زر تنزيل بتقدّم وإيقاف. كل ملف يحوي ١٠٠ شهادة على الأكثر حتى لا تمتلئ ذاكرة الجهاز. */
export function downloader(batch, items) {
  const status = el('p', { role: 'status' }), links = el('div', { className: 'row' })
  let running = false, stop = false
  const label = `تنزيل PDF (${items.length})`
  const main = button(label, async () => {
    if (running) { stop = true; return }
    running = true; stop = false; links.replaceChildren(); main.textContent = 'إيقاف التجهيز'
    try {
      const files = await build(batch, items, { onProgress: (n, total) => { status.textContent = `جارٍ التجهيز ${n} من ${total}` }, cancelled: () => stop || !main.isConnected })
      if (stop) status.textContent = 'أُوقف التجهيز'
      else if (files.length === 1) { save(files[0], 'certificates.pdf'); status.textContent = 'تم تجهيز الملف ونُزّل' }
      else {
        status.textContent = `جاهز: ${files.length} ملفات`
        links.replaceChildren(...files.map((f, i) => button('تنزيل الملف ' + (i + 1), () => save(f, `certificates-${i + 1}.pdf`))))
      }
    } catch (e) { status.textContent = e.message }
    running = false; main.textContent = label
  }, 'primary')
  main.disabled = !items.length
  return el('div', {}, main, status, links)
}
