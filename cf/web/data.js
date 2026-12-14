// مركز البيانات للنادي: تصدير، استيراد، وحقول مخصصة.
import { save } from './pdf.js'
import { asDate, csv, docx, guess, pdfTable, readTable, xlsx } from './sheet.js'
import { busy, button, call, el, failed, field, select, style, table } from './ui.js'

const BATCH = 200
const NAMES = { add: 'جديد', update: 'تحديث', pending: 'ينتظر التسجيل', skip: 'يُتجاوز', error: 'خطأ' }

export async function render(host, ctx, tab = 'export') {
  host.replaceChildren(el('p', { textContent: 'جارٍ التحميل…' }))
  let meta
  try { meta = await call('data?club=' + encodeURIComponent(ctx.club)) } catch (e) { return failed(host, e, () => render(host, ctx, tab)) }
  const tabs = [['export', 'تصدير', meta.sets.length], ['import', 'استيراد', meta.importMembers || meta.importActivities], ['fields', 'حقول النادي', meta.manageFields]].filter(t => t[2])
  if (!tabs.some(t => t[0] === tab)) tab = tabs[0][0]
  const body = el('div'), bar = el('div', { className: 'chips', role: 'tablist' }, ...tabs.map(([k, label]) => {
    const b = button(label, () => render(host, ctx, k)); b.setAttribute('aria-pressed', k === tab); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', k === tab); return b
  }))
  host.replaceChildren(style(), bar, body)
  ;({ export: exporter, import: importer, fields })[tab](body, ctx, meta, () => render(host, ctx, tab))
}

// ---------- التصدير ----------
function exporter(host, ctx, meta, reload) {
  const dataset = select([...meta.sets.map(s => [s.id, s.label]), ...(meta.archive ? [['archive', 'أرشيف النادي الكامل']] : [])], meta.sets[0].id, 'البيانات')
  const unit = select([['', 'كل النادي'], ...Object.entries(meta.units).filter(([, v]) => v)], '', 'اللجنة')
  const activity = select([['', 'كل البرامج'], ...meta.activities.map(a => [a.id, a.title + ' · ' + a.day])], '', 'البرنامج')
  const member = select([['', 'كل الأعضاء']], '', 'العضو')
  const from = el('input', { type: 'date' }), to = el('input', { type: 'date' })
  const template = select([['', 'بلا قالب'], ...meta.templates.map(t => [t.id, t.name])], '', 'قالب محفوظ')
  const filters = el('div', {}, field('اللجنة', unit), field('البرنامج', activity), field('العضو', member), field('من تاريخ', from), field('إلى تاريخ', to))
  const columns = el('div'), preview = el('div'), formats = el('div', { className: 'row' }), error = el('p', { className: 'error', role: 'alert' })
  let data = null, chosen = []  // [{key,label,on}]
  const clear = () => { data = null; columns.replaceChildren(); preview.replaceChildren(); formats.replaceChildren() }
  dataset.onchange = () => { filters.hidden = dataset.value === 'archive'; member.replaceChildren(el('option', { value: '', textContent: 'كل الأعضاء' })); clear() }
  for (const i of [unit, activity, member, from, to]) i.onchange = clear
  template.onchange = () => {
    const t = meta.templates.find(t => t.id === template.value)
    if (t) { dataset.value = t.dataset; dataset.onchange(); load.click() }
  }
  const picked = () => chosen.filter(c => c.on)
  const matrix = () => [picked().map(c => c.label), data.rows.map(r => picked().map(c => r[c.key]))]
  const paint = () => {
    columns.replaceChildren(el('fieldset', {}, el('legend', { textContent: 'الأعمدة وترتيبها ومسمياتها' }), ...chosen.map((c, i) => {
      const move = d => { [chosen[i], chosen[i + d]] = [chosen[i + d], chosen[i]]; paint() }
      const up = button('↑', () => move(-1)), down = button('↓', () => move(1))
      up.disabled = !i; down.disabled = i === chosen.length - 1; up.ariaLabel = 'تقديم ' + c.label; down.ariaLabel = 'تأخير ' + c.label
      return el('div', { className: 'row' }, el('input', { type: 'checkbox', checked: c.on, ariaLabel: 'تضمين ' + c.label, onchange: e => { c.on = e.target.checked; paint() } }),
        el('input', { value: c.label, maxLength: 60, ariaLabel: 'مسمى العمود', onchange: e => { c.label = e.target.value || c.label; paint() } }), up, down)
    })))
    if (!picked().length) { preview.replaceChildren(el('p', { textContent: 'اختاروا عمودًا واحدًا على الأقل' })); return formats.replaceChildren() }
    const [header, rows] = matrix()
    preview.replaceChildren(el('p', { role: 'status', textContent: `${data.rows.length} سطر${data.truncated ? ' (أول ٥٠٠٠ فقط، ضيّقوا التصفية)' : ''}. المعاينة لأول ١٠:` }), table(header, rows.slice(0, 10)))
    const name = `${data.club}-${data.label}`.replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, '-')
    const out = (label, ext, make) => { const b = button(label, () => busy(b, error, 'جارٍ التجهيز…', async () => save(await make(), `${name}.${ext}`))); return b }
    const json = () => new Blob([JSON.stringify(data.rows.map(r => Object.fromEntries(picked().map(c => [c.label, r[c.key]]))), null, 2)], { type: 'application/json' })
    const named = el('input', { placeholder: 'اسم القالب', maxLength: 60, ariaLabel: 'اسم القالب' })
    const keep = button('حفظ كقالب', () => busy(keep, error, 'جارٍ الحفظ…', async () => {
      await call('data', { action: 'template', club: ctx.club, name: named.value, dataset: dataset.value, config: { columns: picked().map(c => [c.key, c.label]) } }); reload()
    }))
    formats.replaceChildren(out('Excel', 'xlsx', () => xlsx([{ name: data.label, header, rows }])), out('CSV', 'csv', () => csv(header, rows)),
      out('Word', 'docx', () => docx(`${data.club} · ${data.label}`, header, rows)), out('PDF', 'pdf', () => pdfTable(`${data.club} · ${data.label}`, header, rows)), out('JSON', 'json', json), named, keep)
    const current = meta.templates.find(t => t.id === template.value && t.mine)
    if (current) formats.append(button('حذف القالب', async () => { if (!confirm('حذف قالب «' + current.name + '»؟')) return; try { await call('data', { action: 'template', club: ctx.club, remove: current.id }); reload() } catch (e) { error.textContent = e.message } }))
  }
  const load = button('عرض البيانات', () => busy(load, error, 'جارٍ الاستخراج…', async () => {
    clear()
    const q = new URLSearchParams({ club: ctx.club, set: dataset.value })
    if (dataset.value === 'archive') {
      const a = await call('data?' + q), total = a.sheets.reduce((n, s) => n + s.rows.length, 0)
      const sheets = a.sheets.map(s => ({ name: s.label, header: s.columns.map(c => c[1]), rows: s.rows.map(r => s.columns.map(c => r[c[0]])) }))
      preview.replaceChildren(table(['القسم', 'السجلات'], a.sheets.map(s => [s.label, s.rows.length + (s.truncated ? ' (مقتطع)' : '')])))
      formats.replaceChildren(button(`تنزيل Excel (${total} سجل)`, () => save(xlsx(sheets), `أرشيف-${new Date().toISOString().slice(0, 10)}.xlsx`)),
        button('تنزيل JSON', () => save(new Blob([JSON.stringify(a, null, 2)], { type: 'application/json' }), 'nasj-archive.json')))
      return
    }
    for (const [k, i] of [['unit', unit], ['activity', activity], ['member', member], ['from', from], ['to', to]]) if (i.value) q.set(k, i.value)
    data = await call('data?' + q)
    if (data.people && !member.value) { member.replaceChildren(el('option', { value: '', textContent: 'كل الأعضاء' }), ...data.people.map(([v, t]) => el('option', { value: v, textContent: t }))) }
    const saved = meta.templates.find(t => t.id === template.value && t.dataset === dataset.value)?.config.columns
    const known = new Map(data.columns)
    chosen = saved ? [...saved.filter(([k]) => known.has(k)).map(([key, label]) => ({ key, label, on: true })), ...data.columns.filter(([k]) => !saved.some(s => s[0] === k)).map(([key, label]) => ({ key, label, on: false }))]
      : data.columns.map(([key, label]) => ({ key, label, on: true }))
    paint()
  }), 'primary')
  host.replaceChildren(el('div', { className: 'panel' }, field('قالب محفوظ', template), field('البيانات', dataset), filters,
    el('p', { className: 'mut', textContent: 'يظهر ما تسمح به صلاحياتكم فقط، وكل استخراج يُسجَّل في سجل النادي.' }), load, error), columns, preview, formats)
}

// ---------- الاستيراد ----------
function importer(host, ctx, meta) {
  const active = meta.fields.filter(f => f.active)
  const kind = select([...(meta.importMembers ? [['members', 'أعضاء وعضويات']] : []), ...(meta.importActivities ? [['activities', 'أرشيف برامج وأنشطة سابقة']] : [])], '', 'نوع الاستيراد')
  if (!kind.value) kind.value = meta.importMembers ? 'members' : 'activities'
  const specs = () => kind.value === 'members'
    ? [['email', 'البريد', ['البريد', 'الإيميل', 'email'], true], ['unit', 'اللجنة', ['اللجنة', 'القسم', 'unit']], ['position', 'المنصب', ['المنصب', 'الدور', 'position']], ...active.map(f => ['f:' + f.id, f.label, [f.label.toLowerCase()]])]
    : [['title', 'العنوان', ['العنوان', 'النشاط', 'البرنامج', 'title'], true], ['day', 'التاريخ', ['التاريخ', 'date'], true], ['type', 'النوع', ['النوع', 'type']], ['place', 'المكان', ['المكان', 'place']], ['details', 'الوصف', ['الوصف', 'details']]]
  const file = el('input', { type: 'file', accept: '.csv,.xlsx,.tsv' }), map = el('div'), result = el('div'), error = el('p', { className: 'error', role: 'alert' })
  let read = null
  const reset = () => { file.value = ''; read = null; map.replaceChildren(); result.replaceChildren(); error.textContent = '' }
  kind.onchange = reset
  file.onchange = async () => {
    read = null; map.replaceChildren(); result.replaceChildren(); error.textContent = ''
    if (!file.files[0]) return
    try {
      const [header, ...rows] = await readTable(file.files[0])
      if (!rows.length || rows.length > 2000) throw Error('من سطر إلى ٢٠٠٠ سطر تحت العناوين')
      const options = [['', 'لا يوجد'], ...header.map((h, i) => [String(i), h || 'عمود ' + (i + 1)])]
      const picks = specs().map(([key, label, words, need]) => ({ key, label, need, input: select(options, String(guess(header, words)).replace('-1', ''), label) }))
      map.replaceChildren(el('fieldset', {}, el('legend', { textContent: 'طابقوا أعمدة الملف' }), ...picks.map(p => field(p.label + (p.need ? ' *' : ''), p.input))), check)
      read = () => {
        const missing = picks.find(p => p.need && p.input.value === '')
        if (missing) throw Error('اختاروا عمود «' + missing.label + '»')
        return rows.map(r => {
          const out = { fields: {} }
          for (const p of picks) {
            if (p.input.value === '') continue
            let v = (r[+p.input.value] ?? '').trim()
            if (p.key === 'day' || active.some(f => 'f:' + f.id === p.key && f.type === 'date')) v = v && asDate(v)
            if (p.key.startsWith('f:')) out.fields[p.key.slice(2)] = v; else out[p.key] = v
          }
          return out
        })
      }
    } catch (e) { error.textContent = e.message }
  }
  const history = el('div'), note = el('p', { role: 'status' })
  const paint = list => history.replaceChildren(...(list?.length ? [el('h3', { textContent: 'آخر عمليات الاستيراد' }), table(['الوقت', 'النوع', 'الأسطر', 'بواسطة', ''], list.map(r => {
    const undo = r.canUndo ? button('تراجع', () => {
      if (!confirm(`التراجع عن استيراد ${r.added} سطر؟ يُلغى ما أضافه فقط، وما تغيّر بعده يبقى.`)) return
      busy(undo, error, 'جارٍ التراجع…', async () => {
        const d = await call('data', { action: 'undo_import', club: ctx.club, id: r.id })
        note.textContent = `أُلغي ${d.removed}` + (d.kept ? `، وبقي ${d.kept} لأنه تغيّر أو ارتبط به شيء` : '')
        await refresh()
      })
    }) : (r.undone ? 'تم التراجع' : 'انتهت مدته')
    return [new Date(r.ts * 1000).toLocaleString('ar-SA-u-ca-gregory'), r.kind === 'members' ? 'أعضاء' : 'أنشطة سابقة', r.added, r.name ?? '', undo]
  }))] : []))
  const refresh = async () => paint((await call('data?club=' + encodeURIComponent(ctx.club))).runs)
  paint(meta.runs)
  const send = async (rows, dry, step) => {
    const all = []
    for (let i = 0; i < rows.length; i += BATCH) {
      step(`${dry ? 'فحص' : 'استيراد'} ${Math.min(i + BATCH, rows.length)} من ${rows.length}`)
      all.push(await call('data', { action: 'import', club: ctx.club, kind: kind.value, rows: rows.slice(i, i + BATCH), dry }))
    }
    return all
  }
  const check = button('معاينة قبل الاعتماد', () => busy(check, error, 'جارٍ الفحص…', async step => {
    result.replaceChildren()
    const seen = new Set(), rows = read()
    const out = (await send(rows, true, step)).flatMap(r => r.rows)
    // التكرار بين الدفعات: الخادم يرى كل دفعة وحدها
    out.forEach((r, i) => { const key = kind.value === 'members' ? r.email + ' ' + (rows[i].unit || '') : rows[i].day + ' ' + r.title; if (seen.has(key) && r.status !== 'error') { r.status = 'skip'; r.note = 'مكرر في الملف' } seen.add(key) })
    const good = rows.filter((_, i) => !['error', 'skip'].includes(out[i].status))
    const counts = Object.entries(NAMES).map(([s, t]) => [t, out.filter(r => r.status === s).length]).filter(c => c[1])
    const commit = button(`اعتماد استيراد ${good.length}`, () => {
      if (!confirm(`استيراد ${good.length} سطر؟`)) return
      busy(commit, error, 'جارٍ الاستيراد…', async step => {
        const done = await send(good, false, step), sum = k => done.reduce((n, r) => n + (r[k] || 0), 0)
        reset(); result.replaceChildren(el('p', { role: 'status', textContent: `تم. أضيف ${sum('added')}، حُدّث ${sum('updated')}، ينتظر التسجيل ${sum('pending')}، تُجوّز ${sum('skipped')}.` }))
        await refresh()
      })
    }, 'primary')
    commit.disabled = !good.length
    const issues = out.map((r, i) => [i + 2, r.email || r.title, NAMES[r.status], r.note]).filter((_, i) => out[i].status !== 'add')
    result.replaceChildren(el('p', { textContent: counts.map(c => c.join(': ')).join(' · ') }), issues.length ? table(['سطر الملف', kind.value === 'members' ? 'البريد' : 'العنوان', 'الحالة', 'السبب'], issues.slice(0, 100)) : el('p', { textContent: 'كل الأسطر جاهزة.' }), commit)
  }), 'primary')
  const sample = button('تنزيل نموذج فارغ', () => save(csv(specs().map(s => s[1]), []), 'نموذج-الاستيراد.csv'))
  host.replaceChildren(el('div', { className: 'panel' }, field('ماذا تستوردون؟', kind), sample, field('ملف CSV أو Excel', file), map, result, error, note, history,
    el('p', { className: 'mut', textContent: 'لا يُكتب شيء قبل الاعتماد. من لا حساب له يُضاف عند أول دخول ببريده. الشهادات السابقة تُستورد من صفحة «الشهادات» بتاريخها القديم.' })))
}

// ---------- الحقول المخصصة ----------
function fields(host, ctx, meta, reload) {
  const types = { text: 'نص', number: 'رقم', date: 'تاريخ', choice: 'اختيار من قائمة' }
  const label = el('input', { required: true, maxLength: 60, placeholder: 'مثل: المقاس، التخصص' }), type = select(Object.entries(types), 'text', 'نوع الحقل')
  const options = el('input', { placeholder: 'خيارات تفصلها فاصلة' }), box = field('الخيارات', options), error = el('p', { className: 'error', role: 'alert' })
  box.hidden = true; type.onchange = () => { box.hidden = type.value !== 'choice' }
  const add = el('button', { className: 'primary', textContent: 'إضافة الحقل' })
  const form = el('form', {}, field('اسم الحقل', label), field('النوع', type), box, add, error)
  form.onsubmit = e => { e.preventDefault(); e.stopPropagation(); busy(add, error, 'جارٍ الإضافة…', async () => {
    await call('data', { action: 'field', club: ctx.club, label: label.value, type: type.value, options: options.value.split(/،|,/).map(v => v.trim()).filter(Boolean) }); reload()
  }) }
  host.replaceChildren(el('p', { className: 'mut', textContent: 'تظهر في استيراد الأعضاء وتصديرهم.' }),
    ...meta.fields.map(f => el('div', { className: 'row spread panel' }, el('span', { textContent: `${f.label} · ${types[f.type]}${f.active ? '' : ' · موقوف'}` }),
      button(f.active ? 'إيقاف' : 'تفعيل', async () => { try { await call('data', { action: 'field', club: ctx.club, id: f.id, active: !f.active }); reload() } catch (e) { error.textContent = e.message } }))),
    el('div', { className: 'panel' }, form))
}
