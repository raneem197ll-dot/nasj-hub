// لوحة النادي (خمسة أرقام تفتح تفاصيلها + الأيام القادمة) والمعرض الإعلامي.
import { button, call, el, failed } from './ui.js'

const CSS = `.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:0 0 18px}
.kpis button{display:grid!important;justify-items:start!important;gap:2px;min-height:86px;padding:14px!important;border-radius:16px!important;text-align:start}
.kpis button:last-child:nth-child(odd){grid-column:1/-1}.kpis strong{font-size:28px;line-height:1}.kpis span{font-size:13px}
.kpis button[aria-expanded=true]{outline:2px solid currentColor;outline-offset:-2px}
.fold{border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:0 12px;margin:0 0 8px}.fold summary{cursor:pointer;min-height:52px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}.fold[open]{padding-bottom:10px}
.days{display:grid;gap:14px}.days h3{margin:0 0 6px;font-size:14px}.days .item{cursor:pointer}
.shots{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px}
.shots figure{margin:0;display:grid;gap:6px}.shots figure button{padding:0!important;aspect-ratio:4/3;overflow:hidden;border-radius:14px!important;width:100%}
.shots img{width:100%;height:100%;object-fit:cover}.shots figcaption{font-size:13px;line-height:1.4}
dialog.shot{max-width:min(920px,94vw);padding:10px}dialog.shot img{display:block;max-width:100%;max-height:74vh;margin:0 auto 8px;border-radius:10px}
@media(max-width:600px){.kpis{grid-template-columns:1fr 1fr}.shots{grid-template-columns:1fr 1fr}}`

const when = (day, long = true) => !day || !Number.isFinite(Date.parse(day + 'T00:00:00Z')) ? 'التاريخ غير محدد' : new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { timeZone: 'UTC', weekday: long ? 'long' : undefined, day: 'numeric', month: 'long' }).format(new Date(day + 'T00:00:00Z'))
const STATE = { open: 'مفتوح', active: 'قيد التنفيذ', requested: 'جديد', waiting: 'انتظار', submitted: 'بانتظار الاعتماد', approved: 'معتمد', returned: 'معاد' }
const line = (title, note, action) => el('div', { className: 'item' }, el('div', {}, el('h3', { textContent: title }), note ? el('small', { textContent: note }) : null), action ? el('div', { className: 'row' }, action) : null)
const empty = text => el('div', { className: 'panel mut', textContent: text })
// سطر ينفتح على تفاصيله
const folder = (title, note, rows, action) => el('details', { className: 'fold' }, el('summary', {}, el('b', { textContent: title }), el('small', { textContent: note })),
  ...(rows.length ? rows : [empty('الأسماء تظهر لمن يدير القبول.')]), action ? el('div', { className: 'row' }, action) : null)
const activity = id => () => location.assign('/?view=overview&tab=activity&id=' + encodeURIComponent(id))

function cards(d, open) {
  const sections = [
    ['events', 'الفعاليات المنفذة', d.events.length, () => d.events.map(a => line(a.title, when(a.day) + ' · ' + a.people + ' مشارك', button('التفاصيل', activity(a.id)))), 'لم تُنفذ فعاليات بعد. تظهر هنا بعد يوم إقامتها.'],
    ['participants', 'إجمالي المشاركين', d.participants.total, () => d.participants.rows.map(a => folder(a.title, when(a.day) + ' · المسجلون ' + a.registered + ' · الحضور ' + a.attended,
      a.names.map(p => line(p.name, p.attended ? 'حضر' : 'مسجل')), button('النشاط', activity(a.id)))), 'لا مسجلين بعد.'],
    ['requests', 'طلبات الطلاب', d.requests.join.length + d.requests.registrations.reduce((n, r) => n + r.count, 0), () => [
      ...d.requests.join.map(r => line(r.name, 'طلب انضمام · ' + (STATE[r.state] ?? r.state), button('مراجعة', () => open('application')))),
      ...d.requests.registrations.map(r => line(r.title, r.count + ' تسجيل بانتظار القبول', button('مراجعة', activity(r.id))))], 'لا طلبات بانتظاركم.'],
    ['speakers', 'المتحدثون', new Set(d.speakers.map(s => s.name)).size, () => [...new Set(d.speakers.map(s => s.name))].map(name => folder(name, d.speakers.filter(s => s.name === name).length + ' مشاركة',
      d.speakers.filter(s => s.name === name).map(s => line(s.title, when(s.day), button('النشاط', activity(s.id)))))), 'أضيفوا أسماء المتحدثين عند نشر النشاط، وتظهر هنا.'],
    ['partners', 'الرعايات والشراكات', d.partners.length, () => [...d.partners.map(p => line(p.title, [STATE[p.state] ?? p.state, p.details].filter(Boolean).join(' · '))), button('فتح سجل الشراكات', () => open('partner'))], 'لا رعايات مسجلة.'],
  ]
  const detail = el('div', { id: 'kpi-detail', hidden: true })
  const grid = el('div', { className: 'kpis' })
  for (const [key, title, count, list, none] of sections) {
    const b = button('', () => {
      const was = b.getAttribute('aria-expanded') === 'true'
      for (const x of grid.children) x.setAttribute('aria-expanded', 'false')
      detail.hidden = was
      if (was) return
      b.setAttribute('aria-expanded', 'true')
      let rows
      try { rows = list() } catch { rows = [empty('تعذر عرض التفاصيل. أعيدوا تحميل لوحة النادي.')] }
      detail.replaceChildren(el('h2', { textContent: title }), ...(count ? rows : [empty(none), ...(key === 'partners' ? rows : [])]))
      detail.scrollIntoView?.({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' })
    })
    b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', 'kpi-detail')
    b.append(el('strong', { textContent: count }), el('span', { textContent: title }))
    grid.append(b)
  }
  return [grid, detail]
}

function upcoming(d, open) {
  if (!d.upcoming.length) return [el('h2', { textContent: 'الأيام القادمة' }), empty('لا شيء مجدول خلال ٣٠ يومًا.')]
  const days = Object.groupBy ? Object.groupBy(d.upcoming, x => x.day) : d.upcoming.reduce((m, x) => ((m[x.day] ||= []).push(x), m), {})
  return [el('h2', { textContent: 'الأيام القادمة' }), el('div', { className: 'days' }, ...Object.entries(days).map(([day, list]) => el('section', {},
    el('h3', { textContent: day === d.today ? 'اليوم · ' + when(day, false) : when(day) }),
    ...list.map(x => line(x.title, [x.kind, x.start].filter(Boolean).join(' · '), button('فتح', x.open === 'activity' ? activity(x.id) : () => open(x.open)))))))]
}

function gallery(d) {
  if (!d.items.length) return [empty('لا صور بعد. تظهر هنا صور تسليمات اللجان ومرفقات أرشيف النادي (PNG أو JPG).')]
  const big = el('img', { alt: '' }), title = el('h3')
  const view = el('dialog', { className: 'shot' }, big, title, button('إغلاق', () => view.close()))
  return [el('div', { className: 'shots' }, ...d.items.map(i => {
    const open = button('', () => { big.src = i.url; big.alt = i.title; title.textContent = i.title; view.showModal() })
    open.setAttribute('aria-label', 'تكبير: ' + i.title)
    open.append(el('img', { src: i.url, alt: i.title, loading: 'lazy' }))
    return el('figure', {}, open, el('figcaption', {}, i.title, el('br'), el('small', { textContent: [i.from, i.day && when(i.day, false)].filter(Boolean).join(' · ') })))
  })), view]
}

export async function render(host, { club, kind, open }) {
  const run = async () => {
    host.replaceChildren(empty('جارٍ التحميل…'))
    try {
      const d = await call((kind === 'gallery' ? 'gallery' : 'dashboard') + '?club=' + encodeURIComponent(club))
      if (!host.isConnected) return
      host.replaceChildren(el('style', { textContent: CSS }), ...(kind === 'gallery' ? gallery(d) : [...(d.manager ? cards(d, open) : []), ...upcoming(d, open)]))
    } catch (e) { failed(host, e, run) }
  }
  await run()
}
