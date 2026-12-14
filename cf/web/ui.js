// أدوات مشتركة لصفحات الإصدار والبيانات.
export async function call(route, body) {
  let r
  const form = body instanceof FormData
  try { r = await fetch('/api/nasj/' + route, body ? { method: 'POST', headers: { 'X-Nasj': '1', ...(!form && { 'Content-Type': 'application/json' }) }, body: form ? body : JSON.stringify(body) } : { cache: 'no-store' }) }
  catch { throw Error('انقطع الاتصال. ما أدخلتموه باقٍ، أعيدوا المحاولة.') }
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw Error(r.status === 401 ? 'انتهت الجلسة. سجلوا الدخول من جديد.' : d.detail || 'تعذر تنفيذ الطلب.')
  return d
}
export function el(tag, props = {}, ...kids) { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter(k => k !== null && k !== undefined && k !== false)); return n }
// الاسم المقروء للقارئ الآلي هو المكتوب على الشاشة نفسه
export const field = (label, input) => { input.setAttribute('aria-label', label); return el('label', {}, label, input) }
export const select = (options, value = '', label = '') => { const s = el('select', { ariaLabel: label }, ...options.map(([v, t]) => el('option', { value: v, textContent: t }))); s.value = value; return s }
export const button = (text, onclick, className = '') => el('button', { type: 'button', textContent: text, className, onclick })
export const table = (header, rows) => el('div', { className: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ...header.map(h => el('th', { textContent: h })))),
  el('tbody', {}, ...rows.map(r => el('tr', {}, ...r.map(v => el('td', {}, v instanceof Node ? v : String(v ?? ''))))))))
export const style = () => el('style', { textContent: '.scroll{overflow-x:auto;max-width:100%}.scroll table{width:100%;border-collapse:collapse;font-size:14px}.scroll th,.scroll td{border-bottom:1px solid #8884;padding:8px;text-align:right;white-space:nowrap}.chips{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}.chips button[aria-pressed=true]{outline:2px solid currentColor}label.check{display:flex;gap:8px;align-items:center;min-height:44px}label.check input{width:20px;height:20px}fieldset{border:1px solid #8884;border-radius:12px;margin:0 0 14px;padding:12px}legend{font-weight:700;padding:0 6px}' })
/** يشغّل عملية مع تعطيل الزر وإظهار الخطأ قربه. */
export async function busy(btn, error, label, job) {
  const old = btn.textContent
  error.textContent = ''; btn.disabled = true; btn.textContent = label
  try { await job(text => { btn.textContent = text }) } catch (e) { error.textContent = e.message }
  btn.disabled = false; btn.textContent = old
}
export const failed = (host, e, retry) => host.replaceChildren(el('p', { className: 'error', role: 'alert', textContent: e.message }), button('إعادة المحاولة', retry))
