// مركز المؤسسة. كل صلاحية تُفحص في الخادم؛ الواجهة تعرض فقط ما يسمح به.
import { save } from './pdf.js'
import { csv, xlsx } from './sheet.js'
import { button, el, field, select, table } from './ui.js'
import qrcode from './vendor/qrcode.js'

const app = document.getElementById('app')
const when = t => t ? new Date(t * 1000).toLocaleString('ar-SA-u-ca-gregory', { dateStyle: 'medium', timeStyle: 'short' }) : '—'
const num = v => v === null || v === undefined ? '—' : Number(v).toLocaleString('ar-SA')

// ---------- الاتصال، وإعادة تأكيد الهوية عند الطلب ----------
async function http(path, body) {
  let r
  try { r = await fetch('/api/nasj/' + path, body ? { method: 'POST', headers: { 'X-Nasj': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' }) }
  catch { throw Object.assign(Error('انقطع الاتصال. ما أدخلتموه باقٍ، أعيدوا المحاولة.'), { status: 0 }) }
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(Error(d.detail || 'تعذر تنفيذ الطلب.'), { status: r.status })
  return d
}
async function api(path, body) {
  try { return await http(path, body) }
  catch (e) { if (e.status !== 428) throw e; await confirmIdentity(); return http(path, body) }
}
function modal(title, content, actions) {
  const d = el('dialog', {}, el('h2', { textContent: title }), ...content, el('div', { className: 'row' }, ...actions))
  d.setAttribute('aria-label', title)
  document.body.append(d); d.addEventListener('close', () => d.remove()); d.showModal()
  return d
}
/** يعيد القيمة المدخلة، أو null عند الإلغاء. */
function ask(title, { text = '', label, value = '', required = true, yes = 'تأكيد', danger = false } = {}) {
  return new Promise(resolve => {
    const input = label ? el('input', { value, maxLength: 200 }) : null, error = el('p', { className: 'error', role: 'alert' })
    let answer = null
    const ok = button(yes, () => {
      if (input && required && !input.value.trim()) return error.textContent = 'هذا الحقل مطلوب'
      answer = input ? input.value.trim() : true; d.close()
    }, danger ? 'danger' : 'primary')
    const d = modal(title, [text && el('p', { textContent: text }), input && field(label, input), error].filter(Boolean), [ok, button('إلغاء', () => d.close())])
    d.addEventListener('close', () => resolve(answer))
    input?.addEventListener('keydown', ev => ev.key === 'Enter' && ok.click())
  })
}
function confirmIdentity() {
  return new Promise((resolve, reject) => {
    const input = el('input', { inputMode: 'numeric', autocomplete: 'one-time-code', maxLength: 20 }), error = el('p', { className: 'error', role: 'alert' })
    let done = false
    const ok = button('تأكيد', async () => {
      ok.disabled = true
      try { await http('admin', { action: 'mfa_verify', code: input.value }); done = true; d.close() }
      catch (e) { error.textContent = e.message; ok.disabled = false }
    }, 'primary')
    const d = modal('تأكيد الهوية', [el('p', { textContent: 'أدخلوا الرمز من تطبيق المصادقة (أو رمزًا احتياطيًا). يبقى التأكيد ١٠ دقائق.' }), field('الرمز', input), error], [ok, button('إلغاء', () => d.close())])
    d.addEventListener('close', () => done ? resolve() : reject(Object.assign(Error('لم تُنفَّذ العملية: لم تؤكَّد الهوية'), { status: 0 })))
    input.addEventListener('keydown', ev => ev.key === 'Enter' && ok.click())
    input.focus()
  })
}
/** ينفذ إجراء إداريًا ويعرض النتيجة أو الخطأ. */
async function act(btn, note, body, after) {
  btn.disabled = true; note.className = 'soft'; note.textContent = 'جارٍ التنفيذ…'
  try { const out = await api('admin', body); note.className = 'ok'; note.textContent = 'تم'; await after?.(out) }
  catch (e) { note.className = 'error'; note.textContent = e.message }
  btn.disabled = false
}
const card = (...kids) => el('section', { className: 'card' }, ...kids)
const heading = text => el('h2', { textContent: text })
const soft = text => el('p', { className: 'soft', textContent: text })
const tag = (text, level = '') => el('span', { className: 'tag ' + level, textContent: text })
const status = () => el('p', { className: 'soft', role: 'status' })

// ---------- الهيكل ----------
let me
const SECTIONS = [
  ['overview', 'نظرة عامة', () => true, overview],
  ['pulse', 'كل ما يحدث', () => me.owner, pulse],
  ['hack', 'الهاكاثونات', () => me.owner, hackathons],
  ['users', 'المستخدمون', p => p('users.read'), users],
  ['clubs', 'الأندية', p => p('clubs.read'), clubs],
  ['analytics', 'المؤشرات', p => p('analytics'), analytics],
  ['tickets', 'رسائل المستخدمين', p => p('tickets'), tickets],
  ['settings', 'الإعدادات والطوارئ', p => p('settings') || p('emergency'), settings],
  ['team', 'الفريق والأمان', p => p('team') || p('security.read'), team],
  ['mfa', 'حماية حسابي', () => true, protection],
]
const allowed = p => me.perms.includes(p)
let turn = 0
async function show(id) {
  const open = SECTIONS.filter(s => s[2](allowed))
  if (!me.owner && !(me.mfa.enabled && me.mfa.verified)) id = 'mfa'
  const section = open.find(s => s[0] === id) ?? open[0]
  const mine = ++turn, main = document.querySelector('main')
  history.replaceState(null, '', '#' + section[0])
  document.querySelectorAll('[data-go]').forEach(b => b.dataset.go === section[0] ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'))
  document.querySelector('.side select').value = section[0]
  main.replaceChildren(el('h1', { textContent: section[1] }), el('p', { className: 'wait', textContent: 'جارٍ التحميل…' }))
  const host = el('div')
  try {
    await section[3](host, () => show(section[0]))
    if (mine === turn) main.replaceChildren(el('h1', { textContent: section[1] }), host)
  } catch (e) {
    if (mine === turn) main.replaceChildren(el('h1', { textContent: section[1] }), card(el('p', { className: 'error', role: 'alert', textContent: e.message }), button('إعادة المحاولة', () => show(section[0]))))
  }
}
function frame() {
  const open = SECTIONS.filter(s => s[2](allowed))
  const jump = select(open.map(s => [s[0], s[1]]), '', 'القسم'); jump.onchange = () => show(jump.value)
  app.replaceChildren(el('div', { className: 'shell' },
    el('nav', { className: 'side', ariaLabel: 'أقسام مركز المؤسسة' }, el('div', { className: 'brand', textContent: 'نَسْج · المؤسسة' }),
      ...open.map(s => { const b = button(s[1], () => show(s[0])); b.dataset.go = s[0]; return b }), jump,
      el('div', { className: 'foot' }, el('a', { href: '/?view=overview', textContent: 'العودة للموقع' }))),
    el('main')))
  show(location.hash.slice(1) || 'overview')
}

// ---------- نظرة عامة ----------
async function overview(host) {
  const d = await api('admin?view=overview')
  const go = k => k === 'companies' ? location.assign('/?view=overview&tab=companies') : k === 'system' ? location.assign('/?view=overview') : show(k)
  host.append(card(heading('يحتاج انتباهكم'), ...(d.alerts.length ? d.alerts.map(a => el('div', { className: 'row spread' },
    el('span', {}, tag(a.level === 'high' ? 'عاجل' : a.level === 'warn' ? 'تنبيه' : 'للعلم', a.level), ' ' + a.text), button('فتح', () => go(a.go)))) : [soft('لا يوجد ما يحتاج إجراءً الآن.')])))
  if (allowed('analytics')) {
    const a = await api('analytics?days=30')
    const pick = ['المسجلون', 'حسابات جديدة', 'نشطون اليوم DAU', 'نشطون شهريًا MAU']
    host.append(el('div', { className: 'grid' }, ...a.metrics.filter(m => pick.includes(m.label)).map(metricCard)),
      card(heading('الأكثر استخدامًا'), ...bars(a.features.slice(0, 5).map(f => [f.label, f.operations]))))
  }
  if (me.owner) host.append(card(heading('أدوات أخرى'), el('p', {}, el('a', { href: '/?view=overview', textContent: 'إنشاء الأندية وقياس الحدود المجانية (مركز التحكم ← حالة النظام)' }))))
}

// ---------- كل ما يحدث: رقم لكل قسم، وضغطة تفتح الأسماء ----------
async function pulse(host) {
  const d = await api('admin?view=pulse')
  const day = x => new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { timeZone: 'UTC', day: 'numeric', month: 'long' }).format(new Date(x + 'T00:00:00Z'))
  const STATE = { submitted: 'بانتظار الاعتماد', approved: 'معتمد', returned: 'معاد', active: 'مفعّلة', pending: 'تنتظر قرارك' }
  const site = (text, href) => el('a', { href, textContent: text })
  const sections = [
    ['الأندية', d.clubs, c => [c.name, 'القائد: ' + (c.owner ?? '—') + ' · الأعضاء ' + c.members + ' · الأنشطة ' + c.activities], () => button('إدارة الأندية', () => show('clubs'))],
    ['الطلاب', d.students, u => [u.name, u.email], () => button('إدارة الحسابات', () => show('users'))],
    ['الشركات', d.companies, c => [c.name, [c.rep, c.email, STATE[c.state]].filter(Boolean).join(' · ')], () => site('القرار والإدارة', '/?view=overview&tab=companies')],
    ['تسليمات الأندية', d.submissions, s => [s.title, [s.club, s.program, s.person, STATE[s.state]].filter(Boolean).join(' · ')]],
    ['مشاركات التحديات', d.challenges, s => [s.person, s.title + ' · ' + s.company]],
    ['أنشطة قادمة', d.activities, a => [a.title, a.club + ' · ' + day(a.day) + ' · المسجلون ' + a.taken]],
    ['تنتظر موافقتك', d.community, p => [p.title || p.text || 'مشاركة', p.person], () => site('مراجعتها في المجتمع', '/?view=overview')],
  ]
  for (const [title, rows, text, tool] of sections) {
    const list = rows.map(r => { const [a, b] = text(r); return el('div', { className: 'line' }, el('b', { textContent: a }), el('small', { className: 'soft', textContent: b })) })
    host.append(el('details', { className: 'card pulse' }, el('summary', {}, el('span', { textContent: title }), el('strong', { textContent: rows.length })),
      ...(list.length ? list : [soft('لا شيء بعد.')]), tool ? el('p', {}, tool()) : null))
  }
}

// ---------- الهاكاثونات «قريبًا» ----------
const HSTATE = { new: 'جديد', review: 'قيد المراجعة', accepted: 'مقبول', rejected: 'مرفوض', archived: 'مؤرشف' }
async function hackathons(host, reload) {
  const d = await api('hackathons?manage=1'), note = status()
  const send = async (btn, body) => {
    btn.disabled = true; note.className = 'soft'; note.textContent = 'جارٍ التنفيذ…'
    try { await api('hackathons', body); await reload() } catch (e) { note.className = 'error'; note.textContent = e.message; btn.disabled = false }
  }
  const stat = (label, n) => el('div', { className: 'card' }, el('strong', { textContent: num(n), style: 'font-size:1.6rem' }), el('p', { className: 'soft', textContent: label }))
  const url = el('input', { type: 'url', dir: 'ltr', placeholder: 'https://', maxLength: 300 }), why = el('input', { maxLength: 300 })
  const add = button('إضافة', () => send(add, { action: 'suggest', url: url.value.trim(), note: why.value.trim() }), 'primary')
  const tips = d.tips.map(t => {
    const state = select(Object.entries(HSTATE), t.state, 'حالة الاقتراح')
    state.onchange = () => send(state, { action: 'review', id: t.id, state: state.value })
    return el('div', { className: 'line' },
      el('a', { href: t.url, target: '_blank', rel: 'noopener noreferrer', dir: 'ltr', textContent: t.url.replace(/^https:\/\//, '') }),
      el('small', { className: 'soft', textContent: [t.name, t.note, when(t.created)].filter(Boolean).join(' · ') }),
      ...(t.times > 1 ? [tag('مكرر ×' + t.times, 'warn')] : []), state)
  })
  host.append(
    ...(d.on ? [] : [card(el('p', { className: 'error', textContent: 'القسم مخفي عن الطلاب الآن. فعّلوه من «الإعدادات والطوارئ».' }))]),
    el('div', { className: 'grid' }, stat('طلبوا التنبيه', d.interested), stat('شافوا القسم', d.viewers), stat('اقتراحات', d.tips.length)),
    card(heading('الاقتراحات'), note, ...(tips.length ? tips : [soft('لا اقتراحات بعد.')])),
    card(heading('إضافة فرصة يدويًا'), field('الرابط الرسمي', url), field('ملاحظة (اختياري)', why), el('p', {}, add)),
    el('details', { className: 'card pulse' }, el('summary', {}, el('span', { textContent: 'المهتمون' }), el('strong', { textContent: d.interested })),
      ...(d.people.length ? d.people.map(p => el('div', { className: 'line' }, el('b', { textContent: p.name }), el('small', { className: 'soft', textContent: p.email }))) : [soft('لا أحد بعد.')]),
      el('p', {}, el('a', { href: '/api/nasj/hackathons?export=1', download: '', textContent: 'تصدير القائمة (CSV) — يُسجَّل في السجل الأمني' }))),
    el('p', { className: 'soft', textContent: 'تنبيه الإطلاق لا يُرسل بالبريد تلقائيًا؛ استخدموا القائمة وقت الإطلاق.' }))
}

// ---------- المستخدمون ----------
const KIND = { owner: 'مالك', founder: 'مؤسس', super: 'إداري', technical: 'تقني', support: 'دعم', analyst: 'محلل', custom: 'دور مخصص', company: 'شركة', student: 'طالب' }
async function users(host, reload) {
  const q = el('input', { type: 'search', maxLength: 80 }), state = select([['', 'الكل'], ['new', 'جدد (٧ أيام)'], ['held', 'موقوفون'], ['admin', 'إداريون']], '', 'الحالة')
  const list = el('div')
  let from = 0, turn_ = 0
  async function load() {
    const mine = ++turn_
    list.replaceChildren(soft('جارٍ البحث…'))
    try {
      const d = await api(`admin?view=users&q=${encodeURIComponent(q.value)}&state=${state.value}&from=${from}`)
      if (mine !== turn_) return
      const prev = button('السابق', () => { from -= d.page; load() }), next = button('التالي', () => { from += d.page; load() })
      prev.disabled = !from; next.disabled = from + d.page >= d.total
      list.replaceChildren(el('p', { className: 'soft', role: 'status', textContent: num(d.total) + ' حساب' }), d.rows.length ? table(['الاسم', 'البريد', 'النوع', 'الحالة', 'أنشئ', 'آخر دخول', ''],
        d.rows.map(r => [r.name, r.email, KIND[r.kind] ?? r.kind, r.held ? tag('موقوف', 'high') : r.live ? tag('له جلسة') : '—', when(r.created), when(r.last_login), button('التفاصيل', () => person(r.id, load))])) : soft('لا نتائج.'),
        el('div', { className: 'row' }, prev, next))
    } catch (e) { list.replaceChildren(el('p', { className: 'error', role: 'alert', textContent: e.message })) }
  }
  let timer
  q.oninput = () => { clearTimeout(timer); timer = setTimeout(() => { from = 0; load() }, 350) }
  state.onchange = () => { from = 0; load() }
  const note = status()
  const exporter = button('تصدير Excel', async () => {
    if (!await ask('تصدير بيانات المستخدمين', { text: 'سيخرج ملف فيه أسماء وعناوين بريد وأرقام جوال. يُسجَّل هذا التصدير باسمكم.', yes: 'تصدير' })) return
    act(exporter, note, { action: 'export_users' }, async out => save(await xlsx([{ name: 'المستخدمون', header: ['الاسم', 'البريد', 'الرقم الجامعي', 'رقم الجوال', 'أنشئ', 'آخر دخول'],
      rows: out.rows.map(r => [r.name, r.email, r.student ?? '', r.phone ?? '', when(r.created), when(r.last_login)]) }]), 'nasj-users.xlsx'))
  })
  host.append(card(field('بحث بالاسم أو البريد', q), field('الحالة', state), allowed('users.manage') ? exporter : null, note), card(list))
  await load()
}
async function person(id, reload) {
  const d = await api('admin?view=user&id=' + id), note = status()
  const run = (label, body, confirm, cls = '') => {
    const b = button(label, async () => {
      const answer = await ask(label, confirm)
      if (answer === null) return
      act(b, note, { ...body, id, ...(body.action === 'rename' ? { name: answer.name, reason: answer.reason } : typeof answer === 'string' && { reason: answer }) }, async () => { dialog.close(); await reload() })
    }, cls)
    return b
  }
  const rename = button('تصحيح الاسم', async () => {
    const name = await ask('تصحيح الاسم', { label: 'الاسم الثلاثي الصحيح', value: d.name }); if (name === null) return
    const reason = await ask('سبب التصحيح', { label: 'السبب' }); if (reason === null) return
    act(rename, note, { action: 'rename', id, name, reason }, async () => { dialog.close(); await reload() })
  })
  const dialog = modal(d.name, [
    el('p', { textContent: d.email }), soft(`أنشئ ${when(d.created)} · آخر دخول ${when(d.last_login)} · جلسات مفتوحة ${d.sessions} · شهادات ${d.certificates}`),
    d.held ? el('p', { className: 'error', textContent: 'موقوف: ' + d.held.reason }) : null,
    el('h3', { textContent: 'العضويات' }), d.memberships.length ? table(['النادي', 'المسمى', 'الحالة'], d.memberships.map(m => [m.club, m.position, m.state === 'active' ? 'نشطة' : 'منتهية'])) : soft('لا عضويات.'),
    el('h3', { textContent: 'آخر الأحداث الأمنية' }), d.security.length ? table(['الوقت', 'الحدث'], d.security.slice(0, 8).map(s => [when(s.ts), SECURITY[s.kind] ?? s.kind])) : soft('لا شيء.'),
    note,
  ].filter(Boolean), [
    allowed('users.signout') ? run('إنهاء الجلسات', { action: 'signout' }, { text: 'سيخرج الحساب من كل أجهزته.' }) : null,
    allowed('users.manage') ? (d.held ? run('إعادة التفعيل', { action: 'release' }, { text: 'سيتمكن من الدخول من جديد.' }) : run('إيقاف الحساب', { action: 'hold' }, { label: 'سبب الإيقاف', danger: true, yes: 'إيقاف' }, 'danger')) : null,
    allowed('users.manage') ? rename : null,
    button('إغلاق', () => dialog.close()),
  ].filter(Boolean))
}

// ---------- الأندية ----------
async function clubs(host, reload) {
  const d = await api('admin?view=clubs'), note = status()
  const toggle = c => {
    const b = button(c.suspended ? 'إعادة التشغيل' : 'إيقاف', async () => {
      const answer = await ask((c.suspended ? 'إعادة تشغيل ' : 'إيقاف ') + c.name, c.suspended ? { text: 'سيعود النادي للعمل.' } : { text: 'يصبح النادي للقراءة فقط. لا تُحذف أي بيانات.', label: 'السبب', danger: true, yes: 'إيقاف' })
      if (answer !== null) act(b, note, { action: c.suspended ? 'resume' : 'suspend', club: c.id, reason: typeof answer === 'string' ? answer : '' }, reload)
    }, c.suspended ? '' : 'danger')
    return b
  }
  host.append(card(note, d.rows.length ? table(['النادي', 'القائد', 'الأعضاء', 'الأنشطة', 'الشهادات', 'آخر نشاط', 'الحالة', ''],
    d.rows.map(c => [c.name, c.owner, num(c.members), num(c.activities), num(c.certificates), when(c.last), c.suspended ? tag('موقوف: ' + c.reason, 'high') : tag('يعمل'), allowed('clubs.manage') ? toggle(c) : ''])) : soft('لا أندية بعد. أنشئوا ناديًا من مركز التحكم.')),
    card(el('a', { href: '/?view=overview', textContent: 'إنشاء نادٍ أو إدارة قياداته من مركز التحكم' })))
}

// ---------- المؤشرات ----------
function metricCard(m) {
  const diff = m.previous === null || m.value === null ? null : Math.round((m.value - m.previous) * 10) / 10
  return card(el('div', { className: 'soft', textContent: m.label }), el('div', { className: 'big', textContent: num(m.value) + (m.value === null ? '' : m.unit) }),
    diff === null ? null : el('div', { className: diff > 0 ? 'up' : diff < 0 ? 'down' : 'soft', textContent: diff ? (diff > 0 ? '▲ ' : '▼ ') + num(Math.abs(diff)) + ' عن الفترة السابقة' : 'كالفترة السابقة' }),
    el('details', {}, el('summary', { className: 'soft', textContent: 'كيف يُحسب؟' }), soft(m.how)))
}
function bars(rows) {
  const top = Math.max(1, ...rows.map(r => r[1]))
  return rows.length ? rows.map(([label, v]) => el('div', { className: 'bar' }, el('span', { textContent: label }), el('span', {}, Object.assign(el('i'), { style: `width:${v / top * 100}%` })), el('span', { textContent: num(v) }))) : [soft('لا بيانات بعد.')]
}
function spark(series, label) {
  const top = Math.max(1, ...series.map(s => s.n))
  const box = el('div', { className: 'spark', role: 'img', ariaLabel: `${label}: المجموع ${series.reduce((a, s) => a + s.n, 0)}` },
    ...series.map(s => Object.assign(el('i', { title: `${s.day}: ${s.n}` }), { style: `height:${s.n / top * 100}%` })))
  return el('div', {}, el('h3', { textContent: `${label} · ${num(series.reduce((a, s) => a + s.n, 0))}` }), box)
}
const PANELS = [['metrics', 'الأرقام الأساسية'], ['trend', 'الاتجاه اليومي'], ['funnels', 'مسارات التحويل'], ['features', 'استخدام الخصائص'], ['clubs', 'الأندية'], ['activities', 'البرامج والأنشطة'], ['skills', 'المهارات'], ['devices', 'الأجهزة والمتصفحات']]
function layout() {
  let saved
  try { saved = JSON.parse(localStorage.getItem('nasj-panels')) } catch {}
  const known = PANELS.map(p => p[0])
  const list = (Array.isArray(saved) ? saved.filter(x => known.includes(x.id)) : [])
  for (const id of known) if (!list.some(x => x.id === id)) list.push({ id, on: true })
  return list
}
const keep = list => { try { localStorage.setItem('nasj-panels', JSON.stringify(list)) } catch {} }
async function analytics(host) {
  const days = select([['7', 'آخر ٧ أيام'], ['30', 'آخر ٣٠ يومًا'], ['90', 'آخر ٩٠ يومًا']], '30', 'الفترة')
  const body = el('div'), arrange = el('div')
  let data, panels = layout()
  const rows = () => [['القسم', 'البند', 'القيمة', 'السابق', 'طريقة الحساب'],
    [...data.metrics.map(m => ['أساسي', m.label, m.value ?? '', m.previous ?? '', m.how]),
      ...data.features.map(f => ['الخصائص', f.label, f.operations, f.previous, `مستخدمون ${f.users}، عادوا للاستخدام ${f.repeat}`]),
      ...data.clubs.map(c => ['الأندية', c.name, c.actions, '', `أعضاء ${c.members}، أنشطة ${c.activities}، حضور ${c.attendance ?? '—'}٪`]),
      ...Object.entries(data.funnels).flatMap(([k, steps]) => steps.map(s => [k === 'student' ? 'مسار الطالب' : 'مسار النادي', s.label, s.value, '', s.ofPrevious === null ? '' : s.ofPrevious + '٪ من الخطوة السابقة']))]]
  const download = (label, ext, make) => button(label, async () => { if (data) { const [header, ...r] = [rows()[0], ...rows()[1]]; save(await make(header, r), `nasj-analytics-${data.days}d.${ext}`) } })
  const draw = () => {
    const make = {
      metrics: () => el('div', { className: 'grid' }, ...data.metrics.map(metricCard)),
      trend: () => card(heading('الاتجاه اليومي'), spark(data.trend.signups, 'تسجيل حسابات'), spark(data.trend.logins, 'دخول'), spark(data.trend.registrations, 'تسجيل في الأنشطة')),
      funnels: () => el('div', { className: 'grid' }, ...[['student', 'رحلة الطالب'], ['club', 'رحلة النادي']].map(([k, t]) => card(heading(t), ...bars(data.funnels[k].map(s => [s.label + (s.ofPrevious === null ? '' : ` (${s.ofPrevious}٪)`), s.value]))))),
      features: () => card(heading('استخدام الخصائص'), table(['الخاصية', 'العمليات', 'السابقة', 'المستخدمون', 'كرروا'], data.features.map(f => [f.label, num(f.operations), num(f.previous), num(f.users), num(f.repeat)]))),
      clubs: () => card(heading('الأندية'), soft('المقارنة العادلة: العمليات لكل عضو، لا العدد المطلق وحده.'), data.clubs.length ? table(['النادي', 'الأعضاء', 'العمليات', 'لكل عضو', 'الأنشطة', 'الحضور', ''],
        data.clubs.map(c => [c.name, num(c.members), num(c.actions), num(c.perMember), num(c.activities), c.attendance === null ? '—' : c.attendance + '٪', c.idle ? tag('بلا نشاط ٣٠ يومًا', 'warn') : ''])) : soft('لا أندية بعد.')),
      activities: () => card(heading('أكثر البرامج والأنشطة تسجيلًا'), data.activities.length ? table(['النشاط', 'النادي', 'التاريخ', 'المسجلون', 'الحضور', 'النسبة', 'الشهادات'],
        data.activities.map(a => [a.title, a.club, a.day, num(a.registrations), num(a.attended), a.rate === null ? '—' : a.rate + '٪', num(a.certificates)])) : soft('لا أنشطة في الفترة.')),
      skills: () => card(heading('المهارات'), soft('الاهتمام شيء، والحضور شيء، والإتقان المقيَّم شيء آخر. هذه لا تقيس الإتقان.'), el('h3', { textContent: 'في شهادات صادرة' }),
        ...bars(data.skills.offered.map(s => [s.skill, s.people])), el('h3', { textContent: 'اهتمامات الطلاب المعلنة' }), ...bars(data.skills.wanted.map(s => [s.topic, s.n]))),
      devices: () => card(heading('الأجهزة والمتصفحات (تقديري)'), ...bars(data.devices), ...bars(data.browsers)),
    }
    body.replaceChildren(...panels.filter(p => p.on).map(p => make[p.id]()), card(heading('حدود هذه الأرقام'), ...data.notes.map(soft), soft('آخر تحديث: ' + when(data.generated))))
  }
  const editor = () => arrange.replaceChildren(...panels.map((p, i) => {
    const title = PANELS.find(x => x[0] === p.id)[1]
    const move = d => { [panels[i], panels[i + d]] = [panels[i + d], panels[i]]; keep(panels); editor(); draw() }
    const up = button('↑', () => move(-1)), down = button('↓', () => move(1))
    up.disabled = !i; down.disabled = i === panels.length - 1; up.ariaLabel = 'تقديم ' + title; down.ariaLabel = 'تأخير ' + title
    const box = el('input', { type: 'checkbox', checked: p.on, onchange: () => { p.on = box.checked; keep(panels); draw() } })
    return el('div', { className: 'row' }, el('label', { className: 'check' }, box, title), up, down)
  }))
  const load = async () => {
    body.replaceChildren(el('p', { className: 'wait', textContent: 'جارٍ الحساب…' }))
    try { data = await api('analytics?days=' + days.value); draw() }
    catch (e) { body.replaceChildren(card(el('p', { className: 'error', role: 'alert', textContent: e.message }), button('إعادة المحاولة', load))) }
  }
  days.onchange = load
  editor()
  host.append(card(field('الفترة', days), el('div', { className: 'row' }, download('Excel', 'xlsx', (header, r) => xlsx([{ name: 'المؤشرات', header, rows: r }])), download('CSV', 'csv', csv), button('طباعة أو PDF', () => print())),
    el('details', {}, el('summary', { textContent: 'ترتيب اللوحة وإخفاء أقسامها' }), arrange)), body)
  await load()
}

// ---------- الرسائل ----------
const TICKET = { bug: 'مشكلة تقنية', idea: 'اقتراح', complaint: 'شكوى', report: 'بلاغ إساءة', correction: 'تصحيح بيانات', deletion: 'طلب حذف' }
async function tickets(host) {
  const state = select([['new', 'جديدة'], ['open', 'قيد المتابعة'], ['planned', 'مجدولة'], ['done', 'تمت'], ['closed', 'مغلقة'], ['', 'الكل']], '', 'الحالة')
  const list = el('div')
  async function load() {
    const d = await api('admin?view=tickets&state=' + state.value)
    list.replaceChildren(
      d.byFeature.length ? card(heading('الأكثر تكرارًا (غير المغلقة)'), ...bars(d.byFeature.map(f => [TICKET[f.kind] + (f.feature ? ' · ' + f.feature : ''), f.n]))) : null,
      ...(d.rows.length ? d.rows.map(t => {
        const reply = el('textarea', { rows: 2, maxLength: 800, value: t.reply })
        const st = select([['new', 'جديدة'], ['open', 'قيد المتابعة'], ['planned', 'مجدولة'], ['done', 'تمت'], ['closed', 'مغلقة']], t.state, 'الحالة')
        const pr = select([['', 'بلا أولوية'], ['P0', 'P0 حرجة'], ['P1', 'P1 عالية'], ['P2', 'P2 متوسطة'], ['P3', 'P3 منخفضة']], t.priority, 'الأولوية')
        const sv = select([['', 'بلا تصنيف'], ['critical', 'حرج'], ['high', 'مرتفع'], ['medium', 'متوسط'], ['low', 'بسيط']], t.severity, 'الخطورة')
        const note = status()
        const send = button('حفظ', () => act(send, note, { action: 'ticket', id: t.id, state: st.value, priority: pr.value, severity: sv.value, reply: reply.value }), 'primary')
        return card(el('h3', { textContent: `${TICKET[t.kind] ?? t.kind} · ${t.name}` }), soft(`${t.email} · ${when(t.created)}`), el('p', { textContent: t.message }),
          field('الرد (يصل إشعارًا)', reply), el('div', { className: 'row' }, st, pr, sv, send), note)
      }) : [card(soft('لا رسائل في هذه الحالة.'))]))
  }
  state.onchange = () => load().catch(e => list.replaceChildren(el('p', { className: 'error', textContent: e.message })))
  host.append(card(field('الحالة', state)), list)
  await load()
}

// ---------- الإعدادات والطوارئ ----------
async function settings(host, reload) {
  const d = await api('admin?view=settings'), c = d.config, note = status()
  const check = (label, on) => { const box = el('input', { type: 'checkbox', checked: on }); return [box, el('label', { className: 'check' }, box, label)] }
  const [maintenance, m] = check('وضع الصيانة: التصفح فقط، ولا تعديل لغير الإداريين', c.maintenance)
  const [signup, s] = check('قبول تسجيل حسابات جديدة', c.signup)
  const notice = el('input', { value: c.notice, maxLength: 300 })
  const features = Object.entries(d.features).map(([key, label]) => {
    const [on, row] = check(label, c.features[key].on)
    const exempt = el('select', { multiple: true, ariaLabel: 'أندية مستثناة من إيقاف ' + label }, ...d.clubs.map(x => el('option', { value: x.id, textContent: x.name, selected: c.features[key].clubs.includes(x.id) })))
    return { key, on, exempt, node: el('div', {}, row, el('details', {}, el('summary', { className: 'soft', textContent: 'إبقاؤها لأندية محددة عند الإيقاف (إطلاق تدريجي)' }), exempt)) }
  })
  const read = () => ({ maintenance: maintenance.checked, signup: signup.checked, notice: notice.value,
    features: Object.fromEntries(features.map(f => [f.key, { on: f.on.checked, clubs: [...f.exempt.selectedOptions].map(o => o.value) }])) })
  const saveBtn = button('حفظ التغييرات', async () => {
    const reason = await ask('تأكيد تغيير الإعدادات', { text: 'يسري على كل المستخدمين فورًا، ويمكن الرجوع عنه من السجل أدناه.', label: 'سبب التغيير' })
    if (reason !== null) act(saveBtn, note, { action: 'config', config: read(), reason }, reload)
  }, 'primary')
  host.append(card(heading('الإعلان العام'), field('يظهر أعلى الموقع لكل الزوار (اتركوه فارغًا لإخفائه)', notice)),
    card(heading('الطوارئ'), m, s),
    card(heading('الخصائص'), soft('إلغاء التحديد يوقف الخاصية في الخادم. البيانات تبقى كما هي.'), ...features.map(f => f.node)),
    card(saveBtn, note),
    card(heading('سجل الإصدارات'), d.versions.length ? table(['الوقت', 'من', 'السبب', ''], d.versions.map(v => {
      const back = button('رجوع لهذا', async () => {
        const reason = await ask('الرجوع إلى إعدادات ' + when(v.ts), { label: 'السبب' })
        if (reason !== null) act(back, note, { action: 'rollback', version: v.seq, reason }, reload)
      })
      return [when(v.ts), v.name ?? '', v.reason, back]
    })) : soft('لم تتغير الإعدادات بعد.')))
}

// ---------- الفريق والسجلات ----------
const SECURITY = { login: 'دخول', login_failed: 'دخول فاشل', mfa_enabled: 'تفعيل التحقق بخطوتين', mfa_failed: 'رمز تحقق خاطئ', mfa_recovery_used: 'استخدام رمز احتياطي', role_change: 'تغيير دور', view_user: 'اطلاع على حساب', hold: 'إيقاف حساب', release: 'إعادة تفعيل', signout: 'إنهاء جلسات', export_users: 'تصدير المستخدمين', data_corrected: 'تصحيح بيانات' }
async function team(host, reload) {
  if (allowed('team')) {
    const d = await api('admin?view=team'), note = status()
    const email = el('input', { type: 'email', dir: 'ltr', maxLength: 200 })
    const level = select([...Object.entries(me.levels).filter(([k]) => k !== 'custom').map(([k, v]) => [k, v.label]), ...d.roles.map(r => ['custom:' + r.id, r.name])], 'support', 'المستوى')
    const add = button('منح الصلاحية', async () => {
      if (!email.value.trim()) return note.textContent = 'اكتبوا البريد'
      if (!await ask('منح صلاحية إدارية', { text: `${email.value.trim()} ← ${level.selectedOptions[0].textContent}. سيُطلب منه تفعيل التحقق بخطوتين.` })) return
      const custom = level.value.startsWith('custom:')
      act(add, note, { action: 'admin_set', email: email.value, level: custom ? 'custom' : level.value, role: custom ? level.value.slice(7) : undefined }, reload)
    }, 'primary')
    const roleName = el('input', { maxLength: 40 }), boxes = Object.entries(me.permNames).map(([k, v]) => { const box = el('input', { type: 'checkbox', value: k }); return [box, el('label', { className: 'check' }, box, v)] })
    const saveRole = button('حفظ الدور', () => act(saveRole, note, { action: 'role_save', name: roleName.value, perms: boxes.filter(b => b[0].checked).map(b => b[0].value) }, reload))
    host.append(card(heading('المالكون'), soft('المالك يُنشأ من الطرفية فقط، ولا يغيّره أحد من الموقع.'), table(['الاسم', 'البريد'], d.owners.map(o => [o.name, o.email]))),
      card(heading('الحسابات الإدارية'), d.admins.length ? table(['الاسم', 'البريد', 'المستوى', 'التحقق بخطوتين', ''], d.admins.map(a => {
        const del = button('سحب الصلاحية', async () => { if (await ask('سحب صلاحية ' + a.name, { text: 'تنتهي جلساته فورًا.', danger: true, yes: 'سحب' })) act(del, note, { action: 'admin_remove', id: a.id }, reload) }, 'danger')
        return [a.name, a.email, a.role ?? me.levels[a.level]?.label, a.mfa ? tag('مفعّل') : tag('غير مفعّل', 'warn'), del]
      })) : soft('لا إداريين غيركم.'), field('بريد صاحب حساب مسجل', email), field('المستوى', level), add, note),
      card(el('details', {}, el('summary', { textContent: 'إنشاء دور مخصص' }), field('اسم الدور', roleName), ...boxes.map(b => b[1]), saveRole)))
  }
  if (allowed('security.read')) {
    const d = await api('admin?view=security')
    host.append(card(heading('السجل الأمني (آخر ١٠٠)'), soft('لا يمكن تعديله أو حذفه من الموقع.'), table(['الوقت', 'الحدث', 'الحساب', 'المنفذ', 'تفاصيل'], d.rows.map(r => [when(r.ts), SECURITY[r.kind] ?? r.kind, r.user ?? '', r.actor ?? '', r.detail]))),
      card(heading('سجل العمليات الإدارية (آخر ١٠٠)'), table(['الوقت', 'العملية', 'المنفذ', 'السبب أو التفاصيل'], d.admin.map(r => [when(r.ts), r.kind, r.actor ?? '', r.detail]))))
  }
}

// ---------- التحقق بخطوتين ----------
async function protection(host) {
  const info = await http('admin')
  me.mfa = info.mfa
  if (!info.mfa.ready) return host.append(card(el('p', { className: 'error', textContent: 'لم يُضف السر MFA_KEY في Cloudflare بعد. راجعوا «دليل تفعيل حساب المالك».' })))
  if (info.mfa.enabled) {
    const verify = button('تأكيد هويتي الآن', async () => { try { await confirmIdentity(); me.mfa.verified = true; frame() } catch {} }, 'primary')
    return host.append(card(heading('التحقق بخطوتين مفعّل'), soft(info.mfa.verified ? 'هويتكم مؤكدة الآن.' : 'أكّدوا هويتكم لفتح الأقسام وتنفيذ العمليات الحساسة.'), info.mfa.verified ? null : verify,
      soft('فقدتم الهاتف؟ استخدموا رمزًا احتياطيًا، أو أعيدوا التفعيل من الطرفية حسب دليل الاستعادة.')))
  }
  const note = status(), box = el('div')
  const start = button('بدء التفعيل', async () => {
    start.disabled = true
    try {
      const d = await http('admin', { action: 'mfa_start' }), qr = qrcode(0, 'M')
      qr.addData(d.url); qr.make()
      const img = el('img', { src: 'data:image/svg+xml;utf8,' + encodeURIComponent(qr.createSvgTag({ cellSize: 5, margin: 16, scalable: true })), alt: 'رمز QR لتطبيق المصادقة', width: 220 })
      img.style.background = '#fff'
      const code = el('input', { inputMode: 'numeric', maxLength: 10, autocomplete: 'one-time-code' })
      const confirm = button('تأكيد الرمز', async () => {
        confirm.disabled = true
        try {
          const out = await http('admin', { action: 'mfa_confirm', code: code.value })
          box.replaceChildren(heading('احفظوا الرموز الاحتياطية الآن'), soft('تظهر مرة واحدة. كل رمز يُستخدم مرة إذا فقدتم الهاتف.'), el('div', { className: 'row' }, ...out.codes.map(x => el('code', { textContent: x }))),
            button('حفظتها، متابعة', () => { me.mfa = { ...me.mfa, enabled: true, verified: true }; frame() }, 'primary'))
        } catch (e) { note.className = 'error'; note.textContent = e.message; confirm.disabled = false }
      }, 'primary')
      box.replaceChildren(el('p', { textContent: '١) افتحوا تطبيق مصادقة (مثل Google Authenticator) وامسحوا الرمز.' }), img,
        el('p', { textContent: 'أو أدخلوا المفتاح يدويًا:' }), el('code', { textContent: d.secret }), el('p', { textContent: '٢) اكتبوا الرقم الظاهر في التطبيق:' }), field('الرمز من التطبيق', code), confirm)
    } catch (e) { note.className = 'error'; note.textContent = e.message; start.disabled = false }
  }, 'primary')
  box.append(start)
  host.append(card(heading('فعّلوا التحقق بخطوتين'), soft('مطلوب قبل أي تغيير من مركز المؤسسة.'), box, note))
}

try { me = await http('admin'); frame() }
catch (e) {
  app.replaceChildren(el('p', { className: 'wait' }, e.status === 401 ? 'سجلوا الدخول من الموقع أولًا. ' : e.status === 404 ? 'هذه الصفحة للحسابات الإدارية. ' : e.message + ' ', el('a', { href: '/?view=overview', textContent: 'العودة للموقع' })))
}
