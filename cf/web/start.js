// البداية الواضحة: أمثلة تجريبية يمكن إخفاؤها، وخطوات أولى لمن لا بيانات له بعد، وترتيب أخف على الجوال.
const TOUR = '/?demo=1&role=leader2&view=board'
const KEY = 'nj-demo', root = document.documentElement
const read = () => { try { return localStorage.getItem(KEY) } catch { return null } }
let picked = '', chosen = read(), session = {}, mine = null, full = false

const h = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(Boolean)); return e }
const go = q => location.assign('?view=overview&' + q)

const style = h('style', { textContent: `
.nj-demo-bar{order:2!important;display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;padding:14px 16px;border:1px dashed #f0dfae66;border-radius:18px;background:#f0dfae0d;color:#f3ece6;font:400 14px/1.7 Almarai,system-ui}
.nj-demo-bar b{display:inline-block;margin-inline-end:8px;padding:2px 10px;border-radius:999px;background:#f0dfae;color:#1d1306;font-size:12px}
.nj-demo-bar p{margin:0;flex:1 1 220px}
.nj-demo-bar div{display:flex;flex-wrap:wrap;gap:8px}
.nj-demo-bar button,.nj-first button{min-height:44px;padding:10px 18px;border-radius:999px;border:1px solid #ffffff2e;background:none;color:inherit;font:700 14px Almarai,system-ui;cursor:pointer}
.nj-demo-bar button.on,.nj-first li button{background:#f0dfae!important;border-color:#f0dfae!important;color:#1d1306!important}
.nj-hide-sched .schedule-showcase,.nj-hide-chal .nj-hch{display:none!important}
.nj-first{margin:0 0 16px;padding:18px;border:1px solid #f0dfae55;border-radius:22px;background:linear-gradient(160deg,#2a1d22,#171013);color:#f3ece6;text-align:start}
.nj-first h2{margin:0;font:700 20px Almarai,system-ui}
.nj-first>p{margin:4px 0 14px;color:#cfc3c6;font-size:14px}
.nj-first ol{list-style:none;margin:0 0 6px;padding:0;display:grid;gap:10px;counter-reset:s}
.nj-first li{counter-increment:s;display:flex;align-items:center;gap:12px;padding:12px;border-radius:16px;background:#ffffff0a}
.nj-first li:before{content:counter(s);flex:none;width:30px;height:30px;display:grid;place-items:center;border-radius:50%;border:1px solid #f0dfae88;color:#f0dfae;font-weight:700}
.nj-first li span{flex:1;min-width:0;font:700 14px/1.6 Almarai,system-ui}
.nj-first li small{display:block;font-weight:400;color:#b9adb1}
.nj-first li button{flex:none}
.nj-first>button{border:0;text-decoration:underline;color:#cfc3c6;font-weight:400}
.nj-later-new{display:none!important}
@media(max-width:760px){
  html .schedule-showcase ol.day-agenda>li.is-free,html .schedule-showcase ol.day-agenda>li.tlm{display:none!important}
  html body #root .schedule-showcase .day-entries>.nj-entry:not(#_d){flex-wrap:nowrap!important;align-items:center!important}
  html body #root .schedule-showcase .nj-entry:not(#_d)>button:first-child{flex:1 1 0!important;min-width:0!important}
  html body #root .schedule-showcase .nj-entry:not(#_d)>button.nj-addcal{flex:0 0 40px!important;width:40px!important;min-width:40px!important;height:40px!important;margin:0!important}
  .nj-first li{flex-wrap:wrap}
  .nj-first li button{width:100%}
}` })
document.head.append(style)

function demo() {
  const host = document.querySelector('.home-sections')
  if (!host) return
  const real = session.real ?? {}
  // اختيار الزائر يغلب. بلا اختيار: تظهر الأمثلة ما لم يوجد محتوى حقيقي أو كان الحساب لشركة
  // الزائر قبل الدخول: الأمثلة تظهر دائمًا. بعد تسجيل الدخول: تختفي ما لم يطلبها الحساب بنفسه
  const visitor = !session.user
  const shown = k => visitor ? picked !== 'off' : chosen === 'on'
  const sched = shown('activities'), chal = shown('challenges'), any = sched || chal
  root.classList.toggle('nj-hide-sched', !sched)
  root.classList.toggle('nj-hide-chal', !chal)
  const state = `${sched}${chal}`
  let bar = host.querySelector(':scope>.nj-demo-bar')
  if (bar?.dataset.state === state) return
  const toggle = h('button', { type: 'button', className: any ? '' : 'on', textContent: any ? 'إخفاء التجريبي' : 'عرض التجريبي', onclick: () => {
    chosen = any ? 'off' : 'on'; if (visitor) picked = chosen
    try { localStorage.setItem(KEY, chosen) } catch {}
    demo(); document.querySelector('.nj-demo-bar button')?.focus()
  } })
  const text = any ? 'المواعيد والتحديات هنا أمثلة للتجربة، وليست حقيقية.'
    : real.activities || real.challenges ? 'الأمثلة مخفية. المنشور الحقيقي تجدونه داخل مساحتكم.'
    : 'الأمثلة مخفية. تظهر المواعيد والتحديات الحقيقية أول ما تنشرها الأندية والشركات.'
  const next = h('div', {}, toggle, h('button', { type: 'button', textContent: 'لوحة رواد الصناعة التجريبية', onclick: () => location.assign(TOUR) }), !any && h('button', { type: 'button', textContent: 'تصفح الأندية', onclick: () => document.querySelector('.clubs-showcase')?.scrollIntoView({ behavior: 'smooth' }) }))
  const fresh = h('aside', { className: 'nj-demo-bar' }, h('p', {}, h('b', { textContent: 'تجريبي' }), text), next)
  fresh.dataset.state = state
  bar ? bar.replaceWith(fresh) : host.append(fresh)
}

function step(title, note, label, run) {
  return h('li', {}, h('span', {}, title, h('small', { textContent: note })), h('button', { type: 'button', textContent: label, onclick: run }))
}

// لوحة الطالب تُرسم داخل Shadow DOM، فنضيف البطاقة وتنسيقها داخلها
const seen = new WeakSet()
let tick = () => {}
function firstSteps() {
  const page = document.querySelector('.gx-host')?.shadowRoot, q = new URLSearchParams(location.search)
  if (!page) return
  if (!seen.has(page)) { seen.add(page); new MutationObserver(() => tick()).observe(page, { childList: true, subtree: true }) }
  const head = [...page.querySelectorAll('h1,h2')].find(e => e.textContent.startsWith('أهلًا'))
  const fresh = !!(head && mine && !mine.clubs.length && !mine.tasks.length && !session.user.founder && !q.get('tab') && !q.get('hub') && !q.get('ops'))
  if (!fresh) { page.querySelector('.nj-first')?.remove(); page.querySelectorAll('.nj-later-new').forEach(n => n.classList.remove('nj-later-new')); return }
  if (!page.querySelector('style[data-nj]')) { const own = style.cloneNode(true); own.dataset.nj = ''; page.append(own) }
  const grid = [...page.querySelectorAll('.grid')].find(e => e.textContent.includes('أنديتي') && e.textContent.includes('مهامي المفتوحة'))
  if (!grid) return
  let top = head
  while (top.parentElement && !top.parentElement.contains(grid)) top = top.parentElement
  // كل ما بعد العنوان أصفار وصناديق فارغة لمن لم ينضم بعد: يُطوى ولا يُحذف
  for (let n = top.nextElementSibling; n; n = n.nextElementSibling)
    if (!n.matches('.nj-first,style') && !/دعوة قيادية|طلب تسجيل الشركة|إشعارات جديدة/.test(n.textContent)) n.classList.toggle('nj-later-new', !full)
  if (page.querySelector('.nj-first')) return
  // حساب شركة لم يُعتمد بعد يظهر له شريط الطلب في الصفحة
  const applying = !session.work && /طلب تسجيل الشركة/.test(document.body.innerText + page.textContent)
  const steps = session.work || applying
    ? [step(applying ? 'أكملوا طلب تسجيل الشركة' : 'افتحوا مساحة الشركة', applying ? 'بعد اعتماده تنشرون التحديات وتتابعون المشاركات.' : 'منها تنشرون التحديات وتتابعون المشاركات.', applying ? 'فتح الطلب' : 'فتحها', () => go('tab=company')),
       step('جرّبوا بالأمثلة', 'الرئيسية فيها تحديات تجريبية تقدرون تخفونها.', 'عرضها', () => { try { localStorage.setItem(KEY, 'on') } catch {} location.assign('/') })]
    : [step('انضموا إلى نادٍ', 'تصفحوا الأندية وأرسلوا طلب الانضمام.', 'تصفح الأندية', () => go('hub=clubs')),
       step('اختاروا اهتماماتكم', 'لتصلكم تذكيرات الأنشطة المناسبة.', 'اختيار', () => go('tab=interests')),
       step('تابعوا الأنشطة', 'لقاءات وورش تسجلون فيها بضغطة.', 'عرض الأنشطة', () => go('tab=activities'))]
  const more = h('button', { type: 'button', textContent: 'عرض اللوحة كاملة', onclick: () => { full = !full; more.textContent = full ? 'طي اللوحة' : 'عرض اللوحة كاملة'; firstSteps() } })
  const sample = h('button', { type: 'button', textContent: 'شوفوا مثالًا: لوحة رواد الصناعة (تجريبي)', onclick: () => location.assign(TOUR) })
  top.after(h('section', { className: 'nj-first', ariaLabel: 'خطوات البداية' },
    h('h2', { textContent: 'ابدؤوا من هنا' }), h('p', { textContent: 'ما عندكم بيانات بعد، وهذا طبيعي. تمتلئ لوحتكم مع أول خطوة.' }), h('ol', {}, ...steps), sample, more))
}

export async function start(s) {
  session = s
  // داخل الوضع التجريبي: الشارة تصير زر خروج، ولا شيء من إرشاد الحساب الحقيقي
  if (window.nasjSim) {
    // قوائم المنشئ في التجربة: بلا خادم، فتُملأ بأمثلة صريحة الاسم حتى لا تظهر فارغة أو بخطأ
    try { const st = window.nasjUiStorage, t = Date.now(); if (st && !st.getItem('nasj2:users')) st.setItem('nasj2:users', JSON.stringify([
      { id: 'demo-1', name: 'طالبة تجريبية ١', email: 'sample1@example.com', kind: 'student', createdAt: new Date(t - 172800000).toISOString(), leader: { club: 'innovation', role: 'leader', committee: '' } },
      { id: 'demo-2', name: 'مسؤول شركة تجريبي', email: 'sample2@example.com', kind: 'employee', company: 'شركة تجريبية', createdAt: new Date(t - 86400000).toISOString() },
      { id: 'demo-3', name: 'طالب تجريبي ٢', email: 'sample3@example.com', kind: 'student', createdAt: new Date(t).toISOString() }])) } catch {}
    const leave = () => { const tag = document.querySelector('.nj-demo:not(button)'); if (!tag) return
      const b = h('button', { type: 'button', className: 'nj-demo', textContent: 'تجريبي · خروج', onclick: () => location.assign('/?demo=0') })
      b.style.cssText = 'pointer-events:auto;cursor:pointer;min-height:44px;padding:8px 16px;border-radius:999px;border:1px solid #f0dfae;background:#171013;color:#f0dfae;font:700 13px Almarai,system-ui'
      tag.replaceWith(b) }
    // الرئيسية أولًا، ومنها زر واضح للوحة رواد الصناعة
    const paint = () => {
      leave()
      const home = document.querySelector('.home-sections')
      if (!home || home.querySelector(':scope>.nj-demo-bar')) return
      home.append(h('aside', { className: 'nj-demo-bar' }, h('p', {}, h('b', { textContent: 'تجريبي' }), 'أنتم في النسخة التجريبية، وكل البيانات وهمية للتعرف على الموقع.'),
        h('div', {}, h('button', { type: 'button', className: 'on', textContent: 'لوحة رواد الصناعة', onclick: () => location.assign(TOUR) }), h('button', { type: 'button', textContent: 'خروج من التجريبي', onclick: () => location.assign('/?demo=0') }))))
    }
    new MutationObserver(paint).observe(document.body, { childList: true, subtree: true })
    return paint()
  }
  if (s.user) mine = await fetch('/api/nasj/me/summary', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null)
  let queued = false
  const paint = () => { queued = false; demo(); if (session.user) firstSteps() }
  tick = () => { if (!queued) { queued = true; setTimeout(paint, 60) } }
  new MutationObserver(tick).observe(document.body, { childList: true, subtree: true })
  paint()
}
