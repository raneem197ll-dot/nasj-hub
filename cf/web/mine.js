// «شهاداتي»: كل شهادات الحساب، ومعاينتها وتنزيلها ومشاركة التحقق، وما يظهر في الملف المهني.
import { downloader } from './certificates.js'
import { draw, loadTemplate } from './pdf.js'
import { button, call, el, failed, field, select } from './ui.js'

const host = document.getElementById('cert')
const token = /[0-9a-f]{32}$/.exec(location.pathname)?.[0]
const copy = (text, label = 'نسخ رابط التحقق') => button(label, async ev => { await navigator.clipboard.writeText(text); ev.target.textContent = 'نُسخ الرابط' })

async function one(box, id) {
  box.replaceChildren(el('p', { textContent: 'جارٍ التحميل…' }))
  try {
    const d = await call('my-certificate/' + id)
    const canvas = el('canvas', { role: 'img', ariaLabel: 'معاينة الشهادة' })
    draw(canvas, { ...d.items[0], title: d.title, club: d.club, program: d.program, date: d.date, template: await loadTemplate(d.template), layout: d.layout, verifyBase: d.verifyBase })
    box.replaceChildren(canvas, downloader(d, d.items), copy(d.verifyBase + d.items[0].token))
  } catch (e) { failed(box, e, () => one(box, id)) }
}

async function all() {
  let d
  try { d = await call('my/certificates') } catch (e) { return failed(host, e, all) }
  const clubs = [...new Set(d.items.map(i => i.club))], skills = [...new Set(d.items.flatMap(i => i.skills))]
  const club = select([['', 'كل الجهات'], ...clubs.map(c => [c, c])], '', 'الجهة'), skill = select([['', 'كل المهارات'], ...skills.map(s => [s, s])], '', 'المهارة')
  const list = el('div'), error = el('p', { className: 'error', role: 'alert' }), share = el('div', { className: 'panel' })
  const profile = url => {
    const set = async on => { error.textContent = ''; try { profile((await call('my/certificates', { action: 'profile', on })).profile) } catch (e) { error.textContent = e.message } }
    share.replaceChildren(el('b', { textContent: 'ملفي المهني' }), el('p', { textContent: url ? 'يظهر فيه اسمك والشهادات التي تختارها فقط، لمن معه الرابط.' : 'مغلق. لا أحد يرى شهاداتك.' }),
      ...(url ? [el('a', { href: url, target: '_blank', rel: 'noopener', textContent: 'فتح الملف' }), copy(url, 'نسخ الرابط'), button('إيقاف المشاركة', () => set(false))] : [button('إنشاء رابط', () => set(true))]))
  }
  const paint = () => {
    const items = d.items.filter(i => (!club.value || i.club === club.value) && (!skill.value || i.skills.includes(skill.value)))
    list.replaceChildren(...(items.length ? items : []).map(i => {
      const view = el('div'), box = el('input', { type: 'checkbox', checked: i.shown, onchange: async () => {
        try { await call('my/certificates', { action: 'show', id: i.id, shown: box.checked }); i.shown = box.checked } catch (e) { error.textContent = e.message; box.checked = i.shown }
      } })
      return el('div', { className: 'panel' }, el('b', { textContent: i.title }), el('p', { textContent: [i.club, i.program, i.date && '\u2066' + i.date + '\u2069'].filter(Boolean).join(' · ') }),
        i.skills.length ? el('p', { textContent: 'المهارات: ' + i.skills.join('، ') }) : null,
        el('label', { className: 'check' }, box, 'إظهارها في ملفي المهني'),
        button('معاينة وتنزيل', () => one(view, i.id)), copy(d.verifyBase + i.id), view)
    }))
    if (!items.length) list.append(el('p', { textContent: d.items.length ? 'لا شهادات بهذا التصنيف.' : 'لا توجد شهادات بعد. تظهر هنا فور إصدارها لبريدك.' }))
  }
  club.onchange = skill.onchange = paint
  host.replaceChildren(el('h1', { textContent: 'شهاداتي' }), share, d.items.length ? el('div', {}, field('الجهة', club), field('المهارة', skill)) : null, list, error)
  profile(d.profile); paint()
}

if (token) { host.replaceChildren(el('h1', { textContent: 'شهادتي' }), el('div'), el('a', { href: '/api/nasj/core/mine', textContent: 'كل شهاداتي' })); one(host.children[1], token) } else all()
