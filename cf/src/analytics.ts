// NASJ Intelligence: كل رقم من جداول المنصة نفسها، ومعه تعريفه. لا أسماء أشخاص هنا.
import { Env, all, now, one, today } from './http'
import { RAW_DAYS } from './events'

const pct = (a: number, b: number) => b ? Math.round(a / b * 1000) / 10 : null

export async function report(env: Env, q: URLSearchParams) {
  const days = [7, 30, 90].includes(Number(q.get('days'))) ? Number(q.get('days')) : 30
  const db = env.DB, from = today(-days + 1), prev = today(-2 * days + 1), t = now()
  const n = async (sql: string, ...p: unknown[]) => (await one<{ n: number }>(db, sql, ...p))!.n ?? 0

  const daily = await all<{ day: string; name: string; n: number }>(db, 'SELECT day,name,sum(n) n FROM event_daily WHERE day>=? GROUP BY day,name', prev)
  const sum = (name: string, current = true) => daily.filter(r => r.name === name && (current ? r.day >= from : r.day < from)).reduce((s, r) => s + r.n, 0)
  const series = (name: string) => Array.from({ length: days }, (_, i) => { const d = today(i - days + 1); return { day: d, n: daily.find(r => r.day === d && r.name === name)?.n ?? 0 } })

  const users = await n("SELECT count(*) n FROM users WHERE id NOT LIKE 'trial-%'")
  const active = async (since: string, until = today()) => n('SELECT count(DISTINCT user) n FROM active_daily WHERE day>=? AND day<=?', since, until)
  const dau = await active(today()), wau = await active(today(-6)), mau = await active(today(-29))
  const lapsed = await n('SELECT count(DISTINCT user) n FROM active_daily WHERE day>=?1 AND day<?2 AND user NOT IN (SELECT user FROM active_daily WHERE day>=?2)', today(-59), today(-29))
  const before = await n('SELECT count(DISTINCT user) n FROM active_daily WHERE day>=? AND day<?', today(-59), today(-29))
  const newIn = async (a: number, b: number) => n('SELECT count(*) n FROM user_meta WHERE created>=? AND created<?', a, b)
  const newNow = await newIn(t - days * 86400, t + 1), newBefore = await newIn(t - 2 * days * 86400, t - days * 86400)
  // احتفاظ الأسبوع: من سجّل قبل ٧ إلى ٣٧ يومًا ثم عاد بعد سبعة أيام من تسجيله
  const cohort = await one<{ size: number; back: number }>(db, `SELECT count(*) size,coalesce(sum(EXISTS(SELECT 1 FROM active_daily a WHERE a.user=m.user AND a.day>=date(m.created,'unixepoch','+3 hours','+7 days'))),0) back
    FROM user_meta m WHERE m.created BETWEEN ? AND ?`, t - 37 * 86400, t - 7 * 86400)

  const metric = (label: string, value: number | null, how: string, previous: number | null = null, unit = '') => ({ label, value, previous, unit, how })
  const metrics = [
    metric('المسجلون', users, 'كل الحسابات في القاعدة'),
    metric('حسابات جديدة', newNow, `حسابات أُنشئت خلال ${days} يومًا. لا يشمل ما سُجل قبل تفعيل التتبع`, newBefore),
    metric('نشطون اليوم DAU', dau, 'حساب فتح الموقع مسجلًا الدخول اليوم'),
    metric('نشطون أسبوعيًا WAU', wau, 'حساب فتحه في آخر ٧ أيام'),
    metric('نشطون شهريًا MAU', mau, 'حساب فتحه في آخر ٣٠ يومًا'),
    metric('العودة بعد أسبوع', pct(cohort!.back, cohort!.size), `من ${cohort!.size} حسابًا عمرها ٧–٣٧ يومًا، نسبة من عاد بعد يومه السابع`, null, '%'),
    metric('توقف الاستخدام', pct(lapsed, before), 'من نشطوا قبل ٣٠–٦٠ يومًا ولم يعودوا خلال آخر ٣٠', null, '%'),
    metric('زوار (تقديري)', sum('visitor'), 'متصفح يُحتسب مرة يوميًا. من مسح بياناته يُحتسب ثانية، ومن يمنع السكربت لا يُحتسب', sum('visitor', false)),
    metric('فتح الموقع', sum('page_view'), 'مرات تحميل الصفحة', sum('page_view', false)),
    metric('إكمال التسجيل', pct(sum('signup_completed'), sum('signup_started')), 'من وصل شاشة اختيار الحساب ثم أكمل', pct(sum('signup_completed', false), sum('signup_started', false)), '%'),
    metric('دخول ناجح', sum('login_success'), 'مرات الدخول', sum('login_success', false)),
    metric('دخول فاشل', sum('login_failed'), 'رمز Google مرفوض', sum('login_failed', false)),
    metric('أعطال الخادم', sum('operation_failed'), 'طلبات انتهت بخطأ داخلي', sum('operation_failed', false)),
  ]

  // خصائص: عمليات فعلية من الخادم، ومستخدموها من السجل التفصيلي
  const FEATURES: [string, string, string[]][] = [
    ['المهام', 'task', ['task_assigned', 'task_completed', 'task_approved']], ['الأنشطة والتسجيل', 'activities', ['event_created', 'event_registered']],
    ['الحضور', 'activities', ['attendance_verified']], ['الشهادات', 'cert', ['certificate_issued', 'certificate_downloaded']], ['التقارير', 'reports', ['report_generated']],
    ['الاستيراد', 'data', ['data_imported']], ['التصدير', 'data', ['data_exported']], ['البلاغات', 'support', ['feedback_submitted']],
  ]
  const uses = await all<{ name: string; users: number; repeat: number }>(db, `SELECT name,count(DISTINCT actor) users,count(DISTINCT CASE WHEN c>1 THEN actor END) repeat FROM
    (SELECT name,actor,count(*) c FROM events WHERE ts>=? AND actor<>'' GROUP BY name,actor) GROUP BY name`, t - days * 86400)
  const features = FEATURES.map(([label, , names]) => {
    const found = uses.filter(u => names.includes(u.name))
    return { label, operations: names.reduce((s, x) => s + sum(x), 0), previous: names.reduce((s, x) => s + sum(x, false), 0),
      users: Math.max(0, ...found.map(u => u.users)), repeat: Math.max(0, ...found.map(u => u.repeat)) }
  }).sort((a, b) => b.operations - a.operations)
  const opened = (await all<{ name: string; n: number }>(db, "SELECT name,sum(n) n FROM event_daily WHERE day>=? AND name LIKE 'feature_used:%' GROUP BY name ORDER BY n DESC", from)).map(r => ({ key: r.name.slice(13), n: r.n }))

  const clubs = await all<Record<string, any>>(db, `SELECT c.name,
    (SELECT count(DISTINCT user) FROM members m WHERE m.c=c.id AND m.state='active') members,
    (SELECT count(*) FROM activities a WHERE a.c=c.id AND a.day>=?1) activities,
    (SELECT count(*) FROM registrations r JOIN activities a ON a.id=r.activity WHERE a.c=c.id AND a.day>=?1 AND r.state<>'cancelled') registrations,
    (SELECT count(*) FROM registrations r JOIN activities a ON a.id=r.activity WHERE a.c=c.id AND a.day>=?1 AND r.attended>0) attended,
    (SELECT coalesce(sum(n),0) FROM event_daily e WHERE e.club=c.id AND e.day>=?1 AND e.name='certificate_issued') certificates,
    (SELECT count(*) FROM audit x WHERE x.c=c.id AND x.ts>=?2) actions, (SELECT max(ts) FROM audit x WHERE x.c=c.id) last
    FROM clubs c LIMIT 200`, from, t - days * 86400)
  const clubRows = clubs.map((c): Record<string, any> => ({ ...c, attendance: pct(c.attended, c.registrations), perMember: c.members ? Math.round(c.actions / c.members * 10) / 10 : 0,
    idle: !c.last || c.last < t - 30 * 86400 })).sort((a, b) => b.actions - a.actions)

  const activities = (await all<Record<string, any>>(db, `SELECT a.title,c.name club,a.type,a.day,count(r.id) registrations,coalesce(sum(r.attended>0),0) attended,
    (SELECT count(*) FROM certificate_batches b JOIN certificates t ON t.batch=b.id WHERE b.activity=a.id AND t.revoked=0) certificates
    FROM activities a JOIN clubs c ON c.id=a.c LEFT JOIN registrations r ON r.activity=a.id AND r.state<>'cancelled' WHERE a.day>=? GROUP BY a.id ORDER BY registrations DESC LIMIT 20`, from))
    .map(a => ({ ...a, rate: pct(a.attended, a.registrations) }))

  // رحلة الطالب: كل مرحلة من الحسابات نفسها
  const student = await one<Record<string, number>>(db, `WITH s AS (SELECT u.id FROM users u WHERE NOT EXISTS(SELECT 1 FROM founder_invites f WHERE f.person=u.id) AND NOT EXISTS(SELECT 1 FROM firms f WHERE f.user=u.id))
    SELECT count(*) signed,
    coalesce(sum(EXISTS(SELECT 1 FROM members m WHERE m.user=s.id) OR EXISTS(SELECT 1 FROM registrations r WHERE r.user=s.id)),0) joined,
    coalesce(sum(EXISTS(SELECT 1 FROM registrations r WHERE r.user=s.id AND r.attended>0)),0) attended,
    coalesce(sum(EXISTS(SELECT 1 FROM certificates t WHERE t.person=s.id AND t.revoked=0)),0) certified,
    coalesce(sum(EXISTS(SELECT 1 FROM certificates t JOIN active_daily a ON a.user=t.person AND a.day>date(t.issued,'unixepoch','+3 hours') WHERE t.person=s.id AND t.revoked=0)),0) returned FROM s`)
  const club = await one<Record<string, number>>(db, `SELECT count(*) created,
    coalesce(sum(EXISTS(SELECT 1 FROM members m WHERE m.c=c.id AND m.user<>c.owner)),0) members,
    coalesce(sum(EXISTS(SELECT 1 FROM activities a WHERE a.c=c.id)),0) activity,
    coalesce(sum(EXISTS(SELECT 1 FROM activities a JOIN registrations r ON r.activity=a.id WHERE a.c=c.id AND r.attended>0)),0) attendance,
    coalesce(sum(EXISTS(SELECT 1 FROM certificate_batches b JOIN certificates t ON t.batch=b.id WHERE b.c=c.id)),0) certificates FROM clubs c`)
  const funnel = (names: string[], values: number[]) => names.map((label, i) => ({ label, value: values[i], ofPrevious: i ? pct(values[i], values[i - 1]) : null }))

  // المهارات: من دفعات الشهادات واهتمامات الطلاب فقط. حضور برنامج ليس إتقانًا
  const offered = await all<{ skill: string; batches: number; people: number }>(db, `SELECT j.value skill,count(DISTINCT b.id) batches,count(DISTINCT t.person) people
    FROM certificate_batches b, json_each(b.skills) j LEFT JOIN certificates t ON t.batch=b.id AND t.revoked=0 WHERE b.status='issued' GROUP BY j.value ORDER BY people DESC LIMIT 20`)
  const wanted = await all<{ topic: string; n: number }>(db, 'SELECT j.value topic,count(*) n FROM interests i, json_each(i.topics) j GROUP BY j.value ORDER BY n DESC LIMIT 15')

  return {
    days, from, generated: t, metrics, features, opened,
    trend: { signups: series('signup_completed'), logins: series('login_success'), registrations: series('event_registered') },
    devices: ['device_mobile', 'device_desktop'].map(k => [k === 'device_mobile' ? 'جوال' : 'حاسب', sum(k)]),
    browsers: [['Chrome', sum('browser_chrome')], ['Safari', sum('browser_safari')], ['غيرهما', sum('browser_other')]],
    clubs: clubRows, activities,
    funnels: {
      student: funnel(['سجّل', 'انضم أو سجّل في نشاط', 'حضر', 'حصل على شهادة', 'عاد بعدها'], ['signed', 'joined', 'attended', 'certified', 'returned'].map(k => student![k])),
      club: funnel(['أُنشئ النادي', 'أضاف أعضاء', 'أنشأ نشاطًا', 'أكد حضورًا', 'أصدر شهادات'], ['created', 'members', 'activity', 'attendance', 'certificates'].map(k => club![k])),
    },
    skills: { offered, wanted },
    notes: [`السجل التفصيلي يُحفظ ${RAW_DAYS} يومًا، والمجاميع سنتين.`, 'الأرقام تبدأ من تاريخ تفعيل التتبع، ولا تشمل ما قبله.',
      'الشركات والتحديات والتقييمات لم تُنقل إلى هذه النسخة، فلا مؤشرات لها.', 'التزامن لا يعني السببية: المقارنة بين فترتين لا تثبت سبب التغير.'],
  }
}
