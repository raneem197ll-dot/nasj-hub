// سجل الأحداث الموحّد: لا يُكتب حدث غير معرّف هنا، ولا محتوى حقول ولا عناوين شبكة.
import { Env, now, run, today } from './http'

export const RAW_DAYS = 180, DAILY_DAYS = 730
type Def = { label: string; source: 'server' | 'browser' | 'none'; purpose: string }
const d = (label: string, source: Def['source'], purpose: string): Def => ({ label, source, purpose })
// source = none: الوظيفة نفسها لم تُنقل بعد، فلا أرقام لها
export const REGISTRY: Record<string, Def> = {
  visitor: d('زائر (تقديري، مرة يوميًا لكل متصفح)', 'browser', 'معرفة حجم الزيارات'),
  page_view: d('فتح الموقع', 'browser', 'معرفة حجم الاستخدام'),
  device_mobile: d('زيارة من جوال', 'server', 'أولويات التصميم'), device_desktop: d('زيارة من حاسب', 'server', 'أولويات التصميم'),
  browser_safari: d('متصفح Safari', 'server', 'أولويات الاختبار'), browser_chrome: d('متصفح Chrome', 'server', 'أولويات الاختبار'), browser_other: d('متصفح آخر', 'server', 'أولويات الاختبار'),
  signup_started: d('بدأ التسجيل', 'server', 'معرفة التسرب عند التسجيل'), signup_completed: d('أكمل التسجيل', 'server', 'النمو'),
  login_success: d('دخول ناجح', 'server', 'الاستخدام'), login_failed: d('دخول فاشل', 'server', 'كشف الأعطال'),
  club_created: d('إنشاء نادٍ', 'server', 'رحلة النادي'), club_joined: d('انضمام لنادٍ', 'server', 'رحلة الطالب'),
  task_assigned: d('إسناد مهمة', 'server', 'استخدام المهام'), task_completed: d('تسليم مهمة', 'server', 'استخدام المهام'), task_approved: d('اعتماد مهمة', 'server', 'إنجاز موثق'),
  event_created: d('إنشاء نشاط', 'server', 'رحلة النادي'), event_viewed: d('مشاهدة نشاط', 'server', 'الإقبال'), event_registered: d('تسجيل في نشاط', 'server', 'الإقبال'),
  attendance_verified: d('تأكيد حضور', 'server', 'المشاركة الفعلية'),
  certificate_issued: d('شهادة صادرة', 'server', 'إنجاز موثق'), certificate_claimed: d('شهادة استُلمت بعد التسجيل', 'server', 'رحلة الطالب'), certificate_downloaded: d('تنزيل شهادة', 'browser', 'استخدام الشهادات'),
  report_generated: d('تقرير معتمد', 'server', 'استخدام التقارير'),
  data_imported: d('استيراد', 'server', 'استخدام مركز البيانات'), data_exported: d('تصدير', 'server', 'استخدام مركز البيانات'),
  feature_used: d('فتح قسم', 'browser', 'معرفة ما يُستخدم'), operation_failed: d('عطل في الخادم', 'server', 'كشف الأعطال'), feedback_submitted: d('بلاغ أو اقتراح', 'server', 'تطوير المنتج'),
  profile_completed: d('إكمال الملف', 'none', 'الملف يكتمل عند التسجيل نفسه حاليًا'),
  challenge_created: d('إنشاء تحدٍ', 'server', 'رحلة الشركة'), challenge_viewed: d('مشاهدة تحدٍ', 'none', 'لا يُقاس حاليًا'), challenge_applied: d('تقديم على تحدٍ', 'none', 'يغني عنه «تسليم تحدٍ»'),
  challenge_submitted: d('تسليم تحدٍ', 'server', 'رحلة الطالب'), evaluation_completed: d('اكتمال تقييم', 'server', 'إنجاز موثق'), skill_verified: d('توثيق مهارة', 'none', 'توثيق المهارات لم يُنقل'),
}

export interface Fact { actor?: string; club?: string; entity?: string; n?: number; dedup?: string }
/** حدث من الخادم. تكرار المفتاح نفسه لا يُحتسب، والمجموع اليومي يُحدَّث معه ذرّيًا. لا يُفشل العملية الأصلية أبدًا. */
export async function track(env: Env, name: string, f: Fact = {}) {
  if (!REGISTRY[name] || REGISTRY[name].source === 'none') return
  const n = f.n ?? 1, dedup = f.dedup ? `${name}:${f.dedup}` : null, day = today()
  if (n < 1) return
  try {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO event_daily(day,name,club,n) SELECT ?1,?2,?3,?4 WHERE NOT EXISTS(SELECT 1 FROM events WHERE dedup=?5)
        ON CONFLICT(day,name,club) DO UPDATE SET n=n+excluded.n`).bind(day, name, f.club ?? '', n, dedup),
      env.DB.prepare('INSERT OR IGNORE INTO events(ts,day,name,actor,club,entity,n,dedup) VALUES(?,?,?,?,?,?,?,?)').bind(now(), day, name, f.actor ?? '', f.club ?? '', f.entity ?? '', n, dedup),
    ])
  } catch (e) { console.error('track', name, e) }
}

const FEATURES = ['home', 'timeline', 'task', 'announcement', 'meeting', 'hier', 'members', 'application', 'points', 'programs', 'cert', 'data', 'reports', 'file', 'audit', 'calendar', 'achievements', 'activities', 'discover', 'clubs', 'mine', 'profile', 'support']
const DAY_CAP = 20000  // سقف يحمي حد الكتابة اليومي من العبث
/** من المتصفح: مجاميع فقط، بلا هوية ولا سجل منفرد. */
export async function beacon(env: Env, req: Request, d: any) {
  const name = String(d?.name ?? ''), feature = String(d?.feature ?? '')
  if (!['visitor', 'page_view', 'certificate_downloaded', 'feature_used'].includes(name)) return { ok: true }
  const key = name === 'feature_used' ? (FEATURES.includes(feature) ? 'feature_used:' + feature : '') : name
  if (!key) return { ok: true }
  const add = (k: string) => env.DB.prepare('INSERT INTO event_daily(day,name,club,n) VALUES(?,?,\'\',1) ON CONFLICT(day,name,club) DO UPDATE SET n=n+1 WHERE n<?').bind(today(), k, DAY_CAP)
  const list = [add(key)]
  if (name === 'visitor') {
    const ua = req.headers.get('user-agent') ?? ''
    list.push(add(/Mobi|Android|iPhone/.test(ua) ? 'device_mobile' : 'device_desktop'), add(/Chrome|CriOS/.test(ua) ? 'browser_chrome' : /Safari/.test(ua) ? 'browser_safari' : 'browser_other'))
  }
  await env.DB.batch(list)
  return { ok: true }
}
export const active = (env: Env, user: string) => run(env.DB, 'INSERT OR IGNORE INTO active_daily VALUES(?,?)', today(), user).catch(() => {})

export async function retention(env: Env) {
  const t = now()
  await env.DB.batch([
    env.DB.prepare('DELETE FROM events WHERE ts<?').bind(t - RAW_DAYS * 86400),
    env.DB.prepare('DELETE FROM security_log WHERE ts<?').bind(t - RAW_DAYS * 86400),
    env.DB.prepare('DELETE FROM event_daily WHERE day<?').bind(today(-DAILY_DAYS)),
    env.DB.prepare('DELETE FROM active_daily WHERE day<?').bind(today(-DAILY_DAYS)),
    env.DB.prepare('DELETE FROM mfa_sessions WHERE until<?').bind(t),
  ])
}
