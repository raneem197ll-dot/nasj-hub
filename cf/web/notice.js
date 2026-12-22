// إعلان المنصة، وعدّادات زيارة مجمّعة بلا هوية ولا ملفات تتبع.
const send = body => fetch('/api/nasj/beacon', { method: 'POST', headers: { 'X-Nasj': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true }).catch(() => {})
send({ name: 'page_view' })
try {
  const day = new Date().toISOString().slice(0, 10)
  if (localStorage.getItem('nasj-seen') !== day) { localStorage.setItem('nasj-seen', day); send({ name: 'visitor' }) }
} catch {}
const q = new URLSearchParams(location.search), feature = q.get('view') && q.has('ops') ? q.get('view') : q.get('tab')
if (feature) send({ name: 'feature_used', feature })
fetch('/api/announcements', { cache: 'no-store' }).then(r => r.json()).then(d => {
  const text = [d.maintenance ? 'المنصة في صيانة: التصفح متاح، والتعديل متوقف مؤقتًا.' : '', d.notice].filter(Boolean).join(' ')
  if (!text) return
  const bar = document.createElement('div')
  bar.setAttribute('role', 'status'); bar.textContent = text; bar.dir = 'rtl'
  bar.style.cssText = 'background:#f7e8b2;color:#1d1306;padding:10px 16px;text-align:center;font:600 14px Almarai,system-ui;position:relative;z-index:60'
  const close = document.createElement('button')
  close.textContent = '×'; close.setAttribute('aria-label', 'إخفاء الإعلان')
  close.style.cssText = 'margin-inline-start:12px;border:0;background:none;color:inherit;font-size:20px;min-width:44px;min-height:32px;cursor:pointer'
  close.onclick = () => bar.remove()
  bar.append(close); document.body.prepend(bar)
}).catch(() => {})
// تعريف أول دخول: مرة واحدة لكل حساب
fetch('/api/nasj/session', { cache: 'no-store' }).then(r => r.json()).then(async s => {
  if (!s.welcome || window.nasjSim) return
  const { welcome } = await import('./welcome.js')
  welcome(() => fetch('/api/nasj/welcomed', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Nasj': '1' }, body: '{}' }).catch(() => {}))
}).catch(() => {})
// البداية الواضحة: الأمثلة التجريبية وخطوات المستخدم الجديد
fetch('/api/nasj/session', { cache: 'no-store' }).then(r => r.json()).then(async s => (await import('./start.js')).start(s)).catch(() => {})
// زر مركز المؤسسة للحسابات الإدارية فقط. الصلاحية تُفحص في الخادم عند كل طلب
fetch('/api/nasj/session', { cache: 'no-store' }).then(r => r.json()).then(s => {
  if (!s.admin) return
  const a = document.createElement('a')
  a.href = '/founder.html'; a.textContent = 'مركز المؤسسة'; a.id = 'nasj-founder-link'
  // على الجوال رابط في آخر الصفحة لا زر عائم فوق المحتوى
  a.style.cssText = (innerWidth < 900 ? 'display:block;margin:12px 16px calc(96px + env(safe-area-inset-bottom));text-align:center;' : 'position:fixed;inset-inline-start:14px;bottom:14px;z-index:70;box-shadow:0 8px 24px #0006;')
    + 'background:#f7e8b2;color:#1d1306;font:700 14px Almarai,system-ui;padding:12px 18px;border-radius:999px;text-decoration:none'
  document.body.append(a)
}).catch(() => {})

// عودة من مايكروسوفت: الرمز في الجزء بعد # يُحفظ مؤقتًا ثم تُفتح شاشة الدخول ليكملها
;(() => {
  if (!/[#&]id_token=/.test(location.hash)) return
  const q = new URLSearchParams(location.hash.slice(1))
  history.replaceState(null, '', location.pathname + location.search)
  let saved
  try { saved = JSON.parse(sessionStorage.getItem('nj-ms') || 'null'); sessionStorage.removeItem('nj-ms') } catch {}
  if (!saved || !q.get('id_token') || q.get('state') !== saved.nonce || Date.now() - saved.at > 600000) return
  try { sessionStorage.setItem('nj-ms-token', JSON.stringify({ token: q.get('id_token'), nonce: saved.nonce, kind: saved.kind, provider: saved.provider || 'microsoft', at: Date.now() })) } catch { return }
  let n = 0
  const t = setInterval(() => {
    const b = [...document.querySelectorAll('button,a')].find(x => x.textContent.trim() === 'دخول')
    if (b) { clearInterval(t); b.click() } else if (++n > 50) clearInterval(t)
  }, 200)
})()
