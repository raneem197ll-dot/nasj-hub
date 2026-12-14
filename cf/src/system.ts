// لوحة «حالة النظام» للمؤسسة: أرقام يقيسها الموقع بنفسه فقط، وحدود الخطة المجانية من وثائق Cloudflare.
import { Env, all, need, now, one, run, txt } from './http'
import type { Who } from './session'

const MB = 1024 * 1024
export const FREE = { kvWrites: 1000, kvReads: 100_000, kvBytes: 1024 * MB, dbBytes: 500 * MB }
const utcDay = () => new Date().toISOString().slice(0, 10)

export const bump = (env: Env, k: string, n = 1) =>
  run(env.DB, 'INSERT INTO usage_daily VALUES(?,?,?) ON CONFLICT(day,k) DO UPDATE SET n=n+excluded.n', utcDay(), k, n)

export async function heavyAllowed(env: Env) {
  const off = await one<{ value: string }>(env.DB, "SELECT value FROM platform_settings WHERE key='heavy_off'")
  need(off?.value !== '1', 'الرفع وإصدار الشهادات موقوفان مؤقتًا من إدارة المنصة', 503)
}

export async function logError(env: Env, route: string, e: unknown) {
  // المعرّفات الطويلة تُحذف من المسار فلا يحمل السجل رموزًا خاصة
  await run(env.DB, 'INSERT INTO error_log(ts,route,error) VALUES(?,?,?)', now(), route.replace(/[0-9a-f]{12,}/g, '…').slice(0, 80), String(e).slice(0, 160))
  await bump(env, 'errors')
}

async function meters(env: Env) {
  const today = Object.fromEntries((await all<{ k: string; n: number }>(env.DB, 'SELECT k,n FROM usage_daily WHERE day=?', utcDay())).map(r => [r.k, r.n]))
  const files = await env.DB.prepare('SELECT count(*) n,COALESCE(sum(size),0) bytes FROM (SELECT hash,max(size) size FROM stored_files GROUP BY hash)').all<{ n: number; bytes: number }>()
  const stored = files.results[0], dbBytes = (files.meta as { size_after?: number })?.size_after ?? null
  const gauges = [
    { key: 'kvWrites', label: 'عمليات رفع الملفات اليوم', used: today.kvWrites ?? 0, limit: FREE.kvWrites, unit: '' },
    { key: 'kvReads', label: 'تنزيلات الملفات اليوم', used: today.kvReads ?? 0, limit: FREE.kvReads, unit: '' },
    { key: 'kvBytes', label: 'مساحة الملفات', used: stored.bytes, limit: FREE.kvBytes, unit: 'bytes' },
    { key: 'dbBytes', label: 'حجم قاعدة البيانات', used: dbBytes, limit: FREE.dbBytes, unit: 'bytes' },
  ].map(g => {
    const percent = g.used === null ? null : Math.round(g.used / g.limit * 1000) / 10
    return { ...g, percent, level: percent === null ? 0 : [90, 75, 50].find(x => percent >= x) ?? 0 }
  })
  return { gauges, today, files: stored.n }
}

export async function report(env: Env, u: Who) {
  need(u.founder, 'غير متاح', 404)
  const db = env.DB, t = now()
  const count = async (q: string, ...p: unknown[]) => (await one<{ n: number }>(db, q, ...p))!.n
  const setting = async (key: string) => (await one<{ value: string }>(db, 'SELECT value FROM platform_settings WHERE key=?', key))?.value
  const m = await meters(env)
  return {
    totals: [
      ['الحسابات', await count("SELECT count(*) n FROM users WHERE id NOT LIKE 'trial-%'")],
      ['لديهم دخول ساري الآن', await count('SELECT count(DISTINCT user) n FROM sessions WHERE expires>?', t)],
      ['الأندية', await count('SELECT count(*) n FROM clubs')],
      ['الشركات', await count('SELECT count(*) n FROM firms')],
      ['الملفات المخزنة', m.files],
      ['الشهادات الصادرة', await count('SELECT count(*) n FROM certificates')],
    ],
    gauges: m.gauges,
    errorsToday: m.today.errors ?? 0,
    attempts: await count('SELECT count(*) n FROM attempts WHERE ts>?', t - 600),
    held: await count('SELECT count(*) n FROM account_hold'),
    errors: await all(db, 'SELECT ts,route,error FROM error_log ORDER BY seq DESC LIMIT 8'),
    lastBackup: Number(await setting('last_backup') ?? 0) || null,
    heavyOff: (await setting('heavy_off')) === '1',
  }
}

export async function action(env: Env, u: Who, d: any) {
  need(u.founder, 'غير متاح', 404)
  need(d.action === 'heavy' && typeof d.off === 'boolean', 'إجراء غير معروف', 422)
  const reason = txt(d.reason ?? '', 200, false)
  await env.DB.batch([
    env.DB.prepare("INSERT OR REPLACE INTO platform_settings VALUES('heavy_off',?)").bind(d.off ? '1' : '0'),
    env.DB.prepare('INSERT INTO platform_log(actor,action,target,detail,stamp) VALUES(?,?,?,?,?)').bind(u.id, d.off ? 'heavyOff' : 'heavyOn', 'العمليات الثقيلة', reason, now()),
  ])
  return { ok: true }
}

// يُشغّل مع المهمة المجدولة: تنبيه داخل الموقع للمؤسسة عند ٥٠ و٧٥ و٩٠٪
export async function watch(env: Env) {
  await run(env.DB, 'DELETE FROM error_log WHERE ts<?', now() - 14 * 86400)
  await run(env.DB, "DELETE FROM usage_daily WHERE day<date('now','-60 days')")
  const high = (await meters(env)).gauges.filter(g => g.level)
  if (!high.length) return
  const founders = await all<{ id: string }>(env.DB,
    'SELECT person id FROM founder_invites WHERE person IS NOT NULL UNION SELECT id FROM users WHERE id IN (SELECT value FROM json_each(?))',
    JSON.stringify((env.NASJ_FOUNDER_IDS ?? '').split(',').map(s => s.trim()).filter(Boolean)))
  for (const f of founders) for (const g of high)
    await run(env.DB, 'INSERT OR IGNORE INTO notifications(id,user,key,title,body,link,created) VALUES(lower(hex(randomblob(12))),?,?,?,?,?,?)',
      f.id, `quota:${g.key}:${g.level}:${utcDay()}`, `تنبيه: ${g.label} تجاوزت ${g.level}٪`, `المستخدم الآن ${g.percent}٪ من الحد المجاني.`, '?view=overview', now())
}
