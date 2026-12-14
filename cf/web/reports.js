// تقارير العمادة للنادي: مسودة، معاينة، اعتماد، ثم ملف Word بقالب النادي.
import { save } from './pdf.js'
import { fill, fromBody, para, tableXml } from './docfill.js'
import { busy, button, call, el, failed, field, select, style, table } from './ui.js'

const PLACEHOLDERS = ['عنوان_التقرير', 'اسم_النادي', 'الجامعة', 'الفصل', 'اللجنة', 'من', 'إلى', 'تاريخ_التقرير', 'اسم_البرنامج', 'عدد_البرامج', 'عدد_المسجلين', 'عدد_الحضور', 'نسبة_الحضور', 'عدد_الشهادات', 'عدد_الأعضاء', 'اللجان', 'الأهداف', 'النتائج', 'المؤشرات', 'الملاحظات', 'جدول_البرامج', 'المشاركون', 'الصور']
const sample = () => fromBody([para('{{عنوان_التقرير}}', true, 32), para('{{اسم_النادي}} · {{الجامعة}} · {{الفصل}}'), para('تاريخ التقرير: {{تاريخ_التقرير}}'),
  para('الأهداف', true, 26), para('{{الأهداف}}'), para('البرامج المنفذة', true, 26), para('{{جدول_البرامج}}'),
  para('الأرقام', true, 26), para('عدد البرامج: {{عدد_البرامج}}، المسجلون: {{عدد_المسجلين}}، الحضور: {{عدد_الحضور}}، نسبة الحضور: {{نسبة_الحضور}}، الشهادات: {{عدد_الشهادات}}'),
  para('النتائج', true, 26), para('{{النتائج}}'), para('مؤشرات الأداء', true, 26), para('{{المؤشرات}}'), para('اللجان المشاركة', true, 26), para('{{اللجان}}'),
  para('الملاحظات', true, 26), para('{{الملاحظات}}'), para('المشاركون', true, 26), para('{{المشاركون}}'), para('الصور', true, 26), para('{{الصور}}')].join(''))

function values(r) {
  const d = r.data, f = r.fields
  const out = { 'عنوان_التقرير': r.title, 'اسم_النادي': d.club, 'الجامعة': d.university, 'الفصل': d.term, 'اللجنة': d.scope, 'من': r.filters.from, 'إلى': r.filters.to, 'تاريخ_التقرير': d.computed,
    'اسم_البرنامج': d.activities.map(a => a.title).join('، '), 'عدد_البرامج': d.activities.length, 'عدد_المسجلين': d.registered, 'عدد_الحضور': d.attended, 'نسبة_الحضور': d.rate === null ? '—' : d.rate + '%',
    'عدد_الشهادات': d.certificates, 'عدد_الأعضاء': d.members, 'اللجان': d.committees.join('، '), 'الأهداف': f.goals, 'النتائج': f.results, 'المؤشرات': f.kpis, 'الملاحظات': f.notes }
  for (const [k, v] of f.custom) out[k.replaceAll(' ', '_')] = out[k] = v
  return out
}
const programRows = d => d.activities.map(a => [a.title, a.type, a.day, a.registered, a.attended])
const PROGRAM_HEAD = ['البرنامج', 'النوع', 'التاريخ', 'المسجلون', 'الحضور']

async function photo(id) {
  const r = await fetch('/api/nasj/files/' + id, { cache: 'no-store' })
  if (!r.ok) throw Error('تعذر تحميل إحدى الصور')
  const image = await createImageBitmap(await r.blob()), scale = Math.min(1, 1400 / image.width)
  const c = el('canvas', { width: Math.round(image.width * scale), height: Math.round(image.height * scale) }), g = c.getContext('2d')
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(image, 0, 0, c.width, c.height)
  const blob = await new Promise(done => c.toBlob(done, 'image/jpeg', 0.85))
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width: c.width, height: c.height }
}
async function word(r, step) {
  let buffer
  if (r.template) {
    const res = await fetch('/api/nasj/files/' + r.template, { cache: 'no-store' })
    if (!res.ok) throw Error('قالب النادي غير متاح. اختاروا قالبًا آخر')
    buffer = await res.arrayBuffer()
  } else buffer = await sample().arrayBuffer()
  step('تجهيز الصور…')
  const photos = []
  for (const id of r.photos) photos.push(await photo(id))
  return fill(buffer, values(r), { 'جدول_البرامج': tableXml(PROGRAM_HEAD, programRows(r.data)), 'المشاركون': r.data.people.length ? tableXml(['الاسم', 'البرنامج', 'التاريخ'], r.data.people) : para('لم تُدرج أسماء المشاركين') }, photos)
}

export async function render(host, ctx) {
  host.replaceChildren(el('p', { textContent: 'جارٍ التحميل…' }))
  let meta
  try { meta = await call('reports?club=' + encodeURIComponent(ctx.club)) } catch (e) { return failed(host, e, () => render(host, ctx)) }
  const reload = () => render(host, ctx)
  const open = async id => { try { editor(host, ctx, meta, await call('reports/' + id), reload) } catch (e) { failed(host, e, () => open(id)) } }
  const blank = () => editor(host, ctx, meta, { title: '', state: 'draft', scope: meta.scopes[0][0], template: '', filters: { activities: [], from: '', to: '', people: false }, fields: { goals: '', results: '', kpis: '', notes: '', custom: [] }, photos: [] }, reload)
  host.replaceChildren(style(), el('div', { className: 'panel' }, el('div', { className: 'row spread' }, el('h3', { textContent: 'تقارير العمادة' }), button('+ تقرير جديد', blank, 'primary')),
    meta.rows.length ? table(['العنوان', 'الحالة', 'البرامج', 'أعدّه', 'آخر تعديل', ''], meta.rows.map(r => [r.title, r.status === 'approved' ? 'معتمد' : 'مسودة', r.activities || 'حسب الفترة', r.author ?? '', new Date(r.updated * 1000).toLocaleDateString('ar-SA-u-ca-gregory'), button('فتح', () => open(r.id))]))
      : el('p', { textContent: 'لا تقارير بعد. التقرير يجمع أرقام أنشطتكم تلقائيًا، وتضيفون الأهداف والنتائج.' })))
}

function editor(host, ctx, meta, report, reload) {
  const locked = report.state === 'approved'
  const error = el('p', { className: 'error', role: 'alert' }), note = el('p', { role: 'status' }), preview = el('div')
  const title = el('input', { value: report.title, maxLength: 120 }), scope = select(meta.scopes, report.scope, 'النطاق')
  scope.disabled = !!report.id
  const from = el('input', { type: 'date', value: report.filters.from }), to = el('input', { type: 'date', value: report.filters.to })
  const picks = meta.activities.map(a => { const box = el('input', { type: 'checkbox', value: a.id, checked: report.filters.activities.includes(a.id) }); return [box, el('label', { className: 'check' }, box, `${a.title} · ${a.day}`)] })
  const people = el('input', { type: 'checkbox', checked: report.filters.people })
  const area = (value, max) => el('textarea', { value, rows: 3, maxLength: max })
  const goals = area(report.fields.goals, 3000), results = area(report.fields.results, 3000), kpis = area(report.fields.kpis, 2000), notes = area(report.fields.notes, 2000)
  const custom = el('div'), addRow = (k = '', v = '') => {
    const row = el('div', { className: 'row' }, el('input', { value: k, maxLength: 60, placeholder: 'اسم الحقل', ariaLabel: 'اسم الحقل الإضافي' }), el('input', { value: v, maxLength: 1000, placeholder: 'القيمة', ariaLabel: 'قيمة الحقل الإضافي' }))
    if (!locked) row.append(button('حذف', () => row.remove()))
    custom.append(row)
  }
  report.fields.custom.forEach(([k, v]) => addRow(k, v))
  const template = select([['', 'القالب العام من نسج'], ...meta.templates.map(t => [t.id, t.name])], report.template, 'قالب Word')
  let photos = [...report.photos]
  const gallery = el('div')
  const paintPhotos = () => gallery.replaceChildren(...meta.photos.map(f => {
    const box = el('input', { type: 'checkbox', checked: photos.includes(f.id), disabled: locked, onchange: () => { photos = box.checked ? [...photos, f.id] : photos.filter(x => x !== f.id) } })
    return el('label', { className: 'check' }, box, f.name)
  }), meta.photos.length ? '' : el('p', { textContent: 'لا صور مرفوعة بعد.' }))
  paintPhotos()
  const upload = (label, accept, purpose, done) => {
    const input = el('input', { type: 'file', accept })
    input.onchange = async () => {
      const file = input.files[0]
      if (!file) return
      error.textContent = ''; note.textContent = 'جارٍ الرفع…'
      try {
        const form = new FormData()
        form.set('club', ctx.club); form.set('purpose', purpose); form.set('scope', scope.value); form.set('file', file)
        const out = await call('files', form)
        note.textContent = 'تم رفع ' + file.name; done(out.id, file.name)
      } catch (e) { error.textContent = e.message; note.textContent = '' }
      input.value = ''
    }
    return field(label, input)
  }
  const read = () => ({ action: 'save', club: ctx.club, id: report.id, rev: report.rev, scope: scope.value, title: title.value, template: template.value, photos,
    filters: { activities: picks.filter(p => p[0].checked).map(p => p[0].value), from: from.value, to: to.value, people: people.checked },
    fields: { goals: goals.value, results: results.value, kpis: kpis.value, notes: notes.value, custom: [...custom.children].map(r => [...r.querySelectorAll('input')].map(i => i.value)) } })
  const reopen = async () => editor(host, ctx, await call('reports?club=' + encodeURIComponent(ctx.club)), await call('reports/' + report.id), reload)

  const show = r => {
    const d = r.data
    preview.replaceChildren(el('h3', { textContent: 'المعاينة' }), el('p', { textContent: `${d.activities.length} برنامج · ${d.registered} مسجل · ${d.attended} حضور · نسبة الحضور ${d.rate === null ? '—' : d.rate + '%'} · ${d.certificates} شهادة` }),
      d.truncated ? el('p', { className: 'error', textContent: 'عدد البرامج أكبر من ١٠٠. ضيّقوا الفترة.' }) : '',
      d.activities.length ? table(PROGRAM_HEAD, programRows(d)) : el('p', { textContent: 'لا برامج في هذا الاختيار.' }))
  }
  const actions = el('div', { className: 'row' })
  const act = (label, work, cls = '') => { const b = button(label, () => busy(b, error, 'لحظة…', work), cls); actions.append(b); return b }
  if (!locked) act('حفظ المسودة ومعاينتها', async () => {
    const out = await call('reports', read())
    report = { ...report, id: out.id, rev: out.rev }
    await reopen()
  }, 'primary')
  if (report.id) act('تنزيل Word', async step => {
    const fresh = await call('reports/' + report.id), out = await word(fresh, step)
    save(out.blob, fresh.title.replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, '-') + (fresh.state === 'approved' ? '' : '-مسودة') + '.docx')
    note.textContent = out.missing.length ? 'علامات في القالب لم نعرفها وبقيت كما هي: ' + out.missing.join('، ') : 'تم تجهيز الملف. راجعوه في Word قبل الإرسال.'
  })
  if (report.canApprove) act('اعتماد التقرير', async () => {
    if (!confirm('الاعتماد يثبّت الأرقام المحفوظة ويقفل التعديل. احفظوا تعديلاتكم أولًا. اعتماد؟')) return
    await call('reports', { action: 'approve', id: report.id, rev: report.rev }); await reopen()
  })
  if (report.canReopen) act('إعادة فتح للتعديل', async () => { if (!confirm('ستعود الأرقام حية ويحتاج اعتمادًا جديدًا. متابعة؟')) return; await call('reports', { action: 'reopen', id: report.id }); await reopen() })
  if (report.id && !locked) act('حذف المسودة', async () => { if (!confirm('حذف هذه المسودة نهائيًا؟')) return; await call('reports', { action: 'delete', id: report.id }); reload() })

  const form = el('fieldset', { disabled: locked }, el('legend', { textContent: 'محتوى التقرير' }), field('عنوان التقرير', title), field('النطاق', scope), field('من تاريخ', from), field('إلى تاريخ', to),
    el('details', { open: report.filters.activities.length > 0 }, el('summary', { textContent: 'اختيار برامج بعينها (اتركوها فارغة لأخذ كل برامج الفترة)' }), ...picks.map(p => p[1])),
    el('label', { className: 'check' }, people, 'إدراج أسماء الحاضرين (بيانات شخصية)'),
    field('الأهداف', goals), field('النتائج', results), field('مؤشرات الأداء', kpis), field('الملاحظات', notes), custom, locked ? '' : button('+ حقل إضافي', () => addRow()))
  const design = el('fieldset', { disabled: locked }, el('legend', { textContent: 'القالب والصور' }), field('قالب Word', template), locked ? '' : upload('رفع قالب العمادة (.docx)', '.docx', 'report', (id, name) => { template.append(el('option', { value: id, textContent: name })); template.value = id }),
    button('تنزيل نموذج قالب بالعلامات', () => save(sample(), 'نموذج-قالب-التقرير.docx')),
    el('details', {}, el('summary', { textContent: 'العلامات المتاحة داخل القالب' }), el('p', { textContent: PLACEHOLDERS.map(p => `{{${p}}}`).join(' ، ') + ' ، وأي حقل إضافي باسمه.' })),
    gallery, locked ? '' : upload('إضافة صورة (PNG أو JPG)', '.png,.jpg,.jpeg,.webp', 'photo', (id, name) => { meta.photos.unshift({ id, name }); photos.push(id); paintPhotos() }))
  host.replaceChildren(style(), el('div', { className: 'panel' }, button('→ كل التقارير', reload), el('h3', { textContent: report.id ? (locked ? 'تقرير معتمد' : 'تعديل التقرير') : 'تقرير جديد' }), form, design, actions, note, error, preview))
  if (report.data) show(report)
}
