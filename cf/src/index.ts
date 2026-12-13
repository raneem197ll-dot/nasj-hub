import { Env, Fail, all, need, now, one, run, txt } from './http'
import * as auth from './auth'
import * as company from './company'
import * as access from './access'
import { limit, maybe, setCookie, who } from './session'

const P = '/api/nasj'
const HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'no-referrer' }
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) => Response.json(body, { status, headers: { ...HEADERS, ...extra } })

async function body(req: Request): Promise<any> {
  const raw = await req.text()
  need(raw.length < 100_000, 'الطلب كبير', 413)
  try { const d = JSON.parse(raw || '{}'); need(d && typeof d === 'object' && !Array.isArray(d), 'طلب غير صالح', 422); return d }
  catch (e) { if (e instanceof Fail) throw e; throw new Fail(422, 'طلب غير صالح') }
}

async function route(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url), path = url.pathname, get = req.method === 'GET'
  if (!get) need(req.method === 'POST' && req.headers.get('x-nasj') === '1' && req.headers.get('origin') === env.NASJ_URL, 'طلب مرفوض')
  if (get && path === '/api/health') return json({ service: 'nasj' })
  if (get && path === P + '/session') {
    const u = await maybe(env, req)
    return json({ user: u && { id: u.id, name: u.name, founder: u.founder }, companies: await company.companiesOpen(env.DB), googleClientId: env.GOOGLE_CLIENT_ID ?? '' })
  }
  if (!get && path === P + '/auth/google') { const r = await auth.google(env, req, await body(req)); return json(r.body, 200, r.cookie ? { 'Set-Cookie': r.cookie } : {}) }

  const u = await who(env, req)
  if (!get && path === P + '/auth/logout') { await run(env.DB, 'DELETE FROM sessions WHERE id=?', u.token); return json({ ok: true }, 200, { 'Set-Cookie': setCookie(env, '', 0) }) }
  if (path === P + '/devices') {
    if (!get) await run(env.DB, 'DELETE FROM sessions WHERE user=? AND id<>?', u.id, u.token)
    const r = await one(env.DB, 'SELECT count(*) n FROM sessions WHERE user=? AND id<>? AND expires>?', u.id, u.token, now())
    return json({ others: r!.n })
  }
  if (get && path === P + '/company/team') return json(await company.team(env, u, url.searchParams.get('firm')))
  if (path === P + '/companies') return json(get ? await company.status(env, u) : await company.action(env, u, await body(req)))
  if (path === P + '/access') {
    if (!get) await limit(env, 'access' + u.id, 120)
    return json(get ? await access.read(env, u, url.searchParams.get('club')) : await access.action(env, u, await body(req)))
  }
  if (path === P + '/admin/hold' && !get) {
    need(u.founder, 'غير متاح', 404)
    const d = await body(req), person = txt(d.user)
    need(person !== u.id, 'لا يمكن إيقاف حسابك', 422)
    need(await one(env.DB, 'SELECT id FROM users WHERE id=?', person), 'الحساب غير موجود', 404)
    if (d.hold === true) await env.DB.batch([
      env.DB.prepare('INSERT OR REPLACE INTO account_hold VALUES(?,?,?,?)').bind(person, u.id, txt(d.reason, 300), now()),
      env.DB.prepare('DELETE FROM sessions WHERE user=?').bind(person),
    ])
    else await run(env.DB, 'DELETE FROM account_hold WHERE person=?', person)
    await run(env.DB, 'INSERT INTO platform_log(actor,action,target,detail,stamp) VALUES(?,?,?,?,?)', u.id, d.hold === true ? 'إيقاف حساب' : 'تفعيل حساب', person, '', now())
    return json({ ok: true })
  }
  throw new Fail(404, 'غير متاح')
}

export default {
  async fetch(req: Request, env: Env) {
    try { return await route(req, env) }
    catch (e) {
      if (e instanceof Fail) return json({ detail: e.message }, e.status)
      if (String(e).includes('UNIQUE constraint') || String(e).includes('FOREIGN KEY')) return json({ detail: 'سجل مكرر أو مرجع غير صالح' }, 409)
      console.error(e)
      return json({ detail: 'تعذر إتمام الطلب. أعيدوا المحاولة' }, 500)
    }
  },
}
