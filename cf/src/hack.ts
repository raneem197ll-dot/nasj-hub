// الهاكاثونات «قريبًا»: اهتمام بلا تكرار، واقتراح فرصة برابط رسمي، ومتابعتها للمنشئ فقط.
import { Env, all, csvCell, need, now, one, run, today, txt, uid } from './http'
import { limit, type Who } from './session'
import * as config from './config'

const STATES = ['new', 'review', 'accepted', 'rejected', 'archived']

export function link(v: unknown) {
  const raw = txt(v, 300)
  let u: URL | null = null
  try { u = new URL(raw) } catch {}
  need(u && u.protocol === 'https:' && !u.username && !u.password && u.hostname.includes('.'), 'الصقوا رابطًا رسميًا يبدأ بـ https://', 422)
  u!.hash = ''
  return { url: u!.href, key: (u!.hostname.replace(/^www\./, '') + u!.pathname.replace(/\/+$/, '') + u!.search).toLowerCase() }
}

export async function mine(env: Env, u: Who) {
  const on = (await config.read(env)).features.hackathons.on
  if (!on) return { on, interested: false, tips: [] }
  await run(env.DB, 'INSERT OR IGNORE INTO hack_views VALUES(?,?)', u.id, today())
  return {
    on,
    interested: !!(await one(env.DB, 'SELECT user FROM hack_interest WHERE user=?', u.id)),
    tips: await all(env.DB, 'SELECT url,state,created FROM hack_tips WHERE user=? ORDER BY created DESC LIMIT 10', u.id),
  }
}

export async function manage(env: Env, u: Who) {
  need(u.founder, 'غير متاح', 404)
  const n = async (q: string) => (await one<{ n: number }>(env.DB, q))!.n
  return {
    on: (await config.read(env)).features.hackathons.on,
    interested: await n('SELECT count(*) n FROM hack_interest'),
    viewers: await n('SELECT count(DISTINCT user) n FROM hack_views'),
    views: await n('SELECT count(*) n FROM hack_views'),
    people: await all(env.DB, 'SELECT p.name,p.email,i.created FROM hack_interest i JOIN users p ON p.id=i.user ORDER BY i.created DESC LIMIT 200'),
    tips: await all(env.DB, `SELECT t.id,t.url,t.note,t.state,t.created,p.name,
      (SELECT count(*) FROM hack_tips d WHERE d.url_key=t.url_key) times
      FROM hack_tips t JOIN users p ON p.id=t.user ORDER BY t.state='archived',t.created DESC LIMIT 200`),
  }
}

/** قائمة المهتمين بصيغة CSV. بيانات شخصية: للمنشئ فقط، ويُسجَّل التصدير. */
export async function exportCsv(env: Env, u: Who) {
  need(u.founder, 'غير متاح', 404)
  const rows = await all(env.DB, 'SELECT p.name,p.email,i.created FROM hack_interest i JOIN users p ON p.id=i.user ORDER BY i.created LIMIT 5000')
  await run(env.DB, 'INSERT INTO security_log(ts,kind,user,actor,detail) VALUES(?,?,?,?,?)', now(), 'hack_export', u.id, u.id, rows.length + ' سجل')
  return '﻿' + [['الاسم', 'البريد', 'تاريخ الطلب'], ...rows.map(r => [r.name, r.email, new Date(r.created * 1000).toISOString().slice(0, 10)])]
    .map(r => r.map(csvCell).join(',')).join('\r\n')
}

export async function change(env: Env, u: Who, d: any) {
  const action = txt(d.action, 20)
  if (action === 'review') {
    need(u.founder, 'غير متاح', 404)
    const state = txt(d.state, 10)
    need(STATES.includes(state), 'حالة غير صحيحة', 422)
    const r = await run(env.DB, 'UPDATE hack_tips SET state=?,updated=? WHERE id=?', state, now(), txt(d.id, 40))
    need(r.meta.changes, 'الاقتراح غير موجود', 404)
    return { ok: true }
  }
  need(u.founder || (await config.read(env)).features.hackathons.on, 'قسم الهاكاثونات غير متاح حاليًا', 503)
  if (action === 'interest') {
    if (d.on === false) await run(env.DB, 'DELETE FROM hack_interest WHERE user=?', u.id)
    else await run(env.DB, 'INSERT OR IGNORE INTO hack_interest VALUES(?,?)', u.id, now())
    return { ok: true, interested: d.on !== false }
  }
  need(action === 'suggest', 'إجراء غير معروف', 422)
  const { url, key } = link(d.url), note = txt(d.note ?? '', 300, false), t = now()
  await limit(env, 'hack' + u.id, 10)
  // المنشئ يضيف يدويًا: يدخل معتمدًا مباشرة
  const r = await run(env.DB, 'INSERT OR IGNORE INTO hack_tips VALUES(?,?,?,?,?,?,?,?)', uid(), u.id, url, key, note, u.founder ? 'accepted' : 'new', t, t)
  need(r.meta.changes, 'هذا الرابط أرسلتموه من قبل', 409)
  return { ok: true }
}
