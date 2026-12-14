// مركز البيانات: التصدير والاستيراد والحقول المخصصة. الملف يُبنى في المتصفح، والخادم يعطي الصفوف المصرح بها فقط ويسجل ذلك.
import { track } from './events'
import { Club } from './access'
import { Env, Fail, all, date, need, now, one, run, today, txt, uid } from './http'
import type { Who } from './session'
import { TYPES } from './activities'

const MOST = 5000, BATCH = 200
type Row = Record<string, any>
interface Set_ { label: string; right: string; columns: [string, string][]; sql: string }
const stamp = (col: string) => `strftime('%Y-%m-%d',${col},'unixepoch','+3 hours')`

// كل مجموعة تُرجع scope للتحقق من الصلاحية، وuser وactivity وday للتصفية
const SETS: Record<string, Set_> = {
  members: { label: 'الأعضاء', right: 'members', columns: [['name', 'الاسم'], ['email', 'البريد'], ['student', 'الرقم الجامعي'], ['phone', 'الجوال'], ['unit', 'اللجنة'], ['position', 'المنصب'], ['since', 'منذ'], ['state', 'الحالة']],
    sql: "SELECT m.unit scope,u.id user,'' activity,m.since day,u.name,u.email,u.student,u.phone,m.position,m.since,CASE m.state WHEN 'active' THEN 'نشط' ELSE 'منتهٍ' END state FROM members m JOIN users u ON u.id=m.user WHERE m.c=?1 ORDER BY u.name" },
  tasks: { label: 'المهام', right: 'view', columns: [['title', 'المهمة'], ['name', 'المكلف'], ['unit', 'اللجنة'], ['due', 'الموعد'], ['state', 'الحالة'], ['skill', 'المهارة'], ['points', 'النقاط المعتمدة']],
    sql: `SELECT r.scope,r.target user,'' activity,json_extract(r.body,'$.due') day,r.title,p.name,json_extract(r.body,'$.due') due,r.state,json_extract(r.body,'$.skill') skill,json_extract(r.body,'$.earned') points
      FROM records r LEFT JOIN users p ON p.id=r.target WHERE r.c=?1 AND r.kind='task' AND r.deleted=0 ORDER BY r.created DESC` },
  activities: { label: 'البرامج والأنشطة', right: 'programs', columns: [['title', 'النشاط'], ['type', 'النوع'], ['date', 'التاريخ'], ['place', 'المكان'], ['unit', 'اللجنة'], ['registered', 'المقبولون'], ['attended', 'الحضور']],
    sql: `SELECT a.scope,'' user,a.id activity,a.day,a.title,a.type,a.day date,a.place,
      (SELECT count(*) FROM registrations r WHERE r.activity=a.id AND r.state='accepted') registered,(SELECT count(*) FROM registrations r WHERE r.activity=a.id AND r.attended>0) attended
      FROM activities a WHERE a.c=?1 AND a.state='open' ORDER BY a.day DESC` },
  participants: { label: 'المشاركون والحضور', right: 'approve', columns: [['name', 'الاسم'], ['email', 'البريد'], ['title', 'النشاط'], ['date', 'التاريخ'], ['state', 'التسجيل'], ['present', 'حضر']],
    sql: `SELECT a.scope,u.id user,a.id activity,a.day,u.name,u.email,a.title,a.day date,r.state,CASE WHEN r.attended>0 THEN 'نعم' ELSE 'لا' END present
      FROM registrations r JOIN activities a ON a.id=r.activity JOIN users u ON u.id=r.user WHERE a.c=?1 AND r.state<>'cancelled' ORDER BY a.day DESC,u.name` },
  certificates: { label: 'الشهادات', right: 'issue', columns: [['name', 'الاسم'], ['email', 'البريد'], ['title', 'الشهادة'], ['program', 'البرنامج'], ['date', 'التاريخ'], ['state', 'الحالة'], ['code', 'رقم التحقق']],
    sql: `SELECT b.scope,t.person user,b.activity,coalesce(nullif(b.held,''),${stamp('t.issued')}) day,t.name,t.email,b.title,b.program,coalesce(nullif(b.held,''),${stamp('t.issued')}) date,
      CASE WHEN t.revoked=1 THEN 'ملغاة' WHEN t.person IS NULL THEN 'بانتظار المطالبة' ELSE 'مستلمة' END state,t.token code FROM certificates t JOIN certificate_batches b ON b.id=t.batch WHERE b.c=?1 ORDER BY t.issued DESC` },
  applications: { label: 'طلبات العضوية', right: 'members', columns: [['name', 'الاسم'], ['email', 'البريد'], ['unit', 'اللجنة'], ['date', 'تاريخ الطلب'], ['state', 'الحالة']],
    sql: `SELECT r.scope,r.target user,'' activity,${stamp('r.created')} day,u.name,u.email,${stamp('r.created')} date,r.state FROM records r JOIN users u ON u.id=r.target WHERE r.c=?1 AND r.kind='application' AND r.deleted=0 ORDER BY r.created DESC` },
  audit: { label: 'سجل العمليات', right: 'audit', columns: [['date', 'التاريخ'], ['name', 'المنفذ'], ['action', 'العملية'], ['details', 'التفاصيل']],
    sql: `SELECT ?1 scope,a.actor user,'' activity,${stamp('a.ts')} day,${stamp('a.ts')} date,u.name,a.action,a.details FROM audit a LEFT JOIN users u ON u.id=a.actor WHERE a.c=?1 ORDER BY a.seq DESC` },
}
const STATES: Record<string, string> = { open: 'مفتوحة', active: 'قيد التنفيذ', submitted: 'بانتظار الاعتماد', approved: 'معتمدة', returned: 'معادة', requested: 'مطلوب', waiting: 'انتظار', rejected: 'مرفوض', accepted: 'مقبول', pending: 'بانتظار', waitlist: 'قائمة انتظار' }

const log = (env: Env, c: string, u: string, what: string, details: string) =>
  env.DB.prepare('INSERT INTO audit(c,actor,action,target,details,ts) VALUES(?,?,?,?,?,?)').bind(c, u, what, c, details, now())
const allowed = (c: Club, key: string) => [c.id, ...c.units.keys()].filter(s => c.can('export', s) && c.can(SETS[key].right, s))
const manager = (c: Club, u: Who) => c.owner === u.id || u.founder
const fieldsOf = (env: Env, c: string) => all(env.DB, 'SELECT id,label,type,options,active FROM custom_fields WHERE c=? ORDER BY created,rowid', c)
  .then(rows => rows.map(f => ({ id: f.id as string, label: f.label as string, type: f.type as string, options: JSON.parse(f.options) as string[], active: !!f.active })))

async function open(env: Env, u: Who, clubId: unknown) {
  const c = await Club.load(env, clubId, u)
  need(c.belongs(), 'غير متاح', 404)
  return c
}

export async function meta(env: Env, u: Who, clubId: unknown) {
  const c = await open(env, u, clubId)
  const sets = Object.keys(SETS).filter(k => allowed(c, k).length).map(k => ({ id: k, label: SETS[k].label }))
  const importMembers = [c.id, ...c.units.keys()].some(s => c.can('members', s))
  const importActivities = c.can('programs', c.id)
  need(sets.length || importMembers || importActivities, 'لا تملكون صلاحية تصدير أو استيراد في هذا النادي')
  const units = c.directory()
  return { sets, importMembers, importActivities, archive: manager(c, u), manageFields: manager(c, u), units,
    fields: await fieldsOf(env, c.id),
    runs: (await all(env.DB, 'SELECT r.id,r.kind,r.ts,r.added,r.undone,r.author,u.name FROM import_runs r LEFT JOIN users u ON u.id=r.author WHERE r.c=? ORDER BY r.ts DESC LIMIT 10', c.id))
      .filter(r => manager(c, u) || r.author === u.id)
      .map(({ author, ...r }) => ({ ...r, canUndo: !r.undone && r.ts > now() - UNDO_DAYS * 86400 })),
    activities: sets.length ? await all(env.DB, "SELECT id,title,day FROM activities WHERE c=? AND state='open' ORDER BY day DESC LIMIT 200", c.id) : [],
    templates: (await all(env.DB, 'SELECT id,name,dataset,config,author FROM export_templates WHERE c=? ORDER BY name', c.id)).map(t => ({ ...t, config: JSON.parse(t.config), mine: t.author === u.id || manager(c, u) })),
    types: TYPES }
}

async function collect(env: Env, c: Club, u: Who, key: string, q: URLSearchParams) {
  const set = SETS[key]
  need(set, 'نوع بيانات غير معروف', 422)
  const scopes = new Set(allowed(c, key))
  need(scopes.size, 'لا تملكون صلاحية تصدير «' + set.label + '»')
  const unit = q.get('unit') || '', activity = q.get('activity') || '', member = q.get('member') || ''
  const from = date(q.get('from') ?? '', false), to = date(q.get('to') ?? '', false)
  if (unit) c.path(unit)
  const units = c.directory()
  let rows = (await all(env.DB, set.sql, c.id)).filter(r => scopes.has(r.scope ?? c.id)
    && (!unit || c.path(r.scope ?? c.id).includes(unit)) && (!activity || r.activity === activity) && (!member || r.user === member)
    && (!from || (r.day ?? '') >= from) && (!to || (r.day && r.day <= to)))
  const truncated = rows.length > MOST
  rows = rows.slice(0, MOST)
  const columns = [...set.columns]
  let values = new Map<string, string>()
  if (key === 'members') {
    const fields = (await fieldsOf(env, c.id)).filter(f => f.active)
    fields.forEach(f => columns.push(['f:' + f.id, f.label]))
    if (fields.length) values = new Map((await all(env.DB, 'SELECT v.field,v.user,v.value FROM custom_values v JOIN custom_fields f ON f.id=v.field WHERE f.c=?', c.id)).map(v => [v.field + ':' + v.user, v.value]))
  }
  const out = rows.map(r => Object.fromEntries(columns.map(([k]) => {
    if (k.startsWith('f:')) return [k, values.get(k.slice(2) + ':' + r.user) ?? '']
    if (k === 'unit') return [k, units[r.scope] ?? 'على مستوى النادي']
    if (k === 'type') return [k, TYPES[r.type] ?? r.type]
    if (k === 'state') return [k, STATES[r.state] ?? r.state]
    return [k, r[k] ?? '']
  })))
  return { id: key, label: set.label, columns, rows: out, truncated, people: key === 'members' ? [...new Map(rows.map(r => [r.user, r.name])).entries()] : undefined }
}

/** التصدير يُسجَّل هنا عند خروج البيانات من الخادم، فلا يمكن تجاوزه من الواجهة. */
export async function read(env: Env, u: Who, q: URLSearchParams) {
  if (!q.get('set')) return meta(env, u, q.get('club'))
  const c = await open(env, u, q.get('club')), key = q.get('set')!
  if (key === 'archive') {
    need(manager(c, u), 'الأرشيف الكامل لقائد النادي')
    const sheets = []
    for (const k of Object.keys(SETS)) sheets.push(await collect(env, c, u, k, new URLSearchParams()))
    await run(env.DB, 'INSERT INTO audit(c,actor,action,target,details,ts) VALUES(?,?,?,?,?,?)', c.id, u.id, 'export.archive', c.id, sheets.map(s => s.id + ':' + s.rows.length).join(' '), now())
    await track(env, 'data_exported', { actor: u.id, club: c.id, entity: 'archive' })
    return { club: c.name, sheets }
  }
  const data = await collect(env, c, u, key, q)
  await log(env, c.id, u.id, 'export', `${key}:${data.rows.length}`).run()
  await track(env, 'data_exported', { actor: u.id, club: c.id, entity: key })
  return { club: c.name, ...data }
}

// ---------- الاستيراد ----------
export const UNDO_DAYS = 7
const remember = (env: Env, club: string, kind: string, author: string, added: number, undo: unknown) =>
  env.DB.prepare('INSERT INTO import_runs(id,c,kind,author,ts,added,undo) VALUES(?,?,?,?,?,?,?)').bind(uid(), club, kind, author, now(), added, JSON.stringify(undo))

/** يتراجع عما أضافه الاستيراد فقط، ولا يمس ما تغيّر بعده أو ارتبط به شيء. */
async function undoImport(env: Env, u: Who, c: Club, id: string) {
  const db = env.DB
  const run_ = await one(db, 'SELECT * FROM import_runs WHERE id=? AND c=?', id, c.id)
  need(run_ && (manager(c, u) || run_.author === u.id), 'غير متاح', 404)
  need(!run_!.undone, 'سبق التراجع عنه', 409)
  need(run_!.ts > now() - UNDO_DAYS * 86400, `التراجع متاح خلال ${UNDO_DAYS} أيام`, 409)
  const b = JSON.parse(run_!.undo), steps: D1PreparedStatement[] = []
  let removed = 0, kept = 0
  if (run_!.kind === 'activities') {
    c.require('programs', c.id)
    const free = (await all(db, `SELECT id FROM activities WHERE c=? AND id IN (SELECT value FROM json_each(?)) AND NOT EXISTS(SELECT 1 FROM registrations r WHERE r.activity=activities.id)
      AND NOT EXISTS(SELECT 1 FROM certificate_batches x WHERE x.activity=activities.id)`, c.id, JSON.stringify(b.activities))).map(r => r.id)
    removed = free.length; kept = b.activities.length - removed
    steps.push(db.prepare('DELETE FROM activities WHERE c=? AND id IN (SELECT value FROM json_each(?))').bind(c.id, JSON.stringify(free)))
  } else {
    const people = JSON.stringify(b.linked.map((r: any[]) => r[0]))
    const current = new Map((await all(db, 'SELECT user,unit,position,state FROM members WHERE c=? AND user IN (SELECT value FROM json_each(?))', c.id, people)).map(r => [r.user + ' ' + r.unit, r]))
    const previous = new Map(b.members.map((r: any) => [r.user + ' ' + r.unit, r]))
    const granted = new Set((await all(db, 'SELECT user FROM grants WHERE c=? AND revoked=0 AND user IN (SELECT value FROM json_each(?))', c.id, people)).map(r => r.user))
    const values = new Map((await all(db, 'SELECT v.field,v.user,v.value FROM custom_values v JOIN custom_fields f ON f.id=v.field WHERE f.c=? AND v.user IN (SELECT value FROM json_each(?))', c.id, people)).map(v => [v.field + ' ' + v.user, v.value]))
    const oldValues = new Map(b.values.map((v: any) => [v.field + ' ' + v.user, v.value]))
    const drop: string[][] = [], restore: any[] = [], dropValue: string[][] = [], setValue: string[][] = []
    for (const [person, unit, position, fields] of b.linked) {
      c.require('members', c.units.has(unit) ? unit : c.id)
      const key = person + ' ' + unit, now_ = current.get(key), old: any = previous.get(key)
      for (const [field, v] of Object.entries(fields ?? {})) {
        if (!v || values.get(field + ' ' + person) !== v) continue
        const was = oldValues.get(field + ' ' + person) as string | undefined
        if (was === undefined) dropValue.push([field, person]); else setValue.push([field, person, was])
      }
      const untouched = now_ && now_.state === 'active' && now_.position === (position || old?.position || '')
      if (!untouched || (!old && granted.has(person))) { kept++; continue }
      removed++
      if (old) restore.push([person, unit, old.position, old.state, old.until ?? '']); else drop.push([person, unit])
    }
    const still = new Set((await all(db, 'SELECT email FROM pending_members WHERE c=? AND email IN (SELECT value FROM json_each(?))', c.id, JSON.stringify(b.waiting))).map(r => r.email))
    removed += still.size; kept += b.waiting.length - still.size
    const at = (i: number) => `json_extract(value,'$[${i}]')`, j = JSON.stringify
    steps.push(
      db.prepare(`DELETE FROM members WHERE c=?1 AND EXISTS(SELECT 1 FROM json_each(?2) WHERE ${at(0)}=members.user AND ${at(1)}=members.unit)`).bind(c.id, j(drop)),
      db.prepare(`UPDATE members SET position=x.p,state=x.s,until=x.t FROM (SELECT ${at(0)} m,${at(1)} n,${at(2)} p,${at(3)} s,${at(4)} t FROM json_each(?2)) x WHERE members.c=?1 AND members.user=x.m AND members.unit=x.n`).bind(c.id, j(restore)),
      db.prepare(`DELETE FROM custom_values WHERE EXISTS(SELECT 1 FROM json_each(?) WHERE ${at(0)}=custom_values.field AND ${at(1)}=custom_values.user)`).bind(j(dropValue)),
      db.prepare(`UPDATE custom_values SET value=x.v FROM (SELECT ${at(0)} f,${at(1)} m,${at(2)} v FROM json_each(?)) x WHERE custom_values.field=x.f AND custom_values.user=x.m`).bind(j(setValue)),
      db.prepare('DELETE FROM pending_members WHERE c=? AND email IN (SELECT value FROM json_each(?))').bind(c.id, j([...still])),
      db.prepare(`INSERT INTO pending_members(c,email,unit,position,extra,author,created) SELECT ?1,json_extract(value,'$.email'),json_extract(value,'$.unit'),json_extract(value,'$.position'),json_extract(value,'$.extra'),json_extract(value,'$.author'),json_extract(value,'$.created') FROM json_each(?2) WHERE json_extract(value,'$.email') IN (SELECT value FROM json_each(?3))`).bind(c.id, j(b.pending), j([...still])),
    )
  }
  steps.push(db.prepare('UPDATE import_runs SET undone=? WHERE id=?').bind(now(), id), log(env, c.id, u.id, 'import.undo', `${removed} أُلغي، ${kept} بقي`))
  await db.batch(steps)
  return { removed, kept }
}
const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z]{2,}$/
const fold = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase()
function cell(v: unknown, max = 180) { const s = String(v ?? '').trim(); need(s.length <= max && !/[<>\u0000-\u0008\u000B-\u001F]/.test(s), 'قيمة طويلة أو فيها رموز غير مسموحة: ' + s.slice(0, 30), 422); return s }
function problem(f: { label: string; type: string; options: string[] }, v: string) {
  if (!v) return ''
  if (f.type === 'number' && !Number.isFinite(Number(v))) return f.label + ': ليس رقمًا'
  if (f.type === 'date' && !(/^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v)))) return f.label + ': التاريخ بصيغة 2026-01-31'
  if (f.type === 'choice' && !f.options.includes(v)) return f.label + ': القيمة ليست من الخيارات'
  return ''
}

async function importMembers(env: Env, u: Who, c: Club, d: any) {
  const fields = new Map((await fieldsOf(env, c.id)).filter(f => f.active).map(f => [f.id, f]))
  const units = c.directory(), byName = new Map<string, string>([['', c.id]])
  for (const [id, label] of Object.entries(units)) { byName.set(id, id); byName.set(fold(label), id); byName.set(fold(c.units.get(id)!.name), id) }
  const rows = d.rows.map((r: any) => ({ email: cell(r?.email, 200).toLowerCase(), unit: byName.get(fold(cell(r?.unit))) ?? byName.get(cell(r?.unit)), position: cell(r?.position, 60),
    fields: Object.fromEntries(Object.entries(r?.fields ?? {}).filter(([k]) => fields.has(k)).map(([k, v]) => [k, cell(v)])) }))
  const emails = JSON.stringify(rows.map((r: Row) => r.email))
  const accounts = new Map((await all(env.DB, 'SELECT id,email FROM users WHERE email IN (SELECT value FROM json_each(?))', emails)).map(r => [r.email, r.id]))
  const current = new Set((await all(env.DB, "SELECT user,unit FROM members WHERE c=? AND state='active'", c.id)).map(r => r.user + ' ' + r.unit))
  const seen = new Set<string>()
  const result = rows.map((r: Row) => {
    const key = r.email + ' ' + r.unit, person = accounts.get(r.email)
    const bad = !EMAIL.test(r.email) ? 'بريد غير صحيح' : !r.unit ? 'لجنة غير موجودة' : !c.can('members', r.unit) ? 'لا تملكون إدارة أعضاء هذه اللجنة'
      : seen.has(key) ? 'مكرر في الملف' : Object.entries(r.fields).map(([k, v]) => problem(fields.get(k)!, v as string)).find(Boolean)
        || (!person && !r.email.endsWith('@gmail.com') ? 'لا حساب له، ولا يستطيع التسجيل بهذا البريد' : '')
    seen.add(key)
    const status = bad ? 'error' : person === c.owner ? 'skip' : !person ? 'pending' : current.has(person + ' ' + r.unit) ? 'update' : 'add'
    return { ...r, person, status, note: bad || (status === 'skip' ? 'قائد النادي' : '') }
  })
  if (d.dry !== false) return { rows: result.map(({ email, status, note }: Row) => ({ email, status, note })) }
  const linked = JSON.stringify(result.filter((r: Row) => r.status === 'add' || r.status === 'update'))
  const waiting = JSON.stringify(result.filter((r: Row) => r.status === 'pending'))
  const db = env.DB, each = 'FROM json_each(?2)', j = (p: string) => `json_extract(value,'$.${p}')`
  const people = JSON.stringify(JSON.parse(linked).map((r: Row) => r.person))
  const before = {
    linked: JSON.parse(linked).map((r: Row) => [r.person, r.unit, r.position, r.fields]),
    members: await all(env.DB, 'SELECT user,unit,position,state,until FROM members WHERE c=? AND user IN (SELECT value FROM json_each(?))', c.id, people),
    values: await all(env.DB, 'SELECT v.field,v.user,v.value FROM custom_values v JOIN custom_fields f ON f.id=v.field WHERE f.c=? AND v.user IN (SELECT value FROM json_each(?))', c.id, people),
    waiting: JSON.parse(waiting).map((r: Row) => r.email),
    pending: await all(env.DB, 'SELECT email,unit,position,extra,author,created FROM pending_members WHERE c=? AND email IN (SELECT value FROM json_each(?))', c.id, JSON.stringify(JSON.parse(waiting).map((r: Row) => r.email))),
  }
  const changed = before.linked.length + before.waiting.length
  await db.batch([
    ...(changed ? [remember(env, c.id, 'members', u.id, changed, before)] : []),
    db.prepare(`INSERT INTO members(c,user,unit,position,since,state) SELECT ?1,${j('person')},${j('unit')},${j('position')},?3,'active' ${each} WHERE 1
      ON CONFLICT(c,user,unit) DO UPDATE SET state='active',position=CASE WHEN excluded.position='' THEN members.position ELSE excluded.position END`).bind(c.id, linked, today()),
    db.prepare(`INSERT OR REPLACE INTO custom_values(field,user,value) SELECT f.key,json_extract(r.value,'$.person'),f.value FROM json_each(?1) r,json_each(json_extract(r.value,'$.fields')) f WHERE f.value<>''`).bind(linked),
    db.prepare(`INSERT OR REPLACE INTO pending_members(c,email,unit,position,extra,author,created) SELECT ?1,${j('email')},${j('unit')},${j('position')},json(${j('fields')}),?3,?4 ${each}`).bind(c.id, waiting, u.id, now()),
    log(env, c.id, u.id, 'import.members', `${JSON.parse(linked).length} + ${JSON.parse(waiting).length} بانتظار التسجيل`),
  ])
  await track(env, 'data_imported', { actor: u.id, club: c.id, entity: 'members', n: changed })
  await track(env, 'club_joined', { club: c.id, n: result.filter((r: Row) => r.status === 'add').length })  // دفعة واحدة: حد ٥٠ استعلامًا للطلب
  const count = (s: string) => result.filter((r: Row) => r.status === s).length
  return { added: count('add'), updated: count('update'), pending: count('pending'), skipped: count('skip') + count('error') }
}

async function importActivities(env: Env, u: Who, c: Club, d: any) {
  c.require('programs', c.id)
  const kinds = new Map(Object.entries(TYPES).flatMap(([k, v]) => [[k, k], [v, k]]))
  const have = new Set((await all(env.DB, 'SELECT title,day FROM activities WHERE c=?', c.id)).map(a => a.day + ' ' + fold(a.title)))
  const result = d.rows.map((r: any) => {
    const title = cell(r?.title, 100), day = cell(r?.day, 10), type = kinds.get(cell(r?.type, 30) || 'other'), place = cell(r?.place, 150), details = cell(r?.details, 500)
    const bad = !title ? 'العنوان ناقص' : !/^\d{4}-\d{2}-\d{2}$/.test(day) || isNaN(Date.parse(day)) ? 'التاريخ بصيغة 2026-01-31'
      : day >= today() ? 'الأرشيف للأنشطة السابقة فقط' : !type ? 'نوع غير معروف' : ''
    const key = day + ' ' + fold(title), status = bad ? 'error' : have.has(key) ? 'skip' : 'add'
    have.add(key)
    return { id: uid(), title, day, type, place, details, status, note: bad || (status === 'skip' ? 'موجود' : '') }
  })
  if (d.dry !== false) return { rows: result.map(({ title, status, note }: Row) => ({ title, status, note })) }
  const add = result.filter((r: Row) => r.status === 'add'), j = (p: string) => `json_extract(value,'$.${p}')`
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO activities(id,c,scope,author,type,topics,title,details,day,start,finish,place,capacity,approval,audience,qr,question,deadline,state,program,created)
      SELECT ${j('id')},?1,?1,?2,${j('type')},'[]',${j('title')},${j('details')},${j('day')},'','',${j('place')},0,'auto','members',0,'',${j('day')},'open','',?3 FROM json_each(?4)`).bind(c.id, u.id, now(), JSON.stringify(add)),
    log(env, c.id, u.id, 'import.activities', String(add.length)),
    ...(add.length ? [remember(env, c.id, 'activities', u.id, add.length, { activities: add.map((r: Row) => r.id) })] : []),
  ])
  await track(env, 'data_imported', { actor: u.id, club: c.id, entity: 'activities', n: add.length })
  return { added: add.length, skipped: result.length - add.length }
}

/** من أضيف ببريده قبل أن يسجّل يصبح عضوًا عند أول دخول ببريد مؤكد. */
export async function claimMembership(env: Env, user: string, email: string) {
  if (!(await one(env.DB, 'SELECT 1 x FROM pending_members WHERE email=?', email))) return
  const db = env.DB
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO members(c,user,unit,position,since,state) SELECT c,?1,unit,position,?3,'active' FROM pending_members WHERE email=?2").bind(user, email, today()),
    db.prepare('INSERT OR REPLACE INTO custom_values(field,user,value) SELECT f.key,?1,f.value FROM pending_members p,json_each(p.extra) f WHERE p.email=?2').bind(user, email),
    db.prepare('DELETE FROM pending_members WHERE email=?').bind(email),
  ])
}

export async function action(env: Env, u: Who, d: any) {
  const c = await open(env, u, d.club)
  if (d.action === 'undo_import') return undoImport(env, u, c, txt(d.id, 40))
  if (d.action === 'import') {
    need(Array.isArray(d.rows) && d.rows.length >= 1 && d.rows.length <= BATCH && d.rows.every((r: any) => r && typeof r === 'object'), `من سطر إلى ${BATCH} في الدفعة`, 422)
    need([c.id, ...c.units.keys()].some(s => c.can('members', s) || c.can('programs', s)), 'لا تملكون صلاحية الاستيراد')
    if (d.kind === 'members') return importMembers(env, u, c, d)
    need(d.kind === 'activities', 'نوع استيراد غير معروف', 422)
    return importActivities(env, u, c, d)
  }
  if (d.action === 'field') {
    need(manager(c, u), 'الحقول المخصصة يديرها قائد النادي')
    if (d.id) {
      const r = await run(env.DB, 'UPDATE custom_fields SET active=? WHERE id=? AND c=?', d.active === true ? 1 : 0, txt(d.id, 40), c.id)
      need(r.meta.changes, 'الحقل غير موجود', 404)
      return { ok: true }
    }
    need(['text', 'number', 'date', 'choice'].includes(d.type), 'نوع حقل غير معروف', 422)
    const options = d.type === 'choice' ? [...new Set((Array.isArray(d.options) ? d.options : []).map((o: unknown) => txt(o, 40)))] : []
    need(d.type !== 'choice' || (options.length >= 2 && options.length <= 20), 'من خيارين إلى ٢٠', 422)
    const r = await run(env.DB, 'INSERT OR IGNORE INTO custom_fields(id,c,label,type,options,created) SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM custom_fields WHERE c=?2)<30',
      uid(), c.id, txt(d.label, 60), d.type, JSON.stringify(options), now())
    need(r.meta.changes, 'اسم الحقل مستخدم، أو بلغتم ٣٠ حقلًا', 409)
    await log(env, c.id, u.id, 'field.add', txt(d.label, 60)).run()
    return { ok: true }
  }
  if (d.action === 'template') {
    if (d.remove) {
      const r = await run(env.DB, 'DELETE FROM export_templates WHERE id=? AND c=? AND (author=? OR ?=1)', txt(d.remove, 40), c.id, u.id, manager(c, u) ? 1 : 0)
      need(r.meta.changes, 'القالب غير متاح', 404)
      return { ok: true }
    }
    need(SETS[d.dataset] && allowed(c, d.dataset).length, 'غير متاح')
    const cols = d.config?.columns
    need(Array.isArray(cols) && cols.length && cols.length <= 60, 'اختاروا عمودًا واحدًا على الأقل', 422)
    const config = JSON.stringify({ columns: cols.map((x: any) => [txt(x?.[0], 60), txt(x?.[1], 60)]) })
    const r = await run(env.DB, `INSERT INTO export_templates(id,c,name,dataset,config,author,created) SELECT ?,?,?,?,?,?,? WHERE (SELECT count(*) FROM export_templates WHERE c=?2)<40
      ON CONFLICT(c,name) DO UPDATE SET dataset=excluded.dataset,config=excluded.config WHERE export_templates.author=excluded.author`,
      uid(), c.id, txt(d.name, 60), d.dataset, config, u.id, now())
    need(r.meta.changes, 'الاسم مستخدم لقالب غيركم، أو بلغتم الحد', 409)
    return { ok: true }
  }
  throw new Fail(422, 'إجراء غير معروف')
}
