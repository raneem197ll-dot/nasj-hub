import { Env, Fail, need, now, one, run } from './http'
import * as auth from './auth'
import * as emailLogin from './email-login'
import * as company from './company'
import * as access from './access'
import * as activities from './activities'
import * as records from './records'
import * as portal from './portal'
import * as files from './files'
import * as certificates from './certificates'
import * as data from './data'
import * as system from './system'
import * as admin from './admin'
import * as analytics from './analytics'
import * as reports from './reports'
import * as challenges from './challenges'
import * as programs from './programs'
import * as clubpage from './clubpage'
import * as overview from './overview'
import * as plus from './plus'
import * as config from './config'
import * as events from './events'
import * as hack from './hack'
import { limit, maybe, setCookie, who, type Who } from './session'

const P = '/api/nasj'
// أقسام في الواجهة لم تُنقل بعد: نقول ذلك صراحة بدل خطأ غامض
const NOT_YET = /^\/api\/(partners|nasj\/(inbox|share|work|import|batch|names|cert$|upload|file$|export|doc\/|meeting\/|results|s\/))/
const HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'no-referrer' }
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) => Response.json(body, { status, headers: { ...HEADERS, ...extra } })

async function body(req: Request): Promise<any> {
  const raw = await req.text()
  need(raw.length < 200_000, 'الطلب كبير', 413)
  try { const d = JSON.parse(raw || '{}'); need(d && typeof d === 'object' && !Array.isArray(d), 'طلب غير صالح', 422); return d }
  catch (e) { if (e instanceof Fail) throw e; throw new Fail(422, 'طلب غير صالح') }
}

// صفحة صغيرة يولّد فيها صاحب الشهادة ملف PDF في جهازه
const myCertificatePage = () => new Response(`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>شهادتي · نَسْج</title>
<style>body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#120d10;color:#f3ecee;font:16px system-ui;padding:16px 0}main{background:#1c1418;border:1px solid #35262c;border-radius:18px;padding:20px;width:min(560px,92vw);box-sizing:border-box}h1{font-size:22px}.panel{border:1px solid #35262c;border-radius:14px;padding:14px;margin:12px 0}button,select{font:inherit;min-height:44px;padding:0 16px;border-radius:12px;border:1px solid #4a353c;background:#271c21;color:#f3ecee;margin:4px}button.primary{border:0;background:#f7e8b2;color:#1d1306;font-weight:700}label{display:block;margin:6px 0}label.check{display:flex;gap:8px;align-items:center;min-height:44px}label.check input{width:20px;height:20px}canvas{width:100%;height:auto;border-radius:12px;background:#fff}a{color:#f7e8b2;margin:6px;display:inline-block}.error{color:#ff8a8a}</style>
<main id="cert">جارٍ التحميل…</main><p><a href="/?view=overview&tab=achievements">العودة إلى لوحتي</a></p><script type="module" src="/mine.js"></script>`,
  { headers: { ...HEADERS, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'self'; style-src 'unsafe-inline'; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'" } })

// الصيانة وإيقاف الخصائص تُفرض هنا مرة واحدة لكل طلبات التعديل
async function gate(env: Env, req: Request, u: Who, path: string, get: boolean) {
  const exporting = get && path === P + '/data' && new URL(req.url).searchParams.has('set')
  if (get && !exporting) return
  if ([P + '/admin', P + '/system', P + '/support', P + '/devices', P + '/admin/hold'].includes(path)) return
  if (await admin.who(env, u)) return
  const c = await config.read(env)
  need(!c.maintenance, 'المنصة في صيانة. يمكنكم التصفح، والتعديل متوقف مؤقتًا', 503)
  if (exporting) return config.allow(c, 'exports', new URL(req.url).searchParams.get('club') ?? '')
  const feature = path === P + '/certificates' ? 'certificates' : path === P + '/files' ? 'uploads' : path === P + '/data' ? 'imports' : path === P + '/activities' ? 'registration' : path === P + '/reports' ? 'reports' : ''
  if (!feature) return
  const multipart = (req.headers.get('content-type') ?? '').startsWith('multipart/')
  const d: any = multipart ? {} : await req.clone().json().catch(() => ({}))
  if (feature === 'imports' && d.action !== 'import') return
  if (feature === 'registration' && d.action !== 'register') return
  config.allow(c, feature, typeof d.club === 'string' ? d.club : '')
}

async function route(req: Request, env: Env): Promise<Response> {
  // HEAD يُعامل كقراءة، فلا يصل إلى مسارات التعديل دون فحص المصدر
  const url = new URL(req.url), path = url.pathname, get = req.method === 'GET' || req.method === 'HEAD'
  let m: RegExpExecArray | null
  if (get && path === '/api/health') return json({ service: 'nasj' })
  if (get && (m = /^\/verify\/([0-9a-f]{32})$/.exec(path))) {
    await limit(env, 'verify' + (req.headers.get('cf-connecting-ip') ?? ''), 120)
    return certificates.verify(env, m[1])
  }
  if (get && (m = /^\/p\/([0-9a-f]{32})$/.exec(path))) {
    await limit(env, 'profile' + (req.headers.get('cf-connecting-ip') ?? ''), 120)
    return certificates.profile(env, m[1])
  }
  // الواجهة: ملفات ثابتة لا تمر بقاعدة البيانات
  if (get && !path.startsWith('/api/') && env.ASSETS) return env.ASSETS.fetch(req)
  if (!get) need(req.method === 'POST' && req.headers.get('x-nasj') === '1' && req.headers.get('origin') === env.NASJ_URL, 'طلب مرفوض')

  if (NOT_YET.test(path)) throw new Fail(501, 'هذا القسم لم يُنقل بعد إلى النسخة الجديدة')
  if (get && path === P + '/session') {
    const current = await maybe(env, req)
    const out: any = await portal.session(env, current)
    out.emailLogin = emailLogin.enabled(env)
    out.hackathons = (await config.read(env)).features.hackathons.on
    // هل يوجد محتوى حقيقي منشور؟ عندها تُخفى أمثلة الرئيسية من نفسها
    out.real = {
      activities: !!(await one(env.DB, "SELECT 1 x FROM activities WHERE state='open' AND audience='public' LIMIT 1")),
      challenges: !!(await one(env.DB, "SELECT 1 x FROM challenges c LEFT JOIN challenge_meta m ON m.challenge=c.id LEFT JOIN companies co ON co.firm=c.issuer WHERE coalesce(m.status,'published')='published' AND coalesce(co.sandbox,0)=0 LIMIT 1")),
    }
    if (current) { await events.active(env, current.id); out.admin = !!(await admin.who(env, current)); out.welcome = !!(await one(env.DB, 'SELECT 1 FROM users WHERE id=? AND welcomed IS NULL', current.id)) }
    return json(out)
  }
  if (get && path === '/api/announcements') { const c = await config.read(env); return json({ items: c.notice ? [{ title: c.notice, body: '' }] : [], notice: c.notice, maintenance: c.maintenance }) }
  if (!get && path === P + '/auth/google') { const r = await auth.google(env, req, await body(req)); return json(r.body, 200, r.cookie ? { 'Set-Cookie': r.cookie } : {}) }
  if (!get && path === P + '/auth/email') { const r = await auth.email(env, req, await body(req)); return json(r.body, 200, r.cookie ? { 'Set-Cookie': r.cookie } : {}) }
  if (!get && path === P + '/auth/manual') { const r = await auth.manual(env, req, await body(req)); return json(r.body, 200, r.cookie ? { 'Set-Cookie': r.cookie } : {}) }
  if (!get && ['/api/signup', '/api/login', P + '/recover'].includes(path)) throw new Fail(410, 'الدخول أصبح بحساب Google')

  if (!get && (path === P + '/auth/logout' || path === P + '/login' || path === '/api/logout')) {
    const d = await body(req)
    need(path !== P + '/login' || d.logout === true, 'الدخول أصبح بحساب Google', 410)
    const current = await maybe(env, req)
    if (current) await run(env.DB, 'DELETE FROM sessions WHERE id=?', current.token)
    return json({ ok: true }, 200, { 'Set-Cookie': setCookie(env, '', 0) })
  }
  if (!get && path === P + '/beacon') {
    await limit(env, 'beacon' + (req.headers.get('cf-connecting-ip') ?? ''), 60)
    return json(await events.beacon(env, req, await body(req)))
  }
  const u = await who(env, req)
  if (!get && path === P + '/welcomed') { await run(env.DB, 'UPDATE users SET welcomed=1 WHERE id=?', u.id); return json({ ok: true }) }
  await gate(env, req, u, path, get)
  if (path === P + '/hackathons') {
    if (!get) return json(await hack.change(env, u, await body(req)))
    if (url.searchParams.has('export')) return new Response(await hack.exportCsv(env, u), { headers: { ...HEADERS, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="hackathon-interest.csv"' } })
    return json(url.searchParams.has('manage') ? await hack.manage(env, u) : await hack.mine(env, u))
  }
  if (get && path === '/api/me') {
    const r = await one(env.DB, 'SELECT id,email,name,student AS studentId,EXISTS(SELECT 1 FROM firms f WHERE f.user=users.id) firm FROM users WHERE id=?', u.id)
    const { firm, ...profile } = r!
    return json({ profile: { ...profile, kind: firm ? 'company' : 'student' } })
  }
  if (path === P + '/devices') {
    if (!get) await run(env.DB, 'DELETE FROM sessions WHERE user=? AND id<>?', u.id, u.token)
    const r = await one(env.DB, 'SELECT count(*) n FROM sessions WHERE user=? AND id<>? AND expires>?', u.id, u.token, now())
    const mine = await one(env.DB, 'SELECT expires FROM sessions WHERE id=?', u.token)
    return json({ others: r!.n, expires: mine!.expires })
  }
  if (get && path === P + '/company/team') return json(await company.team(env, u, url.searchParams.get('firm')))
  if (get && path === P + '/companies/admin') return json(await company.admin(env, u))
  if (path === P + '/companies') return json(get ? await company.status(env, u) : await company.action(env, u, await body(req)))
  if (path === P + '/company') {
    if (get) return json(await challenges.read(env, u, url.searchParams))
    await limit(env, 'company' + u.id, 240)
    return json(await challenges.act(env, u, await body(req)))
  }
  const multipart = (req.headers.get('content-type') ?? '').startsWith('multipart/')
  if (!get && path === P + '/company/import' && multipart) {
    need(Number(req.headers.get('content-length') ?? 0) <= 300_000, 'الملف النصي حتى ٢٠٠ كيلوبايت', 413)
    await limit(env, 'import' + u.id, 30)
    return json(await challenges.importText(env, u, await req.formData()))
  }
  if (path === P + '/challenges') {
    if (get) return json(await challenges.studentList(env, u, url.searchParams.get('cursor') ?? ''))
    await limit(env, 'challenge' + u.id, 60)
    return json(await challenges.studentAct(env, u, await body(req)))
  }
  if (get && (m = /^\/api\/nasj\/challenges\/([0-9a-f]+)$/.exec(path))) return json(await challenges.studentView(env, u, m[1]))
  if (!get && multipart && (m = /^\/api\/nasj\/challenges\/([0-9a-f]+)\/file$/.exec(path))) {
    need(Number(req.headers.get('content-length') ?? 0) <= challenges.MAX_FILE + 100_000, 'الحد ٥ ميجابايت للملف', 413)
    await limit(env, 'upload' + u.id, 30)
    await system.heavyAllowed(env)
    return json(await challenges.addFile(env, u, m[1], await req.formData()))
  }
  if (get && (m = /^\/api\/nasj\/submission-file\/([0-9a-f]+)$/.exec(path))) return challenges.getFile(env, u, m[1])

  if (path === P + '/access') {
    if (get) return json(url.searchParams.get('club') ? await access.read(env, u, url.searchParams.get('club')) : await portal.overview(env, u))
    await limit(env, 'access' + u.id, 120)
    const d = await body(req)
    return json(['apply', 'approve', 'reject', 'cancel'].includes(d.action) ? await portal.decide(env, u, d) : await access.action(env, u, d))
  }
  if (get && /^\/api\/nasj\/core\/mine(\/[0-9a-f]{32})?$/.test(path)) return myCertificatePage()
  if (get && path === P + '/me/dashboard') return json(await portal.dashboard(env, u))
  if (get && path === P + '/me/summary') return json(await portal.summary(env, u))
  if (get && path === P + '/me/export') return json(await portal.summary(env, u), 200, { 'Content-Disposition': 'attachment; filename="nasj-my-data.json"' })
  if (path === P + '/paths') {
    if (get) return json(await portal.paths(env, u))
    await limit(env, 'paths' + u.id, 60)
    return json(await portal.path(env, u, await body(req)))
  }
  if (get && path === P + '/state') return json(await portal.state(env, u, url.searchParams.get('club')))
  if (path === P + '/core') {
    if (get) return json(await programs.state(env, u, url.searchParams.get('club')))
    await limit(env, 'core' + u.id, 200)
    return json(await programs.act(env, u, await body(req)))
  }
  if (!get && multipart && path === P + '/core/upload') {
    need(Number(req.headers.get('content-length') ?? 0) <= programs.MAX_EVIDENCE + 100_000, 'الحد ٥ ميجابايت للملف', 413)
    await limit(env, 'upload' + u.id, 30)
    await system.heavyAllowed(env)
    return json(await programs.upload(env, u, await req.formData()))
  }
  if (get && (m = /^\/api\/nasj\/core\/download\/([0-9a-f]+)$/.exec(path))) return programs.download(env, u, url.searchParams.get('club'), m[1])
  if (!get && path === P + '/do') {
    await limit(env, 'do' + u.id, 200)
    return json(await portal.act(env, u, await body(req)))
  }
  if (!get && path === P + '/platform') {
    need(u.founder, 'غير متاح', 404)
    await admin.stepUpIfEnabled(env, u)
    return json(await portal.correct(env, u, await body(req)))
  }
  if (path === P + '/plus') {
    if (get) return json(await plus.listing(env, u))
    return json(await plus.change(env, u, await body(req)))
  }
  if (!get && path === P + '/plus/photo') return json(await plus.addPhoto(env, u, await req.formData()))
  if (get && (m = /^\/api\/nasj\/plus\/photo\/([0-9a-f]+)$/.exec(path))) return plus.photo(env, u, m[1])

  if (path === P + '/activities') {
    if (get) return json(await activities.listing(env, u, url.searchParams.get('view') === 'dashboard'))
    await limit(env, 'activity' + u.id, 120)
    return json(await activities.action(env, u, await body(req)))
  }
  if (get && (m = /^\/api\/nasj\/activities\/([0-9a-f]+)\/names\.csv$/.exec(path)))
    return new Response(await activities.namesCsv(env, u, m[1]), { headers: { ...HEADERS, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="registrations.csv"' } })
  if (get && (m = /^\/api\/nasj\/activities\/([0-9a-f]+)$/.exec(path))) return json(await activities.detail(env, u, m[1]))
  if (get && (m = /^\/api\/nasj\/ticket\/([0-9a-f]+)$/.exec(path)))
    return new Response(await activities.ticket(env, u, m[1]), { headers: { ...HEADERS, 'Content-Type': 'image/svg+xml' } })
  if (path === P + '/notifications') return json(get ? await activities.notifications(env, u) : await activities.seen(env, u, await body(req)))
  if (get && (m = /^\/api\/nasj\/file\/([0-9a-f]+)$/.exec(path))) return records.download(env, u, url.searchParams.get('club'), m[1])
  if (path === P + '/records') {
    if (get) return json(url.searchParams.get('club') ? await records.list(env, u, url.searchParams.get('club'), url.searchParams.get('page')) : await records.mine(env, u))
    await limit(env, 'record' + u.id, 200)
    return json(await records.action(env, u, await body(req)))
  }

  if (path === P + '/files') {
    if (get) return json(await files.list(env, u, url.searchParams.get('club')))
    if ((req.headers.get('content-type') ?? '').startsWith('multipart/')) {
      need(Number(req.headers.get('content-length') ?? 0) <= files.LIMITS.file + 100_000, 'الحد ٥ ميجابايت للملف', 413)
      await limit(env, 'upload' + u.id, 30)
      await system.heavyAllowed(env)
      return json(await files.upload(env, u, await req.formData()))
    }
    return json(await files.change(env, u, await body(req)))
  }
  if (get && (m = /^\/api\/nasj\/files\/([0-9a-f]+)$/.exec(path))) return files.download(env, u, m[1])
  if (path === P + '/certificates') {
    if (get) return json(await certificates.list(env, u, url.searchParams.get('club')))
    await limit(env, 'cert' + u.id, 150)
    return json(await certificates.action(env, u, await body(req)))
  }
  if (get && (m = /^\/api\/nasj\/certificates\/([0-9a-f]+)$/.exec(path))) return json(await certificates.batch(env, u, m[1]))
  if (get && (m = /^\/api\/nasj\/certificates\/([0-9a-f]+)\/check$/.exec(path))) return json(await certificates.check(env, u, m[1]))
  if (get && (m = /^\/api\/nasj\/certificates\/([0-9a-f]+)\/template$/.exec(path))) return certificates.batchTemplate(env, u, m[1])
  if (path === P + '/my/certificates') {
    if (get) return json(await certificates.mine(env, u))
    await limit(env, 'mine' + u.id, 120)
    return json(await certificates.mineChange(env, u, await body(req)))
  }
  if (path === P + '/data') {
    await limit(env, 'data' + u.id, 150)
    return json(get ? await data.read(env, u, url.searchParams) : await data.action(env, u, await body(req)))
  }
  if (get && (m = /^\/api\/nasj\/my-certificate\/([0-9a-f]+)$/.exec(path))) return json(await certificates.own(env, u, m[1]))
  if (get && (m = /^\/api\/nasj\/my-certificate\/([0-9a-f]+)\/template$/.exec(path))) return certificates.ownTemplate(env, u, m[1])

  if (path === P + '/reports') {
    if (get) return json(await reports.list(env, u, url.searchParams.get('club')))
    await limit(env, 'report' + u.id, 120)
    return json(await reports.action(env, u, await body(req)))
  }
  if (get && (m = /^\/api\/nasj\/reports\/([0-9a-f]+)$/.exec(path))) return json(await reports.read(env, u, m[1]))
  if (path === P + '/admin') {
    if (get) return json(await admin.read(env, u, url.searchParams))
    await limit(env, 'admin' + u.id, 120)
    return json(await admin.action(env, u, await body(req)))
  }
  if (get && path === P + '/analytics') {
    const me = await admin.who(env, u)
    need(me?.perms.includes('analytics'), 'غير متاح', 404)
    if (!me!.owner) await admin.stepUp(env, u)
    return json(await analytics.report(env, url.searchParams))
  }
  if (get && path === P + '/dashboard') return json(await overview.dashboard(env, u, url.searchParams.get('club')))
  if (get && path === P + '/gallery') return json(await overview.gallery(env, u, url.searchParams.get('club')))
  if ((m = /^\/api\/nasj\/club\/([\w-]+)$/.exec(path))) {
    if (get) return json(await clubpage.read(env, u, m[1]))
    return json(await clubpage.save(env, u, m[1], await body(req)))
  }
  if (path === P + '/support') {
    if (get) return json(await admin.myTickets(env, u))
    return json(await admin.submit(env, u, await body(req)))
  }
  if (path === P + '/system') {
    if (get) return json(await system.report(env, u))
    await admin.stepUpIfEnabled(env, u)
    return json(await system.action(env, u, await body(req)))
  }
  if (!get && path === P + '/admin/hold') {
    need(u.founder, 'غير متاح', 404)
    await admin.stepUpIfEnabled(env, u)
    const d = await body(req)
    return json(await portal.correct(env, u, { action: d.hold === true ? 'hold' : 'release', id: d.user, reason: d.reason ?? 'من لوحة الإدارة' }))
  }
  throw new Fail(404, 'غير متاح')
}

// في الاختبارات فقط: يعدّ الاستعلامات وصفوف القراءة لكل طلب (حدود D1 المجانية)
function counted(env: Env) {
  const meter = { n: 0, rows: 0, written: 0 }, db = env.DB
  const seen = (r: any) => (meter.rows += r.meta?.rows_read ?? 0, meter.written += r.meta?.rows_written ?? 0, r)
  const wrap = (s: any): any => {
    return { raw: s, bind: (...p: unknown[]) => wrap(s.bind(...p)), all: async () => seen(await s.all()), run: async () => seen(await s.run()), first: async () => seen(await s.all()).results[0] ?? null }
  }
  const DB = { prepare: (q: string) => (meter.n++, wrap(db.prepare(q))), batch: async (list: any[]) => (await db.batch(list.map(x => x.raw))).map(seen) } as unknown as D1Database
  return { env: { ...env, DB }, meter }
}

export default {
  async scheduled(_: ScheduledController, env: Env) { await activities.remind(env); await files.purge(env); await challenges.maintain(env); await system.watch(env); await events.retention(env) },
  async fetch(req: Request, raw: Env) {
    const { env, meter } = raw.COUNT_QUERIES ? counted(raw) : { env: raw, meter: null }
    const tag = (res: Response) => { if (meter) { res.headers.set('x-queries', String(meter.n)); res.headers.set('x-rows', String(meter.rows)); res.headers.set('x-written', String(meter.written)) } return res }
    try { return tag(await route(req, env)) }
    catch (e) {
      if (e instanceof Fail) return tag(json({ detail: e.message }, e.status))
      if (String(e).includes('UNIQUE constraint') || String(e).includes('FOREIGN KEY')) return json({ detail: 'سجل مكرر أو مرجع غير صالح' }, 409)
      console.error(e)
      try { await system.logError(env, req.method + ' ' + new URL(req.url).pathname, e); await events.track(env, 'operation_failed') } catch {}
      return json({ detail: 'تعذر إتمام الطلب. أعيدوا المحاولة' }, 500)
    }
  },
}
