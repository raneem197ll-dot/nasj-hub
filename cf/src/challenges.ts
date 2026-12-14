// تحديات الشركات: البناء، مشاركة الطالب، التقييم والاعتماد. نفس قواعد v25.
// استعلامات مجمّعة عمدًا: الخطة المجانية تسمح بـ 50 استعلامًا للطلب الواحد.
import { Env, Fail, all, date, list, need, now, one, run, today, txt, uid } from './http'
import type { Who } from './session'
import { ROLES, companiesOpen, firmsOf } from './company'
import { TEMPLATES, TEXT_EXT, assist, draft } from './assist'
import { bump } from './system'
import { track } from './events'
import { sniff } from './files'

const TYPES: Record<string, string> = { file: 'ملف', sheet: 'جدول', design: 'تصميم', video: 'فيديو', code: 'كود', text: 'نص', link: 'رابط' }
const MODES = ['manual', 'hybrid', 'auto', 'staged']
const EXT = new Set(['pdf', 'png', 'jpg', 'jpeg', 'webp', 'txt', 'md', 'csv', 'xlsx', 'docx', 'pptx', 'zip', 'py', 'js', 'java', 'c', 'cpp', 'css', 'html', 'json', 'sql', 'ipynb', 'mp4', 'webm', 'mov'])
const TERMS = 'يبقى العمل ملكًا لصاحبه. للشركة حق الاطلاع عليه لغرض التقييم، ولا تستخدمه تجاريًا دون اتفاق مكتوب منه.'
export const MAX_FILE = 5 * 1024 * 1024
const PLATFORM_FILES = 800 * 1024 * 1024
const LATE = 48 * 3600
const PHASES: Record<string, string> = { active: 'نشط', scheduled: 'مجدول', paused: 'متوقف', ended: 'منتهٍ', archived: 'مؤرشف' }
const STATE_NAMES: Record<string, string> = { new: 'غير موزعة', assigned: 'موزعة', draft: 'مسودة', submitted: 'بانتظار الاعتماد', returned: 'معادة للمقيّم', done: 'معتمدة' }
const OFFERS: Record<string, string> = { sponsor: 'رعاية', venue: 'استضافة مكان', course: 'دورة مدعومة', volunteer: 'فرص تطوع', jobs: 'شواغر وظيفية', other: 'تعاون آخر', workshop: 'ورشة', bootcamp: 'معسكر', visit: 'زيارة ميدانية', mentoring: 'إرشاد', case: 'دراسة حالة', training: 'فرصة تدريبية' }
const PARTNER_STATES = { new: 'جديد', contacted: 'تم التواصل', accepted: 'مقبول', declined: 'غير مناسب' }
const META = ['levels', 'mode', 'types', 'skills', 'level', 'effort', 'deliver', 'blind', 'approval', 'autoassign', 'pass_mark']
const MIN_SAMPLE = 5

type Row = Record<string, any>
type Ctx = { db: D1Database; u: Who; sandbox: boolean; firm: string; role: string; perms: string[]; name: string; firms: { firm: string; name: string }[] }

const j = <T>(s: unknown, d: T): T => { try { return s ? JSON.parse(s as string) : d } catch { return d } }
const js = (v: unknown) => JSON.stringify(v)
export const week = () => { const d = new Date(today()); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d.toISOString().slice(0, 10) }
const left = async (db: D1Database, u: string) => Math.max(0, 3 - (await one<{ n: number }>(db, 'SELECT count(*) n FROM entries WHERE student=? AND week=?', u, week()))!.n)
const num = (v: unknown, lo: number, hi: number, message: string) => {
  const n = typeof v === 'number' ? v : /^\d{1,6}$/.test(String(v ?? '').trim()) ? Number(v) : NaN
  need(Number.isInteger(n) && n >= lo && n <= hi, message, 422)
  return n as number
}
const cleanList = (v: unknown, n: number, size = 60) => {
  need(Array.isArray(v) && (v as unknown[]).length <= n, 'قائمة غير صالحة', 422)
  return [...new Set((v as unknown[]).filter(x => String(x).trim()).map(x => txt(x, size)))]
}
async function alias(id: string) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id)))
  return 'مشاركة ' + Array.from(h.slice(0, 4), x => x.toString(16).padStart(2, '0')).join('').slice(0, 7).toUpperCase()
}
const audit = (x: Ctx, action: string, target = '', detail: unknown = '') =>
  run(x.db, 'INSERT INTO company_audit(firm,actor,action,target,detail,stamp) VALUES(?,?,?,?,?,?)', x.firm, x.u.id, action, target, String(detail).slice(0, 300), now())
/** إشعار لعدة أشخاص بجملة واحدة */
const notify = (db: D1Database, users: string[], key: string, title: string, body: string, link: string) =>
  users.length ? run(db, `INSERT OR IGNORE INTO notifications(id,user,key,title,body,link,created)
    SELECT lower(hex(randomblob(12))),value,?,?,?,?,? FROM json_each(?)`, key, title, body.slice(0, 300), link, now(), js(users)) : null

const kv = (env: Env) => { need(env.FILES, 'تخزين الملفات غير مفعّل بعد', 503); return env.FILES! }

async function ctx(env: Env, u: Who, firm: unknown): Promise<Ctx> {
  const mine = (await firmsOf(env.DB, u.id)).sort((a, b) => a.name.localeCompare(b.name))
  const id = typeof firm === 'string' && firm ? firm : mine[0]?.firm
  const found = mine.find(f => f.firm === id)
  need(found, 'غير متاح', 404)
  const sandbox = !!(await one(env.DB, 'SELECT firm FROM companies WHERE firm=? AND sandbox=1', found!.firm))
  return { db: env.DB, u, sandbox, firm: found!.firm, role: found!.role, perms: ROLES[found!.role][1], name: found!.name, firms: mine }
}
const allow = (x: Ctx, p: string) => need(x.perms.includes(p), 'دورك لا يتيح هذا الإجراء')
const has = (x: Ctx, ...p: string[]) => p.some(v => x.perms.includes(v))

async function members(db: D1Database, firm: string) {
  const rows = await all(db, `SELECT m.user,u.name,u.email,m.role,m.specialties,m.capacity,m.active FROM company_members m JOIN users u ON u.id=m.user WHERE m.firm=?1
    UNION ALL SELECT u.id,u.name,u.email,'admin','[]',40,1 FROM users u WHERE u.id=?1 AND NOT EXISTS(SELECT 1 FROM company_members m WHERE m.firm=?1 AND m.user=?1)`, firm)
  return rows.sort((a, b) => a.name.localeCompare(b.name)).map(m => ({ ...m, specialties: j<string[]>(m.specialties, []), roleName: ROLES[m.role][0] })) as Row[]
}
const withPerm = async (db: D1Database, firm: string, p: string) => (await members(db, firm)).filter(m => m.active && ROLES[m.role][1].includes(p))

async function companyRow(db: D1Database, firm: string) {
  const r = (await one(db, 'SELECT c.sector,c.about,c.website,c.domain,c.skills,c.color,c.retention,c.logo IS NOT NULL logo,c.sandbox,f.name FROM firms f LEFT JOIN companies c ON c.firm=f.user WHERE f.user=?', firm))!
  return { ...r, firm, skills: j<string[]>(r.skills, []), sandbox: !!r.sandbox, retention: r.retention || 365, logo: !!r.logo }
}

// ───── التحديات ─────
const CHALLENGE = `SELECT c.id,c.issuer,c.title,c.details,c.rubric,c.due,c.answer,f.name firm,m.data mdata,m.status mstatus,m.publish_at,m.version,b.info,
  p.challenge IS NOT NULL paused,co.sandbox,
  (SELECT count(*) FROM entries e WHERE e.challenge=c.id) entries,
  (SELECT count(*) FROM entries e WHERE e.challenge=c.id AND e.result IS NOT NULL) done
  FROM challenges c JOIN firms f ON f.user=c.issuer LEFT JOIN challenge_meta m ON m.challenge=c.id
  LEFT JOIN briefs b ON b.id=c.id LEFT JOIN paused p ON p.challenge=c.id LEFT JOIN companies co ON co.firm=c.issuer`

function meta(t: Row): Row {
  if (t.mstatus) return { ...j<Row>(t.mdata, {}), status: t.mstatus, publish_at: t.publish_at ?? '', version: t.version, managed: true }
  const i = j<Row>(t.info, {})
  return { skills: i.skill ? [i.skill] : [], types: ['text'], level: i.level ?? '', effort: i.effort ?? '', deliver: i.deliver ?? '', blind: !!i.blind,
    mode: t.answer ? 'auto' : 'manual', pass_mark: 60, levels: [], status: 'published', publish_at: '', version: 1, managed: false }
}
function phase(t: Row, m: Row) {
  if (m.status === 'archived') return 'archived'
  if (m.publish_at && m.publish_at > today()) return 'scheduled'
  if (t.due < today()) return 'ended'
  return t.paused ? 'paused' : 'active'
}
function view(t: Row) {
  const m = meta(t), p = phase(t, m)
  return { id: t.id, title: t.title, due: t.due, rubric: j(t.rubric, []), phase: p, phaseName: PHASES[p], entries: t.entries, done: t.done,
    ...Object.fromEntries(['skills', 'types', 'level', 'effort', 'deliver', 'blind', 'mode', 'pass_mark', 'levels', 'publish_at', 'version', 'managed', 'approval', 'autoassign'].map(k => [k, m[k]])) }
}
async function owned(x: Ctx, id: unknown) {
  const t = await one(x.db, `${CHALLENGE} WHERE c.id=? AND c.issuer=?`, txt(id, 40), x.firm)
  need(t, 'التحدي غير موجود', 404)
  return t!
}
async function fullView(x: Ctx, t: Row) {
  return { ...view(t), details: t.details, answer: t.answer, history: await all(x.db, 'SELECT v.version,v.stamp,u.name actor FROM challenge_versions v JOIN users u ON u.id=v.actor WHERE challenge=? ORDER BY version DESC', t.id) }
}

function quality(d: Row) {
  const errors: string[] = [], warnings: string[] = []
  if (d.title.length < 8) warnings.push('العنوان قصير. اذكروا المشكلة والمخرج.')
  if (d.details.length < 120) warnings.push('الوصف أقل من ١٢٠ حرفًا. أضيفوا السياق والقيود.')
  if (d.deliver.length < 15) errors.push('حدّدوا المخرجات المطلوبة.')
  if (!d.types.length) errors.push('اختاروا نوع تسليم واحدًا على الأقل.')
  if (!d.skills.length) errors.push('حدّدوا مهارة مستهدفة.')
  if (!d.effort) warnings.push('لم تحدّدوا الوقت المتوقع.')
  if (d.mode !== 'auto' && !d.levels.some((l: unknown[]) => l.length)) warnings.push('لا توجد مستويات أداء للمعايير. تقل دقة التقييم بين المقيّمين.')
  if ((d.mode === 'auto' || d.mode === 'hybrid') && !d.answer) errors.push('أدخلوا الإجابة المرجعية.')
  if (d.mode === 'auto' && d.types.some((t: string) => t !== 'text')) errors.push('التصحيح الآلي للتسليم النصي فقط.')
  if (d.due < today()) errors.push('الموعد مضى.')
  else if (Date.parse(d.due) - Date.parse(today()) < 3 * 86400_000) warnings.push('المهلة أقل من ثلاثة أيام.')
  return { errors, warnings }
}
function parse(d: Row) {
  need(Array.isArray(d.rubric) && d.rubric.length >= 1 && d.rubric.length <= 12, 'أضيفوا معيارًا إلى ١٢ معيارًا', 422)
  const rules: [string, number][] = [], levels: Row[][] = []
  for (const row of d.rubric as Row[]) {
    need(row && typeof row === 'object', 'معيار غير صالح', 422)
    const name = txt(row.name, 90), w = num(row.weight, 1, 100, 'وزن المعيار من ١ إلى ١٠٠')
    need(row.levels === undefined || Array.isArray(row.levels), 'مستويات غير صالحة', 422)
    levels.push((row.levels ?? []).slice(0, 6).map((l: Row) => ({ label: txt(l?.label, 120), points: num(l?.points, 0, w, 'درجة المستوى لا تتجاوز وزن المعيار') })).sort((a: Row, b: Row) => a.points - b.points))
    rules.push([name, w])
  }
  need(rules.reduce((n, r) => n + r[1], 0) === 100, 'مجموع الأوزان يجب أن يساوي ١٠٠', 422)
  need(new Set(rules.map(r => r[0])).size === rules.length, 'لا تكرروا اسم المعيار', 422)
  const mode = d.mode ?? 'manual'
  need(MODES.includes(mode), 'نمط تقييم غير معروف', 422)
  const types = cleanList(d.types ?? [], 7, 10)
  need(types.every(t => Object.hasOwn(TYPES, t)), 'نوع تسليم غير معروف', 422)
  const due = date(d.due), publish_at = d.publish_at ? date(d.publish_at) : ''
  need(!publish_at || publish_at <= due, 'تاريخ النشر بعد موعد الإغلاق', 422)
  return { title: txt(d.title, 120), details: txt(d.details, 5000), answer: txt(d.answer ?? '', 500, false), due, publish_at, rules, levels, mode, types,
    skills: cleanList(d.skills ?? [], 6), level: txt(d.level ?? '', 20, false), effort: txt(d.effort ?? '', 60, false), deliver: txt(d.deliver ?? '', 1500, false),
    blind: d.blind === true, approval: mode === 'staged' || d.approval === true, autoassign: d.autoassign === true,
    pass_mark: num(d.pass_mark ?? 60, 0, 100, 'حد الاجتياز من ٠ إلى ١٠٠') }
}

async function publish(env: Env, x: Ctx, d: Row) {
  allow(x, 'create')
  const db = x.db, p = parse(d), q = quality(p)
  need(!q.errors.length, q.errors.join(' · '), 422)
  const data = js(Object.fromEntries(META.map(k => [k, (p as Row)[k]])))
  const brief = (id: string) => db.prepare('INSERT OR REPLACE INTO briefs VALUES(?,?)').bind(id, js({ skill: p.skills.join('، ').slice(0, 120), deliver: p.deliver.slice(0, 650), effort: p.effort, level: p.level, blind: p.blind, auto: p.mode === 'auto' }))
  const version = (id: string, n: number) => db.prepare('INSERT INTO challenge_versions VALUES(?,?,?,?,?)').bind(id, n, x.u.id, now(), js(p))
  if (d.id) {
    const t = await owned(x, d.id), m = meta(t)
    need(d.version === m.version, 'عُدّل التحدي من نافذة أخرى. حدّثوا الصفحة', 409)
    if (t.entries) {
      need(js(p.rules) === js(j(t.rubric, [])) && js(p.levels) === js(m.levels?.length ? m.levels : p.levels) && p.mode === m.mode && p.answer === (t.answer ?? ''), 'المعايير ثابتة بعد استقبال المشاركات', 409)
      need(p.due >= t.due, 'لا يمكن تقديم الموعد بعد استقبال المشاركات', 409)
    }
    const next = m.version + 1
    await db.batch([
      db.prepare('INSERT OR IGNORE INTO challenge_versions VALUES(?,?,?,?,?)').bind(t.id, m.version, x.u.id, now(), js({ title: t.title, details: t.details, rubric: t.rubric, due: t.due, meta: m })),
      db.prepare('UPDATE challenges SET title=?,details=?,rubric=?,due=?,answer=? WHERE id=?').bind(p.title, p.details, js(p.rules), p.due, p.answer, t.id),
      db.prepare('INSERT OR REPLACE INTO challenge_meta VALUES(?,?,?,?,?,?)').bind(t.id, data, 'published', p.publish_at, next, now()),
      brief(t.id), version(t.id, next),
    ])
    if (t.entries) await run(db, `INSERT OR IGNORE INTO notifications(id,user,key,title,body,link,created)
      SELECT lower(hex(randomblob(12))),student,?,?,?,?,? FROM entries WHERE challenge=?`, `challenge:${t.id}:${next}`, 'تحديث على تحدٍ شاركتم فيه', p.title, '?view=overview&tab=challenge&id=' + t.id, now(), t.id)
    await audit(x, 'تعديل تحدٍ', t.id, next)
    return { id: t.id, warnings: q.warnings }
  }
  const nonce = txt(d.key ?? '', 80, false)
  if (nonce) {
    const prior = await one(db, 'SELECT challenge FROM published_once WHERE issuer=? AND nonce=?', x.firm, nonce)
    if (prior) return { id: prior.challenge, repeated: true }
  }
  const id = uid()
  await db.batch([
    db.prepare('INSERT INTO challenges VALUES(?,?,?,?,?,?,?)').bind(id, x.firm, p.title, p.details, js(p.rules), p.due, p.answer),
    db.prepare('INSERT INTO challenge_meta VALUES(?,?,?,?,?,?)').bind(id, data, 'published', p.publish_at, 1, now()),
    brief(id), version(id, 1),
    ...(nonce ? [db.prepare('INSERT INTO published_once VALUES(?,?,?)').bind(x.firm, nonce, id), db.prepare('DELETE FROM company_notes WHERE issuer=? AND key=?').bind(x.firm, nonce)] : []),
  ])
  await audit(x, 'نشر تحدٍ', id, p.title)
  return { id, warnings: q.warnings }
}

async function note(x: Ctx, d: Row, discard: boolean) {
  allow(x, 'create')
  const key = txt(d.key, 80)
  need(/^(draft|rubric)-[a-zA-Z0-9-]{1,70}$/.test(key), 'مفتاح غير صالح', 422)
  const rev = (await one<{ rev: number }>(x.db, 'SELECT rev FROM company_notes WHERE issuer=? AND key=?', x.firm, key))?.rev ?? 0
  need((d.rev ?? 0) === rev, 'تغيّرت المسودة في نافذة ثانية. انسخوا تعديلاتكم ثم حدّثوا الصفحة.', 409)
  if (discard) { await run(x.db, 'DELETE FROM company_notes WHERE issuer=? AND key=?', x.firm, key); return { rev: 0 } }
  need(d.data && typeof d.data === 'object' && !Array.isArray(d.data) && js(d.data).length < 40000, 'المسودة كبيرة', 422)
  await run(x.db, 'INSERT OR REPLACE INTO company_notes VALUES(?,?,?,?,?)', x.firm, key, rev + 1, now(), js(d.data))
  return { rev: rev + 1 }
}

// ───── التقييم ─────
const ENTRY = `SELECT e.id,e.challenge,e.student,e.work,e.created,e.result,c.title,c.rubric,c.issuer,c.details,c.answer,c.due,m.data mdata,m.status mstatus,m.publish_at,m.version,b.info,
  s.assignee,s.state,s.rev,s.data sdata,s.seconds,s.reason,s.submitted_by
  FROM entries e JOIN challenges c ON c.id=e.challenge LEFT JOIN challenge_meta m ON m.challenge=c.id LEFT JOIN briefs b ON b.id=c.id LEFT JOIN review_state s ON s.entry=e.id`

async function entry(x: Ctx, id: unknown, needReview = true) {
  const e = await one(x.db, `${ENTRY} WHERE e.id=? AND c.issuer=?`, txt(id, 40), x.firm)
  need(e, 'المشاركة غير موجودة', 404)
  if (needReview) {
    allow(x, 'review')
    need(has(x, 'assign', 'approve') || e!.assignee === x.u.id, 'هذه المشاركة ليست ضمن ما وُزّع عليكم')
  }
  const s = { entry: e!.id, assignee: e!.assignee ?? null, state: e!.state ?? 'new', rev: e!.rev ?? 0, data: e!.sdata ?? null, seconds: e!.seconds ?? 0, reason: e!.reason ?? '', submitted_by: e!.submitted_by ?? null }
  return { e: e!, s }
}
type State = Awaited<ReturnType<typeof entry>>['s']
/** يكتب فقط إن لم يغيّر أحد الحالة منذ قراءتها */
const putState = (db: D1Database, s: State, before: number) => db.prepare(`INSERT OR REPLACE INTO review_state
  SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9 WHERE coalesce((SELECT rev FROM review_state WHERE entry=?1),0)=?10`)
  .bind(s.entry, s.assignee, s.state, s.rev, s.data, s.seconds, now(), s.reason, s.submitted_by, before)
const CHANGED = 'عدّل شخص آخر هذا التقييم. حدّثوا الصفحة قبل الحفظ'

async function queue(x: Ctx, f: URLSearchParams) {
  allow(x, 'review')
  let where = 'WHERE c.issuer=?'
  const args: unknown[] = [x.firm]
  if (!has(x, 'assign', 'approve')) { where += ' AND s.assignee=?'; args.push(x.u.id) }
  if (f.get('challenge')) { where += ' AND c.id=?'; args.push(f.get('challenge')) }
  const st = f.get('state') || 'open'
  if (st === 'open') where += ' AND e.result IS NULL'
  else if (st === 'done') where += ' AND e.result IS NOT NULL'
  else if (st === 'late') { where += ' AND e.result IS NULL AND e.created<?'; args.push(now() - LATE) }
  else if (st === 'shortlist') where += ' AND h.selected=1'
  else if (st === 'new') where += ' AND e.result IS NULL AND s.assignee IS NULL'
  else if (['assigned', 'draft', 'submitted', 'returned'].includes(st)) { where += ' AND e.result IS NULL AND s.state=?'; args.push(st) }
  const who = f.get('assignee')
  if (who === 'none') where += ' AND s.assignee IS NULL'
  else if (who) { where += ' AND s.assignee=?'; args.push(who === 'me' ? x.u.id : who) }
  const q = (f.get('q') ?? '').trim().slice(0, 60)
  if (q) {
    // لا بحث بالاسم في المجهول حتى لا تنكشف الهوية
    where += ` AND (c.title LIKE ? OR (instr(coalesce(m.data,b.info,'{}'),'"blind":true')=0 AND u.name LIKE ?))`
    args.push(`%${q}%`, `%${q}%`)
  }
  const from = `FROM entries e JOIN challenges c ON c.id=e.challenge JOIN users u ON u.id=e.student LEFT JOIN review_state s ON s.entry=e.id
    LEFT JOIN shortlist h ON h.entry=e.id LEFT JOIN challenge_meta m ON m.challenge=c.id LEFT JOIN briefs b ON b.id=c.id ${where}`
  const total = (await one<{ n: number }>(x.db, `SELECT count(*) n ${from}`, ...args))!.n
  const order = ({ new: 'e.created DESC', high: "CAST(json_extract(e.result,'$.total') AS INTEGER) DESC,e.created" } as Row)[f.get('sort') ?? ''] ?? 'e.created,e.id'
  const size = 50, page = Math.max(1, Math.min(10000, Math.trunc(Number(f.get('page'))) || 1))
  const rows = await all(x.db, `SELECT e.id,e.challenge,e.created,e.result,c.title,c.answer,u.name,s.assignee,s.state,h.selected,m.data mdata,m.status mstatus,b.info ${from} ORDER BY ${order} LIMIT ? OFFSET ?`, ...args, size, (page - 1) * size)
  const names = new Map((await members(x.db, x.firm)).map(m => [m.user, m.name]))
  const items = await Promise.all(rows.map(async r => {
    const res = j<Row | null>(r.result, null), state = res ? 'done' : r.state || 'new'
    return { id: r.id, challenge: r.challenge, title: r.title, name: meta(r).blind && !res ? await alias(r.id) : r.name, state, stateName: STATE_NAMES[state],
      assignee: r.assignee, assigneeName: names.get(r.assignee) ?? '', hours: Math.max(0, Math.floor((now() - r.created) / 3600)), late: !res && now() - r.created > LATE, total: res?.total ?? null, selected: !!r.selected }
  }))
  const stats = (await one<{ done: number; mine: number }>(x.db, `SELECT
    (SELECT count(*) FROM review_state s JOIN entries e ON e.id=s.entry JOIN challenges c ON c.id=e.challenge WHERE c.issuer=?1 AND s.submitted_by=?2 AND s.updated>?3) done,
    (SELECT count(*) FROM review_state s JOIN entries e ON e.id=s.entry JOIN challenges c ON c.id=e.challenge WHERE c.issuer=?1 AND s.assignee=?2 AND e.result IS NULL AND s.state<>'submitted') mine`, x.firm, x.u.id, now() - 12 * 3600))!
  const secs = (await all<{ seconds: number }>(x.db, 'SELECT s.seconds FROM review_state s JOIN entries e ON e.id=s.entry JOIN challenges c ON c.id=e.challenge WHERE c.issuer=? AND s.seconds>10 ORDER BY s.updated DESC LIMIT 100', x.firm)).map(r => r.seconds).sort((a, b) => a - b)
  const median = secs.length ? secs[secs.length >> 1] : 0
  return { items, total, page, pages: Math.max(1, Math.ceil(total / size)), session: { ...stats, median, left: median * (st === 'open' ? stats.mine || total : stats.mine) } }
}

async function filesOf(env: Env, id: string, blind: boolean, texts: boolean) {
  const rows = await all(env.DB, 'SELECT id,name,ext,size FROM entry_files WHERE entry=? ORDER BY created,id', id)
  return Promise.all(rows.map(async (f, n) => {
    const item: Row = { id: f.id, name: blind ? `ملف ${n + 1}.${f.ext}` : f.name, ext: f.ext, size: f.size }
    // النص يُقرأ من الملفات النصية فقط. ملفات Word وPDF تُفتح من الزر
    if (texts) item.text = TEXT_EXT.has(f.ext) && env.FILES && f.size < 300_000 ? (await env.FILES.get('e/' + f.id) ?? '').slice(0, 20000) : ''
    return item
  }))
}

async function review(env: Env, x: Ctx, id: unknown) {
  const { e, s } = await entry(x, id), db = x.db, m = meta(e), res = j<Row | null>(e.result, null), blind = !!m.blind && !res
  const extra = await one(db, 'SELECT links FROM entry_meta WHERE entry=?', e.id)
  const files = await filesOf(env, e.id, blind, true)
  const student = await one(db, 'SELECT name FROM users WHERE id=?', e.student)
  const links = j<string[]>(extra?.links, [])
  const cal = await all(db, 'SELECT c.user,u.name,c.total,c.scores FROM calibration c JOIN users u ON u.id=c.user WHERE c.firm=? AND c.entry=? ORDER BY c.stamp', x.firm, e.id)
  const mine = cal.some(c => c.user === x.u.id)
  const names = new Map((await members(db, x.firm)).map(p => [p.user, p.name]))
  const rubric = j<[string, number][]>(e.rubric, [])
  const state = res ? 'done' : s.state
  return { viewer: x.u.id, id: e.id, challenge: e.challenge, title: e.title, details: e.details, deliver: m.deliver, types: m.types, mode: m.mode, pass_mark: m.pass_mark,
    rubric, levels: m.levels ?? [], name: blind ? await alias(e.id) : student!.name, blind, work: e.work, links, files, created: e.created,
    auto_match: m.mode === 'hybrid' && e.answer ? e.work.trim().toLocaleLowerCase() === e.answer.toLocaleLowerCase() : null,
    state, stateName: STATE_NAMES[state], rev: s.rev, assignee: s.assignee, assigneeName: names.get(s.assignee) ?? '',
    draft: j(s.data, {}), reason: s.reason, result: res, submitted_by: names.get(s.submitted_by) ?? '',
    annotations: await all(db, 'SELECT a.id,a.anchor,a.note,a.created,u.name author,a.author author_id FROM annotations a JOIN users u ON u.id=a.author WHERE a.entry=? ORDER BY a.created', e.id),
    canned: await all(db, 'SELECT id,text FROM canned WHERE firm=? ORDER BY text', x.firm),
    selected: !!(await one(db, 'SELECT entry FROM shortlist WHERE entry=? AND selected=1', e.id)),
    calibration: has(x, 'assign', 'approve') || mine ? cal.map(c => ({ name: c.name, total: c.total, scores: j(c.scores, []) })) : [], calibrated: mine,
    history: await all(db, 'SELECT v.version,v.stamp,u.name actor,v.reason,v.result FROM evaluation_versions v JOIN users u ON u.id=v.actor WHERE v.entry=? ORDER BY v.version DESC', e.id),
    assistant: assist(m.deliver, rubric.map(r => r[0]), e.work + '\n' + files.map(f => f.text ?? '').join('\n'), m.types, files.map(f => f.name), links),
    can: { approve: x.perms.includes('approve'), assign: x.perms.includes('assign') } }
}

function scoresOf(e: Row, d: Row) {
  const rules = j<[string, number][]>(e.rubric, []), scores = d.scores, comments = d.comments ?? []
  need(Array.isArray(scores) && scores.length === rules.length && Array.isArray(comments), 'راجعوا بطاقة التقييم', 422)
  return {
    scores: rules.map(([name, limit], k) => scores[k] === null || scores[k] === '' || scores[k] === undefined ? null : num(scores[k], 0, limit, `درجة «${name}» من ٠ إلى ${limit}`)),
    comments: rules.map((_, k) => txt(comments[k] ?? '', 400, false)),
    note: txt(d.note ?? '', 2000, false),
  }
}
async function finalise(x: Ctx, e: Row, s: State, data: Row, before: number) {
  const db = x.db, m = meta(e)
  const version = (await one<{ n: number }>(db, 'SELECT coalesce(max(version),0) n FROM evaluation_versions WHERE entry=?', e.id))!.n + 1
  const total = (data.scores as number[]).reduce((n, v) => n + v, 0)
  const annotations = await all(db, 'SELECT anchor,note FROM annotations WHERE entry=? ORDER BY created', e.id)
  const result = js({ scores: data.scores, comments: data.comments, total, note: data.note, version, passed: total >= m.pass_mark, annotations })
  const [first] = await db.batch([
    db.prepare('UPDATE entries SET result=? WHERE id=? AND result IS NULL AND coalesce((SELECT rev FROM review_state WHERE entry=?),0)=?').bind(result, e.id, e.id, before),
    db.prepare('INSERT INTO evaluation_versions(entry,version,actor,stamp,result,rubric) SELECT ?,?,?,?,?,? WHERE changes()=1').bind(e.id, version, x.u.id, now(), result, e.rubric),
    db.prepare(`INSERT INTO notifications(id,user,key,title,body,link,created)
      SELECT lower(hex(randomblob(12))),?,?,?,?,?,? WHERE changes()=1`)
      .bind(e.student, `result:${e.id}:${version}`, 'وصل تقييمكم', String(e.title).slice(0, 300), '?view=overview&tab=challenge&id=' + e.challenge, now()),
    putState(db, { ...s, state: 'done', rev: s.rev + 1, data: js(data) }, before),
  ])
  need(first.meta.changes, CHANGED, 409)
}

async function evaluate(env: Env, x: Ctx, d: Row) {
  const a = d.action, db = x.db, { e, s } = await entry(x, d.id)
  need(e.result === null, 'المشاركة معتمدة. إعادة فتحها تكون بالاعتراض أو من إدارة نسج', 409)
  need(d.rev === s.rev, CHANGED, 409)
  const before = s.rev, m = meta(e)
  const done = async () => { if (!x.sandbox) await track(env, 'evaluation_completed', { actor: x.u.id, entity: e.id, dedup: e.id }) }
  if (a === 'approve') {
    allow(x, 'approve')
    need(s.state === 'submitted', 'لا يوجد تقييم بانتظار الاعتماد', 409)
    need(x.sandbox || s.submitted_by !== x.u.id, 'الاعتماد النهائي لشخص غير من قيّم')
    await finalise(x, e, s, j(s.data, {}), before); await audit(x, 'اعتماد نهائي', e.id); await done()
    return { state: 'done' }
  }
  if (a === 'return') {
    allow(x, 'approve')
    need(s.state === 'submitted', 'لا يوجد تقييم لإعادته', 409)
    const reason = txt(d.reason, 300)
    const r = await putState(db, { ...s, state: 'returned', rev: s.rev + 1, reason }, before).run()
    need(r.meta.changes, CHANGED, 409)
    if (s.submitted_by) await notify(db, [s.submitted_by], `return:${e.id}:${before}`, 'أُعيد تقييم للمراجعة', reason, '?view=overview&tab=company&s=review&entry=' + e.id)
    await audit(x, 'إعادة للمقيّم', e.id, reason)
    return { state: 'returned' }
  }
  need(s.state !== 'submitted', 'التقييم بانتظار الاعتماد', 409)
  need(!s.assignee || s.assignee === x.u.id || x.perms.includes('assign'), 'المشاركة موزعة على مقيّم آخر', 409)
  const data = scoresOf(e, d)
  const next: State = { ...s, assignee: s.assignee || x.u.id, data: js(data), seconds: s.seconds + Math.min(1800, Math.max(0, Math.trunc(Number(d.seconds) || 0))), rev: s.rev + 1 }
  if (a === 'save') {
    const r = await putState(db, { ...next, state: s.state === 'returned' ? 'returned' : 'draft' }, before).run()
    need(r.meta.changes, CHANGED, 409)
    return { rev: next.rev }
  }
  need(a === 'submit', 'إجراء غير معروف', 422)
  need(data.scores.every(v => v !== null), 'أكملوا درجة كل معيار', 422)
  need(data.note, 'اكتبوا ملاحظة ختامية للطالب', 422)
  next.submitted_by = x.u.id
  if (m.approval) {
    const r = await putState(db, { ...next, state: 'submitted', reason: '' }, before).run()
    need(r.meta.changes, CHANGED, 409)
    const approvers = (await withPerm(db, x.firm, 'approve')).map(p => p.user).filter(p => p !== x.u.id)
    await notify(db, approvers, `approve:${e.id}:${before}`, 'تقييم بانتظار اعتمادكم', e.title, '?view=overview&tab=company&s=review&entry=' + e.id)
    await audit(x, 'رفع للاعتماد', e.id)
    return { state: 'submitted' }
  }
  await finalise(x, e, next, data, before); await audit(x, 'اعتماد تقييم', e.id); await done()
  return { state: 'done' }
}

// ───── التوزيع ─────
const loads = async (db: D1Database, firm: string) => new Map((await all(db, `SELECT s.assignee,count(*) n FROM review_state s JOIN entries e ON e.id=s.entry JOIN challenges c ON c.id=e.challenge
  WHERE c.issuer=? AND e.result IS NULL AND s.assignee IS NOT NULL GROUP BY s.assignee`, firm)).map(r => [r.assignee as string, r.n as number]))

/** الأولوية لمن يطابق تخصصه مهارة التحدي، ثم الأقل عبئًا مقارنة بسعته. */
async function distribute(db: D1Database, firm: string, ids: string[]) {
  const people = (await withPerm(db, firm, 'review')).filter(m => m.capacity > 0), load = await loads(db, firm)
  const rows = await all(db, `${ENTRY} WHERE c.issuer=? AND e.result IS NULL AND e.id IN (SELECT value FROM json_each(?)) ORDER BY e.created,e.id`, firm, js(ids))
  const plan: [string, string][] = []
  let skipped = 0
  for (const r of rows) {
    const want = new Set<string>(meta(r).skills)
    const free = people.filter(m => (load.get(m.user) ?? 0) < m.capacity)
    if (!free.length) { skipped++; continue }
    const rank = (m: Row) => [m.specialties.some((s: string) => want.has(s)) ? 0 : 1, (load.get(m.user) ?? 0) / m.capacity]
    const best = free.sort((a, b) => { const x = rank(a), y = rank(b); return x[0] - y[0] || x[1] - y[1] || a.name.localeCompare(b.name) })[0]
    plan.push([r.id, best.user]); load.set(best.user, (load.get(best.user) ?? 0) + 1)
  }
  if (plan.length) await assignMany(db, plan)
  return { done: plan.length, left: skipped }
}
/** صف لكل [مشاركة، مقيّم] بجملتين مهما كان العدد. ما ينتظر الاعتماد لا يتغير. */
async function assignMany(db: D1Database, plan: [string, string | null][]) {
  const json = js(plan)
  await db.batch([
    db.prepare(`INSERT OR IGNORE INTO review_state(entry,assignee,state,rev,data,seconds,updated,reason,submitted_by)
      SELECT json_extract(value,'$[0]'),NULL,'new',0,NULL,0,?,'',NULL FROM json_each(?)`).bind(now(), json),
    db.prepare(`UPDATE review_state SET assignee=p.who, state=CASE WHEN state IN ('new','assigned') THEN CASE WHEN p.who IS NULL THEN 'new' ELSE 'assigned' END ELSE state END, rev=rev+1, updated=?
      FROM (SELECT json_extract(value,'$[0]') e,json_extract(value,'$[1]') who FROM json_each(?)) p WHERE review_state.entry=p.e AND review_state.state<>'submitted'`).bind(now(), json),
  ])
}

// ───── الفريق ─────
async function teamView(x: Ctx) {
  const db = x.db, load = await loads(db, x.firm)
  const stats = new Map((await all(db, `SELECT s.submitted_by who,count(*) n,avg(s.seconds) t,avg(json_extract(e.result,'$.total')) score FROM review_state s JOIN entries e ON e.id=s.entry JOIN challenges c ON c.id=e.challenge
    WHERE c.issuer=? AND e.result IS NOT NULL GROUP BY s.submitted_by`, x.firm)).map(r => [r.who, r]))
  const people = (await members(db, x.firm)).map(m => {
    const r = stats.get(m.user)
    const out: Row = { ...m, load: load.get(m.user) ?? 0, reviewed: r?.n ?? 0, minutes: Math.round((r?.t ?? 0) / 6) / 10, average: r?.score ? Math.round(r.score) : null }
    if (!has(x, 'team', 'assign')) delete out.email
    return out
  })
  const calibration = (await all(db, 'SELECT entry,count(*) n,max(total)-min(total) spread,avg(total) mean FROM calibration WHERE firm=? GROUP BY entry ORDER BY max(stamp) DESC LIMIT 10', x.firm)).map(r => ({ ...r, mean: Math.round(r.mean) }))
  const invites = x.perms.includes('team') ? await all(db, 'SELECT email,role,expires FROM company_invites WHERE firm=? AND used IS NULL AND expires>? ORDER BY expires DESC', x.firm, now()) : []
  return { members: people, roles: Object.fromEntries(Object.entries(ROLES).map(([k, v]) => [k, v[0]])), invites, calibration }
}

/** تعديل عضو: من فقد التقييم تُسحب مشاركاته المعلّقة وتبقى مسوداته. */
export async function releaseAndMove(env: Env, firm: string, user: string, active: boolean, role: string, redistribute: boolean) {
  if (active && ROLES[role][1].includes('review')) return { released: 0, moved: 0 }
  const db = env.DB
  const ids = (await all<{ id: string }>(db, `SELECT e.id FROM review_state s JOIN entries e ON e.id=s.entry JOIN challenges c ON c.id=e.challenge WHERE c.issuer=? AND s.assignee=? AND e.result IS NULL`, firm, user)).map(r => r.id)
  if (ids.length) await run(db, "UPDATE review_state SET assignee=NULL,state=CASE WHEN state='submitted' THEN state ELSE 'new' END,rev=rev+1 WHERE entry IN (SELECT value FROM json_each(?))", js(ids))
  const moved = redistribute && ids.length ? (await distribute(db, firm, ids)).done : 0
  return { released: ids.length, moved }
}

async function assignment(x: Ctx, d: Row) {
  allow(x, 'assign')
  const db = x.db
  if (d.action === 'auto') {
    const ids = d.ids ?? (await all<{ id: string }>(db, `SELECT e.id FROM entries e JOIN challenges c ON c.id=e.challenge LEFT JOIN review_state s ON s.entry=e.id
      WHERE c.issuer=? AND e.result IS NULL AND s.assignee IS NULL ORDER BY e.created LIMIT 2000`, x.firm)).map(r => r.id)
    need(Array.isArray(ids) && ids.length <= 2000, 'قائمة غير صالحة', 422)
    const r = await distribute(db, x.firm, ids)
    await audit(x, 'توزيع تلقائي', '', r.done)
    return r
  }
  need(Array.isArray(d.ids) && d.ids.length >= 1 && d.ids.length <= 500, 'حدّدوا المشاركات', 422)
  const to = txt(d.to ?? '', 64, false)
  need(!to || (await withPerm(db, x.firm, 'review')).some(m => m.user === to), 'المقيّم ليس من فريق الشركة', 422)
  const ids = (await all<{ id: string }>(db, `SELECT e.id FROM entries e JOIN challenges c ON c.id=e.challenge LEFT JOIN review_state s ON s.entry=e.id
    WHERE c.issuer=? AND e.result IS NULL AND coalesce(s.state,'new')<>'submitted' AND e.id IN (SELECT value FROM json_each(?))`, x.firm, js(d.ids))).map(r => r.id)
  if (ids.length) await assignMany(db, ids.map(i => [i, to || null]))
  if (to && ids.length) await notify(db, [to], `assign:${ids[0]}:${ids.length}:${now()}`, 'وُزّعت عليكم مشاركات', `${ids.length} للمراجعة`, '?view=overview&tab=company&s=review')
  await audit(x, 'توزيع يدوي', to, ids.length)
  return { done: ids.length }
}

async function work(env: Env, x: Ctx, d: Row) {
  const a = d.action, db = x.db
  if (a === 'pause' || a === 'resume' || a === 'archive') {
    allow(x, 'create')
    const t = await owned(x, d.id)
    if (a === 'archive') {
      const m = meta(t)
      await run(db, 'INSERT OR REPLACE INTO challenge_meta VALUES(?,?,?,?,?,?)', t.id, js(Object.fromEntries(META.map(k => [k, m[k]]))), 'archived', m.publish_at, m.version, now())
    } else await run(db, a === 'pause' ? 'INSERT OR IGNORE INTO paused VALUES(?)' : 'DELETE FROM paused WHERE challenge=?', t.id)
    await audit(x, { pause: 'إيقاف استقبال', resume: 'استئناف استقبال', archive: 'أرشفة' }[a as 'pause'], t.id)
    return { ok: true }
  }
  if (a === 'star') {
    const { e } = await entry(x, d.id)
    await run(db, 'INSERT OR REPLACE INTO shortlist VALUES(?,?)', e.id, d.selected ? 1 : 0)
    return { ok: true }
  }
  if (a === 'annotate') {
    const { e } = await entry(x, d.id), id = uid()
    await run(db, 'INSERT INTO annotations VALUES(?,?,?,?,?,?)', id, e.id, x.u.id, txt(d.anchor, 200), txt(d.note, 600), now())
    return { id }
  }
  if (a === 'unannotate') {
    allow(x, 'review')
    const r = await one(db, 'SELECT a.id,a.author,e.result FROM annotations a JOIN entries e ON e.id=a.entry JOIN challenges c ON c.id=e.challenge WHERE a.id=? AND c.issuer=?', txt(d.id, 40), x.firm)
    need(r && r.result === null && (r.author === x.u.id || x.perms.includes('approve')), 'لا يمكن حذف هذه الملاحظة')
    await run(db, 'DELETE FROM annotations WHERE id=?', r!.id)
    return { ok: true }
  }
  if (a === 'canned') {
    allow(x, 'review')
    if (d.remove) { await run(db, 'DELETE FROM canned WHERE id=? AND firm=?', txt(d.remove, 40), x.firm); return { ok: true } }
    need((await one<{ n: number }>(db, 'SELECT count(*) n FROM canned WHERE firm=?', x.firm))!.n < 60, 'الحد ٦٠ تعليقًا', 409)
    await run(db, 'INSERT INTO canned VALUES(?,?,?)', uid(), x.firm, txt(d.text, 300))
    return { ok: true }
  }
  if (a === 'calibrate') {
    const { e } = await entry(x, d.id, false)
    allow(x, 'review')
    const data = scoresOf(e, d)
    need(data.scores.every(v => v !== null), 'أكملوا درجة كل معيار', 422)
    await run(db, 'INSERT OR REPLACE INTO calibration VALUES(?,?,?,?,?,?)', x.firm, e.id, x.u.id, js(data.scores), (data.scores as number[]).reduce((n, v) => n + v, 0), now())
    return { ok: true }
  }
  if (a === 'appeal') {
    allow(x, 'approve')
    const r = await one(db, 'SELECT p.entry,p.state,c.title,e.student,e.challenge FROM appeals p JOIN entries e ON e.id=p.entry JOIN challenges c ON c.id=e.challenge WHERE p.entry=? AND c.issuer=?', txt(d.id, 40), x.firm)
    need(r && r.state === 'open', 'لا يوجد اعتراض مفتوح', 409)
    need(d.decision === 'uphold' || d.decision === 'reopen', 'اختاروا القرار', 422)
    const reply = txt(d.reply, 600)
    const steps = [db.prepare("UPDATE appeals SET state=?,reply=?,decided=? WHERE entry=? AND state='open'").bind(d.decision === 'uphold' ? 'upheld' : 'reopened', reply, now(), r!.entry)]
    if (d.decision === 'reopen') steps.push(
      db.prepare('UPDATE evaluation_versions SET reason=? WHERE entry=? AND version=(SELECT max(version) FROM evaluation_versions WHERE entry=?)').bind('اعتراض: ' + reply, r!.entry, r!.entry),
      db.prepare('UPDATE entries SET result=NULL WHERE id=?').bind(r!.entry),
      db.prepare("UPDATE review_state SET state='returned',rev=rev+1,reason=?,updated=? WHERE entry=?").bind('أعيد بعد اعتراض: ' + reply, now(), r!.entry))
    await db.batch(steps)
    await notify(db, [r!.student], `appeal:${r!.entry}:${d.decision}`, 'رد على اعتراضكم', r!.title, '?view=overview&tab=challenge&id=' + r!.challenge)
    await audit(x, 'قرار اعتراض', r!.entry, d.decision)
    return { ok: true }
  }
  throw new Fail(422, 'إجراء غير معروف')
}

// ───── المؤشرات والتقارير ─────
const mean = (a: number[]) => a.length ? Math.round(a.reduce((n, v) => n + v, 0) / a.length * 10) / 10 : null
const baseRows = (db: D1Database, firm: string) => all(db, `SELECT e.id,e.challenge,e.student,e.created,e.result,c.title,c.rubric,c.due,c.answer,m.data mdata,m.status mstatus,b.info,
  (SELECT max(v.stamp) FROM evaluation_versions v WHERE v.entry=e.id) decided
  FROM entries e JOIN challenges c ON c.id=e.challenge LEFT JOIN challenge_meta m ON m.challenge=c.id LEFT JOIN briefs b ON b.id=c.id WHERE c.issuer=? LIMIT 5000`, firm)

const WIDGETS: [string, string][] = [['active', 'التحديات النشطة'], ['submissions', 'المشاركات'], ['pending', 'بانتظار التقييم'], ['late', 'متأخرة'], ['evaluated', 'قُيّمت'], ['outstanding', 'أعمال مميزة'], ['drafts', 'المسودات'], ['quality', 'اكتمال الملاحظات'], ['turnaround', 'زمن الرد']]

async function dashboard(x: Ctx, daysText: string | null) {
  const db = x.db, days = ['30', '90', '365', '0'].includes(daysText ?? '') ? Number(daysText) : 30
  const since = days ? now() - days * 86400 : 0, span = days ? `آخر ${days} يومًا` : 'منذ البداية'
  const es = await baseRows(db, x.firm)
  const period = es.filter(e => e.created >= since)
  const graded = es.filter(e => e.result && (e.decided ?? e.created) >= since).map(e => ({ ...e, r: j<Row>(e.result, {}) }) as Row)
  const pending = es.filter(e => !e.result), late = pending.filter(e => now() - e.created > LATE)
  const challenges = (await all(db, `${CHALLENGE} WHERE c.issuer=?`, x.firm)).map(view)
  const active = challenges.filter(c => c.phase === 'active')
  const drafts = (await all(db, "SELECT key,data,updated FROM company_notes WHERE issuer=? AND key LIKE 'draft-%' ORDER BY updated DESC", x.firm))
    .map(r => ({ key: r.key, title: j<Row>(r.data, {}).title || 'بدون عنوان', updated: r.updated }))
  const top = graded.filter(e => (e.r.total ?? 0) >= 85), detailed = graded.filter(e => e.r.scores)
  const commented = detailed.filter(e => (e.r.comments ?? ['']).every(Boolean))
  const hours = graded.filter(e => e.decided).map(e => (e.decided - e.created) / 3600).sort((a, b) => a - b)
  const values: Record<string, [number | null, string, string, string, string]> = {
    active: [active.length, 'تحديات منشورة لم يمضِ موعدها وغير متوقفة', 'سجل التحديات', 'الآن', 'challenges'],
    submissions: [period.length, 'عدد المشاركات المستلمة', 'سجل المشاركات', span, 'queue:all'],
    pending: [pending.length, 'مشاركات بلا نتيجة معتمدة', 'سجل المشاركات', 'الآن', 'queue:open'],
    late: [late.length, 'بلا نتيجة بعد ٤٨ ساعة من الاستلام', 'وقت الاستلام', 'الآن', 'queue:late'],
    evaluated: [graded.length, 'نتائج اعتُمدت', 'سجل إصدارات التقييم', span, 'queue:done'],
    outstanding: [top.length, 'نتيجة معتمدة ٨٥ من ١٠٠ فأعلى', 'سجل النتائج', span, 'queue:done:high'],
    drafts: [drafts.length, 'تحديات لم تُنشر', 'مسودات منشئ التحديات', 'الآن', 'builder'],
    quality: [detailed.length ? Math.round(100 * commented.length / detailed.length) : null, 'النسبة المئوية للتقييمات التي لكل معيار فيها ملاحظة', 'بطاقات التقييم المعتمدة', span, 'queue:done'],
    turnaround: [hours.length ? Math.round(hours[hours.length >> 1]) : null, 'وسيط الساعات من الاستلام إلى الاعتماد', 'وقت الاستلام والاعتماد', span, 'queue:done'],
  }
  const pref = j<Row>((await one(db, 'SELECT data FROM company_prefs WHERE user=? AND firm=?', x.u.id, x.firm))?.data, {})
  const order: string[] = pref.order ?? [], hidden = new Set<string>(pref.hidden ?? [])
  const rank = (id: string) => order.includes(id) ? order.indexOf(id) : order.length + WIDGETS.findIndex(w => w[0] === id)
  const kpis = WIDGETS.map(([id, label]) => ({ id, label, value: values[id][0], unit: ({ quality: '%', turnaround: ' ساعة' } as Row)[id] ?? '', formula: values[id][1], source: values[id][2], period: values[id][3], drill: values[id][4], hidden: hidden.has(id) }))
    .sort((a, b) => rank(a.id) - rank(b.id))
  const counts = (await one<{ submitted: number; appeals: number; unassigned: number; mine: number }>(db, `SELECT
    (SELECT count(*) FROM review_state s JOIN entries e ON e.id=s.entry JOIN challenges c ON c.id=e.challenge WHERE c.issuer=?1 AND s.state='submitted' AND e.result IS NULL) submitted,
    (SELECT count(*) FROM appeals p JOIN entries e ON e.id=p.entry JOIN challenges c ON c.id=e.challenge WHERE c.issuer=?1 AND p.state='open') appeals,
    (SELECT count(*) FROM entries e JOIN challenges c ON c.id=e.challenge LEFT JOIN review_state s ON s.entry=e.id WHERE c.issuer=?1 AND e.result IS NULL AND s.assignee IS NULL) unassigned,
    (SELECT count(*) FROM review_state s JOIN entries e ON e.id=s.entry JOIN challenges c ON c.id=e.challenge WHERE c.issuer=?1 AND s.assignee=?2 AND e.result IS NULL) mine`, x.firm, x.u.id))!
  const todo: Row[] = []
  if (x.perms.includes('approve')) {
    if (counts.submitted) todo.push({ text: `${counts.submitted} تقييم بانتظار اعتمادكم`, go: 'queue:submitted' })
    if (counts.appeals) todo.push({ text: `${counts.appeals} اعتراض بانتظار الرد`, go: 'appeals' })
  }
  if (x.perms.includes('assign') && counts.unassigned) todo.push({ text: `${counts.unassigned} مشاركة غير موزعة`, go: 'queue:new' })
  if (counts.mine) todo.push({ text: `${counts.mine} مشاركة موزعة عليكم`, go: 'queue:mine' })
  for (const c of active.filter(c => Date.parse(c.due) - Date.parse(today()) <= 3 * 86400_000).slice(0, 3)) todo.push({ text: `«${c.title}» يغلق ${c.due}`, go: 'challenge:' + c.id })
  const trend = new Map<string, number>()
  for (const e of es) { const m = new Date((e.created + 3 * 3600) * 1000).toISOString().slice(0, 7); trend.set(m, (trend.get(m) ?? 0) + 1) }
  return { kpis, todo, days, drafts: drafts.slice(0, 5), trend: [...trend.keys()].sort().slice(-6).map(month => ({ month, n: trend.get(month) })),
    outstanding: x.perms.includes('review') && has(x, 'assign', 'approve') ? top.sort((a, b) => b.r.total - a.r.total).slice(0, 5).map(e => ({ id: e.id, title: e.title, total: e.r.total })) : [],
    computed: now() }
}

async function skillsReport(db: D1Database, firm: string, since = 0, until = now() + 1, rows?: Row[]) {
  const es = (rows ?? await baseRows(db, firm)).filter(e => e.created >= since && e.created < until)
  const bySkill = new Map<string, number[]>(), targets = new Map<string, number[]>(), crit = new Map<string, number[]>()
  const notes = new Map<string, Map<string, number>>(), byChallenge = new Map<string, { e: Row; m: Row; scores: number[]; n: number }>()
  const push = <T>(map: Map<string, T[]>, k: string, v: T) => { (map.get(k) ?? map.set(k, []).get(k)!).push(v) }
  for (const e of es) {
    const m = meta(e), r = j<Row | null>(e.result, null)
    const c = byChallenge.get(e.challenge) ?? byChallenge.set(e.challenge, { e, m, scores: [], n: 0 }).get(e.challenge)!
    c.n++
    if (!r) continue
    c.scores.push(r.total)
    for (const s of m.skills) { push(bySkill, s, r.total); push(targets, s, m.pass_mark) }
    j<[string, number][]>(e.rubric, []).forEach(([name, w], k) => {
      if (r.scores && k < r.scores.length) {
        const pct = 100 * r.scores[k] / w
        push(crit, name, pct)
        const comment = r.comments?.[k]
        if (pct < 60 && comment) { const n = notes.get(name) ?? notes.set(name, new Map()).get(name)!; n.set(comment, (n.get(comment) ?? 0) + 1) }
      }
    })
  }
  const skills = [...bySkill].sort((a, b) => b[1].length - a[1].length).map(([skill, v]) => {
    const enough = v.length >= MIN_SAMPLE, t = targets.get(skill)!, target = mean(t)!, avg = enough ? mean(v)! : null
    return { skill, n: v.length, enough, mean: avg, target: enough ? target : null, gap: enough ? Math.round((target - avg!) * 10) / 10 : null,
      passed: enough ? Math.round(100 * v.filter((a, i) => a >= t[i]).length / v.length) : null,
      buckets: enough ? [[0, 50], [50, 70], [70, 85], [85, 101]].map(([lo, hi]) => v.filter(a => a >= lo && a < hi).length) : [] }
  })
  const criteria = [...crit].filter(([, v]) => v.length >= MIN_SAMPLE).map(([name, v]) => ({ name, n: v.length, mean: mean(v)!,
    common: [...(notes.get(name) ?? [])].sort((a, b) => b[1] - a[1]).slice(0, 3).filter(x => x[1] >= 2).map(x => x[0]) })).sort((a, b) => a.mean - b.mean)
  const challenges = [...byChallenge].map(([id, c]) => {
    const flags: string[] = []
    let difficulty: number | null = null
    if (c.scores.length >= MIN_SAMPLE) {
      const avg = mean(c.scores)!, spread = Math.sqrt(c.scores.reduce((n, a) => n + (a - avg) ** 2, 0) / c.scores.length)
      const rate = c.scores.filter(a => a >= c.m.pass_mark).length / c.scores.length
      if (rate < 0.3) flags.push('أقل من ٣٠٪ اجتازوا: راجعوا وضوح التعليمات أو المستوى')
      if (rate > 0.95) flags.push('شبه الجميع اجتاز: قد لا يميّز التحدي المستويات')
      if (spread < 6) flags.push('الدرجات متقاربة جدًا: أضيفوا مستويات أداء أوضح')
      difficulty = Math.round(100 - avg)
    }
    return { id, title: c.e.title, entries: c.n, evaluated: c.scores.length, difficulty, flags }
  }).sort((a, b) => b.entries - a.entries)
  const advice: Row[] = criteria.slice(0, 3).filter(c => c.mean < 65).map(c => ({ kind: 'workshop', title: 'ورشة: ' + c.name, why: `متوسط المعيار ${c.mean} من ١٠٠ في ${c.n} تقييمًا` }))
  for (const s of skills) if (s.enough && s.gap! > 0) advice.push(
    { kind: 'bootcamp', title: 'برنامج تأسيسي: ' + s.skill, why: `المتوسط أقل من حد الاجتياز المستهدف بـ ${s.gap} نقطة` },
    { kind: 'case', title: 'تحدٍ تأسيسي أو دراسة حالة مع نادٍ: ' + s.skill, why: 'تدريب قبل التحدي القادم على المهارة نفسها' })
  return { skills, criteria, challenges, advice: advice.slice(0, 6), min_sample: MIN_SAMPLE, sample: es.filter(e => e.result).length,
    note: 'تعكس هذه الأرقام من شارك في تحدياتكم فقط، ولا تمثل مخرجات الجامعة أو سوق العمل كله.' }
}

function bounds(period: string): [number, number] {
  const m = /^(\d{4})(?:-Q([1-4])|-(0[1-9]|1[0-2]))?$/.exec(period)
  need(m, 'فترة غير صالحة', 422)
  const y = Number(m![1]), q = Number(m![2]), month = Number(m![3])
  const [a, b] = q ? [[y, 3 * q - 2], [y, 3 * q + 1]] : month ? [[y, month], [y, month + 1]] : [[y, 1], [y + 1, 1]]
  const at = ([yy, mm]: number[]) => Date.UTC(yy, mm - 1, 1) / 1000 - 3 * 3600
  return [at(a), at(b)]
}
const SECTIONS = { metrics: 'المؤشرات', challenges: 'البرامج والتحديات', skills: 'المهارات', outcomes: 'مخرجات التعاون' }

async function report(x: Ctx, period: string) {
  allow(x, 'reports')
  const db = x.db, [since, until] = bounds(period), every = await baseRows(db, x.firm)
  const es = every.filter(e => e.created >= since && e.created < until), results = es.filter(e => e.result).map(e => j<Row>(e.result, {}))
  const ch = (await all(db, 'SELECT c.id,c.title,(SELECT min(stamp) FROM challenge_versions v WHERE v.challenge=c.id) published FROM challenges c WHERE issuer=?', x.firm))
    .filter(c => es.some(e => e.challenge === c.id) || (c.published && c.published >= since && c.published < until))
  const students = [...new Set(es.map(e => e.student))]
  const unis = new Set((await all(db, "SELECT DISTINCT json_extract(c.info,'$.university') u FROM members m JOIN clubs c ON c.id=m.c WHERE m.state='active' AND m.user IN (SELECT value FROM json_each(?))", js(students))).map(r => r.u).filter(Boolean))
  const ratings = (await all(db, 'SELECT m.rating FROM entry_meta m JOIN entries e ON e.id=m.entry JOIN challenges c ON c.id=e.challenge WHERE c.issuer=? AND m.rating IS NOT NULL AND e.created>=? AND e.created<?', x.firm, since, until)).map(r => r.rating)
  const offers = await all(db, 'SELECT p.state,l.outcomes FROM partner_links l JOIN partners p ON p.id=l.partner WHERE l.firm=? AND p.created>=? AND p.created<?', x.firm, since, until)
  const skills = await skillsReport(db, x.firm, since, until, every)
  const metrics: [string, unknown, string][] = [
    ['المستفيدون', students.length, 'طلاب مختلفون أرسلوا مشاركة في الفترة'], ['التحديات', ch.length, 'تحديات نُشرت أو استقبلت مشاركات في الفترة'],
    ['المشاركات', es.length, 'مشاركات مستلمة'], ['التقييمات المعتمدة', results.length, 'مشاركات الفترة التي لها نتيجة'],
    ['متوسط الدرجة', results.length >= MIN_SAMPLE ? mean(results.map(r => r.total)) : 'العينة غير كافية', 'من ١٠٠، عند خمس نتائج على الأقل'],
    ['المهارات', skills.skills.length, 'مهارات مستهدفة لها نتائج'], ['الجامعات', unis.size, 'جامعات أندية المشاركين المسجلة؛ من لا ينتمي لنادٍ لا يُحتسب'],
    ['طلبات التعاون', offers.length, 'طلبات أُنشئت في الفترة'], ['التعاونات المقبولة', offers.filter(o => o.state === 'accepted').length, 'بحالة مقبول'],
    ['رضا المشاركين', ratings.length >= MIN_SAMPLE ? mean(ratings) : 'العينة غير كافية', `من ٥، تقييم ${ratings.length} مشاركًا`]]
  return { period, company: await companyRow(db, x.firm), metrics: metrics.map(([label, value, formula]) => ({ label, value, formula })),
    challenges: ch.map(c => ({ title: c.title, entries: es.filter(e => e.challenge === c.id).length, evaluated: es.filter(e => e.challenge === c.id && e.result).length })),
    skills: skills.skills, outcomes: offers.map(o => o.outcomes).filter(Boolean), sandbox: x.sandbox, generated: today(), sections: SECTIONS,
    schedules: (await all(db, 'SELECT period FROM report_schedules WHERE firm=?', x.firm)).map(r => r.period) }
}

async function opportunity(env: Env, x: Ctx, d: Row) {
  allow(x, 'partners')
  const db = x.db
  if (d.action === 'offer') {
    need(Object.hasOwn(OFFERS, d.kind), 'اختاروا نوع التعاون', 422)
    const club = x.sandbox ? '' : txt(d.club ?? '', 60, false)
    const owner = club ? (await one(db, 'SELECT owner FROM clubs WHERE id=?', club))?.owner : ''
    need(!club || owner, 'النادي غير موجود', 404)
    const message = txt(d.message, 2000), amount = txt(d.amount ?? '', 60, false), id = uid()
    need((await one<{ n: number }>(db, 'SELECT count(*) n FROM partners p JOIN partner_links l ON l.partner=p.id WHERE l.firm=? AND p.created>?', x.firm, now() - 86400))!.n < 20, 'بلغتم حد الطلبات اليومي', 429)
    const me = (await one(db, 'SELECT name,email FROM users WHERE id=?', x.u.id))!
    await db.batch([
      db.prepare('INSERT INTO partners(id,c,org,person,email,phone,kind,amount,message,state,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind(id, club, x.name, me.name, me.email, '', d.kind, amount, message, 'new', now()),
      db.prepare('INSERT INTO partner_links VALUES(?,?,?,?)').bind(id, x.firm, txt(d.commitments ?? '', 1000, false), ''),
    ])
    const founders = (await all(db, 'SELECT person FROM founder_invites WHERE person IS NOT NULL')).map(r => r.person as string)
    if (!x.sandbox) await notify(db, [...new Set([...founders, ...(owner ? [owner] : [])])].filter(p => p !== x.u.id), 'partner:' + id, 'طلب تعاون من ' + x.name, OFFERS[d.kind], '?view=overview&tab=company')
    await audit(x, 'طلب تعاون', id, d.kind)
    return { id }
  }
  const r = await run(db, 'UPDATE partner_links SET commitments=?,outcomes=? WHERE partner=? AND firm=?', txt(d.commitments ?? '', 1000, false), txt(d.outcomes ?? '', 2000, false), txt(d.id, 40), x.firm)
  need(r.meta.changes, 'الطلب غير موجود', 404)
  await audit(x, 'تحديث التزامات ومخرجات', d.id)
  return { ok: true }
}

// ───── صفحات الشركة ─────
export async function read(env: Env, u: Who, q: URLSearchParams) {
  const x = await ctx(env, u, q.get('firm')), db = x.db, s = q.get('s') || 'dashboard'
  const head = { viewer: x.u.id, firm: x.firm, name: x.name, role: x.role, roleName: ROLES[x.role][0], perms: [...x.perms].sort(), sandbox: x.sandbox,
    firms: x.firms.map(f => ({ firm: f.firm, name: f.name })), types: TYPES, modes: { manual: 'يدوي بمعايير موزونة', hybrid: 'هجين: مطابقة آلية تساعد المقيّم', auto: 'آلي: مطابقة نصية', staged: 'مرحلتان: تقييم ثم اعتماد' },
    today: today(), roles: Object.fromEntries(Object.entries(ROLES).map(([k, v]) => [k, v[0]])) }
  const out = (data: unknown) => ({ ...head, data })
  if (s === 'head') return out(null)
  if (s === 'dashboard') return out(await dashboard(x, q.get('days')))
  if (s === 'challenges') {
    need(has(x, 'create', 'analytics', 'assign', 'approve', 'review'), 'غير متاح')
    const items = (await all(db, `${CHALLENGE} WHERE c.issuer=? ORDER BY c.rowid DESC LIMIT 200`, x.firm)).map(view)
    const drafts = x.perms.includes('create') ? (await all(db, "SELECT key,data FROM company_notes WHERE issuer=? AND key LIKE 'draft-%' ORDER BY updated DESC", x.firm)).map(r => ({ key: r.key, title: j<Row>(r.data, {}).title || 'بدون عنوان' })) : []
    return out({ items, drafts })
  }
  if (s === 'challenge') { const t = await owned(x, q.get('id')); return out(x.perms.includes('create') ? await fullView(x, t) : view(t)) }
  if (s === 'copy') { allow(x, 'create'); return out(await fullView(x, await owned(x, q.get('id')))) }
  if (s === 'builder') {
    allow(x, 'create')
    const notes = Object.fromEntries((await all(db, "SELECT key,rev,data FROM company_notes WHERE issuer=? AND (key LIKE 'draft-%' OR key LIKE 'rubric-%')", x.firm)).map(r => [r.key, { rev: r.rev, data: j(r.data, {}) }]))
    return out({ templates: TEMPLATES, notes, company: await companyRow(db, x.firm),
      previous: await all(db, 'SELECT id,title FROM challenges WHERE issuer=? ORDER BY rowid DESC LIMIT 30', x.firm),
      ...(q.get('id') ? { editing: await fullView(x, await owned(x, q.get('id'))) } : {}) })
  }
  if (s === 'queue') {
    const body = await queue(x, q)
    return out({ ...body, reviewers: has(x, 'assign', 'approve') ? (await withPerm(db, x.firm, 'review')).map(m => ({ user: m.user, name: m.name })) : [],
      challenges: await all(db, 'SELECT id,title FROM challenges WHERE issuer=? ORDER BY rowid DESC LIMIT 200', x.firm) })
  }
  if (s === 'review') return out(await review(env, x, q.get('entry')))
  if (s === 'compare') {
    const ids = (q.get('ids') ?? '').split(',').filter(Boolean).slice(0, 3)
    need(ids.length >= 2, 'اختاروا مشاركتين أو ثلاثًا', 422)
    const items = []
    for (const i of ids) items.push(await review(env, x, i))
    return out({ items })
  }
  if (s === 'team') { need(has(x, 'team', 'assign', 'review'), 'غير متاح'); return out(await teamView(x)) }
  if (s === 'insights') { allow(x, 'analytics'); return out(await skillsReport(db, x.firm)) }
  if (s === 'partners') {
    allow(x, 'partners')
    return out({ items: await all(db, 'SELECT p.id,p.c,c.name club,p.kind,p.message,p.amount,p.state,p.created,l.commitments,l.outcomes FROM partner_links l JOIN partners p ON p.id=l.partner LEFT JOIN clubs c ON c.id=p.c WHERE l.firm=? ORDER BY p.created DESC LIMIT 100', x.firm),
      kinds: OFFERS, states: PARTNER_STATES, clubs: x.sandbox ? [] : await all(db, 'SELECT id,name FROM clubs ORDER BY name LIMIT 200'), sandbox: x.sandbox })
  }
  if (s === 'reports') return out(await report(x, q.get('period') || today().slice(0, 7)))
  if (s === 'settings') {
    allow(x, 'team')
    return out({ company: await companyRow(db, x.firm), audit: await all(db, 'SELECT a.action,a.detail,a.stamp,u.name actor FROM company_audit a JOIN users u ON u.id=a.actor WHERE a.firm=? ORDER BY a.seq DESC LIMIT 100', x.firm) })
  }
  if (s === 'appeals') {
    allow(x, 'approve')
    return out({ items: await all(db, `SELECT p.entry id,p.reason,p.state,p.reply,c.title,json_extract(e.result,'$.total') total FROM appeals p JOIN entries e ON e.id=p.entry JOIN challenges c ON c.id=e.challenge WHERE c.issuer=? ORDER BY (p.state='open') DESC,p.created DESC LIMIT 100`, x.firm) })
  }
  throw new Fail(404, 'صفحة غير موجودة')
}

export async function act(env: Env, u: Who, d: Row) {
  const x = await ctx(env, u, d.firm), db = x.db, a = d.action
  if (a === 'publish') { const r = await publish(env, x, d); if (!x.sandbox) await track(env, 'challenge_created', { actor: u.id, entity: r.id, dedup: r.id }); return r }
  if (a === 'check') { allow(x, 'create'); return quality(parse(d)) }
  if (a === 'assist-draft') {
    allow(x, 'create')
    need(Object.hasOwn(TEMPLATES, d.template), 'اختاروا قالبًا', 422)
    return draft(txt(d.brief, 1500), (await companyRow(db, x.firm) as Row).sector ?? '', TEMPLATES[d.template])
  }
  if (a === 'save-draft' || a === 'discard-draft') return note(x, d, a === 'discard-draft')
  if (['save', 'submit', 'approve', 'return'].includes(a)) return evaluate(env, x, d)
  if (a === 'assign' || a === 'auto') return assignment(x, d)
  if (a === 'offer' || a === 'outcomes') return opportunity(env, x, d)
  if (a === 'prefs') {
    const p = j<Row>((await one(db, 'SELECT data FROM company_prefs WHERE user=? AND firm=?', u.id, x.firm))?.data, {})
    for (const k of ['order', 'hidden']) if (k in d) p[k] = cleanList(d[k], 20, 20)
    await run(db, 'INSERT OR REPLACE INTO company_prefs VALUES(?,?,?)', u.id, x.firm, js(p))
    return { ok: true }
  }
  if (a === 'profile') {
    allow(x, 'team')
    const color = txt(d.color || '#B04A24', 7)
    need(/^#[0-9a-fA-F]{6}$/.test(color), 'لون غير صالح', 422)
    let logo: Uint8Array | null = null
    if (d.logo) {
      try { logo = Uint8Array.from(atob(String(d.logo).split(',').pop()!), c => c.charCodeAt(0)) } catch { throw new Fail(422, 'شعار غير صالح') }
      need(logo.length <= 100_000 && (sniff(logo, 'x') === 'png' || sniff(logo, 'x') === 'jpg'), 'الشعار PNG أو JPG حتى ١٠٠ كيلوبايت', 422)
    }
    const retention = num(d.retention ?? 365, 30, 1825, 'مدة الاحتفاظ من ٣٠ إلى ١٨٢٥ يومًا')
    await db.batch([
      db.prepare('INSERT OR IGNORE INTO companies(firm,sandbox,created) VALUES(?,0,?)').bind(x.firm, now()),
      db.prepare('UPDATE companies SET sector=?,about=?,website=?,skills=?,color=?,retention=?,logo=coalesce(?,logo) WHERE firm=?')
        .bind(txt(d.sector ?? '', 60, false), txt(d.about ?? '', 1000, false), txt(d.website ?? '', 200, false), js(cleanList(d.skills ?? [], 12)), color, retention, logo, x.firm),
    ])
    await audit(x, 'تحديث ملف الشركة')
    return { ok: true }
  }
  if (a === 'schedule') {
    allow(x, 'reports')
    need(['monthly', 'quarterly', 'annual'].includes(d.period), 'فترة غير معروفة', 422)
    await run(db, d.on === true ? "INSERT OR IGNORE INTO report_schedules VALUES(?,?,'')" : 'DELETE FROM report_schedules WHERE firm=? AND period=?', x.firm, d.period)
    return { ok: true }
  }
  return work(env, x, d)
}

export async function importText(env: Env, u: Who, form: FormData) {
  const x = await ctx(env, u, form.get('firm'))
  allow(x, 'create')
  const file = form.get('file') as unknown as File | null
  need(file && typeof file !== 'string', 'اختاروا ملفًا', 422)
  const ext = file!.name.split('.').pop()!.toLowerCase()
  need(['txt', 'md', 'csv'].includes(ext) && file!.size <= 200_000, 'الاستيراد هنا للملفات النصية (TXT أو CSV) حتى ٢٠٠ كيلوبايت. انسخوا نص ملف Word أو PDF في الوصف', 422)
  const text = (await file!.text()).trim()
  need(text, 'لم أستخرج نصًا من الملف', 422)
  if (ext === 'csv') {
    const rubric = text.split(/\r?\n/).map(l => l.split(',')).filter(r => r.length >= 2 && /^\d+$/.test(r[1].trim())).map(r => ({ name: r[0].trim().slice(0, 90), weight: Number(r[1]) }))
    if (rubric.length) return { rubric: rubric.slice(0, 12) }
  }
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  return { title: lines[0].slice(0, 120), details: text.slice(0, 5000) }
}

// ───── مساحة التجربة ─────
// شركة خاصة بالمؤسسة قبل الإطلاق: بلا بيانات مصطنعة ولا حسابات دخول وهمية. صفها في users للربط فقط ولا يمكن الدخول به.
export async function trial(env: Env, u: Who, reset: boolean) {
  need(u.founder, 'غير متاح', 404)
  const db = env.DB, firm = 'trial-' + u.id
  if (reset) {
    const mine = 'SELECT e.id FROM entries e JOIN challenges c ON c.id=e.challenge WHERE c.issuer=?', ch = 'SELECT id FROM challenges WHERE issuer=?'
    const files = await all(db, `SELECT id FROM entry_files WHERE challenge IN (${ch}) LIMIT 40`, firm)
    for (const f of files) await env.FILES?.delete('e/' + f.id)
    const of = (sql: string) => db.prepare(sql).bind(firm)
    await db.batch([
      ...['appeals', 'annotations', 'calibration', 'review_state', 'evaluation_versions', 'shortlist', 'entry_meta'].map(t => of(`DELETE FROM ${t} WHERE entry IN (${mine})`)),
      of(`DELETE FROM entry_files WHERE challenge IN (${ch})`), of(`DELETE FROM entries WHERE challenge IN (${ch})`),
      ...['paused', 'published_once', 'challenge_versions', 'challenge_meta'].map(t => of(`DELETE FROM ${t} WHERE challenge IN (${ch})`)),
      of(`DELETE FROM briefs WHERE id IN (${ch})`), of('DELETE FROM challenges WHERE issuer=?'),
      of('DELETE FROM company_notes WHERE issuer=?'), of('DELETE FROM canned WHERE firm=?'), of('DELETE FROM report_schedules WHERE firm=?'),
      of('DELETE FROM partners WHERE id IN (SELECT partner FROM partner_links WHERE firm=?)'),
    ])
  }
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO users(id,email,name) VALUES(?,?,'مساحة التجربة')").bind(firm, firm + '@trial.invalid'),
    db.prepare("INSERT OR IGNORE INTO firms VALUES(?,'مساحة تجربتي')").bind(firm),
    db.prepare('INSERT OR IGNORE INTO companies(firm,sector,skills,sandbox,owner,created) VALUES(?,\'\',\'[]\',1,?,?)').bind(firm, u.id, now()),
    db.prepare("INSERT OR IGNORE INTO company_members VALUES(?,?,'admin','[]',40,1,?)").bind(firm, u.id, now()),
  ])
  return { firm }
}

// ───── الطالب ─────
async function visibleToStudents(env: Env, u: Who) {
  need(u.founder || await companiesOpen(env.DB) || (await firmsOf(env.DB, u.id)).length, 'غير متاح', 404)
}
async function studentChallenge(env: Env, u: Who, id: unknown) {
  const t = await one(env.DB, `${CHALLENGE} WHERE c.id=?`, txt(id, 40))
  need(t, 'التحدي غير موجود', 404)
  const m = meta(t!), p = phase(t!, m)
  const mine = await one(env.DB, 'SELECT * FROM entries WHERE challenge=? AND student=?', t!.id, u.id)
  need(mine || ['active', 'paused', 'ended'].includes(p), 'التحدي غير موجود', 404)
  // تحديات مساحة التجربة لا يراها غير صاحبها
  need(!t!.sandbox || (await firmsOf(env.DB, u.id)).some(f => f.firm === t!.issuer), 'التحدي غير موجود', 404)
  return { t: t!, m, p, mine }
}
export async function studentList(env: Env, u: Who, cursor = '') {
  await visibleToStudents(env, u)
  need(!cursor || /^\d{4}-\d{2}-\d{2}:[a-zA-Z0-9_-]{1,128}$/.test(cursor), 'رابط الصفحة غير صالح', 422)
  const size = 50, day = today()
  // Apply visibility before pagination. Never fetch answers, submissions or other students' counts.
  const rows = await all(env.DB, `SELECT c.id,c.title,c.due,f.name firm,m.data mdata,m.status mstatus,
    m.publish_at,m.version,b.info,p.challenge IS NOT NULL paused,co.sandbox,
    e.id IS NOT NULL entered,json_extract(e.result,'$.total') total
    FROM challenges c JOIN firms f ON f.user=c.issuer LEFT JOIN challenge_meta m ON m.challenge=c.id
    LEFT JOIN briefs b ON b.id=c.id LEFT JOIN paused p ON p.challenge=c.id LEFT JOIN companies co ON co.firm=c.issuer
    LEFT JOIN entries e ON e.challenge=c.id AND e.student=?1
    WHERE (coalesce(co.sandbox,0)=0 OR c.issuer=?1 OR EXISTS
      (SELECT 1 FROM company_members cm WHERE cm.user=?1 AND cm.firm=c.issuer AND cm.active=1))
    AND (e.id IS NOT NULL OR (c.due>=?2 AND p.challenge IS NULL
      AND coalesce(m.status,'published')='published' AND coalesce(m.publish_at,'')<=?2))
    AND (c.due,c.id)<(?3,?4) ORDER BY c.due DESC,c.id DESC LIMIT ?5`,
    u.id, day, cursor ? cursor.slice(0,10) : '9999-12-31', cursor ? cursor.slice(11) : '~', size+1)
  const items = rows.slice(0,size).map(t => {
    const m = meta(t)
    return { id: t.id, title: t.title, firm: t.firm, due: t.due, skills: m.skills, level: m.level,
      effort: m.effort, phase: phase(t,m), entered: !!t.entered, total: t.total ?? null, sandbox: !!t.sandbox }
  })
  const last = items.at(-1)
  return { items, next: rows.length > size && last ? last.due + ':' + last.id : null,
    left: await left(env.DB, u.id), terms: TERMS, types: TYPES, today: day }
}
export async function studentView(env: Env, u: Who, id: string) {
  await visibleToStudents(env, u)
  const { t, m, p, mine } = await studentChallenge(env, u, id), db = env.DB
  const out: Row = { viewer: u.id, id: t.id, title: t.title, firm: t.firm, details: t.details, due: t.due, rubric: j(t.rubric, []), levels: m.levels ?? [], phase: p, phaseName: PHASES[p],
    skills: m.skills, types: m.types, typeNames: TYPES, level: m.level, effort: m.effort, deliver: m.deliver, blind: m.blind, mode: m.mode, pass_mark: m.pass_mark,
    left: await left(db, u.id), terms: TERMS, sandbox: !!t.sandbox, entry: null,
    drafts: await all(db, 'SELECT id,name,size FROM entry_files WHERE challenge=? AND student=? AND entry IS NULL ORDER BY created', t.id, u.id) }
  if (mine) {
    const extra = await one(db, 'SELECT links,rating FROM entry_meta WHERE entry=?', mine.id)
    const appeal = await one(db, 'SELECT reason,state,reply FROM appeals WHERE entry=?', mine.id)
    const res = j<Row | null>(mine.result, null)
    const stamp = (await one<{ s: number }>(db, 'SELECT max(stamp) s FROM evaluation_versions WHERE entry=?', mine.id))?.s
    out.entry = { id: mine.id, work: mine.work, created: mine.created, result: res, links: j(extra?.links, []), rating: extra?.rating ?? null,
      files: await filesOf(env, mine.id, false, false), appeal, canAppeal: !!(res && !appeal && stamp && now() - stamp < 14 * 86400) }
  }
  return out
}

async function submit(env: Env, u: Who, d: Row) {
  const db = env.DB, { t, m, p, mine } = await studentChallenge(env, u, d.id)
  need(!mine, 'لكم محاولة واحدة في كل تحدٍ', 409)
  need(p === 'active', 'التحدي لا يستقبل مشاركات الآن', 409)
  const trial = !!t.sandbox
  need(trial || !(await firmsOf(db, u.id)).some(f => f.firm === t.issuer), 'فريق الشركة لا يشارك في تحدياتها')
  need(d.terms === true, 'وافقوا على شروط المشاركة', 422)
  const files: string[] = Array.isArray(d.files) ? d.files.map((f: unknown) => txt(f, 40)) : []
  need(files.length <= 5 && new Set(files).size === files.length, 'الحد ٥ ملفات', 422)
  const links = cleanList(d.links ?? [], 5, 500)
  need(links.every(l => /^https:\/\/[^\s]+$/.test(l)), 'الروابط تبدأ بـ https://', 422)
  const text = txt(d.work ?? '', 15000, false)
  need(text || files.length || links.length, 'أضيفوا نصًا أو ملفًا أو رابطًا', 422)
  if (files.length) need((await one<{ n: number }>(db, 'SELECT count(*) n FROM entry_files WHERE challenge=? AND student=? AND entry IS NULL AND id IN (SELECT value FROM json_each(?))', t.id, u.id, js(files)))!.n === files.length, 'ملف غير متاح', 409)
  let result: string | null = null
  if (m.mode === 'auto' && t.answer) {
    const total = text.toLocaleLowerCase() === t.answer.toLocaleLowerCase() ? 100 : 0
    result = js({ total, note: 'مطابقة نصية للإجابة المرجعية التي حدّدتها الشركة', passed: total >= m.pass_mark, version: 1, auto: true })
  }
  // مشاركة التجربة لا تُحتسب من الفرص الأسبوعية
  const id = uid(), w = trial ? '' : week()
  // حد الثلاث فرص والمحاولة الواحدة داخل جملة الإدخال نفسها
  const [first] = await db.batch([
    db.prepare('INSERT OR IGNORE INTO entries SELECT ?1,?2,?3,?4,?5,?6,?7 WHERE ?8=1 OR (SELECT count(*) FROM entries WHERE student=?3 AND week=?5)<3').bind(id, t.id, u.id, text, w, now(), result, trial ? 1 : 0),
    db.prepare('INSERT INTO entry_meta SELECT ?,?,?,?,NULL WHERE changes()=1').bind(id, m.version, t.rubric, js(links)),
    db.prepare('UPDATE entry_files SET entry=?1 WHERE student=?2 AND challenge=?3 AND entry IS NULL AND id IN (SELECT value FROM json_each(?4)) AND EXISTS(SELECT 1 FROM entries WHERE id=?1)').bind(id, u.id, t.id, js(files)),
  ])
  need(first.meta.changes, 'استخدمتم فرصكم الثلاث هذا الأسبوع', 409)
  if (!result && m.autoassign) await distribute(db, t.issuer, [id])
  if (!trial) await track(env, 'challenge_submitted', { actor: u.id, entity: id, dedup: id })
  return { id, result: j(result, null) }
}

export async function studentAct(env: Env, u: Who, d: Row) {
  await visibleToStudents(env, u)
  const db = env.DB, a = d.action
  if (a === 'submit') return submit(env, u, d)
  if (a === 'discard-file') {
    const id = txt(d.id, 40)
    const r = await run(db, 'DELETE FROM entry_files WHERE id=? AND student=? AND entry IS NULL', id, u.id)
    need(r.meta.changes, 'الملف غير موجود', 404)
    await env.FILES?.delete('e/' + id)
    return { ok: true }
  }
  const e = await one(db, 'SELECT e.id,e.result,c.issuer,c.title FROM entries e JOIN challenges c ON c.id=e.challenge WHERE e.id=? AND e.student=?', txt(d.id, 40), u.id)
  need(e && e.result, 'لا توجد نتيجة على هذه المشاركة', 409)
  if (a === 'rate') {
    const n = num(d.rating, 1, 5, 'من ١ إلى ٥')
    await run(db, "INSERT INTO entry_meta VALUES(?,1,'','[]',?) ON CONFLICT(entry) DO UPDATE SET rating=excluded.rating", e!.id, n)
    return { ok: true }
  }
  if (a === 'appeal') {
    need(!(await one(db, 'SELECT entry FROM appeals WHERE entry=?', e!.id)), 'سبق تقديم اعتراض على هذه المشاركة', 409)
    const stamp = (await one<{ s: number }>(db, 'SELECT max(stamp) s FROM evaluation_versions WHERE entry=?', e!.id))?.s
    need(stamp && now() - stamp < 14 * 86400, 'الاعتراض خلال ١٤ يومًا من اعتماد النتيجة', 409)
    await run(db, "INSERT INTO appeals VALUES(?,?,'open','',?,0)", e!.id, txt(d.reason, 1000), now())
    await notify(db, (await withPerm(db, e!.issuer, 'approve')).map(p => p.user), 'appeal-new:' + e!.id, 'اعتراض على تقييم', e!.title, '?view=overview&tab=company&s=appeals')
    return { ok: true }
  }
  throw new Fail(422, 'إجراء غير معروف')
}

export async function addFile(env: Env, u: Who, challenge: string, form: FormData) {
  await visibleToStudents(env, u)
  const { t, p, mine } = await studentChallenge(env, u, challenge), db = env.DB
  need(!mine && p === 'active', 'لا يمكن إرفاق ملفات الآن', 409)
  const file = form.get('file') as unknown as File | null
  need(file && typeof file !== 'string', 'اختاروا ملفًا', 422)
  const name = file!.name.replace(/[\u0000-\u001f\\/:*?"<>|]/g, '_').slice(-100)
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
  need(EXT.has(ext), 'نوع الملف غير مقبول', 422)
  need(file!.size > 0 && file!.size <= MAX_FILE, 'حجم الملف حتى ٥ ميجابايت', 422)
  const bytes = new Uint8Array(await file!.arrayBuffer())
  const magic: Record<string, number[]> = { pdf: [0x25, 0x50, 0x44, 0x46], png: [0x89, 0x50, 0x4e, 0x47], jpg: [0xff, 0xd8], jpeg: [0xff, 0xd8], zip: [0x50, 0x4b], docx: [0x50, 0x4b], xlsx: [0x50, 0x4b], pptx: [0x50, 0x4b], webp: [0x52, 0x49, 0x46, 0x46] }
  need(!magic[ext] || magic[ext].every((v, i) => bytes[i] === v), 'محتوى الملف لا يطابق امتداده', 422)
  const store = kv(env), id = uid()
  // الحجز في D1 أولًا بحدود العدد والسعة
  const r = await run(db, `INSERT INTO entry_files SELECT ?1,NULL,?2,?3,?4,?5,?6,x'',?7 WHERE (SELECT count(*) FROM entry_files WHERE challenge=?2 AND student=?3)<5
    AND (SELECT coalesce(sum(size),0) FROM entry_files)+?6<=?8`, id, t.id, u.id, name, ext, bytes.length, now(), PLATFORM_FILES)
  need(r.meta.changes, 'بلغتم حد الملفات (٥ لكل تحدٍ)', 409)
  try { await store.put('e/' + id, bytes); await bump(env, 'kvWrites') }
  catch (e) {
    await run(db, 'DELETE FROM entry_files WHERE id=?', id)
    console.error(e)
    throw new Fail(503, 'تعذر حفظ الملف الآن. أعيدوا المحاولة لاحقًا')
  }
  return { id, name, size: bytes.length }
}

const INLINE: Record<string, string> = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm' }
export async function getFile(env: Env, u: Who, id: string) {
  await visibleToStudents(env, u)
  const f = await one(env.DB, 'SELECT id,entry,challenge,student,name,ext FROM entry_files WHERE id=?', id)
  need(f, 'الملف غير موجود', 404)
  let name = f!.name
  if (f!.student !== u.id) {
    const t = (await one(env.DB, `${CHALLENGE} WHERE c.id=?`, f!.challenge))!
    need(f!.entry, 'الملف غير موجود', 404)
    const x = await ctx(env, u, t.issuer), { e } = await entry(x, f!.entry)
    if (meta(t).blind && !e.result) name = 'file.' + f!.ext
  }
  await bump(env, 'kvReads')
  const body = await kv(env).get('e/' + f!.id, 'stream')
  need(body, 'الملف يُجهَّز. أعيدوا المحاولة بعد دقيقة', 503)
  const mime = INLINE[f!.ext] ?? (TEXT_EXT.has(f!.ext) ? 'text/plain; charset=utf-8' : 'application/octet-stream')
  const headers: Record<string, string> = { 'Content-Type': mime, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': `${mime === 'application/octet-stream' ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(name)}` }
  if (f!.ext !== 'pdf') headers['Content-Security-Policy'] = "sandbox; default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'"
  return new Response(body, { headers })
}

/** تشغيل دوري: تذكير تقارير الأثر، ومسح ملفات المشاركات بعد مدة الاحتفاظ. */
export async function maintain(env: Env) {
  const db = env.DB
  if (env.FILES) {
    const old = await all(db, `SELECT f.id FROM entry_files f JOIN entries e ON e.id=f.entry JOIN challenges c ON c.id=e.challenge LEFT JOIN companies co ON co.firm=c.issuer
      WHERE e.result IS NOT NULL AND c.due<date('now','-'||coalesce(co.retention,365)||' days')
      AND (SELECT max(stamp) FROM evaluation_versions v WHERE v.entry=e.id)<unixepoch()-coalesce(co.retention,365)*86400 LIMIT 10`)
    for (const f of old) { await run(db, 'DELETE FROM entry_files WHERE id=?', f.id); await env.FILES.delete('e/' + f.id) }
  }
  const t = new Date(today())
  const prev = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 0))
  const q = Math.floor(t.getUTCMonth() / 3)
  const periods: Record<string, string> = { monthly: prev.toISOString().slice(0, 7), quarterly: q ? `${t.getUTCFullYear()}-Q${q}` : `${t.getUTCFullYear() - 1}-Q4`, annual: String(t.getUTCFullYear() - 1) }
  for (const r of await all(db, 'SELECT firm,period,last FROM report_schedules LIMIT 50')) {
    const p = periods[r.period]
    if (!p || r.last === p) continue
    await run(db, 'UPDATE report_schedules SET last=? WHERE firm=? AND period=?', p, r.firm, r.period)
    await notify(db, (await withPerm(db, r.firm, 'reports')).map(m => m.user), `report:${r.firm}:${p}`, 'تقرير الأثر جاهز: ' + p, 'افتحوه وصدّروه', '?view=overview&tab=company&s=reports&period=' + p)
  }
}
